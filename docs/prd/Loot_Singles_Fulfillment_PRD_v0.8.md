# Loot Singles Fulfillment

## Product Requirements Document

**Version:** 0.8\
**Status:** Discovery / Product Definition\
**Working Product Name:** Loot Singles Fulfillment\
**Primary Business:** Loot Card Shop\
**Product Owner:** Loot Card Shop Owner

**Added to 0.8:** amendment A22, approved 2026-12-28, arising from
feature 027 (phone picking screen). On a phone, a new set is announced
with its number of cards, not products as well (§13). Progress there is
shown in cards alone (§18). For 5 seconds a saved pick can be undone
(§12.2).

**Added to 0.8:** amendment A21, approved 2026-12-27, amending A20. The
customer's name is the one the order ships to, because that is the name
at the top of the packing slip pickers match against. The buyer's name is
used only when there is no shipping name (§27).

**Added to 0.8:** amendment A20, approved 2026-12-26, arising from
feature 026 (customer names). An order imported through the API stores
the customer's name and shows it while picking. It is the one exception
to §27's rule against customer information in picking.

**Changes in 0.8:** amendment A19, approved 2026-12-23, arising from
feature 023 (order types). Every order is an in-store pickup or a
shipping order, and managers choose which types and statuses are
imported (§25). "Next" means the oldest customer order of one type
(§10). An order's status is managed in TCGplayer: updating brings in new
orders and takes off the ones finished or cancelled there (§20.3, §25).
Finished pickups go to the pickup bin and never enter packing (§22,
§22.1), and no packing slip is stored for them (§27). A stored slip is deleted
when its order is finished or cancelled on TCGplayer (§27). Home shows the
next order of each type (§21). Managers may delete any order (§9.4).

**Changes in 0.7:** amendment A18, recorded 2026-10-10, arising from
feature 020 (TCGplayer API order import). It records Product Owner
decisions made on 2026-10-08, and it adds no requirement of its own.
TCGplayer's Seller API becomes the primary way orders enter V1, and the
packing slip PDF upload becomes the fallback (§25, §40.6). Loot's API
access, granted in 2026 under TCGplayer's Legacy Qualified Addendum
(executed 2026-09-21), replaces 0.6's position that V1 should not depend
on receiving new API access, and its rules are recorded (§28). An order imported through
the API carries no packing slip and no customer address (§27). Questions
24 and 26 are answered, and questions 20 and 21 stay open (§41).

**Changes in 0.6:** amendment A17, approved 2026-09-22, arising from
feature 019 (automated stage and production deployment). Hosting (§40.8)
now serves the web application and the API from **one origin per
environment**, from the same container, superseding 0.5's use of Azure
Static Web Apps. The session cookie is `SameSite=Strict`, and a browser
does not attach a `Strict` cookie to a request originating from a
different site, so a separate origin for the web application would break
authentication outright; the alternative — relaxing the cookie — would
weaken a credential control to satisfy a hosting arrangement. Azure
Container Apps and Azure SQL Database are unchanged, as is every other
part of §40. No product behaviour changes.

**Changes in 0.5:** amendments A14--A16, approved 2026-09-21, arising
from the pick completion and hand-off design recorded in
`docs/discovery/2026-09-21-pick-completion-handoff.md`. One changed
approved V1 scope materially: customer privacy (§27) now permits — and
requires — the application to store one TCGplayer packing slip per
order, reversing 0.4's instruction not to persist customer shipping PII.
The other two narrow the counts shown at pick completion (§22) and on
the hand-off label (§22.1), and add a Code 128 barcode alongside the
label's QR code. Packing verification remains a V2 non-goal.

**Changes in 0.4:** amendments A1--A13, approved 2026-09-20, arising from
the picking experience prototype recorded in
`docs/discovery/2026-09-20-picking-experience-prototype.md`. Three
changed approved V1 scope: order lifecycle states (§20), order hand-off
and labelling (§22.1), and removal of the barcode non-goal (§35).

------------------------------------------------------------------------

# 1. Product Summary

Loot Singles Fulfillment is an internal fulfillment application designed
to help Loot Card Shop employees accurately pick and, in future
versions, pack trading card singles orders.

Version 1 focuses specifically on the **picker experience for TCGplayer
singles orders**.

Today, pickers work from printed TCGplayer invoices. An employee takes
an invoice, finds the requested cards in boxes organized by set, places
the cards into a baggy, and places the baggy with the invoice. A
different employee later packages the order.

Known fulfillment errors include:

-   Wrong card
-   Wrong quantity
-   Missing card
-   Wrong card variant
-   Same card from the wrong set
-   Wrong order/customer during packing

Both picking and packing errors occur. Some errors are not discovered
until the customer receives the shipment and contacts Loot.

V1 will replace the printed invoice during the **picking portion** of
this workflow with a responsive, visual, purpose-built picking
experience.

------------------------------------------------------------------------

# 2. Problem Statement

TCGplayer provides the information necessary to fulfill an order, but
its printed paperwork is not optimized specifically for the physical
task of picking trading card singles.

A picker must interpret relatively dense order information while moving
between paperwork, physical storage boxes, and individual cards.

The application should make the information most likely to prevent an
error exceptionally easy to notice.

## Known Picking Error: Quantity

One of Loot's most common picking mistakes occurs when a customer orders
multiple copies of the same card.

For example:

> Pikachu\
> Quantity: 4

The picker may identify the correct card but overlook the quantity and
pull only one copy.

V1 should therefore treat quantity as a **high-risk attribute**, not
ordinary metadata.

Prefer:

# PULL 4 COPIES

over:

> Qty: 4

Multi-copy lines should require explicit acknowledgement of the
requested quantity.

## Other Known Picking Errors

Other known errors include:

-   Selecting the wrong variant
-   Selecting the same card from the wrong set, although this occurs
    less frequently
-   Missing an item entirely

The application should emphasize the information needed to distinguish
these products.

------------------------------------------------------------------------

# 3. Product Vision

Create a purpose-built singles fulfillment workflow that helps Loot
employees accurately and efficiently move a sold card from physical
inventory into the correct customer shipment.

The longer-term workflow is:

``` text
TCGplayer Orders
       ↓
Order Import
       ↓
Picker Login
       ↓
Order Selection
       ↓
Guided Picking
       ↓
Pick Complete
       ↓
Physical Order Identification       [Future V2]
       ↓
Packing Verification                [Future V2]
       ↓
Shipment
```

V1 ends at **Pick Complete**.

------------------------------------------------------------------------

# 4. Product Boundary

Loot already has processes and equipment for getting cards into
inventory and making them available for sale.

In particular, Loot owns a **Roca machine**, which is used as part of
getting cards into inventory for sale.

That is a separate workflow.

The product boundary is:

> **Inventory processing ends when a card is available for sale. Loot
> Singles Fulfillment begins when a sold card needs to be physically
> retrieved for an order.**

V1 will not replace or integrate with Roca.

------------------------------------------------------------------------

# 5. Product Principles

## 5.1 Optimize for Picking, Not Order Administration

The application must not simply recreate the TCGplayer invoice on a
screen.

It should reorganize and emphasize information specifically for the
physical picking task.

## 5.2 The Application Should Be Easier Than Paper

Reducing errors is important, but accuracy cannot come from introducing
excessive friction.

Most Loot singles orders contain approximately **1 to 5 cards**.

Occasional orders contain approximately **10 to 50 cards**.

The goal is an experience employees prefer using over printed invoices.

