import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import process from 'node:process'
import { beforeEach, test } from 'node:test'

const host = process.env.FIRESTORE_EMULATOR_HOST
if (!host) throw new Error('Run this test with the Firestore emulator.')

const project = 'demo-evacready'
const base = `http://${host}/v1/projects/${project}/databases/(default)/documents`
const name = (path) => `projects/${project}/databases/(default)/documents/${path}`
const token = (uid) => {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode({
    sub: uid, user_id: uid, aud: project, iss: `https://securetoken.google.com/${project}`,
    iat: now, exp: now + 3600, firebase: { sign_in_provider: 'password' },
  })}.`
}
const request = (url, body, auth = 'owner', method = 'POST') => fetch(url, {
  method,
  headers: { ...(auth ? { Authorization: `Bearer ${auth}` } : {}), 'Content-Type': 'application/json' },
  ...(body ? { body: JSON.stringify(body) } : {}),
})
const string = (value) => ({ stringValue: value })
const timestampTransform = { fieldPath: 'requestedAt', setToServerValue: 'REQUEST_TIME' }
const message = {
  subject: string('Your EvacReady password was changed'),
  text: string('Your EvacReady password was changed. If you did not make this change, reset your password and contact the EvacReady administrators.'),
}

function noticeWrites(uid, noticeId, overrides = {}) {
  return [
    { update: { name: name(`passwordNoticeLocks/${uid}`), fields: { noticeId: string(noticeId) } }, updateTransforms: [timestampTransform] },
    { update: { name: name(`passwordNoticeEmails/${noticeId}`), fields: {
      recipientUid: string(uid),
      toUids: { arrayValue: { values: [string(uid)] } },
      message: { mapValue: { fields: message } },
      ...overrides,
    } }, updateTransforms: [timestampTransform], currentDocument: { exists: false } },
  ]
}

async function commit(writes, auth) {
  return request(`${base}:commit`, { writes }, auth)
}

beforeEach(async () => {
  const clear = await request(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, null, 'owner', 'DELETE')
  assert.equal(clear.status, 200)
  const seed = await commit([
    { update: { name: name('users/resident'), fields: { role: string('user') } } },
    { update: { name: name('users/other'), fields: { role: string('user') } } },
  ], 'owner')
  assert.equal(seed.status, 200, await seed.text())
})

test('allows a resident to queue a fixed notice to their own account', async () => {
  const response = await commit(noticeWrites('resident', 'notice-1'), token('resident'))
  assert.equal(response.status, 200, await response.text())
})

test('rejects repeated notices within the cooldown', async () => {
  assert.equal((await commit(noticeWrites('resident', 'notice-1'), token('resident'))).status, 200)
  assert.equal((await commit(noticeWrites('resident', 'notice-2'), token('resident'))).status, 403)
})

test('allows another notice after the cooldown', async () => {
  const seed = await commit([{ update: { name: name('passwordNoticeLocks/resident'), fields: {
    noticeId: string('previous'),
    requestedAt: { timestampValue: new Date(Date.now() - 120000).toISOString() },
  } } }], 'owner')
  assert.equal(seed.status, 200, await seed.text())
  const response = await commit(noticeWrites('resident', 'notice-2'), token('resident'))
  assert.equal(response.status, 200, await response.text())
})

test('rejects another recipient, modified content, and unpaired writes', async () => {
  assert.equal((await commit(noticeWrites('other', 'notice-1'), token('resident'))).status, 403)
  assert.equal((await commit(noticeWrites('resident', 'notice-5', {
    toUids: { arrayValue: { values: [string('other')] } },
  }), token('resident'))).status, 403)
  assert.equal((await commit(noticeWrites('resident', 'notice-2', {
    message: { mapValue: { fields: { ...message, text: string('custom content') } } },
  }), token('resident'))).status, 403)
  const writes = noticeWrites('resident', 'notice-3')
  assert.equal((await commit([writes[0]], token('resident'))).status, 403)
  assert.equal((await commit([writes[1]], token('resident'))).status, 403)
  assert.equal((await commit(noticeWrites('resident', 'notice-4'), '')).status, 403)
})
