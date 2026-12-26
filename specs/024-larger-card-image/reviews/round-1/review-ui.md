VERDICT: PASS

## Findings
None.

## Notes
What was checked: the built app (static copy on port 5343, `/api` and card images faked) next to the prototype, at 390x844, 360x640, 844x390, 1280x800 and 2560x1440. States: picking view, card already picked, order list (phone and computer, hover and keyboard focus), viewer, pinch-zoomed viewer, slow and failed sharper image, no image, image that fails to load. The image, mark and viewer boxes measured the same as the prototype's at the sizes compared, and `design/tokens.css` and `design/components.css` match the app's copies and the prototype's. The faked card art is plainer than the prototype's. No real phone was used.

- Zoomed in, the "Tap anywhere to close" line sits on top of the card. On a pale card the grey text has only its dark halo behind it and is faint. The approved prototype and design system style it the same way, so this is not a build deviation. If the owner finds it hard to read on a real phone, give `.viewer__hint` a solid or tinted backing in `design/` through `/design-system`.
- On a phone (touch emulation), the grey hover outline stays around the card image after the viewer is closed, and looks like a selected state. The prototype does the same. If it shows on a real phone, limit `.zoomable:hover img` to `@media (hover: hover)` in `design/components.css`.