## 5.3 High-Risk Information Gets High Visual Priority

Known sources of mistakes should receive greater visual emphasis.

Currently identified high-risk attributes include:

1.  Quantity greater than one
2.  Variant/printing
3.  Set
4.  Card identity

The information hierarchy should reflect actual picking risk rather than
treating every field equally.

## 5.4 One Product Line Is Not Necessarily One Physical Card

For example:

  Product       Quantity
  ----------- ----------
  Pikachu              3
  Charizard            1

This order contains:

-   **2 product lines / picking steps**
-   **4 physical cards**

The application must preserve this distinction.

## 5.5 Follow Loot's Physical Storage Organization

Loot stores singles in boxes organized by set.

Cards within an individual order should therefore be grouped/sorted by
set.

The picker should ideally finish the required cards from one set before
moving to another.

## 5.6 Never Force the Happy Path

If reality does not match the order data, the employee must be able to
accurately represent what happened.

A picker must never need to falsely mark a card as picked simply to
continue.

## 5.7 Picking Must Be Traceable

Each picker uses an individual account.

The system should be able to answer:

> **Who pulled this order?**

This is intended for workflow coordination and fulfillment traceability,
not employee productivity surveillance.

## 5.8 No Image Is Better Than the Wrong Image

Card images are supplemental picking aids.

The authoritative information about what must be pulled comes from the
imported TCGplayer order data.

An incorrect card image could actively cause a picking error and is
therefore **more harmful than displaying no image**.

The application must never knowingly display an uncertain or approximate
image as though it represents the expected card.

------------------------------------------------------------------------

# 6. Current Workflow

The currently understood Loot workflow is:

1.  TCGplayer orders are received.
2.  Invoices are printed.
3.  Printed invoices are placed into a stack.
4.  A picking employee takes an invoice.
5.  Singles are physically stored in boxes organized by set.
6.  The employee uses the invoice's card details to locate each card.
7.  Cards are identified visually.
8.  The requested cards are pulled.
9.  Cards belonging to the order are placed in a baggy.
10. The baggy is placed on top of the corresponding invoice.
11. Completed picked orders are placed into a pile.
12. The pile goes to a different employee.
13. That employee packages the orders.
14. If an incorrect order reaches a customer, the customer contacts
    Loot.

V1 replaces steps 2 through 8 for the picker with a digital picking
workflow.

The packing workflow remains unchanged in V1.

------------------------------------------------------------------------

# 7. Primary V1 User: Picker

A picker is a Loot employee responsible for physically retrieving
singles required for customer orders.

The picker needs to be able to:

-   Log in quickly
-   See orders ready for picking
-   Choose an order
-   Ask the application for the next order
-   Understand which set/storage box to access
-   Identify the required card
-   Clearly see required quantity
-   Clearly see important variant information
-   Confirm successful picking
-   Report picking problems
-   Resume interrupted work
-   Complete an order

Multiple employees may be picking simultaneously.

------------------------------------------------------------------------

# 8. Supported Devices

V1 must provide a responsive experience suitable for:

-   Desktop
-   Mobile phone

The application should not assume that all picking occurs from one
device type.

The interaction may adapt to available screen size while maintaining the
same underlying workflow.

On a phone, picking shows a **focused view** of one product at a time.
On a desktop, it shows the **full list**. The view follows screen size
alone: neither offers the other, and no view preference is stored.

The two devices are used in genuinely different postures --- one-handed
at a storage box, or seated at a bench --- so the view follows the
screen rather than being chosen.

**Amended 2026-09-21.** This section previously required either view to
remain reachable from the other, with a deliberate choice persisting for
the employee. It was reversed twice in two days --- first from
per-employee to per-device, then to no choice at all --- and the second
reversal is recorded here. Nobody had asked for the toggle, and the
control it occupied became the way out of an order to the dashboard,
which pickers had asked for: until then a picker was held on an order
until they reached its end.

A consequence worth stating: the controls on a phone and on a desktop
are now deliberately **not** identical, which supersedes the
"identical controls, no device-specific workaround" expectation carried
by feature 015's SC-008 for the picking screen.

Manager work --- reviewing problem orders and recording what a customer
decided --- is a seated task at a computer, and its surfaces are
designed for the desktop. Picking is the mobile-first workflow; manager
review is not.

------------------------------------------------------------------------

# 9. Employee Authentication

V1 will use **application-managed individual employee accounts** stored
in Loot's own application database.

Third-party authentication such as Google or Microsoft is not required.

Loot employees do not necessarily have individual company email
accounts, making external identity-provider integration unnecessarily
cumbersome for this workflow.

## 9.1 Authentication Direction

The leading V1 approach is:

**Employee username + PIN**

Each employee should have their own credential.

A shared employee PIN must not be used because it would eliminate the
ability to determine who picked an order.

On a shared device, the experience could allow an employee to select or
enter their username and then enter their PIN.

On an employee's own phone, an appropriate authenticated session may
reduce how frequently the PIN must be re-entered.

## 9.2 Credential Security

PINs must not be stored in plaintext.

Implementation must use appropriate secure credential storage,
failed-attempt protections, session management, and credential reset
mechanisms.

Exact security implementation belongs in technical planning.

## 9.3 Employee Records

The conceptual employee model should support information such as:

-   Employee identifier
-   Display name
-   Authentication credential
-   Active/inactive status
-   Role

## 9.4 Roles

Likely V1 roles are:

**Picker**

Can perform normal picking workflows and report issues.

**Manager/Admin**

May additionally manage employees and perform operational actions
requiring elevated permissions.

Managers choose which orders are imported (§25) and may delete any
order, in every environment, after a confirmation that says what is
being interrupted. A deleted order is hidden and its history is kept.

Other Manager/Admin capabilities remain to be finalized.

------------------------------------------------------------------------

# 10. Order Queue

After authentication, employees should be able to view orders available
for picking.

V1 supports two methods of starting work.

## Pick Next Order

The picker can ask the application to select the next available order.

"Next" is the oldest order by the time the customer placed it, within
one type: in-store pickup or shipping. An order whose customer order
time is not known comes first. When a type has run out, the application
says so and offers the other.

Any time shown on an order is the time the customer placed it. If that
is not known, no time is shown.

## Choose Order

The picker can freely select a particular available order.

This accommodates situations where employees need to work on a specific
order rather than strictly following system order.

Choosing an order **opens** it. Claiming is an explicit action on the
order itself, so that viewing an order is always safe and starting one
is always the same act. Pick Next Order remains a single action that
claims and opens the next order.

## Already Holding an Order

When an employee already holds a claim, the dashboard must offer to
**resume** that order rather than offering to start another.

Holding an order is a state the interface should reflect, not an error
it should report after the fact.

------------------------------------------------------------------------

# 11. Concurrent Picking and Order Claiming

Multiple Loot employees may pick orders simultaneously.

Once an employee begins an order, that order must be **exclusively
claimed**.

Another picker must not be able to simultaneously begin the same order.

Order claiming must be concurrency-safe.

For example, if two employees press **Pick Next Order** at approximately
the same time, the system must assign them different orders.

Other employees should be able to see that an order is already being
worked.

Example:

> **Order #12345**\
> In Progress · Picking by Sam

The exact release/reassignment rules remain open.

------------------------------------------------------------------------

# 12. Guided Picking Experience

After starting an order, the application guides the employee through its
product lines.

The experience should prioritize **one current picking task at a time**
instead of displaying a dense invoice.

A conceptual screen might contain:

