# Larger card image

**Status:** ready-for-agent (approved by the owner 2026-12-25, including the architecture and changeability review)
**Branch:** `024-larger-card-image`
**Date:** 2026-12-25
**Prototype:** [`mockup.md`](mockup.md), approved 2026-12-25, design system v3

## Problem Statement

A picker checks the card in their hand against the picture in the app. On a phone the picture takes under half the screen's height, and in an order's list it is 56 px wide on a phone and 112 px on a computer. The collector number, set symbol and other small print are hard or impossible to read, and those are what separate two printings with the same art.

## Solution

Tapping or clicking a card image shows that card as large as the window allows. On a phone it can be zoomed by pinching. A tap anywhere closes it, back on the same card.

The screens, wording and states are those in the approved prototype. Where this spec and the prototype disagree, stop and ask the owner.

## User Stories

### Opening

1. As a picker on a phone, I want to tap the card's image and see it fill the screen, so that I can compare it with the card in my hand.
2. As a picker, I want a magnifier on the large image while picking, so that I know it can be tapped.
3. As someone reading an order's list, on a phone or a computer, I want to open any card image in it, so that I can check a card without claiming the order.
4. As someone on a computer, I want the pointer and an outline to show that an image can be clicked.
5. As a picker, I want a card with no image to offer nothing to tap, so that I don't open an empty screen.
6. As a picker, I want swiping between cards to work as before, even when the swipe starts on the image.

### Looking

7. As a picker, I want only the card shown, so that nothing takes space from it.
8. As a picker on a phone, I want to pinch to zoom up to 3 times and drag to move around, so that I can read small print.
9. As a picker, I want the zoomed card to stay within reach at its edges, so that I can't lose it off the screen.
10. As a picker, I want the picture to appear at once and sharpen when the larger one arrives, so that I never look at an empty screen.
11. As a picker, I want to be told when the sharper image is still loading or couldn't be loaded, so that I know why it looks soft.
12. As a picker, I want the card to stay open when I turn the phone, so that I don't have to find it again.

### Closing

13. As a picker holding cards, I want to tap anywhere to close, so that I don't have to reach a corner.
14. As a picker, I want swiping down to close it when I'm not zoomed in, as in other photo viewers.
15. As a picker, I want the phone's back button to close the image and keep me on the order.
16. As someone on a computer, I want a click anywhere or Esc to close it.
17. As a picker, I want pinching or dragging never to close a zoomed card by accident.
18. As a picker, I want a double tap never to press a button underneath, so that I don't record a card as picked without meaning to.
19. As a picker, I want to come back to the same card and the same place in the list.
20. As a picker, I want opening and closing the image never to record anything about the card.

## Implementation Decisions

### Shape

- The change is in the web app only. There is no server, database, API or import change.
- **One new part, the card viewer.** It takes the line's image URL and name, and a way to say it was closed. It owns zoom, drag, gestures, the message line and loading the sharper image. Nothing outside it knows about those.
- **The order page owns which card is open** and draws the viewer once, beside the picking view and the list rather than inside either. Turning a phone past 700 px swaps one for the other, and the open card must survive that. It also keeps the viewer's touches away from the picking view's swipe.
- **The existing card image part becomes the button.** Both places already draw images through it, so both get the behavior from one change. When no source loads it still shows the no-image state, with no button.

### Which card is open

- The open card is kept in the browser's history entry for the order page, not in the address. Opening adds an entry and closing goes back one. That is what makes the phone's back button close the image.
- Refreshing the page while a card is open shows it again.
- If the open line is no longer in the order, or has no image, no viewer is shown.
- Opening or closing doesn't reload the order.

### Images

- The viewer shows the image already on the page first, then swaps in the largest one when it has loaded. If that fails, the first image stays.
- For TCGplayer images the largest is the 1000 px rendition the app already uses for sharp screens. Images from the other catalogs are already stored at their large size, so there is nothing sharper to load and no loading message.
- The loading message appears only after half a second, so a fast connection never flashes it.
- It is always the same product's image from the same source. No new image source is added, nothing is looked up, and a card without a confident image still shows none (PRD §17).

### Gestures

- A touch counts as a tap when one finger moves less than 10 px. Anything else is a drag or a pinch.
- Swiping down closes only when not zoomed, after 90 px. A shorter one springs back.
- The browser must not treat drags in the viewer as scrolling. In the prototype a quick flick otherwise made it ignore the next tap.
- For 400 ms after a tap or swipe closes the viewer, taps on the page underneath do nothing. This guards the Picked button.

### Look

- Styles come from the design system (v3): the image button with its mark, and the viewer. The app imports them as it does the rest of `design/`.

### Changeability

- A different way to close, a different zoom limit or added details would change only the viewer.
- Another screen that shows card images would reuse the image button and the viewer, and would need its own place to keep which card is open.
- No library is added. The gestures needed are few, and a photo-gallery library would bring features the owner declined.

## Testing Decisions

Good tests here do what a person does (tap, press Back, press Esc) and check what they then see. They don't check transforms or internal state.

- **Order page tests** are the main place: opening from the picking view and from the list, the right card, no button without an image, closing by click and Esc, Back closing it and staying on the order, nothing recorded, and staying open when the layout switches. The existing order page and picking view tests are the model.
- **Card viewer tests** cover the loading, loaded and failed messages, as the existing card image tests do for sources.
- **Browser tests** cover what only a real browser can show, with touch turned on: pinch then drag stays open, a tap then closes it, swiping down closes it, a double tap over Picked records nothing, and swiping between cards still works. The existing mobile picking test is the model.
- A person tries pinch, swipe and Back on a real phone before release. The prototype was only tested with simulated touch.

## Out of Scope

- Name, number, variant or quantity in the larger view
- Picking, reporting an issue or moving between cards from it
- Extra zoom on a computer
- New image sources, or showing an image where there is none today
- Images on the packing desk, which shows none
- A magnifier on the images in the list

## Further Notes

- The largest TCGplayer image should be about 700 px wide for a card. On a sharp phone screen that is close to full size already, so zooming makes print bigger rather than clearer.
- The PRD records this decision in §17.3.
