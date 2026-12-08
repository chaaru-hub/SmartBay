# SmartBay · ParkFlow

_Smart parking pre-booking: reserve a bay before you leave, pay, and drive in with a digital entry card._

**Live site:** https://smartbay-rho.vercel.app

| | |
|---|---|
| Customer web app | https://smartbay-rho.vercel.app |
| Admin portal | https://smartbay-rho.vercel.app/admin/login |
| Customer Android app | [ParkFlow.apk](https://smartbay-rho.vercel.app/downloads/ParkFlow.apk) |
| Admin Android app | [ParkFlow-Admin.apk](https://smartbay-rho.vercel.app/downloads/ParkFlow-Admin.apk) |

**Stack:** React 19 · Vite · Tailwind CSS v4 · Framer Motion · Supabase (Postgres, Auth, Storage, Realtime) · Capacitor (Android) · Vercel

---

## What's in this repo

```
parkease/        Main web app (customer site + admin portal) and both Android apps
  src/
    pages/         Landing, Login, Book, Payment, MyCard, Wallet, Profile
    pages/admin/   AdminLogin, AdminDashboard, Payments, Bookings, Slots, Gate, Settings
    components/    Navbar, SlotGrid, EntryCard, DownloadQr, …
    lib/           api.js (switches between api.supabase.js and api.mock.js), pricing, validation
  android/         Capacitor project → ParkFlow.apk (customer, com.parkflow.app)
  admin-apk/       Capacitor project → ParkFlow-Admin.apk (admin only, com.parkflow.admin)
  public/downloads/  The APKs the website serves for download
gate-app/        Stand-alone gate scanner app (scans entry cards at the barrier) → ParkFlow-Gate.apk
ParkFlow page photos/  Screenshots of every page
design-previews/       Design mock-ups
```

## Features

**Customers**
- Book a bay: vehicle, date and time, then pick a bay on the live lot map (EV bays with charging option)
- Pay with the Park Wallet or a QR payment; get a digital entry card once payment is verified
- Wallet top-ups, booking history, profile, and delete account
- Download the Android app: on a computer the button shows a QR code to scan with a phone

**Admins** (web portal or the ParkFlow Admin app)
- Verify payments and issue entry cards
- All bookings, check-out with automatic overstay charges
- Slot management per level, gate scanner, and settings (rates, grace period, payment QR)
- Phone layout with bottom tabs; a QR on the sign-in page to download the admin app

**Business rules**
- A bay can't be double-booked for overlapping times
- Unpaid bookings are held for 15 minutes, then released
- Overstay = `ceil((checkout − (exit + grace)) / 1 h) × extra rate`, zero inside the grace period
- Validation: 10-digit Indian mobile (starts 6–9), Indian plates (`TN09AB1234`, `22BH1234AA`), duration 1–24 h

## Run locally

Requires **Node.js 20.19+**.

```bash
cd parkease
npm install
cp .env.example .env      # Windows PowerShell: Copy-Item .env.example .env
npm run dev               # http://localhost:5173
```

In `.env`:
- `VITE_USE_MOCK=true` runs everything in the browser with demo data (no Supabase needed). The demo admin login is in `.env.example`.
- `VITE_USE_MOCK=false` plus `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` uses a real Supabase project.

Other scripts (in `parkease/`):

| Command | What it does |
|---|---|
| `npm run dev:admin` | Runs the admin-only app |
| `npm run build` | Production build → `dist/` |
| `npm run build:admin` | Admin-only build → `dist-admin/` |
| `npm run apk` | Builds the customer `ParkFlow.apk` |
| `npm run apk:admin` | Builds `ParkFlow-Admin.apk` |

Building APKs needs Android Studio (for the Android SDK and its bundled Java). The gate scanner is built the same way from `gate-app/` with `npm run apk`.

## Deploy

The site is deployed on **Vercel** from this repo:
- Root directory: `parkease`
- Framework preset: Vite (`npm run build`, output `dist`)
- Environment variables: `VITE_USE_MOCK=false`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`

`parkease/vercel.json` sends every route to `index.html` (client-side routing) and serves the APKs with the Android download type. Every push to `main` deploys automatically.

## Admin access

Admin rights come from the `admin_users` table in Supabase: an account whose email is listed there can sign in to the admin portal. Add a staff member by inserting their email into that table.
