import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import process from 'node:process'
import { beforeEach, mock, test } from 'node:test'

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
const writeState = (uid, time, auth, extra = {}) => request(`${base}/users/${uid}/chatReadState/team`, {
  fields: { lastReadAt: { timestampValue: time }, ...extra },
}, token(auth), 'PATCH')

beforeEach(async () => {
  const clear = await request(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, null, 'owner', 'DELETE')
  assert.equal(clear.status, 200)
  const seed = await request(`${base}:commit`, { writes: ['admin', 'staff', 'resident'].map((uid) => ({
    update: { name: name(`users/${uid}`), fields: { role: string(uid === 'resident' ? 'user' : uid) } },
  })) }, 'owner')
  assert.equal(seed.status, 200, await seed.text())
})

test('staff and admins can advance only their own chat read state', async () => {
  const first = '2020-01-01T00:00:00Z'
  const later = '2021-01-01T00:00:00Z'
  assert.equal((await writeState('staff', first, 'staff')).status, 200)
  assert.equal((await writeState('staff', later, 'staff')).status, 200)
  assert.equal((await writeState('staff', first, 'staff')).status, 403)
  assert.equal((await writeState('admin', first, 'admin')).status, 200)
  assert.equal((await writeState('staff', later, 'admin')).status, 403)
  assert.equal((await request(`${base}/users/staff/chatReadState/team`, null, token('admin'), 'GET')).status, 403)
})

test('rejects resident access, invalid fields, and future read timestamps', async () => {
  const past = '2020-01-01T00:00:00Z'
  assert.equal((await writeState('resident', past, 'resident')).status, 403)
  assert.equal((await writeState('staff', '2999-01-01T00:00:00Z', 'staff')).status, 403)
  assert.equal((await writeState('staff', past, 'staff', { extra: string('invalid') })).status, 403)
})

test('read state is persisted, observed, and never moves backwards', async () => {
  const firebaseApp = await import('firebase/app')
  const firebaseAuth = await import('firebase/auth')
  const analytics = await import('firebase/analytics')
  const firestore = await import('firebase/firestore')
  const app = firebaseApp.initializeApp({ projectId: project }, 'team-chat-read-test')
  const db = firestore.getFirestore(app)
  const [hostname, port] = host.split(':')
  firestore.connectFirestoreEmulator(db, hostname, Number(port), { mockUserToken: { sub: 'staff' } })
  mock.module('firebase/auth', { exports: { ...firebaseAuth, getAuth: () => ({ currentUser: { uid: 'staff' } }) } })
  mock.module('firebase/analytics', { exports: { ...analytics, getAnalytics: () => ({}) } })
  mock.module('firebase/firestore', { exports: { ...firestore, getFirestore: () => db } })
  const { markCurrentTeamChatRead, subscribeToTeamChatReadState } = await import('./firebase.js')
  let unsubscribe
  let timeout
  try {
    let resolveEmpty
    let resolveSaved
    let rejectListener
    const empty = new Promise((resolve) => { resolveEmpty = resolve })
    const saved = new Promise((resolve) => { resolveSaved = resolve })
    const failure = new Promise((_, reject) => { rejectListener = reject })
    timeout = setTimeout(() => rejectListener(new Error('Timed out waiting for chat read state.')), 15000)
    const latest = firestore.Timestamp.fromMillis(1600000000000)
    unsubscribe = subscribeToTeamChatReadState((readAt, ready) => {
      if (!ready) return
      if (!readAt) resolveEmpty()
      if (readAt?.isEqual(latest)) resolveSaved()
    }, rejectListener)
    await Promise.race([empty, failure])
    await markCurrentTeamChatRead(latest)
    await Promise.race([saved, failure])
    await markCurrentTeamChatRead(firestore.Timestamp.fromMillis(1500000000000))
    const snapshot = await firestore.getDoc(firestore.doc(db, 'users', 'staff', 'chatReadState', 'team'))
    assert.ok(snapshot.data().lastReadAt.isEqual(latest))
  } finally {
    clearTimeout(timeout)
    unsubscribe?.()
    await firestore.terminate(db)
    await firebaseApp.deleteApp(app)
  }
})
