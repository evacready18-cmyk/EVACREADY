import assert from 'node:assert/strict'
import { mock, test } from 'node:test'

const firebaseApp = await import('firebase/app')
const firebaseAuth = await import('firebase/auth')
const firebaseAnalytics = await import('firebase/analytics')
const firestore = await import('firebase/firestore')
const adminAuth = {}
const staffAuth = {}
const staffUser = { uid: 'staff-1', email: 'staff@example.com' }
const profileWrites = []

mock.module('firebase/app', {
  exports: {
    ...firebaseApp,
    initializeApp: (_config, name) => ({ name: name || 'primary' }),
    deleteApp: async () => {},
  },
})
mock.module('firebase/auth', {
  exports: {
    ...firebaseAuth,
    createUserWithEmailAndPassword: async () => ({ user: staffUser }),
    getAuth: (app) => app.name === 'primary' ? adminAuth : staffAuth,
    signOut: async () => {},
    updateProfile: async () => {},
  },
})
mock.module('firebase/analytics', {
  exports: { ...firebaseAnalytics, getAnalytics: () => ({}) },
})
mock.module('firebase/firestore', {
  exports: {
    ...firestore,
    doc: (_db, collection, uid) => ({ collection, uid }),
    getDoc: async () => ({ exists: () => false }),
    getFirestore: () => ({}),
    serverTimestamp: () => 'server timestamp',
    setDoc: async (_ref, profile) => profileWrites.push(profile),
  },
})

const { createStaffAccount } = await import('./firebase.js')

test('staff account creation saves the staff phone number in the profile', async () => {
  profileWrites.length = 0

  await createStaffAccount({
    email: staffUser.email,
    password: 'Strong!Password',
    name: 'Evacuation Staff',
    phone: '+639171234567',
    barangay: 'Barangay 1',
  })

  assert.equal(profileWrites.length, 1)
  assert.equal(profileWrites[0].role, 'staff')
  assert.equal(profileWrites[0].phone, '+639171234567')
  assert.equal(profileWrites[0].barangay, 'Barangay 1')
})
