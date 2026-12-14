import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isStrongPassword } from './password-policy.js'

test('requires length and uppercase, lowercase, numeric, and special characters', () => {
  assert.equal(isStrongPassword('Abcdef1!'), true)
  assert.equal(isStrongPassword('Abcdef1'), false)
  assert.equal(isStrongPassword('abcdef1!'), false)
  assert.equal(isStrongPassword('ABCDEF1!'), false)
  assert.equal(isStrongPassword('Abcdefg!'), false)
  assert.equal(isStrongPassword('Ab1!'), false)
})
