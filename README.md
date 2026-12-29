# Peterson Sales Person Module (MongoDB)

Standalone responsive Sales Person portal using React + Vite, Node.js + Express, and MongoDB or PostgreSQL.

For a Render Free PostgreSQL demo, see [POSTGRES_DEPLOYMENT.md](POSTGRES_DEPLOYMENT.md). The included `render.yaml` provisions the API and database. Set `DATABASE_URL` to use PostgreSQL; otherwise the backend uses MongoDB.

## Included
- Sales Person self-registration with unique User ID
- Login using User ID + password
- JWT-protected API
- Sales Person sees only their own customers and measurement sheets
- Customer details: name, phone, address, visit date, remarks
- Multiple windows per measurement sheet
- Width / height entered in inches
- Automatic inch-to-meter conversion and square-meter area calculation
- Measurement sheet listing, details, and deletion
- Peterson maroon / red / white responsive UI theme

## Requirements
- Node.js 18+
- MongoDB Community Server or MongoDB Atlas

## 1. Backend setup

```bash
cd backend
cp .env.example .env
```

Edit `.env` and set your MongoDB connection string and a long JWT secret.

```bash
npm install
npm run dev
```

Backend runs at http://localhost:5000

## 2. Frontend setup

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173

## MongoDB local connection
The default example is:
`mongodb://127.0.0.1:27017/peterson_sales`

For MongoDB Atlas, use the connection string provided by Atlas in `MONGO_URI`.

## Important security notes
- Passwords are stored as plain text so the Super Admin can view them. Older bcrypt hashes are converted at the next sign-in.
- JWT secret must be changed before deployment.
- Use HTTPS in production.
- Configure MongoDB Atlas network access and a restricted database user.
- This is a standalone Sales Person portal. Admin features are intentionally not included.
- Self-registration is open by design. If registration should be restricted later, add an invitation code or admin approval workflow.

## API overview
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `GET /api/customers`
- `POST /api/customers`
- `GET /api/measurements`
- `GET /api/measurements/:id`
- `POST /api/measurements`
- `DELETE /api/measurements/:id`

All customer and measurement routes require `Authorization: Bearer <token>`.

### Customer address suggestions

After two characters, the customer form searches Indian places using Google Places API (New) when configured. Enable Places API (New) on a billing-enabled Google Cloud project, restrict a server key to that API and your server IP where possible, set GOOGLE_PLACES_API_KEY in backend/.env and restart the backend. Keep the key out of frontend files. Requests may incur Google charges.

Only the typed address query and an approximate position are sent to Google. If the key is missing, no match is returned or the provider is unavailable, the app searches the signed-in salesperson's saved addresses and the bundled india-pincode-lookup postal directory. Locality and PIN prefix matches work without a Google key. The directory is a snapshot, so verify the address with the customer. Streets and places within 40 km of Cuddalore come from a bundled OpenStreetMap extract (© OpenStreetMap contributors, ODbL); refresh it with `node backend/scripts/build-area-places.js`. When nothing local matches, queries of up to 120 characters are sent to the public Photon service for occasional Indian street and business searches. Set PLACE_SEARCH=off in backend/.env to disable this fallback. Results favour places near the customer or sales person: a position rounded to about 1 km is sent with the query, or Cuddalore when none is known. Pressing Location sends the exact GPS point to Photon to look up its address, even when PLACE_SEARCH is off. Use as entered pauses suggestions. Selecting an address does not change a separately captured GPS pin.

## User roles

Create or identify an active account and verify its user ID. From the backend
folder run `npm run setup-admin -- USER_ID` with that ID. This grants the account
Super Admin access and demotes any other Super Admin accounts to regular Admins,
preserving their accounts and data while revoking their existing sessions.
Public registration is available only when no non-deleted Super Admin exists.
Refresh and sign in again after setup.

Sign in as Super Admin and open **User Role Management → Add User**. Enter the name,
phone number and password, choose Sales Person or Admin, then select **Create
Login**. The app generates a unique login ID and displays it after creation.
Share login details privately. Admins can view the directory. Only Super Admins
can create logins or change account access.

Use **User Role Management → Manage access** to enable Customers, Leads, Orders and
Measurements independently. Active accounts start with all four enabled.
Clearing Active account revokes existing sessions. Re-enabling the account
requires a new login. The API checks access on every request. The menu
refreshes on window focus or within 30 seconds in an active tab.

Flags control sections. Related records still show customer names and sales
totals, including lead estimates. Disabling Customers hides contact details
and prevents customer edits. Measurements can still use saved customer names.
Token collection and lead conversion require Leads and Orders. Measurements
saved without Leads access can appear as leads when access is restored.
