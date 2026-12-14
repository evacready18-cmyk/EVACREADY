# Password-change email notices

Email notices are not configured. Keep
`VITE_PASSWORD_CHANGE_EMAIL_ENABLED=false`; the app reports that notices are
unavailable after a password change. The prepared Firestore queue does not send
email by itself.

Firebase Authentication offers a password-reset email without Cloud Functions.
That email contains a link for changing the password; it is sent before the
password is changed, not as confirmation afterward. Residents using an
email/password account can request it from the profile page. Google-only
accounts must manage their Google password through Google.

The custom reset page verifies the Firebase action code, asks for a new
password and confirmation, and requires at least 8 characters with uppercase,
lowercase, numeric, and special characters. Configure **Authentication >
Settings > Password policy** in the Firebase console to require those same
rules so the backend enforces them as well.

To use this custom page, set the Password reset template's action URL in
**Authentication > Templates** to the deployed app's origin (for example,
`https://evacready.web.app/`). Firebase appends the reset action parameters to
that URL. Ensure the hosting domain is listed under Authentication's authorized
domains. Without that console configuration, Firebase's default hosted reset
page will continue to handle email links instead.

The password is never included in an email. A browser may offer to save it in
the resident's password manager.
