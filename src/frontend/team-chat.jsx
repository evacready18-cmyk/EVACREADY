import React from 'react'
import { Trash2 } from 'lucide-react'
import './team-chat.css'
import { deleteTeamChatMessage, getCurrentUser, getUserProfile, markCurrentTeamChatRead, sendTeamChatMessage, subscribeToTeamChat, subscribeToTeamChatReadState } from '../services/firebase.js'
import { unreadTeamChatCount } from './team-chat-state.js'

function TeamChat() {
  const [messages, setMessages] = React.useState([])
  const [message, setMessage] = React.useState('')
  const [profile, setProfile] = React.useState(null)
  const [isSending, setIsSending] = React.useState(false)
  const [deletingMessageId, setDeletingMessageId] = React.useState('')
  const [error, setError] = React.useState('')
  const [chatLoadError, setChatLoadError] = React.useState('')
  const [readError, setReadError] = React.useState('')
  const [isOpen, setIsOpen] = React.useState(false)
  const [chatReady, setChatReady] = React.useState(false)
  const [readState, setReadState] = React.useState({ ready: false, lastReadAt: null })
  const [isVisible, setIsVisible] = React.useState(() => document.visibilityState === 'visible')
  const messagesRef = React.useRef(null)
  const currentUserId = getCurrentUser()?.uid

  React.useEffect(() => {
    const currentUser = getCurrentUser()
    if (!currentUser) return undefined
    getUserProfile(currentUser.uid).then(setProfile).catch(() => setError('Unable to load your chat profile.'))
    const unsubscribeChat = subscribeToTeamChat((items, ready) => {
      setMessages(items)
      setChatReady(ready)
    }, (chatError) => setChatLoadError(chatError.message || 'Unable to load team chat.'))
    const unsubscribeReadState = subscribeToTeamChatReadState((lastReadAt, ready) => {
      setReadState({ lastReadAt, ready })
    }, (chatError) => setReadError(chatError.message || 'Unable to load team chat read status.'))
    return () => {
      unsubscribeChat()
      unsubscribeReadState()
    }
  }, [])

  React.useEffect(() => {
    const handleVisibility = () => setIsVisible(document.visibilityState === 'visible')
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [])

  React.useEffect(() => {
    if (!isOpen || !isVisible || !chatReady || !readState.ready) return
    if (messagesRef.current) messagesRef.current.scrollTop = messagesRef.current.scrollHeight
    const latest = [...messages].reverse().find((chatMessage) => chatMessage.createdAt?.toMillis?.())
    if (!latest || latest.createdAt.toMillis() <= (readState.lastReadAt?.toMillis?.() || 0)) return
    markCurrentTeamChatRead(latest.createdAt)
      .then(() => setReadError(''))
      .catch((chatError) => setReadError(chatError.message || 'Unable to save team chat read status.'))
  }, [isOpen, isVisible, chatReady, readState, messages])

  const unreadCount = chatReady && readState.ready && currentUserId
    ? unreadTeamChatCount(messages, currentUserId, readState.lastReadAt)
    : 0
  const unreadLabel = `${unreadCount} unread ${unreadCount === 1 ? 'message' : 'messages'}`
  const statusError = chatLoadError || readError

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!message.trim() || isSending) return
    setIsSending(true)
    setError('')
    try {
      await sendTeamChatMessage(message)
      setMessage('')
    } catch (chatError) {
      setError(chatError.message || 'Unable to send message.')
    } finally {
      setIsSending(false)
    }
  }

  const handleDeleteMessage = async (messageId) => {
    if (!window.confirm('Delete this message?')) return
    setDeletingMessageId(messageId)
    setError('')
    try {
      await deleteTeamChatMessage(messageId)
    } catch (chatError) {
      setError(chatError.message || 'Unable to delete message.')
    } finally {
      setDeletingMessageId('')
    }
  }

  return (
    <div className={`team-chat-widget${isOpen ? ' team-chat-widget--open' : ''}`}>
      {isOpen && (
        <section className="team-chat-panel" aria-label="Team chat messages">
          <header className="team-chat-panel__header">
            <div>
              <strong>Team Chat</strong>
              <span>Admin + Staff only</span>
            </div>
            <button className="team-chat-panel__close" type="button" onClick={() => setIsOpen(false)} aria-label="Close team chat">x</button>
          </header>
          {error && <p className="team-chat-page__error" role="alert">{error}</p>}
          {chatLoadError && <p className="team-chat-page__error" role="alert">{chatLoadError}</p>}
          {readError && <p className="team-chat-page__error" role="alert">{readError}</p>}
          <div className="team-chat-box__messages" ref={messagesRef}>
            {messages.length === 0 ? (
              <div className="team-chat-box__empty">No messages yet. Start the team conversation.</div>
            ) : messages.map((chatMessage) => (
              <article className={`team-chat-message${chatMessage.authorUid === profile?.uid ? ' team-chat-message--own' : ''}`} key={chatMessage.id}>
                <div className="team-chat-message__meta">
                  <strong>{chatMessage.authorName || 'Team member'}</strong>
                  <span>{chatMessage.authorRole === 'admin' ? 'Admin' : `Staff${chatMessage.barangay ? ` · ${chatMessage.barangay}` : ''}`}</span>
                  {chatMessage.authorUid === profile?.uid && (
                    <button className="team-chat-message__delete" type="button" onClick={() => handleDeleteMessage(chatMessage.id)} disabled={deletingMessageId === chatMessage.id} aria-label="Delete your message" title="Delete message">
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
                <p>{chatMessage.text}</p>
                <time>{chatMessage.createdAt?.toDate ? chatMessage.createdAt.toDate().toLocaleString() : 'Sending...'}</time>
              </article>
            ))}
          </div>
          <form className="team-chat-box__composer" onSubmit={handleSubmit}>
            <label htmlFor="team-chat-message">Message</label>
            <div className="team-chat-box__input-row">
              <input id="team-chat-message" type="text" value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Write a message..." maxLength={1000} disabled={isSending} />
              <button type="submit" disabled={!message.trim() || isSending}>{isSending ? '...' : 'Send'}</button>
            </div>
          </form>
        </section>
      )}
      <button className="team-chat-launcher" type="button" onClick={() => setIsOpen((open) => !open)} aria-expanded={isOpen} aria-label={`${isOpen ? 'Close' : 'Open'} team chat${statusError ? '. Chat status unavailable' : unreadCount ? `. ${unreadLabel}` : ''}`}>
        <span aria-hidden="true">💬</span>
        <span>Chat</span>
        {(statusError || unreadCount > 0) && <span className="team-chat-launcher__badge" aria-hidden="true">{statusError ? '!' : unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>
    </div>
  )
}

export default TeamChat