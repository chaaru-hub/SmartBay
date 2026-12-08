# ParkFlow

_Smoother city traffic._

Smart parking pre-booking: customers reserve a bay before they leave, pay via a sample QR flow, and get a digital entry card once an admin verifies payment.

**Stack:** React + Vite · Tailwind CSS v4 · Framer Motion · Supabase (Postgres, Storage, Realtime) · Vercel

## Status

| Step | State |
|---|---|
| 1. Project setup + full frontend (mock data) | ✅ done |
| 2. Database (Supabase tables + RLS) | ⏳ next |
| 3. Wire customer / payment / admin flows to Supabase | ⏳ |
| 4. Realtime via Supabase channels | ⏳ |
| 5. Google auth (Supabase Auth) | ⏳ last |

The frontend currently runs on a **mock backend** (`src/lib/api.js`) that stores data in `localStorage` and syncs across browser tabs, so every flow can be tried without a server. The Supabase version will keep the same function signatures.

## Run locally

Requires **Node.js 20.19+**.

```bash
npm install
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
npm run dev
```

Open http://localhost:5173.

### Try the full flow (mock mode)

1. **Book** → fill the form, pick a slot → *Continue to payment* (slot is held for 15 min).
2. Open **/admin** in a second tab → sign in with the demo credentials shown on the login page → **Settings** → upload any QR image.
3. Back on the payment page, enter a reference like `412345678901` → status becomes *Verification pending*.
4. In the admin tab → **Payments** → *Verify & issue entry card*. The customer tab shows the entry card instantly.
5. **All bookings** → *Check out* calculates any overstay charge.

To reset demo data: DevTools → Application → Local Storage → delete `parkease_mock_db_v1`.

## Business rules

- **Overlap protection:** a slot can't be booked if any booking for that slot that is *awaiting payment* (within its 15-min hold), *verification pending* or *approved* overlaps the requested window.
- **Hold:** unpaid bookings expire after 15 minutes and release the slot.
- **Overstay:** `ceil((checkout − (exit + grace)) / 1h) × extra rate`. Zero if the car leaves within the grace period. Rates are snapshotted onto each booking.
- **Validation:** name, 10-digit Indian mobile (starts 6–9), Indian plate (`TN09AB1234`, `22BH1234AA`), entry time not in the past (max 30 days ahead), duration 1–24 h.

## Folder structure

```
src/
  components/   Navbar, Logo, Cars (SVG), SlotGrid, EntryCard, StatusBadge, …
  hooks/        useSettings, useNow
  lib/          api.js (data layer), pricing.js, validation.js, format.js
  pages/        Landing, Book, Payment, MyCard
  pages/admin/  AdminLogin, AdminDashboard (Payments · All bookings · Settings)
```

## Deploy (Vercel)

Import the repo in Vercel, framework preset **Vite**, add the env vars from `.env.example`. `vercel.json` rewrites all routes to `index.html` for client-side routing.
