import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isResidentCheckedIn, mergeAnnouncements, residentAnnouncementAudiences } from './announcements.js'

const alert = (id, time) => ({ id, createdAt: { toMillis: () => time } })

test('merges and orders general, barangay and selected-recipient alerts without duplicates', () => {
  const general = alert('general', 100)
  const barangay = alert('barangay', 200)
  const selected = alert('selected', 300)

  const merged = mergeAnnouncements([general], [barangay], [general, selected])

  assert.deepEqual(merged.map((announcement) => announcement.id), ['selected', 'barangay', 'general'])
})

test('keeps alerts with pending timestamps after timestamped alerts', () => {
  assert.deepEqual(
    mergeAnnouncements([{ id: 'pending', createdAt: null }], [alert('received', 100)]).map((announcement) => announcement.id),
    ['received', 'pending'],
  )
})

test('resident audiences include evacuee alerts only while checked in at a center', () => {
  for (const profile of [
    { status: 'Inactive', evacuationCenterId: 'center' },
    { status: 'Active', evacuationCenterId: '' },
    { status: 'Active' },
    { status: 'Active', evacuationCenterId: '  ' },
  ]) {
    assert.equal(isResidentCheckedIn(profile), false)
    assert.deepEqual(residentAnnouncementAudiences(profile), ['all', 'barangay', 'selected'])
  }
  const active = { status: 'Active', evacuationCenterId: 'center' }
  assert.equal(isResidentCheckedIn(active), true)
  assert.deepEqual(residentAnnouncementAudiences(active), ['all', 'barangay', 'selected', 'evacuees'])
})
