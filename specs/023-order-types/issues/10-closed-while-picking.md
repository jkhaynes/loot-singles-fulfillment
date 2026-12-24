# 10: An order closed while being picked

**What to build:** A picker holding an order that was cancelled or finished on TCGplayer is told to stop. The order stays until they release it.

**Blocked by:** 09: Update orders from TCGplayer

**Status:** ready-for-agent

**Spec:** user stories 21, 22 in [`spec.md`](../spec.md)
**Prototype:** pick: cancelled-on-tcgplayer, finished-on-tcgplayer; import: result naming a held order ([`mockup.md`](../mockup.md))

- [ ] A closed order that someone holds stays on the lists until it is released
- [ ] The update's result names it and who is picking it
- [ ] Its page says whether it was cancelled or finished and offers only Release
- [ ] The server refuses to record picks on it or give it a finish label, and the page then shows the same message
- [ ] Releasing it takes it off the list at once, without another update, and frees the picker
- [ ] Nobody else can claim it after that
- [ ] Behaviour is written test-first at the web API, with browser and page tests where the spec asks for them; all existing tests pass
