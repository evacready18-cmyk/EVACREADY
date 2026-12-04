import assert from 'node:assert/strict'
import { test } from 'node:test'
import { unreadTeamChatCount } from './team-chat-state.js'

const time = (value) => ({ toMillis: () => value })

test('counts only newer messages from other people', () => {
  const messages = [
    { authorUid: 'other', createdAt: time(100) },
    { authorUid: 'other', createdAt: time(200) },
    { authorUid: 'me', createdAt: time(300) },
    { authorUid: 'other', createdAt: null },
    { authorUid: 'other', createdAt: time(400) },
  ]
  assert.equal(unreadTeamChatCount(messages, 'me', time(100)), 2)
  assert.equal(unreadTeamChatCount(messages, 'me', time(400)), 0)
  assert.equal(unreadTeamChatCount(messages, 'me', null), 3)
})