> **SURGING SPARKS**
>
> \[Large exact card image, when confidently available\]
>
> **Pikachu ex**\
> 238/191\
> Special Illustration Rare\
> Near Mint
>
> # PULL 3 COPIES
>
> Product 2 of 5

The exact visual design remains a UX decision.

## 12.1 Advancing Never Records

In the focused view, moving between products --- by swipe or by control
--- must **not** record any outcome. Only an explicit action records a
pick or an issue.

Navigation controls must be operable without swiping.

Swipe-to-advance and swipe-to-confirm are one gesture apart, and the
second would violate §23. The distinction is stated here so it is not
eroded during implementation.

## 12.2 A Pick Moves On

In the focused view, a saved pick takes the picker to the next product
that is neither picked nor reported, or to the final review when none is
left after it. A pick that can't be saved keeps them on the product. The
order is still finished only by the picker (Product Owner decision,
2026-12-26).

For 5 seconds after a pick is saved, the picker can undo it, on the next
product or on the final review (amendment A22). They return to that
product as it was before the pick. If it had been reported, its newest
report comes back, with the person and time of that report. If the undo
can't be saved, the product stays picked and the picker is told. Only the
focused view offers this, and reports can't be undone.

------------------------------------------------------------------------

# 13. Set-Aware Picking

Cards within an order must be grouped/sorted by set.

This aligns the application with Loot's physical storage organization.

For example:

``` text
SURGING SPARKS

Card A
Card B
Card C

↓ SET COMPLETE ↓

DESTINED RIVALS

Card D
Card E
```

When the picker moves into another set, the application **must** present
the transition explicitly, naming the set and how many cards to pull from
it, counting every copy (amendment A22):

> **Destined Rivals**\
> New set · 5 cards

On a phone, the set stays highlighted until the picker leaves its first
card, and the card before it already says that a new set comes next.

The goal is to reduce unnecessary movement between storage boxes.

## 13.1 Set Ordering

Sets must be grouped by **game**, because Loot stores each game in its
own section and crossing between sections is the expensive walk. Within
a game, sets are ordered alphabetically.

The game is carried on the order line itself (§33), so grouping by it
relies on authoritative order data rather than catalog enrichment.

Loot's shelves run newest-to-oldest within a section, so release-date
ordering would match the aisle more closely. It is deliberately **not**
a V1 requirement: the order data carries no release date, and adding one
means widening the catalog lookups per game and defining where an
undated set sorts. Ordering within one game's aisle only decides which
direction the picker walks it, so the gain does not yet justify the
work.

Release ordering may be added later without disturbing anything built on
this rule.

Unlike an uncertain image (§17), an imperfect sort is not a safety
problem --- it costs a few steps, and nothing about it claims to be
authoritative.

## 13.2 Leaving an Order With Products Unresolved

When a picker reaches the end of an **order** that still has unresolved
products, the application must say so, list what remains, and require a
deliberate choice:

-   Return to those products
-   Report what is missing
-   Complete anyway

The application must **not** present an order as fully picked while
products in it are unresolved.

**Amended 2026-09-21.** This section previously placed that stop at the
end of every **set**. Built and used, it fired on nearly every card:
boxes holding a single card are the common case --- one real order holds
fifteen products across fifteen sets --- so the picker could not look
ahead at all, and a full-screen interstitial appeared between cards that
had nothing to celebrate.

Moving the stop to the end of the order preserves the guarantee this
section exists for, and strengthens it: the check now covers every
outstanding card in the order rather than only the box just left. Moving
between products is never blocked, because advancing is looking rather
than deciding --- the same principle §23 applies to recording.

------------------------------------------------------------------------

# 14. Card Information

Each picking step should display the information necessary to identify
the expected physical card.

Where available, this includes:

-   Card image
-   Card name
-   Set
-   Card/collector number
-   Variant/printing
-   Condition
-   Quantity

Additional useful information may include:

-   Rarity
-   Language
-   Game/product line

Visual priority should be based on usefulness during picking rather than
simply displaying every available field.

------------------------------------------------------------------------

# 15. Quantity Requirements

Quantity is a critical V1 requirement.

When quantity is greater than one, it must receive unusually prominent
visual treatment.

For example:

# PULL 4 COPIES

rather than:

> Quantity: 4

The picker should explicitly acknowledge the required quantity before
advancing.

The system must distinguish:

-   Number of unique products
-   Number of physical cards

Progress and completion screens may use both values where helpful.

------------------------------------------------------------------------

# 16. Variant Requirements

Variant differences are a known source of picking mistakes.

Variant/printing information should therefore be visually prominent.

Examples may include:

-   Foil
-   Nonfoil
-   Reverse Holo
-   Holofoil
-   Showcase
-   Surge Foil
-   Other game-specific treatments

The exact presentation may vary by game.

The application must not assume that an image alone communicates every
relevant variant.

Textual variant information should remain visible where necessary.

------------------------------------------------------------------------

# 17. Card Image Accuracy

Card images are intended to help the picker identify the correct
physical card.

They are **not authoritative order data**.

The imported TCGplayer order information remains the source of truth.

## 17.1 Hard Product Rule

> **No image is better than the wrong image.**

An incorrect image could cause the exact picking error the application
is intended to prevent.

Therefore:

-   The application must display an image only when it can confidently
    associate that image with the expected card/printing.
-   The application must not select an image merely because it is the
    closest or most likely match.
-   Same-named cards from another set must not be substituted.
-   Ambiguous catalog results must not silently select a result.
-   If no sufficiently confident match exists, no card image should be
    displayed.
-   Authoritative textual order information must remain available when
    an image is unavailable.
-   The UI should make it clear when an image could not be confidently
    matched.

## 17.2 Required Failure Behavior

Given an imported order line for which catalog enrichment produces:

-   No match
-   Multiple plausible matches
-   An insufficiently confident match

when the picker views the product:

**Then:**

-   No card image is displayed.
-   The original identifying information remains visible.
-   The application does not select a best-guess image.

## 17.3 Seeing the Image Larger

Selecting a displayed card image shows it as large as the screen allows,
on phones and desktop. The larger view shows the image only and records
nothing (Product Owner decision, 2026-12-25).

------------------------------------------------------------------------

# 18. Picking Progress

The picker should always be able to understand their current position
within the order.

Progress must be expressed in **physical cards** as well as products,
and must include the picker's position within the current set:

> Product 3 of 5\
> 6 of 9 physical cards accounted for\
> Surging Sparks --- 2 of 3

A phone shows progress in cards alone (amendment A22): how many are
pulled, counting every copy of the picked cards, and one segment for each
different card, colored by its outcome with the current one outlined. An
order with more than 12 different cards shows one plain bar instead. A
phone shows no product number and no position in the set, because both
were read as the number of sets.

> **5 of 9** cards pulled

The picker should be able to navigate backward or review the order
rather than being permanently committed by an accidental swipe/action.
Advancing never records an outcome (§12.1).

------------------------------------------------------------------------

# 19. Picking Issues

Picking problems are a first-class workflow.

At any product line, the employee must be able to report an issue rather
than falsely confirming a successful pick.

Potential issue categories include:

-   Card not found
-   Insufficient quantity
-   Wrong card in storage location
-   Wrong variant available
-   Wrong condition available
-   Card damaged
-   Inventory discrepancy
-   Card/order information appears incorrect
-   Other

The final issue taxonomy remains to be validated.

## 19.1 Structured Issue Information

Where useful, issues should capture structured information.

For example:

> **Required:** 4\
> **Found:** 2

