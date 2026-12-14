import assert from 'node:assert/strict'
import { mock, test } from 'node:test'

const firebaseApp = await import('firebase/app')
const firebaseAuth = await import('firebase/auth')
const firebaseAnalytics = await import('firebase/analytics')
const firestore = await import('firebase/firestore')
const database = {}
let queryDocs = []
const collection = mock.fn((_database, name) => ({ name }))
const where = mock.fn((...args) => args)
const query = mock.fn((...args) => args)
const getDocs = mock.fn(async () => ({ docs: queryDocs }))

mock.module('firebase/app', {
  exports: { ...firebaseApp, initializeApp: () => ({}) },
})
mock.module('firebase/auth', {
  exports: { ...firebaseAuth, getAuth: () => ({}) },
})
mock.module('firebase/analytics', {
  exports: { ...firebaseAnalytics, getAnalytics: () => ({}) },
})
mock.module('firebase/firestore', {
  exports: {
    ...firestore,
    collection,
    getDocs,
    getFirestore: () => database,
    query,
    where,
  },
})

const { getResidentProfileByIdNumber } = await import('./firebase.js')

test('finds a resident by the trimmed ID number and returns the profile UID', async () => {
  queryDocs = [{ id: 'resident-uid', data: () => ({ role: 'user', idNumber: 'ID-42' }) }]

  assert.deepEqual(await getResidentProfileByIdNumber(' ID-42 '), {
    role: 'user',
    idNumber: 'ID-42',
    uid: 'resident-uid',
  })
  assert.deepEqual(collection.mock.calls.at(-1).arguments, [database, 'users'])
  assert.deepEqual(where.mock.calls.at(-1).arguments, ['idNumber', '==', 'ID-42'])
})

test('returns null when the ID number does not match a resident', async () => {
  queryDocs = [{ id: 'staff-uid', data: () => ({ role: 'staff', idNumber: 'ID-42' }) }]

  assert.equal(await getResidentProfileByIdNumber('ID-42'), null)
})

test('rejects duplicate resident ID numbers and empty input', async () => {
  queryDocs = [
    { id: 'resident-1', data: () => ({ role: 'user', idNumber: 'ID-42' }) },
    { id: 'resident-2', data: () => ({ role: 'user', idNumber: 'ID-42' }) },
  ]

  await assert.rejects(getResidentProfileByIdNumber('ID-42'), /More than one resident/)
  const priorReads = getDocs.mock.callCount()
  await assert.rejects(getResidentProfileByIdNumber('  '), /ID number/)
  assert.equal(getDocs.mock.callCount(), priorReads)
})
