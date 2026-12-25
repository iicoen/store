# Online Store

A full-stack online store built as a final project with React, Node.js, Express, and MySQL.

## Features

- Customer registration and login with bcrypt password hashing and JWT authentication
- Password reset by email
- Product and category browsing
- Shopping cart with add, update, remove, and clear operations
- Checkout flow with payment-details validation
- Invoice persistence, PDF invoice generation, and invoice delivery by email
- Previous invoice history and invoice item details
- Admin area for managing products, customers, orders, categories, and reports, protected by regular user authentication and an `ADMIN_EMAIL` allowlist

Payment processing is not connected to a live payment provider. Card details are validated for format, Israeli ID, and expiry; invoices are saved with a `Pending` payment status. An inactive PayPal starting point for a future version is preserved in `backend/server/payments/paypal.skeleton.js`; it is not imported by the server or checkout route.

## Tech stack

- Frontend: React, React Router, Axios, Material UI, Chakra UI
- Backend: Node.js, Express, JWT, bcrypt, Nodemailer, PDFKit
- Database: MySQL

## Project structure

```text
frontend/          React application
backend/server/    Express API
database/          MySQL schema (structure only, no application data)
```

## Getting started

### 1. Create the database

Create a MySQL database, then import the schema:

```bash
mysql -u root -p -e "CREATE DATABASE store;"
mysql -u root -p store < database/schema.sql
```

The schema contains table structure only. It does not include customer, user, order, or invoice data.

### 2. Configure the backend

Copy `backend/server/.env.example` to `backend/server/process.env` and fill in your local values.

```bash
cd backend/server
npm install
npm start
```

The API runs on `http://localhost:3001` by default.

### 3. Configure the frontend

Copy `frontend/.env.example` to `frontend/.env`.

```bash
cd frontend
npm install
npm start
```

The frontend runs on `http://localhost:3000` by default.

## Environment variables

Backend (`backend/server/process.env`):

- `DB_HOST`
- `DB_USER`
- `DB_PASSWORD`
- `DB_NAME`
- `SECRET_KEY`
- `EMAIL_USER`
- `EMAIL_PASS`
- `ADMIN_EMAIL` — email of the single admin user. Register in the store with this email first, then use the same email and password in the admin login.
- `FRONTEND_URL` — public frontend URL used in password-reset emails.
- `CORS_ORIGIN` — allowed frontend origin, or a comma-separated list of origins.
- `PORT` — backend port. Cloud platforms usually provide this automatically.

Frontend (`frontend/.env`):

- `REACT_APP_API_URL`

Never commit real passwords, tokens, or other secrets.

### Auth debug logging

Set `AUTH_DEBUG=true` in `backend/server/process.env` to log safe authentication stages (masked identity/email, lookup row counts, bcrypt match result, and update affected rows). Passwords, full password hashes, and reset tokens are never logged. Set it back to `false` when finished.

Regular users can sign in with either their email address or identity number. Email and identity number are unique per account.

Checkout reads cart items and prices from the database, saves the invoice and items in a transaction, decrements stock, and clears the cart before responding. If invoice PDF/email delivery fails after the order is saved, the response includes `emailSent: false` and a warning code. Set `INVOICE_FONT_PATH` if the Hebrew invoice font is not in `backend/server/fonts/`.

Optional demo categories and products are in `database/seed.sql`. It contains no customers, users, passwords, or orders and is safe to run more than once.

Password reset links expire after 60 minutes. Requesting a new link invalidates previous reset links for the same email.

## Deployment notes

Deploy the React frontend and Express backend as separate services, or serve the frontend build from a static host. Provision a MySQL database, import `database/schema.sql`, and set the backend environment variables in the hosting platform. Set `REACT_APP_API_URL` to the public backend URL before building the frontend. The database starts empty unless you optionally run `database/seed.sql`; register the admin user with `ADMIN_EMAIL`, then add categories and products from the admin area.
