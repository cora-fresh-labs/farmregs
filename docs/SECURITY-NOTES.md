# Security notes

Found during the Phase 0 code read on 2026-12-15. Status is updated as fixes land.

| # | Where | Problem | Status |
|---|---|---|---|
| 1 | app/api/documents/route.ts POST | Takes `farm_id` from the request body and never checks it belongs to the signed-in user. Any signed-in user could add documents and alerts to another farm. | Fixed in Phase 1: farm id now comes from the signed-in user's own profile; the body value is ignored. |
| 2 | app/api/checklist/route.ts PATCH | Updates a checklist item by `id` only. Any signed-in user could tick or untick another farm's items. | Fixed in Phase 1: the update is scoped to the caller's own farm id. |
| 3 | app/api/signup/route.ts POST | No sign-in needed. If the email already had a profile, the route overwrote that farm's name, state and type. It also trusted `user_id` from the body, so a caller could bind a profile to someone else's account id. | Fixed in Phase 1: `user_id` comes only from the session. An existing profile is updated only when the signed-in user owns that email; otherwise nothing is changed and the farm id is not returned. |
| 4 | lib/cron-helpers.ts verifyCronAuth | Allowed every request when CRON_SECRET was unset (it is unset in production), so the four crons were open to anyone and could spend OpenAI credit and write rows. | Fixed in Phase 1: fails closed (503 when unset, 401 when wrong, constant-time compare). |
| 5 | app/auth/callback/route.ts | `next` query parameter was used as the redirect target without checks (open redirect, e.g. `next=//evil.example`). | Fixed in Phase 1: only same-site paths starting with a single `/` are allowed. |
| 6 | app/api/chat/route.ts | Gated (Pro) answers were sent in full to free users and only blurred in the browser. Client could also send `system` role messages. | Fixed in Phase 1: gated answers are cut to a preview on the server; only `user` and `assistant` roles pass through, messages are length-capped. |
| 7 | app/api/notify/route.ts | Signed-in only and sends only to the caller's own profile email (good). Farm name and other user text went into the email HTML unescaped. | Phase 1: kept owner-only, HTML-escaped all user text, returns 503 not_configured when RESEND_API_KEY is unset. No Bearer route added, because nothing calls it on a schedule. |
| 8 | app/auth/callback/route.ts | Looked up the profile with a string-built `.or(...)` filter through the anon client, so the result depended on row level security. | Fixed in Phase 1: uses two `.eq()` lookups with the server-side client. |
| 9 | dashboard, chat, notify, pin-market (email fallback) | When no profile matched the user id, the routes looked up the profile by email and overwrote its `user_id`, even if it was already linked to a different account. | Fixed in Phase 1: one helper, lib/farm.ts getOwnFarmProfile, links the profile only when `user_id` is empty. A profile already linked to another account is not handed over. Side effect: if someone deletes and re-creates their Supabase account, Clint has to clear `user_id` on their row by hand. |
| 10 | public API error bodies | /api/states and /api/states/[abbr] returned raw database error messages to the browser. | Fixed in Phase 1: generic message to the browser, detail in the server log. |

## Notify route decision

`POST /api/notify` stays signed-in owner only. It reads the farm from the session and sends to that farm's own email, so nobody can make it email another person. No Bearer-secret mode was added because no cron or job calls it. If RESEND_API_KEY is unset it returns 503 not_configured and sends nothing.

## Not changed (noted for later)

- No rate limit on /api/signup, /api/chat or /api/notify. A signed-in user could press "Send compliance digest" many times. Vercel's firewall rate limiting or a small counter table would fix it; left for Clint to decide.
- Row level security on the existing tables was not inspected (no live database access in this run). All server routes use the secret key and scope by the signed-in user's farm id in code.
