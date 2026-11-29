---
'@sabbz/archeion': patch
---

`archeion ship` puts the `shipped` event in date order, so a backdated `--date` no longer makes `archeion check` fail with "events must be oldest first". When there's no `v<version>` tag and no `--date`, it now warns that it dated the events today.
