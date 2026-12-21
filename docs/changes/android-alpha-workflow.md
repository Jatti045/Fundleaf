# Android closed-testing workflow

Issue or originating request: Owner requested the patch-free Alpha workflow PR.
Type: infrastructure

## Requirements

Make `npm run build:android` from `client` build a signed Expo bundle and submit it to Google Play Closed testing (Alpha) from a fresh checkout. Keep a build-only option. Do not run a signed build, upload, promote a release, or merge as part of opening this PR.

## Acceptance criteria

- AC-1: Both profiles are checked in. The command builds an Android App Bundle and targets the completed Alpha track only, using the existing Expo-managed credential.
- AC-2: EAS manages and increments the Alpha build's Android version code; the prior non-submitting build remains available as `npm run build:android:only`.
- AC-3: README documents the new command, version ownership, and how to verify tester availability. No app code, application identifiers, credentials, CI or backend configuration change.

## Design and implementation

Implementation workflow and Level 2 architecture assessment scoped to client release configuration. The Alpha build inherits the production app-bundle and environment configuration; its separate submit profile pins Alpha and does not inherit the production submit configuration or require a local JSON key. `cli.appVersionSource` is project-wide across EAS profiles and platforms; only the Alpha profile opts into Android auto-increment. Production build-only keeps its existing profile and does not increment or submit, but now reads its version from EAS too. The user-facing app version remains in `client/app.json`. The existing `client/keys/` Git ignore rule remains in place; there is no custom EAS ignore file.

## Verification

- AC-1/AC-2: Parsed both JSON files and checked the command flags, profile inheritance and bundle format, explicit completed Alpha target, absence of a local key in the Alpha profile, remote Android increment, and preserved build-only, development and explicit production submit settings.
- AC-3: Reviewed the README and configuration-only working set. GitHub CI and independent review pending.
- The equivalent local profiles previously shipped version code 87 to Alpha. This PR has not been exercised with a signed build or store submission.

## Risks, rollout and rollback

Run the command on the intended revision. The Expo project already has a remote version counter and Play submission credential; do not reset the counter. For a different Expo project, first verify its counter against Play Console and configure the managed app-specific credential. Check the EAS submission and that Play shows the matching version code available to selected testers. Reverting this PR reverts the shortcut but does not withdraw existing releases. If returning to local versioning, reconcile the local version code with Play before uploading another build.

## Independent review and disposition

Pending. Human approval is required before merge.