is preferable to only recording:

> Quantity problem

Where a picker finds a **different card** that appears to explain the
discrepancy --- a different variant, condition or set of the same
product --- the issue must be able to record that card's identity
alongside the ordered one, and note that it has been set aside with the
order.

The most common real case is an inventory mismatch: the ordered
non-holo is missing, an unlisted holo is present, and the holo was
almost certainly entered as the non-holo. The picker already sets that
card aside with the order. Without somewhere to record it, the evidence
survives only as prose in an optional note, and the manager reviewing it
reads a problem report rather than a proposal.

## 19.2 Notes

Employees may optionally add a note.

Common issue reporting should not require unnecessary typing.

## 19.3 Issue Traceability

The application should retain:

-   Order
-   Product line
-   Issue type
-   Relevant quantity information
-   Optional note
-   Employee who reported the issue
-   Timestamp

------------------------------------------------------------------------

# 20. Order Status

The current conceptual states are:

``` text
Ready
  ↓
In Progress
  ↓
Picked
```

When a problem prevents successful completion:

``` text
Ready
  ↓
In Progress
  ↓
Needs Attention
```

An order with an unresolved picking issue must **not** be represented as
successfully picked.

## 20.1 Completing the Lifecycle

In 0.3, an order in `Needs Attention` could only leave by someone
finding the card. When the card genuinely is not there, the order was
stuck permanently. These states resolve that.

**Awaiting Customer Decision**

An order whose issue has been put to the customer. It is not actionable
by a picker and must be visually distinct from issues that still need
attention.

It must show how long it has been waiting, so a manager can see which
conversations have gone quiet. Nothing expires or cancels automatically
--- a refund is a decision about a customer's money, and it stays with a
person.

**Packed**

An order whose sleeve has been packed and dispatched. This is the
terminal state.

Without it, `Picked` is terminal, completed work accumulates
indefinitely, and there is no record of what is still physically on the
shelf.

**Cancelled**

An order the customer has had refunded in full. It stops appearing in
working views.

``` text
Ready
  ↓
In Progress
  ↓
Needs Attention
  ↓
Awaiting Customer Decision
  ↓
Picked ──→ Packed
  or
Cancelled
```

## 20.2 Line Outcomes

A product line may also end as:

-   **Written off** --- the customer accepted a refund for it and the
    rest ships
-   **Substituted** --- a different card ships with the customer's
    approval, recorded against the line

An order containing a written-off line is complete but **short**, and
must be represented as short wherever it is packed.

Customer contact and the recording of these outcomes are manager-only
(§9.4).

## 20.3 Status Is Managed in TCGplayer

Staff manage an order's status in TCGplayer, not in both places. When
someone updates orders (§25), an order leaves the working views once
TCGplayer shows it as:

-   Shipping: Shipped, Delivered or Cancelled
-   In-store pickup: Ready for Pickup, Picked Up or Cancelled

It is closed, not deleted, and its history is kept (§34). An order
someone is picking stays until they release it, and they are told. If it
opens again in TCGplayer, it comes back with its progress. If TCGplayer
cannot be reached or does not return an order, nothing is removed.

The application never changes an order in TCGplayer. `Packed` can still
be recorded here, but is no longer needed for a shipping order to leave
the list. A pickup's last status here is `Picked`.

------------------------------------------------------------------------

# 21. Dashboard

A potential V1 dashboard may provide views for:

**Ready**

Orders available for picking.

**In Progress**

Orders currently claimed by employees.

**Needs Attention**

Orders containing unresolved picking problems.

**Picked**

Orders successfully completed.

The dashboard must show **counts** per state. Detail belongs on the page
dedicated to that state, which the count links to.

Example:

> **Ready --- 14**
>
> **In Progress --- 2**
>
> **Needs Attention --- 1**
>
> **Awaiting Customer --- 3**
>
> **Ready to Pack --- 6**

Inline per-order detail grows without bound as the queue grows ---
precisely when the dashboard most needs to stay readable. Identifying
which lines are flagged, without opening the order, is served by the
dedicated page rather than the dashboard tile.

The dashboard also shows the next in-store pickup and the next shipping
order, so a picker can start on either type. Waiting to be packed counts
shipping orders only.

------------------------------------------------------------------------

# 22. Pick Completion

An order cannot become `Picked` until every required product line has
been successfully acknowledged and no unresolved blocking picking issues
remain.

Every pick **must** end on a completion screen. There are two endings,
and both are deliberate.

**Pick complete** --- every line confirmed, nothing unresolved:

> **Pick Complete**
>
> **8**\
> cards in the sleeve

It states the physical card count, prints a ready-to-pack label (§22.1),
and offers the next order of the same type. It also says where the sleeve
goes: a pickup into the pickup bin on the front desk, a shipping order
to the back to be packed.

**Needs a manager** --- the picker has pulled what they can and
something is unresolved:

> **Pick Ended --- Needs a Manager**
>
> **7**\
> cards pulled\
> 1 card set aside with the order

It states what was pulled, what has been set aside and which product is
unresolved, prints a hold label (§22.1), and directs the bundle to the
review area.

A product nobody looked at counts as unresolved here. An order finished
with one is in `Needs Attention` until every product is picked, so it is
never offered as the next order. Releasing an order without finishing it
puts it back to `Ready`.

The screen states one count deliberately. A product count --- distinct
card entries, as distinct from the cards themselves --- cannot be
checked against a sleeve of loose cards. On a screen whose only job is
catching a miscount before the sleeve is sealed, a number nobody can
verify competes for attention with the one they can.

The completion screen is the last opportunity to catch quantity
mistakes before the sleeve is sealed.

In 0.3 a pick ended with a status label changing and nothing else, and
a bundle with an unresolved issue had no defined resting place.

## 22.1 Order Hand-off and Labelling

Picked cards are sleeved together and set aside; packing happens later,
by a different person. Nothing in 0.3 tied a sleeve of cards to the
order it belonged to, so the bundle became anonymous the moment it left
the picker's hand.

Every completed pick must produce a printed label identifying the order,
applied to the sleeve.

The label must carry, in human-readable form:

-   A short order code
-   The full TCGplayer order identifier
-   The physical card count
-   Who picked it, and when
-   Whether it is a pickup or ships, readable in monochrome

The label carries one count, for the reason given in §22.

The label must carry a **QR code** encoding a link to that order, so a
phone camera and a desk scanner both resolve it. QR is fixed by the
phone-camera requirement.

The label must also carry a **Code 128 barcode** encoding the bare
TCGplayer order identifier.

The two codes serve two destinations. The QR brings a scanner or a phone
camera into this application. The Code 128 types the order identifier
into TCGplayer's own search, which is where a tracking number is
recorded for an order shipped with a carrier label. A scanner types
exactly what is encoded, so one code cannot do both.

The Code 128 also reads on a 1D laser scanner, which cannot read QR at
all. A 2D imager is therefore an upgrade rather than a prerequisite,
revising 0.4's acceptance that one must be bought.

The Code 128's printed value is the human-readable full TCGplayer order
identifier required above, so what a person reads and what a scanner
types cannot diverge.

The label must **not** carry customer name, address, or any other
customer data (§27). A dropped label must leak nothing.

A label for an order with an unresolved issue must be visually distinct
**in monochrome** --- an inverted band, not a colour --- and must state
the held-aside count.

An order that ships short (§20.2) must be labelled as short.

