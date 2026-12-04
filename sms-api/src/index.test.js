import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker from './index.js'

const env = {
  FIREBASE_PROJECT_ID: 'test-project',
  FIREBASE_API_KEY: 'test-key',
  IPROG_SMS_API_TOKEN: 'test-token',
}

for (const { audience, role, status, centerId, providerAccepted, allowed } of [
  { audience: 'selected', role: 'user', providerAccepted: true, allowed: true },
  { audience: 'selected', role: 'user', providerAccepted: false, allowed: true },
  { audience: 'all', role: 'user', status: 'Inactive', providerAccepted: true, allowed: true },
  { audience: 'all', role: 'user', status: 'Active', centerId: 'center', providerAccepted: true, allowed: true },
  { audience: 'all', role: 'staff', providerAccepted: true, allowed: false },
  { audience: 'evacuees', role: 'user', status: 'Active', centerId: 'center', providerAccepted: true, allowed: true },
  { audience: 'evacuees', role: 'user', status: 'Active', providerAccepted: true, allowed: false },
  { audience: 'evacuees', role: 'user', status: 'Inactive', centerId: 'center', providerAccepted: true, allowed: false },
  { audience: 'staff', role: 'staff', providerAccepted: true, allowed: true },
  { audience: 'staff', role: 'user', providerAccepted: true, allowed: false },
]) {
  test(`${audience} SMS ${allowed ? 'accepts' : 'rejects'} ${role} ${status || ''}${centerId ? ' at a center' : ''}${!providerAccepted ? ' when IPROG fails' : ''}`, async () => {
    const originalFetch = globalThis.fetch
    let log
    let announcementDelivery
    let logUpdateUrl
    let logUpdateFields
    const sender = { role: { stringValue: 'admin' } }
    const recipient = {
      role: { stringValue: role },
      phone: { stringValue: '09123456789' },
      ...(status && { status: { stringValue: status } }),
      ...(centerId && { evacuationCenterId: { stringValue: centerId } }),
    }

    globalThis.fetch = async (input, options = {}) => {
      const url = new URL(input)
      const body = options.body ? JSON.parse(options.body) : null
      const json = (value, status = 200) => Response.json(value, { status })

      if (url.hostname === 'identitytoolkit.googleapis.com') {
        return json({ users: [{ localId: 'sender' }] })
      }
      if (url.hostname === 'www.iprogsms.com') {
        await new Promise((resolve) => setTimeout(resolve, 20))
        return providerAccepted
          ? json({ status: 200, message_id: 'message-1', message: 'Accepted' })
          : json({ status: 400, message: 'Invalid mobile number' }, 400)
      }
      if (url.pathname.endsWith('/documents:batchGet')) {
        return json([
          { found: { name: 'projects/test/databases/(default)/documents/users/sender', fields: sender } },
          { found: { name: 'projects/test/databases/(default)/documents/users/recipient', fields: recipient } },
        ])
      }
      if (url.pathname.endsWith('/smsDeliveryLogs/recipient')) {
        if (url.searchParams.get('currentDocument.exists') === 'false') {
          log = body.fields
          return json({ fields: log })
        }
        logUpdateUrl = url
        logUpdateFields = body.fields
        const mask = url.searchParams.getAll('updateMask.fieldPaths')
        const updated = mask.length
          ? { ...log, ...Object.fromEntries(mask.map((field) => [field, body.fields[field]])) }
          : body.fields
        if (JSON.stringify(updated.createdAt) !== JSON.stringify(log.createdAt)) {
          return json({ error: 'Permission denied' }, 403)
        }
        log = updated
        return json({ fields: log })
      }
      if (url.pathname.endsWith('/announcements/alert-1')) {
        if (options.method === 'PATCH') {
          announcementDelivery = body.fields
          return json({ fields: announcementDelivery, updateTime: '2026-01-01T00:00:01Z' })
        }
        return json({
          updateTime: '2026-01-01T00:00:00Z',
          fields: {
            channel: { stringValue: 'sms' },
            audience: { stringValue: audience },
            authorUid: { stringValue: 'sender' },
            recipientUids: { arrayValue: { values: [{ stringValue: 'recipient' }] } },
            title: { stringValue: 'Warning' },
            message: { stringValue: 'Test alert' },
          },
        })
      }
      throw new Error(`Unexpected request: ${url}`)
    }

    try {
      const request = new Request('https://worker.example/api/send-alert', {
        method: 'POST',
        headers: { Authorization: 'Bearer test-firebase-token', 'Content-Type': 'application/json' },
        body: JSON.stringify({ announcementId: 'alert-1', recipientUids: ['recipient'], batchIndex: 0, totalBatches: 1 }),
      })
      const response = await worker.fetch(request, env)
      const result = await response.json()

      assert.equal(response.status, allowed ? 200 : 403, JSON.stringify(result))
      if (!allowed) {
        assert.equal(log, undefined)
        return
      }
      assert.equal(result.delivery.status, providerAccepted ? 'queued' : 'failed')
      assert.equal(result.delivery.warning, undefined)
      assert.equal(log.status.stringValue, providerAccepted ? 'queued' : 'failed')
      assert.equal(logUpdateUrl.searchParams.get('currentDocument.exists'), 'true')
      assert.deepEqual(logUpdateUrl.searchParams.getAll('updateMask.fieldPaths').sort(), [
        'errorCode', 'providerMessage', 'providerMessageId', 'providerResponse', 'providerStatus', 'status', 'updatedAt',
      ])
      assert.equal(Object.hasOwn(logUpdateFields, 'createdAt'), false)
      assert.equal(announcementDelivery.smsDelivery.mapValue.fields.status.stringValue, providerAccepted ? 'queued' : 'failed')
    } finally {
      globalThis.fetch = originalFetch
    }
  })
}
