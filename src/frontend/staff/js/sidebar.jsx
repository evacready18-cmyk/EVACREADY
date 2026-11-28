import { useEffect, useMemo, useState } from 'react'
import { Menu, X } from 'lucide-react'
import { subscribeToUsers } from '../../../services/firebase'
import '../css/sidebar.css'

const staffLinks = [
  { text: 'Evacuees', page: 'staff-evacuees' },
  { text: 'User Management', page: 'staff-usermanagement' },
  { text: 'Alert', page: 'staff-alert' },
  { text: 'System Notification', page: 'staff-notifications' },
  { text: 'Evacuation Center', page: 'staff-evacuation-center' },
  { text: 'Reports', page: 'staff-report' },
  { text: 'Settings', page: 'staff-settings' },
]

function StaffSidebar({ current, navigate, onLogout, barangay }) {
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [verificationStatus, setVerificationStatus] = useState({ scope: null, count: 0, error: false })
  const scope = useMemo(() => ({ barangay }), [barangay])

  useEffect(() => {
    if (!scope.barangay?.trim()) return undefined

    return subscribeToUsers({ role: 'User', barangay: scope.barangay }, (users) => {
      setVerificationStatus({ scope, count: users.filter((user) => !user.verified).length, error: false })
    }, () => {
      setVerificationStatus({ scope, count: 0, error: true })
    })
  }, [scope])

  const hasBarangay = Boolean(barangay?.trim())
  const isLoadingVerification = hasBarangay && verificationStatus.scope !== scope
  const verificationError = !hasBarangay || (!isLoadingVerification && verificationStatus.error)
  const pendingCount = !isLoadingVerification && !verificationError ? verificationStatus.count : 0
  const verificationLabel = verificationError
    ? 'Pending verification count unavailable'
    : isLoadingVerification
      ? 'Checking accounts awaiting verification'
      : `${pendingCount} ${pendingCount === 1 ? 'account' : 'accounts'} awaiting verification`
  const verificationBadge = verificationError ? '!' : isLoadingVerification ? '…' : pendingCount > 99 ? '99+' : pendingCount
  const showVerificationBadge = verificationError || isLoadingVerification || pendingCount > 0

  const handleNavigate = (page) => {
    navigate(page)
    setIsMenuOpen(false)
  }

  return (
    <aside className={`staff-sidebar${isMenuOpen ? ' staff-sidebar--open' : ''}`}>
      <div className="staff-sidebar__topbar">
        <button
          className="staff-sidebar__menu-toggle"
          type="button"
          aria-label={`${isMenuOpen ? 'Close menu' : 'Open menu'}. ${verificationLabel}`}
          title={verificationLabel}
          aria-expanded={isMenuOpen}
          onClick={() => setIsMenuOpen((open) => !open)}
        >
          {isMenuOpen ? <X aria-hidden="true" size={22} strokeWidth={2.5} /> : <Menu aria-hidden="true" size={22} strokeWidth={2.5} />}
          {showVerificationBadge && <span className="staff-sidebar__menu-badge" aria-hidden="true">{verificationBadge}</span>}
        </button>
        <span className="staff-sidebar__brand system-brand">
          <img className="system-brand__logo" src="/evacready-logo.png?v=2" alt="" />
          EVACREADY
        </span>
      </div>
      <div className="staff-sidebar__panel">
        <nav className="staff-sidebar__nav" aria-label="Staff navigation">
          {staffLinks.map((link) => (
            <a
              className={`staff-sidebar__link${current === link.page ? ' active' : ''}`}
              href="#"
              key={link.page}
              aria-label={link.page === 'staff-usermanagement' ? `${link.text}. ${verificationLabel}` : undefined}
              title={link.page === 'staff-usermanagement' ? verificationLabel : undefined}
              onClick={(event) => {
                event.preventDefault()
                handleNavigate(link.page)
              }}
            >
              <span>{link.text}</span>
              {link.page === 'staff-usermanagement' && showVerificationBadge && (
                <span className="staff-sidebar__verification-badge" aria-hidden="true">{verificationBadge}</span>
              )}
            </a>
          ))}
        </nav>
        <button className="staff-sidebar__logout" type="button" onClick={onLogout}>
          Log out
        </button>
      </div>
    </aside>
  )
}

export default StaffSidebar
