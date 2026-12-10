# AttendPass — QR Code + Student Login Attendance Token System

A zero-to-low-cost web application that links a **time-sensitive rotating lecture QR code** to an **authenticated university student session**, mints a **single-use digital attendance pass**, and lets TAs **scan and burn** it at the next lab session—no Apple Developer certificates or NFC hardware required.

## Architecture

| Component | Stack | Role |
| --- | --- | --- |
| **Frontend & API** | Next.js (App Router, TypeScript, Tailwind CSS) | Professor projector (`/lecture`), Student claim (`/claim`) & wallet (`/passes`), TA scanner (`/redeem`), Admin (`/admin`). |
| **Auth & Database** | **Supabase** (PostgreSQL + Magic Link / OTP / University SSO) + Local Demo Mode | Enforces `@university.edu` email domain and stores token states (`ACTIVE`, `REDEEMED`, `EXPIRED`). |
| **Anti-Cheating TOTP** | HMAC-SHA256 (`src/lib/totp.ts`) | Rotates the lecture QR `code` every 15–30 seconds so photographed QR links expire before remote friends can use them. |
| **Wallet Pass (Optional)** | **Google Wallet REST API** (`src/lib/google-wallet.ts`) | Generates signed "Add to Google Wallet" pass links alongside the in-app QR pass. |

---

## Quick Start (Local Demo Mode — 30 Seconds)

Out of the box, if Supabase environment variables are not set (or `DEMO_MODE=true`), the app runs with a local file-backed database (`.data/db.json`) and instant university-email sign-in so you can test the entire flow immediately:

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000):

1. **Professor (`/lecture`)**: Unlock with Staff PIN `2468` (or sign in as `prof@uni.edu`). Project the rotating QR code for `LECTURE_12`.
2. **Student (`/claim` or click the claim URL)**: Sign in as `alex@uni.edu` to mint your single-use `tok_...` pass.
3. **TA (`/redeem`)**: Unlock with Staff PIN `2468` (or `ta@uni.edu`). Scan the student's QR code via webcam/phone camera or paste the `tok_...` ID:
   - First scan flashes **green**: `"Redeemed for Alex Morgan — LECTURE_12 Token Used."`
   - Second scan (screenshot/replay) flashes **red**: `"Already Redeemed at ..."`

---

## Production Deployment (Supabase + Vercel)

### 1. Initialize Supabase (Free Tier — Magic Link + PostgreSQL)
1. Create a free project at [supabase.com](https://supabase.com) (no credit card required).
2. Open the **SQL Editor** and run [`supabase/schema.sql`](supabase/schema.sql).
3. In **Authentication → URL Configuration**:
   - Set **Site URL** to `https://your-app.vercel.app` (or `http://localhost:3000` for local testing).
   - Add Redirect URLs: `https://your-app.vercel.app/api/auth/callback` and `http://localhost:3000/api/auth/callback`.
4. *(Recommended for mobile QR scanning)* In **Authentication → Email Templates → Magic Link**, include both the link and the 6-digit OTP token so students can either click the link or type the 6-digit code in their camera browser:
   ```html
   <p><a href="{{ .ConfirmationURL }}">Sign in to AttendPass</a></p>
   <p>Or enter this 6-digit code: <strong>{{ .Token }}</strong></p>
   ```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local` (or set in Vercel Project Settings):

```env
DEMO_MODE=false
NEXT_PUBLIC_APP_URL=https://your-app.vercel.app
ALLOWED_EMAIL_DOMAIN=haw-hamburg.de
APP_TIMEZONE=Europe/Berlin
STAFF_EMAILS=prof@haw-hamburg.de,ta@haw-hamburg.de
STAFF_PIN=

NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

### 3. Optional: Google Wallet Pass API
To enable the **"Add to Google Wallet"** button on student passes:
1. Create a Google Wallet Issuer account and a Generic Pass Class in the Google Pay & Wallet Console.
2. Set `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_WALLET_CLASS_ID`, `GOOGLE_WALLET_CLIENT_EMAIL`, and `GOOGLE_WALLET_PRIVATE_KEY`.

### 4. Deploy to Vercel
Push this repository to GitHub and import it in [Vercel](https://vercel.com).

---

## Development & Testing

```bash
npm run typecheck   # TypeScript check
npm run lint        # ESLint
npm test            # Vitest unit & atomic redemption tests
npm run build       # Production Next.js build
```

## License

[MIT](LICENSE)
