Starting commit: d4751f0b1cdd94d9a2d227df53fc5a9c35042023

## Findings
1. ux, claiming a second order doesn't name the one already held: fixed in dde67ce, test `names the order you already hold when another is claimed` (order page) and `names the order this person already holds` (Pick complete)
   - Both places now look the held order up in the dashboard data and say "You're already picking Name (number). Finish or release it first.", with the link.
   - The order page uses the same alert as Home and Orders, so this one message there is now a warning, not a danger alert.
   - If the lookup fails, the message says "another order" and still links to it. Tests: `explains rather than failing when the viewer already holds another order` and `still leads to the held order when it cannot be looked up`.

## Check
There is no `scripts/check`, and `CLAUDE.md` names none, so these are the frontend steps of `.github/workflows/pr-quality-gate.yml`:

- `npm run lint`: pass (warnings only)
- `npm run test`: pass (569/569)
- `npx tsc -b` and `npx vite build` (output to a temp folder): pass
- `npm run format:check`: pass

The backend steps were not run again: this round changes no backend file. Playwright was not run.