Scanning or entering a code at the packing desk must identify the order,
its counts and its picker, and allow it to be marked `Packed`. Scanning
a held order must refuse and explain. Scanning an in-store pickup must
say that it belongs in the pickup bin, and must not allow it to be
marked `Packed`.

The packing desk must also print that order's stored packing slip (§27),
which is what the packer physically needs. Under thirty dollars the slip
is the whole job; above it, the slip's information is keyed into a
third-party shipping-label printer and the resulting tracking number is
entered against the order in TCGplayer.

Any authenticated employee may open a slip and mark an order `Packed`.
The role split (§9.4) does not describe packers, and a role check here
would obstruct packing rather than protect anything.

**Printing.** Printing happens from the picker's device through the
browser. The hosted API cannot reach a printer on the shop network, so
printing is necessarily client-side. The label is sized for standard
address stock (about 1⅛ × 3½ inches) on the shop's small label printer.

**Boundary.** This section covers **association** --- which order is
this? --- and not **verification** --- are its contents correct?
Packing verification remains a V2 goal (§36) and a V1 non-goal (§35).

------------------------------------------------------------------------

# 23. Interruptions and Recovery

Because V1 replaces the printed invoice during picking, losing
application state must not cause the employee to lose their place.

The application should preserve meaningful in-progress state when:

-   The page refreshes
-   The employee accidentally navigates away
-   The employee is interrupted
-   The employee signs out and returns
-   Connectivity is temporarily interrupted

The application must not falsely record a card as picked merely because
the interface advanced.

Full offline operation has not yet been established as a V1 requirement.

------------------------------------------------------------------------

# 24. TCGplayer Integration Discovery

Several real exports from Loot's TCGplayer seller workflow were
investigated during product discovery.

The findings materially affect V1's data strategy.

## 24.1 Order List CSV

The Order List provides order-level information and stable order
identifiers.

It does **not** provide individual card line items.

Therefore it cannot independently drive V1 picking.

## 24.2 Shipping Export CSV

The Shipping Export provides order identifier, customer/shipping
information, item count, shipping information, and other order-level
information.

It does **not** provide individual card line items.

It is not suitable as the primary V1 picking input.

It may become relevant to the future packing workflow.

## 24.3 Pull Sheet CSV

Loot's real Pull Sheet provides useful product-level information
including:

-   Product line/game
-   Product name
-   Condition
-   Card number
-   Set
-   Rarity
-   Quantity
-   Set release date

The export contains a `Main Photo URL` field, but that field was blank
for the products examined.

Quantity greater than one is represented directly.

Real Loot data contained quantities of 2, 3, and 4.

Variant information may appear in product names and/or conditions.

However, the Pull Sheet does **not** associate each product row with an
individual order.

It identifies the orders contained in the overall Pull Sheet but does
not provide:

`Order → individual product lines`

Therefore the Pull Sheet cannot independently support V1's **Pick by
Order** workflow.

It may be particularly valuable for a future **Batch Pick by Set**
workflow.

## 24.4 Packing Slip PDF

The TCGplayer Packing Slip PDF was found to preserve the relationship V1
needs:

> **Order → Individual Product Lines → Quantity**

The inspected packing slips include:

-   TCGplayer order number
-   Individual products belonging to the order
-   Quantity
-   Product description
-   Set
-   Card number
-   Rarity
-   Condition
-   Variant information in relevant descriptions

This makes the Packing Slip PDF the first non-API artifact found that
can reconstruct the V1 order model.

------------------------------------------------------------------------

# 25. Working V1 Order Import Strategy

TCGplayer's Seller API is the primary way orders enter V1:

> **An employee presses "Update orders", and the application brings in
> the store's open orders from TCGplayer and takes off the ones finished
> or cancelled there (§20.3).**

Managers choose, for the whole store, which orders are imported:

-   Shipping: Ready To Ship (on to begin with), Processing (off)
-   In-store pickup: Received (on)

At least one must be on. Everyone can see the choice.

Updating runs on demand. There is no automatic or scheduled polling.

TCGplayer Packing Slip PDF import remains available as a fallback, for
when the API is unavailable. The person uploading says whether the file
holds pickups or shipping orders, and every order in it must be that
type.

Conceptually:

``` text
TCGplayer Seller API            TCGplayer Packing Slip PDF
(primary)                       (fallback)
          ↓                               ↓
API Order Importer              Defensive Order Parser
          ↓                               ↓
          └──────────────┬────────────────┘
                         ↓
                Order + Line Items
                         ↓
                    Validation
                         ↓
                Catalog Enrichment
                         ↓
                 Picker Workflow
```

An order that is already in the application is not imported again,
whichever path brought it in.

Card images for API-imported lines come from TCGplayer's own product
data, never from the catalog providers in §29, so that no API data
reaches a third party. §5.8 still applies: no image is better than the
wrong image.

Packing-slip parsing is considered a practical internal-tool
integration, but not an ideal long-term API contract.

TCGplayer may change the document format in the future.

The architecture isolates TCGplayer order ingestion from the rest of the
application, so that neither importer is tied to the picker workflow.

------------------------------------------------------------------------

# 26. Import Integrity

Because packing slips are human-readable documents rather than a
structured API contract, V1 must parse them defensively.

The application must favor **rejection over silently importing
questionable order data**.

Potential validation includes:

-   Expected number of orders
-   Number of successfully parsed orders
-   Presence of an order identifier
-   Presence of product lines
-   Valid quantities
-   Required card-identification fields
-   Duplicate order detection

If the importer cannot confidently reconstruct the expected data, it
must surface an import problem rather than silently create an incomplete
or incorrect picking order.

The exact validation rules remain to be specified technically.

------------------------------------------------------------------------

# 27. Customer Privacy

TCGplayer packing slips contain customer information that the picker
does not require, including shipping information.

V1 follows data minimization principles. Apart from the customer's name,
described next, the picker workflow must not expose customer
information, and no order or order line carries customer fields.

**The customer's name is the one exception for picking** (Product Owner
decision, 2026-12-26). Pickers match orders to ones already pulled, and
a name is easier to match than an order number. An order imported
through the API therefore stores the customer's full name as TCGplayer
gives it.

**It is the name the order ships to** (Product Owner decision,
2026-12-27, amendment A21), as printed under "Ship To" on its packing
slip, because that is what pickers match against. When TCGplayer sends no
shipping name, as may happen on a pickup, it is the buyer's name.

-   **Name only.** Nothing but the name is read from the shipping
    address. No address, email, phone number or other customer
    field is stored on an order or shown while picking.
-   **Signed-in employees only.** The name appears on Home, Orders, the
    order page, the picking screens, and messages about an order.
-   **Never on the label, and never in logs.**
-   **It goes when the order goes.** Deleting an order, or taking it off
    the list because TCGplayer says it is finished or cancelled, deletes
    the name with it.
-   **No name, no guess.** An order without a name shows its order
    number. Names are not read from packing slip PDFs.

**The packing workflow is the exception, because packing is not
picking.** The packer needs the customer's address to produce a
shipment, and in V1 that address reaches them on the TCGplayer packing
slip itself. V1 therefore stores one packing slip per order, extracted
from the imported batch document at import time; the batch document is
not retained.

This reverses 0.4's instruction to avoid persisting customer shipping
PII. It is bounded by four rules, and the reversal is only acceptable
with all four:

-   **One order per file.** A stored slip contains exactly one
    customer's data. No stored artifact contains more than one order's
    slip.
-   **Not reachable from picking.** No picking surface links to a slip
    or exposes its contents. A slip is reachable only from the packing
    workflow (§22.1).
