# Supabase legacy keys: what changed in FarmRegs and what Clint does next

**Short version:** FarmRegs now reads the new Supabase key names. Set them in Vercel and the 500 "Legacy API keys are disabled" errors go away. Nothing has been changed in Vercel or Supabase by this work.

## Code paths that used the old keys

| File and function | Old env name | New env name now read | If missing |
|---|---|---|---|
| lib/supabase.ts `supabaseAdmin` (now `getSupabaseAdmin()`, built on first use) | SUPABASE_SERVICE_ROLE_KEY | SUPABASE_SECRET_KEY | 503 `{ error: "not_configured", missing: [...] }` |
| lib/supabase-server.ts `createSupabaseServer()` | NEXT_PUBLIC_SUPABASE_ANON_KEY | NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | 503 not_configured |
| lib/supabase-browser.ts `createSupabaseBrowser()` | NEXT_PUBLIC_SUPABASE_ANON_KEY | NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | returns null, pages show "not set up yet" |
| middleware.ts `middleware()` | NEXT_PUBLIC_SUPABASE_ANON_KEY | NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | public pages still render; /dashboard and /documents redirect home |
| app/auth/callback/route.ts `GET` | NEXT_PUBLIC_SUPABASE_ANON_KEY | NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (session) and SUPABASE_SECRET_KEY (profile lookup) | redirect to `/?signin=unavailable` |
| Every route under app/api/ that used `supabaseAdmin` (states, markets, signup, dashboard, documents, checklist, pin-market, chat, notify, crons) | SUPABASE_SERVICE_ROLE_KEY | SUPABASE_SECRET_KEY | 503 not_configured |

All reads go through one module, lib/env.ts. It prefers the new names. If only an old name is set it still works and logs one warning that names the variable (never the value). Unit tests: tests/unit/env.test.ts.

## Env names to set in the Vercel project "farmregs"

Each step: **Clint says yes first.** Nothing here has been done.

| Name | Where to get it | Needed for |
|---|---|---|
| NEXT_PUBLIC_SUPABASE_URL | Supabase dashboard, Project Settings, API Keys (project URL) | everything |
| NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | Supabase dashboard, Project Settings, API Keys, "Publishable key" (starts with `sb_publishable_`) | sign-in, session |
| SUPABASE_SECRET_KEY | Supabase dashboard, Project Settings, API Keys, "Secret keys" (starts with `sb_secret_`). Server only. | all data reads and writes |
| CRON_SECRET | make a long random string yourself | the four crons. Without it they refuse to run. |
| OPENAI_API_KEY | OpenAI dashboard | Fairchild chat, change summaries |
| RESEND_API_KEY | Resend dashboard | the digest email button |
| NEXT_PUBLIC_SITE_URL | `https://farmregs.com` | links in emails and Stripe redirects |
| Stripe names | see docs/BILLING.md | billing (Phase 3) |

Steps, in order:
1. Clint says yes first. In Supabase, Project Settings, API Keys: copy the publishable key and create or copy a secret key for FarmRegs. Do not paste them anywhere but Vercel.
2. Clint says yes first. In Vercel project farmregs, Settings, Environment Variables: add the names above for Production (and Preview if you want previews to work).
3. Clint says yes first. Remove NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY from the farmregs Vercel project once the new ones are in.
4. Clint says yes first. Redeploy (a preview first).

## Warning: the Supabase project is shared

Project `rbjyvwfsncoohufrcxmi` is shared with CORA OS and BIF. The legacy keys are already disabled on it, so anything below that still reads the old names and talks to this project is broken in the same way FarmRegs was. Creating a new secret key for FarmRegs does not affect the other apps. Rotating or deleting keys they rely on would.

### Found locally (search on this Mac, 2026-12-15)

Bounded search (60 s per folder) of every folder directly under ~/Desktop/Projects, for the names `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_ANON_KEY` and the string `rbjyvwfsncoohufrcxmi`. Skipped node_modules, .next, .git, dist, build and every `.env*` file except `.env.example`. File paths and names only; no file contents were read or recorded. All folders were reachable (the external drive was mounted); none timed out. 99 folders had no match.

| Folder | Names found | Example files |
|---|---|---|
| cora-os-app-main | SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, project ref | api/_lib/supabase.ts, api/_lib/auth.ts, api/_lib/auth-context.ts, api/[...path].js, docs/sql/*.sql (14 files) |
| cora-os-followups-wt | same as cora-os-app-main | same paths (15 files) |
| ekotwin-desk | SUPABASE_SERVICE_ROLE_KEY, project ref | server/config.ts, server/lib/storage/supabase.ts, client/ravenseye-src/src/core/adapters/bif-source.js, plus copies under .claude/worktrees (23 files) |
| ekotwin-desk-intel | SUPABASE_SERVICE_ROLE_KEY, project ref | server/config.ts, server/lib/storage/supabase.ts, bif-source.js, .env.example (10 files) |
| ekotwin-desk-wt-world-catalogue | SUPABASE_SERVICE_ROLE_KEY, project ref | same pattern as ekotwin-desk-intel (9 files) |
| freshvision-polish-wt | SUPABASE_ANON_KEY | api/inspections.js, api/bridge/ingest.js, .env.example |
| freshvision-standalone | SUPABASE_ANON_KEY | api/inspections.js, api/bridge/ingest.js |
| second-brain-main | NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY | src/server/lib/tts/storage.ts, scripts/import-readwise.ts, .env.example |
| second-brain-ios-wt | same as second-brain-main | same paths |

Notes:
- A name match does not prove the app uses project `rbjyvwfsncoohufrcxmi`; only the folders that also contain the project ref (cora-os-*, ekotwin-desk*) are clearly tied to it. freshvision and second-brain may point at other Supabase projects.
- FarmRegs itself still mentions the old names on purpose: lib/env.ts and middleware.ts (fallback), tests, .env.example (commented out) and these docs.

**Not checked:** anything not on this Mac (GitHub repos that are not cloned here, Vercel projects and their env settings, Supabase edge functions, anything on other machines).
