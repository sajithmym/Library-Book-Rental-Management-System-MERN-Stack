# Library & Book Rental Management System

A MERN application for browsing books, building a rental cart, placing a mock
checkout, and reviewing rental history. The frontend uses React and Tailwind CSS
v4. The API uses Express, Zod, Mongoose-managed MongoDB connections and typed
MongoDB collections, Multer and GridFS for covers, bcrypt and JWTs for sessions,
and Nodemailer for rental confirmations.

The lockfile pins React 19.3.1, Vite 8.4.2, Tailwind CSS 4.3.5, Express 5.3.0,
Mongoose 9.13.4, MongoDB driver 7.9.1, Multer 2.5.0, and Nodemailer 10.6.7.

## Run locally

Use Node.js 26 LTS, npm, and Docker Compose. Start from the repository root.

```bash
nvm install
nvm use
npm ci
test -e .env || (umask 077 && cp .env.example .env)
docker compose up -d --wait mongo mailpit
docker compose run --rm mongo-init
npm run db:migrate
npm run dev
```

In a second terminal, run `npm run dev:worker`. Open
[the library](http://127.0.0.1:5173), [API readiness](http://127.0.0.1:5173/api/v1/health),
and [the local mail inbox](http://127.0.0.1:8025).

Use the exact browser origin in `APP_ORIGIN`, including its hostname and
port. The example uses `127.0.0.1`. Open a new shell or restart the API and
worker after changing settings. A local MongoDB replica set and SMTP capture
service can also be supplied independently of Docker. If the project already
has a native MongoDB service configured in its private `.env`, start that
service and skip the Compose MongoDB commands. Start a local SMTP capture
service separately before testing email.

## Database migrations

Run `npm run db:status` to inspect the migration ledger and `npm run db:migrate`
to apply pending versions to the database named in `MONGODB_URI`. The API and
worker require the current migration history before startup. Use one
migration process before starting workers or rolling out a new API version.

The initial migration creates the application collections, required unique
and lookup indexes, and the standard GridFS indexes. It adopts matching existing
indexes and preserves library records. It records completion in
`schemaMigrations` only after all index builds succeed. If an index build fails,
resolve the reported conflict and rerun the migration. Existing indexes are reused.

### Demo catalog

Set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in the local `.env`, then
run the seed commands with the API running.

```bash
npm run seed:admin
npm run seed:books
```

The seed creates a development librarian and uploads 20 original covers through
the authenticated multipart API. Running the book seed again skips existing
seed keys without resetting stock. Create a separate reader using the Register
screen to test rentals. A librarian can use the same public rental workflow.

## Configuration

| Setting                                                                        | Purpose                                                                                                                                                          |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MONGODB_URI`                                                                  | A MongoDB replica-set or sharded-cluster URI. The local Compose setup uses a direct connection to its published single-node replica set.                         |
| `API_HOST`, `PORT`, `APP_ORIGIN`                                               | API bind address, proxy destination port and exact browser origin for change requests.                                                                           |
| `JWT_SECRET`, `JWT_ISSUER`, `JWT_AUDIENCE`, `JWT_TTL_SECONDS`                  | Session signing and validation. Generate at least 32 random bytes, for example with `openssl rand -hex 32`. A local process-generated secret is used if omitted. |
| `BCRYPT_ROUNDS`                                                                | Password hashing cost. Default 12.                                                                                                                               |
| `RENTAL_DAYS`, `RENTAL_FEE_MINOR`, `CURRENCY`                                  | Server-authoritative rental duration and fee. Defaults are 14 days and LKR 100.00 per copy. Fees are stored in the configured currency’s minor unit.             |
| `MAX_COVER_BYTES`                                                              | Maximum encoded book cover upload size. Default 5 MiB.                                                                                                           |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Mail transport. Local Mailpit uses port 1025. Production requires authenticated TLS and verified certificates.                                                   |
| `EMAIL_POLL_MS`                                                                | Poll interval for the worker. Default two seconds.                                                                                                               |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`                                      | Local seeding only. Keep these values private.                                                                                                                   |

Server defaults, request limits and timeouts, route segments, and public error
messages are defined in `apps/server/src/config/settings.ts`. Set
environment-specific values and secrets through the environment or the ignored
root `.env` file. Shared reader rules, enums, and API types live in `packages/shared`.

For production, run `NODE_ENV=production npm run build`, serve `apps/client/dist` over HTTPS
with an SPA history fallback, and proxy `/api/v1` to the same-origin API.
Apply migrations with `node apps/server/dist/migrations/cli.js apply` before
starting `npm run start:api` and `npm run start:worker` as separate processes.
Provide production variables through the supervisor, including
`NODE_ENV=production`, an HTTPS origin, a generated JWT secret and SMTP
credentials. Configure a protected database and upstream upload limits.
The current rate limits are per API instance. Use a shared limiter before
running multiple API instances behind one public endpoint.

## API

All paths below are relative to `/api/v1`. Send the configured `Origin` on
change requests. Authentication uses the `library_session` HTTP-only cookie.
JSON successes return `{ "success": true, "data": ... }`. Lists also include
`meta` with page, limit, totalItems and totalPages. Errors return
`{ "success": false, "error": { "code": "...", "message": "...", "requestId": "..." } }`,
with optional field details and an `X-Request-Id` response header.

Use the request ID to match an API error with server diagnostics. Invalid input
can include a specific field and how to correct it. Malformed multipart uploads
return `400`, oversized requests return `413`, and unsupported content returns
`415`. A `429` includes a `Retry-After` interval. Database outages return `503`
with a retry message. Server diagnostics record the route and error code and
omit request bodies, query values, cookies, and raw database errors.

| Method and route                             | Access           | Input                                                             |
| -------------------------------------------- | ---------------- | ----------------------------------------------------------------- |
| GET `/health`                                | Public           | Database readiness                                                |
| POST `/auth/register`, `/auth/login`         | Public           | Registration adds name to email and password                      |
| GET `/auth/me`, POST `/auth/logout`          | Session on `/me` | Cookie                                                            |
| GET `/books`                                 | Public           | `q`, `category`, `format`, `availability`, `page`, `limit`        |
| GET `/books/:bookId`, `/books/:bookId/cover` | Public           | Details and binary GridFS cover                                   |
| POST `/books`, PUT `/books/:bookId/cover`    | Librarian        | Multipart `cover` and JSON `book` on creation                     |
| GET `/cart`                                  | Reader           | Current cart and version                                          |
| POST `/cart/items`                           | Reader           | Book ID, format, quantity and expected version                    |
| PATCH, DELETE `/cart/items/:bookId/:format`  | Reader           | Quantity and expected version for PATCH, version query for DELETE |
| POST `/cart/merge`                           | Reader           | Guest merge UUID and items                                        |
| POST `/orders/checkout`                      | Reader           | Cart version and UUID `Idempotency-Key` header                    |
| GET `/orders`, `/orders/:orderId`            | Reader           | Owned rentals and email status                                    |

Use this example after replacing the placeholder password and book ID.

```bash
origin=http://127.0.0.1:5173
api=http://127.0.0.1:4000/api/v1
jar=$(mktemp)
curl -fsS -c "$jar" -H "Origin: $origin" -H 'Content-Type: application/json' \
  -d '{"email":"reader@example.test","password":"replace-with-reader-password"}' "$api/auth/login"
curl -fsS "$api/books?q=clock&category=Fiction&format=Hardcover&availability=available"
curl -fsS -b "$jar" "$api/cart"
# Replace expectedVersion with the current cart version.
curl -fsS -b "$jar" -H "Origin: $origin" -H 'Content-Type: application/json' \
  -d '{"bookId":"000000000000000000000001","format":"Hardcover","quantity":1,"expectedVersion":0}' "$api/cart/items"
key=$(node -p 'crypto.randomUUID()')
# Replace cartVersion with the version returned by the last cart request.
curl -fsS -b "$jar" -H "Origin: $origin" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $key" -d '{"cartVersion":1}' "$api/orders/checkout"
curl -fsS -b "$jar" "$api/orders"
rm "$jar"
```

For a librarian upload, use that account's cookie, then send
`curl -F 'cover=@assets/demo-covers/demo-01.webp' -F 'book={"title":"Example","author":"Reader","description":"Demo","category":"Fiction","formats":[{"format":"Paperback","totalCopies":1}]}'`
with `-b "$jar" -H "Origin: $origin" "$api/books"`.

## Data integrity and scope

- Catalog listing limits and escapes literal searches. Format and availability
  must match the same copy variant. Offset pagination can shift as books change.
- Guest carts are device-local. Authenticated carts are versioned per user.
  A new cart reads as empty at version zero and is persisted on its first
  successful write. Guest merge stores a receipt and applies the affected items atomically.
  Cross-tab guest cart edits can still be last-write-wins.
- Checkout writes stock, order, cart and one email job in a single MongoDB
  transaction. A same-key retry returns the original order, including after the
  cart is cleared. It charges no payment.
- The mail worker claims jobs with leases and bounded backoff. SMTP acceptance
  can precede an interrupted status update, so duplicates remain possible.
  The application reports SMTP acceptance, not delivery to an inbox.
  An SMTP permanent recipient rejection stops retries for that job. Transport,
  server, and SMTP authentication errors retry up to the configured attempt limit.
- Logout clears the cookie. A copied valid JWT stays usable until its TTL
  expires. Production deployments require HTTPS.
- `npm run audit:covers` previews stale GridFS files and incomplete chunks older
  than 24 hours. The optional `-- --delete` action rechecks references before
  cleanup. Run cleanup only under your database's normal maintenance controls.

## Verification and project structure

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
npm run build
# Run against a replica set reserved for testing. This suite creates and
# removes its own randomly named database.
TEST_MONGODB_URI='mongodb://127.0.0.1:27017/?replicaSet=rs0&directConnection=true' npm run test:integration
```

The browser uses React Router, TanStack Query, React Hook Form, Zod and Tailwind
CSS. UI components, domain pages and shared theme tokens live in
`apps/client/src`. API routers, validated service logic and the email worker
live in `apps/server/src`. Shared DTOs, enums and limits live in
`packages/shared`, and the original demo covers live in `assets/demo-covers`.

To verify the assignment, seed the catalog, combine a search with format and
availability filters, add a book while logged out, register and merge the
guest cart, and confirm a rental. Check that history contains the order and
that the local mail inbox contains the same title, format, quantity, fee,
rental date and due date. The default server tests cover request diagnostics,
validation, readiness, and rate limiting. The replica-set integration suite
covers authentication and roles, cover uploads and replacement, same-variant
search, cart edits and conflicts, merge replay, checkout contention and rollback,
and email retries and leases. Migration tests cover a fresh database, existing
indexes, repeat runs, safe resumption after a conflict, and mismatched histories.