-   **Access is recorded.** Every retrieval of a slip is logged with the
    employee and the time.
-   **A slip goes when its order leaves.** It is deleted when TCGplayer
    says the order is finished or cancelled, and when a manager deletes
    the order. Marking an order `Packed` keeps it, so that a mistimed
    action cannot destroy a slip a packer still needs.

No slip is stored for an order uploaded as an in-store pickup, because
pickups are never packed.

Nothing further is extracted from a slip into the application's own data
model.

**Orders imported through the API carry no slip.** TCGplayer's API
provides no packing-slip document, so the application stores no packing
slip and no customer address for an API-imported order. The customer's
name is the only customer field that enters the data model. Packers
print that order's slip from the TCGplayer seller portal. The four rules above govern the slips V1 does
store, which are those of orders imported from a PDF.

------------------------------------------------------------------------

# 28. TCGplayer API

TCGplayer's Seller API provides structured store order and order-line
information.

TCGplayer issued Loot's API keys in 2026, under the TCGplayer API Terms
and Conditions and a signed **Legacy Qualified Addendum** (executed
2026-09-21). A store access token is obtained once, by a person, through
TCGplayer's Store Authorization Workflow for Loot's own store. The
application never runs that flow. It only reads the resulting token from
configuration.

Breaking the terms can end API access immediately, so the application
must:

-   Use only the keys TCGplayer issued to Loot, with no additional keys
    or integrations.
-   Stay under 300 API calls per minute, throttling or queuing its own
    calls.
-   Identify every request with a User-Agent naming Loot Investments LLC
    and the application name and version.
-   Use API data only for Loot's in-house fulfillment, and never
    republish, resell, transfer or expose it to any third party,
    including external catalog or image services.
-   Keep API data out of third-party generative AI tools.
-   Keep credentials in deployment configuration and user secrets only,
    and never commit or share them.

