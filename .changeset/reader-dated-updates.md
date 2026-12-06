---
'@sabbz/archeion': minor
---

The ADR reader finds later changes written as dated update headings (`## Update 2025-09-14`, `## Refinement 2 (2025-11-20)`, `### Revision (2025-07-01)` and the like): each is an amendment unit, a clarification when it opens with Note or Clarification, and its sub-headings one level down are units too. A dated note (`- Note (2025-11-15): …`) that no unit holds is a unit of its own. An `UPDATE DATE` heading under the decision section is now such a unit, not an inline note. "Design" and "Detailed Design" are decision sections by default ([ADR 0009](docs/adr/0009-reading-adrs.md), amended 2026-12-06).
