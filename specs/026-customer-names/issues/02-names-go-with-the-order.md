# 02: A name goes when its order goes

**What to build:** When an order is deleted, finished or cancelled, the customer's name is gone from the database too, not only from the screen.

**Blocked by:** 01: Names arrive and show in Orders

**Status:** done

**Spec:** user story 20 in [`spec.md`](../spec.md)
**Prototype:** none; nothing on screen changes ([`mockup.md`](../mockup.md))

- [x] Deleting orders clears their names in the same step; an order that was kept keeps its name
- [x] An update that closes an order nobody holds clears its name in the same step
- [x] An order closed while someone is picking it keeps its name until it is released; release and force-release then clear it
- [x] Releasing an order that is still open keeps its name
- [x] An order that is open again on TCGplayer comes back with its name, with no extra request
- [x] A claim or release at the same moment as a closure never leaves a hidden order with a name
- [x] Tested against a real database, looking at the hidden rows
- [x] Behaviour is written test-first; all existing tests pass
