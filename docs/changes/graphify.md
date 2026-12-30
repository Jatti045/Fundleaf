# Graphify and engineering workflow

Issue or originating request: James’s Fundleaf setup request
Type: documentation

## Requirements

Evaluate official Graphify on current main in isolation. Adopt only if useful, secure, portable, maintainable and economical. Preserve local edits. Use local processing only, without secrets, customer data, paid inference or deployment. Document a lighter fallback if rejected. Update Codex guidance and canonical workflows with optional design and testing practices, preserving independent review and scheduled job separation.

## Acceptance criteria

- AC-1 Verify upstream, installation, privacy, exclusions, storage, freshness and update behavior.
- AC-2 Compare Java and client caller discovery with direct search at one revision, checking source and tests, context, time and recurring costs.
- AC-3 Publish a short guide and scoped instructions with optional skills, canonical fallback and no scheduled task-to-pr.
- AC-4 Open “[Setup] Graphify and engineering workflow” against main, independently review the exact head, reverify corrections and require passing gates and authorization before integration. Verify merge and report readiness without resuming jobs.

## Design and implementation

Implementation and level 3 architecture review at feb5713d19c1d2c4f63be234bce05909c9add657. The [operating guide](../engineering/graphify.md) records the experiment. Reject routine integration. Targeted Git search has no index lifecycle or additional disclosure surface. Only guidance changes. No financial, schema, client or deployment changes.

## Verification

- AC-1 Built upstream release in isolation and checked the nine-file allowlist, offline extraction mode, unchanged update and single-file refresh.
- AC-2 Compared three runs per tool and seed. Checked Java classification and client budget paths against source and test assertions. Graph missed the route and increased output on both tasks. No local application test execution for documentation changes.
- AC-3 Checked Codex documentation, installed skill metadata and review entry point delegation. Reviewed the six-file diff. Staged whitespace and applicable pre-commit checks including Gitleaks passed.
- AC-4 Track live head, independent review and CI on the setup PR.

## Risks, rollout and rollback

Small samples cannot establish general performance. Keep all four jobs paused after rejection. Revert these documentation changes to roll back. No generated output or tool dependency ships.

## Independent review and disposition

Pending.
