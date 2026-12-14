# How the library rental application works

A reader chooses two paperbacks and clicks **Confirm rental**. React shows the
cart, Express checks the reader's session, and MongoDB saves the rental and
reduces stock together. A separate Node.js worker sends the receipt. If the
mail server is offline, the reader can still open the confirmed rental.

This guide follows that journey through the source code. For installation,
see the [README quick start](README.md#quick-start). If you have the project
open in an editor, the file links below are a suggested reading order.

- [System overview](#system-overview)
- [Technologies and their jobs](#technologies-and-their-jobs)
- [Repository map](#repository-map)
- [React website](#react-website)
- [Shared types and validation](#shared-types-and-validation)
- [Express API](#express-api)
- [MongoDB records and indexes](#mongodb-records-and-indexes)
- [From search to a confirmed rental](#from-search-to-a-confirmed-rental)
- [Book covers and demo data](#book-covers-and-demo-data)
- [Security and error handling](#security-and-error-handling)
- [Where to make changes](#where-to-make-changes)
- [Running and testing the code](#running-and-testing-the-code)

## System overview

**MERN** stands for **MongoDB**, **Express**, **React** and **Node.js**.
React runs in the browser. Node.js runs two separate programs, the Express
API and the email worker. Both use the same MongoDB database.

```mermaid
flowchart LR
    UI["React website"] -->|"/api/v1"| API["Express API"]
    API -->|"Reads and writes"| DB[("MongoDB")]
    DB -->|"Orders and pending jobs"| Worker["Email worker"]
    Worker -->|"Updates job status"| DB
    Worker -->|"SMTP"| Mail["Mailpit or mail server"]
```

The browser sends requests to its own website address. During development,
Vite forwards `/api/v1` to Express. In production, the web host must serve
the built website and forward the API path under the same origin. Database
and mail credentials stay in the server environment.

| Local process          | Default address                                                     | How it starts                               |
| ---------------------- | ------------------------------------------------------------------- | ------------------------------------------- |
| Website and Vite proxy | [127.0.0.1:5173](http://127.0.0.1:5173)                             | `npm run dev`                               |
| Express API            | [127.0.0.1:4000/api/v1/health](http://127.0.0.1:4000/api/v1/health) | Also started by `npm run dev`               |
| MongoDB                | `127.0.0.1:27017`                                                   | Compose or an existing writable replica set |
| Email worker           | Background process without an HTTP port                             | `npm run dev:worker` in a second terminal   |
| Mailpit                | SMTP on `1025` and [inbox on 8025](http://127.0.0.1:8025)           | Compose                                     |

**Project scope.** Checkout simulates payment. It saves a real rental order
and changes inventory. There are no card fields, return workflow, automatic
restocking on the due date, fines or librarian dashboard. Librarians manage
book creation and cover replacement through protected API routes.

## Technologies and their jobs

These versions describe this checkout. The sources are [.nvmrc](.nvmrc),
[package.json](package.json), [package-lock.json](package-lock.json) and
[compose.yaml](compose.yaml). The Compose versions describe the supplied
containers. An existing local database may run a different version.

| Technology                                                              | What it does here                                                                                                 |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Node.js 26.15.0 and npm workspaces                                      | Run the API, worker and tools. Install all three packages from one root lockfile.                                 |
| TypeScript 6.0.3                                                        | Checks component props, database records and request types before a build.                                        |
| React and React DOM 19.3.1                                              | Render the website and update controls as state changes.                                                          |
| Vite 8.4.2 and Tailwind CSS 4.3.5                                       | Serve the UI during development, compile utility classes and build static assets.                                 |
| React Router 8.5.4                                                      | Maps URLs to pages and handles navigation after login and checkout.                                               |
| TanStack React Query 5.108.7                                            | Caches server responses, tracks pending requests and refreshes affected data after a change.                      |
| React Hook Form 7.93.0 and `@hookform/resolvers`                        | Bind authentication inputs to validation and field errors.                                                        |
| Zod 4.6.7                                                               | Checks actual values at runtime, including submitted forms, API requests, stored guest carts and server settings. |
| Express 5.3.0                                                           | Runs HTTP middleware and routes requests to feature handlers.                                                     |
| MongoDB 9.0.9, Mongoose 9.13.4 and MongoDB driver 7.9.1                 | Store records, manage connections, run transactions and stream images through GridFS.                             |
| bcrypt, jsonwebtoken, cookie-parser and the zxcvbn-ts common dictionary | Hash passwords, issue and verify sessions, read cookies and reject common passwords.                              |
| Helmet and express-rate-limit                                           | Set security headers and limit requests by process, IP, account or user.                                          |
| Multer 2.5.0 and Sharp 0.35.6                                           | Read multipart uploads and decode images before saving them.                                                      |
| Nodemailer 10.6.7 and Mailpit 1.35.1                                    | Send rental receipts through SMTP and capture local messages for inspection.                                      |
| Vitest, jsdom, React Testing Library and Node's test runner             | Exercise browser behavior, API responses and database workflows.                                                  |
| ESLint, Prettier, `tsx` and `concurrently`                              | Check code, format files, run TypeScript during development and start multiple watchers together.                 |

## Repository map

This is a **monorepo**. Three npm workspaces share one Git repository. The
two applications import public code from `@library/shared`. The client has
no dependency on server source files.

```text
.
├── apps/
│   ├── client/                  React website
│   │   ├── index.html           Browser entry document
│   │   ├── public/              Static browser icon
│   │   ├── src/                 Pages, components, API helpers and UI tests
│   │   └── vite.config.ts       React, Tailwind, API proxy and build policy
│   └── server/
│       ├── src/
│       │   ├── app.ts           Express application factory
│       │   ├── server.ts        HTTP process entry point
│       │   ├── worker.ts        Email process entry point
│       │   ├── common/          HTTP helpers, transactions and shutdown
│       │   ├── config/          Settings, environment, logging and database
│       │   ├── modules/         Auth, books, cart, orders, email and health
│       │   ├── migrations/      Database setup and migration history
│       │   └── seeds/           Demo records and cover audit commands
│       └── tests/               Server tests and database integration tests
├── packages/shared/src/
│   ├── index.ts                 Public types, limits, enums and money display
│   └── validation.ts            Reusable runtime schemas
├── assets/demo-covers/          WebP images for 20 demo books
├── .env.example                 Settings template
├── compose.yaml                 Local MongoDB and Mailpit services
├── package.json                 Root commands and workspace definitions
├── package-lock.json            Resolved dependency versions
└── tsconfig.base.json           Shared TypeScript rules
```

### How the packages fit together

- [Shared package](packages/shared/package.json) compiles to JavaScript and
  TypeScript declaration files in `packages/shared/dist`. Its two imports are
  `@library/shared` and `@library/shared/validation`. Root commands build it
  first so both applications can resolve those imports.
- [Client package](apps/client/package.json) uses Vite to turn React and
  Tailwind source into `apps/client/dist`. Files ending in `.tsx` can contain
  JSX, the markup used to describe React components.
- [Server package](apps/server/package.json) runs TypeScript through `tsx`
  during development. The production build uses `tsc` to emit ES modules in
  `apps/server/dist`. Relative imports such as `./app.js` in TypeScript
  describe the JavaScript files Node will load after compilation.
- [Base TypeScript settings](tsconfig.base.json) enable strict checking,
  including potentially missing array elements and optional properties.
  Edit the source files. The next build replaces generated output.

## React website

Start with [main.tsx](apps/client/src/main.tsx). It imports the global styles
and mounts `App` inside React's `StrictMode` and an error boundary. Then open
[App.tsx](apps/client/src/app/App.tsx) to see which page owns each URL.

| Browser route                    | Component                                                                                                      | What the reader sees                                                   |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `/` and `/books`                 | [LibraryPage](apps/client/src/pages/LibraryPage.tsx) and [Catalog](apps/client/src/features/books/Catalog.tsx) | The root redirects to the catalog with search, filters and pagination. |
| `/books/:bookId`                 | [BookPage](apps/client/src/pages/BookPage.tsx)                                                                 | Cover, details, formats, available copies and quantity input.          |
| `/login` and `/register`         | [AuthPage](apps/client/src/pages/AuthPage.tsx)                                                                 | One form component with separate login and registration rules.         |
| `/cart`                          | [CartPage](apps/client/src/pages/CartPage.tsx)                                                                 | Guest items, saved items, editing and merge recovery.                  |
| `/checkout`                      | [CheckoutPage](apps/client/src/pages/CheckoutPage.tsx)                                                         | Signed-in cart review and confirmation.                                |
| `/orders` and `/orders/:orderId` | [OrdersPage and OrderPage](apps/client/src/pages/OrdersPage.tsx)                                               | Personal rental history, order details and email status.               |

[ProtectedRoute](apps/client/src/features/auth/ProtectedRoute.tsx) checks the
session before showing checkout or orders. If login is needed, it saves an
allowed local destination in `next`. A failed session request offers a retry.
The API independently checks access on every protected request.

### Where state lives

| Data                                               | Owner                                                       | Why it lives there                                                                                                                              |
| -------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Selected format, draft quantity, open dialog       | React component state                                       | Changes stay local while a reader edits a page.                                                                                                 |
| Search, filters and page number                    | Browser URL                                                 | Refresh, shared links and Back preserve the search.                                                                                             |
| User, catalog results, book, saved cart and orders | [Query client](apps/client/src/app/providers.tsx)           | Components such as the header and cart page can read the same saved cart. [Query keys](apps/client/src/config/query-keys.ts) separate accounts. |
| Guest cart                                         | [Guest cart adapter](apps/client/src/storage/guest-cart.ts) | `localStorage` survives reloads. If storage fails, the cart remains in memory until the page closes or reloads.                                 |
| Unconfirmed checkout attempt                       | [CheckoutPage](apps/client/src/pages/CheckoutPage.tsx)      | Per-user `sessionStorage` keeps the request key and cart version available after a reload in the same tab.                                      |
| Session token                                      | Browser-managed HttpOnly cookie                             | The browser sends it on same-origin requests. React reads the public user from `/auth/me`.                                                      |

### Components and styles

- [components/layout](apps/client/src/components/layout) contains the common
  page frame, header, navigation, cart count and width constraints.
- [components/ui](apps/client/src/components/ui) contains buttons, links,
  inputs, selects, dialogs, pagination and feedback. `FormField` connects
  labels and error messages to controls with IDs and ARIA attributes.
- [features](apps/client/src/features) groups behavior by subject. For example,
  [CartRow](apps/client/src/features/cart/CartRow.tsx) renders a line and
  [readQuantity](apps/client/src/features/cart/quantity.ts) checks its draft.
  The page supplies the save and remove actions for guest or saved items.
- [tokens.css](apps/client/src/styles/tokens.css) defines colors, typography,
  radii and spacing. [global.css](apps/client/src/styles/global.css) imports
  Tailwind and defines shared field behavior. Focusing a field highlights
  its existing border. Responsive layout utilities stay beside the markup.

## Shared types and validation

A **DTO** is a data transfer object, the public shape of a request or response.
For example, `UserDto` contains `id`, `name`, `email` and `role`. The database
record also contains a password hash and session fingerprints.
[user.dto.ts](apps/server/src/modules/auth/user.dto.ts) selects the public
fields before Express sends a user to the browser.

[Shared types](packages/shared/src/index.ts) help TypeScript catch mistakes
while developing. [Zod schemas](packages/shared/src/validation.ts) check values
when the program runs. Both layers matter because a browser can send arbitrary
JSON and stored data can be damaged.

For example, adding two copies to a new signed-in cart sends a request to
`POST /api/v1/cart/items`. The ID below is illustrative.

```json
{
  "bookId": "0123456789abcdef01234567",
  "format": "Paperback",
  "quantity": 2,
  "expectedVersion": 0
}
```

The shared schema checks the ID, format and quantity. The server's
[cart schema](apps/server/src/modules/cart/cart.schema.ts) adds
`expectedVersion`. The service checks the current cart and stock in MongoDB.
The session supplies the user ID, and server settings supply the price.

## Express API

[server.ts](apps/server/src/server.ts) loads configuration, connects to
MongoDB, checks the migration history and starts the HTTP listener.
[app.ts](apps/server/src/app.ts) builds the Express application in
`createApp()`. Keeping startup separate lets integration tests create an
application on a temporary port.

### Follow one request

```text
BookPage.tsx             Reader clicks Add to cart while signed in
  → features/cart/cart.ts    useCartMutation selects POST and adds the version
  → api/http.ts              api() sends JSON to /api/v1/cart/items
  → app.ts                   Global checks and routing
  → cart.routes.ts           Authenticate, validate, call changeCart()
  → cart.service.ts          Check stock and save the new version
  → config/models.ts         Access the carts and books collections
  ← cartDto()                Add current titles, availability and fee estimate
  ← sendSuccess()            Return JSON to the browser
  ← cacheCart()              Update the header and cart for this account
```

[HTTP middleware](apps/server/src/common/http) runs around route handlers.
It assigns a request ID, sets headers, applies rate limits, checks the origin
and request format, and parses input. Feature routes add their own access
checks. Express 5 forwards errors thrown by async handlers to the final
[error handler](apps/server/src/common/http/errors.ts).

### Module responsibilities

Inside [modules](apps/server/src/modules), `*.routes.ts` handles HTTP concerns,
`*.schema.ts` defines feature-specific input rules, and `*.service.ts` handles
business decisions and database operations. Small handlers serve as controllers
directly in the route files. Services access typed collections through `models()`.

| Module                                   | Main entry points                                              | Responsibility                                            |
| ---------------------------------------- | -------------------------------------------------------------- | --------------------------------------------------------- |
| [auth](apps/server/src/modules/auth)     | `register`, `login`, `readSession`, `revokeSession`            | Accounts, roles, cookies and session checks.              |
| [books](apps/server/src/modules/books)   | `listBooks`, `getBook`, `createBook`, `replaceCover`           | Search, formats, stock metadata and cover storage.        |
| [cart](apps/server/src/modules/cart)     | `getCart`, `changeCart`, `mergeCart`, `cartDto`                | Versioned writes, guest merges and fee estimates.         |
| [orders](apps/server/src/modules/orders) | `checkout`, `listOrders`, `getOrder`                           | Transactional rentals, personal history and email status. |
| [email](apps/server/src/modules/email)   | `processNextEmail`, `renderConfirmation`, `createEmailService` | Claim jobs, prepare receipts and send messages.           |
| [health](apps/server/src/modules/health) | `createHealthRouter`                                           | Report database readiness with HTTP 200 or 503.           |

The [README endpoint table](README.md#api-responses) lists methods, paths,
access rules and inputs. JSON responses use `success` and `data`. Lists add
`meta` with the page, limit, total items and total pages. A successful cover
download returns image bytes.

## MongoDB records and indexes

[db.ts](apps/server/src/config/db.ts) uses Mongoose to open and close the
connection and check database readiness. [models.ts](apps/server/src/config/models.ts)
defines TypeScript record interfaces and exposes native MongoDB collections.
This explains why the services call methods such as `findOneAndUpdate`
directly. The application enforces its rules through validation, database
filters, indexes and transactions.

| Collection                                 | What it stores                                                       | Important rule or lookup                                                                   |
| ------------------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `users`                                    | Normalized email, name, password hash, role and session fingerprints | Unique email.                                                                              |
| `books`                                    | Metadata, `coverFileId` and an array of formats with stock counts    | Unique string `seedKey` for demo books. Indexed category, format, cover and listing order. |
| `bookCovers.files` and `bookCovers.chunks` | GridFS file metadata and ordered pieces of the image                 | Each chunk number is unique within its file.                                               |
| `carts`                                    | User ID, version and lines containing book ID, format and quantity   | One saved cart per user.                                                                   |
| `cartMergeReceipts`                        | User ID, merge ID, payload hash and application time                 | One receipt per user and merge ID prevents duplicate additions.                            |
| `orders`                                   | User, request key, item snapshots, currency, totals and dates        | Unique checkout key per user. History is indexed by user, order date and ID.               |
| `emailJobs`                                | Order ID, recipient, delivery status, attempts and worker lease      | One job per order. Indexes support finding due jobs and expired leases.                    |
| `schemaMigrations`                         | Migration IDs and completion times                                   | Startup checks the recorded sequence against the code.                                     |

The [initial migration](apps/server/src/migrations/001-library-collections.ts)
creates indexes and the corresponding collections. The [migration runner](apps/server/src/migrations/migrations.ts)
records a step after it succeeds. Both the API and worker check for pending
steps before starting. A writable replica set or sharded cluster is needed
for transactions. The local Compose setup initializes a single-node replica
set named `rs0`.

## From search to a confirmed rental

### 1. Find a book

On a freshly seeded database, search for **The Paper Hero**. The catalog
waits 300 milliseconds after a search edit before updating the URL. A
representative request is shown below.

```http
GET /api/v1/books?q=paper&category=Comics&format=Paperback&availability=available&page=1&limit=10
```

[listBooks](apps/server/src/modules/books/book.service.ts) searches title,
author and description using case-insensitive literal text. MongoDB's
`$elemMatch` requires the selected format and positive stock to belong to
the same array entry. For example, **Cloud Crew** has two e-books and zero
paperbacks in the seed data. It must disappear when filtering for available
paperbacks. The server returns 10 books by default and accepts up to 50 per page.

### 2. Add two paperbacks as a guest

[BookPage](apps/client/src/pages/BookPage.tsx) selects an available format.
The quantity field checks whole numbers against the remaining copies and
the 99-copy limit per line. A cart can have up to 50 distinct book and
format pairs. Two formats of one title count as separate lines.

The guest adapter stores the selection under `library.guest-cart.v1` and
generates a new `mergeId` when the contents change. **Adding a book does
not reserve it.** Other readers can still rent the four available paperbacks.

### 3. Sign in and merge

[AuthPage](apps/client/src/pages/AuthPage.tsx) submits the form.
[startSession](apps/client/src/features/auth/session.ts) clears previous
private queries, publishes the new account and tries to merge guest items.

[mergeCart](apps/server/src/modules/cart/cart.service.ts) combines matching
lines, validates stock and writes the cart and merge receipt in one
transaction. Repeating the same merge returns the saved cart without adding
the books again. Reusing the ID with different contents causes a conflict.
If the merge fails, the reader can review the guest items. A successful
merge clears only the matching guest snapshot.

For a signed-in reader, `POST` adds to a quantity, `PATCH` sets its new
value and `DELETE` removes the line. A write must match the saved cart
version. If two tabs edit version 1, the first successful edit advances it
to 2. The next write using version 1 receives `CART_CHANGED` and the UI
refreshes the saved cart.

### 4. Confirm the rental

[CheckoutPage](apps/client/src/pages/CheckoutPage.tsx) sends the cart version
and a fresh UUID in the `Idempotency-Key` header. An **idempotency key**
identifies one checkout attempt so a retry can retrieve its original result.

[checkout](apps/server/src/modules/orders/order.service.ts) checks for an
existing order with that user and key before inspecting the cart. This order
of checks matters because a successful checkout empties the cart. For a new
request, the service uses [transaction.ts](apps/server/src/common/transaction.ts)
to commit the following changes together.

| Record                     | Before checkout         | After successful checkout                              |
| -------------------------- | ----------------------- | ------------------------------------------------------ |
| Paper Hero paperback stock | 4 available             | 2 available                                            |
| Reader's saved cart        | 2 paperbacks, version 1 | Empty, version 2                                       |
| Rental order               | No order for this key   | One order with title, format, quantity, fees and dates |
| Confirmation job           | No job for this order   | One `PENDING` job                                      |

This example assumes a new reader, unchanged stock and the default rental
settings. [fees.ts](apps/server/src/modules/cart/fees.ts) uses integer minor
units. Two copies at `10000` minor units each total `20000`, displayed as
**LKR 200.00**. The due date is exactly 14 days after the server's order
timestamp. Stored item snapshots preserve the original receipt if catalog
titles or fee settings later change.

If any format runs out during checkout, the transaction rolls back all
changes. If a response is lost, **Check previous checkout** resends the
original key and version. A new order returns HTTP 201. A matching replay
returns HTTP 200. Using the same key for another version returns HTTP 409.

### 5. Deliver the receipt

[worker.ts](apps/server/src/worker.ts) checks the queue independently.
[processNextEmail](apps/server/src/modules/email/email.worker.ts) claims a
due job with a temporary ownership token called a lease. The worker loads
the saved order, renders [plain text and HTML](apps/server/src/modules/email/email.template.ts)
and sends them with [Nodemailer](apps/server/src/modules/email/email.service.ts).

[SMTP configuration](apps/server/src/config/smtp.ts) validates the selected
[mail profile](README.md#choose-an-email-provider) at startup. The worker
and `npm run mail:verify` share the same transport settings. Verification
does not read the job queue or send mail. Jobs store the recipient and order
ID, so switching providers also affects pending jobs after a worker restart.

- `PENDING` means a job is waiting for its first attempt or a scheduled retry.
- `PROCESSING` means a worker has claimed the job. An expired lease can be reclaimed.
- `SENT` means the SMTP server accepted the recipient. Inbox delivery can still fail.
- `FAILED` means delivery stopped, for example after a permanent rejection or five attempts.

Order details poll every 2.5 seconds for up to one minute while delivery is
pending or processing. The reader can also refresh the status manually.
A worker crash after SMTP acceptance but before recording `SENT` can result
in a duplicate email. The existing rental remains valid.

## Book covers and demo data

The [demo catalog](apps/server/src/seeds/books.data.ts) supplies 20 titles.
The [book seed script](apps/server/src/seeds/books.ts) logs in as the demo
librarian and submits each book and its [local cover](assets/demo-covers)
through the real upload API. A unique `seedKey` lets a repeat run skip
existing books and preserve their remaining stock.

1. [book.routes.ts](apps/server/src/modules/books/book.routes.ts) checks the
   librarian role and upload limits before Multer reads the multipart data.
2. [cover.service.ts](apps/server/src/modules/books/cover.service.ts) checks
   the signature and decodes the image with Sharp. Accepted covers are single
   JPEG, PNG or WebP images up to 5 MiB and 4096 pixels per side.
3. GridFS stores the image. The book stores its `coverFileId`. The browser
   receives a `coverUrl` pointing to `GET /api/v1/books/:bookId/cover`.
4. Replacement uploads a new file and changes the reference only if the old
   reference still matches. Cleanup checks for remaining references before
   deleting a file. Uncertain writes are left for later inspection.

Run `npm run audit:covers` to preview stale unreferenced files and incomplete
uploads older than 24 hours. The [audit](apps/server/src/modules/books/cover.audit.ts)
runs on demand. The preview does not delete files.

## Security and error handling

| Concern             | Implementation                                                                                                                                                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Registration        | The UI and API enforce 15 characters and a 72-byte UTF-8 maximum. [Server validation](apps/server/src/modules/auth/auth.schema.ts) also rejects common passwords. New readers receive the `USER` role.                                                 |
| Login               | [auth.service.ts](apps/server/src/modules/auth/auth.service.ts) supports older password hashes and runs bcrypt even for an unknown email to reduce timing differences. Duplicate registration explicitly reports the existing email.                   |
| Session             | [session.service.ts](apps/server/src/modules/auth/session.service.ts) verifies HS256, issuer, audience, timestamps and a stored token fingerprint. The server retains up to five fingerprints per user. Logging out revokes the current one.           |
| Browser requests    | The `library_session` cookie uses HttpOnly and SameSite=Lax, with Secure in production. [Request checks](apps/server/src/common/http/protection.ts) require the configured origin for writes. Rate limits are local to each API process.               |
| Input and ownership | [validate.ts](apps/server/src/common/http/validate.ts) rejects unsafe keys and applies schemas. The API derives the account from the session. An order lookup includes both the order ID and user ID.                                                  |
| Errors and logs     | [Audit middleware](apps/server/src/common/http/audit.ts) assigns a request ID. The [logger](apps/server/src/config/logger.ts) records selected metadata and uses keyed hashes for correlation. Use `X-Request-Id` to find the corresponding log entry. |

[api/http.ts](apps/client/src/api/http.ts) converts failures into `ApiError`.
Known field errors appear beside their controls. Network failures, timeouts
and unexpected server responses use safe messages. A request for another
reader's order returns `404`. A rate limit returns `429` with retry guidance.
For the full policy, see [application security](README.md#application-security).

## Where to make changes

| I want to change…                    | Start here                                                                                                                                                                                                        |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The rental fee, currency or duration | Edit `RENTAL_FEE_MINOR`, `CURRENCY` or `RENTAL_DAYS` in your private `.env` and restart the processes. Defaults and bounds live in [settings.ts](apps/server/src/config/settings.ts).                             |
| Colors, field borders or buttons     | [Theme tokens](apps/client/src/styles/tokens.css), [field styles](apps/client/src/styles/global.css) and [button variants](apps/client/src/components/ui/button.styles.ts).                                       |
| Shared labels or messages            | [UI text](apps/client/src/config/ui.constants.ts) for browser messages and `API_ERRORS` in server settings for public API failures.                                                                               |
| A page or navigation path            | [Route helpers](apps/client/src/config/routes.ts), [App.tsx](apps/client/src/app/App.tsx) and [Header.tsx](apps/client/src/components/layout/Header.tsx). Review protected access and allowed login destinations. |
| A validation rule                    | [Shared constraints](packages/shared/src/index.ts) and [schemas](packages/shared/src/validation.ts), then feature-specific server checks and corresponding tests.                                                 |
| A database field or index            | [Record types](apps/server/src/config/models.ts) and [migrations](apps/server/src/migrations). Register a new migration for existing databases and update public DTOs only when needed.                           |
| Receipt content or delivery retries  | [Email template](apps/server/src/modules/email/email.template.ts), [worker](apps/server/src/modules/email/email.worker.ts) and `EMAIL` in server settings.                                                        |

For example, to change the fee to LKR 150.00 per copy, set
`RENTAL_FEE_MINOR=15000` while keeping `CURRENCY=LKR`. Restart the API,
refresh a saved cart with two copies and check that the estimate is
LKR 300.00. A previous order should still show its original total.

## Running and testing the code

For a new machine follow the [setup steps](README.md#quick-start), including
`npm ci`, the [environment template](.env.example), database initialization
and migrations. Run commands from the repository root.

| Command                                                       | What it does                                                                                                        |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `npm run db:status` / `npm run db:migrate`                    | Inspect migration history or apply pending steps.                                                                   |
| `npm run dev`                                                 | Build shared code and start its watcher, the API and Vite together.                                                 |
| `npm run seed:admin` then `npm run seed:books`                | Create the local demo librarian and populate the catalog while the API is running.                                  |
| `npm run dev:worker`                                          | Start confirmation delivery separately.                                                                             |
| `npm run lint` / `npm run format:check` / `npm run typecheck` | Check coding rules, formatting and TypeScript. Run each command separately.                                         |
| `npm test`                                                    | Run [server tests](apps/server/tests) and [UI tests](apps/client/src/tests) without a running database.             |
| `npm run test:integration`                                    | Run [database and rental tests](apps/server/tests/integration) on an isolated replica set using `TEST_MONGODB_URI`. |
| `npm run check:security`                                      | Run the npm dependency audit, default tests and integration tests. Requires registry access and a test replica set. |
| `npm run build`                                               | Compile shared code, the API and worker, then type-check and bundle the website.                                    |

Use a test-owned MongoDB instance for integration tests. The suites create
and drop temporary databases. See the [test commands](README.md#checks)
and [production setup](README.md#production-setup) for environment details.

**A useful first exercise.** Open the browser's Network panel and add a
book as a guest. Sign in and find `POST /api/v1/cart/merge`. Compare the
returned cart version with the version sent to `POST /api/v1/orders/checkout`.
Then open **My rentals** and check the order's email status. These three
requests show how the UI, database transaction and worker cooperate.
