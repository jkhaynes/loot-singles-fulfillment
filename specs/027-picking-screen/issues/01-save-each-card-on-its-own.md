# 01: Save each card on its own

**What to build:** A picker on a slow connection can move on and pick another card while the first is still saving, and nothing gets mixed up. If the order was taken from them, the page shows that instead of asking them to try again. The screen looks as it does today.

This also prepares the later tickets: picks, reports and releases each tell their caller whether they were saved. See "Saving" and "Who owns what in the web app" in the [spec](../spec.md).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Two cards can be saving at once. Only a card that is being saved says so and has its record button off
- [ ] A reply updates only the line it was for: two saves finishing in either order leave both cards picked
- [ ] After a saved pick the view moves on only if that card is still showing, to the next unresolved card as the order now stands (025)
- [ ] Finishing still waits for every save in progress, and nothing is recorded once finishing has begun
- [ ] When a pick, report or finish is refused because the claim is gone, the page reads the order again and shows who has it, on a phone and on a computer
- [ ] An order deleted or closed on TCGplayer is handled as today
- [ ] The computer's list works as before, and its existing tests pass unchanged apart from any that expect today's message for a lost claim
- [ ] Order page tests cover saves finishing out of order and a lost claim
