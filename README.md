# SafarLine (BUSMS) — Front-End Monorepo

Full-featured **Next.js 15 + Turborepo** front-end monorepo for the **SafarLine Intercity Bus Ticket & Operations Management System (BUSMS)**, backed by the Django REST API (`http://127.0.0.1:8000` in local development).

---

## Table of Contents

1. [Tech Stack](#tech-stack)
2. [Monorepo Architecture](#monorepo-architecture)
3. [Authentication, BFF Session & RBAC](#authentication-bff-session--rbac)
4. [App 1: Passenger Portal (`@busms/web` — Port 3000)](#app-1-passenger-portal-busmsweb--port-3000)
5. [App 2: Operations & Staff Console (`@busms/admin` — Port 3001)](#app-2-operations--staff-console-busmsadmin--port-3001)
6. [Shared Workspace Packages](#shared-workspace-packages)
7. [Setup & Development Commands](#setup--development-commands)
8. [Environment Variables](#environment-variables)
9. [Docker Compose & Deployment](#docker-compose--deployment)

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Framework** | Next.js 15 (App Router, SSR, Route Handlers) & React 19 |
| **Monorepo** | Turborepo (`^2.5.4`) + `pnpm` workspaces (`>= 9`, `packageManager: pnpm@12.15.0`) |
| **Language** | TypeScript (`^5.8.3`) |
| **Data Fetching** | TanStack React Query (`^5.81.2`) + typed OpenAPI fetch client |
| **Forms & Validation** | React Hook Form (`^7.58.1`) + Zod (`^3.25.67`) |
| **Styling & Icons** | Tailwind CSS (`^3.4.17`) + `lucide-react` |
| **Internationalization** | `next-intl` (`^4.1.0`) — English (`en`, LTR) & Urdu (`ur`, RTL) |
| **Testing** | Vitest (`^3.2.4`) |

---

## Monorepo Architecture

```text
Bus Ticket Front-End/
├── apps/
│   ├── web/                  # Passenger-facing booking portal (localhost:3000)
│   └── admin/                # Operations, POS, Conductor & Admin console (localhost:3001)
├── packages/
│   ├── api-client/           # OpenAPI types, fetch client, BFF auth handlers & useAuth()
│   ├── config/               # Constants, RBAC guards, API endpoints, Zod schemas, EN/UR i18n
│   └── ui/                   # Shared UI primitives (SeatMap, LockCountdown, PaginationBar, etc.)
├── docker-compose.yml        # Production-like multi-container setup for web + admin
├── turbo.json                # Turborepo task pipeline (build, dev, lint, typecheck, test)
└── package.json              # Root scripts and workspace engine requirements
```

---

## Authentication, BFF Session & RBAC

Both `apps/web` and `apps/admin` use a **Backend-for-Frontend (BFF)** session pattern via Next.js Route Handlers (`/api/session/login`, `/api/session/refresh`, `/api/session/logout`) implemented in [`packages/api-client/src/bff/handlers.ts`](packages/api-client/src/bff/handlers.ts):

1. **HttpOnly Refresh Cookies:** Refresh tokens are stored in `HttpOnly`, `SameSite=Lax` cookies (`busms_web_refresh` / `busms_admin_refresh`, `Secure` when `AUTH_COOKIE_SECURE=true`) rather than `localStorage`.
2. **In-Memory Access Tokens:** `AuthProvider` (`useAuth()`) holds the short-lived JWT access token in memory and silently refreshes it via `/api/session/refresh` before expiry (`getValidAccessToken()`).
3. **Unverified User Enforcement:** During `POST /api/session/login` and `/api/session/refresh`, if Django returns `user.is_verified === false`, the BFF layer immediately revokes the refresh token, triggers `POST /api/auth/resend-otp/`, clears the session cookie, and returns `403 ACCOUNT_NOT_VERIFIED` so the UI redirects the user to `/verify-otp`.
4. **Role-Based Access Control (RBAC):** Configured in [`packages/config/src/constants.ts`](packages/config/src/constants.ts) and enforced by Next.js middleware in `apps/admin`:

| Role | Allowed Admin Routes | Default Landing |
| --- | --- | --- |
| `PASSENGER` | None (web portal only) | `/` (Web) |
| `COUNTER_AGENT` | `/counter-pos`, `/cancellations` | `/counter-pos` |
| `CONDUCTOR` | `/gate-scanner` | `/gate-scanner` |
| `OPERATOR` | `/`, `/fleet`, `/routes`, `/trips`, `/counter-pos`, `/gate-scanner`, `/cancellations`, `/promotions`, `/reports` | `/` |
| `SUPER_ADMIN` | All Operator routes + `/staff` | `/` |

---

## App 1: Passenger Portal (`@busms/web` — Port `3000`)

All passenger routes are locale-prefixed (`/[locale]/...`, supporting `/en` and `/ur` RTL).

### Routes & Modules

| Route | Module | How It Works |
| --- | --- | --- |
| `/[locale]` | **Home & Corridor Search** | Server-rendered landing page with origin/destination/date search form and popular corridors fetched from `/api/search/popular/`. |
| `/[locale]/search` | **Trip Search & Filtering** | Queries `GET /api/search/trips/` with origin, destination, date, bus type, departure window, and sorting; shows live seat availability and dynamic pricing. |
| `/[locale]/trips/[tripId]/seats` | **Interactive Seat Selection & 10-Min Lock** | Renders `<SeatMap />` (2×2, 2×1, 1×1, or double-deck Sleeper). Enforces **Ladies-Only** & **Adjacent-Female** seating guards in real time, locks selected seats via `POST /api/bookings/lock-seats/`, collects passenger details (name, gender, age, CNIC, promo code), and creates a `PENDING` booking (`POST /api/bookings/create/`) with a 10-minute `LockCountdown`. |
| `/[locale]/checkout/[pnr]` | **Checkout & Payment** | Displays fare breakdown (gross, promo discount, tax, service fee, net PKR), live 10-minute `LockCountdown` (auto-hides payment actions and shows hold-expired state when elapsed), and initiates Stripe Checkout or Sandbox Mock payment (`POST /api/payments/initiate/`, `POST /api/payments/confirm-mock/`). |
| `/[locale]/checkout/return` | **Stripe Return Verification** | Verifies Stripe checkout session (`POST /api/payments/verify-stripe-session/`) after redirect and transitions to confirmed booking/e-ticket view. |
| `/[locale]/account` | **Passenger Portal** | Authenticated hub with **My Bookings** (pagination, live hold countdowns, auto-expiry refresh, e-ticket QR & PDF download, payment receipts, self-service cancellation), **Profile Management**, **Saved Passengers** CRUD, and **Account Deletion**. |
| `/[locale]/login`, `/register`, `/verify-otp`, `/forgot-password` | **Authentication & OTP Flows** | Phone/email login, passenger registration with field-level error surfacing, 6-digit OTP verification with cooldown resend (`POST /api/auth/resend-otp/`), and OTP-based password reset. Unverified logins auto-redirect to `/verify-otp?resent=1`. |
| `/[locale]/routes`, `/routes/[slug]`, `/terminals` | **SEO Route & Terminal Directories** | Server-rendered directories of active bus routes, intermediate stops, corridor details, and terminal locations. |
| `/[locale]/faq`, `/contact`, `/terms` | **Support & Legal Pages** | Static localized information pages. |

---

## App 2: Operations & Staff Console (`@busms/admin` — Port `3001`)

All admin routes are locale-prefixed (`/[locale]/...`) and protected by RBAC middleware.

### Routes & Modules

| Route | Module | How It Works |
| --- | --- | --- |
| `/[locale]` | **Operations KPI Overview** | Dashboard summarizing fleet/trip activity, booking revenue, and quick links to operational modules (`OPERATOR` & `SUPER_ADMIN`). |
| `/[locale]/fleet` | **Fleet & Seat Layout Studio** | Three-tab workspace: **Buses & Layouts** (CRUD coaches + visual seat matrix generator for `2x2`, `2x1`, `1x1`, `sleeper_2x1`, plus per-seat ladies-only/active toggles), **Drivers** (CRUD driver profiles & licenses), and **Conductors** (CRUD conductors with optional `email` & `password` to atomically provision a verified `CONDUCTOR` login account with no OTP required). |
| `/[locale]/routes` | **Terminals & Corridor Builder** | Manage physical bus terminals (city, address, coordinates) and build multi-stop routes with ordered stop offsets and distances (`update-stops`). |
| `/[locale]/trips` | **Trip Scheduler & Seat Blocking** | Schedule trips (route, bus, driver, conductor, departure/arrival, base fare) with backend overlap validation, manage fare rules, and inspect live trip seat maps to block/unblock VIP or staff seats (`block-seat` / `unblock-seat`). |
| `/[locale]/counter-pos` | **Counter POS (Walk-In Ticketing)** | Dedicated point-of-sale flow for Counter Agents & Operators to search trips, select seats on `<SeatMap />`, apply promo codes, issue walk-in bookings (`POST /api/bookings/counter/`) with Cash/Card/POS, and print/download tickets immediately. |
| `/[locale]/gate-scanner` | **Conductor Gate Scanner & Manifest** | Live trip manifest (`GET /api/tickets/manifest/{tripId}/`), QR ticket validation (`POST /api/tickets/validate-qr/`), and passenger boarding confirmation (`POST /api/tickets/board/`). |
| `/[locale]/cancellations` | **Cancellations, Refunds & Overrides** | Preview refund eligibility against active refund policy tiers, execute partial/full booking cancellations (`POST /api/cancellations/cancel/`), or cancel an entire trip with 100% refunds (`POST /api/cancellations/cancel-trip/`). |
| `/[locale]/promotions` | **Promotions & Dynamic Yield Pricing** | Create/edit promo codes (percentage/flat discounts, validity windows, usage caps) and dynamic pricing rules (`POST /api/pricing/rules/`). |
| `/[locale]/reports` | **BI Reports & Exports** | Operational analytics for revenue, occupancy, and route performance with CSV/Excel export support. |
| `/[locale]/staff` | **Staff & Role Management** | Provision **Counter Agents** (`POST /api/auth/register/`), provision **Verified Conductors (No OTP)** (`POST /api/fleet/conductors/`), and browse the **Active Staff Directory** (`GET /api/accounts/staff/`) with live search, role filter, and active/inactive filter (`SUPER_ADMIN`). |
| `/[locale]/login` | **Staff Sign-In** | BFF login restricted to `ADMIN_PORTAL_ROLES`; redirects each staff role to its default landing route. |

---

## Shared Workspace Packages

### 1. `@busms/api-client` (`packages/api-client`)
- **`generated/schema.d.ts`**: OpenAPI TypeScript definitions generated from the Django backend (`pnpm codegen:api`).
- **`client.ts`**: Typed fetch wrapper (`apiFetch`, `ApiException`, `normalizePaginated`) with consistent error extraction and pagination normalization.
- **`bff/handlers.ts`**: Next.js Route Handler implementations for `handleBffLogin`, `handleBffRefresh`, and `handleBffLogout` (enforces `is_verified` and manages `HttpOnly` refresh cookies).
- **`auth/context.tsx` & `auth/jwt.ts`**: `AuthProvider`, `useAuth()`, and client-side JWT expiry decoding.
- **`query-provider.tsx`**: Shared TanStack Query client provider.

### 2. `@busms/config` (`packages/config`)
- **`endpoints.ts`**: Centralized `API_ENDPOINTS` registry (`BFF`, `AUTH`, `ACCOUNTS`, `SEARCH`, `ROUTES`, `FLEET`, `TRIPS`, `BOOKINGS`, `PAYMENTS`, `TICKETS`, `CANCELLATIONS`, `PROMOTIONS`, `PRICING`, `REPORTS`).
- **`constants.ts`**: `LOCALES`, `RTL_LOCALES`, `UserRole`, `ROLE_ALLOWED_PREFIXES`, `canRoleAccessAdminPath()`, `getDefaultRouteForRole()`, booking/seat/bus enums.
- **`schemas.ts`**: Shared Zod validation schemas (login, registration, OTP, passenger details, etc.).
- **`i18n/`**: `en.json` and `ur.json` translation catalogs.
- **`tailwind-preset.ts`**: Shared Tailwind design tokens.

### 3. `@busms/ui` (`packages/ui`)
- **`SeatMap`**: Interactive multi-deck coach seat selector with gender & adjacent-female guard support, tooltip/legend states, and block/available indicators.
- **`LockCountdown`**: Live `MM:SS` countdown timer with `onExpire` callback for 10-minute seat holds.
- **`PaginationBar`**: Accessible pagination controls with page size selector.
- **Primitives**: `Alert`, `Badge`, `StatusBadge`, `Button`, `Card`, `Input`, `Label`, `Skeleton`, and `formatCurrencyPkr`.

---

## Setup & Development Commands

### Prerequisites
- **Node.js** `>= 20.0.0`
- **pnpm** `>= 9.0.0` (repo uses `pnpm@12.15.0`)
- Running **Django backend** at `http://127.0.0.1:8000`

### Commands

```bash
# 1. Install all workspace dependencies
pnpm install

# 2. Configure environment variables
cp .env.example .env.local

# 3. Run both apps in development (web: 3000, admin: 3001)
pnpm dev

# 4. Run typecheck across all 5 packages
pnpm typecheck

# 5. Run unit tests (Vitest) across all 5 packages
pnpm test

# 6. Run production build for all apps
pnpm build

# 7. Regenerate OpenAPI TypeScript types from Django schema
pnpm codegen:api
```

> **Windows / Concurrent Dev Note:** When running a verification `next build` while `pnpm dev` is already running, isolate the output directory so `.next` caches do not collide:
> ```powershell
> $env:NEXT_DIST_DIR = ".next-verify"; pnpm build
> ```

---

## Environment Variables

Configure `.env.local` (see [`.env.example`](.env.example)):

| Variable | Description | Default (Local) |
| --- | --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | Public Django API origin used by browser requests | `http://127.0.0.1:8000` |
| `INTERNAL_API_BASE_URL` | Server-side / BFF Django API origin | `http://127.0.0.1:8000` |
| `NEXT_PUBLIC_WEB_URL` | Passenger portal origin | `http://localhost:3000` |
| `NEXT_PUBLIC_ADMIN_URL` | Admin console origin | `http://localhost:3001` |
| `AUTH_COOKIE_SECURE` | Set `true` in HTTPS production environments | `false` |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Optional Stripe publishable key for card payments | — |

---

## Docker Compose & Deployment

### Local Docker Compose

```bash
docker compose up --build
```
- **Passenger Web:** `http://localhost:3000`
- **Operations Admin:** `http://localhost:3001`

### Deploying to Vercel (Monorepo)
1. Connect this GitHub repository to Vercel and create **two projects** from the same repo:
   - **Web (`@busms/web`):** Root Directory = `apps/web`
   - **Admin (`@busms/admin`):** Root Directory = `apps/admin`
2. Set all environment variables above in each Vercel project (with `AUTH_COOKIE_SECURE=true` and your live HTTPS Django API URL).
3. **Branch Strategy:**
   - `main` → Production deployment
   - `dev` → Active development & Vercel Preview deployments
