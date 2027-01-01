# Validate amounts when adding a transaction

Issue or originating request: January 1, 2027 Fundleaf general improvement run
Type: fix

## Requirements

Apply the existing transaction editor's decimal input and amount range to new manual transactions. The Add Transaction form currently passes the text to JavaScript's numeric coercion, which can send an unintended amount for pasted notation such as `0x20` or `1e2`. It can also send an amount below the API's existing 0.01 minimum. Keep validation local to manual entry and preserve edits to other fields on existing transactions with legacy amounts.

## Acceptance criteria

- AC-1 From Transactions → New Transaction, Save rejects hexadecimal, scientific notation, and amounts below 0.01 before calling the create API. It shows an error and keeps the draft available for correction.
- AC-2 The same entry point accepts ordinary decimal input, including the exact minimum and maximum, and passes its numeric amount to the existing create API.
- AC-3 Editing an expense credit still rejects invalid replacement amounts and preserves the saved valuation on a rename.

## Design and implementation

Implementation and level 3 architecture review on main `b524cb6d5ba615158beae282d94058aa009fa27f`. The manual create and edit handlers are both in `client/hooks/transaction/useTransactionOperation.ts`. The edit handler already requires decimal notation and a client range of 0.01 to 1,000,000. `CreateTransactionRequest` enforces the 0.01 floor after deserialization, when the original input text is already lost. Share the existing edit rules through the existing client validator. A create-only copy would risk divergence. Filtering keystrokes would also affect intermediate typing and paste behavior. Save-time validation keeps the draft editable and the existing API authoritative for persisted amounts.

The shared validator checks decimal text and the established bounds before Save builds the mutation. The alert gives both bounds in the currency of the amount being entered. The existing edit guard preserves the original valuation when only metadata changes. Saved credit direction, amount scale, currency conversion, preview behavior, payloads, and idempotency follow their existing contracts.

## Verification

- AC-1 The Transactions tab regression exercises New Transaction → Income → Save with synthetic data and a mocked API. With only the test applied to main, `0x20`, `1e2`, and `0.001` each called Create with 32, 100, and 0.001 respectively. With the fix, each test sees the invalid amount alert, retains the draft, and records zero create calls.
- AC-2 The same route tests confirm that `.01`, ` +29.50 `, and `1000000` create with matching numeric `amount` and `originalAmount`.
- AC-3 The existing Transactions tab expense credit cases pass, including malformed edits and a rename of a credit outside the client range.
- The complete client suite passed 779 tests in 74 suites. TypeScript, Expo lint with zero warnings, and the Android JavaScript bundle export with a synthetic API URL passed locally on the client files in this change.
- The Android SDK and emulator are unavailable in this Cloud environment. Native clipboard, keyboard, and alert behavior against the disposable API still need device verification before release.

## Risks, rollout and rollback

The app update removes an accidental shorthand for entering amounts. Ordinary decimal entry and existing rows keep their current behavior. Rollback is a client source revert. No migration.

## Independent review and disposition

Pending.
