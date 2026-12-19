# Keep Profile failure alerts tied to the action

Issue or originating request: #101
Type: fix

## Requirements

Profile should present the error from the action the user just took. Today a shared Redux error can trigger a second generic alert after a Profile action fails, or display an old failure when the user opens Profile. Keep existing failure feedback for Profile actions, including sign-out. Scope is limited to client presentation and regression coverage.

## Acceptance criteria

- AC-1: Opening Profile with a previously recorded user error shows no alert for that error.
- AC-2: A failed profile picture upload from Profile shows “Upload Failed” with the returned message. Dismissing it leaves Profile free of a generic error alert.
- AC-3: A rejected sign-out still gives the user an error message after they confirm the action.

## Design and implementation

Implementation and standard (level 2) architecture assessment apply. The Profile hook owns feedback for the actions on the screen. Use the thunk result at that boundary. Sign-out currently relies on the shared effect for rejection feedback and needs an explicit presentation branch. Existing Redux error state, session behavior, and API contracts stay in place.

Profile now subscribes to the user record through the existing `useUser` selector. The sign-out handler formats a rejected thunk result using the existing error-message helper. The route continues to use the shared themed alert provider.

## Verification

Base `6031fbf4e24d54a26786f5ce49bf1e1c7736df80`. The synthetic Jest cases mount the `/(tabs)/profile` route with the real Redux reducers and themed alert provider, and interact with the rendered buttons. API, image picker and native dependencies use test doubles.

- AC-1 and AC-2 reproduced on the base implementation. On the candidate, Profile opened without replaying the prior Redux error. A rejected upload displayed “Upload Failed” with the returned message and dismissed cleanly.
- AC-3 passed on the base and candidate. Selecting Log Out and confirming a rejected request displayed the rejection message.
- Full client Jest run passed (72 suites, 712 tests), including the three Profile route cases.
- TypeScript, the repository’s Expo lint command and the Android bundle smoke check with a synthetic API URL passed. Direct ESLint with a zero-warning threshold found three existing warnings in the touched files. Comparing the same files on the base confirmed that the candidate introduced no lint warnings and eliminated two.
- No native device session or live service calls were used. Backend verification and the release image rehearsal are PR CI checks.

## Risks, rollout and rollback

Client presentation change. It ships through the usual mobile release process. Revert the change to restore the previous alert behavior.

## Independent review and disposition

Pending independent review.
