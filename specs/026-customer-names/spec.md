# Customer names on orders

**Status:** ready-for-agent (approved by the owner 2026-12-26, including the architecture and changeability review)
**Branch:** `026-customer-names`
**Date:** 2026-12-26
**Prototype:** [mockup.md](mockup.md), approved 2026-12-26

## Problem Statement

The app names an order only by its TCGplayer order number, such as `F0000000-8A3E16-0F75F`. A picker who suspects an order was already pulled has to compare those codes one by one. A picker reported exactly that: the app said an order needed pulling when it had already been pulled, and lining up names is easier than lining up codes.

## Solution

Every order imported from TCGplayer's API carries the customer's full name. Pickers see the name first and the order number under it, wherever they choose, pick or finish an order. An order without a name shows its number, as today.

## User Stories

### Finding an order

1. As a picker, I want each row in Orders to show the customer's name and the order number, so that I can match it to an order already pulled.
2. As a picker, I want the next order on Home to show the name and number, so that I know whose it is before I start.
3. As a picker, I want the order I'm holding to show the name and number on Home, so that I can tell which one I'm on.
4. As a picker, I want the number to stay visible beside the name in lists and on the order itself, so that I can tell apart two orders from one customer.
5. As a picker, I want "Being picked" on Home to say who is picking whose order, so that an employee's name is never mistaken for a customer's.
6. As a manager, I want "Needs attention" on Home to lead with the customer's name, so that I can find the sleeve.
7. As a picker, I want an order without a name to show its number instead, so that every order can still be identified.
8. As a picker, I want a long name to wrap and not be cut off, so that I can read the surname.

### Picking and finishing

9. As a picker, I want the order page to be headed by the name and number, on a phone and on a computer.
10. As a picker on a phone, I want the name and number on every card and on the final review, so that I always know whose order I'm picking.
11. As a picker, I want Pick complete to show the name and number, so that I can check the sleeve before I put it down.
12. As a picker, I want messages about claiming or releasing an order to give its name and number, so that I know which row they mean.
13. As a manager, I want the question before deleting one order to give its name and number, so that I don't delete the wrong one.

### Getting names

14. As a picker, I want new orders to arrive with their names when someone presses Update orders.
15. As a picker, I want API orders already in the app to get their names on the next update, so that nobody has to delete and re-import.
16. As a picker, I want an order whose name TCGplayer doesn't give to be imported anyway, so that a missing name never holds up an order.
17. As a picker, I want an update that gives no name to leave the known one alone.

### Privacy

18. As a customer, I want only my name stored on my order, and not my address, email or phone number.
19. As a customer, I want nothing about me on the printed label, so that a dropped label reveals nothing.
20. As a customer, I want my name deleted when my order is finished, cancelled or deleted.
21. As the owner, I want names kept out of the logs, because more people can read those than the app.
22. As the owner, I want names shown only to employees who are signed in.

## Implementation Decisions

### Where the name comes from

- The name is a first and last name from TCGplayer's order details. The import already reads that response, both for new orders and for orders already here, so there are **no extra API calls**.
- It is the name the order ships to (`customer.shippingAddress`), as printed under "Ship To" on the packing slip, because that is what pickers match against (owner, 2026-12-27; PRD §27, amendment A21). When there is no shipping name, as may happen on a pickup, it is the buyer's name (`customer`). Nothing else from the address is read. Until 2026-12-27 it was the buyer's name only, which TCGplayer leaves blank on some orders and which can differ from the slip.
- The two parts are trimmed and joined with one space. If one is missing, the other is used. The parts of the two names are never mixed. If both parts of both names are missing or blank, there is no name. Letter case and spelling are left as TCGplayer gives them.
- A name that is missing, empty or in an unexpected form never rejects the order or fails the import. The customer order time already works this way.
- Names are not read from packing slip PDFs, and an update doesn't add one to an order that came from a PDF (PRD §27).

### Storing it

