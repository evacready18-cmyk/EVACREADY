import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mergeAnnouncements } from './announcements.js'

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
