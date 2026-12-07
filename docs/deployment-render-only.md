# Deploying NaicGo on Render Only (1-Click Blueprint)

Host the React frontend, Express API, and PostgreSQL database together on a **single free site (Render)** with one URL (`https://<your-app>.onrender.com`) — ideal for a school project or live presentation.

---

## 5-Step Setup

1. **Push your repository to GitHub** (ensure your `.env` files are not committed).
2. In [Render](https://render.com), click **New → Blueprint** and connect your GitHub repository.
   - Render reads [`render.yaml`](../render.yaml) and automatically creates both the `naicgo` Web Service and the free `naicgo-db` PostgreSQL database.
3. When Render prompts for **`ADMIN_BOOTSTRAP_PASSWORD`**, enter a strong password for your first administrator account:
   - At least **8 characters**, including **uppercase**, **lowercase**, and a **number** (max 72 bytes).
4. Click **Deploy Blueprint** and wait for the build to finish.
   - On startup, [`renderBootstrap.js`](../server/src/scripts/renderBootstrap.js) automatically creates the 38 PostgreSQL tables (if empty) and your initial `admin` account, then starts the server serving both `client/dist` and `/api`.
5. Open **`https://<your-app>.onrender.com`**, go to `/login`, and sign in with username `admin` and the `ADMIN_BOOTSTRAP_PASSWORD` you entered.

---

## Optional: Importing Existing Local Data

If you already entered terminals, routes, or fares on your PC and want them in Render instead of an empty database:

1. In Render, open **`naicgo-db` → Connect → External Database URL**.
2. Export your local PostgreSQL database and restore it into `naicgo-db` (append `?sslmode=require` or use `PGSSLMODE=require`):
   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\pg_dump.exe" -h 127.0.0.1 -p 5432 -U postgres -d naicgo_db --no-owner --no-privileges -f naicgo_backup.sql
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" "<RENDER_EXTERNAL_DATABASE_URL>" -f naicgo_backup.sql
   ```
3. Restart the `naicgo` Web Service in Render (it will detect existing tables and skip re-initializing).

---

## Presentation-Day Reminders

- **Wake up the app 2 minutes before presenting:** Render's free web service sleeps after 15 minutes of inactivity and takes ~30–50 seconds to wake up on the first visit.
- **30-day database limit:** Render's Free PostgreSQL database expires 30 days after creation, and uploaded complaint attachments on Render's free disk reset on restarts.
