import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, PhoneCall, Printer } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { changeCurrentUserPassword, confirmSmsReceived, markCurrentUserNotificationsRead, queuePasswordChangeNotice, sendCurrentUserPasswordResetEmail, subscribeToAnnouncements, subscribeToFloodProneStatus, subscribeToResidentEvacueeHistory, subscribeToSmsConfirmation, subscribeToUserProfile, updateUserProfileFields } from '../../../services/firebase'
import { residentAnnouncementAudiences } from '../../../services/announcements'
import { BARANGAYS } from '../../data/barangays'
import '../css/section.css'

const EMERGENCY_HOTLINES = [
  { name: 'LDRRMO', number: '0951 682 150', tel: '+63951682150' },
  { name: 'MHO Isabela', number: '0963 156 6032', tel: '+639631566032' },
  { name: 'BFP', number: '0970 465 9383', tel: '+639704659383' },
  { name: 'PNP Isabela', number: '0999 415 476', tel: '+63999415476' },
  { name: 'NOCECO', number: '0998 570 2725', tel: '+639985702725' },
]

const sectionTitles = {
  'user-information': 'My Profile',
  'user-id': 'My ID',
  'user-request': 'Request',
  'user-announcement': 'Alert Notification',
  'user-history': 'Check-in History',
  'user-emergency-call': 'Emergency Hotline',
}

function formatHistoryDate(timestamp) {
  return timestamp?.toDate ? timestamp.toDate().toLocaleString() : 'Pending...'
}

function historyDateKey(timestamp) {
  return timestamp?.toDate ? timestamp.toDate().toISOString().slice(0, 10) : ''
}

