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
const queryBarangay = (barangay, auth) => request(`${base}:runQuery`, {
  structuredQuery: {
    from: [{ collectionId: 'floodProneBarangays' }],
    ...(barangay ? { where: { fieldFilter: { field: { fieldPath: 'barangay' }, op: 'EQUAL', value: string(barangay) } } } : {}),
  },
}, auth)

beforeEach(async () => {
  const clear = await request(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, null, 'owner', 'DELETE')
  assert.equal(clear.status, 200)
  const seed = await request(`${base}:commit`, { writes: [
    { update: { name: name('users/resident'), fields: { role: string('user'), barangay: string('Barangay 5') } } },
    { update: { name: name('users/admin'), fields: { role: string('admin') } } },
    { update: { name: name('floodProneBarangays/barangay-5'), fields: { barangay: string('Barangay 5') } } },
    { update: { name: name('floodProneBarangays/barangay-1'), fields: { barangay: string('Barangay 1') } } },
  ] }, 'owner')
  assert.equal(seed.status, 200, await seed.text())
})

test('residents can query their own barangay, including after its mark is removed', async () => {
  let response = await queryBarangay('Barangay 5', token('resident'))
  assert.equal(response.status, 200, await response.clone().text())
  assert.equal((await response.json()).filter((row) => row.document).length, 1)
  response = await request(`${base}/floodProneBarangays/barangay-5`, null, 'owner', 'DELETE')
  assert.equal(response.status, 200, await response.text())
  response = await queryBarangay('Barangay 5', token('resident'))
  assert.equal(response.status, 200, await response.clone().text())
  assert.equal((await response.json()).filter((row) => row.document).length, 0)
})

test('residents cannot list other barangays or the complete list', async () => {
  assert.equal((await queryBarangay('Barangay 1', token('resident'))).status, 403)
  assert.equal((await queryBarangay('', token('resident'))).status, 403)
  assert.equal((await queryBarangay('Barangay 5', '')).status, 403)
  assert.equal((await queryBarangay('', token('admin'))).status, 200)
})
