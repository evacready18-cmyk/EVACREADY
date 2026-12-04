import assert from 'node:assert/strict'
import process from 'node:process'
import { test } from 'node:test'
import { initializeApp, deleteApp } from 'firebase/app'
import { connectFirestoreEmulator, deleteDoc, doc, getDoc, getFirestore, serverTimestamp, setDoc, terminate } from 'firebase/firestore'

const host = process.env.FIRESTORE_EMULATOR_HOST
if (!host) throw new Error('Run this test with the Firestore emulator.')
const projectId = 'demo-evacready'
const base = `http://${host}/v1/projects/${projectId}/databases/(default)/documents`

test('only verified residents can register and manage their own valid push devices', async () => {
  const seed = await fetch(`${base}:commit`, {
    method: 'POST',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ writes: [
      ['resident', 'user', true], ['unverified', 'user', false], ['staff', 'staff', true],
    ].map(([uid, role, verified]) => ({ update: {
      name: `projects/${projectId}/databases/(default)/documents/users/${uid}`,
      fields: { role: { stringValue: role }, verified: { booleanValue: verified } },
    } })) }),
  })
  assert.equal(seed.status, 200, await seed.text())

  const apps = []
  const databases = []
  const [hostname, port] = host.split(':')
  const database = (uid) => {
    const app = initializeApp({ projectId }, `push-${uid}`)
    apps.push(app)
    const db = getFirestore(app)
    connectFirestoreEmulator(db, hostname, Number(port), { mockUserToken: { sub: uid } })
    databases.push(db)
    return db
  }
  const resident = database('resident')
  const other = database('other')
  const unverified = database('unverified')
  const staff = database('staff')
  const ref = (db, uid) => doc(db, 'users', uid, 'pushDevices', 'device-1')
  const valid = () => ({ token: 'test-token', updatedAt: serverTimestamp() })
  try {
    await setDoc(ref(resident, 'resident'), valid())
    assert.equal((await getDoc(ref(resident, 'resident'))).data().token, 'test-token')
    await assert.rejects(getDoc(ref(other, 'resident')), { code: 'permission-denied' })
    await assert.rejects(setDoc(ref(other, 'resident'), valid()), { code: 'permission-denied' })
    await assert.rejects(setDoc(ref(unverified, 'unverified'), valid()), { code: 'permission-denied' })
    await assert.rejects(setDoc(ref(staff, 'staff'), valid()), { code: 'permission-denied' })
    await assert.rejects(setDoc(ref(resident, 'resident'), { ...valid(), extra: true }), { code: 'permission-denied' })
    await assert.rejects(setDoc(ref(resident, 'resident'), { ...valid(), token: '' }), { code: 'permission-denied' })
    await deleteDoc(ref(resident, 'resident'))
  } finally {
    await Promise.all(databases.map((db) => terminate(db)))
    await Promise.all(apps.map((app) => deleteApp(app)))
  }
})
