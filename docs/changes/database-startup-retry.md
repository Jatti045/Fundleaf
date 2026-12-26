# Retry initial PostgreSQL connections

Originating request — Fix the December 21 Render startup failure and merge into main.
Type — infrastructure fix

## Requirements

Handle SQLSTATE 08006 during the initial TLS handshake before Flyway can start. Preserve TLS, schema checks and migration policy.

## Acceptance criteria

- AC-1 A transient first connection failure can recover within the existing pool checkout timeout.
- AC-2 Persistent failures still deny a connection and prevent Flyway startup. No migration replay.

## Design and implementation

Level 3 architecture review and implementation against 3588f59. The trace reaches HikariPool.checkFailFast before Flyway obtains a connection. Skip the synchronous seed attempt so the pool retries in its background worker while Flyway waits up to 60 seconds for checkout. DatabaseMigrations still requires a connection in both migration and validation modes. No changes to SQL, transactions, TLS or domain logic.

## Verification

AC-1 and AC-2 passed in DatabaseStartupTest on Java 17 with a synthetic TLS EOF equivalent and a continuously failing datasource. The tests bind the checked-in Hikari properties and shorten checkout time for execution. 32 architecture tests passed on the base. No live Render access or production database test.

## Risks, rollout and rollback

Permanent configuration errors can take longer to surface. Check the endpoint and provider logs if TLS failures persist. Remove the initialization override to restore fail-fast startup.

## Independent review and disposition

AC-1 and AC-2 passed in DatabaseStartupTest on Java 17 with a synthetic TLS EOF equivalent and a continuously failing datasource. The tests bind the checked-in Hikari properties and shorten checkout time for execution. 32 architecture tests passed on the base. No live Render access or production database test.
