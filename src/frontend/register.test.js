import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

test('Google profile completion keeps saved details and does not require the ID photo again', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom' })
  try {
    const { default: RegisterForm } = await server.ssrLoadModule('/src/frontend/register.jsx')
    const html = renderToStaticMarkup(createElement(RegisterForm, {
      googleUser: { displayName: 'Google Name', email: 'resident@example.com' },
      googleProfile: { name: 'Saved Name', age: 21, idType: 'Passport', idNumber: 'ABC123', idPhotoUrl: 'saved-photo' },
    }))
    assert.match(html, /name="name"[^>]*value="Saved Name"/)
    assert.match(html, /name="age"[^>]*value="21"/)
    assert.match(html, /name="idNumber"[^>]*value="ABC123"/)
    assert.match(html, /Your previously uploaded ID photo will be kept/)
    assert.doesNotMatch(html, /name="idPhoto"[^>]*required/)
  } finally {
    await server.close()
  }
})
