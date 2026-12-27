# 01: Names arrive and show in Orders

**What to build:** Pressing Update orders gives new and existing API orders their customer's name, and each row in Orders shows the name with the order number under it.

**Blocked by:** None (can start immediately)

**Status:** done

**Spec:** user stories 1, 4, 7, 8, 14 to 18, 21, 22 in [`spec.md`](../spec.md)
**Prototype:** `#orders`, every state ([`mockup.md`](../mockup.md))

- [x] A new API order stores the first and last name it ships to, or the buyer's when there is none (changed 2026-12-27), trimmed and joined with one space, spelled as TCGplayer gives it; one part alone is used by itself
- [x] A missing, blank or oddly formed name leaves the order without one: the order still imports, and the rest of its batch and the update are unaffected
- [x] An update sets the name on API orders already here when TCGplayer gives a different one, counts it as a correction, and keeps the known name when none is given
- [x] Orders from a packing slip PDF get no name, at import or from a later update
- [x] No extra TCGplayer request is made, and no email or address reaches an object, the database or a log
- [x] No name is in any log, including inside a logged object; the test that searches every column and log allows the name in the orders table's name column only
- [x] The check for customer fields on the app's models allows an exact list of name fields and still fails for anything else
- [x] The column is optional with no length that can fail an import, and the previous app version still runs against the changed database
- [x] Orders rows match the prototype on a phone and a computer: name first, full number under it; the number alone, once, when there is no name; long names wrap
- [x] What to call an order is decided in one place in the web app, for the other tickets to use
- [x] List order, next order, claiming and scanning don't change
- [x] The made-up TCGplayer data has different invented names and an order with none, and its README and the upstream request contract say the name is now read
- [x] A browser test covers the name and number in Orders at phone and computer size
- [x] Behaviour is written test-first; all existing tests pass
