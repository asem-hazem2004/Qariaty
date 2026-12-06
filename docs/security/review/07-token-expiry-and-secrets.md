# 07 – Token Expiration and Secret Management

## Result

JWT verification enforces expiration, and startup configuration requires a signing secret of at least 32 characters without a fallback. No committed production secret was found in the repository scan. No production authentication change was required.

## Token lifetime and verification

- Access tokens default to 900 seconds (15 minutes); configuration accepts 60 through 86,400 seconds.
- Tokens are signed with HS256 and carry the configured expiry, issuer, and audience. Verification restricts the algorithm and validates issuer/audience; `ignoreExpiration` is not enabled.
- Expired tokens are rejected with 401 before account lookup. The existing JWT tests cover expired, malformed, tampered, wrong-key, wrong-algorithm, issuer, and audience cases.

## Signing secret and startup behavior

- `JWT_SECRET` is required by configuration validation and has no default. Values shorter than 32 characters, including missing or empty values, cause `readSettings` to fail before the application starts.
- Configuration errors report the setting name, not the supplied value. Startup error logging preserves that sanitized message and does not print the environment.
- Runtime signing-key input is supplied through settings loaded from the process environment or the ignored local `.env` file. No production fallback is present.
- The OpenAPI export utility runs with test settings and now uses a fresh random signing key rather than a fixed source literal. Test helpers also use generated random keys.

## Repository and environment-file scan

- `.env.example` is the only tracked `.env*` file; it contains blank secret placeholders, not credentials. `.gitignore` ignores `.env` and `.env.*` while allowing `.env.example`.
- No Docker, CI workflow, frontend bundle configuration, or public client environment-prefix configuration is present in the tracked project files.
- The tracked-file scan found no common private-key or provider-token patterns. No secret values are included in this report.

## Provisioning and rotation

For local use, copy `.env.example` to `.env`, generate a unique random signing key of at least 32 bytes, and keep the populated file out of version control. For deployment, supply `JWT_SECRET` through the platform's environment or secret manager; do not reuse development/test keys or place it in client-exposed variables.

If a signing key is suspected to be exposed, replace it in the secret store and restart every application instance. The current design uses one active signing key and has no overlap/key-ring support, so rotation invalidates existing access tokens and users must authenticate again. A zero-downtime rotation window would require a separately designed key identifier and temporary verification key set; this remains an open operational enhancement.

## Tests and findings

Tests verify that production configuration rejects missing, empty, and short secrets without disclosing their values, and that a generated strong secret is accepted. Existing JWT tests verify expiry rejection. No confirmed production weakness or committed secret was found.

Refs: Part3-Task-6
