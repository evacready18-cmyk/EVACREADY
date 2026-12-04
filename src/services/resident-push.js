import { Capacitor } from '@capacitor/core'
import { PushNotifications } from '@capacitor/push-notifications'
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from './firebase.js'

const DEVICE_ID_KEY = 'evacready-push-device-id'

export function createResidentPush(uid, onError, onOpen) {
  if (Capacitor.getPlatform() !== 'android') return null

  let active = true
  let setup
  let stopping
  const listeners = []
  const pendingWrites = new Set()
  const reportError = (error) => {
    console.error('Resident push notifications:', error)
    if (active) onError('Push notifications are unavailable. Check your notification permission and connection.')
  }

  const start = () => {
    setup = (async () => {
      listeners.push(await PushNotifications.addListener('registration', ({ value }) => {
        if (!active) return
        try {
          let deviceId = window.localStorage.getItem(DEVICE_ID_KEY)
          if (!deviceId) {
            deviceId = crypto.randomUUID()
            window.localStorage.setItem(DEVICE_ID_KEY, deviceId)
          }
          const write = setDoc(doc(db, 'users', uid, 'pushDevices', deviceId), {
            token: value,
            updatedAt: serverTimestamp(),
          })
          pendingWrites.add(write)
          write.catch(reportError).finally(() => pendingWrites.delete(write))
        } catch (error) {
          reportError(error)
        }
      }))
      listeners.push(await PushNotifications.addListener('registrationError', reportError))
      listeners.push(await PushNotifications.addListener('pushNotificationActionPerformed', () => {
        if (active) onOpen()
      }))
      const permission = await PushNotifications.requestPermissions()
      if (!active) return
      if (permission.receive !== 'granted') throw new Error('Notification permission was not granted.')
      await PushNotifications.createChannel({
        id: 'resident-alerts',
        name: 'Resident alerts',
        description: 'Emergency alerts from EvacReady',
        importance: 4,
        visibility: 0,
        vibration: true,
      })
      if (active) await PushNotifications.register()
    })()
    setup.catch(reportError)
  }

  const stop = () => {
    active = false
    if (!stopping) {
      stopping = (async () => {
        if (setup) await setup.catch(() => {})
        await Promise.allSettled([...pendingWrites])
        await Promise.all(listeners.map((listener) => listener.remove()))
      })()
    }
    return stopping
  }

  return {
    start,
    stop,
    async unregister() {
      await stop()
      const deviceId = window.localStorage.getItem(DEVICE_ID_KEY)
      await PushNotifications.unregister()
      if (deviceId) {
        try {
          await deleteDoc(doc(db, 'users', uid, 'pushDevices', deviceId))
        } catch (error) {
          console.error('Could not remove push device record:', error)
          return 'The device token was disabled, but its saved registration could not be removed.'
        }
      }
      return ''
    },
  }
}
