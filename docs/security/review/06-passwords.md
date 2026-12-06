# 06 – Password Handling Review

## Result

No confirmed password-storage, validation, or disclosure issue was found. Passwords are hashed with bcrypt before persistence, login verification uses `bcrypt.compare`, and account responses explicitly select public fields. No production-code change was required.

## Hashing and storage

- `hashPassword` validates the password and uses bcrypt with the configured `BCRYPT_ROUNDS` value. The default cost is 12, and configuration accepts values from 10 through 15.
- bcrypt generates a unique salt for each hash. Tests verify the configured cost, successful and unsuccessful comparisons, and that hashing the same password twice produces different hashes.
- `Account.passwordHash` is mapped with `select: false`. Login explicitly selects it only for verification; `accountView` returns only account identity, role, activation, and timestamps.
- Admin-created accounts and the bootstrap administrator both use `hashPassword`. The bootstrap command reads the password from `BOOTSTRAP_ADMIN_PASSWORD`, stores only the resulting hash, and prints no credential values.
- There are no account seed files in `src/database`; test actors use generated passwords, and the placeholder hash in the IDOR test is not a credential.

## Validation policy

Passwords must contain at least 12 characters and no more than 72 UTF-8 bytes, matching bcrypt's input limit. DTO validation also enforces string type and a 72-character maximum before service handling. There are no arbitrary character-class or complexity rules.

Tests cover empty and short passwords, the minimum, 72-byte ASCII and multibyte boundaries, inputs over the bcrypt byte limit, and non-string DTO values. Integration tests confirm invalid admin-created passwords return a standard 400 response without persisting an account.

## Responses, logs, and account lifecycle

- Account creation, login, and account-list responses do not include plaintext passwords or password hashes.
- The HTTP request logger records method, route, status, duration, and request ID, not request bodies. The error filter logs the error type and request metadata, not request content.
- Tests exercise account creation and login at info log level and verify that neither the supplied password nor its stored hash appears in captured API responses or logs.
- Account management currently supports account creation and role/activation changes only. There are no change-password or password-reset endpoints, so current-password checks and reset-token controls do not apply.

## Findings

No confirmed issue found. The existing bcrypt cost range, byte-length bound, response shaping, and log behavior meet this task's requirements. No password change/reset flow or real credential seed was present to test.

Refs: Part3-Task-5
