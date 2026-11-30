# Smart College Attendance Management System

A web application for managing a college's students, teachers, classes and attendance. It has three separate sign-in roles, each with its own screens and permissions.

> **Demo notice:** the demo accounts below use fictional names and sample records. They are for demonstration only and do not give access to any real college data. Do not use real personal information on the public demo.

## Features

- **Admin:** dashboard with totals, department and class attendance, monthly and academic-year figures, and students below 60%; management of departments, classes, subjects, teachers, teacher assignments, academic years and students; attendance browsing with filters and audited corrections; reports (student, class, subject, monthly, academic-year) shown on screen and downloadable as PDF and Excel.
- **Teacher:** signs in; sees only assigned classes and subjects; marks Present or Absent once per class, subject and date; edits what they submitted; views history with change logs.
- **Student:** signs in with register number and date of birth; sees their own attendance, subject-wise and monthly figures, and the 60% targets.
- **Security:** bcrypt password hashing, HTTP-only session cookies, role-based access on every API, CSRF protection, login rate limiting, Content Security Policy, and row-level security in the database.

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | HTML, CSS, JavaScript (single page, no framework) |
| Backend | Node.js, Express 5 |
| Database | PostgreSQL (Supabase) |
| Security | bcrypt, jsonwebtoken, cookie-based sessions |
| Reports | pdfkit (PDF), exceljs (Excel) |
| Hosting | Vercel (serverless functions + static files) |

## Project structure

```
.
├── README.md
├── vercel.json              Vercel routing: API to backend, pages to frontend
├── .env.example             placeholder settings (copy to .env; never commit .env)
├── .gitignore
├── backend/
│   ├── server.js            all API routes, security and report generation
│   ├── setup-admin.js       creates the first administrator (run once)
│   ├── seed-demo.js         fills a DEDICATED demo database with fictional data
│   └── package.json
├── frontend/
│   ├── index.html           the single page the browser loads
│   ├── css/style.css
│   └── js/
│       ├── app.js           all screens
│       └── calc.js          attendance calculator
└── database/
    ├── migration_phases_3_7.sql
    ├── migration_p9.sql
    └── migration_p11.sql
```

## Local setup

Requirements: Node.js 20 or newer (22 recommended), and a PostgreSQL database (Supabase or a local copy).

```bash
cd backend
npm install
cp ../.env.example .env        # then edit .env with your own values
npm start
```

Open **http://localhost:5000**.

## Environment variables

Set these in `backend/.env` locally, or in Vercel under *Settings → Environment Variables*.

| Name | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL connection string |
| `JWT_SECRET` | yes | at least 32 random characters, signs login sessions |
| `SESSION_HOURS` | no | session length in hours (default 8) |
| `NODE_ENV` | no | set to `production` on the live site (secure cookies) |
| `DATABASE_CA_PEM` | recommended | the database CA certificate as text (enables certificate checking; use this on Vercel) |
| `DATABASE_CA_FILE` | local only | path to the database CA certificate file on your computer |
| `DEMO_DATABASE_URL` | for preview | the separate demo database used by the Preview feature |
| `DEMO_READ_ONLY` | no | set to `1` to make the site read-only (used for the public demo) |
| `ADMIN_SETUP_EMAIL`, `ADMIN_SETUP_PASSWORD` | once | used only by `npm run setup-admin`; remove afterwards |
| `DEMO_SEED_CONFIRM` | demo only | required by `seed-demo.js` (see below) |

Generate a secret with: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

## Database setup

Run these four SQL files **in this exact order** on an **empty** database (Supabase SQL Editor, paste one file at a time, then Run):

1. `database/00_base_schema.sql`: creates all tables, including `academic_years`, with their constraints and row-level security
2. `database/01_academic_years_and_rules.sql`: academic-year rules, class/subject/teacher rules and foreign keys
3. `database/02_attendance_audit.sql`: the attendance audit table
4. `database/03_correction_reason.sql`: the correction reason column

Each file is safe to run twice and deletes nothing. If a file stops with a message such as "STOP: ... Run 00_base_schema.sql first", run the earlier file, then try again. Nothing is changed when a file stops.

Then create the first administrator (once), and remove the two `ADMIN_SETUP_*` lines from `.env` afterwards:

```bash
cd backend && npm run setup-admin
```

## Preview mode (sample dashboards without sign-in)

Visitors can press **Preview the dashboards** on the home page, choose Admin, Teacher or Student, and explore that dashboard with fictional sample data. No username, password, register number or date of birth is needed.

- Preview sessions use their own cookie and are served only from `DEMO_DATABASE_URL`. They never touch `DATABASE_URL`, so the real college data cannot be shown.
- Every change is refused by the server during a preview, not just hidden in the page.
- Real sign-in works exactly as before.
- Setup: create a separate demo database, run the base schema and migrations on it, seed it with `seed-demo.js`, and set `DEMO_DATABASE_URL` in Vercel. Without it, the Preview button shows "Preview is not available right now".

## Public demo

The public demo must use its **own, separate, empty database**, never a database that holds real records.

1. Create a second Supabase project for the demo and run the steps in *Database setup* against it.
2. Fill it with fictional sample data (this erases everything in that database):
   ```bash
   cd backend
   DATABASE_URL="<demo database URL>" DEMO_SEED_CONFIRM=I-UNDERSTAND-THIS-ERASES-THE-DATABASE node seed-demo.js
   ```
3. Deploy with `DEMO_READ_ONLY=1`, so visitors can explore but cannot change any data.

### Demo sign-in details

| Role | Sign in with | Password / date of birth |
|---|---|---|
| Administrator | `demo.admin@example.com` | `Demo-Admin-2026` |
| Teacher | `demo.teacher@example.com` | `Demo-Teacher-2026` |
| Student | register number `DEMO26CS001` | date of birth `2006-01-15` |

These credentials are fictional, public and read-only. Anyone can see them, so never reuse them anywhere else.

## Deployment on Vercel

1. Push the repository to GitHub.
2. In Vercel, choose **Add New → Project** and import the repository.
3. Leave **Root Directory** as the project root (the folder that contains `vercel.json`). Framework preset: *Other*. Leave build and output settings empty.
4. Add these environment variables for the **Production** environment:
   - `DATABASE_URL`: the **demo** database URL (for the public demo)
   - `JWT_SECRET`: a new random value (not the one used locally)
   - `NODE_ENV`: `production`
   - `DEMO_READ_ONLY`: `1`
5. Deploy, then open the site and test the three demo sign-ins.

## Troubleshooting on Vercel

- **Visit `/health-check` on your live site.** It returns JSON that shows which settings are present (never their values), whether each database answers, and any configuration problems.
- If a visitor sees "A server error has occurred", the backend stopped while starting. This version no longer stops on missing settings, so the health check will name the problem.
- Set `JWT_SECRET` (at least 32 characters) and `DATABASE_URL` in Vercel for Production, then redeploy.

## Security notes

- Real passwords, secrets and `.env` files are excluded from this repository by `.gitignore`.
- The public site never sees the database key. The browser only calls the backend API.
- Vercel uses the same code path as local development (`backend/server.js` exports the app and only listens when run directly).
- Known limits: sessions cannot be revoked early; login limits are kept in memory per running instance; there is no password reset screen yet; the audit log covers attendance changes only.

## Screenshots

Screenshots are not included yet.

## Licence

Add a licence file before publishing (for example MIT) if you want others to reuse the code.
