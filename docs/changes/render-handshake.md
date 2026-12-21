# Mitigate PostgreSQL TLS handshake EOF during Render startup

Issue or originating request: Investigate the failed Render deploy of bbe7d02 and open a PR.
Type: fix

## Requirements

Investigate the startup failure using synthetic fixtures. Preserve endpoint selection, TLS authentication, migration validation and fail-closed startup. Do not change production.

## Acceptance criteria

- AC-1 Reproduce the observed connection failure through application startup and distinguish evidence from deployment hypotheses.
- AC-2 Allow one fresh initial connection after SQLSTATE 08006 with TLS handshake EOF, without replaying migrations or disclosing connection details.
- AC-3 Propagate persistent and unrelated failures and retain migration checks.

## Design and implementation

Implementation and Level 3 architecture review against 9fe1b00. The backend matches bbe7d02. Relative to a110693, #96 changed two controllers, their test and a record. No startup change explains this failure. Earlier Render records address Maven resolution. This JVM had already launched.

The Dockerfile runs the Boot jar on Java 21. The repository has Fly.io settings but no Render blueprint establishing the active command. Spring binds DB_URL and separate credentials unless overridden. The observed DatabaseMigrations.java:22 implies startup migration was enabled despite its false default. Hikari failed during initial acquisition inside Flyway, before migration SQL. The 60 s pool checkout timeout does not guarantee retries of initial pool creation.

Boot configures the Flyway datasource before applying customizers. Wrap that selected datasource only, leaving application pooling and migration policy untouched. Retry once on the exact SQL state and exception types before returning a first connection. Hikari already pauses during failed initialization. A broad driver or Flyway retry could mask configuration failures. Repeating migrate could repeat work. The warning includes no exception or endpoint.

## Verification

- AC-1 On Java 21 with IPv4 preference and startup migration enabled, run the packaged jar against a loopback proxy in front of disposable PostgreSQL 16.4 with pgJDBC verify-full and a local trusted certificate. Reply S to the PostgreSQL SSLRequest, then close after ClientHello. Unchanged main exited after one connection with 08006, DatabaseMigrations.java:22, SSLHandshakeException and EOFException matching the report.
- AC-2/3 Java 17 clean package passed 46 tests across FlywayConnectionConfigurationTest, DatabaseMigrationsIntegrationTest, ArchitectureTest and ArchitecturePolicyTest, including credential, certificate, redaction, later checkout, persistence and migration validation cases. An initial architecture failure prompted placement in platform infrastructure without changing the legacy inventory. A concurrent rebuild interrupted preliminary checks. Results here are from the clean rerun.
- Java formatting, staged Gitleaks and diff whitespace checks passed. Full Redis-backed verification and image rehearsal deferred to CI.
- AC-2/3 Final Java 21 jar with the same proxy and fresh database: one interrupted handshake then pass-through yielded one retry warning, 38 migrations applied and validated, and HTTP 200 with success true from /api/health. Closing every handshake yielded exactly two connections and exit 1.

## Risks, rollout and rollback

One extra connection attempt can add driver and pool initialization latency. A consistently wrong endpoint or unhealthy proxy will still stop startup. Revert the application change to remove the retry. No schema or client changes.

Before any separately approved recovery, check the live revision, health and event timeline in [Render Deploys](https://render.com/docs/deploys). Compare the effective endpoint type, port, region, TLS mode, trust chain and overrides with the last healthy deployment privately. Correlate database and pooler events at 03:54:06 UTC on December 21, 2026. If using [Render Postgres](https://render.com/docs/postgresql-creating-connecting), distinguish same-account regional private routing from the full external DNS name. Internal self-signed certificates can conflict with verified TLS. Keep [pgJDBC hostname and certificate checks](https://jdbc.postgresql.org/documentation/ssl/) intact. Confirm provider and route before changing anything. Persistent failures require resolving configuration or provider health. Verify migration completion, active SHA and /api/health after recovery.

## Independent review and disposition

Pending fresh review and human decision.
