# ADR 0030: Retries

- **Status:** Accepted 2026-11-03 (#41)
- **Date:** 2026-11-02

## Context

Calls to the payment service fail roughly once in [200 calls](https://example.com/old-report).

## Decision

### 1. Retry failed calls

A failed call is retried up to `3` times, waiting `1.5` seconds between tries.

Rules: `pay.retries`

### 2. Only safe calls

Only calls marked `--idempotent` are retried. Others fail at once.

Rules: `pay.retry-safe`

### 3. Give up loudly

After the last try the call fails with `PAY_RETRY_EXHAUSTED`.

Rules: `pay.exhausted`

## Consequences

Users see fewer failed payments, and support gets fewer tickets.
