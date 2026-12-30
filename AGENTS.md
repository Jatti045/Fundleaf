# Fundleaf engineering instructions

## Mandatory workflow selection

Before engineering work, identify the applicable workflows and follow them without waiting for a skill mention.

| Request | Required workflows |
|---|---|
| Any engineering task, including read-only investigations, proposals, tests, and frontend work | Architecture review at the depth warranted by scope and risk |
| A request to modify the repository | Implementation and architecture review |
| Review or independent verification of a pull request | `review-pr` and architecture review. Also apply implementation if remediation is explicitly authorized. |

For pull request reviews, use `review-pr` from `.agents/skills/review-pr/SKILL.md` when discoverable. Resolve a supplied URL or number, or the current branch’s PR. A review request defaults to read-only. If native discovery is unavailable, read the [repository entry point](docs/engineering/skills/review-pr/SKILL.md). Both entry points delegate to the canonical review procedure linked below. Apply that procedure once.

For each selected workflow, use its native skill if available. Otherwise read its repository instructions directly in this turn: [architecture review](docs/engineering/skills/architecture-review/SKILL.md), [implementation](docs/engineering/skills/implementation/SKILL.md), or [pull request review](docs/engineering/skills/pull-request-review/SKILL.md). Report any workflow you cannot load through either route. Never claim to have applied an unavailable workflow.

Implementation owns the change lifecycle. Pull request review owns independent review of the PR revision. Architecture review supplies assessment for both. Load each workflow once, reuse current evidence, and revisit only findings affected by new information or code changes. Self-review does not qualify as independent review. Workflow selection grants no additional authority to commit, push, open PRs, merge, deploy, perform destructive operations, or access sensitive production information.

For substantial work, state the workflows applied, the architecture review level, key constraints and planned verification. Record consequential assessment results and limitations in the Engineering Change Record when required.

Use direct inspection for trivial work and targeted symbol search by default. Before broad scans, use an existing fresh, approved local Graphify index for relevant callers, coupling and impact only where it adds value. [The evaluation](docs/engineering/graphify.md) rejected routine indexing. If missing, stale or incomplete, continue with targeted search and disclose relevant limits. Confirm consequential findings in source, tests, configuration and migrations.

Optional skills supplement these workflows when available. Never use Ponytail task-to-pr for scheduled work. Keep implementation, independent review and integration separate.

## Project and sources of truth

Fundleaf helps people track transactions, budgets and income, view financial summaries, and connect bank accounts. The mobile app presents those workflows. The backend owns authorization, financial rules, durable state and provider coordination.

- `fintech-api/` is the Maven/Spring Boot modular monolith. Use Java 17 for CI parity. PostgreSQL is authoritative, Flyway manages schema history, and Redis supports caching. Production sources and tests are under `fintech-api/src/`.
- `client/` is the Expo SDK 54 React Native and TypeScript client. Expo Router routes live in `app/`, presentation in `components/`, feature workflows in `features/`, backend integration in `api/`, and app state in `store/`. Inspect the relevant test suites under `__tests__/`.
- `sites/fundleaf-budget` is a separate Git entry. Keep changes there scoped to explicit site work.
- Start with [README.md](README.md) for setup, [backend test setup](fintech-api/src/test/README.md) for database tests, and [client design](client/DESIGN.md) for UI conventions. Inspect the checked-in [architecture workflow](.github/workflows/architecture.yml), [pre-commit configuration](.pre-commit-config.yaml), [backend deployment configuration](fintech-api/fly.toml) and [mobile build profiles](client/eas.json) as applicable. Checked-in settings alone cannot establish live deployment state.

