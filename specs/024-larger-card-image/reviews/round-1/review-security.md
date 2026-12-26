VERDICT: PASS

## Findings
None.

## Notes
- The viewer's `shownSrc` comes from the browser's history state. Only same-origin code can set that, and React sets it as an `img` `src` attribute, so a crafted link can't inject an image URL or script.
- The sharper image is built only from a URL matching the anchored `tcgplayer-cdn.tcgplayer.com` pattern. Every other image is shown as stored, so no new host is contacted.
- The change adds no endpoint, data read, dependency, or config or CI change. Test data is synthetic.
