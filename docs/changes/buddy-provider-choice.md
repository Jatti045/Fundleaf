# Finance Buddy provider and model selection

Originating request: James requested existing Claude account support like ChatGPT, user-selected mode, a choice of API key providers, clean architecture, behavior and edge tests, a tidy UI and a PR.
Type: feature

## Requirements

Preserve ChatGPT plan connections. Offer existing Claude accounts and multiple API providers. Let users choose the mode and model. Keep financial disclosure explicit and isolate accounts.

## Acceptance criteria

- AC-1 Existing ChatGPT sign-in, account switching and model selection work for upgrades.
- AC-2 Offer a supported path for an existing Claude user. Distinguish where sign-in, model choice, billing and replies happen. Never collect consumer credentials.
- AC-3 Validate and remove provider keys, restore a selection, list compatible models and send only to the selected provider.
- AC-4 Block sharing without consent, clear history on switch and prevent leaks across owners, failed requests, cancellation or credential changes.
- AC-5 Theme-aware and accessible settings with focused controls and actionable errors. Verify happy paths and failures.

### Scope clarification, 2026-12-31

James explicitly requested skipping Claude account mode if there is no equivalent to ChatGPT plan sharing. AC-2 now requires Claude via Anthropic API key and ChatGPT models via OpenAI API key, with no Claude subscription or handoff option.

### Additional requirement, 2026-12-31

AC-6 James requested an on-device model with effortless installation when missing, suggesting Gemma 4 Efficient. Provide one in-app download, progress and cancel, readiness checks and removal. No API key, silent cloud fallback or automatic model download.

## Design and implementation

Implementation and level 3 architecture review against 70c6ee9. Trace the native BuddySession, useBuddy and BuddyProvider boundary. Reuse the encrypted device cache, session queue, availability gate, minimized report and consent witness. Keep keys out of Redux, the server and diagnostics. No ledger or backend changes.

[Anthropic's restrictions](https://code.claude.com/docs/en/legal-and-compliance) prevent consumer subscription proxying. Identity sign-in alone cannot authorize inference. Use a Claude Console API key for in-app replies. No credentials or financial information in links.

The provider selector restores one mode per owner, defaulting to the existing ChatGPT connection on upgrade. It delegates to the existing plan adapter, a key adapter with a fixed origin and provider-specific payloads, or a device adapter. Selection and key rotation invalidate disclosure before writes. Each key gets an opaque random ID. Key removal only removes local access. The app uses no general endpoint input, so untrusted URLs cannot receive financial data.

DeviceRuntime isolates Expo storage, native hashing and llama.rn. Pin [Gemma 4 E2B Q4_K_M](https://huggingface.co/unsloth/gemma-4-E2B-it-GGUF/tree/0314792d7f1f7e229411f620751375812bb9faf2) by revision, length and SHA-256. Publish the private cache file only after verification. Release each context after the turn to prevent history crossing owners. The app still needs the existing availability check and current report. No provider fallback. See [setup and device checks](../finance-buddy.md).

## Verification

- AC-1–6. Clean npm install, TypeScript, Expo lint and 100 tests across all eight Buddy suites passed on the feature branch. Scenarios include switching and restoration, masked entry, owner isolation, sanitization, invalid keys, consent withdrawal racing dispatch, download cancellation, insufficient space, checksum mismatch, local context sizing and cleanup.
- AC-6. Verified pinned model URL, size and digest metadata. Exported Android and iOS bundles with a synthetic server URL. Network and native boundaries are mocked in tests. No live credentials, physical phones, native compilation, memory measurements or device screenshots were available.
- All 761 client tests in 74 suites passed locally. The staged diff and Gitleaks scan passed. See PR checks for CI on the published revision. No backend change or schema migration.

## Risks, rollout and rollback

Ship only with a fresh native build after the device checks above. The 5 GB RAM threshold is a conservative eligibility check, not a memory guarantee. The OS can evict cached weights. New native dependencies include llama.rn with verified post-install artifacts and react-native-blob-util for streaming SHA-256. Block unneeded Wi-Fi state and silent notification download permissions. Check iOS signing entitlements and Android package size before rollout. Disable the pilot or revert and rebuild to roll back. Older builds ignore the new encrypted entries. Sign-out clears user data and the public model can be removed separately.

## Independent review and disposition

Pending.
