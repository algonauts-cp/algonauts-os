# Algonauts OS

Centralized Club Operating System for **Algonauts** (Competitive Programming Club at NST-ADYPU).

Built by [**skullxcode**](https://github.com/skullxcode) · Live at [algonauts-os.onrender.com](https://algonauts-os.onrender.com)

---

## Key Capabilities

- **Governance & Dynamic RBAC:** Provisioned Google Sign-In (`@adypu.edu.in`) with `SUPER_ADMIN` governance, customizable roles & permissions (`Roles & Permissions`), department delegation, and audit logs.
- **Events & Per-Event Logistics:** Multi-step event lifecycle (`DRAFT` → `COMPLETED`), NST Floor & Room blueprint maps, workflow DAGs, asset locks, event-specific logistics checklists (custom items, room drops, CSV upload/export), QR check-in passes, and live execution desks.
- **Academy & Competitive Tracking:** Leaderboards, Codeforces rating/activity sync, club contests, and optional Gemini-powered retrospectives & coaching briefings.
- **Communications & Operations:** Multi-workspace Slack Hub (channel broadcasts + direct member DMs), Club Mailer (Gmail OAuth / Brevo / Resend), Google Calendar + Meet sync with Slack reminders, Forms Builder, Store Room inventory & vendors, and Finance ledger/reimbursements.

## Tech Stack

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS v4, shadcn/ui (Radix UI)
- **Backend:** Node.js (`>=22`, pinned `26.13.0`), Express 5, TypeScript, Zod, AES-256-GCM integration token encryption
- **Database:** PostgreSQL (Neon) + Prisma ORM (`prisma7.config.ts`)
- **Deployment:** Single-origin Node + Vite static build on Render + Neon PostgreSQL via [`render.yaml`](./render.yaml)

## Prerequisites

- Node.js `26.13.0` (managed via `nvm`, see `.nvmrc` / `.node-version`)
- A Neon PostgreSQL database (`DATABASE_URL` and `DIRECT_URL`)

## Local Setup

1. Activate the pinned Node version:
   ```bash
   nvm use
   ```
2. Install dependencies across all workspaces:
   ```bash
   npm install
   ```
3. Configure server environment variables:
   ```bash
   cp server/.env.example server/.env
   ```
   Fill in `DATABASE_URL`, `DIRECT_URL`, `APP_ENCRYPTION_KEY`, and Google OAuth credentials.
4. Generate the Prisma client, run migrations, and start development servers:
   ```bash
   npm run db:generate
   npm run db:deploy
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:4000` (proxied at `http://localhost:5173/api`)

## Verification Commands

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## Production Deployment & Cron Webhooks

- Blueprint config: [`render.yaml`](./render.yaml) (`buildCommand: npm ci --include=dev && npm run build && npm run db:deploy`, `startCommand: npm start`, health check `/api/health`)
- Public OAuth legal endpoints served directly in production: `/privacy` and `/terms`
- Scheduled `CRON_SECRET` webhooks (`Authorization: Bearer <CRON_SECRET>`):
  - `POST /api/meetings/reminders/dispatch` (24h & 1h Slack meeting reminders)
  - `POST /api/academy/codeforces/sync-cron` (Codeforces ratings & activity sync)

## Git & PR Workflow

Features and fixes are developed on dedicated branches (`chore/*`, `feat/*`, `fix/*`) and merged into `main` via Pull Requests after CI (`typecheck`, `lint`, `test`, `build`) passes.
