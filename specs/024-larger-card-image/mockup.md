# Prototype: larger card image

Approved: 2026-12-25
Design system: v3
Prototype: mockup/prototype.html

Open a state with `prototype.html#<screen>/<state>`, and add `/view/0` to open the first card. Both screens work on a phone (under 700 px wide) and on a computer.

## Screens and states
- Picking one card on a phone (`#pick`): normal, card already picked, large image loads slowly, large image doesn't load, no image for this card
- The whole order (`#order`): the same states
- The larger card (`/view/<n>`): at full size, zoomed, sharper image loading, sharper image not loaded

## What was approved
- Tapping or clicking a card image shows that card as large as the window allows, up to 716 px wide.
- The larger view shows the image only: no name, number, variant or quantity.
- It is for looking only: no Picked button and no moving to another card.
- On a phone, pinch zooms up to 3 times and dragging moves the zoomed card. A computer has no extra zoom.
- A tap or click anywhere closes it, and so do swiping down when not zoomed, the phone's back button and Esc. Pinching and dragging a zoomed card don't.
- There is no close button. A line under the card says "Tap anywhere to close" on a phone and "Click anywhere to close" on a computer. The owner chose this over a round X, a plain X and a Close button at the bottom.
- The same line says "Loading a sharper image…" or "Couldn't load a sharper image." first when that applies.
- Taps are ignored for 400 ms after a tap or swipe closes it, so a double tap can't press Picked underneath.
- The large image on the picking screen has a magnifier mark. Images in the order's list have none; on a computer they show the zoom cursor and an outline on hover.
- A card with no image has nothing to tap and still says "No image".
