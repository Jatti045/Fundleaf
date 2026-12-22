# Keep reminder preferences in sync after notification onboarding

Issue or originating request: #97 and the December 22, 2026 daily improvement
Type: fix

## Requirements

Honor the notification onboarding choice for both Purchase Reminders and Upcoming Bill Reminders immediately in the current app session and in the preferences saved on the device. Preserve the existing one-time prompt, OS permission handling, scheduler behavior, and the ability to change either reminder individually from Profile. Limit the change to mobile client preference state.

## Acceptance criteria

- AC-1. After choosing “Not now,” both switches in Profile → Notifications are off in the same session, and both stored preferences are off. Turning only Purchase Reminders back on with permission leaves Upcoming Bill Reminders off in the UI and in storage.
- AC-2. After selecting “Enable notifications,” a grant turns both preferences on in the current session and in storage. A denial keeps both preferences off.
- AC-3. Finishing onboarding still dismisses the prompt and clears its pending flag. Existing feedback and purchase reminder scheduling behavior continue to follow the result.

## Design and implementation

Implementation workflow and level 2 architecture review. At baseline `3588f596fa66eba00375d7dd26674e72c4d266aa`, the Tabs layout shows the onboarding modal and its completion path saves both preferences but updates only the purchase value in Redux. Profile reads both values from Redux, and its purchase switch writes both to storage. The fix calls the existing bill preference reducer from the shared onboarding completion path, alongside the purchase reducer and before storage is written. This keeps the preference slice as the live source for settings and reminder scheduling. The Render work in #107 concerns the backend Flyway connection.

## Verification

- AC-1 and AC-2. The regression test presses the real onboarding buttons, reads the real Profile notification switches and changes the purchase switch through its UI handler. It uses Redux and mocked OS permissions and local storage. The grant, denial and decline cases all reproduced stale bill state on the base implementation and passed with the fix. The test also verifies that changing Purchase Reminders after declining leaves the stored bill preference off.
- AC-3. The same suite verifies the pending flag, prompt visibility, decline feedback, and mocked purchase scheduling for grant, denial and decline.
- All 72 client Jest suites passed with 733 tests using a synthetic API URL. TypeScript, Expo lint, direct ESLint on the two changed TypeScript files with zero warnings allowed, and the unsigned Android bundle export with a synthetic API URL passed.
- The native permission prompt and OS delivery were not exercised on a device. Backend suites were not run locally for this client change.

## Risks, rollout and rollback

Client release only. No migration or backend deployment is required. The fix applies on future completions of onboarding. Previously stored preferences retain their saved values. Revert the client commit and distribute the previous client behavior if rollback is needed.

## Independent review and disposition

Pending independent review.
