# Resident Android push prototype

This is not deployed. The debug APK alone cannot receive admin push alerts:
the `pushDevices` Firestore rules and `notifyResidentAlert` function must be
reviewed, tested and deployed separately with authorization. Cloud Functions
deployment requires an appropriate Firebase billing plan. Do not rely on this
prototype for emergency notification until end-to-end testing succeeds.

The Android app requests notification permission from verified residents and
registers an FCM token in their private `users/{uid}/pushDevices` collection.
It disables the device token on sign-out. The sender selects verified residents:
`all` includes active and inactive accounts, `evacuees` includes only active
residents assigned to a center, and barangay and selected alerts follow the
resident alert list. Staff-only alerts are excluded. The notification text is
generic; the resident reads the alert inside the app. Android notification
settings, system restrictions and network connectivity affect sound and
delivery. FCM delivery and Firestore events are not guaranteed exactly once.

To build locally, obtain the Firebase Android configuration for
`com.evacready.resident` in `android/app/google-services.json` using the
Firebase CLI, install the Android SDK and Java, then run `npm install`,
`npm run build`, and `npx cap sync android` from the repository root. Run
`.\gradlew.bat assembleDebug` from the Android directory. The
Firebase configuration is intentionally ignored by Git.

The sender's dependencies are installed with `npm install --prefix functions`;
`npm test --prefix functions` runs its audience tests. Before deployment, add
the Functions source to Firebase configuration and verify the region, billing,
security rules, capacity and operational monitoring. Test registration,
sign-out, permission denial, foreground and background/closed delivery, sound,
and notification taps on a real Android device with an isolated test project.
