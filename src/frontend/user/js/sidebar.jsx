import { useEffect, useState } from 'react'
import { AlertTriangle, Bell, History, IdCard, Menu, PhoneCall, UserRound } from 'lucide-react'
import '../css/sidebar.css'
import { subscribeToAnnouncements, subscribeToDismissedAnnouncements, subscribeToFloodProneStatus, subscribeToUserProfile } from '../../../services/firebase'
import { residentAnnouncementAudiences } from '../../../services/announcements'

const userLinks = [
  { text: 'My Profile', page: 'user-information', Icon: UserRound },
  { text: 'My ID', page: 'user-id', Icon: IdCard },
  { text: 'Alert Notification', page: 'user-announcement' },
  { text: 'Check-in History', page: 'user-history', Icon: History },
  { text: 'Emergency Hotline', page: 'user-emergency-call', Icon: PhoneCall },
]

function UserSidebar({ current, currentUid, navigate, onLogout, isVerified }) {
  const [profile, setProfile] = useState(null)
  const [floodProneBarangay, setFloodProneBarangay] = useState('')
  const [floodStatusErrorBarangay, setFloodStatusErrorBarangay] = useState('')
  const [unreadCount, setUnreadCount] = useState(0)
  const [notificationError, setNotificationError] = useState(false)
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [dismissedNotificationIds, setDismissedNotificationIds] = useState([])
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => {
    try {
      return JSON.parse(window.localStorage.getItem('evacready-settings') || '{}').notifications !== false
    } catch {
      return true
    }
  })

  useEffect(() => {
    const updateNotificationSetting = (event) => setNotificationsEnabled(event.detail?.notifications !== false)
    window.addEventListener('evacready-settings-changed', updateNotificationSetting)
    return () => window.removeEventListener('evacready-settings-changed', updateNotificationSetting)
  }, [])

  useEffect(() => {
    if (!currentUid) return undefined
    return subscribeToUserProfile(currentUid, setProfile)
  }, [currentUid])

  useEffect(() => {
    const barangay = profile?.barangay
    if (!barangay) return undefined
    return subscribeToFloodProneStatus(barangay, (isFloodProne) => {
      setFloodProneBarangay(isFloodProne ? barangay : '')
      setFloodStatusErrorBarangay('')
    }, () => {
      setFloodStatusErrorBarangay(barangay)
    })
  }, [profile?.barangay])

  useEffect(() => {
    if (!profile) return undefined
    return subscribeToAnnouncements((announcements, status) => {
      const lastReadTime = profile.lastNotificationReadAt?.toMillis?.() || 0
      setNotificationError(status.hasError)
      setUnreadCount(announcements.filter((announcement) =>
        !dismissedNotificationIds.includes(announcement.id) &&
        (announcement.createdAt?.toMillis?.() || 0) > lastReadTime,
      ).length)
    }, residentAnnouncementAudiences(profile), profile.barangay, null, true)
  }, [profile, dismissedNotificationIds])

  useEffect(() => {
    if (!currentUid) return undefined
    return subscribeToDismissedAnnouncements(setDismissedNotificationIds)
  }, [currentUid])

  const handleNavigate = (page) => {
    navigate(page)
    setIsMenuOpen(false)
  }

  const showNotificationBadge = isVerified && notificationsEnabled && (notificationError || unreadCount > 0)
  const notificationLabel = notificationError
    ? 'Alert count unavailable'
    : `${unreadCount} unread ${unreadCount === 1 ? 'alert' : 'alerts'}`
  const notificationBadge = notificationError ? '!' : unreadCount > 99 ? '99+' : unreadCount

  return (
    <aside className={`user-sidebar${isMenuOpen ? ' user-sidebar--open' : ''}`}>
      <div className="user-sidebar__topbar">
        <button
          className="user-sidebar__menu-toggle"
          type="button"
          aria-label={`${isMenuOpen ? 'Close menu' : 'Open menu'}${showNotificationBadge ? `. ${notificationLabel}` : ''}`}
          aria-expanded={isMenuOpen}
          onClick={() => setIsMenuOpen((open) => !open)}
        >
          <Menu aria-hidden="true" size={22} strokeWidth={2.5} />
          {showNotificationBadge && <span className="user-sidebar__notification-count" aria-hidden="true">{notificationBadge}</span>}
        </button>
        <span className="user-sidebar__brand system-brand">
          <img className="system-brand__logo" src="/evacready-logo.png?v=2" alt="" />
          EVACREADY
        </span>
        <button
          className="user-sidebar__profile-shortcut"
          type="button"
          aria-label="My profile"
          onClick={() => handleNavigate('user-information')}
        >
          <UserRound aria-hidden="true" size={20} strokeWidth={2.5} />
        </button>
      </div>
      {profile?.barangay && (floodProneBarangay === profile.barangay || floodStatusErrorBarangay === profile.barangay) && (
        <div className="user-sidebar__flood-indicator" role={floodStatusErrorBarangay === profile.barangay ? 'alert' : 'status'}>
          <AlertTriangle aria-hidden="true" size={20} />
          <span>
            <strong>{floodProneBarangay === profile.barangay ? 'FLOOD-PRONE AREA' : 'FLOOD STATUS UNAVAILABLE'}</strong>
            <small>{profile.barangay}</small>
            {floodStatusErrorBarangay === profile.barangay && <small>Unable to update status. Check your connection.</small>}
          </span>
        </div>
      )}
      <div className="user-sidebar__panel">
        <nav className="user-sidebar__nav" aria-label="Resident navigation">
          {userLinks.filter((link) => isVerified || link.page === 'user-information').map((link) => (
            <a
              className={`user-sidebar__link${current === link.page ? ' active' : ''}`}
              href="#"
              key={link.page}
              aria-label={link.page === 'user-announcement' && notificationsEnabled ? `${link.text}. ${notificationLabel}` : undefined}
              title={link.page === 'user-announcement' && notificationsEnabled ? notificationLabel : undefined}
              onClick={(event) => {
                event.preventDefault()
                handleNavigate(link.page)
              }}
            >
              {link.page === 'user-announcement' ? (
                <>
                  <span>{link.text}</span>
                  <span className="user-sidebar__notification-bell" aria-hidden="true">
                    <Bell aria-hidden="true" size={19} strokeWidth={2.5} />
                    {showNotificationBadge && (
                      <span className="user-sidebar__notification-count">
                        {notificationBadge}
                      </span>
                    )}
                  </span>
                </>
              ) : (
                <>
                  <span>{link.text}</span>
                  <link.Icon className="user-sidebar__menu-icon" aria-hidden="true" size={19} strokeWidth={2.5} />
                </>
              )}
            </a>
          ))}
        </nav>
        <button className="user-sidebar__logout" type="button" onClick={onLogout}>
          Log out
        </button>
      </div>
    </aside>
  )
}

export default UserSidebar
