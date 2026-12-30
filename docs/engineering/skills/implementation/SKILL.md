---
name: implementation
description: Apply whenever repository modifications are requested in Fundleaf, including feature, fix, refactor, documentation, configuration and test changes.
---

# Implementation

Follow mandatory routing in `AGENTS.md`. Use the architecture-review checkpoints before, during and after work within this lifecycle. Share the same investigation and evidence. Select verification automatically for the affected surfaces, including ArchUnit when backend structure or policy may change. Create or update the required change record before implementation and record the assessment there. Keep routine changes lightweight.

Follow root navigation guidance when tracing callers. For defects, reproduce and isolate the cause. For behavior changes, exercise one observable outcome at a time, starting with a failing test where practical. Prefer the simplest complete fix. Optional aids include diagnosing-bugs, tdd and ponytail.

1. Read repository instructions and the originating request. Identify the issue or use the original request as the source. Create an issue only when authorized. Capture the original requirements, scope and observable acceptance criteria in a change record copied from `docs/changes/template.md` before editing the implementation.
2. Establish the baseline and trace existing code, contracts and relevant tests. Propose a design for substantial work and obtain approval for consequential decisions the request has left open. Append approved scope changes with rationale. Preserve the original requirements and acceptance criteria.
3. Work on a feature branch or isolated worktree. Preserve unrelated changes. Implement the smallest coherent solution and add regression coverage for changed behavior and meaningful failures.
4. Run applicable checks and map evidence to acceptance criteria. Self-review the full diff, including configuration and migrations. Complete the record with design, implementation, risk, rollback and verification. Leave independent review pending.
5. Commit, push and open a PR only to the extent explicitly authorized. Use the PR template and pass the issue, change record, base/head revision and checks to an independent reviewer in a fresh session. The implementation agent never merges directly to main. Invocation grants no publication, merge or deployment authority.
