import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import process from 'node:process'
import { beforeEach, test } from 'node:test'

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
  headers: { ...(auth ? { Authorization: `Bearer ${auth}` } : {}), 'Content-Type': 'application/json' },
  ...(body ? { body: JSON.stringify(body) } : {}),
})

beforeEach(async () => {
  const clear = await request(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, null, 'owner', 'DELETE')
  assert.equal(clear.status, 200)
  const seed = await request(`${base}:commit`, { writes: [
    { update: { name: name('users/staff'), fields: { role: string('staff'), barangay: string('Barangay 5') } } },
    { update: { name: name('users/other-staff'), fields: { role: string('staff'), barangay: string('Barangay 1') } } },
    { update: { name: name('users/resident'), fields: { role: string('user'), barangay: string('Barangay 5') } } },
    { update: { name: name('evacuees/resident'), fields: { barangay: string('Barangay 5'), status: string('Checked out') } } },
    { update: { name: name('evacuees/active'), fields: { barangay: string('Barangay 5'), status: string('Active') } } },
    { update: { name: name('evacueeHistory/visit'), fields: { residentUid: string('resident'), barangay: string('Barangay 5') } } },
  ] }, 'owner')
  assert.equal(seed.status, 200, await seed.text())
})

test('staff can remove a checked-out record in their barangay without deleting history', async () => {
  const response = await request(`${base}/evacuees/resident`, null, token('staff'), 'DELETE')
  assert.equal(response.status, 200, await response.text())
  assert.equal((await request(`${base}/evacuees/resident`, null, 'owner', 'GET')).status, 404)
  assert.equal((await request(`${base}/evacueeHistory/visit`, null, 'owner', 'GET')).status, 200)
})

test('active records, other barangays, and non-staff cannot be deleted', async () => {
  assert.equal((await request(`${base}/evacuees/active`, null, token('staff'), 'DELETE')).status, 403)
  assert.equal((await request(`${base}/evacuees/resident`, null, token('other-staff'), 'DELETE')).status, 403)
  assert.equal((await request(`${base}/evacuees/resident`, null, token('resident'), 'DELETE')).status, 403)
  assert.equal((await request(`${base}/evacuees/resident`, null, '', 'DELETE')).status, 403)
})
