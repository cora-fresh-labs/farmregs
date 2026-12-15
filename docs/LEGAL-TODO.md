# Legal to-do

**The privacy policy at /privacy (app/privacy/page.tsx) is a plain-language draft written from what the code does on 15 December 2026. A lawyer should review it before FarmRegs relies on it. Terms of Service are not written yet.**

## Open items

1. Lawyer review of /privacy. It names no company, address, registration number or governing law, because none was given. Add them once confirmed.
2. Terms of Service: not written. Nothing links to terms today.
3. Contact: set `NEXT_PUBLIC_CONTACT_EMAIL` so the privacy page shows where to send questions and deletion requests. Until then the page says "Contact FarmRegs to ask", with no address.
4. Deletion: there is no self-serve delete button. Requests are handled by hand: delete the farm_profiles row (farm_documents, farm_alerts, fr_checklist_items and farm_subscriptions rows for that farm), then the Supabase Auth user. Consider a delete-account route.
5. Australian users: the page does not address the Australian Privacy Principles specifically. Ask the lawyer whether it needs to.
6. Stripe: once Pro is live, check that the checkout and portal wording (cancel any time) matches the Stripe settings.
7. Data in OpenAI requests: Fairchild sends farm details and questions to OpenAI. Check the OpenAI account's data retention settings and say so on the page if needed.

## Checked against the code

- Signup stores: email, name, farm name, state, farm type, acreage, country (app/api/signup/route.ts).
- Documents store details only, no files (app/api/documents/route.ts).
- Chat questions are sent to OpenAI and not saved (app/api/chat/route.ts has no insert).
- No analytics or advertising scripts in the app or package.json.
- No code sends user data to anyone except the processors listed on the page.
