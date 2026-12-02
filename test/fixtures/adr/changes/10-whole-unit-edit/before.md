# 3. Use a single command

Date: 2024-02-11

## Status

Accepted

Amended by [5. Add subcommands](0005-add-subcommands.md)

## Context

People need one entry point to the tool.

## Decision

The tool defines a single command, called `tool`. Each action is a
subcommand of it.

## Consequences

Scripts call one binary.