Verify current behavior in source, tests, migrations and configuration. Read the applicable decision record if one exists. Use the [architecture audit index](docs/audits/fintech-api/ARCHITECTURE_AUDIT.md), [independent review](docs/audits/fintech-api/INDEPENDENT_ARCHITECTURE_REVIEW.md), [findings register](docs/audits/fintech-api/FINDINGS_REGISTER.md), [remediation roadmap](docs/audits/fintech-api/REMEDIATION_ROADMAP.md) and [target architecture](docs/audits/fintech-api/TARGET_ARCHITECTURE.md) as context. Recheck historical claims before relying on them. For Accounts and Banking, consult the Accounts remediation report when present on the branch and [provider boundary](docs/architecture/banking-provider-boundary.md). Treat proposals and unresolved decisions as discussion material until approved.

## Architectural rules

**Enforce these boundaries in new and migrated code.**

- Respect the feature ownership and dependency rules enforced by the backend architecture tests. Accounts owns identity, credentials, profile, account settings and consent. Financial feature owners retain their own ledger, budget, income and reporting rules. Banking owns provider coordination and sync. A Java package or foreign key alone does not establish a bounded context.
- Keep pure domain and application packages free of Spring, ORM, HTTP and provider SDK dependencies. Application use cases define required capabilities through their existing inner-owned contracts. Driven adapters implement those contracts. Wire dependencies at the composition root with constructor injection. Keep provider payloads and storage representations at the edges.
- Controllers and client routes handle input, presentation and transport translation. Use cases authorize the actor, coordinate domain operations and own the consistency contract. Transactional facades can supply framework transaction boundaries. Use module APIs and owner IDs or projections across features. Avoid reaching into another feature's internal implementation from its consumers.
- Give aggregates named operations for local invariants and use controlled construction where invalid initial states are possible. Respect behavior and transaction guarantees when substituting an adapter. Check ownership, uniqueness and other cross-record rules at the appropriate application or database boundary. Use database constraints or atomic writes where races make prechecks insufficient.
- Preserve installed-client contracts, account isolation, atomic password/session rotation, owner locks, optimistic locking, consent admission ordering, and durable cleanup where applicable. Trace transaction propagation, flush/commit timing, retries and failure behavior before changing any of them.

**Use workflows to coordinate use cases.** Use direct dispatch for one self-contained operation, or a workflow when several use cases share sequencing or an execution boundary. Use cases call module facades through focused contracts that hide repositories, factories and entities. Expose cross-module capabilities through the owning module’s application API. Follow the [backend workflow and facade conventions](docs/architecture/backend-workflows.md).

**Choose structure based on the problem.** Prefer cohesive components and focused contracts. Use value objects for shared meaning or validation, a domain service for rules spanning concepts, and a named factory method for controlled construction. Introduce a distinct factory, repository port, facade, mapper, event, or strategy when a real boundary or variation warrants it. Prefer composition and existing behavior over new inheritance. Keep mapped legacy models and established seams where migration adds risk without immediate benefit. The legacy baseline records transitional debt. Never expand it to hide a new dependency. Record consequential decisions, alternatives and rollout or compatibility implications in the relevant architecture documentation.

## Financial correctness

- Start with the [business contracts](docs/audits/fintech-api/BUSINESS_CONTRACTS.md) and verify the affected read and write paths, including sync, classification, reporting, caches and client presentation. Use repository terminology and make signs, currency, valuation date, period and rounding explicit.
- Preserve historical amounts and FX valuations. For new exact arithmetic, use decimal or exact minor units with explicit scale and rounding at the agreed boundary. Existing floating-point storage is transitional. A precision, rounding, supported-currency or revaluation migration needs an explicit contract and compatibility checks. Never reinterpret amounts by simply relabeling currency.
- Keep expense credits tied to spending, and exclude eligible internal transfers and credit-card repayments from income, spending and budget totals while preserving ledger visibility. Verify both legs and pending-to-posted transitions. Preserve owner and period alignment when connecting financial records. Keep UTC period boundaries and wire month numbering unless the contract changes explicitly.
- Preserve provider identities, owner scoping, unique keys, replay/idempotency rules, fencing and checkpoint atomicity. Handle duplicated, reordered, modified and removed provider data deliberately. Avoid marking work complete or advancing a cursor before the associated writes are durable. Check cache freshness at commit boundaries and keep caches separate from authoritative calculations.

