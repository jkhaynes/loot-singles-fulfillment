VERDICT: CHANGES

## Findings
1. [Important] frontend/src/features/orders/OrderDetailPage.tsx:246-257 A picker who holds one order, opens another from Orders and presses Claim gets "You already have an order claimed. Finish or release it before claiming another." It names neither the held order nor this one, so they can't tell which row or sleeve it means. Seen in the running app. Spec user story 12, ticket 04 ("messages about claiming, already picking ... say name (number)") and the prototype ("You're already picking Name (number).") all ask for the name. The same attempt from the Orders list does say "You're already picking Yuki Tanabe (SYN-0004-A1)." Fix: name the held order here too, the same way. `frontend/src/features/orders/NextOrder.tsx:68` is the same class: it passes no held order to `AlreadyPicking`, so Pick complete's "Next ... order" button says "You're already picking another order." (read in code, not reproduced). The page knows only the held order's id in both places, so it has to look the name up.

## Notes
- The approved prototype shows a "Name (number) released" toast after every release. The app shows one only when the release takes a closed order off the list. That was already so before this branch.
- Names, the number-only fallback and a long name looked right on Home, Orders, the order page, phone picking (390 and 320 px), Pick complete, the delete dialog and the claim-race message, with no sideways scroll on the screens captured. The label preview carries no name.
- Not walked in the browser: "Needs attention" with a name, the kept-order message and force-release failure (read in code only).
