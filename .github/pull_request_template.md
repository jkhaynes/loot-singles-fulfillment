## Summary
<!-- What changed and why, in two or three lines. -->

## Spec
<!-- Link specs/NNN-feature-name/ (and the PRD section if useful), or write "small change". -->

## Testing
<!-- Commands run and the key output, e.g. `./scripts/check.sh`: all steps passed. Include Playwright for picking flows. -->

## Product-Specific Safety Checks

- [ ] TCGplayer order data remains authoritative
- [ ] Ambiguous images fail safely (no guessed image)
- [ ] Quantity behavior verified
- [ ] Concurrency reviewed if relevant
- [ ] PIN/credential handling reviewed if relevant, and no secrets or plaintext PINs committed
- [ ] PII impact reviewed if relevant
- [ ] TCGplayer API Agreement followed if relevant
- [ ] No unapproved scope expansion

## Risk
<!-- Low, Medium or High, plus one line on why. Say whether it is a one-way or two-way door, and what it could break. Merging deploys to stage: name any migration, new setting, or Azure or cost impact. -->

## How to revert
<!-- e.g. Revert this PR; no data migration. -->

## Review findings not fixed
<!-- Each review panel finding (specs/NNN-*/reviews/, decision.md) or other reviewer finding left as is, with the reason. "None" if all were fixed. -->
