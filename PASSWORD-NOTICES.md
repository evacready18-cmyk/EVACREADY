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

The reset page uses the Firebase Authentication password policy, not the
profile form's client-side checks. To enforce comparable requirements on reset,
configure **Authentication > Settings > Password policy** in the Firebase
console: choose **Require**, set a minimum length of 8, and require uppercase
and non-alphanumeric characters. Firebase accepts a defined set of
non-alphanumeric characters, which may differ from the profile form.

The password is never included in an email. A browser may offer to save it in
the resident's password manager.
