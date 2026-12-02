---
'@sabbz/archeion': minor
---

ADRs are read by Archeion's own block parser (ADR 0009), in any common template: Nygard, adr-tools, MADR and Tendermint-style ADRs as well as Archeion's own. A decision section with no sub-structure is one unit, numbered items are units only with a bold lead, and MADR's Decision Drivers, Consequences and Confirmation are no longer read as decisions. `archeion check` now fails when a heading's `Rules:` line and the events citing that heading disagree; a line marked `Rules: (bears on)` names a rule without needing an event. `archeion.json` takes an `adr` key to add section names.
