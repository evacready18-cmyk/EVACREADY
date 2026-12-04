import test from 'node:test'
import assert from 'node:assert/strict'
import { receivesResidentAlert } from './audience.js'
import { residentAnnouncementAudiences } from '../src/services/announcements.js'

test('all and evacuees follow resident alert visibility', () => {
  for (const profile of [
    { role: 'user', verified: true, status: 'Inactive' },
    { role: 'user', verified: true, status: 'Active', evacuationCenterId: 'center' },
    { role: 'user', verified: true, status: 'Active', evacuationCenterId: ' ' },
  ]) {
    for (const audience of ['all', 'evacuees']) {
      assert.equal(receivesResidentAlert({ audience }, 'resident', profile),
        residentAnnouncementAudiences(profile).includes(audience))
    }
  }
  assert.equal(receivesResidentAlert({ audience: 'all' }, 'resident', { role: 'user', verified: false }), false)
  assert.equal(receivesResidentAlert({ audience: 'all' }, 'staff', { role: 'staff', verified: true }), false)
})

test('barangay and selected alerts only reach their residents', () => {
  const profile = { role: 'user', verified: true, barangay: 'Barangay A' }
  assert.equal(receivesResidentAlert({ audience: 'barangay', barangay: 'Barangay A' }, 'resident', profile), true)
  assert.equal(receivesResidentAlert({ audience: 'barangay', barangay: 'Barangay B' }, 'resident', profile), false)
  assert.equal(receivesResidentAlert({ audience: 'selected', recipientUids: ['resident'] }, 'resident', profile), true)
  assert.equal(receivesResidentAlert({ audience: 'selected', recipientUids: ['other'] }, 'resident', profile), false)
  assert.equal(receivesResidentAlert({ audience: 'staff' }, 'resident', profile), false)
})
