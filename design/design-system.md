# Design system

Version: 3
Approved: 2026-12-25

## What the owner brought
The look the app already ships, not a new one:
- `docs/decisions/visual-design-language.md` (confirmed 2026-08-21)
- `frontend/src/styles/tokens.css` and the shipped screens

## Direction
Charcoal surfaces, Loot green for the main action, soft corners, fast to scan.

Where the app disagreed with itself, the system picks one (shown side by side in `style.html`): a color per status, one button font, one button shape per size, brighter quiet grey and red text, one message style, one dark-on-green shade.

Chosen by the owner during review:
- **Phone:** a labelled bottom menu (Home, Orders, Import, More) instead of buttons at the top, which looked "out of place". Every screen starts with a title bar of the same height; Home says "Home" with the person's name at the right, because the large greeting looked "ugly".
- **Home on a phone:** All, Pickup and Shipping tabs, with the next order for the chosen tab and one Start picking button. All shows the next pickup and the next shipping order together, each with its own button.
- **Home on a computer:** the next pickup and the next shipping order side by side, each with its own button, and no tabs. The button says "Start picking" on both cards, the same as on a phone.
- **Navigation on a computer:** a bar across the top with Home, Orders, Import and Packing, and a menu under the person's name holding Manage Employees (managers only) and Log out. Orders shows how many are ready to pick; Packing shows how many are waiting to be packed.
- **Status filter on a phone:** one button beside the title that opens a panel from the bottom with every status and its count, because a row of filters "takes up way too much space". It lights up when a filter is on. Computers keep the row of filters.
- **Time on an order:** always when the customer ordered on TCGplayer, "so a time there always means one thing". No order time, no time shown.

Added for order types: a purple pickup tag and a pale grey shipping tag, square with an icon so they never read as a status.

## Themes
Dark only.

## Changelog
- v3 2026-12-25: a card image that opens larger. The card fills the screen on its own and a line under it says "Tap anywhere to close"; the owner didn't want a round X button. A magnifier marks the large image on the phone's picking screen, and list rows have none.
- v2 2026-12-23:
  - Quieter order rows, because the owner found them "really busy": plain words in columns on a computer, no pill, tag box or underline. An order's total number of cards is plain; orange is only for more than one copy of the same card.
  - Managers select rows with checkboxes on a computer and delete from one bar above the list, instead of a menu on each row.
  - Status filter on a phone is one button and a panel from the bottom.
  - One title bar for every phone screen, and no large greeting on a phone.
- v1 2026-12-23: first version
