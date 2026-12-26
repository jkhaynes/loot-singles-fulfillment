ESCALATE

## Why
I found no code defect that blocks the merge: every acceptance scenario is met by the code, the quality gate's steps pass and there are no merge conflicts. It still needs you because merging deploys to production, and T025 (register the app with the gateway and add its key) is not checked off. Without that key, "Update orders" stops working and reports "isn't set up here". The change also replaces the credentials the app uses to get TCGplayer data, edits the CI secret scan, and rewrites the TCGplayer API agreement rules in `CLAUDE.md`, all of which need your sign-off.

## Acceptance criteria
Checked at 6b8db96; only review files were added after cfca39c. I ran the backend checks in a scratch clone, because some integration tests cannot find the repository root in a git worktree: C# formatting and build pass, unit 529/529, integration 481/481. In the worktree, frontend lint, 521/521 tests, build and formatting pass, and the CI secret scan has no matches. I did not run Playwright; the orchestrating session's output shows 66 passed on cfca39c's content.

**Story 1, orders through the gateway**
1. Every request goes to the gateway, with the same results: met in tests. `TcgplayerServiceCollectionExtensionsTests`, `SyntheticTcgplayerSourceTests` and the full-import controller test pass. The seven paths are on the allowlist in the gateway's source. No live import has been tried.
2. A wait in the gateway's queue is not a failure: met. The app allows 125 s. The gateway's source allows 30 s in the queue and 30 s per attempt, and research R5 puts its longest answer at 120 s. The timeout is covered by unit tests.
3. Progress advances as before: met, by the full-import controller test and the Playwright import case.
4. A retry imports the rest without duplicates: met, by `An_outage_after_two_orders_fails_the_stream_keeps_them_and_a_retry_imports_the_rest_once`.

**Story 2, connection problem or temporary outage**

5. Unknown app key needs a manager: met, by `A_wrong_gateway_key_ends_the_stream_access_refused`.
6. TCGplayer refusing the credentials needs a manager: met, by `A_gateway_refusal_ends_the_stream_in_its_category` and the new Playwright case.
7. Path or priority not allowed needs a manager: met, by the same controller test.
8. Busy, queue timeout, shutting down or TCGplayer unreachable can be retried: met. This was my spot-check of T015: I read the test, it covers all four codes and the exact message, and it passed in my run. The codes match the gateway's source.
9. Gateway unreachable or too slow can be retried: met, by `A_gateway_that_cannot_be_reached_ends_the_stream_unavailable` and the timeout unit tests.
10. A failure partway keeps completed orders and leaves no partial order: met, by `A_refusal_on_a_later_items_call_keeps_earlier_orders_whole_and_imports_no_partial_order`.

**Story 3, no TCGplayer credentials in the app**

11. Works with only the gateway settings: met, by `With_only_the_gateway_settings_and_no_TCGplayer_keys_the_import_succeeds`.
12. A missing address or key reports "isn't set up here" and sends nothing: met. The controller test covers a missing key; `TcgplayerOptionsTests` covers either one missing.
13. Leftover TCGplayer keys are never used: met, by the two `Leftover_TCGplayer_keys...` tests. They remain in production's settings until T026.

**Story 4, local and test runs stay synthetic**

14. Development imports synthetic orders and sends nothing out: met, by `SyntheticTcgplayerSourceTests`.
15. End-to-end tests use synthetic data with the same identity and priority: met. The E2E host uses the stand-in gateway, which refuses a request without the right key.

**Other gates**
- All five round 1 reviews are `VERDICT: PASS`. Their notes contain no blocking problem apart from the rollout step below.
- Tasks: not met. T025 and T026 are open. T026 is meant to happen after the merge.
- `git merge-tree` against `origin/main` (0ae63d5, current on GitHub) reports no conflicts.

## For the owner
1. **Before merging, do T025**: `specs/022-tcgplayer-gateway/quickstart.md` section B, steps 1-3. Create the key, register `loot-singles-fulfillment-production` with the gateway at `interactive` priority, and add the `tcgplayer-gateway-key` secret and `Tcgplayer__GatewayKey` setting to `ca-loot-singles-prod`. Check that the gateway's `/status` lists the app, then check off T025.
2. **Approve the credential and CI change**: `.github/workflows/pr-quality-gate.yml` (one line, which adds `GatewayKey` to the secret scan and loosens nothing), and `TcgplayerGatewayHandler.cs` and `TcgplayerOptions.cs` in `backend/src/LootSingles.Infrastructure/Tcgplayer/`.
3. **Approve the new agreement wording**: "TCGplayer API Agreement" in `CLAUDE.md`. It says the gateway now holds the credentials, enforces the 300-a-minute limit and identifies requests.
4. **Decide whether to turn off redirects first (optional)**: the TCGplayer client still follows redirects, which would resend the gateway key to another host. The security review found no way to reach this today, because the gateway does not pass redirect addresses on. Setting `AllowAutoRedirect = false` in `TcgplayerServiceCollectionExtensions.cs` would rule it out.
5. **After merging, do T026**: run one "Update orders" on production, then delete the three old `tcgplayer-*` secrets and their settings (section B, steps 5-6).
