# Fundleaf

**Your money, your control.**

Open-source personal finance and budgeting application built with React Native / Expo, Spring Boot, and PostgreSQL.

## Features

- Monthly category budgets, transaction management, and financial summaries.
- Plaid bank connections and transaction synchronization.
- Recurring payment detection and local notification reminders.
- Profile settings, themes, password recovery, and Google sign-in.
- [Finance Buddy](docs/finance-buddy.md), a disabled-by-default native pilot for current-month budgeting questions using a ChatGPT plan, an API key or an on-device model.

## Project structure

- `client/`: React Native / Expo application and Jest tests.
- `fintech-api/`: Java / Spring Boot API, Maven wrapper, database migrations, and tests.
- `fintech-api/docker-compose.yml`: local PostgreSQL and Redis services.
- `docs/`: financial reporting, categorization, and privacy documentation.

## Local setup

Use Node.js and npm compatible with Expo SDK 54, JDK 17 or 21, and Docker Compose (or your own PostgreSQL and Redis services). The backend Docker build uses Java 21.

From the repository root, start local services:

```sh
docker compose -f fintech-api/docker-compose.yml up -d
```

The Compose file supplies local development database defaults matching `application.properties`. Configure the backend through environment variables or an untracked `fintech-api/.env` properties file. See `fintech-api/src/main/resources/application.properties` for supported variables and defaults. Set `JWT_SECRET_KEY` before starting authentication. Configure `PLAID_CLIENT_ID`, `PLAID_SECRET`, and a stable `PLAID_ACCESS_TOKEN_SECRET` for bank connections; use Plaid sandbox credentials for development. Mail delivery requires the `MAIL_HOST`, `EMAIL_USER`, and `EMAIL_PASSWORD` settings. Cloudinary and AI settings are optional integrations described in that configuration file.

Use a fresh local database for initial development. Apply the versioned migrations before starting the API. See [database migration instructions](docs/database-migrations.md) for local setup and the separate legacy upgrade procedure.

Start the API:

```sh
cd fintech-api
./mvnw spring-boot:run
```

In another terminal, from the repository root:

```sh
cd client
npm ci
```

Create an untracked `client/.env` file with:

```dotenv
EXPO_PUBLIC_API_BASE_URL=http://localhost:8080/api
```

For a physical device, use your development computer's reachable LAN address; Android emulators typically use `10.0.2.2` instead of `localhost`. Google sign-in additionally uses `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID` with an OAuth client configured for the existing application identifiers.

```sh
npx expo start
```

Plaid and Google sign-in require a native development build with their native modules configured; use `npm run android` or `npm run ios` with the corresponding platform toolchain. Do not expect those integrations to work in Expo Go.

### Owner-only live bank linking

On the hosted Spring Boot backend, set `PLAID_ENVIRONMENT=production` and `PLAID_LIVE_OWNER_USER_ID` to the UUID of your Fundleaf account. To find it, sign in as the intended owner and read `data.id` from the authenticated `GET /api/auth/me` response. An operator with database access can also look up `users.id` by the account's email in that deployment's database.

Set these variables in the backend's hosting environment, or in the untracked `fintech-api/.env` for a local backend. Self-hosters use their own `PLAID_CLIENT_ID`, `PLAID_SECRET`, and owner account. Keep the existing `PLAID_ACCESS_TOKEN_SECRET` stable so saved Items remain usable.

An unset, blank, invalid, or unmatched owner UUID blocks new links in Production and in the legacy Development environment. Users can still manage their existing Items, and public signup and manual tracking remain available. Local Sandbox linking continues to work with Sandbox credentials and no owner UUID.

## Android closed testing

From the repository root, run:

```bash
cd client
npm run build:android
```

Run this from the revision you intend to ship, while signed in to the Fundleaf Expo project. This builds an Android App Bundle and submits it to **Google Play → Closed testing → Alpha** using the Expo-managed Play credential. It does not promote to public production. Follow the EAS submission link, then check that the matching version code is available to selected testers in Play Console.

For a build without an upload, use `npm run build:android:only` from `client`. EAS owns the build numbers for EAS builds, and the closed-testing profile increments the Android version code. Update the user-facing version separately in `client/app.json` when needed.

## Verification

From `client/`:

```sh
npm test -- --runInBand
npx tsc --noEmit
npm run lint
npx expo config --type public
npx expo export --platform web
```

From `fintech-api/`:

```sh
./mvnw verify
```

Some backend integration tests require Docker; check skipped tests when Docker is unavailable. Native store builds use the existing EAS configuration and require access to the existing project and signing credentials.

## Branding and compatibility

See [the rebrand notes](docs/fundleaf-rebrand.md) for retained identifiers and artwork awaiting replacement. Existing deployment endpoints and EAS settings are retained. This rebrand does not rename infrastructure or the repository.

## Contributing and licensing

Keep changes focused and include relevant verification results in pull requests. Do not commit credentials or financial data. No license file is currently included; this rebrand adds no license or grant of rights. A maintainer must explicitly approve a license before open-source distribution terms are established.