`CLAUDE.md` restates these rules for engineering work ("TCGplayer API
Agreement").

If the API is unavailable, packing-slip PDF import (§25) remains the
fallback.

------------------------------------------------------------------------

# 29. Card Catalog Enrichment

The imported TCGplayer order data may not provide everything necessary
for the intended visual picking experience.

In particular, card images require enrichment.

V1 should use a **provider-based catalog architecture** rather than
assuming one universal trading-card catalog.

Conceptually:

``` text
Imported Order Line
        ↓
Identify Game
        ↓
Game-Specific Catalog Provider
        ↓
Candidate Card Record
        ↓
Exact/Confident Match?
      ↙       ↘
    Yes        No
     ↓          ↓
Image +       Text Only
Metadata
```

The picking workflow should not need to know which external catalog
supplied the enrichment.

------------------------------------------------------------------------

# 30. V1 Games

Current V1 target games are:

-   **Pokémon Trading Card Game**
-   **Magic: The Gathering**
-   **Disney Lorcana**
-   **One Piece Card Game**

V1 is not required to support every trading card game available through
TCGplayer.

Additional games can be added deliberately if Loot's fulfillment needs
justify them.

------------------------------------------------------------------------

# 31. Catalog Provider Research

Initial technical discovery has identified promising enrichment sources.

## Magic: The Gathering

**Scryfall** is the leading candidate.

Its data supports printing-level information and card imagery and
appears well suited to matching using set and collector number, followed
by card-name verification.

## Pokémon

**Pokémon TCG API** is a leading candidate.

It provides structured card/set information and image URLs.

## Disney Lorcana

**Lorcast** is a leading candidate.

It provides structured card data, collector numbers, set information,
variants, and imagery.

## One Piece

A suitable catalog/image provider still requires investigation.

Provider licensing, usage terms, availability, and reliability must be
considered before implementation.

These provider selections are not yet permanent architecture
commitments.

------------------------------------------------------------------------

# 32. Card Matching Strategy

Card enrichment must be conservative.

A conceptual matching process is:

1.  Determine game.
2.  Normalize imported set information.
3.  Parse collector/card number.
4.  Parse card name.
5.  Parse relevant variant information.
6.  Query the appropriate game-specific provider.
7.  Prefer exact set + collector-number identity.
8.  Verify the returned card name.
9.  Validate relevant printing/variant information where possible.
10. Accept the enrichment only when sufficiently confident.
11. Otherwise provide text-only picking.

Name-only fuzzy matching must not be sufficient to automatically display
an image.

Exact matching rules may differ by game.

------------------------------------------------------------------------

# 33. Source of Truth

The system must distinguish between:

**Authoritative order information**

Data imported from the TCGplayer fulfillment artifact describing what
Loot sold and must pull.

and:

**Supplemental catalog enrichment**

External metadata intended to improve the picking experience.

Catalog enrichment must not silently overwrite authoritative order
attributes.

If enrichment disagrees with the imported order, the application should
not simply assume the enrichment provider is correct.

------------------------------------------------------------------------

# 34. Auditability

V1 should retain enough history to answer:

> Who picked this order?

Relevant information may include:

-   Order identifier
-   Picker
-   Pick started
-   Pick completed
-   Picking issues
-   Issue reporter
-   Relevant timestamps
-   Packer, and when it was packed
-   For a substituted line (§20.2): what was ordered, what shipped in
    its place, and that the customer approved it

A substitution changes what physically ships. If it is not recorded,
nobody can answer a customer question about it later.

Detailed employee productivity analytics, rankings, or leaderboards are
not currently product goals.

------------------------------------------------------------------------

# 35. V1 Non-Goals

V1 will not attempt to:

-   Replace TCGplayer
-   Manage sellable card inventory
-   Add cards to inventory
-   Replace Roca
-   Integrate with Roca
-   Price cards
-   List cards for sale
-   Process customer payments
-   Purchase shipping labels
-   Replace Loot's shipping system
-   Perform packing verification
-   Automatically identify arbitrary physical cards with a camera
-   Require AI or computer vision
-   Automatically correct TCGplayer inventory discrepancies
-   Support every TCG sold on TCGplayer
-   Become a commercial multi-store SaaS platform

Generating physical order barcodes was a non-goal in 0.3. It was
removed by Product Owner decision on 2026-09-20 after the owners
confirmed label printers are already on site; labelling is now §22.1.

Packing **verification** remains a non-goal, deliberately: V1
identifies a bundle, it does not check its contents.

------------------------------------------------------------------------

# 36. Future V2: Packing

A future version may address packing errors.

Order **association** --- generating an identifier, attaching it to the
bundle, scanning it at the packing desk, and recording who packed it ---
moved into V1 as §22.1.

What remains V2 is scan-based **verification** of a bundle's contents
against its order, and the packing workflow built on it:

``` text
Scan Bag
      ↓
Display Expected Order
      ↓
Packing Verification
      ↓
Pack Complete
```

V1 answers "which order is this?". V2 would answer "are its contents
correct?".

V2 is explicitly outside V1 scope.

------------------------------------------------------------------------

# 37. Future: Batch Picking by Set

A future workflow may allow employees to pick across multiple orders
according to physical storage location.

For example:

> **SURGING SPARKS**
>
> Pikachu ex · 238/191
>
> # PULL 5 TOTAL
>
> Order 123: 3\
> Order 456: 1\
> Order 789: 1

The picker could work through each set once and later separate the cards
into customer orders.

The TCGplayer Pull Sheet CSV discovered during V1 research may be
particularly suitable for this workflow because it aggregates the
products required across a selected batch of orders.

V1 does not implement batch picking.

However, the underlying domain model should avoid unnecessarily assuming
that a picking session can only ever span one complete order.

------------------------------------------------------------------------

# 38. Future: Assisted Card Verification

If real V1 usage demonstrates that incorrect-card picks remain a
significant problem, a future version may investigate:

-   Camera-assisted expected-card comparison
-   Computer vision
-   Card recognition

This should not be implemented merely because the technology is
available.

It should address a demonstrated remaining fulfillment problem.

------------------------------------------------------------------------

# 39. Success Criteria

The primary product outcome is:

> **Reduce customer-facing TCGplayer singles fulfillment errors
> originating during picking.**

Potential measurements include:

-   Customer-reported singles picking errors
-   Quantity-related errors
-   Wrong-card errors
-   Wrong-variant errors
-   Picking issues caught before shipment
-   Orders processed through the application
-   Picking error rate

The second major outcome is usability:

> **The digital workflow must be sufficiently fast and convenient that
> Loot employees prefer it to picking from printed invoices.**

Potential measurements include:

-   Average picking time
-   Employee feedback
-   Adoption rate
-   Percentage of eligible orders processed digitally
-   Abandonment/reversion to paper

Baseline measurements still need to be established.

------------------------------------------------------------------------

# 40. Technology and Architecture Decisions

The following technology choices are approved for V1 and should be
treated as the default implementation direction unless later technical
discovery identifies a concrete reason to change them.

## 40.1 Application Model

V1 will be delivered as a **responsive Progressive Web App (PWA)**.

A single web application will support both desktop and mobile-phone use
rather than maintaining separate native desktop, iOS, or Android
applications.

The experience should adapt to the device:

-   Desktop should favor operational views such as order queues,
    imports, issue review, and employee administration.
-   Mobile should favor the focused picking workflow, with large card
    imagery when safely available, prominent quantity and variant
    information, and touch-friendly controls.
-   The application may be installable to a supported device's home
    screen through normal PWA capabilities.

Native mobile applications and Electron-style desktop applications are
not required for V1.

## 40.2 Frontend

The V1 frontend will use:

-   **React**
-   **TypeScript**
-   Responsive web design
-   Progressive Web App capabilities

The frontend should provide one coherent application with responsive
layouts rather than separate desktop and mobile codebases.

The exact component library and styling approach remain technical
implementation decisions.

## 40.3 Backend

The V1 backend will use:

-   **ASP.NET Core Web API**
-   **C#**

The backend is responsible for authoritative business rules including:

-   Authentication and authorization
-   Order claiming and concurrency
-   Order import orchestration
-   Picking state
-   Picking issues
-   Auditability
-   Catalog enrichment coordination
-   Persistence

Critical workflow rules, especially exclusive order claiming, must be
enforced server-side rather than relying only on frontend behavior.

## 40.4 Data Access and Database

V1 will use:

-   **Entity Framework Core**
-   **Azure SQL Database**

The exact database schema will be defined during specification and
technical planning rather than being fixed by this PRD.

Likely domain concepts include employees, orders, order lines, picking
activity, picking issues, imports, and catalog matches.

## 40.5 Authentication Technology

Employee authentication will be implemented using established ASP.NET
Core authentication and credential-security primitives while preserving
the Product Owner-approved **individual username + PIN** experience.

PINs must be securely hashed and must never be stored in plaintext.

For the internal browser application, secure cookie-based authentication
is the preferred V1 direction unless technical planning identifies a
concrete requirement for a different mechanism.

V1 does not require Google, Microsoft, or another third-party identity
provider.

## 40.6 Order Import Architecture

TCGplayer order ingestion must be isolated behind an import boundary so
the rest of the application does not depend directly on either the API
or packing-slip PDF structure.

The working V1 implementation is:

``` text
TCGplayer Seller API            TCGplayer Packing Slip PDF
(primary)                       (fallback)
          ↓                               ↓
TCGplayer API Importer          TCGplayer Packing Slip Importer
          ↓                               ↓
Validation                      Defensive Parsing + Validation
          ↓                               ↓
          └──────────────┬────────────────┘
                         ↓
        Normalized Orders + Order Lines
                         ↓
               Application Workflow
```

Either importer can be replaced without redesigning the picking domain
or user experience.

API calls follow the access rules in §28. PDF parsing must remain
defensive and follow the import-integrity requirements defined elsewhere
in this PRD.

## 40.7 Card Catalog Provider Architecture

Catalog enrichment must use a provider abstraction so game-specific
external services are isolated from the picking workflow.

The current provider direction is:

-   **Magic: The Gathering:** Scryfall
-   **Pokémon Trading Card Game:** Pokémon TCG API
-   **Disney Lorcana:** Lorcast
-   **One Piece Card Game:** Provider still to be selected

The application should consume normalized card-display/enrichment data
rather than embedding provider-specific behavior throughout the UI or
domain.

Provider replacement must not require redesigning the picker workflow.

All enrichment continues to follow the hard product rule:

> **No image is better than the wrong image.**

## 40.8 Hosting

The approved V1 Azure hosting direction is:

``` text
React + TypeScript PWA  ─┐
                         ├─→  one container, one origin
ASP.NET Core Web API    ─┘         ↓
                            Azure Container Apps

Entity Framework Core
          ↓
      Azure SQL Database
```

The web application and the API are served from **one origin per
environment**, by the same container. The session cookie is
`SameSite=Strict`, and a browser does not attach a `Strict` cookie to a
request originating from a different site, so a separate origin for the
web application would break authentication outright. Serving both from
one origin keeps the cookie control intact; the alternative — relaxing
the cookie — would weaken a credential protection to satisfy a hosting
arrangement.

This supersedes 0.5's use of Azure Static Web Apps (amendment A17,
approved 2026-09-22). Azure Container Apps and Azure SQL Database are
unchanged.

Each environment is isolated: its own database, its own identities, its
own retained logs. Neither environment can read or modify the other's
data.

The application is intended for Loot Card Shop's internal use and does
not need multi-tenant SaaS architecture.

Infrastructure should prioritize:

-   Security
-   Reliability during fulfillment work
-   Low and predictable operating cost
-   Simple maintenance
-   Isolation of Loot's application data

The project should optimize for low cost, but **zero-dollar hosting is
not a requirement if achieving it would introduce unacceptable
production downtime or reliability problems**.

## 40.9 Testing Direction

The planned testing stack is:

-   **xUnit** for backend tests
-   **Vitest** and **React Testing Library** for frontend unit/component
    tests
-   **Playwright** for critical end-to-end workflows

Critical automated coverage should include high-risk behaviors such as:

-   Two employees cannot claim the same order
-   Quantity greater than one is preserved through import and picking
-   An unresolved picking issue prevents successful completion
-   Ambiguous catalog enrichment does not display a guessed card image
-   Packing-slip parsing fails safely when required order data cannot be
    reconstructed
-   Interrupted picking work can be resumed without falsely recording
    progress

## 40.10 Architectural Principles

V1 implementation should preserve the following boundaries:

1.  **TCGplayer import is replaceable.** Packing-slip parsing is an
    adapter, not the application domain.
2.  **Catalog providers are replaceable.** External card APIs must not
    become the source of truth for sold order data.
3.  **The backend owns critical workflow rules.** The frontend must not
    be the only enforcement point for concurrency, authentication, or
    order state.
4.  **Desktop and mobile share one product.** Responsive UX differences
    should not create separate fulfillment systems.
5.  **V1 is single-business software.** Do not introduce multi-tenant
    complexity for hypothetical future customers.
