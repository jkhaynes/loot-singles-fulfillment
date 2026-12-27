# Prototype: customer names

Approved: 2026-12-26
Design system: v3
Prototype: mockup/prototype.html

Open a state with `prototype.html#<screen>/<state>`. Every screen works on a phone (under 700 px wide) and on a computer. `mockup/both-views.html` shows both side by side.

## Screens and states
- Home (`#home`): normal, holding an order, no names, order taken by someone else, long names, no orders, loading, slow, error
- Orders (`#orders`): normal (one order without a name, one customer with two orders), holding an order, no names, order taken by someone else, long names, lots of orders, no orders, loading, slow, error
- Order and picking (`#pick`): claimed, not claimed, claimed by someone else, with an issue, review, long names, no names, cancelled on TCGplayer, order gone, loading, error
- Finish (`#finish`): pickup, shipping, held for a manager, long names, no names
- Import, Packing, More and Manage Employees are only there for navigation. They don't change.

## What was approved
- An order is led by the customer's name, with the full order number under it, on Home, on every row of Orders, on the order page and on Pick complete.
- On the phone's picking screen and its final review, a line under the top bar shows the name on the left and the order number on the right. A long name wraps and is never cut off.
- An order without a name shows its order number in the name's place, and the number isn't repeated.
- Home's "Being picked" says "Sam is picking Priya Ramanathan", one line per order, and "You are picking" for your own. "Needs attention" leads with the name. Neither shows the order number when there is a name.
- Messages about claiming, releasing and deleting one order give the name with the number in brackets.
- The printed label, Import and Packing don't change.

## Decisions during review
- Full names, not a first name and an initial (owner, 2026-12-26). Two customers can share "Dana W."
- The customer privacy rule in the PRD gains an exception for the name only (owner, 2026-12-26; PRD §27, amendment A20).
