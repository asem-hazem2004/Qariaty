# Runtime Configuration

## Browser origins

Set `CORS_ORIGINS` per environment to a comma-separated list of exact browser origins. Include the scheme and optional port, but no path or trailing slash. Use the actual frontend origins supplied by each deployment; do not use `*`.

For local development and tests, an empty value defaults to `http://localhost:<PORT>`. If the browser client runs on a different port, set its exact origin explicitly. Production requires at least one configured origin and fails startup when the list is empty or invalid. Keep `.env.example` as a placeholder and set production values through the deployment environment or secret manager.

Example format only: `https://app.example.org,https://admin.example.org`.

See the [CORS security review](./security/review/08-cors.md) for the enforced methods, headers, and preflight policy.
