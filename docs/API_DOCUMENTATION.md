# NewsWork Manager - API Documentation

## Base URL
`/api`

## Authentication & RBAC
Authentication is performed via secure HTTP-Only cookies or `Authorization: Bearer <token>`.
Roles supported: `SUPER_ADMIN`, `MANAGER`, `WORKER`.

### Endpoints

### 1. Authentication
- `POST /api/auth/login` — Login with email and password
- `POST /api/auth/logout` — Revoke session cookie
- `GET /api/auth/me` — Return current authenticated profile

### 2. Dashboard
- `GET /api/dashboard/admin` — Return complete KPI cards, trends, donut charts, top performers, and activities
- `GET /api/dashboard/worker` — Return worker-specific targets, today progress, and submission history

### 3. Submissions
- `POST /api/submissions/news` — Submit newspaper article (Instant Auto-Approval)
- `POST /api/submissions/videos` — Submit Facebook video (Instant Auto-Approval)
- `GET /api/submissions/news` — Filter and paginate news submissions
- `GET /api/submissions/videos` — Filter and paginate video submissions
- `PUT /api/submissions/:type/:id/flag` — Flag submission for review
- `PUT /api/submissions/:type/:id/revoke` — Revoke submission with audit reason

### 4. Targets
- `POST /api/targets` — Assign daily news and video targets for a worker and date
- `GET /api/targets/worker/:workerId` — View target history
- `GET /api/targets/today` — Current worker target progress

### 5. Management
- `GET /api/users`, `POST /api/users`, `PUT /api/users/:id` — Workers & Managers CRUD
- `GET /api/departments`, `POST /api/departments`, `PUT /api/departments/:id` — Department management
- `GET /api/newspapers`, `POST /api/newspapers`, `PUT /api/newspapers/:id` — Newspapers CRUD
- `GET /api/facebook-pages`, `POST /api/facebook-pages`, `PUT /api/facebook-pages/:id` — Facebook Pages CRUD
- `GET /api/reports`, `GET /api/reports/export` — Reporting and CSV export
- `GET /api/notifications` — Notification listing
- `GET /api/activity-logs` — Immutable audit log feed
