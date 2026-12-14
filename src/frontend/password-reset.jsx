import { useEffect, useState } from 'react'
import { completePasswordReset, verifyPasswordResetActionCode } from '../services/firebase.js'
import { isStrongPassword } from './password-policy.js'
import './login.css'

function getResetError(error) {
  if (error.code === 'auth/expired-action-code' || error.code === 'auth/invalid-action-code') {
    return 'This password reset link is invalid or has expired. Request a new link from your profile.'
  }
  if (error.code === 'auth/weak-password') {
    return 'Choose a stronger password that meets all the requirements below.'
  }
  return error.message || 'Unable to reset your password. Please try again.'
}

function PasswordResetPage({ onReturn }) {
  const actionCode = new URLSearchParams(window.location.search).get('oobCode') || ''
  const [email, setEmail] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [isVerifying, setIsVerifying] = useState(Boolean(actionCode))
  const [isActionCodeValid, setIsActionCodeValid] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isComplete, setIsComplete] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    if (!actionCode) return () => { active = false }

    verifyPasswordResetActionCode(actionCode)
      .then((accountEmail) => {
        if (active) {
          setEmail(accountEmail)
          setIsActionCodeValid(true)
        }
      })
      .catch((error) => {
        if (active) setMessage(getResetError(error))
      })
      .finally(() => {
        if (active) setIsVerifying(false)
      })

    return () => { active = false }
  }, [actionCode])

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!isStrongPassword(newPassword)) {
      setMessage('Use at least 8 characters, including uppercase and lowercase letters, a number, and a special character.')
      return
    }
    if (newPassword !== confirmPassword) {
      setMessage('Passwords do not match.')
      return
    }

    setIsSubmitting(true)
    setMessage('')
    try {
      await completePasswordReset(actionCode, newPassword)
      setIsComplete(true)
      setNewPassword('')
      setConfirmPassword('')
    } catch (error) {
      setMessage(getResetError(error))
    } finally {
      setIsSubmitting(false)
    }
  }

  const visibleMessage = !actionCode && !message
    ? 'This password reset link is invalid or incomplete. Request a new link from your profile.'
    : message

  return (
    <main className="login-page">
      <section className="login-card reset-password-card">
        <p className="homepage-eyebrow">EvacReady</p>
        <h1>{isComplete ? 'Password updated' : 'Choose a new password'}</h1>
        {isVerifying ? <p role="status">Verifying your password reset link...</p> : null}
        {!isVerifying && isActionCodeValid && !isComplete && (
          <>
            <p className="reset-password-email">{email}</p>
            <form className="reset-password-form" onSubmit={handleSubmit}>
              <div className="login-field">
                <label htmlFor="reset-new-password">New password</label>
                <div className="password-input-wrap">
                  <input id="reset-new-password" name="new-password" type={showNewPassword ? 'text' : 'password'} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" minLength={8} required />
                  <button type="button" className="password-toggle" onClick={() => setShowNewPassword((value) => !value)} aria-label={showNewPassword ? 'Hide password' : 'Show password'}>{showNewPassword ? 'Hide' : 'Show'}</button>
                </div>
              </div>
              <div className="login-field">
                <label htmlFor="reset-confirm-password">Confirm new password</label>
                <div className="password-input-wrap">
                  <input id="reset-confirm-password" name="confirm-new-password" type={showConfirmPassword ? 'text' : 'password'} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={8} required />
                  <button type="button" className="password-toggle" onClick={() => setShowConfirmPassword((value) => !value)} aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}>{showConfirmPassword ? 'Hide' : 'Show'}</button>
                </div>
              </div>
              <p className="reset-password-guidance">At least 8 characters, with uppercase and lowercase letters, a number, and a special character.</p>
              {message && <p className="reset-password-message" role="alert">{message}</p>}
              <button className="login-submit" type="submit" disabled={isSubmitting || !isActionCodeValid}>
                {isSubmitting ? 'Updating password...' : 'Update password'}
              </button>
            </form>
          </>
        )}
        {!isVerifying && !isActionCodeValid && visibleMessage && <p className="reset-password-message" role="alert">{visibleMessage}</p>}
        {isComplete && <p className="reset-password-message success" role="status">Your password has been changed. You can now sign in with your new password.</p>}
        {!isVerifying && (isComplete || !isActionCodeValid) && (
          <button className="login-submit reset-password-return" type="button" onClick={onReturn}>Return to sign in</button>
        )}
      </section>
    </main>
  )
}

export default PasswordResetPage