## Security and privacy

- Authorize server-side using the authenticated actor and resource owner. Treat client IDs, provider payloads and webhook input as untrusted. Provider verification supplies identity evidence. Existing account access requires a local binding policy, with explicit approval for legacy linking or recovery.
- Keep credential hashes, tokens, reset codes, secrets and customer financial details out of logs and responses. Use synthetic credentials in fixtures and development artifacts. Use synthetic data and least-privilege access. Keep client-visible configuration free of secrets. Maintain generic responses where account enumeration is a concern.
- Honor purpose-specific consent at dispatch and preserve withdrawal ordering. Server insights and Finance Buddy have separate consent boundaries. Fail closed when authorization or consent cannot be established. Trace account switching, cache scoping and sensitive data retention when relevant.
- Use disposable local environments for tests. Access production only with explicit authorization and a concrete operational need. Never inspect live customer data to support routine development. Keep retry, cleanup and error handling safe under partial failure and avoid leaking exception details to clients.

## Working and verifying

1. Establish scope, branch, commit and working-tree status. Read the applicable instructions, decisions, code and callers. Preserve existing changes. Plan substantial work and identify risks, uncertainty and the behavior that must remain compatible.
2. Implement the smallest coherent change. Reuse working contracts and keep unrelated refactors out of the diff. Trace failure paths and check the actual diff before completion.
3. Add or update tests for behavior the change affects. Use pure tests for invariants and orchestration, adapter or full-context tests for SQL, ownership, locking, rollback, migrations and Redis behavior, and contract tests for response shapes and existing clients. For money and auth, exercise denial and failure paths, not just successful requests. Use device or end-to-end coverage when the flow crosses native, UI or provider boundaries. Keep prior tests meaningful.
4. Report what changed and why, what passed, what failed, what could not run, and the remaining risks. A passing test measures the covered behavior. Evaluate dependency direction and contracts independently. Explain consequential trade-offs in terms the maintainer can independently verify. Review and teaching requests default to explanation and evidence.
5. Obtain explicit authorization before committing, pushing, merging, deploying or performing destructive operations. Treat signed EAS builds, store submissions and shared environment changes as release work.

### Local commands

| Task | Directory and command |
|---|---|
| Local PostgreSQL and Redis | Repository root, `docker compose -f fintech-api/docker-compose.yml up -d`. Use a disposable test database and isolated Redis for integration tests. |
| Backend development | `fintech-api/`, `./mvnw spring-boot:run` with local configuration. |
| Backend targeted tests | `fintech-api/`, `./mvnw -Dtest=TestClass test` with the actual test class name. |
| Backend architecture gate | `fintech-api/`, `./mvnw --batch-mode -Dtest=ArchitectureTest,ArchitecturePolicyTest clean test`. |
| Backend full verification | `fintech-api/`, `./mvnw verify` with the test services configured. Verify fresh and upgrade migration paths for schema changes. |
| Client setup and development | `client/`, `npm ci` then `npm start`. Native integrations need the configured dev build, for example `npm run android`. |
| Client verification | `client/`, `npm test -- --runInBand`, `npm run lint`, and `npx tsc --noEmit --project tsconfig.json`. |

Follow the repository's formatter and secret checks. Verify test environment targets before running suites that write data.

## Change and pull request workflow

Every PR must add or update a [change record](docs/changes/template.md) in `docs/changes/`. Capture the original requirements and acceptance criteria before implementation. Preserve them and append authorized scope changes. Use an isolated feature branch or worktree, keeping unrelated changes separate. Reference the record in the [PR template](.github/pull_request_template.md).

Run applicable local checks and review the results of the [CI gates](.github/workflows/architecture.yml). Keep architecture counterexamples and explicit legacy exceptions visible. Hand the exact PR revision to a fresh independent reviewer. Resolve material findings, record verification against the updated revision, and obtain another independent review after consequential remediation. Human authorization controls integration into main. See the [developer workflow](docs/engineering/workflow.md).
