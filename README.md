# NewsWork Manager

Production-ready employee work management platform for news and digital media organizations.

## Overview
NewsWork Manager is designed for organizations where workers submit articles published on various newspapers and videos uploaded to Facebook pages. The platform features an **Instant Automatic Approval** workflow, real-time KPI dashboards, daily target tracking in the `Asia/Dhaka` timezone, bilingual support (English & Bangla), and comprehensive audit trails.

## Monorepo Architecture
```
newswork-manager/
├── apps/
│   ├── web/        # Next.js 15, TypeScript, Tailwind CSS, Recharts, next-intl, shadcn/ui
│   └── api/        # Node.js, Express, TypeScript, Mongoose/MongoDB, Zod, JWT
├── packages/
│   └── shared/     # Shared types, Zod schemas, constants, and utilities
├── docker/         # Docker Compose, Nginx reverse proxy, health checks, backup scripts
└── docs/           # Architecture, API documentation, deployment guides
```

## Quick Start

### 1. Prerequisites
- Node.js (v20+ recommended)
- pnpm (v9+)
- MongoDB (v6+) or Docker

### 2. Setup
```bash
# Install dependencies
pnpm install

# Start Backend API (Port 5000)
pnpm dev:api

# Start Web Frontend (Port 3000)
pnpm dev:web
```

### 3. Demo Credentials
- **Super Admin**: `admin@newswork.com` / `Admin@123456`
- **Manager**: `manager.news@newswork.com` / `Manager@123456`
- **Worker**: `rahim.mia@newswork.com` / `Worker@123456`
