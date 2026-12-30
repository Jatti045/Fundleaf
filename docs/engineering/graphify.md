# Fundleaf navigation and Graphify evaluation

**Decision — use targeted search.** No setup required. Start with a symbol, follow its callers and imports, then inspect the owning rule and its tests. For example, run `git grep -n ImportedLedgerTreatment -- fintech-api/src` or `git grep -n useTransactionScreen -- client`. Follow aliases and generated hooks by endpoint name. Check wiring, migrations and runtime contracts separately.

## What we measured

At Fundleaf `feb5713d19c1d2c4f63be234bce05909c9add657`, the same nine production files were available to both tools. For each seed we sought its caller and traced the related decision or API. Median of three warm CLI runs on one Mac, including startup, using `rg -n SEED client fintech-api` and `graphify query SEED --budget 400`. Bytes include diagnostics and approximate context volume only. No model token counts were available.

| Seed | Search bytes / ms / files | Graph bytes / ms / named source files | First lookup |
|---|---|---|---|
| ImportedLedgerTreatment | 1,010 / 6.9 / 2 | 1,496 / 138 / 2 | Both found ingest. Graph showed 6 of 40 nodes. |
| useTransactionScreen | 397 / 6.5 / 2 | 3,291 / 146 / 1 | Search found the route. Graph returned generic references and missed the route and endpoint. |

Shared source verification below is outside the lookup timings. Neither query alone established either complete flow. The selected slices favor known symbols and omit other callers. These results cannot predict whole-repository performance or end-to-end token savings.

- Java under `banking/` — `PlaidBankGateway.java:216` calls `PlaidTaxonomy.java` to populate evidence on `ImportedTransaction.java`. `PlaidTransactionIngestService.java:547` delegates to `ImportedLedgerTreatment.java:7`. Repayment eligibility checks amount, account, code and confidence before category handling. Repayment takes precedence over refund. See the expense-credit assertion in `PlaidCreditCardPaymentIntegrationTest.java:148`.
- Client under `client/` — `app/(tabs)/transaction.tsx:75` calls `hooks/transaction/useTransactionScreen.tsx:43` for calendar-scoped budgets. The generated hook uses `store/api/apiSlice.ts:341` and `api/budget.ts:21` sends GET /budget with month and year. See `__tests__/transaction/useTransactionScreen.test.tsx` for mocked fetching and `__tests__/loadingStrategy.test.ts:500` for same-month cache reuse.

## Reproducing the experiment

The existing user tool reported package metadata for graphifyy 0.9.138. No project configuration or graph was found. We built [upstream v0.9.138](https://github.com/Graphify-Labs/graphify/tree/v0.9.138) at `978cd21` separately (development head already declared 0.9.139). From that tag, use `uv venv /tmp/fl-gvenv --python 3.12` then `uv pip install --python /tmp/fl-gvenv/bin/python .` with a new private path. Environment creation and install took 0.05 and 1.89 seconds excluding clone, using 125 MiB. Dependencies were resolved locally without a project lock.

Use a separate private directory with only the nine reviewed regular source files above, preserving paths. Exclude the two test suites and Java test, all other files, symlinks, secrets, credentials, .env, customer or production data, dependencies, builds, generated content and binaries. Review file contents before copying. Run the environment's CLI there with an empty environment except isolated HOME and PATH. Never point extraction at the checkout. Avoid assistant installation, hooks, semantic extraction and LLM deduplication, which can modify instructions or expose content to paid services.

Local tree-sitter extraction with `graphify extract . --code-only` parsed Java, TS and TSX in 2.70 s (175 nodes, 364 edges, 732 KiB). No inference or API spend. `graphify update .` took 0.36 s unchanged and 0.34 s after appending a newline to the budget adapter copy, reprocessing one file. Output grew to 1 MiB including HTML and report. Neither lookup saved time or bytes to offset setup or refresh.

Keep all graph data, caches, paths and reports private outside Git. No ignore changes or CI dependency needed. For any future approved trial, record the revision, tool version and sorted input path/content hashes beside the graph. Compare against current inputs including local edits before reuse. Missing metadata or drift means stale. Refresh changed copies incrementally, rebuild on scope or version changes and verify representative edges before refreshing metadata. Never rebuild on session startup. Reconsider adoption only with repeatable savings and verified caller coverage on broader tasks.

[Codex instructions](https://developers.openai.com/codex/guides/agents-md/) apply from root toward the working directory, with AGENTS.override.md taking precedence in its directory. Root guidance suffices here. Use the [skill picker](https://developers.openai.com/codex/skills/) via `$` to select an installed skill by name and provider. Skip absent optional skills and follow the canonical repository procedures.
