# Dear Diary

Dear Diary is a private, date-based journaling app presented as a warm, interactive 3D diary. Sign in to write and revisit daily entries in a page-style editor, or use the landing page to learn about the project and contact its maintainer.

## Features

- Account registration, login, and logout
- A 3D diary with animated page turns
- Daily entries with selectable typeface and text size
- Entry dates limited to the account's registration date and later
- Password-reset emails with single-use links that expire after one hour
- A contact form that sends messages by email

## Technology

- **Client:** TypeScript, Vite, Three.js, and GSAP
- **API:** Node.js, Express, and TypeScript
- **Data:** PostgreSQL
- **Authentication:** JWT cookies and bcrypt password hashing
- **Validation and email:** Zod and Nodemailer

## Requirements

- Node.js 20.19+ or 22.12+
- npm
- PostgreSQL 13+
- Gmail SMTP credentials if you want contact messages and password resets delivered by email

## Getting started

### 1. Install dependencies

```sh
npm install
```

### 2. Create and initialize the database

Create a PostgreSQL database for the app, for example `dear_diary`, then apply the schema from the project root:

```sh
psql -d dear_diary -f schema.sql
```

The schema creates the `users` and `entries` tables. The API creates its password-reset-token table when it starts.

### 3. Configure environment variables

Copy `.env.example` to `.env`:

```sh
# Windows PowerShell
Copy-Item .env.example .env

# macOS / Linux
cp .env.example .env
```

Set the values in `.env`:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string, such as `postgres://user:password@localhost:5432/dear_diary` |
| `JWT_SECRET` | A long, unpredictable secret used to sign authentication tokens |
| `PORT` | API port; defaults to `3001` |
| `APP_BASE_URL` | Public client URL used to construct password-reset links; local default is `http://localhost:5173` |
| `GMAIL_SMTP_USER` | Gmail address used by the server to send email |
| `GMAIL_APP_PASSWORD` | Gmail App Password for SMTP; do not use or share your regular Gmail password |
| `CONTACT_TO` | Optional recipient override for contact-form messages |

Email delivery requires Gmail SMTP credentials. To use Gmail, enable 2-Step Verification and create an App Password. Keep `.env` private; it is excluded from Git.

### 4. Start the development app

Run both the API and Vite client:

```sh
npm run dev
```

Open the client at `http://localhost:5173`. The Vite development server proxies `/api` requests to the API at `http://127.0.0.1:3001`.

Alternatively, open two terminals and run one command in each:

```sh
npm run dev:server
npm run dev:client
```

## Available scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the API and client in development mode |
| `npm run dev:server` | Start the API with automatic reload |
| `npm run dev:client` | Start the Vite development server |
| `npm run build` | Type-check the project and build the client into `client/dist` |
| `npm start` | Start the API process |

`npm start` starts the API only; it does not serve the built client.

### Deploying to Vercel

The root `api/[...path].ts` entry deploys the Express API as a Vercel Function. Use the repository root as the project root, `npm run build` as the build command, and `client/dist` as the output directory.

Add these environment variables to the Vercel project:

- `DATABASE_URL` — connection string for the production PostgreSQL database
- `JWT_SECRET` — a long, unpredictable secret
- `APP_BASE_URL` — the deployed client URL, such as `https://your-project.vercel.app`
- `GMAIL_SMTP_USER` and `GMAIL_APP_PASSWORD` — required for email delivery
- `CONTACT_TO` — optional contact-form recipient override

Apply `schema.sql` to the production database before using the app. Vercel does not run the local API startup routine, so the schema file includes the password-reset token table as well.

## API overview

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/signup` | Create an account |
| `POST` | `/api/auth/login` | Sign in |
| `POST` | `/api/auth/logout` | Sign out |
| `GET` | `/api/auth/me` | Get the current account |
| `POST` | `/api/auth/forgot-password` | Request a password-reset email |
| `POST` | `/api/auth/reset-password` | Set a new password with a reset token |
| `GET` | `/api/entries` | List the signed-in user's entry dates |
| `GET` | `/api/entries/:date` | Read an entry |
| `POST` | `/api/entries` | Create or update an entry |
| `POST` | `/api/contact` | Send a contact-form message |

Entry endpoints require authentication. Password-reset tokens are stored as hashes, expire after one hour, and can be used once.

## Project structure

```text
client/
  index.html
  src/
    api.ts          Client API helpers and types
    book.ts         3D diary rendering and page-turn animation
    main.ts         Application and authentication flows
    pages.ts        Diary spread rendering
    style.css       Application styles
  vite.config.ts    Development API proxy
server/
  auth.ts           Password hashing, JWTs, and authentication middleware
  db.ts             PostgreSQL connection pool
  server.ts         Express routes and API startup
schema.sql          Core PostgreSQL schema
.env.example        Environment-variable template
```

## Security notes

- Never commit `.env` or share its values. Use `.env.example` as a template only.
- Use a unique, high-entropy `JWT_SECRET` and Gmail App Password.
- Set `APP_BASE_URL` to the correct client origin before enabling password-reset emails in a deployed environment.
- Use HTTPS for deployed sites and protect access to the database.
