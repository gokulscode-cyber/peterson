# PostgreSQL demo on Render

The backend supports either PostgreSQL (`DATABASE_URL`) or MongoDB (`MONGO_URI`).
If both are set, PostgreSQL wins.

PostgreSQL uses seven relational tables with foreign keys and unique constraints.
Windows, payments and GPS coordinates are JSONB fields. Existing Mongoose schemas
still provide casting and validation, but no MongoDB server is used in PostgreSQL mode.
The repository supports the query operations used by this app, not arbitrary Mongoose queries.

## Create the demo database and backend

1. Push this repository to GitHub and create a Render Blueprint from `render.yaml`.
2. Select Free for the database and web service. Keep them in the same region.
3. Set `CLIENT_ORIGIN` to the exact frontend HTTPS origin, without a trailing slash.
4. Deploy. The backend applies versioned SQL migrations before listening.
5. Check `https://YOUR-API.onrender.com/api/health`.
6. Set frontend `VITE_API_URL=https://YOUR-API.onrender.com/api` and rebuild it.

Alternatively, create a Free Postgres database manually. Create a Node web service
with repository root left blank, build `npm ci --prefix backend --omit=dev`, and
start `npm --prefix backend start`. Set `DATABASE_URL` to the database's Internal
Database URL, `JWT_SECRET` to a long random value, and `CLIENT_ORIGIN` to your frontend.
Use Node 22. Render supplies `PORT`. No pre-deploy command or paid shell is needed.

## Create the Super Admin

On a new database, open the app and register the first account straight away: registration
stays open until a Super Admin exists. Then, on your computer, set `DATABASE_URL` in
`backend/.env` to the External Database URL (with `PGSSL=true`) and run:

```sh
cd backend
npm run setup-admin -- YOUR_LOGIN_ID
```

Sign in again, then remove `DATABASE_URL` from `.env` to return to local MongoDB.

## Start with an empty PostgreSQL database locally

Set `DATABASE_URL` in `backend/.env` to a PostgreSQL connection string, then run:

```sh
cd backend
npm ci
npm run db:migrate
npm start
```

`npm start` also runs pending migrations. SQL is in `backend/migrations`.
Schema migrations are transactional, versioned and serialized by an advisory lock.
Keep old migration files unchanged after applying them.

## Copy existing MongoDB data (optional)

This is unnecessary for a new demo. Stop writes to MongoDB and stop the PostgreSQL
backend for a consistent cutover. Back up MongoDB first. In a local `backend/.env`,
set `MONGO_URI` to the source and `DATABASE_URL` to Render's External Database URL.
Configure Render database external access for your IP. Use `PGSSL=true` if the
external connection requires TLS; certificate verification stays enabled.

```sh
cd backend
npm ci
npm run db:import-mongo
```

The destination must be empty. All seven collections import in one transaction;
any invalid data, missing reference or duplicate rolls back the entire data import.
IDs, passwords, photos, pricing, timestamps, payments and archived records are preserved.
The source is only read. The SQL schema remains installed if the import fails.
The command prints imported counts. Verify login, customer lists, measurements,
leads and payment balances before switching frontend traffic. Existing logins remain
valid only if the JWT secret is also retained. Keep MongoDB available for rollback;
switching back does not copy new PostgreSQL writes into MongoDB.

## Demo limits and backup

Render Free Postgres has 1 GB storage and expires after 30 days. It becomes
inaccessible at expiry; after a further 14-day upgrade grace period Render deletes
the database. There are no managed backups on the free plan. Export before expiry
using your local PostgreSQL client and the external connection:

```sh
pg_dump --dbname="$DATABASE_URL" --format=custom --file=peterson-demo.dump
```

Keep dumps private: they contain customer data and plain-text passwords. Do not commit
connection strings, `.env` files or dumps. Free web services sleep after 15 idle
minutes; wake the health endpoint before a demo.

## Verify changes locally

Run `cd backend && npm ci && npm test`. Tests start a temporary PostgreSQL 17
instance on a free local port and remove it afterward. They cover authentication,
ownership, customers, address search, measurements, lead conversion, payments,
concurrent update conflicts, archives, repeatable migrations, and transactional
data import. They also cover user roles, passwords, pricing and
measurement photos. The embedded PostgreSQL package is a development dependency and is
excluded from the Render production install. Run tests as a regular user because
PostgreSQL cannot start as root.

Sources: [Render free limits](https://render.com/docs/free),
[Render Blueprints](https://render.com/docs/blueprint-spec).
