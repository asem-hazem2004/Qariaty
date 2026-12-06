# 09 – Rate-Limiting Review

## Route and limit table

Limits use a 60-second window and are configurable at startup.

| Route / class                      |                                 Limit | Scope and notes                                                                                                                                           |
| ---------------------------------- | ------------------------------------: | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| General API routes                 |      `RATE_LIMIT=180` requests/minute | Per route and client IP, per application process                                                                                                          |
| `POST /api/v1/auth/login`          | `LOGIN_RATE_LIMIT=10` requests/minute | Stricter per-IP limit; no account-identifier bucket                                                                                                       |
| `GET /api/v1/geocoding/candidates` |                         General limit | Authenticated Admin/Editor route; provider adapter also serializes outbound requests, applies cooldowns, coalesces identical requests, and caches results |
| Health and other routes            |                         General limit | Health is not exempt; tests use a high default limit except in focused throttle tests                                                                     |

There are no public registration, password-change/reset, token-refresh, upload, or export endpoints. Account creation is Admin-only.

## Proxy and storage behavior

The ThrottlerGuard uses Express `req.ip`. `TRUST_PROXY_HOPS` defaults to `0`, so `X-Forwarded-For` is ignored unless deployment explicitly configures trusted hops. Set it to the actual number of trusted proxies in the deployment topology; do not enable blanket proxy trust.

The configured Nest throttler uses its in-memory store. Limits therefore apply per process, not across replicas. Deployments with multiple API instances need a shared throttler store if a cross-instance aggregate limit is required.

Login is limited by client IP only. An account-based threshold remains an open product decision: it may improve resistance to distributed credential guessing, but careless account lockout policies can enable targeted denial of service.

## Verification and findings

Tests cover requests within and above the configured limit, the standard 429 response with `Retry-After`, stricter login limits, spoofed forwarding headers with proxy trust disabled, and window expiry with a controlled clock.

No missing route-level throttle was confirmed. Rate limiting is defense in depth and does not replace authentication or authorization.

Refs: Part3-Task-8
