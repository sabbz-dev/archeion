---
'@sabbz/archeion': patch
---

The page's As of slider becomes a range: one slider with a start and an end handle, over the whole history by default ("All time"). It steps by days, weeks or months by the history's span, snaps to the release ticks on its track, and shows a histogram of events under them. Every tab shows the rules as they stood at the end, limited to those with an event in the range; Agenda and the Timeline show only the events in it, and the Timeline's presets set both handles. What changed is the net difference across the range. The range lives in the URL (`?from=…&to=…`), left out at its default.
