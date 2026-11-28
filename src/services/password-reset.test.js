import assert from 'node:assert/strict'
import { mock, test } from 'node:test'

const firebaseAuth = await import('firebase/auth')
const firebaseAnalytics = await import('firebase/analytics')
const auth = { currentUser: null }
const sendResetEmail = mock.fn(async () => {})

mock.module('firebase/auth', {
  exports: { ...firebaseAuth, getAuth: () => auth, sendPasswordResetEmail: sendResetEmail },
})
mock.module('firebase/analytics', {
  exports: { ...firebaseAnalytics, getAnalytics: () => ({}) },
})

const { sendCurrentUserPasswordResetEmail } = await import('./firebase.js')

test('requests a reset for the signed-in email/password account, including linked accounts', async () => {
  auth.currentUser = { email: 'resident@example.com', providerData: [{ providerId: 'google.com' }, { providerId: 'password' }] }
  await sendCurrentUserPasswordResetEmail()
  assert.equal(sendResetEmail.mock.callCount(), 1)
  assert.deepEqual(sendResetEmail.mock.calls[0].arguments, [auth, 'resident@example.com'])
})

test('rejects accounts without an email or email/password provider', async () => {
  const priorCalls = sendResetEmail.mock.callCount()
  auth.currentUser = null
  await assert.rejects(sendCurrentUserPasswordResetEmail(), /signed in with an email address/)
  auth.currentUser = { email: null, providerData: [{ providerId: 'password' }] }
  await assert.rejects(sendCurrentUserPasswordResetEmail(), /signed in with an email address/)
  auth.currentUser = { email: 'resident@example.com', providerData: [{ providerId: 'google.com' }] }
  await assert.rejects(sendCurrentUserPasswordResetEmail(), /Google Account/)
  assert.equal(sendResetEmail.mock.callCount(), priorCalls)
})

test('propagates Firebase delivery request errors', async () => {
  const error = new Error('Too many requests')
  auth.currentUser = { email: 'resident@example.com', providerData: [{ providerId: 'password' }] }
  sendResetEmail.mock.mockImplementationOnce(async () => { throw error })
  await assert.rejects(sendCurrentUserPasswordResetEmail(), (caught) => caught === error)
})
