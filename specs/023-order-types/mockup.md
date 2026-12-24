# Prototype: order types (in-store pickup and shipping)

Approved: 2026-12-23
Design system: v2
Prototype: mockup/prototype.html

Open a state with `prototype.html#<screen>/<state>`. Every screen works on a phone (under 700 px wide) and on a computer.

## Screens and states
- Home (`#home`): normal, no pickups ready, pickups not imported, already holding an order, next order taken by someone else, no orders, loading, slow, error, lots of orders, long text
- Orders (`#orders`): normal, holding an order, order taken by someone else, no orders, loading, slow, error, lots of orders, long text; also nothing matching the filter, rows selected, delete confirmation, and an order claimed while it was being deleted
- Import (`#import`): normal, settings open, settings fail to save, Processing on, pickups off, running, done, nothing changed, only finished orders, one order rejected, TCGplayer down, cancelled, slow import, packing slip upload, loading, error
- Order and picking (`#pick`): claimed, not claimed, claimed by someone else, with an issue, review, long text, cancelled on TCGplayer and finished on TCGplayer, order gone, loading, error
- Finish (`#finish`): pickup, shipping, held for a manager, none of that type left
- Packing (`#packing`): waiting list, empty. The scan box and the scanned order stay as they are today.
- More (`#more`, phone only)
- Manage Employees (`#employees`) and the PIN screen stay as they are today.

## What was approved

The flow: a manager chooses which types and statuses are imported, anyone imports, a picker picks pickups or shipping orders, and the finish screen and label say where the order goes.

### Importing
- Shipping can import Ready To Ship and Processing. In-store pickup can import Received. Ready To Ship and Received start on, Processing starts off.
- Managers set this for the whole store. Pickers see it but can't change it.
- A packing slip upload asks which type the file holds, and can't start until one is chosen. Every order in one file must be the same type.
- There is no "type not known".

### Updating from TCGplayer
- The button is "Update orders". It brings in new orders and takes off the ones finished or cancelled on TCGplayer.
- The result says how many finished and how many were cancelled, and names any cancelled order that was already picked, so its cards are put away.
- An order someone is picking stays until it is released. The picker sees that it was cancelled or finished, and can only release it.
- When TCGplayer can't be reached, nothing changes.

### Finding and picking
- Orders is one page with All, In-store pickup and Shipping tabs, with counts, plus a status filter.
- Home on a computer shows the next pickup and the next shipping order side by side, each with Start picking. Home on a phone has All, Pickup and Shipping tabs; All shows both next orders, the others show one.
- Picking next stays within the chosen type. When it runs out, the app says so and offers the other type.
- A time on an order is always when the customer ordered on TCGplayer. If it isn't known, no time is shown. Never the import time.
- The next order is the oldest customer order of that type.

### Finishing
- Pickup: "Put it in the Pickup bin on the front desk". Finished pickups don't go to packing: they aren't in the Packing list or its count.
- Shipping: "Take it to the Back to be packed".
- An order with an unresolved issue goes to the review area, whichever type it is.
- The label says PICKUP or SHIP, and HOLD when held.

### Deleting
- On a computer, managers tick orders and delete them from one bar above the list. Select all takes every order shown. The menu on each row is gone.
- On a phone, a manager deletes one order from its own page. More has no Delete orders.
- Managers can delete any order, claimed or not. This replaces the rule that production only deletes orders nobody has claimed. The confirmation says who is picking, what has an issue and what is already done, and that an order still open on TCGplayer comes back on the next update.
- An order someone starts while it is being deleted is kept, and the page says so.

### Navigation and look
- Phone: bottom menu with Home, Orders, Import and More; hidden while picking. More holds Packing, Manage Employees (managers) and Log out.
- Computer: top bar with Home, Orders (count ready to pick), Import and Packing (count waiting). Manage Employees (managers) and Log out are under the person's name.
- Status filter: a row of filters on a computer; one button beside the title on a phone.
- Order rows are plain. An order's total card count is a plain number. Orange stays for more than one copy of the same card.
