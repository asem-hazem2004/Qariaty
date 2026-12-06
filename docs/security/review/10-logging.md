# 10 – Sensitive Information in Logs

## Result

Request logging records structured operational and security signals without logging request or response bodies, headers, or raw exception messages. A central sanitizer redacts sensitive fields before structured application events are written.

## Redaction and retained signals

The shared logger redacts sensitive keys case-insensitively, including passwords and hashes, tokens, authorization, cookies, secrets, and personal fields such as email, phone, address, and date of birth. It also removes bearer tokens embedded in strings and serializes errors by type only, omitting message and stack.

Request-completion events retain event type, request ID, method, route template, status, duration, and authenticated actor ID when available. Failed login attempts remain visible through their route and outcome status; credentials and account email are not logged. Server-error events retain request ID, route, status, actor ID, and error type without exception contents.

Validation errors return property-level messages only; the validation pipe excludes submitted values and DTO targets. Database query logging is not enabled. Geocoding warnings contain only fixed status/kind/attempt information, not the query, URL, provider response, or request headers.

## Verification and operations

Unit tests cover nested and case-variant redaction, bearer strings, and errors. Integration tests verify failed-login outcomes and correlation IDs, no Authorization-header or password leakage, and retention of the authenticated actor ID.

The application has no debug log level or request-dump logging. Runtime events respect `LOG_LEVEL`; geocoding warnings are fixed status/attempt messages and contain no query or response data. Restrict access to log sinks and apply deployment-specific retention and access controls.

Refs: Part3-Task-9
