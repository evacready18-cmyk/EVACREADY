import assert from 'node:assert/strict'
import { mock, test } from 'node:test'

const sent = []
const profiles = [
  { id: 'active', data: () => ({ role: 'user', verified: true, status: 'Active', evacuationCenterId: 'center' }) },
  { id: 'inactive', data: () => ({ role: 'user', verified: true, status: 'Inactive' }) },
  { id: 'unverified', data: () => ({ role: 'user', verified: false, status: 'Active', evacuationCenterId: 'center' }) },
]
for (const profile of profiles) {
  profile.ref = { collection: () => ({ get: async () => ({ docs: [
    { data: () => ({ token: `token-${profile.id}` }) },
  ] }) }) }
}
mock.module('firebase-admin/app', { exports: { initializeApp: () => {} } })
mock.module('firebase-admin/firestore', { exports: {
  getFirestore: () => ({ collection: () => ({ where: () => ({ get: async () => ({ docs: profiles }) }) }) }),
} })
mock.module('firebase-admin/messaging', { exports: {
  getMessaging: () => ({ sendEachForMulticast: async (message) => {
    sent.push(message)
    return { failureCount: 0, responses: message.tokens.map(() => ({ success: true })) }
  } }),
} })
mock.module('firebase-functions/v2/firestore', { exports: { onDocumentCreated: (_options, handler) => handler } })
mock.module('firebase-functions/logger', { exports: { info: () => {}, warn: () => {}, error: () => {} } })
const { notifyResidentAlert } = await import('./index.js')
const event = (audience) => ({ data: { data: () => ({ audience }) }, params: { announcementId: 'test-alert' } })

test('sends generic sound notifications only to eligible residents', async () => {
  await notifyResidentAlert(event('all'))
  assert.deepEqual(sent[0].tokens, ['token-active', 'token-inactive'])
  assert.equal(sent[0].android.notification.channelId, 'resident-alerts')
  assert.equal(sent[0].android.notification.sound, 'default')
  assert.equal(sent[0].notification.body, 'Open Alert Notification to read the latest alert.')

  await notifyResidentAlert(event('evacuees'))
  assert.deepEqual(sent[1].tokens, ['token-active'])
  await notifyResidentAlert(event('staff'))
  assert.equal(sent.length, 2)
})
