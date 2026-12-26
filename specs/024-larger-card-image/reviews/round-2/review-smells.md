VERDICT: PASS

## Findings
None.

## Notes
1. frontend/tests/orders/OrderDetailPage.cardViewer.test.tsx:232-239 Duplicate Code (test data built by hand): the new `claimOrder` mock spells out a whole `OrderClaimUpdate`. `tests/support/orderBuilders.ts` has `buildReleased` for what a release answers but nothing for a claim, and `OrderDetailPage.test.tsx` already writes the claim answer out inline many times. Extract Function: a `buildClaimed()` beside `buildReleased`, used by the new test.
