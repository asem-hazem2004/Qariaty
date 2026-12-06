# 08 – CORS Review

## Result

CORS now uses an explicit origin allowlist. Production requires at least one valid origin; no wildcard or arbitrary-origin reflection is allowed. No production client origin was found in the repository, so none was guessed.

## Configuration

Set `CORS_ORIGINS` to a comma-separated list of exact origins, such as `https://app.example.org` (scheme, host, and optional port only; no path or trailing slash). Supply the real staging and production client origins in each deployment's environment. `.env.example` leaves the value blank to avoid inventing a client hostname.

When `CORS_ORIGINS` is blank outside production, the application defaults to `http://localhost:<PORT>` for local development. A blank production value or wildcard fails configuration validation at startup.

See the [runtime configuration guide](../../configuration.md) for environment-specific setup.

The API allows `GET`, `HEAD`, `POST`, `PATCH`, and `DELETE`, and only the `Authorization` and `Content-Type` request headers. It exposes `X-Request-Id`, caches preflight decisions for 600 seconds, and does not enable credentialed requests. Bearer authentication uses the Authorization header; the application does not use cookie authentication.

## Verification

Integration tests verify configured and disallowed origins, preflight methods/headers, the max-age, absent credential access, and `Vary: Origin`. Configuration tests cover the development localhost fallback and reject empty and wildcard production lists.

Refs: Part3-Task-7
