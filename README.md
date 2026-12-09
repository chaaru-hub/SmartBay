# SmartBay · ParkFlow

> **Admin login** (admin portal, ParkFlow Admin app and ParkFlow Gate app)
>
> | | |
> |---|---|
> | Email | `admin.parkflow@gmail.com` |
> | Password | `admin@2026` |
> | Sign in at | https://smartbay-rho.vercel.app/admin/login |

_Smart parking pre-booking: reserve a bay before you leave, pay, and drive in with a digital entry card._

**Live site:** https://smartbay-rho.vercel.app

| | |
|---|---|
| Customer web app | https://smartbay-rho.vercel.app |
| Admin portal | https://smartbay-rho.vercel.app/admin/login |
| Customer Android app | [ParkFlow.apk](https://smartbay-rho.vercel.app/downloads/ParkFlow.apk) |
| Admin Android app | [ParkFlow-Admin.apk](https://smartbay-rho.vercel.app/downloads/ParkFlow-Admin.apk) |
| Gate scanner Android app | [ParkFlow-Gate.apk](https://smartbay-rho.vercel.app/downloads/ParkFlow-Gate.apk) |

**Stack:** React 19 · Vite 7 · Tailwind CSS v4 · Framer Motion · Supabase (PostgreSQL 17, Auth, Storage, Realtime) · Capacitor 9 (Android) · Vercel. The full list is in [Technologies used](#technologies-used).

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
  src/             App.jsx (login, scanner, logs), api.js (Supabase), device.js (sound, vibration, CSV, keep awake)
ParkFlow page photos/  Screenshots of every page
design-previews/       Design mock-ups
```

## How ParkFlow works

### 1. The big picture

```mermaid
flowchart LR
    subgraph Users
        C["🚗 Customer<br/>website or ParkFlow app"]
        A["🛠️ Admin<br/>admin portal or ParkFlow Admin app"]
        G["📷 Gate staff<br/>ParkFlow Gate app"]
    end
    subgraph Vercel
        W["ParkFlow website<br/>React + Vite"]
        D["APK downloads<br/>/downloads/*.apk"]
    end
    subgraph Supabase
        AU["Auth<br/>logins"]
        DB[("PostgreSQL<br/>bookings · profiles · wallet<br/>gate logs · settings · admins")]
        RT["Realtime<br/>live updates"]
        ST["Storage<br/>payment QR image"]
    end
    C --> W
    A --> W
    C -. scan QR .-> D
    A -. scan QR .-> D
    G -. scan QR .-> D
    W --> AU
    W -->|RPC functions + RLS| DB
    G -->|RPC functions| DB
    W --> ST
    DB --> RT
    RT -->|bay map, dashboard, gate refresh instantly| W
    RT --> G
```

### 2. Customer: from booking to parking

```mermaid
flowchart TD
    S([Open ParkFlow]) --> L{Logged in?}
    L -- No --> LG[Log in or create account<br/>email + password]
    LG --> B
    L -- Yes --> B[Book a slot<br/>vehicle number, date, entry time, hours]
    B --> M[Pick a free bay on the live lot map<br/>normal · accessible · EV with charging]
    M --> CB["create_booking<br/>status: awaiting payment<br/>bay held for 15 minutes"]
    CB --> P{How to pay?}
    P -- Park Wallet --> WL{Enough balance?}
    WL -- No --> TU[Top up wallet] --> WL
    WL -- Yes --> AP
    P -- UPI QR --> UQ[Scan the car park's UPI QR<br/>enter the payment reference]
    UQ --> VP["status: verification pending"]
    VP --> AV{Admin checks the payment}
    AV -- Verified --> AP
    AV -- Rejected --> RJ([Booking rejected<br/>with reason])
    CB -. not paid in 15 min .-> EX([Hold expired<br/>bay released])
    AP["status: approved"] --> EC[Digital entry card<br/>with entry QR pass]
    EC --> GE[Gate scans the entry QR]
    GE --> IN[Car is inside<br/>exit QR appears on the card]
    IN --> GX[Gate scans the exit QR<br/>or admin checks the car out]
    GX --> OS{Left after exit time + grace?}
    OS -- No --> DONE([Checked out · no extra charge])
    OS -- Yes --> CH["Overstay charge<br/>ceil(late hours) × extra rate"] --> DONE
```

### 3. Wallet top-up

```mermaid
flowchart LR
    R[Customer requests a top-up<br/>pays by UPI, enters reference] --> PD["status: pending"]
    PD --> AR{Admin reviews}
    AR -- Approve --> OK([Balance added to the wallet])
    AR -- Reject --> NO([Top-up rejected])
```

### 4. Admin and gate

```mermaid
flowchart TD
    AL([Admin signs in<br/>email listed in admin_users]) --> DSH[Admin dashboard]
    DSH --> PAY[Payments<br/>verify or reject UPI payments and top-ups]
    DSH --> GT[Gate<br/>scan passes, cars inside, check out,<br/>QR to download the gate app]
    DSH --> SL[Slots<br/>live bay map per level, release holds]
    DSH --> BK[All bookings<br/>search, filter, check out]
    DSH --> SET[Settings<br/>rates, grace period, levels and bays,<br/>EV and accessible bays, payment QR]
    GS([Gate staff open ParkFlow Gate]) --> SC[Scan a pass with the camera]
    SC --> CK{Valid pass?}
    CK -- Entry pass --> EN[Car let in · logged · sound + vibration]
    CK -- Exit pass --> XT[Car let out · checked out · overstay if late]
    CK -- Invalid / used / wrong time --> DN[Denied · logged with reason]
    EN & XT & DN --> LOG[Today's gate log<br/>export CSV and share]
```

## Technologies used

Versions are the ones installed and used to build the current release.

### Frontend (website, admin portal, and the code inside every APK)

| Technology | Version | What it does in ParkFlow |
|---|---|---|
| **React** | 19.3 | The whole user interface: every page, form, lot map and the admin dashboard |
| **React DOM** | 19.3 | Draws the React app in the browser and Android WebView; portals for pop-ups |
| **React Router** | 7.18 (`react-router-dom`) | Page addresses (`/book`, `/payment`, `/card`, `/profile`, `/admin`, `/admin/scan`, …), protected routes for customers and admins |
| **Vite** | 7.3 | Dev server with instant reload, production build, separate build modes: `admin` (admin-only app), `demo` (mock backend), `phone` (HTTPS for testing the camera on a phone) |
| **@vitejs/plugin-react** | 5.2 | JSX and fast refresh for React in Vite |
| **@vitejs/plugin-basic-ssl** | 2.1 | Self-signed HTTPS in `phone` mode, so a phone's camera can scan from the dev server |
| **Tailwind CSS** | 4.3 (`@tailwindcss/vite`) | All styling: dark theme, responsive phone/desktop layouts (`max-lg:`, `sm:` …), design tokens in `src/index.css` |
| **Framer Motion** | 12.43 | Animations: page and card transitions, pop-ups (download QR, check-out), toasts |
| **qrcode.react** | 4.2 | Draws QR codes as SVG: entry and exit passes on the entry card, the "scan to download" APK codes |
| **html5-qrcode** | 2.3.8 | Reads QR codes with the camera: the admin portal's gate scanner and the ParkFlow Gate app |
| **Google Fonts** | — | Inter (text), Outfit (headings), JetBrains Mono (codes, plates), Bebas Neue (entry card poster type) |
| **JavaScript (ES modules)** | ES2022+ | App language; plain JS with JSX, no TypeScript |
| **Web APIs** | — | `localStorage` (saved login, demo database), `sessionStorage` (last booking in this tab), Fetch, Clipboard (copy download link), `CustomEvent` (opens the QR pop-up), `matchMedia` (phone vs desktop layout), `os.networkInterfaces` in the Vite config (Wi-Fi address for the QR on localhost) |

### Backend (Supabase)

| Technology | What it does in ParkFlow |
|---|---|
| **Supabase** | Hosted backend: database, logins, file storage and live updates |
| **@supabase/supabase-js** 2.120 | The client library the website and all three apps use to talk to Supabase |
| **PostgreSQL 17** | The database. Tables: `profiles`, `bookings`, `wallet_txns`, `gate_logs`, `settings`, `admin_users` |
| **Row Level Security (RLS)** | Switched on for every table: customers only see their own data; admin-only actions check `is_admin()` |
| **PL/pgSQL functions (RPC)** | Business logic runs in the database so it can't be bypassed: `create_booking`, `get_busy_slots`, `booking_blocks` (no double-booking), `submit_payment`, `pay_booking_with_wallet`, `request_topup`, `admin_review_topup`, `admin_gate_scan`, `admin_gate_exit`, `admin_log_denied`, `admin_checkout`, `overstay_for` (overstay charge), `admin_release_hold`, `expire_holds` (15-minute hold), `get_booking`, `gen_code` (booking/pass codes), `delete_my_account`, `is_admin` |
| **Security-definer functions** | Let a customer or admin do one exact action (for example, check a car out) without wider table access |
| **Triggers** | `on_auth_user_created` → creates the profile for every new account; `bookings_guard_trg` → blocks invalid booking changes; `settings_touch` → updated time; `*_broadcast` triggers → live updates |
| **Supabase Realtime** | Broadcast channel `slots`: when a booking, gate scan, wallet entry or setting changes, every open screen refreshes at once (bay map, admin dashboard, gate app) |
| **Supabase Auth** | Email + password accounts for customers and admins; sessions saved on the device and refreshed automatically, so users stay logged in until they log out. Google sign-in is built but switched off ("coming soon") |
| **Supabase Storage** | Buckets: `payment-qr` (the UPI QR image admins upload), `downloads` (public APK copies), `assets` |
| **Postgres extensions** | `pgcrypto` and `uuid-ossp` (IDs and random codes), `pg_stat_statements`, `supabase_vault` |

### Android apps (3 APKs)

| Technology | Version | What it does |
|---|---|---|
| **Capacitor** | 9.1 (`@capacitor/core`, `@capacitor/android`, `@capacitor/cli`) | Wraps the React web app as a real Android app |
| **@capacitor/app** | 9.0 | Android back button handling in the customer and admin apps |
| **@capacitor/filesystem** | 9.0 | Gate app: saves the day's gate log as a CSV file |
| **@capacitor/share** | 9.0 | Gate app: shares the exported CSV (WhatsApp, email, Drive, …) |
| **@fontsource** fonts | 5.3 | Gate app: Inter, Space Grotesk and JetBrains Mono bundled inside the APK (works offline) |
| **Android SDK** | compile/target SDK 37, minimum SDK 26 (Android 8.0+) | Platform the APKs are built for |
| **Gradle** + **Android Gradle Plugin** | Gradle 9.8, AGP 9.4 | Builds the APKs (`assembleDebug`) |
| **Java (JBR from Android Studio)** | bundled | Runs Gradle |
| **Android Studio** | — | Provides the Android SDK and Java used by the build scripts |
| **PowerShell build scripts** | `build-apk.ps1`, `build-admin-apk.ps1`, `gate-app/build-apk.ps1` | One command builds the web app, syncs it into Android and produces the APK |
| **Device features** | — | Camera (QR scanning), vibration and sound on scan (`navigator.vibrate`, Web Audio), screen kept awake at the gate (Wake Lock API) |

| App | Package ID | Built from |
|---|---|---|
| ParkFlow (customers) | `com.parkflow.app` | `parkease/android` |
| ParkFlow Admin | `com.parkflow.admin` | `parkease/admin-apk` (admin-only build) |
| ParkFlow Gate v1.4 | `com.parkflow.gate` | `gate-app/` |

### Hosting, tools and workflow

| Technology | What it does |
|---|---|
| **Vercel** | Hosts the website (https://smartbay-rho.vercel.app); every push to `main` builds and deploys automatically |
| **vercel.json** | Sends every page address to `index.html` (single-page app) and serves the APKs as Android downloads |
| **GitHub** | Source code: https://github.com/chaaru-hub/SmartBay |
| **Git** | Version control |
| **Node.js + npm** | Runs Vite and the build tools (Node 20.19+ required) |
| **Environment files** | `.env` (Supabase URL and public key), `.env.admin` (admin-only build), `.env.demo` (demo backend) |
| **Mock backend** (`api.mock.js`) | A full fake backend in `localStorage` so every flow can be tried without Supabase (`npm run dev -- --mode demo`) |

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
- Gate tab: a QR to download the ParkFlow Gate scanner app onto the gate phone

**Gate staff** (ParkFlow Gate app)
- Scan entry and exit passes with the phone camera; sound and vibration for allowed/denied
- Today's log of cars in and out, export as CSV and share

**Logins**
- Everyone stays logged in on their phone and browser until they log out, even after closing the app
- A device is logged out automatically only if its account has been deleted
- Google sign-in: coming soon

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
