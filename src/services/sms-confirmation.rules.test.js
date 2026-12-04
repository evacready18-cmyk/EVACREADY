import assert from 'node:assert/strict'
import process from 'node:process'
import { mock, test } from 'node:test'
import * as firebaseApp from 'firebase/app'
import * as firebaseAuth from 'firebase/auth'
import * as analytics from 'firebase/analytics'
import * as firestore from 'firebase/firestore'

const host = process.env.FIRESTORE_EMULATOR_HOST
if (!host) throw new Error('Run this test with the Firestore emulator.')
const projectId = 'demo-evacready'
const base = `http://${host}/v1/projects/${projectId}/databases/(default)/documents`
const string = (value) => ({ stringValue: value })
const boolean = (value) => ({ booleanValue: value })

test('verified eligible residents confirm once and cannot forge confirmation counts', async () => {
  const documents = {
    'users/resident': { role: string('user'), verified: boolean(true), status: string('Inactive'), barangay: string('A') },
    'users/active': { role: string('user'), verified: boolean(true), status: string('Active'), evacuationCenterId: string('center'), barangay: string('A') },
    'users/unverified': { role: string('user'), verified: boolean(false), status: string('Inactive') },
    'users/staff': { role: string('staff'), verified: boolean(true) },
    'announcements/all': { channel: string('sms'), audience: string('all'), authorUid: string('staff'), smsDelivery: { mapValue: { fields: { status: string('queued') } } } },
    'announcements/sending': { channel: string('sms'), audience: string('all'), authorUid: string('staff'), smsDelivery: { mapValue: { fields: { status: string('sending') } } } },
    'announcements/evacuees': { channel: string('sms'), audience: string('evacuees'), authorUid: string('staff'), smsDelivery: { mapValue: { fields: { status: string('queued') } } } },
    'announcements/selected': { channel: string('sms'), audience: string('selected'), authorUid: string('staff'), recipientUids: { arrayValue: { values: [string('active')] } }, smsDelivery: { mapValue: { fields: { status: string('queued') } } } },
    'announcements/web': { channel: string('web'), audience: string('all'), authorUid: string('staff') },
  }
  const seed = await fetch(`${base}:commit`, {
    method: 'POST',
    headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ writes: Object.entries(documents).map(([path, fields]) => ({
      update: { name: `projects/${projectId}/databases/(default)/documents/${path}`, fields },
    })) }),
  })
  assert.equal(seed.status, 200, await seed.text())

  const apps = []
  const databases = []
  const [hostname, port] = host.split(':')
  const database = (uid) => {
    const app = firebaseApp.initializeApp({ projectId }, `sms-confirm-${uid}`)
    apps.push(app)
    const db = firestore.getFirestore(app)
    firestore.connectFirestoreEmulator(db, hostname, Number(port), { mockUserToken: { sub: uid } })
    databases.push(db)
    return db
  }
  const resident = database('resident')
  const active = database('active')
  const unverified = database('unverified')
  const staff = database('staff')
  const auth = { currentUser: { uid: 'resident' } }
  mock.module('firebase/auth', { exports: { ...firebaseAuth, getAuth: () => auth } })
  mock.module('firebase/analytics', { exports: { ...analytics, getAnalytics: () => ({}) } })
  mock.module('firebase/firestore', { exports: { ...firestore, getFirestore: () => resident } })
  const { confirmSmsReceived, subscribeToSmsConfirmation, subscribeToSmsConfirmationCount } = await import('./firebase.js')
  const announcement = (db, id) => firestore.doc(db, 'announcements', id)
  const confirmation = (db, id, uid) => firestore.doc(db, 'announcements', id, 'smsConfirmations', uid)
  const summary = (db, id) => firestore.doc(db, 'announcements', id, 'smsConfirmationSummary', 'total')
  const confirmAs = (db, id, uid) => firestore.runTransaction(db, async (transaction) => {
    const count = await transaction.get(summary(db, id))
    transaction.set(confirmation(db, id, uid), { confirmedAt: firestore.serverTimestamp() })
    transaction.set(summary(db, id), { count: (count.exists() ? count.data().count : 0) + 1 })
  })

  let unsubscribe
  let unsubscribeCount
  try {
    const observed = new Promise((resolve, reject) => {
      unsubscribe = subscribeToSmsConfirmation('all', (confirmed) => { if (confirmed) resolve() }, reject)
    })
    const countObserved = new Promise((resolve, reject) => {
      unsubscribeCount = subscribeToSmsConfirmationCount('all', (count) => { if (count === 1) resolve() }, reject)
    })
    await Promise.all([confirmSmsReceived('all'), confirmSmsReceived('all')])
    await confirmSmsReceived('all')
    await observed
    await countObserved
    assert.equal((await firestore.getDoc(summary(resident, 'all'))).data().count, 1)
    await confirmAs(active, 'all', 'active')
    assert.equal((await firestore.getDoc(summary(staff, 'all'))).data().count, 2)
    await assert.rejects(firestore.updateDoc(summary(resident, 'all'), { count: 3 }), { code: 'permission-denied' })
    await assert.rejects(firestore.updateDoc(announcement(resident, 'all'), { smsConfirmationCount: 3 }), { code: 'permission-denied' })
    await assert.rejects(firestore.setDoc(confirmation(resident, 'all', 'active'), { confirmedAt: firestore.serverTimestamp() }), { code: 'permission-denied' })
    await assert.rejects(firestore.getDoc(confirmation(resident, 'all', 'active')), { code: 'permission-denied' })
    await assert.rejects(confirmAs(unverified, 'all', 'unverified'), { code: 'permission-denied' })
    await assert.rejects(confirmAs(staff, 'all', 'staff'), { code: 'permission-denied' })
    await confirmAs(resident, 'sending', 'resident')
    await assert.rejects(confirmAs(resident, 'evacuees', 'resident'), { code: 'permission-denied' })
    await assert.rejects(confirmAs(resident, 'selected', 'resident'), { code: 'permission-denied' })
    await assert.rejects(confirmAs(resident, 'web', 'resident'), { code: 'permission-denied' })
    await confirmAs(active, 'evacuees', 'active')
    await confirmAs(active, 'selected', 'active')
  } finally {
    unsubscribe?.()
    unsubscribeCount?.()
    await Promise.all(databases.map((db) => firestore.terminate(db)))
    await Promise.all(apps.map((app) => firebaseApp.deleteApp(app)))
  }
})
