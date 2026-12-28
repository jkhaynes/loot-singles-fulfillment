# 01: Save each card on its own

**What to build:** A picker on a slow connection can move on and pick another card while the first is still saving, and nothing gets mixed up. If the order was taken from them, the page shows that instead of asking them to try again. The screen looks as it does today.

This also prepares the later tickets: picks, reports and releases each tell their caller whether they were saved. See "Saving" and "Who owns what in the web app" in the [spec](../spec.md).

**Blocked by:** None (can start immediately)

**Status:** done

- [x] Two cards can be saving at once. Only a card that is being saved says so and has its record button off
- [x] A reply updates only the line it was for: two saves finishing in either order leave both cards picked
- [x] After a saved pick the view moves on only if that card is still showing, to the next unresolved card as the order now stands (025)
- [x] Finishing still waits for every save in progress, and nothing is recorded once finishing has begun
- [x] When a pick, report or finish is refused because the claim is gone, the page reads the order again and shows who has it, on a phone and on a computer
- [x] An order deleted or closed on TCGplayer is handled as today
- [x] The computer's list works as before, and its existing tests pass unchanged apart from any that expect today's message for a lost claim
- [x] Order page tests cover saves finishing out of order and a lost claim

## Comments

- 2026-12-28: A refused release also reads the order again, as the spec's "Saving" section says for any lost claim.
- 2026-12-28: The server says an order is packed before it checks the claim. A pick or report refused for that reads the order again too, and says it can no longer be picked.
- 2026-12-28: Finishing an order with nothing picked still says so before the claim is checked. Releasing it then shows who has it.
