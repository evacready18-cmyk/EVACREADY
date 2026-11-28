import assert from 'node:assert/strict'
import { mock, test } from 'node:test'

const firestore = await import('firebase/firestore')
const analytics = await import('firebase/analytics')
let listener
let listeningTo

mock.module('firebase/analytics', { exports: { ...analytics, getAnalytics: () => ({}) } })
mock.module('firebase/firestore', {
  exports: {
    ...firestore,
    getFirestore: () => ({}),
    collection: (_db, name) => ({ name }),
    where: (field, operator, value) => ({ field, operator, value }),
    query: (collection, constraint) => ({ collection, constraint }),
    onSnapshot: (query, next, error) => {
      listeningTo = query
      listener = { next, error }
      return () => { listener = null }
    },
  },
})

const { subscribeToFloodProneStatus } = await import('./firebase.js')

test('tracks only the resident barangay through mark and removal events', () => {
  const statuses = []
  const unsubscribe = subscribeToFloodProneStatus('Barangay 5', (value) => statuses.push(value))
  assert.deepEqual(listeningTo, {
    collection: { name: 'floodProneBarangays' },
    constraint: { field: 'barangay', operator: '==', value: 'Barangay 5' },
  })
  listener.next({ empty: true })
  listener.next({ empty: false })
  listener.next({ empty: true })
  assert.deepEqual(statuses, [false, true, false])
  unsubscribe()
  assert.equal(listener, null)
})

test('reports subscription errors without treating the barangay as safe', () => {
  const statuses = []
  const errors = []
  const log = mock.method(console, 'error', () => {})
  try {
    subscribeToFloodProneStatus('Barangay 5', (value) => statuses.push(value), (error) => errors.push(error))
    listener.next({ empty: false })
    const error = new Error('Permission denied')
    listener.error(error)
    assert.deepEqual(statuses, [true])
    assert.deepEqual(errors, [error])
    assert.equal(log.mock.callCount(), 1)
  } finally {
    log.mock.restore()
  }
})
