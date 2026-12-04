import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { setImmediate } from 'node:timers'

const callbacks = {}
const writes = []
let unregistered = false
let permission = 'granted'
mock.module('@capacitor/core', { exports: { Capacitor: { getPlatform: () => 'android' } } })
mock.module('@capacitor/push-notifications', { exports: { PushNotifications: {
  addListener: async (name, callback) => {
    callbacks[name] = callback
    return { remove: async () => { delete callbacks[name] } }
  },
  requestPermissions: async () => ({ receive: permission }),
  createChannel: async () => {},
  register: async () => callbacks.registration({ value: 'token' }),
  unregister: async () => { unregistered = true },
} } })
mock.module('firebase/firestore', { exports: {
  doc: (...parts) => parts.slice(1).join('/'),
  serverTimestamp: () => 'server-time',
  setDoc: async (path, data) => { writes.push({ path, data }) },
  deleteDoc: async (path) => { writes.push({ path, deleted: true }) },
} })
mock.module('./firebase.js', { exports: { db: {} } })
const storage = new Map()
globalThis.window = { localStorage: {
  getItem: (key) => storage.get(key) || null,
  setItem: (key, value) => storage.set(key, value),
} }
const { createResidentPush } = await import('./resident-push.js')

test('registers a private device token and invalidates it on logout', async () => {
  const errors = []
  const push = createResidentPush('resident', (error) => errors.push(error), () => {})
  push.start()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(writes.length, 1)
  assert.match(writes[0].path, /^users\/resident\/pushDevices\//)
  assert.equal(writes[0].data.token, 'token')
  await push.unregister()
  assert.equal(unregistered, true)
  assert.deepEqual(writes[1], { path: writes[0].path, deleted: true })
  assert.deepEqual(errors, [])
})

test('denied notification permission is reported and does not register a token', async () => {
  permission = 'denied'
  writes.length = 0
  const errors = []
  const push = createResidentPush('resident', (error) => errors.push(error), () => {})
  push.start()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(writes.length, 0)
  assert.equal(errors.length, 1)
  await push.stop()
})
