---
status: superseded by ADR-0012
date: 2025-03-04
deciders: [ana, ben]
---

# Store settings in TOML

## Context and Problem Statement

Settings live in three formats, and users mix them up.

## Decision Drivers

* One format to document
* Comments allowed

## Considered Options

* TOML
* JSON
* YAML

## Decision Outcome

Chosen option: "TOML", because it allows comments and has one obvious syntax. Settings live in `settings.toml`.

### Consequences

* Good, because users can comment their settings.
* Bad, because existing JSON files need converting.

### Confirmation

A test loads every example settings file.

## Pros and Cons of the Options

### TOML

* Good, because comments are allowed.

### JSON

* Bad, because comments aren't allowed.
