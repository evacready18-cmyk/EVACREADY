import assert from 'node:assert/strict'
import { mock, test } from 'node:test'

const firebaseAuth = await import('firebase/auth')
const firebaseAnalytics = await import('firebase/analytics')
const firestore = await import('firebase/firestore')
const user = { uid: 'resident-1', email: 'resident@example.com', displayName: 'Google Name' }
const auth = {}
let existingProfile
let writes = []
let transactionError

mock.module('firebase/auth', {
  exports: { ...firebaseAuth, getAuth: () => auth, signInWithPopup: async () => ({ user }) },
})
mock.module('firebase/analytics', {
  exports: { ...firebaseAnalytics, getAnalytics: () => ({}) },
})
mock.module('firebase/firestore', {
  exports: {
    ...firestore,
    getFirestore: () => ({}),
    doc: (_db, collection, uid) => ({ collection, uid }),
    serverTimestamp: () => 'server timestamp',
    runTransaction: async (_db, callback) => {
      if (transactionError) throw transactionError
      return callback({
        get: async () => ({ exists: () => Boolean(existingProfile), data: () => existingProfile }),
        set: (ref, profile) => writes.push({ ref, profile }),
      })
    },
  },
})

const { signInWithGoogle } = await import('./firebase.js')

test('Google sign-in never rewrites an existing resident or staff profile', async () => {
  for (const role of ['user', 'staff']) {
    writes = []
    existingProfile = { role, name: 'Saved Name', phone: '09123456789', barangay: 'Barangay 1', verified: true, idPhotoUrl: 'saved-photo' }
    assert.equal(await signInWithGoogle(), user)
    assert.deepEqual(writes, [])
    assert.equal(existingProfile.phone, '09123456789')
  }
})

test('first Google sign-in creates an incomplete resident profile', async () => {
  existingProfile = null
  writes = []
  await signInWithGoogle()
  assert.equal(writes.length, 1)
  assert.deepEqual(writes[0].ref, { collection: 'users', uid: user.uid })
  assert.equal(writes[0].profile.role, 'user')
  assert.equal(writes[0].profile.provider, 'google')
  assert.equal(writes[0].profile.phone, '')
  assert.equal(writes[0].profile.barangay, '')
  assert.equal(writes[0].profile.createdAt, 'server timestamp')
})

test('Google sign-in surfaces profile creation failures', async () => {
  transactionError = new Error('Firestore unavailable')
  await assert.rejects(signInWithGoogle(), /Firestore unavailable/)
  transactionError = null
})
