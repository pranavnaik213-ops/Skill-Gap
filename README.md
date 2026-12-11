# SkillPath — Full-Stack Skill Gap & Career Intelligence Platform

SkillPath is a **React.js + Node.js (Express) + MongoDB** full-stack web application built around a **Strict Data Integrity Policy** — all learning progress, skill-gap plans, and external career/resource records are backed by verified sources and real user-recorded data rather than fabricated metrics.

---

## 1. Project Planning & Problem Identification

- **Problem:** Learners and career switchers often rely on generic roadmaps with unverified links and inflated progress dashboards that do not reflect real skill mastery or verified study evidence.
- **Solution:** SkillPath pairs a **Skill Gap Learning Studio** with live external verification (ESCO occupations/skills, GitHub repositories, HTTP resource checks) and a private, per-user learning-program tracker persisted in MongoDB.
- **Target Users:**
  - **Learners & Job Seekers:** Identify skill gaps, build weekly learning programs, log study sessions & evidence, and track sequential weekly assessments.
  - **Administrators:** Govern user accounts and roles, moderate verified learning resources, run the data integrity pipeline, and review security audit logs.
- **Core Workflow:**
  1. Sign up or sign in (`/login`), or explore public data as a guest.
  2. Select a curated or custom skill-gap program (`SkillGapAnalyzer`), set starting/target levels (`0–4`), and configure a weekly study schedule.
  3. Log weekly focus items, study sessions, evidence URLs, and sequential weekly assessments persisted to MongoDB.
  4. Administrators manage users, roles, resource verification, and opt-in analytics in `/admin`.

---

## 2. Technology Stack

- **Frontend:** React 19, TypeScript, Vite (`src/client/`)
- **Backend:** Node.js, Express 5, TypeScript (`src/server/`)
- **Database:** MongoDB (`MongoStore` in `src/server/store.ts` with optimistic revision concurrency)
- **Testing:** Vitest (`npm test`)

---

## 3. MongoDB Collection & Document Structure

`MongoStore` persists application state in MongoDB collection `application_state` (document `_id: "skillpath-state"`) with optimistic `revision` concurrency control:

- `users`: `UserAccountRecord[]` (salted `scrypt` password hashes, role, status, target occupation)
- `sessions`: `SessionRecord[]` (bearer tokens with 7-day expiry)
- `learning_programs`: `LearningProgram[]` (per-user `user_id`, skills, weekly plans, schedules, progress, sequential assessments)
- `activities`: `UserActivityEvent[]` (per-user verified study/assessment events)
- `verified_resources`: `LearningResourceRecord[]` (HTTP-verified learning URLs with provenance)
- `audit_logs`: `AuditLogEntry[]` (authentication and admin governance events)
- `analytics_events`: `AnalyticsEventRecord[]` (opt-in first-party page views and CTA clicks)

---

## 4. Running Locally

### Prerequisites
- Node.js 20.6+
- A MongoDB Atlas connection string for the existing `skillpath` database

### Setup & Commands

```bash
npm install
cp .env.example .env.local   # Configure MONGODB_URI, SKILLPATH_ADMIN_EMAIL, SKILLPATH_ADMIN_PASSWORD
npm run dev            # Runs Vite frontend (5173) + Express API (3001)
```

The backend explicitly loads `.env.local` and requires `MONGODB_URI`; it will not silently connect to a local MongoDB instance. Leave `VITE_API_BASE_URL` empty for the local Vite proxy and same-origin Vercel API. No default administrator is created; set both admin variables to bootstrap one.

### Verification

```bash
npm run typecheck      # Strict TypeScript checks for client & server
npm test               # Functional, validation, connector, auth, and E2E API tests
npm run build          # Builds dist/client and dist/server
```

---

## 5. Live Deployment Guide

### Option A: Single-Service Deployment (Render / Railway) + MongoDB Atlas
The Express server automatically serves the built React app (`dist/client`) with SPA fallback when `npm run build` has been executed, and exposes `/api/health` (which verifies live MongoDB connectivity via `ping`).

1. Provision a **MongoDB Atlas** cluster and copy its connection string (`MONGODB_URI`).
2. Deploy to **Render** using the included `render.yaml` (or any Node.js host):
   - **Build Command:** `npm ci && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/health`
   - **Environment Variables:** `NODE_ENV=production`, `FORCE_HTTPS=true`, `MONGODB_URI`, `MONGODB_DATABASE`, `SKILLPATH_ADMIN_EMAIL`, `SKILLPATH_ADMIN_PASSWORD`

### Option B: Split Hosting (Vercel Frontend + Render Backend + MongoDB Atlas)
1. Deploy the backend to Render/Railway (`npm start`).
2. Deploy the frontend to **Vercel** using `vercel.json`:
   - Set `VITE_API_BASE_URL` to your deployed backend URL (e.g., `https://your-api.onrender.com`).
   - Set `CORS_ORIGIN` on the backend to the exact Vercel frontend origin. Production cross-origin requests are denied when this allowlist is empty.
   - Set `MONGODB_URI`, `MONGODB_DATABASE=skillpath`, `SKILLPATH_ADMIN_EMAIL`, and `SKILLPATH_ADMIN_PASSWORD` on the backend.

For a single-origin Vercel deployment, `api/index.ts` provides the API function and the Vercel rewrite forwards `/api/*` requests to it. Configure the same MongoDB and administrator variables in Vercel; leave `VITE_API_BASE_URL` empty so the browser uses the same-origin `/api` routes. `MONGODB_DATABASE` is restricted to `skillpath` to prevent accidentally creating a second database.
