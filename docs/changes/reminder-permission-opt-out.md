# Honor disabled reminders during notification sync

Issue or originating request: December 31, 2026 general improvement run, following #108.
Type: fix

## Requirements

Reproduce the permission request through app entry with synthetic settings and OS responses. Honor “Not now” and saved preferences when both reminder types are off. Preserve the existing behavior for enabling reminders and for previously enabled preferences. Keep the change in client notification sync.

## Acceptance criteria

- AC-1. With both reminders off after “Not now” and notification permission undetermined, foreground sync does not request OS permission. Both preferences remain saved as off.
- AC-2. App entry with an existing pair of disabled preferences does not request OS permission. Foreground sync still refreshes the permission status and cancels disabled reminders.
- AC-3. A previously enabled reminder still follows the existing permission path, and intentionally enabling reminders still works after declining, including enabling only one reminder type.

## Design and implementation

Implementation and level 2 architecture review on `ad48e5ca133ed6124740bbb0f4946d92daa0355e`. [AppRoutes](../../client/app/_layout.tsx) starts reminder sync after preferences and the account are ready. [Notification onboarding](../../client/hooks/useNotificationOnboarding.ts) disables both preferences before clearing the pending flag. At baseline, [reminder sync](../../client/hooks/useNotifications.ts) checked that flag before requesting permission and consulted the saved preferences only when scheduling.

The lifecycle hook now reads current Redux preferences immediately before requesting permission. The flag and OS permission reads can overlap onboarding, so a preference captured earlier in the sync can be stale. Both saved switches already express the necessary intent, and an additional persisted dismissal flag would require another source of truth. Existing Profile actions and the scheduler retain their responsibilities.

## Verification

- AC-1 and AC-2. Three cases reproduced the unexpected native API call on the baseline using real `AppRoutes`, Redux preference hydration, synthetic local preferences and mocked Android APIs. The cases cover “Not now” followed by foreground sync, cold entry with preexisting disabled preferences, and a pending OS permission read completed after declining. They pass with the fix. The entry test also verifies permission status refresh and stale reminder cancellation on foreground.
- AC-3. The existing enabled-bill case still requests permission. The “Not now” case turns Purchase Reminders back on via the real Profile switch and checks that purchases are scheduled and the saved bill setting stays off.
- All 74 client Jest suites passed (773 tests), along with TypeScript, Expo lint, and the unsigned Android bundle export. Tests and export used a synthetic API URL. The cloud install used `npm ci --ignore-scripts` after an unrelated `llama.rn` native artifact download failed. Native Android behavior requires a device check.

## Risks, rollout and rollback

Client-only behavior. Both old and new preference records use the existing schema. Device display of the native Android dialog and OS delivery were outside local verification. The change can be reverted through the normal client release process.

## Independent review and disposition

Pending independent review.
