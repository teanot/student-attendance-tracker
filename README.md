# AttendPass — QR Code + Student Login Attendance Token System

A zero-cost **static web application** (hosted on **GitHub Pages**) backed by **Supabase** (Magic Link Auth + PostgreSQL RPCs & Row-Level Security). It links a **time-sensitive rotating lecture QR code** to an **authenticated university student session**, mints a **single-use digital attendance pass**, and lets TAs **scan and burn** it at the next lab—no Apple Developer certificates, NFC hardware, or Node.js backend required.

## Architecture (100% Free on GitHub Pages + Supabase)

| Component | Stack | Role |
| --- | --- | --- |
| **Static Frontend** | Next.js (`output: 'export'`, TypeScript, Tailwind) on **GitHub Pages** | Professor projector (`/lecture`), Student claim (`/claim`) & wallet (`/passes`), TA scanner (`/redeem`), Admin (`/admin`). |
| **Auth** | **Supabase Auth (Magic Link + 6-digit OTP)** | Restricts sign-in to `@haw-hamburg.de` (configurable). |
| **Backend Logic & DB** | **Supabase PostgreSQL + RLS + `SECURITY DEFINER` RPCs** | Keeps `totp_secret` hidden in Postgres, verifies rotating TOTP codes with `pgcrypto`, prevents duplicate claims, and atomically burns tokens on scan. |

---

## Quick Start (Local Demo Mode)

Without Supabase keys, the app runs in **Browser Demo Mode** (`localStorage` + Web Crypto TOTP) so you can test the entire flow immediately:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000):
1. **Professor (`/lecture`)**: Unlock with Staff PIN `2468` (or sign in as `prof@haw-hamburg.de`).
2. **Student (`/claim`)**: Sign in as `alex@haw-hamburg.de` to mint a single-use `tok_...` pass.
3. **TA (`/redeem`)**: Unlock with Staff PIN `2468` and scan the QR code or paste `tok_...`.

---

## Deploy to GitHub Pages + Supabase (Production, \$0)

### 1. Initialize Supabase
1. Create a free project at [supabase.com](https://supabase.com) (no credit card required).
2. Open the **SQL Editor** and run [`supabase/schema.sql`](supabase/schema.sql).
3. Add your professors and TAs to `public.staff_users`:
   ```sql
   insert into public.staff_users (email, role, full_name)
   values
     ('prof@haw-hamburg.de', 'PROFESSOR', 'Prof. Example'),
     ('ta@haw-hamburg.de', 'TA', 'TA Example');
   ```
4. In **Authentication → URL Configuration**:
   - Set **Site URL** to `https://<your-github-username>.github.io/<your-repo-name>/`
   - Add **Redirect URL**: `https://<your-github-username>.github.io/<your-repo-name>/**`
5. *(Recommended for mobile QR scanning)* In **Authentication → Email Templates → Magic Link**, include both the link and the 6-digit code:
   ```html
   <p><a href="{{ .ConfirmationURL }}">Sign in to AttendPass</a></p>
   <p>Or enter this 6-digit code: <strong>{{ .Token }}</strong></p>
   ```

### 2. Configure GitHub Pages & Variables
1. Push this repository to GitHub.
2. In your GitHub repo, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Go to **Settings → Secrets and variables → Actions → Variables** and add:
   - `NEXT_PUBLIC_SUPABASE_URL`: `https://your-project.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`: your Supabase `anon` public key
   - `NEXT_PUBLIC_ALLOWED_EMAIL_DOMAIN`: `haw-hamburg.de`
   - `NEXT_PUBLIC_APP_TIMEZONE`: `Europe/Berlin`
   - `NEXT_PUBLIC_DEMO_MODE`: `false`
4. Push to `main` (or trigger **Deploy to GitHub Pages** in the Actions tab). Your site will be live at `https://<your-username>.github.io/<your-repo-name>/`.

---

## Development & Testing

```bash
npm run typecheck   # TypeScript check
npm run lint        # ESLint
npm test            # Vitest unit tests (TOTP + domain checks)
npm run build       # Static export to ./out
```

## License

[MIT](LICENSE)
