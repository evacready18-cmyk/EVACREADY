import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import process from 'node:process'
import { beforeEach, mock, test } from 'node:test'
import { residentAnnouncementAudiences } from './announcements.js'

const host = process.env.FIRESTORE_EMULATOR_HOST
if (!host) throw new Error('Run this test with the Firestore emulator.')

const project = 'demo-evacready'
const base = `http://${host}/v1/projects/${project}/databases/(default)/documents`
const name = (path) => `projects/${project}/databases/(default)/documents/${path}`
const string = (value) => ({ stringValue: value })
const token = (uid) => {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
    sub: uid, user_id: uid, aud: project, iss: `https://securetoken.google.com/${project}`,
    iat: now, exp: now + 3600, firebase: { sign_in_provider: 'password' },
  })}.`
}
const request = (url, body, auth, method = 'POST') => fetch(url, {
  method,
  headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' },
  ...(body ? { body: JSON.stringify(body) } : {}),
})
const queryAudiences = (uid, audiences) => request(`${base}:runQuery`, {
  structuredQuery: {
    from: [{ collectionId: 'announcements' }],
    where: { fieldFilter: {
      field: { fieldPath: 'audience' },
      op: audiences.length === 1 ? 'EQUAL' : 'IN',
      value: audiences.length === 1 ? string(audiences[0]) : { arrayValue: { values: audiences.map(string) } },
    } },
  },
}, token(uid))

beforeEach(async () => {
  const clear = await request(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, null, 'owner', 'DELETE')
  assert.equal(clear.status, 200)
  const documents = {
    'users/admin': { role: string('admin') },
    'users/staff': { role: string('staff') },
    'users/active': { role: string('user'), status: string('Active'), evacuationCenterId: string('center'), barangay: string('Barangay 5') },
    'users/inactive': { role: string('user'), status: string('Inactive'), barangay: string('Barangay 5') },
    'users/no-center': { role: string('user'), status: string('Active'), evacuationCenterId: string('') },
    'announcements/all': { audience: string('all'), authorUid: string('admin') },
    'announcements/evacuees': { audience: string('evacuees'), authorUid: string('admin') },
    'announcements/staff': { audience: string('staff'), authorUid: string('admin') },
  }
  const seed = await request(`${base}:commit`, {
    writes: Object.entries(documents).map(([path, fields]) => ({ update: { name: name(path), fields } })),
  }, 'owner')
  assert.equal(seed.status, 200, await seed.text())
})

test('active and inactive residents can query all-resident alerts', async () => {
  for (const uid of ['active', 'inactive', 'no-center']) {
    const response = await queryAudiences(uid, ['all'])
    assert.equal(response.status, 200, await response.clone().text())
    assert.equal((await response.json()).filter((row) => row.document).length, 1)
  }
})

test('evacuee alerts require active status and an assigned center', async () => {
  const response = await queryAudiences('active', ['all', 'evacuees'])
  assert.equal(response.status, 200, await response.clone().text())
  assert.equal((await response.json()).filter((row) => row.document).length, 2)
  for (const uid of ['inactive', 'no-center']) {
    assert.equal((await queryAudiences(uid, ['evacuees'])).status, 403)
  }
})

test('staff alerts are readable by staff but not residents, and resident alerts are not staff broadcasts', async () => {
  assert.equal((await queryAudiences('staff', ['staff'])).status, 200)
  assert.equal((await queryAudiences('active', ['staff'])).status, 403)
  assert.equal((await queryAudiences('staff', ['all'])).status, 403)
  assert.equal((await queryAudiences('staff', ['evacuees'])).status, 403)
  assert.equal((await queryAudiences('admin', ['all', 'evacuees', 'staff'])).status, 200)
})

test('admin-published alerts reach real resident subscriptions without query errors', async () => {
  const firebaseApp = await import('firebase/app')
  const firebaseAuth = await import('firebase/auth')
  const analytics = await import('firebase/analytics')
  const firestore = await import('firebase/firestore')
  const auth = { currentUser: null }
  let residentDb
  mock.module('firebase/auth', { exports: { ...firebaseAuth, getAuth: () => auth } })
  mock.module('firebase/analytics', { exports: { ...analytics, getAnalytics: () => ({}) } })
  mock.module('firebase/firestore', { exports: { ...firestore, getFirestore: () => residentDb } })

  const [hostname, port] = host.split(':')
  for (const [uid, profile] of [
    ['inactive', { status: 'Inactive' }],
    ['active', { status: 'Active', evacuationCenterId: 'center' }],
  ]) {
    const app = firebaseApp.initializeApp({ projectId: project }, `announcement-test-${uid}`)
    residentDb = firestore.getFirestore(app)
    firestore.connectFirestoreEmulator(residentDb, hostname, Number(port), { mockUserToken: { sub: uid } })
    auth.currentUser = { uid }
    const { subscribeToAnnouncements } = await import(`./firebase.js?resident=${uid}`)

    let unsubscribe
    let timeout
    try {
      let resolveReady
      let resolvePublished
      let rejectSubscription
      const ready = new Promise((resolve) => { resolveReady = resolve })
      const published = new Promise((resolve) => { resolvePublished = resolve })
      const failure = new Promise((_, reject) => { rejectSubscription = reject })
      timeout = setTimeout(() => rejectSubscription(new Error('Timed out waiting for resident alerts.')), 15000)
      const broadcastId = `new-broadcast-${uid}`
      unsubscribe = subscribeToAnnouncements((items, state) => {
        if (state.hasError) {
          rejectSubscription(new Error('A resident notification query failed.'))
        } else if (state.ready) {
          resolveReady(items)
          if (items.some((item) => item.id === broadcastId)) resolvePublished(items)
        }
      }, residentAnnouncementAudiences(profile), 'Barangay 5', rejectSubscription, true)

      const initial = await Promise.race([ready, failure])
      assert.ok(initial.some((item) => item.id === 'all'))
      assert.equal(initial.some((item) => item.id === 'evacuees'), uid === 'active')
      assert.ok(!initial.some((item) => item.id === 'staff'))

      const write = await request(`${base}:commit`, { writes: [{
        update: {
          name: name(`announcements/${broadcastId}`),
          fields: {
            channel: string('sms'), type: string('Information'), audience: string('all'),
            priority: string('medium'), title: string('Admin broadcast'), message: string('Test alert'),
            authorUid: string('admin'),
          },
        },
        updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
      }] }, token('admin'))
      assert.equal(write.status, 200, await write.text())
      const alerts = await Promise.race([published, failure])
      assert.ok(alerts.some((item) => item.id === broadcastId && item.message === 'Test alert'))
    } finally {
      clearTimeout(timeout)
      unsubscribe?.()
      await firestore.terminate(residentDb)
      await firebaseApp.deleteApp(app)
    }
  }
})
