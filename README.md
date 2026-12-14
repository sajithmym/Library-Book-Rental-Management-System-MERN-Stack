# Library & Book Rental Management System

A MERN starter with a responsive catalog landing page and a MongoDB-backed
readiness check. The catalog shows an empty state while book records, accounts,
rental carts, checkout, and email delivery are being built.

## Run locally

Use Node.js 26 LTS (`nvm install && nvm use`) and Docker Compose v2 for the
local services. The project supports npm 12 and the npm 11 version bundled with
Node.js 26.15.0. Run these commands from the repository root.

```bash
npm ci
cp .env.example .env
docker compose up -d --wait mongo mailpit
docker compose run --rm mongo-init
npm run dev
```

- [Library UI](http://127.0.0.1:5173)
- [API readiness through the UI proxy](http://127.0.0.1:5173/api/v1/health)
- [Mailpit inbox](http://127.0.0.1:8025) and SMTP at `127.0.0.1:1025`

`mongo-init` can run again on an existing volume. It initializes the
single-node replica set if needed and waits for a writable primary. The
default URI uses a direct connection over the single Docker-published port.
MongoDB and Mailpit bindings are for local development.

`npm run dev:client` starts the UI on its own, with a visible connection state
when the API is unavailable. `npm run dev:api` starts just the API and still
requires MongoDB. Use `docker compose down` when finished. The MongoDB volume
persists across restarts.

The local stack uses MongoDB 9.0.9 and Mailpit 1.35.1. MongoDB 9 starts with its
own Docker volume. Follow the official upgrade procedure to migrate data from
an earlier MongoDB 8 volume. [MongoDB replica-set upgrade guide](https://www.mongodb.com/docs/manual/release-notes/9.0-upgrade-from-8.0-replica-set/)

## Project structure

```text
apps/
  client/          React 19, Vite 8, and Tailwind CSS 4
    src/
      app/         Application entry component
      api/         Browser HTTP requests and response validation
      components/ Shared layout and UI controls
      features/   Service-status presentation and state
      pages/      Page composition
      styles/     Tailwind entry point and semantic design tokens
      tests/      React Testing Library component tests
  server/          Express 5 and Mongoose 9
    src/
      app.ts       Express factory, usable without starting a listener
      server.ts    Process startup and shutdown
      common/     Shared HTTP response and error handling
      config/     Environment validation and MongoDB lifecycle
      modules/    Feature routers, starting with health
    tests/         HTTP contract and configuration tests
packages/
  shared/          Public API paths, response types, and error codes
```

All packages use strict TypeScript and ES modules. The shared workspace
publishes compiled JavaScript and type declarations to the other two
workspaces. The browser imports public contracts only. Add domain rules and
data access below the relevant server feature as each workflow is implemented.

The lockfile records the exact JavaScript dependency versions. TypeScript
stays on 6.0.x for compatibility with the stable ESLint parser.
[typescript-eslint compatibility](https://typescript-eslint.io/users/dependency-versions/)

Tailwind CSS v4 compiles through the Vite plugin. Add responsive utilities in
components, reusable styles in shared UI controls, and semantic color and
spacing tokens in `apps/client/src/styles/tokens.css`. Use complete, static
class names for reusable variants. [Tailwind Vite guide](https://tailwindcss.com/docs/installation/using-vite)

## Configuration

| Variable      | Purpose                                                                   |
| ------------- | ------------------------------------------------------------------------- |
| `NODE_ENV`    | Runtime mode. Defaults to `development`.                                  |
| `API_HOST`    | API bind interface. Defaults to `127.0.0.1`.                              |
| `PORT`        | API port and Vite proxy destination port. Defaults to `4000`.             |
| `MONGODB_URI` | Required MongoDB connection string. Use a replica set or sharded cluster. |

The API reads the root `.env` for local development. Restart the development
processes after editing it. Keep real credentials in runtime environment
variables. The API checks MongoDB before opening its
HTTP listener. After startup, `GET /api/v1/health` checks the connection and
returns a `200` success or a safe `503` error with a request ID.

## Checks and production build

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

`npm test` builds the shared contracts and runs both the Express tests and the
Vitest frontend tests. The frontend tests cover the current catalog empty state,
service status, retry, and render recovery.

For a production deployment, serve `apps/client/dist` as static files over
HTTPS and proxy `/api/v1` to the API on the same origin. Run the compiled
server with `npm run start:api`, set `NODE_ENV=production`, and provide a
secured MongoDB URI through the deployment environment.
