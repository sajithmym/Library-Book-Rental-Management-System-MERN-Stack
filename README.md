# Library & Book Rental Management System

Browse the catalog, rent books in a demo checkout, and view your rental
history. Confirmations go to Mailpit by default. You can also
[send through a private SMTP server or Gmail](#choose-an-email-provider).

To understand the code, read the [technology and architecture guide](ARCHITECTURE.md).
It maps the project folders and follows a rental from the React form to
MongoDB and the confirmation email.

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
and replace the password placeholder with a unique passphrase of at least
**15 characters**. The server rejects common passwords and values over
72 UTF-8 bytes. Several unrelated words work well.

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

## Choose an email provider

Edit the **root `.env`** on the machine running the email worker. Keep both
mailboxes configured and change only `MAIL_PROVIDER` to switch. Keep passwords
in the private file and leave unused credentials blank. The worker uses one
provider at a time and never switches automatically after an error.

| Set this value          | Where confirmations go                                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `MAIL_PROVIDER=mailpit` | Local testing only. Start Mailpit with `docker compose up -d --wait mailpit` and read the [inbox](http://127.0.0.1:8025). |
| `MAIL_PROVIDER=private` | Send through the private SMTP mailbox configured below.                                                                   |
| `MAIL_PROVIDER=gmail`   | Send through the Google account configured below.                                                                         |

### Private SMTP

Use the outgoing mail settings supplied by your mail host. Replace the example
host and username with your own. Enter the mailbox password between the quotes.

```dotenv
MAIL_PROVIDER=private
PRIVATE_SMTP_HOST=mail.example.com
PRIVATE_SMTP_PORT=587
PRIVATE_SMTP_USER=library@example.com
PRIVATE_SMTP_PASS=""
PRIVATE_MAIL_FROM=
```

- Use a hostname without `https://`. Confirm the port with your provider.
  Port `587` requires STARTTLS. Port `465` starts TLS immediately.
- Leave `PRIVATE_MAIL_FROM` blank to send from the login email. If the login
  is a username, enter an email address your server allows as the sender.
- Use the SMTP mailbox credentials. Never put VPS administrator credentials
  or an SSH password in these fields.

### Gmail

1. Enable [Google 2-Step Verification](https://myaccount.google.com/signinoptions/two-step-verification).
2. Create an [app password](https://myaccount.google.com/apppasswords) for
   the library. Some accounts restrict this option. See
   [Google's app password guidance](https://support.google.com/accounts/answer/185833?hl=en).
3. Enter your full address and the 16-character app password below.
   Spaces between groups are removed automatically. Keep your normal Google
   password out of the file.

```dotenv
MAIL_PROVIDER=gmail
GMAIL_USER=your-address@gmail.com
GMAIL_APP_PASSWORD=""
```

The Gmail profile uses `smtp.gmail.com` on port `465` with TLS and sends from
`GMAIL_USER`. Changing your Google password revokes existing app passwords.

### Verify and switch safely

1. Stop the existing email worker with `Ctrl+C`. Check any pending demo
   orders before enabling a real mailbox. **Pending jobs and retries use the
   provider active when the worker picks them up.**
2. Save the selected profile in `.env` and run `npm run mail:verify` from
   the project root. This checks the connection and any configured login
   without sending a message or processing the queue. It cannot confirm
   sender permission or inbox delivery. See [Nodemailer verification](https://nodemailer.com/smtp).
3. After verification succeeds, restart `npm run dev:worker`. Restart
   `npm run dev` as well to reload the API settings. To return to local
   testing, set `MAIL_PROVIDER=mailpit` and restart the processes.

Existing installations can omit `MAIL_PROVIDER` or use `MAIL_PROVIDER=smtp`
to keep the original `SMTP_*` and `MAIL_FROM` settings, including custom ports.
Authenticated connections require TLS. Production rejects the Mailpit profile
and requires authenticated SMTP. Supply production settings through the
process environment.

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
- **The rental is saved but no email appears.** Check the worker terminal,
  verify the [selected provider](#verify-and-switch-safely) and check the
  recipient inbox or Mailpit. The order is already saved.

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

For another local SMTP service, use `MAIL_PROVIDER=smtp` and set `SMTP_HOST`
and `SMTP_PORT` before starting the worker.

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

| Setting                                                                                                 | What it controls                                                                                                       |
| ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `MONGODB_URI`                                                                                           | The MongoDB connection and database name.                                                                              |
| `API_HOST`, `PORT`, `APP_ORIGIN`                                                                        | The API address and port, and the exact website origin allowed to send writes. The default API port is `4000`.         |
| `JWT_SECRET`, `JWT_ISSUER`, `JWT_AUDIENCE`, `JWT_TTL_SECONDS`                                           | Session signing, validation, and expiration.                                                                           |
| `BCRYPT_ROUNDS`                                                                                         | Password hashing cost. Default `12`.                                                                                   |
| `RENTAL_DAYS`, `RENTAL_FEE_MINOR`, `CURRENCY`                                                           | Rental duration, fee per copy in minor currency units, and currency. The defaults are 14 days and LKR 100.00 per copy. |
| `MAX_COVER_BYTES`                                                                                       | Maximum cover upload size. Default 5 MiB.                                                                              |
| `MAIL_PROVIDER`                                                                                         | Selects the [mail profile](#choose-an-email-provider). The starter file selects `mailpit`.                             |
| `PRIVATE_SMTP_HOST`, `PRIVATE_SMTP_PORT`, `PRIVATE_SMTP_USER`, `PRIVATE_SMTP_PASS`, `PRIVATE_MAIL_FROM` | Private mailbox connection, login and optional sender override.                                                        |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD`                                                                      | Google mailbox and app password.                                                                                       |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`                          | Custom or legacy SMTP profile only.                                                                                    |
| `EMAIL_POLL_MS`                                                                                         | How often the worker checks for email jobs. Default 2 seconds.                                                         |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`                                                               | Credentials used only by the local demo seed scripts.                                                                  |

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
| POST `/auth/logout`                  | Anyone    | Revokes this session and clears its cookie                                               |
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
npm run audit:dependencies
npm test
```

Run `npm test` from the project root to build the shared package and run
the server and UI tests. No database or running dev server is needed for
these tests. The UI tests cover form errors and keyboard focus, catalog
filters, guest and saved cart quantities, and checkout retries.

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

With `TEST_MONGODB_URI` exported in your terminal, run `npm run check:security`
to scan the lockfile and run both the default and integration suites. The
scan needs access to the npm registry. It fails on moderate or higher known
advisories. Review fixes and rerun the checks after changes.

### Production setup

1. Build by running `NODE_ENV=production npm run build` in Bash.
2. Set the server's production environment variables, including
   `NODE_ENV=production`, an HTTPS `APP_ORIGIN`, a generated `JWT_SECRET`,
   a MongoDB URI with a database name, authenticated user and TLS, and
   authenticated SMTP. Use `tls=true` for standard MongoDB URIs or the TLS
   default for SRV. Certificate and hostname verification must stay enabled.
   Choose a [mail provider](#choose-an-email-provider). For custom SMTP,
   use `SMTP_SECURE=true` for implicit TLS or `false` for required STARTTLS.
3. Apply migrations with `node apps/server/dist/migrations/cli.js apply`, then
   start the API and worker separately with `npm run start:api` and
   `npm run start:worker`.
4. Serve `apps/client/dist` over HTTPS. Send paths such as `/books/123` to
   `index.html` so direct links work, and forward `/api/v1` to the API
   under the same public origin.

### Application security

**Upgrading an existing installation**

Run `npm ci` and restart the API. Users must log in again once after this
upgrade. No new database migration or environment variable is needed.
Existing passwords still work. New registrations and new demo administrator
credentials must meet the 15-character rule. The offline password check uses
the zxcvbn-ts common dictionary and predictable variants. Login performs
a bcrypt comparison for both unknown accounts and incorrect passwords.
Registration still reports duplicate emails for account recovery guidance,
which can reveal whether an email is registered.

**Sessions and request checks**

- Each login issues a unique HS256 JWT. The API checks its signature, issuer,
  audience, timestamps and identifiers, then loads the current user and role.
  MongoDB stores up to five token fingerprints on each user. The sixth login
  replaces the oldest fingerprint. Logout removes only the current one.
  Expired tokens fail verification even if their fingerprint remains.
- Cookies are HttpOnly and SameSite=Lax, with Secure in production. Set a
  random `JWT_SECRET` of at least 32 bytes. Rotate it on every API instance
  together to invalidate all existing sessions. Never put it in client settings.
- Writes need an exact matching Origin. When present, `Sec-Fetch-Site` must
  be `same-origin`. The API rejects compressed JSON, unexpected fields,
  unsafe nested keys, invalid IDs and out-of-range values. Search is literal.
  JSON bodies are limited to 32 KiB, queries to 2 KiB, pages to 10,000,
  results to 50 per page and offsets to 100,000.
- The production client embeds a same-origin content security policy.
  The API applies its own restrictive headers. User text is rendered as text
  in React and escaped in HTML receipts.
- Only librarians can upload covers. The API accepts single JPEG, PNG or
  WebP images up to 4096 pixels per side and 5 MiB. It checks the signature,
  declared type and decoded content before storage. Generic binary uploads
  still require an allowed signature and successful decode.

**Rate limits**

| Scope                           | Default limit                                                                  |
| ------------------------------- | ------------------------------------------------------------------------------ |
| All HTTP requests               | 6,000 per minute per process and 600 per minute per client IP                  |
| Login and registration combined | 120 per minute per process, 20 per IP and 8 per normalized email in 15 minutes |
| Catalog listing                 | 180 per IP per minute                                                          |
| Cart and orders                 | 90 per user per minute for each resource                                       |
| Checkout                        | 30 per IP and per user per minute                                              |
| Cover uploads                   | 40 per IP and per librarian per minute                                         |

Wait for the `Retry-After` interval on HTTP 429. Up to eight credential
operations and four uploads can run concurrently. Counters are in memory,
reset on restart and apply independently to each API process. The API uses
the connecting IP and ignores forwarded addresses. Clients behind a proxy
share its IP quota. Review these defaults in
[settings.ts](apps/server/src/config/settings.ts) before deployment.

**Operations and audit logs**

The API and worker write JSON events to standard output and errors to
standard error. Match the request ID to the response header. Security events
record writes and denials with route templates, outcomes and status codes.
Process-local keyed hashes correlate accounts and IPs until restart. The
logger excludes request bodies, query strings, raw headers, cookies, email
addresses and exception text. Configure log retention outside the app.

The HTTP server allows 10 seconds for headers, 30 seconds for receiving a
request and 15 seconds of socket inactivity. MongoDB operations also have
connection and socket limits. SIGINT and SIGTERM stop new work and allow
in-flight requests or email delivery to finish. Shutdown deadlines are
35 seconds for the API and 60 seconds for the worker.

### Project layout

| Folder               | What it contains                                              |
| -------------------- | ------------------------------------------------------------- |
| `apps/client`        | React, Vite, and Tailwind CSS website                         |
| `apps/server`        | Express API, database migrations, and email worker            |
| `packages/shared`    | Shared schemas, request and response types, enums, and limits |
| `assets/demo-covers` | Original demo cover images                                    |

The lockfile pins React 19.3.1, Vite 8.4.2, Tailwind CSS 4.3.5, Express 5.3.0,
Mongoose 9.13.4, MongoDB driver 7.9.1, Multer 2.5.0, and Nodemailer 10.6.7.

### Form validation

Edit common account and cart rules in `packages/shared/src/validation.ts`.
The UI checks input before submitting and shows field errors next to the
affected controls. The API validates each request again and checks common
passwords, current stock and cart versions on the server.

When stock drops, a reader can still reduce or remove a saved quantity.
Checkout stays unavailable until every remaining item is in stock.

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
- Run `npm run audit:covers` to preview unreferenced GridFS covers and
  incomplete uploads older than 24 hours. Review the count, then use
  `npm run audit:covers -- --delete` to remove candidates. Cleanup rechecks
  book references, skips recent chunks and leaves uncertain writes for
  a later audit. The audit runs only when invoked.

</details>
