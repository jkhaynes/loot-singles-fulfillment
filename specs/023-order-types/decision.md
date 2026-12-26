ESCALATE

## Why
I found no defect that should block this, and every check I ran passes. It still needs you, because merging deploys to production, the change migrates the production database (4 migrations), and it changes a deletion permission: managers can now delete claimed orders there. Also, nobody has tried "Update orders" with Loot's real TCGplayer account, and the spec asks for the order time to be compared with the seller portal before release.

## Acceptance criteria
"Met" means the tickets' criteria are ticked, I found tests for the main rules, and the suites pass. I read the code and tests closely only where I say so.

1. New look and navigation: met. Page and browser tests pass, and the UI reviewer compared it with the prototype in both rounds.
2. Order type and customer order time: met on synthetic data. The time zone is an assumption (UTC) that only a person can check.
3. Managers choose what is imported: met. I read the settings endpoint (manager-only change, nothing chosen is refused) and the search filters (all three always sent).
4. Orders list: met. I read the sorting; browser tests cover long lists.
5. Home: met, by the passing tests and the UX review.
6. Finishing and Next: met. I read the claim query, which only takes a ready order of the requested type.
7. Packing is for shipping only: met. I read the shared "waiting to be packed" rule and the server's refusal of pickups.
8. Select and delete: met. I read the delete code: an order claimed after the check is kept.
9. Update orders: met on synthetic data. This was my spot-check: I read the feed, the closing code and `A_claim_racing_a_closure_either_fails_or_is_reported_as_the_holder`, which races a claim against a closure 20 times on a real SQL Server. It passed in my run.
10. Closed while picking: met. Tests cover the refusals, the release and a manager's force-release.

Checks I ran on 14cc7ee:
- Unit 522, integration 448, page 492 and browser 55 tests: all passed, each in one full run. This settles the two tests that had failed and been corrected earlier.
- Backend build (0 warnings), frontend build, lint (2 known warnings) and both format checks: passed. The project has no single check script, so I ran the CI steps, except its secrets scan, which the code reviewer ran.
- Merge with `origin/main`: no conflicts.
- All 10 tickets are done, and all five round 2 reviews are PASS.
- No new dependencies, and no CI or deployment file changes. The design system is v2, approved 2026-12-23.

## For the owner
Decide:

1. **May this go to production with its database changes?** They only add columns and one settings table. Existing orders become Shipping until the first update corrects them. See the four new files in `backend/src/LootSingles.Infrastructure/Persistence/Migrations/`.
2. **Do you confirm the new deletion rule for production?** Managers can delete any order, including one being picked, and the setting that prevented this is gone. The approved spec says so. See `OrderDeletionRepository.cs`.
3. **Will you check with the real account before merging, or straight after the release?** The spec wants the order time checked before release. The first "Update orders" permanently deletes the stored packing slips of orders it closes, and of any it corrects to pickup. An order closed by mistake can come back; its slip can't, and would have to be printed from TCGplayer.

Check with Loot's account, sharing only yes or no with an AI tool:

- Pickups come in with their cards, and none that were already collected.
- An order's time matches the seller portal. If it is off by whole hours, only `TcgplayerOrderTime.cs` changes.
- One shipped order, one marked Ready for Pickup and one cancelled each leave the list after an update.
- With pickups turned off none come in; the same for shipping.

On release day, look through the Review area. An order finished before this release with a card nobody looked at still shows as Ready, so "Next" can offer it although its sleeve is already there. The app has no record of which orders these are.

One small thing can wait: scanning such an order at the packing desk, once it is marked Needs Attention, says "This order has not finished picking yet" and doesn't mention the Review area (`PackingRepository.cs`, `Packability`).
