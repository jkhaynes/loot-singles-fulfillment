# AI-Assisted Development Workflow

This document explains how AI-assisted development works on Loot Singles Fulfillment, for any engineer joining the project without prior context.

## Purpose

AI accelerates development but is not an autonomous source of product requirements. Every implementation decision must trace back to a human-approved source of truth. This workflow exists to keep AI-assisted speed from silently turning into unapproved scope.

## Tracks

The steps live in one place, the shared workflow (`~/source/repos/home/docs/workflow.md` on the developer's machine), and what is particular to this repository is in [`CLAUDE.md`](../../CLAUDE.md), under Workflow. In short:

- **Feature** (new behavior, several files, worth remembering why): the full flow below.
- **Small change** (bug fix, tweak, or refactor with no new user-visible behavior): no spec. `diagnosing-bugs` for bugs, `tdd` for everything else, then a code review. Anything that adds user-visible behavior is a feature and needs a spec.

Strict TDD (Red → Green → Refactor, constitution Principle IV) applies to every track.

Features up to 022 were designed with Spec Kit and built with Superpowers. Both are retired. Their `plan.md` and `tasks.md` files stay as they are.

## Roles

### Product Owner

The Loot Card Shop owner. Validates business workflows and requirements, and is the final authority on product decisions.

### Developer

Owns technical decisions, code review, architecture, and approval of specifications and plans before implementation begins.

### Matt Pocock's skills

Settle the idea with the developer, write the spec and its tickets, build each ticket test-first and review the code.

### Review panel

Reviews the whole branch before the pull request: security, code, smells, UX and UI reviewers in parallel, at most 3 fix rounds, then an approver that escalates risky changes to a person.

### Claude Code

Acts as the AI implementation agent, operating under the constraints in [`CLAUDE.md`](../../CLAUDE.md) and the approved spec.

## Source of Truth Hierarchy

See the hierarchy defined in [`CLAUDE.md`](../../CLAUDE.md). When artifacts conflict, work stops for clarification rather than silently resolving in favor of the lower-level artifact.

## Full Workflow (feature track)

```text
1.  Product Owner feedback or approved PRD requirement
2.  Settle the idea                     (/grill-with-docs)
3.  Clickable prototype, if it has UI   (/prototype), approved by a person
4.  Feature specification               (/to-spec)
5.  Human architecture and changeability review   (required; see constitution "Architecture and Changeability Review")
6.  Tickets                             (/to-tickets)
7.  Human review / approval of the tickets (no GitHub issue required)
8.  Build, one ticket at a time         (/implement), strict TDD per constitution Principle IV, then a code review
9.  Automated build/tests pass
10. Review panel                        (/review-panel)
11. Pull request, CI, human review, merge
```

The approved spec and tickets are the implementation contract for a feature. If the build or a review surfaces a contradiction, a missing rule or an architectural conflict, work stops and the spec is settled with the owner first. It is never resolved ad hoc during implementation. See the source-of-truth hierarchy in [`CLAUDE.md`](../../CLAUDE.md).

## Code Review

| Step | Evaluates | When |
|---|---|---|
| Human architecture/changeability review | The *proposed design* | After the spec, before the tickets |
| Code review | Each ticket against the spec and the project's standards | As the build finishes |
| Review panel | The whole branch against the approved spec and constitution | Before the pull request, once local build/tests pass |

Critical and Important findings are fixed before merge; behavioral fixes are test-first (the regression test that shows the defect comes before the fix). Minor findings are the Developer's call. A round with no Critical or Important findings is the stopping point.

## Feature Branches

No product feature work is committed directly to `main`. Each feature is developed on its own branch in the main checkout (no git worktrees, so the owner can follow along in their own editor) and merged via pull request after review and CI. A merge to `main` deploys to production, unless it changes only documentation.

## Testing

Planned stack:

- **xUnit** — backend unit/integration tests
- **Vitest** and **React Testing Library** — frontend unit/component tests
- **Playwright** — critical end-to-end workflows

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
