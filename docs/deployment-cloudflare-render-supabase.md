# Deploying NaicGo on Cloudflare Pages + Render + Supabase (Free & Hardened)

This guide deploys NaicGo across three free tiers with strict transport, cookie, and storage isolation:

- **Frontend + Same-Origin `/api` Proxy:** Cloudflare Pages (`client/`) + Pages Function (`client/functions/api/[[path]].js`)
- **Backend API:** Render Free Web Service (`server/` via `render.yaml`)
- **Database + Private Evidence Storage:** Supabase (PostgreSQL via Session Pooler + private Storage bucket)
- **Email (SMTP):** Approved municipal SMTP or free Brevo SMTP (`300/day`)

---

## 1. Set Up Supabase (PostgreSQL + Private Storage)

1. Create a project in [Supabase](https://supabase.com) in the **Singapore (`ap-southeast-1`)** region.
2. **Download the SSL Root CA certificate:**
   - Go to **Project Settings → Database → SSL Configuration** and download `prod-ca-2021.crt`.
3. **Copy the IPv4 Session Pooler credentials:**
   - Render's free tier uses IPv4 outbound networking; Supabase's direct `db.<ref>.supabase.co` host is IPv6-only on the free plan.
   - Click **Connect → Session pooler** (port `5432`, **not** Transaction pooler `6543`):
     - `PGHOST`: `aws-0-<region>.pooler.supabase.com`
     - `PGPORT`: `5432`
     - `PGDATABASE`: `postgres`
     - `PGUSER`: `postgres.<project-ref>`
     - `PGPASSWORD`: your database password
4. **Initialize the schema and first admin from your PC** (back up your local `server/.env` first, then temporarily set the Supabase `PG*` values + `PGSSL=true` + `PGSSL_CA_FILE=<path-to-prod-ca-2021.crt>`):
   ```powershell
   npm.cmd run db:init --prefix server
   npm.cmd run create-admin --prefix server
   ```
   *(Restore your local `server/.env` after running these commands.)*
5. **Lock down the database immediately:**
   - In **Project Settings → Data API**, **disable the Data API** (or remove `public` from Exposed Schemas).
   - Open **SQL Editor** and run [`database/supabase-hardening.sql`](../database/supabase-hardening.sql) to enable Row Level Security on all 38 tables and revoke all privileges from `anon` and `authenticated`.
6. **Create private storage for complaint evidence:**
   - Go to **Storage → New bucket**, name it `complaint-evidence`, and leave **Public bucket OFF**.
   - Go to **Project Settings → API Keys**, copy your **Project URL** (`SUPABASE_URL`) and create/copy a server-only **Secret key** (`sb_secret_...` for `SUPABASE_SECRET_KEY`). Never expose this key in `client/` or browser variables.

---

## 2. Deploy the Backend on Render

1. Push your repository to GitHub (never commit `.env` or `.crt` files).
2. In [Render](https://render.com), choose **New → Blueprint** (uses [`render.yaml`](../render.yaml)) or **New → Web Service**:
   - **Root Directory:** *(leave blank — repo root, so Render detects `.node-version` = `24.22.1`)*
   - **Build Command:** `npm ci --omit=dev --prefix server`
   - **Start Command:** `node server/src/server.js`
   - **Health Check Path:** `/api/health`
3. Under **Environment → Secret Files**, add a secret file named `prod-ca-2021.crt` with the contents of your downloaded Supabase certificate (mounted at `/etc/secrets/prod-ca-2021.crt`).
4. Set the remaining environment variables in Render:
   - `PGHOST`, `PGUSER`, `PGPASSWORD` (from Supabase Session Pooler)
   - `PGSSL=true`, `PGSSL_CA_FILE=/etc/secrets/prod-ca-2021.crt`
   - `JWT_SECRET`: generate locally with:
     ```powershell
     node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
     ```
   - `CLIENT_ORIGIN`: `https://<your-project>.pages.dev` *(add comma-separated custom domain if used)*
   - `TRUST_PROXY=2` *(accounts for Cloudflare Pages proxy -> Render proxy -> Express)*
   - `SUPABASE_URL`: `https://<project-ref>.supabase.co`
   - `SUPABASE_SECRET_KEY`: `sb_secret_...`
   - `SUPABASE_STORAGE_BUCKET`: `complaint-evidence`
   - `REQUIRE_EMAIL_VERIFICATION=true`
   - `SMTP_HOST`, `SMTP_PORT=587`, `SMTP_SECURE=false`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`
5. Confirm `https://<your-render-service>.onrender.com/api/health` returns `{"success":true,"data":{"api":"ok","database":"ok",...}}`.

---

## 3. Deploy the Frontend on Cloudflare Pages

1. In **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**, select your repository:
   - **Root directory:** `client`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
2. Set **Environment variables** (for both Production and Preview):
   - `NODE_VERSION` = `24.22.1`
   - `VITE_API_BASE_URL` = `/api`
   - `API_ORIGIN` = `https://<your-render-service>.onrender.com` *(no trailing slash)*
3. Deploy and open `https://<your-project>.pages.dev`.
   - `client/functions/api/[[path]].js` proxies `/api/*` on the same origin so `HttpOnly; Secure; SameSite=Lax` cookies work in all browsers.
   - `client/public/_headers` enforces strict CSP, `X-Frame-Options: DENY`, HSTS, and `nosniff`.

---

## 4. Post-Deployment Verification Checklist

- [ ] `https://<your-project>.pages.dev/api/health` returns `200 OK` with `database: "ok"`.
- [ ] Logging in sets the `naicgo_session` cookie with `HttpOnly`, `Secure`, and `SameSite=Lax` on the `.pages.dev` origin.
- [ ] Cross-origin `POST` from an untrusted `Origin` header is rejected with `403`.
- [ ] Real email verification and password reset emails arrive in an actual inbox (SPF/DKIM verified in SMTP provider).
- [ ] Submitting a commuter complaint with an image/PDF uploads to Supabase `complaint-evidence` and can be viewed by the commuter/admin even after restarting the Render service.
- [ ] `/api/terminals/events` stays connected via SSE without proxy errors.
- [ ] Note on free-tier limits: Render's free instance sleeps after 15 minutes of inactivity (~30–50s cold wake), and Supabase free projects pause after 7 days of zero traffic. Schedule backups (`pg_dump`) before production use.