- An order gains one optional customer name. Orders already in the database start without one. The column is nullable, so the previous app version still runs against the new database.
- The name is as long as TCGplayer sends it: no length limit can fail an import.
- An update sets the name on an API order already here when TCGplayer gives one that differs. It counts as a correction in the update's existing log count.

### Deleting it

"Gone" must be true in the database too, because deleted and closed orders stay there as hidden rows.

- **Deleted by a manager:** the name is cleared in the same step that hides the order.
- **Closed by an update while nobody holds it:** cleared in the same step that closes it.
- **Closed while someone is picking it:** the order stays on screen until it is released, so the name stays too. Release and force-release clear it when the order is closed.
- **Opened again on TCGplayer:** the update that puts the order back also sets its name, from the status response it already reads.
- Each of these is part of the existing single database update, so an order can't be left hidden with its name still there.

### Showing it

- The order list, the order page and Home's data each gain an optional customer name. Home's "Being picked" also gains the employee's id, so it can say "You are picking".
- The label's data does **not** gain the name. Pick complete takes it from the order page that is already open, so nothing used for printing can carry it.
- The import result and the packing desk don't gain it.
- What to call an order is decided in one place in the web app: the name, or the number when there is none, and for messages "name (number)". Every screen uses it.
- The order of lists, the choice of the next order, claiming and scanning still use the order number and time. The name decides nothing.

### Privacy

- Reading the order details keeps the one name and drops the rest of the customer at once, so the email and the address itself never reach an object. That reading must accept any form: order details come in batches, and a strict one would fail the whole update over one odd name.
- The name is never logged, including inside an object that is logged whole.
- All data that carries it already requires signing in.

### Architecture and changeability

- **Failures:** there is no new call and no new way for an import to fail.
- **Likely variation:** showing the name at the packing desk would add one field to that response. Reading names from PDFs would add one value to the shared import shape, which both sources already use.
- **Simplicity:** no customer record, search, setting or permission is added. One customer with two orders is two orders with the same name.

## Testing Decisions

Good tests import made-up orders and check what an employee sees, and what is left in the database and the logs. No new test seam is needed.

- **Import tests through the API, against the stand-in for TCGplayer:** a new order gets its shipping name, also when the buyer's is blank or different; the buyer's name when there is no shipping name; one part missing; no name; an unexpected form; an order already here gains a name; an update without a name keeps it; a PDF order gains none.
- **Deletion tests against the real database, including hidden rows:** deleted, closed while free, closed while held then released, closed while held then force-released, and opened again.
- **The existing test that searches every column and every log for customer values** stays. It now allows the name in the orders table's name column only. Email and address values are still allowed nowhere, and no name is allowed in a log.
- **The existing check for customer fields on the app's models** gains a short list of the exact name fields allowed. Anything else still fails it.
- **Label tests** prove the label's data and the printed label carry no name.
- **Packing slip privacy tests** pass unchanged.
- **Web tests** cover each approved screen with a name, without one and with a long one, and each message.
- **Browser tests** cover the name and number on Home, Orders, the picking screen and Pick complete, at phone and computer size.
- The made-up TCGplayer data gets different invented names, including an order with none, so local development shows real-looking lists.

## Out of Scope

- Searching or sorting by name
- Names on the packing desk, the import result or the label
- Names from packing slip PDFs
- Grouping or combining orders from one customer
- Any other customer information

## Further Notes

- The PRD exception (§27, amendment A20) was approved on 2026-12-26 and is written on this branch. The project rules and the older specs 004 and 020 point to it. Amendment A21 (the name it ships to) was approved on 2026-12-27.
- **To check on a real order after release:** the field names match TCGplayer's published schema, and on 2026-12-27 the owner checked which of them were filled on two live orders, without sharing any values. Agents may not read live responses, so a person must confirm that names appear and are the ones at the top of the packing slips. If TCGplayer sends them differently, orders still import and show their numbers.
- The name reaches this app through Loot's gateway, which passes responses through. The gateway's own rules are out of scope here.
