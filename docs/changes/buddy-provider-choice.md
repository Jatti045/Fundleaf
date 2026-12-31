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

### PR #111 remediation, 2026-12-31

James requested fixes and regression coverage for all four independent review findings on the existing branch. Preserve AC-1–6 and verify the updated revision with CI and a fresh independent review before merging.

- AR-01 (AC-5, AC-6). A failed availability check must block inference for that attempt and allow a new, fully checked attempt with the same local model and draft.
- AR-02 (AC-3, AC-4). Accept Mistral strings and structured final text. Exclude reasoning and reject replies with no usable text.
- AR-03 (AC-6). Reclaim interrupted model downloads without starting another download or disturbing verified weights or an active install.
- AR-04 (AC-5). Reply errors must avoid attributing local or other providers’ failures to ChatGPT.

## Design and implementation

Implementation and level 3 architecture review against 70c6ee9. Trace the native BuddySession, useBuddy and BuddyProvider boundary. Reuse the encrypted device cache, session queue, availability gate, minimized report and consent witness. Keep keys out of Redux, the server and diagnostics. No ledger or backend changes.

[Anthropic's restrictions](https://code.claude.com/docs/en/legal-and-compliance) prevent consumer subscription proxying. Identity sign-in alone cannot authorize inference. Use a Claude Console API key for in-app replies. No credentials or financial information in links.

The provider selector restores one mode per owner, defaulting to the existing ChatGPT connection on upgrade. It delegates to the existing plan adapter, a key adapter with a fixed origin and provider-specific payloads, or a device adapter. Selection and key rotation invalidate disclosure before writes. Each key gets an opaque random ID. Key removal only removes local access. The app uses no general endpoint input, so untrusted URLs cannot receive financial data.

DeviceRuntime isolates Expo storage, native hashing and llama.rn. Pin [Gemma 4 E2B Q4_K_M](https://huggingface.co/unsloth/gemma-4-E2B-it-GGUF/tree/0314792d7f1f7e229411f620751375812bb9faf2) by revision, length and SHA-256. Publish the private cache file only after verification. Release each context after the turn to prevent history crossing owners. The app still needs the existing availability check and current report. No provider fallback. See [setup and device checks](../finance-buddy.md).

### Remediation design

- AR-01 and AR-04. Keep the installed Gemma model and draft when availability fails. A retry still fetches the report and checks availability and consent before generating. Use a provider-neutral reply error for all modes.
- AR-02. Read only top-level text blocks from [Mistral structured replies](https://docs.mistral.ai/inference/conversations/reasoning) using the same text filter as Anthropic. Keep plain strings, finish reasons and size limits for the existing transports.
- AR-03. During device status checks, reclaim only the pinned model’s abandoned partial file. A runtime guard coordinates file changes across sessions because the model cache is shared. Failed cleanup retries on later checks. The verified file remains available. Test a forced stop and restart on a phone before release.

## Verification

- AC-1–6. Clean npm install, TypeScript, Expo lint and 100 tests across all eight Buddy suites passed on the feature branch. Scenarios include switching and restoration, masked entry, owner isolation, sanitization, invalid keys, consent withdrawal racing dispatch, download cancellation, insufficient space, checksum mismatch, local context sizing and cleanup.
- AC-6. Verified pinned model URL, size and digest metadata. Exported Android and iOS bundles with a synthetic server URL. Network and native boundaries are mocked in tests. No live credentials, physical phones, native compilation, memory measurements or device screenshots were available.
- All 761 client tests in 74 suites passed locally. The staged diff and Gitleaks scan passed. See PR checks for CI on the published revision. No backend change or schema migration.

### Reviewer-authored remediation on PR #111

The first focused Jest run against 8ae0a1a reproduced all four findings. Eight new cases cover local retry and failure attribution, structured Mistral text and unusable replies, interrupted downloads with and without installed weights, active install protection and failed cleanup retry. All 108 Buddy tests and all 769 client tests in 74 suites passed with `npm test -- --runInBand --watchman=false`. TypeScript, Expo lint with zero warnings, Android and iOS Expo exports with Buddy enabled and a synthetic API URL, diff checks and Gitleaks passed. Local dependencies were installed with lifecycle scripts disabled. Native compilation, physical devices and live providers remain release checks.

## Risks, rollout and rollback

Ship only with a fresh native build after the device checks above. The 5 GB RAM threshold is a conservative eligibility check, not a memory guarantee. The OS can evict cached weights. New native dependencies include llama.rn with verified post-install artifacts and react-native-blob-util for streaming SHA-256. Block unneeded Wi-Fi state and silent notification download permissions. Check iOS signing entitlements and Android package size before rollout. Disable the pilot or revert and rebuild to roll back. Older builds ignore the new encrypted entries. Sign-out clears user data and the public model can be removed separately.

## Independent review and disposition

The initial read-only review of [PR #111](https://github.com/Jatti045/Fundleaf/pull/111) at 8ae0a1a against 70c6ee9 used review-pr and Level 3 architecture review. [All four CI jobs passed](https://github.com/Jatti045/Fundleaf/actions/runs/52912280471). Independent probes reproduced AR-01 (lost local selection), AR-02 (discarded structured answers), AR-03 (orphaned partial weights) and AR-04 (misleading reply error). Changes required. Remediation uses the implementation workflow and Level 3 assessment. Fresh independent review remains pending.
