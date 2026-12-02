# ADR 0030: Retries

- **Status:** Proposed
- **Date:** 2026-11-01

## Context

Calls to the payment service fail about once in [200 calls](https://example.com/old-report).

## Decision

### 1. Retry failed calls

A failed call is retried up to `3` times, waiting `1.5` seconds between tries.

Rules: `pay.retries`

### 2. Only safe calls

A call is retried only when it is marked `--idempotent`; any other call fails at once.

Rules: `pay.retry-safe`

### 3. Give up loudly

After the last try the call fails with `PAY_RETRY_EXHAUSTED`.

Rules: `pay.exhausted`

## Consequences

Users see fewer failed payments.
