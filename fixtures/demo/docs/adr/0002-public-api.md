# ADR 0002: A versioned HTTP API

- **Status:** Accepted
- **Date:** 2026-01-20

## Decision

### 1. Versioned paths

Every endpoint lives under `/v1/`.

Rules: `api.versioned-paths`

### 2. Errors carry a code

Every error body has a `code` field, such as `not_found`.

Rules: `api.error-codes`
