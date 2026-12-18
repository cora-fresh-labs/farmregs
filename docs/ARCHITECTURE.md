# FarmRegs architecture (as found on 2026-12-15, before the back-online work)

Next.js 16 (App Router, Turbopack), React 19, Tailwind 4, Supabase (Postgres + Auth), OpenAI (Fairchild chat and change summaries), Resend (email digest), d3 + topojson (US map). Hosted on the Vercel project "farmregs".

## Pages

| Path | File | Sign-in needed | Data source |
|---|---|---|---|
| `/` | app/page.tsx | no | Landing, signup form, magic link and Google sign-in (browser Supabase client) |
| `/regulations` | app/regulations/page.tsx | no | `GET /api/states`, d3 map |
| `/regulations/[state]` | app/regulations/[state]/page.tsx | no | `GET /api/states/[abbr]` |
| `/regulations/[state]/[market]` | app/regulations/[state]/[market]/page.tsx | no (pin button only when signed in) | `GET /api/markets/[id]`, `POST /api/profile/pin-market` |
| `/dashboard` | app/dashboard/page.tsx | yes (middleware redirect) | `GET /api/dashboard`, checklist, Fairchild chat widget |
| `/documents` | app/documents/page.tsx | yes (middleware redirect) | `GET /api/dashboard`, `POST /api/documents` |
| `/upgrade` | app/upgrade/page.tsx | no | server-rendered from lib/pricing.ts (Phase 3). Before Phase 3 it showed an old monthly price and a disabled placeholder button |
| `/auth/callback` | app/auth/callback/route.ts | n/a | exchanges the magic link or Google code for a session |

## API routes

| Route | Method | Checks sign-in | Client used | Tables |
|---|---|---|---|---|
| /api/states | GET | no (public) | admin | fr_states |
| /api/states/[abbr] | GET | no (public) | admin | fr_states, fr_markets |
| /api/markets/[id] | GET | no (public) | admin | fr_markets, fr_states |
| /api/signup | POST | **no** | admin | farm_profiles, farm_regulations, farm_alerts |
| /api/dashboard | GET | yes | server + admin | farm_profiles, farm_documents, farm_regulations, farm_alerts, fr_markets, fr_checklist_items |
| /api/documents | POST | yes, but **trusts farm_id from the body** | server + admin | farm_documents, farm_alerts |
| /api/checklist | GET | yes | server + admin | farm_profiles, fr_checklist_items |
| /api/checklist | PATCH | yes, but **updates any item id** | server + admin | fr_checklist_items |
| /api/checklist/generate | POST | yes | server + admin | farm_profiles, fr_markets, fr_checklist_items |
| /api/profile/pin-market | POST | yes | server + admin | fr_markets, farm_profiles, fr_checklist_items |
| /api/chat | POST | yes | server + admin, OpenAI | farm_profiles, farm_documents, farm_alerts, farm_regulations, fr_checklist_items, fr_states, fr_markets, fr_regulation_updates |
| /api/notify | POST | yes (sends only to the signed-in user's own profile email) | server + admin, Resend | farm_profiles, farm_documents, farm_alerts |
| /api/cron/usda-sync | GET | CRON_SECRET, **open when unset** | admin, OpenAI, Federal Register API | fr_regulation_updates, farm_profiles, farm_alerts |
| /api/cron/fda-sync | GET | same | same | fr_regulation_updates |
| /api/cron/epa-sync | GET | same | same | fr_regulation_updates |
| /api/cron/state-sync | GET | same | same | fr_states, fr_regulation_updates, farm_profiles, farm_alerts |

"admin" is the service-role client in lib/supabase.ts (bypasses row level security). "server" is the cookie session client in lib/supabase-server.ts, used only to read the signed-in user.

## Environment variables read by the code (before this work)

| Name | Where |
|---|---|
| NEXT_PUBLIC_SUPABASE_URL | lib/supabase.ts, lib/supabase-server.ts, lib/supabase-browser.ts, middleware.ts, app/auth/callback/route.ts |
| NEXT_PUBLIC_SUPABASE_ANON_KEY (legacy) | lib/supabase-server.ts, lib/supabase-browser.ts, middleware.ts, app/auth/callback/route.ts |
| SUPABASE_SERVICE_ROLE_KEY (legacy) | lib/supabase.ts (throws at import time when missing) |
| OPENAI_API_KEY | app/api/chat/route.ts, lib/cron-helpers.ts |
| RESEND_API_KEY | app/api/notify/route.ts |
| CRON_SECRET | lib/cron-helpers.ts |

## Supabase tables used

farm_profiles, farm_documents, farm_alerts, farm_regulations, fr_states, fr_markets, fr_checklist_items, fr_regulation_updates.

## Crons (vercel.json)

| Path | Schedule (UTC) |
|---|---|
| /api/cron/usda-sync | 06:00 daily |
| /api/cron/fda-sync | 07:00 daily |
| /api/cron/epa-sync | 08:00 daily |
| /api/cron/state-sync | 09:00 Mondays |

## Middleware

middleware.ts runs on every page (not on api/cron, api/states, api/markets). It refreshes the Supabase session cookie and redirects signed-out visitors away from /dashboard and /documents. It built a client with the legacy anon key and non-null assertions, so missing env broke every page.

## Baseline results (Phase 0)

- `npm ci`: passed (Node 26.12.1, npm 11.20.0).
- `npm run build` with no env: **failed** at "Collecting page data": `Error: Missing Supabase environment variables. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.` then `Failed to collect page data for /api/dashboard`.
- `npm run lint`: **4 errors, 2 warnings** (prefer-const x2 in app/api/chat/route.ts, react-hooks/purity in app/dashboard/page.tsx, unescaped apostrophe in app/upgrade/page.tsx; unused vars in app/page.tsx and middleware.ts).
- The US map fetched its shapes from cdn.jsdelivr.net at runtime.