function SmsConfirmation({ announcementId }) {
  const [confirmed, setConfirmed] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => subscribeToSmsConfirmation(announcementId, setConfirmed, (failure) => {
    console.error('Error loading SMS confirmation:', failure)
    setError('Unable to load your SMS confirmation. Please check your connection.')
  }), [announcementId])

  const confirm = async () => {
    setSaving(true)
    setError('')
    try {
      await confirmSmsReceived(announcementId)
    } catch (failure) {
      console.error('Error confirming SMS receipt:', failure)
      setError('Unable to save your confirmation. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="resident-announcement__confirmation">
      {confirmed ? <span role="status">You reported receiving this SMS.</span> : (
        <button type="button" onClick={confirm} disabled={confirmed === null || saving}>
          {saving ? 'Saving...' : confirmed === null ? 'Loading confirmation...' : 'I received the SMS'}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}

function UserSection({ page, currentUid }) {
  const title = sectionTitles[page] || 'My Profile'
  const [profile, setProfile] = useState(null)
  const [floodProneBarangay, setFloodProneBarangay] = useState('')
  const [floodStatusErrorBarangay, setFloodStatusErrorBarangay] = useState('')
  const [form, setForm] = useState({ name: '', phone: '', age: '', vulnerableSector: '', barangay: '' })
  const [isLoading, setIsLoading] = useState(page === 'user-information')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [isChangingPassword, setIsChangingPassword] = useState(false)
  const [isSendingReset, setIsSendingReset] = useState(false)
  const [resetMessage, setResetMessage] = useState(null)
  const [message, setMessage] = useState('')
  const [sectorMessage, setSectorMessage] = useState('')
  const [isSavingSector, setIsSavingSector] = useState(false)
  const [announcementState, setAnnouncementState] = useState({ scope: null, items: [], ready: false, hasError: false })
  const [notificationReadError, setNotificationReadError] = useState('')
  const [history, setHistory] = useState([])
  const [historySearch, setHistorySearch] = useState('')
  const [historyStatusFilter, setHistoryStatusFilter] = useState('All')
  const [historyDateFilter, setHistoryDateFilter] = useState('')
  const hasProfile = Boolean(profile)
  const announcementScope = useMemo(() => ({ currentUid, barangay: profile?.barangay, status: profile?.status, evacuationCenterId: profile?.evacuationCenterId, page }), [currentUid, profile?.barangay, profile?.status, profile?.evacuationCenterId, page])
  const announcementStatus = announcementState.scope === announcementScope ? announcementState : null
  const announcements = announcementStatus?.items || []

  useEffect(() => {
    if (!currentUid) return undefined

    setIsLoading(true)
    const unsubscribe = subscribeToUserProfile(currentUid, (nextProfile) => {
      setProfile(nextProfile)
      setForm({
        name: nextProfile?.name || '',
        phone: nextProfile?.phone || '',
        age: nextProfile?.age ? String(nextProfile.age) : '',
        vulnerableSector: nextProfile?.vulnerableSector || 'None',
        barangay: nextProfile?.barangay || '',
      })
      setIsLoading(false)
    })
    return unsubscribe
  }, [page, currentUid])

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
    if (page !== 'user-announcement' || !announcementScope.currentUid || !hasProfile) return undefined
    return subscribeToAnnouncements((items, status) => {
      setAnnouncementState({ scope: announcementScope, items, ...status })
    }, residentAnnouncementAudiences(announcementScope), announcementScope.barangay, null, true)
  }, [page, announcementScope, hasProfile])

  useEffect(() => {
    if (page !== 'user-announcement' || !announcementStatus?.ready || announcementStatus.hasError) return undefined
    const newest = announcementStatus.items.find((announcement) => announcement.createdAt?.toMillis?.())
    if (!newest || newest.createdAt.toMillis() <= (profile?.lastNotificationReadAt?.toMillis?.() || 0)) return undefined

    const markVisibleAlertsRead = () => {
      if (document.visibilityState !== 'visible') return
      markCurrentUserNotificationsRead(newest.createdAt).then(() => setNotificationReadError('')).catch((error) => {
        console.error('Error marking notifications as read:', error)
        setNotificationReadError('Unable to save which alerts you have seen. Please check your connection.')
      })
    }
    markVisibleAlertsRead()
    document.addEventListener('visibilitychange', markVisibleAlertsRead)
    return () => document.removeEventListener('visibilitychange', markVisibleAlertsRead)
  }, [page, announcementStatus, profile?.lastNotificationReadAt])

  useEffect(() => {
    if (page !== 'user-history' || !currentUid) return undefined
    return subscribeToResidentEvacueeHistory(currentUid, setHistory)
  }, [page, currentUid])

  const filteredHistory = useMemo(() => {
    const query = historySearch.trim().toLowerCase()
    return history.filter((record) => {
      const matchesSearch = !query || (record.centerName || '').toLowerCase().includes(query)
      const matchesStatus = historyStatusFilter === 'All' || record.status === historyStatusFilter
      const matchesDate = !historyDateFilter ||
        historyDateKey(record.checkedInAt) === historyDateFilter ||
        historyDateKey(record.checkedOutAt) === historyDateFilter
      return matchesSearch && matchesStatus && matchesDate
    })
  }, [history, historySearch, historyStatusFilter, historyDateFilter])

  const activeHistoryCount = history.filter((record) => record.status === 'Active').length
  const checkedOutHistoryCount = history.filter((record) => record.status === 'Checked out').length

  const handleChangeVulnerableSector = async () => {
    if (!currentUid || !form.vulnerableSector) return
    setIsSavingSector(true)
    setSectorMessage('')
    try {
      await updateUserProfileFields(currentUid, { vulnerableSector: form.vulnerableSector })
      setSectorMessage('Vulnerable sector updated.')
    } catch (error) {
      setSectorMessage(error.message || 'Unable to update vulnerable sector.')
    } finally {
      setIsSavingSector(false)
    }
  }

  const handleChangePassword = async (event) => {
    event.preventDefault()
    if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[^A-Za-z0-9]/.test(newPassword)) {
      setMessage('Password must be at least 8 characters and contain an uppercase letter and a special character.')
      return
    }
    if (newPassword !== confirmPassword) {
      setMessage('Passwords do not match.')
      return
    }

    setIsChangingPassword(true)
    setMessage('')
    try {
      await changeCurrentUserPassword(newPassword)
      setNewPassword('')
      setConfirmPassword('')
    } catch (error) {
      setMessage(error.code === 'auth/requires-recent-login'
        ? 'Please sign out and sign in again before changing your password.'
        : error.message || 'Unable to update your password.')
      setIsChangingPassword(false)
      return
    }

    if (import.meta.env.VITE_PASSWORD_CHANGE_EMAIL_ENABLED !== 'true') {
      setMessage('Password updated. Email notices are not configured.')
      setIsChangingPassword(false)
      return
    }

    try {
      await queuePasswordChangeNotice()
      setMessage('Password updated. An email notice was queued; delivery is not yet confirmed.')
    } catch (error) {
      console.error('Error queuing password-change notice:', error)
      setMessage('Password updated, but the email notice could not be queued. Please contact an administrator.')
    } finally {
      setIsChangingPassword(false)
    }
  }

  const handleSendResetLink = async () => {
    setIsSendingReset(true)
    setResetMessage(null)
    try {
      await sendCurrentUserPasswordResetEmail()
      setResetMessage({ type: 'success', text: 'Reset link requested. Check your email and spam folder; delivery is not guaranteed. Your password has not changed yet.' })
    } catch (error) {
      setResetMessage({ type: 'error', text: error.message || 'Unable to request a password reset email.' })
    } finally {
      setIsSendingReset(false)
    }
  }

  return (
    <section className="home-page">
      <header className="home-header">
        <div>
          <p className="home-subtitle">Resident workspace</p>
          <h1>{title}</h1>
        </div>
      </header>
      {page === 'user-information' && (
        <div className="resident-profile-layout">
          <section className="resident-profile-panel">
            <div className="resident-profile-panel__heading">
              <div>
                <p className="resident-profile-panel__eyebrow">Resident profile</p>
                <h2>Your details</h2>
              </div>
              <div className="resident-profile-panel__badges">
                <span className="resident-profile-panel__status">{profile?.status || 'Inactive'}</span>
                <span className={`resident-profile-panel__verification${profile?.verified ? ' verified' : ''}`}>
                  {profile?.verified ? 'Verified account' : 'Pending verification'}
                </span>
              </div>
            </div>
            {isLoading ? (
              <p className="resident-profile-loading">Loading profile...</p>
            ) : (
              <>
                {profile && (
                  <p className={`resident-profile-verification-notice${profile.verified ? ' verified' : ''}`} role="status">
                    {profile.verified
                      ? 'Your account has been verified. You can now access the full system.'
                      : 'Your account is still being verified. Please wait for verification before using the full system.'}
                  </p>
                )}
                <div className="resident-profile-form">
                  <label>
                    Full name
                    <input name="name" value={form.name} readOnly aria-readonly="true" autoComplete="name" required />
                  </label>
                  <label>
                    Email address
                    <input value={profile?.email || ''} type="email" readOnly aria-readonly="true" />
                  </label>
                  <label>
                    Phone number
                    <input name="phone" value={form.phone} readOnly aria-readonly="true" type="tel" autoComplete="tel" required />
                  </label>
                  <label>
                    Age
                    <input name="age" value={form.age} readOnly aria-readonly="true" type="number" required />
                  </label>
                  <label>
                    Vulnerable sector
                    <select
                      name="vulnerableSector"
                      value={form.vulnerableSector}
                      onChange={(event) => {
                        setForm((current) => ({ ...current, vulnerableSector: event.target.value }))
                        setSectorMessage('')
                      }}
                      required
                    >
                      <option value="">Select vulnerable sector</option>
                      <option value="None">None</option>
                      <option value="Senior Citizen">Senior Citizen</option>
                      <option value="Person with Disability">Person with Disability</option>
                      <option value="Pregnant Woman">Pregnant Woman</option>
                      <option value="Lactating Mother">Lactating Mother</option>
                      <option value="Infant/Child">Infant/Child</option>
                      <option value="Solo Parent">Solo Parent</option>
                      <option value="Indigenous People">Indigenous People</option>
                    </select>
                  </label>
                  <div className="resident-sector-actions">
                    <button
                      type="button"
                      className="resident-profile-save"
                      onClick={handleChangeVulnerableSector}
                      disabled={isSavingSector || form.vulnerableSector === (profile?.vulnerableSector || '')}
                    >
                      {isSavingSector ? 'Saving...' : 'Save vulnerable sector'}
                    </button>
                    {sectorMessage && (
                      <p className={`resident-profile-message${sectorMessage === 'Vulnerable sector updated.' ? ' success' : ''}`} role="status">
                        {sectorMessage}
                      </p>
                    )}
                  </div>
                  <label>
                    Barangay
                    <select name="barangay" value={form.barangay} disabled required>
                      <option value="">Select barangay</option>
                      {BARANGAYS.map((barangay) => <option key={barangay} value={barangay}>{barangay}</option>)}
                    </select>
                  </label>
                </div>
                <form className="resident-profile-form resident-password-form" onSubmit={handleChangePassword}>
                  <h3>Change password</h3>
                  <label>
                    Account email
                    <input type="email" name="username" value={profile?.email || ''} autoComplete="username" readOnly />
                  </label>
                  <label>
                    New password
                    <span className="password-input-wrap">
                      <input type={showNewPassword ? 'text' : 'password'} name="new-password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" minLength={8} required />
                      <button type="button" className="password-toggle" onClick={() => setShowNewPassword((value) => !value)} aria-label={showNewPassword ? 'Hide password' : 'Show password'}>{showNewPassword ? 'Hide' : 'Show'}</button>
                    </span>
                  </label>
                  <label>
                    Confirm new password
                    <span className="password-input-wrap">
                      <input type={showConfirmPassword ? 'text' : 'password'} name="confirm-new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={8} required />
                      <button type="button" className="password-toggle" onClick={() => setShowConfirmPassword((value) => !value)} aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}>{showConfirmPassword ? 'Hide' : 'Show'}</button>
                    </span>
                  </label>
                  {message && <p className={`resident-profile-message${message.startsWith('Password updated.') ? ' success' : ''}`} role="status">{message}</p>}
                  <button type="submit" className="resident-profile-save" disabled={isChangingPassword}>
                    {isChangingPassword ? 'Updating...' : 'Update password'}
                  </button>
                </form>
                <div className="resident-password-reset">
                  <p>For email/password accounts, receive a link to change your password by email instead.</p>
                  <button type="button" className="resident-profile-save" onClick={handleSendResetLink} disabled={isSendingReset}>
                    {isSendingReset ? 'Requesting...' : 'Email me a password reset link'}
                  </button>
                  {resetMessage && <p className={`resident-profile-message${resetMessage.type === 'success' ? ' success' : ''}`} role="status">{resetMessage.text}</p>}
                </div>
              </>
            )}
          </section>
          <section className="resident-profile-qr">
            {profile?.barangay && (floodProneBarangay === profile.barangay || floodStatusErrorBarangay === profile.barangay) && (
              <p className="resident-profile-flood-warning" role={floodStatusErrorBarangay === profile.barangay ? 'alert' : 'status'}>
                <AlertTriangle aria-hidden="true" size={20} />
                <span>
                  {floodProneBarangay === profile.barangay
                    ? <><strong>Flood-prone barangay</strong>{profile.barangay} is marked as a flood-prone area. Follow local alerts and evacuation guidance.</>
                    : <strong>Flood-prone status unavailable</strong>}
                  {floodStatusErrorBarangay === profile.barangay && 'Unable to update the status. Check your connection.'}
                </span>
              </p>
            )}
            <div className="resident-id-card">
              <div className="resident-id-card__header">
                <div>
                  <p>EvacReady</p>
                  <h2>Resident ID</h2>
                </div>
                <span className={`resident-id-card__verification${profile?.verified ? ' verified' : ''}`}>
                  {profile?.verified ? 'Verified' : 'Pending'}
                </span>
              </div>
              <p className="resident-id-card__name">{profile?.name || 'Resident'}</p>
              <div className="resident-id-card__body">
                <div className="resident-id-card__details">
                  <p>{profile?.barangay || 'Barangay not recorded'}</p>
                  <p>{profile?.age ? `Age: ${profile.age}` : 'Age not recorded'}</p>
                  <p>{profile?.vulnerableSector || 'Vulnerable sector not recorded'}</p>
                  <p>{profile?.phone || 'Phone not recorded'}</p>
                </div>
                <div className="resident-id-card__code">
                  {currentUid && <QRCodeSVG value={currentUid} size={118} level="M" includeMargin />}
                  <span>Scan for check-in or check-out</span>
                </div>
              </div>
              <p className="resident-id-card__footer">Emergency resident identification</p>
            </div>
            <button className="resident-profile-save resident-id-print" type="button" onClick={() => window.print()}>
              <Printer aria-hidden="true" size={17} />
              Print resident ID
            </button>
          </section>
        </div>
      )}
      {page === 'user-id' && (
        <div className="resident-id-section">
          <section className="resident-profile-panel">
            <div className="resident-profile-panel__heading">
              <div>
                <p className="resident-profile-panel__eyebrow">Identification</p>
                <h2>My uploaded ID</h2>
              </div>
              <span className={`resident-profile-panel__verification${profile?.verified ? ' verified' : ''}`}>
                {profile?.verified ? 'Verified account' : 'Pending verification'}
              </span>
            </div>
            <div className="resident-id-details">
              <div className="resident-id-details__photo">
                {profile?.idPhotoUrl ? (
                  <a href={profile.idPhotoUrl} target="_blank" rel="noopener noreferrer">
                    <img src={profile.idPhotoUrl} alt="Uploaded identification document" />
                  </a>
                ) : (
                  <span className="resident-id-card__photo-placeholder">No ID photo uploaded</span>
                )}
              </div>
              <div className="resident-id-details__info">
                <p><strong>ID type</strong>{profile?.idType || 'Not recorded'}</p>
                <p><strong>ID number</strong>{profile?.idNumber || 'Not recorded'}</p>
                <p><strong>Name</strong>{profile?.name || 'Not recorded'}</p>
                <p><strong>Age</strong>{profile?.age || 'Not recorded'}</p>
                <p><strong>Vulnerable sector</strong>{profile?.vulnerableSector || 'Not recorded'}</p>
                <p><strong>Barangay</strong>{profile?.barangay || 'Not recorded'}</p>
                <p><strong>Phone number</strong>{profile?.phone || 'Not recorded'}</p>
              </div>
            </div>
          </section>
        </div>
      )}
      {page !== 'user-information' && page !== 'user-id' && (
        page === 'user-announcement' ? (
          <section className="resident-announcements">
            {announcementStatus?.hasError && (
              <p className="resident-announcements__empty" role="alert">Some alerts could not be loaded. Please check your connection.</p>
            )}
            {notificationReadError && <p className="resident-announcements__empty" role="alert">{notificationReadError}</p>}
            {announcements.length === 0 ? (
              !announcementStatus?.hasError && <p className="resident-announcements__empty">{announcementStatus?.ready ? 'No alert notifications have been published yet.' : 'Loading alert notifications...'}</p>
            ) : announcements.map((announcement) => (
              <article className={`resident-announcement resident-announcement--${announcement.priority || 'medium'}`} key={announcement.id}>
                <div className="resident-announcement__heading">
                  <div>
                    <p>{announcement.type || 'Information'} · {announcement.audience === 'evacuees' ? 'Evacuees' : announcement.audience === 'barangay' ? announcement.barangay : 'All residents'}</p>
                    <h2>{announcement.title}</h2>
                  </div>
                  <div className="resident-announcement__actions">
                    <time>{announcement.createdAt?.toDate ? announcement.createdAt.toDate().toLocaleDateString() : 'Sending...'}</time>
                  </div>
                </div>
                <p className="resident-announcement__message">{announcement.message}</p>
                {announcement.channel === 'sms' &&
                  <SmsConfirmation key={`${currentUid}:${announcement.id}`} announcementId={announcement.id} />}
              </article>
            ))}
          </section>
        ) : page === 'user-history' ? (
          <section className="resident-history">
            <div className="resident-history__metrics">
              <article className="resident-history__metric">
                <p>Total visits</p>
                <span>{history.length}</span>
              </article>
              <article className="resident-history__metric">
                <p>Currently active</p>
                <span>{activeHistoryCount}</span>
              </article>
              <article className="resident-history__metric">
                <p>Checked out</p>
                <span>{checkedOutHistoryCount}</span>
              </article>
            </div>
            <div className="resident-history__controls">
              <input
                type="search"
                placeholder="Search evacuation center"
                value={historySearch}
                onChange={(event) => setHistorySearch(event.target.value)}
              />
              <input
                type="date"
                value={historyDateFilter}
                onChange={(event) => setHistoryDateFilter(event.target.value)}
                aria-label="Filter by check-in or check-out date"
              />
              <select value={historyStatusFilter} onChange={(event) => setHistoryStatusFilter(event.target.value)}>
                <option value="All">All transactions</option>
                <option value="Active">Active check-ins</option>
                <option value="Checked out">Checked out</option>
              </select>
            </div>
            <div className="resident-history__table-wrap">
              <table className="resident-history__table">
                <thead>
                  <tr>
                    <th>EVACUATION CENTER</th>
                    <th>CHECK-IN TIME</th>
                    <th>CHECK-OUT TIME</th>
                    <th>STATUS</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredHistory.map((record) => (
                    <tr key={record.id}>
                      <td>{record.centerName || 'Evacuation Center'}</td>
                      <td>{formatHistoryDate(record.checkedInAt)}</td>
                      <td>{record.checkedOutAt ? formatHistoryDate(record.checkedOutAt) : 'Still checked in'}</td>
                      <td>
                        <span className={`resident-history__status resident-history__status--${(record.status || 'active').toLowerCase().replace(/\s+/g, '-')}`}>
                          {record.status || 'Active'}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {!filteredHistory.length && (
                    <tr><td colSpan="4">No check-in or check-out records found.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : page === 'user-emergency-call' ? (
          <section className="resident-emergency">
            <p className="resident-emergency__hint">Tap a hotline to call for help immediately.</p>
            <div className="resident-emergency__list">
              {EMERGENCY_HOTLINES.map((hotline) => (
                <a className="resident-emergency__item" key={hotline.tel} href={`tel:${hotline.tel}`}>
                  <span className="resident-emergency__icon"><PhoneCall aria-hidden="true" size={22} strokeWidth={2.5} /></span>
                  <span className="resident-emergency__details">
                    <strong>{hotline.name}</strong>
                    <span>{hotline.number}</span>
                  </span>
                </a>
              ))}
            </div>
          </section>
        ) : (
          <section className="panel" style={{ maxWidth: '720px', maxHeight: 'none' }}>
            <h2>{title}</h2>
            <p>This resident section is ready for its workflow and data.</p>
          </section>
        )
      )}
    </section>
  )
}

export default UserSection
