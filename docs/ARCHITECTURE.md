# NewsWork Manager - Architecture & Design Document

## 1. System Overview
**NewsWork Manager** is an enterprise-grade digital work submission and verification platform tailored for newsrooms and multimedia broadcast networks. The system manages distributed workers who publish articles across diverse newspapers and upload videos to Facebook channels.

## 2. Core Architectural Principles

### 2.1 Instant Automatic Approval
The platform removes manual approval bottlenecks:
- When a worker submits a valid article or video link, the backend automatically assigns `status: AUTO_APPROVED`.
- Submission immediately aggregates into the worker's daily target metrics.
- Submissions can subsequently transition to `FLAGGED` (investigation without metric reduction) or `REVOKED` (deducted from active targets and statistics).

### 2.2 Timezone & Target Engine
- The canonical business timezone is strictly defined as `Asia/Dhaka` (UTC+6).
- All timestamps are stored in UTC in MongoDB.
- Daily target intervals are calculated from 00:00:00 to 23:59:59.999 Dhaka time.
- Only active submissions (`AUTO_APPROVED` and `FLAGGED`) count towards daily targets. `REVOKED` submissions are excluded.

### 2.3 Strict Duplicate Detection
- Inbound URLs undergo canonical normalization removing tracking parameters (`utm_*`, `fbclid`, `ref`, `gclid`), protocols (`http`/`https`), and subdomains (`www`, `m`).
- A unique compound database index on `normalizedUrl` blocks duplicate submission attempts.

### 2.4 Monorepo Hierarchy
```
newswork-manager/
├── apps/
│   ├── web/        # Next.js 15, TypeScript, Tailwind CSS, Recharts, next-intl
│   └── api/        # Node.js, Express, TypeScript, Mongoose/MongoDB, Zod, JWT
├── packages/
│   └── shared/     # Shared types, Zod schemas, constants, and normalizers
├── docker/         # Docker Compose, Nginx reverse proxy, health checks, backup scripts
└── docs/           # Architecture, API documentation, deployment guides
```
