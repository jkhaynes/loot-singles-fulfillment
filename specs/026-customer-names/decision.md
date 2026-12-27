ESCALATE

## Why
The change adds a column to the production orders table and starts storing and showing customers' names. A merge to `main` applies that migration and deploys it, so the owner decides, not the approver. I found nothing to fix: every criterion is met, round 2 passed on every lens, and I would merge this myself.

Checked at ff8b0d9, on a clean copy, with the steps of `.github/workflows/pr-quality-gate.yml` (there is no `scripts/check`, and `CLAUDE.md` names none):

- Backend: build, formatting, 549 of 549 unit tests and 497 of 497 integration tests pass.
- Frontend: lint, build, formatting and 569 of 569 tests pass.
- The tracked-secrets scan finds nothing.
- `git merge-tree` against `origin/main` reports no conflicts.
- I did not run Playwright. The launching agent reports that the full suite passed on a45b066; only review files changed after that.

All four tickets are `Status: done`. The change adds no dependency and doesn't touch CI, hooks, sign-in rules or `design/`.

## Acceptance criteria
"Ran" means I read the test and ran it by name. The other backend and frontend tests passed in the full runs above. For browser tests I rely on the reported Playwright run.

### Ticket 01: names arrive and show in Orders
1. First and last name stored, trimmed and joined: met. `TcgplayerCustomerNameTests`, `New_orders_arrive_with_their_customers_name_when_TCGplayer_gives_one`.
2. A missing or odd name costs only the name: met. `A_customer_in_an_odd_form_costs_the_name_and_nothing_else`.
3. An update sets a different name, counts it and keeps a known one: met. `The_update_sets_the_name_of_API_orders_already_here_and_counts_it`.
4. PDF orders get no name: met. `An_order_from_a_packing_slip_gets_no_name_from_an_update`; the PDF import never sets one.
5. No extra request, no email or address kept: met. The converter skips everything but the two name fields; ran `A_full_API_import_stores_only_the_name_and_logs_no_customer_value_token_key_or_body`.
6. No name in any log: met. Same test, ran.
7. The model check allows an exact list only: met. `DomainAndApplicationModels_ExposeNoSettableCustomerPiiButTheListedNames`.
8. Optional column, no length limit, previous version still runs: met. The migration adds one nullable `nvarchar(max)` column; `A_name_of_any_length_is_kept_whole`. That the previous version runs against it follows from the column being nullable; no test runs the old version.
9. Orders rows match the prototype: met. `OrdersPage.test.tsx`, `orders-list.spec.ts`, and the UI review's comparison.
10. What to call an order is decided in one place: met. `frontend/src/features/orders/orderName.ts`, with its own tests.
11. List order, next order, claiming and scanning unchanged: met. The diff changes none of their rules, and their existing tests pass.
12. Made-up data, its README and the request contract updated: met. Read in the diff.
13. Browser test at both sizes: met. `orders-list.spec.ts`.
14. Test-first, existing tests pass: tests pass. Test-first order can't be proven from one commit per ticket.

### Ticket 02: a name goes when its order goes
1. Deleting clears the name, a kept order keeps it: met. `OrderDeletionRepositoryTests`.
2. Closing an order nobody holds clears it: met. Ran `Closing_an_order_deletes_its_customers_name`.
3. A held closed order keeps it until release or force-release: met. Ran `A_held_closed_order_keeps_its_name_until_it_is_released`, both cases.
4. Releasing an open order keeps it: met. Ran `Releasing_an_open_order_keeps_its_name`, both cases.
5. A reopened order gets it back with no extra request: met. Ran `An_order_that_is_open_again_comes_back_with_its_name`.
6. Claim or release racing a closure leaves no hidden name: met. The two race tests in `ExistingOrderRepositoryTests`.
7. Tested on a real database, on hidden rows: met. The tests use a SQL Server container and read past the filters.
8. Test-first, existing tests pass: as ticket 01.

### Ticket 03: names on Home
1. Next and held order show name and number: met. `DashboardPage.test.tsx`, `customer-names.spec.ts`.
2. "Being picked" has one line per order, "You are" decided by employee id: met. Same files; `WorkLinks.tsx` compares ids.
3. "Needs attention" leads with the name: met. Same files.
4. Number when there is no name: met. `DashboardPage.test.tsx`.
5. Long names wrap: met. `customer-names.spec.ts` checks nothing is cut off or scrolls sideways.
6. Counts, tabs and buttons as before: met. Existing tests pass.
7. Browser test at both sizes: met. `customer-names.spec.ts`.
8. Test-first, existing tests pass: as ticket 01.

### Ticket 04: names while picking, finishing and in messages
1. Order page headed by name and number: met. `OrderDetailPage.customerNames.test.tsx`.
2. Phone line on every card and the final review: met. Same file and `customer-names.spec.ts`.
3. Pick complete shows the name above the number: met. `PickEnding.test.tsx`.
4. Messages say "name (number)": met. Round 1 found two that didn't; both are fixed in dde67ce with tests.
5. Number once without a name, long names wrap: met. Same files.
6. The label carries no name: met. `Label_CarriesNoCustomerInformation` and the print check in `customer-names.spec.ts`.
7. Packing slip privacy tests unchanged: met. No packing slip file is in the diff.
8. Quantity, card and buttons still fit a phone: met. `customer-names.spec.ts`, `order-page-phone.spec.ts`.
9. Browser test at both sizes: met. `customer-names.spec.ts`.
10. Test-first, existing tests pass: as ticket 01.

## For the owner
**Decision:** may this go to a PR and, once CI is green, merge? That adds the `CustomerName` column in production and begins storing names at the next Update orders. You already approved the feature and the privacy exception (PRD §27, amendment A20).

Look at:

- `backend/src/LootSingles.Infrastructure/Persistence/Migrations/20261227035554_AddOrderCustomerName.cs`: one nullable column, no existing data changed.
- `backend/src/LootSingles.Infrastructure/Tcgplayer/TcgplayerCustomerNameConverter.cs`: the only place customer data is read.

**After the deploy:**

1. Press Update orders and compare a few names with their packing slips. The field names come from TCGplayer's published schema and no one has checked them on a live order. If they differ, orders still import and show their numbers.
2. If production is ever put back to the previous version after names are stored, that version hides orders without deleting their names. Clear the names on hidden orders once afterwards. The deploy's automatic rollback can cause this too, but only if someone pressed Update orders before it rolled back.
