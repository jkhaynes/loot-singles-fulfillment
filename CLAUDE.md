# CLAUDE.md

This file must be usable by Claude Code without requiring knowledge of any prior conversation. It defines the rules of engagement for AI-assisted work on this repository.

## Project

**Loot Singles Fulfillment** is an internal fulfillment application for Loot Card Shop. V1 replaces the printed TCGplayer invoice for the **picking** portion of order fulfillment with a responsive, set-aware, visual picking experience that strongly emphasizes high-risk information (quantity greater than one, variant, set, card identity), supports multiple concurrent pickers with exclusive order claiming, and represents picking problems explicitly instead of forcing a false happy path. See [`docs/prd/Loot_Singles_Fulfillment_PRD_v0.7.md`](docs/prd/Loot_Singles_Fulfillment_PRD_v0.7.md) for full detail.

## Product Authority

Source-of-truth hierarchy, highest first:

1. Confirmed Product Owner decisions
2. Approved PRD
3. Approved feature spec (`specs/NNN-*/spec.md`), including its implementation decisions
4. Approved tickets (`specs/NNN-*/issues/`)
5. Implementation

If artifacts at different levels conflict, **stop and clarify** rather than silently resolving the conflict by favoring the lower-level (more implementation-adjacent) artifact.

## No Invented Requirements

Do not add product functionality because it seems useful, standard, or convenient. Every requirement must trace to one of:

- A confirmed Product Owner decision
- The approved PRD
- An approved feature spec

Open questions in the PRD (Sections 41–42) are open. Do not silently convert them into implementation assumptions.

## Commands

```bash
# Check: ./scripts/check.sh   (or ./scripts/check.ps1)   format, lint, test, build; run it before calling work done. Needs Docker.
# Run:   ./scripts/start-dev.ps1        # API 7166/5098, web 5173, your configured dev database
# E2E:   npm --prefix frontend run test:e2e    # its own servers and a disposable SQL Server
# Format: dotnet csharpier format backend ; npm --prefix frontend run format
# Board: python3 scripts/dashboard.py --open   # live, read-only view of every feature
```

More, including single-suite commands: `docs/testing.md`.

## Temporary Files

- Name throwaway files in the repo `<name>.tmp.<ext>` (gitignored by `*.tmp.*`).
- Temp folders, downloads and logs go in the session scratchpad, not the repo.
- Delete files with a plain `rm` on the exact file. Never `rm -rf`.

## Where Things Live

| Need | Read |
|------|------|
| What we're building and why (the approved PRD) | `docs/prd/Loot_Singles_Fulfillment_PRD_v0.7.md` |
| Current status and next step | `docs/state.md` |
| How the system fits together | `docs/architecture.md` |
| Why a past decision was made | `docs/adr/` (technical), `docs/decisions/` (Product Owner) |
| How to test, and run the app for review | `docs/testing.md` |
| The app's look | `docs/decisions/visual-design-language.md`; `design/` once `/design-system` has run |
| Prototypes and reviewing in Lavish | `docs/design.md` |
| Non-negotiable engineering rules | `docs/constitution.md` |
| What reviewers check, severity, loop limits | `REVIEW.md` |
| Roles and project-specific validation gates | `docs/development/ai-assisted-development-workflow.md` |
| Feature specs and tickets, and how they're laid out | `specs/NNN-feature-name/`, `docs/agents/issue-tracker.md` |
| The project's language | `GLOSSARY.md` (once the first `/grill-with-docs` has created it) |
| Working in and watching worktrees | `docs/worktrees.md` |
| The whole AI workflow as one diagram | `docs/ai-workflow.html` (open in a browser) |

Read these when the task needs them, not up front.

## Workflow

