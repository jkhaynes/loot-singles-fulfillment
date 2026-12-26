# 01: See a card's image larger

**What to build:** Tapping or clicking a card image, on the phone's picking screen or in an order's list, shows that card as large as the window allows. A tap or click anywhere, the back button or Esc closes it, back on the same card.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

**Spec:** user stories 1 to 7, 10 to 13, 15, 16, 18 to 20 in [`spec.md`](../spec.md)
**Prototype:** `#pick` and `#order`, every state, with and without `/view/0` ([`mockup.md`](../mockup.md))

- [ ] The image on the picking screen, and every image in the order's list, opens that card larger; the list's work whether or not the person holds the order
- [ ] The larger view shows the image and the closing line only, sized and styled as in the prototype, using the design system's styles
- [ ] The picking screen's image has the magnifier mark; list images have none, and show the zoom cursor and outline on a computer
- [ ] A line with no image, or whose image doesn't load, has nothing to tap and still says "No image"
- [ ] A tap or click anywhere closes it, as does Esc; the line says "Tap" where there is no mouse and "Click" where there is
- [ ] The back button closes it and stays on the order; closing any other way leaves no extra step in the history
- [ ] Refreshing with a card open shows it again; a line that is no longer in the order, or has no image, opens nothing
- [ ] It stays open when the page switches between the phone and computer layouts
- [ ] The image already on the page shows at once and the largest one replaces it; "Loading a sharper image…" appears only after half a second, and "Couldn't load a sharper image." if it fails
- [ ] An image with no larger version shows no loading message
- [ ] A double tap with the second tap over Picked records nothing; taps underneath work again after 400 ms
- [ ] Opening and closing records nothing, doesn't reload the order, and returns to the same card and scroll position
- [ ] Swiping between cards works as before, including from the image
- [ ] Behaviour is written test-first, with page tests, viewer tests, and a browser test for the back button and the double tap; all existing tests pass
