# Algonauts OS

Centralized Club Operating System for **Algonauts** (Competitive Programming Club at NST-ADYPU).

## Tech Stack

- **Frontend:** React, Vite, TypeScript, Tailwind CSS v4, shadcn/ui (Radix UI)
- **Backend:** Node.js, Express, TypeScript, Zod
- **Database:** PostgreSQL (Neon) + Prisma ORM
- **Deployment:** Single-origin Node + static build on Render Free + Neon Free

## Prerequisites

- Node.js `26.13.0` (managed via `nvm`)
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
   Fill in `DATABASE_URL` and `DIRECT_URL` from your Neon dashboard.
4. Generate the Prisma client and start development servers:
   ```bash
   npm run db:generate
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:4000` (proxied at `http://localhost:5173/api`)

## Verification Commands

```bash
npm run typecheck
npm run lint
npm run build
```

## Git & PR Workflow

All features are developed on dedicated branches (`chore/*`, `feat/*`, `fix/*`) and merged into `main` via Pull Requests after CI passes.