This project plans and builds with **[Matt Pocock's skills](https://github.com/mattpocock/skills)** (the `mattpocock-skills` plugin), then checks every feature with its own **review panel**. Strict Test-Driven Development (Red → Green → Refactor) applies to all new or modified application behavior on every track (constitution Principle IV).

**The owner types some of these.** `/grill-with-docs`, `/to-spec`, `/to-tickets`, `/implement`, `/implement-spec`, `/triage`, `/wayfinder` and `/retro` can't be started by Claude. When one is next, say so and stop. Claude can start `tdd`, `diagnosing-bugs`, `code-review`, `/prototype` and `/review-panel` itself.

**Two names clash.** `/prototype` here means this repo's own skill (`.claude/skills/prototype`), for UI the owner approves; use `mattpocock-skills:prototype` only to answer a logic or state question. When a step or one of the skills says `code-review`, use `mattpocock-skills:code-review`.

**1. Pick the track by size of change**

- **Feature** (new behavior, touches several files, worth remembering why): the full track below.
- **Small change** (bug fix, tweak, refactor with no new user-visible behavior): no spec. `diagnosing-bugs` for bugs, `tdd` for everything else, then `code-review` before the PR. Anything that adds user-visible behavior is a feature and needs a spec.
- **Spike / experiment**: `mattpocock-skills:prototype` on a throwaway branch, no spec. If it survives, promote it to a feature.
- **Too big or foggy for one session**: `/wayfinder` first, then the feature track from `/to-spec`.

**2. Feature track: planning**

0. Worktree first: from the main checkout on `main`, `git worktree add .worktrees/NNN-feature-name -b NNN-feature-name main` (NNN = next number unused in `specs/` and in `git worktree list`; use `git worktree add`, not Claude's own worktree tool, so names match). Then start a new Claude session with that folder as its working directory (in the Claude desktop app, start it yourself; elsewhere, tell the owner to run `claude` there) and continue the feature in that session. Every later step runs in that folder. Guide: `docs/worktrees.md`.
1. `/grill-with-docs`: the owner is interviewed until every decision is settled. Terms go in `GLOSSARY.md` and hard-to-reverse decisions in `docs/adr/` as they come up.
2. `/prototype`: any feature with new or changed UI gets a clickable prototype (`specs/NNN-*/mockup/prototype.html`) styled only with the design system in `design/`, tried by `reviewer-ux`, then reviewed by the owner in Lavish. The spec waits for the owner's explicit approval, recorded in `specs/NNN-*/mockup.md` (`Approved: YYYY-MM-DD`, `Design system: vN`, the screens and states approved). No `design/` yet? `/design-system` first. Guide: `docs/design.md`.
3. `/to-spec`: writes `spec.md` from the conversation and `mockup.md`, after the owner agrees where it will be tested (the seams).
4. Human review of the spec, including its implementation decisions (constitution, "Architecture and Changeability Review").
5. `/to-tickets`: splits the spec into thin end-to-end tickets with their blockers, in `issues/`. The owner approves the breakdown before it is written.

Keep steps 1 to 5 in one session, without clearing it, so each builds on the same conversation. `docs/agents/issue-tracker.md` says where the files go and what they must contain.

**3. Feature track: implementation**

1. Install dependencies in the worktree and check that `scripts/check` passes before changing anything.
2. `/implement-spec`: builds the whole spec, one fresh subagent per ticket, test-first with `tdd` at the seams the spec agreed, unblocked tickets in parallel, all merged into the feature branch. It ends with `code-review` and a fix pass. Or `/implement` one ticket at a time, in a fresh session each, to stay closer to the work.
3. `/review-panel`: every `.claude/agents/reviewer-*.md` in parallel, fixes for at most 3 rounds, then the approver writes `decision.md` (`REVIEW.md`, Review panel). On ESCALATE, stop and ask the owner. Findings left unfixed go in the PR's "Review findings not fixed".
4. Open a PR with the repo's template (the `pr` skill helps with the summary and evidence), wait for `gh pr checks --watch` to be green, then merge. **A merge to `main` deploys to stage.** The merge-gate hook (`.claude/hooks/merge-gate.py`) blocks merging on red, pushing to `main`, and local merges of a branch whose PR checks aren't green.
5. `/retro`, when the build taught you something: it suggests changes to the docs, checks and rules.

The seams agreed in the spec count as the owner's confirmation for `tdd`: subagents don't ask again. Refactoring stays part of the TDD cycle here, even though the `tdd` skill leaves it to review (constitution Principle IV).

If implementation or review shows the spec is wrong, **stop and surface it**. Settle the question with the owner, update `spec.md` and any affected tickets, then continue. Never silently redesign the feature or normalize the spec to match the code.

**4. Before ending a session**

- Update `docs/state.md` (what changed, what's next, any blockers).
- Made a real architectural decision (library, data store, pattern, trade-off)? Add an ADR in `docs/adr/`.
- Changed how components connect? Update `docs/architecture.md`.
- Changed the workflow itself (this Workflow section, the review panel, the design or prototype skills, hooks, `scripts/check`, the dashboard, `pr-quality-gate.yml`)? Update `docs/ai-workflow.html` to match.
- Did a bug reach `main`? Log it under Escaped bugs in `docs/state.md` and close the loop.

## Important Boundary

Do not originate or replace a product specification or technical design by improvising when an approved spec already exists for that feature. If implementation discovers a contradictory requirement, a missing business rule, an unclear workflow, an architectural conflict, or a requirement that cannot reasonably be implemented as specified, **stop and surface the problem** rather than silently redesigning the feature or normalizing the specification to match whatever was implemented. Return to planning with the owner to resolve it.

## Product-Specific Safety Rules

- Quantity greater than one is a high-risk requirement and must receive strong visual emphasis wherever it is displayed.
- Exclusive order claiming must be concurrency-safe and enforced server-side; two pickers must never be able to claim the same order.
- Picking issues must not be silently ignored or dropped.
- An order with an unresolved blocking picking issue must not be represented as successfully picked.
- TCGplayer imported order data is authoritative.
- Catalog enrichment is supplemental and must never silently overwrite authoritative order attributes.
- **No image is better than the wrong image.** An ambiguous or unconfident catalog/image match must never be silently displayed as a best guess.
- PDF import/parsing must fail safely — reject and surface the problem rather than silently create an incomplete or incorrect order.
- Employee PINs must never be stored in plaintext.
- Customer PII should be minimized and must not be exposed to pickers beyond what picking requires.
- The one exception is the stored per-order packing slip (PRD §27): packing needs the customer's address, so the application keeps one slip per order. It is reachable only from the packing workflow, never from a picking surface, and every retrieval is logged. Do not widen that access, and do not extract further customer fields out of a slip into the data model.
- Do not add multi-tenant SaaS complexity; this is single-business software.
- Do not implement future V2/V3 features (packing verification, barcode/QR handoff, batch picking, camera-assisted verification) during V1 unless explicitly approved by the Product Owner.

## TCGplayer API Agreement

Loot Investments LLC's access to the TCGplayer API is governed by the TCGplayer API Terms and Conditions plus a signed **Legacy Qualified Addendum** (executed 2026-09-21). TCGplayer issued Loot's API keys under this addendum in 2026. Loot had no earlier API connection. Breaking the terms can end API access immediately. Every spec, plan, task, test and debugging step that touches the TCGplayer API must follow these rules:

- **One set of credentials.** Use the keys TCGplayer issued to Loot, and the store access token from authorizing those keys for Loot's own store, a one-time step done by a person through TCGplayer's Store Authorization Workflow. Don't create additional keys or integrations. The application itself never runs the authorization flow; it only reads the resulting token from configuration.
- **No more than 300 API calls per minute.** The application must throttle or queue its own calls to stay under the limit.
- **Identify every request.** Each request carries a User-Agent naming the business (Loot Investments LLC) and the application name and version.
- **Internal business use only.** API data is used solely for Loot's in-house fulfillment. It must not be republished, resold, transferred, licensed or exposed to any third party, including by sending it to external catalog or image services. Card images for API-imported lines come from TCGplayer's own data (Product Owner decision, 2026-10-08).
- **No API data in third-party generative AI tools.** This includes AI coding assistants such as Claude Code. Agents must not make live TCGplayer API calls and read the responses, and must not ask for real responses. Test fixtures are synthetic, built from TCGplayer's published response schema. When live behavior needs investigating, a human inspects it and describes it without pasting API data.
- **Credentials are secrets.** API keys and tokens live only in deployment configuration and user secrets, are never committed, and are never shared with a third party or pasted into an AI tool. The TCGplayer account itself is operated by Loot and is never shared.
- **Channels.** API data may be used only for Loot's physical store, its own webstore, TCGplayer.com and eBay.com.

## Definition of Done

A feature is not complete merely because code runs, or because production code exists. Before considering work complete, confirm:

- Required automated tests exist, following Red → Green → Refactor (constitution Principle IV) — not written after the fact merely to satisfy coverage
- Required tests pass
- Existing tests pass
- Implementation matches the approved specification
- Relevant error cases are handled
- Concurrency behavior is tested where applicable
- No secrets are committed
- No plaintext PINs exist
- Card image ambiguity fails safely (no image, not a guess)
- Parser changes are validated against representative fixtures
- Playwright validation is performed for critical user flows
- The build matches the approved prototype for new or changed UI
- New or materially changed application behavior has been evaluated for whether it warrants production logging (per the constitution's Observability standard); important events and failures are logged via `ILogger<T>` with safe, non-PII structured fields where warranted — logging is not added reflexively for behavior that doesn't need it
- Documentation is updated where required
- Every ticket in the feature's `issues/` is `resolved`, with its acceptance criteria ticked, except `ready-for-human` ones for after the merge
- `code-review` and `/review-panel` have been run on the branch, `decision.md` says `APPROVE` (or the owner settled the ESCALATE), and every Critical or Important finding is fixed or answered in the PR
- `docs/state.md` is updated

## Agent skills

### Issue tracker

Specs and tickets are committed files under `specs/NNN-feature-name/`, not GitHub issues. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default roles, written on each ticket's `**Status:**` line. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the root. See `docs/agents/domain.md`.

## Learned Rules

<!-- Short rules from owner corrections, dated. -->

- Stop only the processes you started, by PID. Never kill by image name (`taskkill /IM node.exe`, `chrome.exe`, `pkill node`): it ends the owner's browser and other sessions' servers. Run at most one dev server per worktree; agents that need the app at the same time serve their own copy of the build. (From the project template, 2026-10-20.)
