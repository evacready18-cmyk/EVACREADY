import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getMessaging } from 'firebase-admin/messaging'
import { onDocumentCreated } from 'firebase-functions/v2/firestore'
import * as logger from 'firebase-functions/logger'
import { receivesResidentAlert } from './audience.js'

initializeApp()

export const notifyResidentAlert = onDocumentCreated({
  document: 'announcements/{announcementId}',
  region: 'asia-southeast1',
}, async (event) => {
  const announcement = event.data.data()
  if (announcement.audience === 'staff') return

  const db = getFirestore()
  const residents = await db.collection('users').where('role', '==', 'user').get()
  const eligible = residents.docs.filter((resident) =>
    receivesResidentAlert(announcement, resident.id, resident.data()))
  const deviceGroups = await Promise.all(eligible.map((resident) =>
    resident.ref.collection('pushDevices').get()))
  const devices = deviceGroups.flatMap((group) => group.docs)
  let failed = 0

  for (let offset = 0; offset < devices.length; offset += 500) {
    const batch = devices.slice(offset, offset + 500)
    const result = await getMessaging().sendEachForMulticast({
      tokens: batch.map((device) => device.data().token),
      notification: {
        title: 'New EvacReady alert',
        body: 'Open Alert Notification to read the latest alert.',
      },
      android: {
        priority: 'high',
        notification: { channelId: 'resident-alerts', sound: 'default' },
      },
    })
    failed += result.failureCount
    for (const [index, response] of result.responses.entries()) {
      if (!response.success) {
        logger.error('Push delivery failed', {
          announcementId: event.params.announcementId,
          code: response.error?.code,
        })
        if (response.error?.code === 'messaging/registration-token-not-registered') {
          try {
            await batch[index].ref.delete({ lastUpdateTime: batch[index].updateTime })
          } catch (error) {
            logger.warn('Could not remove invalid push token', { error: error.message })
          }
        }
      }
    }
  }
  logger.info('Resident push delivery completed', {
    announcementId: event.params.announcementId,
    deviceCount: devices.length,
    failed,
  })
})
