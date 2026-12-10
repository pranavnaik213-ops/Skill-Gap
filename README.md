# SkillPath

SkillPath is a full-stack TypeScript web application for tracking personal learning progress, exploring verified occupations and skills, validating live learning resources, and managing platform governance through an Administrator Console. It is built around a **Strict Data Integrity Policy** — no fabricated metrics, synthetic job listings, or estimated salary ranges.

## Features

- **Member Authentication & Private Workspaces**
  - Salted `scrypt` password hashing with constant-time verification and bearer-token sessions.
  - Per-user dashboard metrics, skill-gap learning programs, weekly progress tracking, and activity logs.
  - Optional read-only guest mode for exploring public data.
- **Administrator Console (`/admin`)**
  - Role-based access control (`user` / `admin`) with a dedicated `/api/auth/admin/login` endpoint.
  - User and role management, verified resource moderation, integrity pipeline execution, security audit logs, and opt-in first-party analytics.
- **Verified External Connectors**
  - **ESCO API:** Search official occupations and skills with source provenance metadata.
  - **GitHub REST API:** Search open-source repositories with license and activity metadata.
  - **Live Resource Verifier:** Checks live HTTP reachability and rejects placeholder or local URLs.
  - **Honest Unavailable States:** Surfaces explicit unavailable notices when authorized job or statistical feeds are not configured.
- **Security, Privacy & SEO**
  - HTTPS enforcement (`FORCE_HTTPS` / production), security headers (`HSTS`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`), IP rate limiting, per-account login lockout, and honeypot bot protection.
  - Cookie consent banner, Privacy Policy (`/privacy`), Terms & Conditions (`/terms`), custom 404 page, `sitemap.xml`, `robots.txt`, and Open Graph metadata.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite
- **Backend:** Express 5, Node.js, MongoDB (`MongoStore`)
- **Testing:** Vitest

## Getting Started

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Set required configuration via environment variables (do not commit `.env` files or secrets):

- `PORT` — API server port (optional, defaults to `3001`)
- `MONGODB_URI` — MongoDB connection string for your database instance
- `MONGODB_DATABASE` — MongoDB database name
- `SKILLPATH_ADMIN_EMAIL` — Initial administrator email address
- `SKILLPATH_ADMIN_PASSWORD` — Initial administrator password (required in production)
- `FORCE_HTTPS` — Set to `true` to enforce HTTPS redirects behind a reverse proxy

### 3. Run in Development

```bash
npm run dev
```

- **Frontend:** `http://localhost:5173/`
- **Backend API:** `http://localhost:3001`

### 4. Typecheck, Test & Build

```bash
npm run typecheck
npm test
npm run build
```

Start the compiled production server:

```bash
npm start
```

## Project Structure

```text
├── public/                 # Static assets (favicon, social preview, sitemap.xml, robots.txt)
├── src/
│   ├── client/             # React UI, routing, auth, admin console, legal & 404 pages
│   ├── pipeline/           # Validation, provenance checks, and dashboard calculations
│   ├── server/             # Express API, auth, rate limiting/HTTPS security, store, connectors
│   └── shared/             # Shared TypeScript types
├── index.html
├── package.json
├── tsconfig.json
├── tsconfig.server.json
├── vite.config.ts
└── vitest.config.ts
```
