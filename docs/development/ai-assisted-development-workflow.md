# AI-Assisted Development Workflow

This document explains how AI-assisted development works on Loot Singles Fulfillment, for any engineer joining the project without prior context.

## Purpose

AI accelerates development but is not an autonomous source of product requirements. Every implementation decision must trace back to a human-approved source of truth. This workflow exists to keep AI-assisted speed from silently turning into unapproved scope.

## The workflow

It follows the owner's project template, adapted to this repository. The steps are kept in one place each:

- **Step by step**: the Workflow section of [`CLAUDE.md`](../../CLAUDE.md)
- **As a picture**: [`docs/ai-workflow.html`](../ai-workflow.html) (open in a browser)
- **Worktrees, one per feature**: [`docs/worktrees.md`](../worktrees.md)
- **Design system and prototypes**: [`docs/design.md`](../design.md)
- **Reviews, severity and the review panel**: [`REVIEW.md`](../../REVIEW.md)
- **Tests, and running the app for review**: [`docs/testing.md`](../testing.md)
- **Rules nothing overrides**: [the constitution](../../.specify/memory/constitution.md)

The source-of-truth hierarchy is in [`CLAUDE.md`](../../CLAUDE.md). When artifacts conflict, work stops for clarification rather than silently resolving in favor of the lower-level artifact.

## Where people decide

| Point | Who | What |
|---|---|---|
| Prototype, for new or changed UI | Owner | Approves the screens and states in Lavish before the spec is written |
| Clarify | Owner | Answers open questions |
| After `/speckit-plan` | Developer | Architecture and changeability review of the proposed design |
| After `/speckit-analyze` | Developer | Approves `tasks.md` |
| Review panel says ESCALATE | Developer, or Product Owner for a product question | Settles it before the PR opens |
| Production release | Reviewer | Approves the deploy (a merge to `main` only reaches stage) |

When the panel says APPROVE and CI is green, the change can merge without a person reading the code first.

## Roles

### Product Owner

The Loot Card Shop owner. Validates business workflows and requirements, and is the final authority on product decisions.

### Developer

Owns technical decisions, code review, architecture, and approval of specifications and plans before implementation begins.

### Spec Kit

Owns feature design: constitution, feature specification, clarification, technical planning, task breakdown, and artifact analysis.

### Superpowers

Owns implementation: carrying out the approved `tasks.md` test-first with one subagent per task, per-task spec-compliance and code-quality review, and code review of the branch. It also runs the small-change and spike tracks.

### Review panel

Checks the finished branch: security, code, code smells, UX and UI reviewers in parallel, a fixer, and an approver that writes `decision.md`. It never merges.

### Claude Code

Acts as the AI implementation agent, operating under the constraints in [`CLAUDE.md`](../../CLAUDE.md), Spec Kit, and Superpowers.

## Project-Specific Validation Gates

These gates apply in addition to normal code review, and reflect the highest-risk failure modes identified in the PRD.

### TCGplayer Import Changes

Must be tested against representative, sanitized packing-slip fixtures. Parser uncertainty must fail safely — surface an import problem rather than silently creating an incomplete or incorrect order.

### Card Enrichment Changes

Tests must prove that ambiguous or unconfident catalog matches do not display a guessed image. "No image is better than the wrong image" is a hard product rule, not a UX preference.

### Order Claiming Changes

Must include concurrency testing demonstrating that two employees cannot successfully claim the same order.

### Quantity UX

Quantity greater than one must be represented correctly and prominently through import, persistence, API, and UI — end to end, not just at the point of display.

### Picker UI

Critical picking flows must receive Playwright/browser validation on responsive viewport sizes representing both desktop and mobile phone use.
