# 10: An order closed while being picked

**What to build:** A picker holding an order that was cancelled or finished on TCGplayer is told to stop. The order stays until they release it.

**Blocked by:** 09: Update orders from TCGplayer

**Status:** done

**Spec:** user stories 21, 22 in [`spec.md`](../spec.md)
**Prototype:** pick: cancelled-on-tcgplayer, finished-on-tcgplayer; import: result naming a held order ([`mockup.md`](../mockup.md))

- [x] A closed order that someone holds stays on the lists until it is released
- [x] The update's result names it and who is picking it
- [x] Its page says whether it was cancelled or finished and offers only Release
- [x] The server refuses to record picks on it or give it a finish label, and the page then shows the same message
- [x] Releasing it takes it off the list at once, without another update, and frees the picker
- [x] Nobody else can claim it after that
- [x] Behaviour is written test-first at the web API, with browser and page tests where the spec asks for them; all existing tests pass
