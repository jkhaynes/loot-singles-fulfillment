# 02: Zoom in and swipe it away on a phone

**What to build:** On a phone, pinching zooms the larger card so small print can be read, dragging moves it around, and swiping down closes it when it isn't zoomed.

**Blocked by:** 01: See a card's image larger

**Status:** ready-for-agent

**Spec:** user stories 8, 9, 14, 17 in [`spec.md`](../spec.md)
**Prototype:** `#pick/normal/view/0` ([`mockup.md`](../mockup.md))

- [ ] Pinching zooms from 1 to 3 times, around the point between the fingers
- [ ] Dragging a zoomed card moves it, and it can't be dragged past its own edges, including after the phone is turned
- [ ] Pinching, or dragging a zoomed card, never closes it; a tap afterwards does
- [ ] When not zoomed, the card follows a downward swipe; past 90 px it closes, and a shorter one springs back
- [ ] The first tap after a quick flick works, on the viewer and on the page underneath
- [ ] A swipe that closes the card can't press anything underneath, and never changes which card is being picked
- [ ] The page behind doesn't zoom or scroll, and isn't left zoomed after closing
- [ ] Opening a card always starts unzoomed
- [ ] A computer has no extra zoom
- [ ] Behaviour is written test-first, with browser tests that use real touch input at a realistic speed; all existing tests pass
- [ ] Noted for the owner: pinch, swipe and Back still need trying on a real phone before release
