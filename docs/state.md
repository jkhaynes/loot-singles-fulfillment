# Project State

<!-- Session-to-session memory. Claude updates this at the end of each working session. Keep it short: replace old content instead of appending forever. The exception is Escaped bugs, a running log. -->

**Last updated:** 2026-12-23

## Current Focus

No feature in progress. The last one merged was `specs/021-local-mock-orders`.

## Recently Done

- New AI workflow (constitution 5.0.0): worktrees, prototypes, review panel, merge gate and dashboard from the project template, with Matt Pocock's skills for planning and building instead of Spec Kit and Superpowers.
- 021: local mock orders and order deletion
- 020: TCGplayer API import
- 019: automated deployment to stage and production

## Next Up

1. Run `/design-system` before the first feature with new or changed UI (`docs/design.md`).
2. The next feature is number 022, in its own worktree (`docs/worktrees.md`). It starts with `/grill-with-docs`, which also creates `GLOSSARY.md`.

## Blockers / Open Questions

- Manual tasks still unchecked: 021 T034 (the stage setting `OrderDeletion__AllowTouchedOrders`, and its checks on stage and production) and the `[MANUAL]` items in `specs/019-automated-deployment/tasks.md`. Some may be done but not ticked.
- Open product questions are in the PRD, Sections 41–42.

## Escaped bugs
<!-- Bugs that reached main. Each gets a regression test (red first) and, if a reviewer should have caught it, a line in REVIEW.md's Learned review rules. -->

## Notes for Next Session

- Specs 001–021 were built with Spec Kit, so they have `plan.md` and `tasks.md` instead of `issues/`, and mention commands and `.specify/` paths that no longer exist. Leave them as history.
