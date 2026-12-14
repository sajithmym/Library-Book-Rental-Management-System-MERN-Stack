# Library & Book Rental Management System

Browse the catalog, rent books in a demo checkout, and view your rental
history. Confirmation emails go to a local inbox called Mailpit.

## Quick start

Use these steps on Windows, macOS, or Linux. Run project commands from the
folder that contains `package.json` and `compose.yaml`.

### 1. Install the tools and open the project

- Git. [Install Git](https://git-scm.com/install/)
- Node.js **26.15.0 LTS**, which includes npm. [Download Node.js](https://nodejs.org/en/download)
- Docker Desktop, or Docker Engine with the Compose plugin on Linux.
  [Install Docker Compose](https://docs.docker.com/compose/install/)

Start Docker. If you need to download the project, open a terminal and run
these two commands.

```sh
git clone https://github.com/sajithmym/Library-Book-Rental-Management-System-MERN-Stack.git
cd Library-Book-Rental-Management-System-MERN-Stack
```

From the project folder, install the dependencies.

```sh
npm ci
```

### 2. Create your local settings file

Run the command for your terminal. It copies the starter settings and keeps
your current `.env` if it already exists.

**Windows PowerShell**

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

**macOS or Linux**

```sh
test -f .env || (umask 077 && cp .env.example .env)
```

The starter settings work for the Docker setup below. Keep `.env` private.

### 3. Start MongoDB and create the library database

Run these commands in order.

```sh
docker compose up -d --wait mongo mailpit
docker compose run --rm mongo-init
npm run db:migrate
```

Docker starts MongoDB and the local inbox. `mongo-init` configures MongoDB
for checkout transactions. The last command creates the `library` database
with the collections and indexes the app needs. On a fresh setup, expect to
see `Applied 001-library-collections`.

If you already run MongoDB, follow the [existing MongoDB setup](#use-an-existing-mongodb-service)
instead of starting the MongoDB container.

### 4. Open the website

In your first terminal, run this command and leave it running.

```sh
npm run dev
```

Open [the library](http://127.0.0.1:5173). Use this exact address so it matches
`APP_ORIGIN` in `.env`. You can also open the [API health check](http://127.0.0.1:5173/api/v1/health)
and look for `"status": "ready"`.

### 5. Add demo books and try a rental

The catalog starts empty. To add 20 demo books, edit the two lines in `.env`
and replace the password placeholder with a password of at least eight characters.

```dotenv
SEED_ADMIN_EMAIL=librarian@example.test
SEED_ADMIN_PASSWORD=replace-with-your-own-password
```

Open a second terminal in the project folder. Keep the first terminal
running, then run the two seed commands in the second.

```sh
npm run seed:admin
npm run seed:books
```

For confirmation emails, start the worker in that same second terminal
and leave it running.

```sh
npm run dev:worker
```

1. Refresh the library. Select **Log in**, then **Create an account**.
   Use a different email from the demo librarian account.
2. Open a book, choose an available format, and select **Add to cart**.
3. In your cart, select **Review checkout**, then **Confirm rental**.
4. Open **My rentals** to see the order. Find the confirmation in [Mailpit](http://127.0.0.1:8025).

You can rerun the seed commands with the same librarian credentials. Existing
demo books and their stock are preserved.

## Stop and reopen the app

Press `Ctrl+C` in each app terminal. Stop the Docker services and keep your
library data with this command. [Docker stop reference](https://docs.docker.com/reference/cli/docker/compose/stop/)

```sh
docker compose stop mongo mailpit
```

Next time, repeat steps 3 and 4. Start the email worker again if you want
confirmations. Run `npm ci` again when `package-lock.json` changes.

## Troubleshooting

- **A command is missing.** Open a new terminal after installing the tools.
  Check `node --version`, `npm --version`, and `docker compose version`.
- **Docker cannot connect.** Start Docker, then rerun step 3. Use
  `docker compose ps` to see the service status.
- **Port 27017 is already in use.** Follow the existing MongoDB setup below if
  you have a replica set running. Otherwise, free the port before starting
  the MongoDB container.
- **Database migrations are pending.** Run `npm run db:migrate`, then start the
  app and worker. Use `npm run db:status` to check for any `Pending` entries.
- **Registration or checkout says the request is forbidden.** Use
  `http://127.0.0.1:5173` in your browser, or set `APP_ORIGIN` to match the
  exact browser address. Restart the app after changing `.env`.
- **The catalog is empty.** Run both seed commands from step 5 while the API
  is running, then refresh the page.
- **The rental is saved but no email appears.** Check the worker terminal and
  open the Mailpit inbox. Restart the worker after changing SMTP settings.

### Use an existing MongoDB service

Start your MongoDB service and set `MONGODB_URI` in `.env` to its connection
string, including the database name. The connection must be to a writable
replica set or a sharded cluster for checkout transactions.

Start Mailpit on its own if you want to view local confirmation emails.

```sh
docker compose up -d --wait mailpit
```

Create or update the database, then continue from step 4.

```sh
npm run db:migrate
npm run db:status
```

If you already use a local SMTP service, set `SMTP_HOST` and `SMTP_PORT` for
that service before starting the worker.

## Developer reference

<details>
<summary>Settings and database migrations</summary>

### Database migrations

Run `npm run db:migrate` after pulling changes that add a migration. Use
`npm run db:status` to see applied and pending versions. The API and worker
check for pending migrations on startup.

The first migration creates the application collections, lookup indexes,
unique indexes, and GridFS indexes for book covers. It reuses matching indexes
and preserves existing records. After fixing an index conflict, rerun the
migration. Successful migrations are recorded in `schemaMigrations`.

### Local settings

| Setting                                                                        | What it controls                                                                                                       |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `MONGODB_URI`                                                                  | The MongoDB connection and database name.                                                                              |
| `API_HOST`, `PORT`, `APP_ORIGIN`                                               | The API address and port, and the exact website origin allowed to send writes. The default API port is `4000`.         |
| `JWT_SECRET`, `JWT_ISSUER`, `JWT_AUDIENCE`, `JWT_TTL_SECONDS`                  | Session signing, validation, and expiration.                                                                           |
| `BCRYPT_ROUNDS`                                                                | Password hashing cost. Default `12`.                                                                                   |
| `RENTAL_DAYS`, `RENTAL_FEE_MINOR`, `CURRENCY`                                  | Rental duration, fee per copy in minor currency units, and currency. The defaults are 14 days and LKR 100.00 per copy. |
| `MAX_COVER_BYTES`                                                              | Maximum cover upload size. Default 5 MiB.                                                                              |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Outgoing mail settings. Mailpit receives SMTP on port `1025` and serves its inbox on port `8025`.                      |
| `EMAIL_POLL_MS`                                                                | How often the worker checks for email jobs. Default 2 seconds.                                                         |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`                                      | Credentials used only by the local demo seed scripts.                                                                  |

The API generates a fresh signing secret on startup when `JWT_SECRET` is
unset. To keep sessions valid across API restarts, generate a secret and
paste the output into `.env` as the value of `JWT_SECRET`.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Restart the API and worker after changing their settings. Server defaults,
limits, routes, and messages are defined in [settings.ts](apps/server/src/config/settings.ts).

</details>

<details>
<summary>API endpoints and curl examples</summary>

### API responses

All routes below use the `/api/v1` prefix. For writes, send the exact
`APP_ORIGIN` value in the `Origin` header. Login and registration return a
`library_session` cookie. Save it for calls that require an account.

JSON successes include `success: true` and `data`. Lists also return `meta`
(page, limit, total items, and total pages). Errors include `success: false`
and an `error` with `code`, `message`, and `requestId`. Validation errors can
include field details. Use the request ID in the response or `X-Request-Id`
header to match server logs.

For example, the health endpoint can return
`{"success":true,"data":{"status":"ready"}}`. A database outage returns
`503` with `SERVICE_UNAVAILABLE` and a request ID. Oversized uploads return
`413`, unsupported content returns `415`, and a rate limit returns `429`
with a `Retry-After` header.

| Method and path                      | Access    | Inputs or result                                                                         |
| ------------------------------------ | --------- | ---------------------------------------------------------------------------------------- |
| GET `/health`                        | Anyone    | Database readiness                                                                       |
| POST `/auth/register`                | Anyone    | Name, email, password                                                                    |
| POST `/auth/login`                   | Anyone    | Email, password                                                                          |
| GET `/auth/me`                       | Signed in | Current account                                                                          |
| POST `/auth/logout`                  | Anyone    | Clears the session cookie                                                                |
| GET `/books`                         | Anyone    | Search `q`, filters `category`, `format`, `availability`, and pagination `page`, `limit` |
| GET `/books/:bookId`                 | Anyone    | Book details                                                                             |
| GET `/books/:bookId/cover`           | Anyone    | Cover image                                                                              |
| POST `/books`                        | Librarian | Multipart `cover` file and `book` JSON                                                   |
| PUT `/books/:bookId/cover`           | Librarian | Multipart `cover` file                                                                   |
| GET `/cart`                          | Signed in | Cart contents and version                                                                |
| POST `/cart/items`                   | Signed in | Book ID, format, quantity, expected version                                              |
| PATCH `/cart/items/:bookId/:format`  | Signed in | Quantity and expected version                                                            |
| DELETE `/cart/items/:bookId/:format` | Signed in | Expected version as a query parameter                                                    |
| POST `/cart/merge`                   | Signed in | Guest merge UUID and items                                                               |
| POST `/orders/checkout`              | Signed in | Cart version and UUID in the `Idempotency-Key` header                                    |
| GET `/orders`, `/orders/:orderId`    | Signed in | Your rental history and email status                                                     |

### Reader example

Run these examples in Bash or Git Bash with the local API running. Use a
reader account created in the website. Replace the email and password below,
then run the commands to save the login cookie and find a demo book.

```bash
origin=http://127.0.0.1:5173
api=http://127.0.0.1:4000/api/v1
jar=$(mktemp)

curl -fsS -c "$jar" -H "Origin: $origin" -H 'Content-Type: application/json' \
  -d '{"email":"reader@example.test","password":"replace-with-reader-password"}' "$api/auth/login"

curl -fsS "$api/books?q=clock&category=Fiction&format=Hardcover&availability=available"
curl -fsS -b "$jar" "$api/cart"
```

Copy the book's `id` and the current cart's `data.version` into the next
block. A new cart starts at version `0`. The example book uses `Hardcover`.

```bash
book_id='paste-book-id-here'
expected_version=0

curl -fsS -b "$jar" -H "Origin: $origin" -H 'Content-Type: application/json' \
  -d "{\"bookId\":\"$book_id\",\"format\":\"Hardcover\",\"quantity\":1,\"expectedVersion\":$expected_version}" \
  "$api/cart/items"
```

Use the `data.version` returned by the add request as `cart_version`. If you
lose the response, run only the checkout `curl` command again in the same
terminal so it uses the original key and cart version.

```bash
cart_version=1
key=$(node -p "require('node:crypto').randomUUID()")

curl -fsS -b "$jar" -H "Origin: $origin" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: $key" -d "{\"cartVersion\":$cart_version}" "$api/orders/checkout"

curl -fsS -b "$jar" "$api/orders"
```

Run `rm "$jar"` when you have finished testing the reader account.

### Librarian cover upload example

Run this example from the project folder. Use the librarian email and password
from your local `.env` when replacing the example login values.

```bash
origin=http://127.0.0.1:5173
api=http://127.0.0.1:4000/api/v1
jar=$(mktemp)

curl -fsS -c "$jar" -H "Origin: $origin" -H 'Content-Type: application/json' \
  -d '{"email":"librarian@example.test","password":"replace-with-librarian-password"}' "$api/auth/login"

curl -fsS -b "$jar" -H "Origin: $origin" \
  -F 'cover=@assets/demo-covers/demo-01.webp' \
  -F 'book={"title":"Example","author":"Reader","description":"Demo","category":"Fiction","formats":[{"format":"Paperback","totalCopies":1}]}' \
  "$api/books"

rm "$jar"
```

</details>

<details>
<summary>Tests, production build, and project layout</summary>

### Checks

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
```

For integration tests, use a MongoDB replica set reserved for testing. The
suite creates and deletes its own temporary database.

**macOS or Linux**

```sh
TEST_MONGODB_URI='mongodb://127.0.0.1:27017/?replicaSet=rs0&directConnection=true' npm run test:integration
```

**Windows PowerShell**

```powershell
$env:TEST_MONGODB_URI = 'mongodb://127.0.0.1:27017/?replicaSet=rs0&directConnection=true'
npm run test:integration
```

Replace the example URI with your test replica set if it uses a different
address. The integration suite covers migrations, authentication, uploads,
cart conflicts, checkout rollback and retries, and email jobs.

### Production setup

1. Build by running `NODE_ENV=production npm run build` in Bash.
2. Set the server's production environment variables, including
   `NODE_ENV=production`, an HTTPS `APP_ORIGIN`, a generated `JWT_SECRET`,
   a protected MongoDB connection, and authenticated TLS SMTP settings.
3. Apply migrations with `node apps/server/dist/migrations/cli.js apply`, then
   start the API and worker separately with `npm run start:api` and
   `npm run start:worker`.
4. Serve `apps/client/dist` over HTTPS. Send paths such as `/books/123` to
   `index.html` so direct links work, and forward `/api/v1` to the API
   under the same public origin.

The API rate limiter is per process. Coordinate rate limiting across instances
if you run multiple API processes behind one public endpoint.

### Project layout

| Folder               | What it contains                                     |
| -------------------- | ---------------------------------------------------- |
| `apps/client`        | React, Vite, and Tailwind CSS website                |
| `apps/server`        | Express API, database migrations, and email worker   |
| `packages/shared`    | Shared request and response types, enums, and limits |
| `assets/demo-covers` | Original demo cover images                           |

The lockfile pins React 19.3.1, Vite 8.4.2, Tailwind CSS 4.3.5, Express 5.3.0,
Mongoose 9.13.4, MongoDB driver 7.9.1, Multer 2.5.0, and Nodemailer 10.6.7.

### How rentals and stored data work

- Guest carts are stored on the device. Signed-in carts are saved per account
  and have a version so the API can detect concurrent edits. Signing in
  merges the guest cart in one transaction. Repeating the same merge request
  leaves the quantities as they are.
- Catalog filters match the selected format and its availability on the same
  book variant. Page contents can shift when books are added or removed.
- Checkout saves the order, adjusts stock, clears the cart, and queues one
  email in a MongoDB transaction. Retrying with the same key and cart version
  returns the original order. Checkout charges no payment.
- The email worker retries temporary failures and stops on permanent recipient
  rejection or at its attempt limit. Sent status means the SMTP server accepted
  the email. An interrupted status update can still cause a duplicate email.
- Logout clears the browser session cookie. An existing session token is valid
  until its configured expiration.
- `npm run audit:covers` previews stale GridFS files and incomplete chunks over
  24 hours old. Adding `-- --delete` enables cleanup after a reference check.

</details>
