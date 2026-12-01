---
'@sabbz/archeion': patch
---

`archeion serve` no longer stops rebuilding in silence when the system can't watch a folder. When watching fails, at start or later (on Linux usually ENOSPC: the limit on inotify watches is reached; or EMFILE: too many open files), it says so on stderr with what to do about it (for ENOSPC, the `sysctl` command that raises the limit) and checks that folder every second instead, so the page still rebuilds and open tabs still reload.