6.  **Reliability matters during fulfillment.** Cost optimization must
    not knowingly make the production picking workflow unreliable.

------------------------------------------------------------------------

# 41. Remaining Open Questions

These questions should remain visible until resolved. They must not be
silently converted into implementation assumptions.

## Order Queue and Claiming

1.  *(Answered in 0.8, §10.)* How should **Pick Next Order** determine
    which order comes next?
2.  Should shipping deadlines affect priority?
3.  How should a picker release an order they started?
4.  When released, should completed progress remain?
5.  How should abandoned orders be detected?
6.  How long can an inactive order remain claimed?
7.  Can managers force-release or reassign orders?

## Picking Issues

8.  What exact issue categories occur frequently enough to warrant
    structured options?
9.  Who is responsible for resolving `Needs Attention` orders?
10. Can the original picker resolve an issue?
11. When an issue is resolved, where does the order re-enter the
    workflow?
12. Should certain resolutions require manager involvement?
13. What should happen operationally when only some of the requested
    quantity exists?
14. What should happen when the expected card exists only in a different
    condition or variant?
15. Should inventory discrepancies trigger any action outside this
    application?

## Import Workflow

16. Exactly how should employees generate and upload packing slips
    during normal operations?
17. Should an import be all-or-nothing if one order cannot be parsed?
18. How should partially valid imports be handled?
19. How should duplicate packing-slip imports be detected?
20. What happens when an already-imported TCGplayer order changes?
21. How are cancelled orders handled?
22. How should parsing failures be presented to the employee?
23. Should imported source documents be retained after successful
    extraction, or discarded?

## TCGplayer Integration

24. Will TCGplayer grant Loot API access for its internal Pro Seller use
    case? **Answered 2026-10-08: yes.** TCGplayer issued Loot's keys in
    2026 under the Legacy Qualified Addendum (§28).
25. If not, will TCGplayer recommend another supported integration
    mechanism? **Not needed:** question 24 is answered yes.
26. If API access becomes available later, what migration requirements
    exist for previously imported orders? **Answered 2026-10-08: none.**
    No PDF-imported order is migrated or re-imported, and existing
    orders stay as they are.

## Catalog Enrichment

27. What One Piece catalog/image provider should V1 use?
28. What exact matching rules constitute a sufficiently confident match
    for each supported game?
29. How should set-name differences between TCGplayer and catalog
    providers be normalized?
30. How should variants be normalized across providers?
31. How should languages be handled?
32. What provider usage/licensing restrictions need to be incorporated
    into deployment?
33. Should enriched catalog information be cached locally?
34. What happens if an external catalog provider is temporarily
    unavailable?

## Image Failure

35. Is text-only picking acceptable whenever an exact image cannot be
    obtained?

The current product direction assumes **yes**, because displaying no
image is safer than displaying an incorrect image, but this should be
explicitly confirmed with the Product Owner.

## Authentication

36. What PIN length/complexity is appropriate?
37. Should shared devices display employee names for quick selection or
    require username entry?
38. How long should authenticated sessions remain active?
39. How does an employee reset a forgotten PIN?
40. Which users can create, disable, and modify employee accounts?
41. What exact Manager/Admin permissions are required?

## Picker UX

42. Should primary navigation use swipe, buttons, or both?
43. What interaction should explicitly confirm a quantity greater than
    one?
44. How should desktop behavior differ from mobile?
45. How large should the card image be relative to textual
    identification?
46. Which variant fields need the greatest visual prominence?
47. Should a picker be able to switch between the focused card view and
    a complete order overview?
48. What should appear on the final Pick Complete screen?
49. How should set transitions be presented?

## Reliability

50. Is reliable resume-after-reconnect sufficient for V1, or does Loot
    require offline picking?
51. What should happen to an active session if connectivity disappears
    for an extended period?
52. How should the application protect against accidentally recording a
    pick due to duplicate taps/swipes or navigation?

## Measurement

53. Approximately how many TCGplayer singles orders does Loot fulfill
    per day/week?
54. What is the current customer-reported picking-error rate?
55. What percentage of known errors are quantity-related?
56. Can Loot establish a baseline before V1 rollout?
57. How much additional picking time, if any, is acceptable?
58. What employee feedback would demonstrate that the application is
    preferable to paper?

## Customer Data Retention

59. **How long is a stored packing slip kept?** Answered 2026-12-23
    (feature 023): until its order is finished or cancelled on
    TCGplayer, or deleted by a manager (§27). Marking an order `Packed`
    still keeps it, because that would make a mistimed action
    unrecoverable.

------------------------------------------------------------------------

# 42. Remaining Discovery Priorities

The highest-priority remaining investigations are:

## Priority 1 --- One Piece Enrichment

Identify and validate a reliable One Piece card catalog/image source
suitable for Loot's internal application.

## Priority 2 --- Issue Resolution Workflow

Determine what actually happens operationally after a picker reports an
issue.

**Substantially answered** by the 2026-09-20 discovery session. The shop
contacts the customer, who chooses between a full refund, a refund of
the missing item with the rest shipped, or an approved substitute.
Managers own that conversation; pickers set candidate cards aside at
pick time. See §19.1, §20.1 and §20.2.

## Priority 3 --- Import UX

Design how employees move from TCGplayer packing-slip generation to
orders appearing in the picker application with minimal friction.

## Priority 4 --- Picker Prototype

Create a lightweight responsive prototype to validate:

-   Card information hierarchy
-   Quantity treatment
-   Set transitions
-   Mobile versus desktop experience
-   Swipe/buttons
-   Order overview
-   Picking issue interaction

**Prototyped** in the 2026-09-20 discovery session, which covered every
item above and produced amendments A1--A13.

This should be validated with people who actually pull Loot orders
before implementation details become fixed. That validation has **not**
yet happened and remains outstanding.

## Priority 5 --- Baseline Measurement

Establish enough current-state data to determine whether V1 actually
improves fulfillment accuracy and whether it materially affects picking
speed.

------------------------------------------------------------------------

# 43. Product Decision Gate

V1 should move from discovery into implementation planning when there is
reasonable confidence that:

1.  Packing-slip order data can be parsed reliably enough for internal
    use.
2.  Import failures can be detected rather than silently producing
    incorrect orders.
3.  The four target games have an acceptable picking experience,
    including safe behavior when images cannot be obtained.
4.  The One Piece enrichment strategy is understood.
5.  Order claiming supports multiple simultaneous pickers.
6.  The `Needs Attention` workflow has an operational resolution.
7.  Employee authentication requirements are sufficiently defined.
8.  A responsive prototype demonstrates that the experience can
    realistically replace the printed invoice.
9.  Loot employees find the proposed workflow acceptable.
10. Appropriate baseline measurements can be established.

------------------------------------------------------------------------

# 44. Current V1 Product Hypothesis

> **A responsive, visual, set-aware picking application that replaces
> TCGplayer's printed invoice, strongly emphasizes high-risk information
> such as quantity and card variant, safely supplements orders with
> exact card imagery when available, and associates each order with an
> authenticated picker can reduce Loot Card Shop's TCGplayer singles
> picking errors without making fulfillment unacceptably slower.**

This remains a hypothesis until validated through actual use.

------------------------------------------------------------------------

## Current V1 in One Sentence

**Import TCGplayer orders → employee logs in → chooses or receives an
order → app walks them through the cards by set with quantity and
variant impossible to overlook → employee reports anything that doesn't
match reality → successful order is recorded as picked by that
employee.**
