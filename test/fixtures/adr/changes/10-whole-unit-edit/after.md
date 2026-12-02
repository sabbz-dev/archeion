# 3. Use a single command

Date: 2024-02-11

## Status

Accepted

Amended by [5. Add subcommands](0005-add-subcommands.md)

Amended by [8. Rename the command](0008-rename-the-command.md)

## Context

People need one entry point to the tool.

## Decision

The tool defines a single command, called `tl`. Each action is a
subcommand of it.

## Consequences

Scripts call one binary.
