-- FarmRegs Pro billing tables.
-- NOT APPLIED. Clint applies this only after his own typed yes.
-- Assumes farm_profiles.id is uuid and farm_profiles.user_id holds auth.users.id
-- (both as used by the app code). Check that before applying.

create table if not exists public.farm_subscriptions (
  farm_id uuid primary key references public.farm_profiles (id) on delete cascade,
  stripe_customer_id text,
  stripe_subscription_id text unique,
  status text,
  price_id text,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now()
);

create index if not exists farm_subscriptions_customer_idx
  on public.farm_subscriptions (stripe_customer_id);

-- One row per Stripe event id, so a retried webhook is applied once.
create table if not exists public.processed_stripe_events (
  event_id text primary key,
  type text not null,
  processed_at timestamptz not null default now()
);

alter table public.farm_subscriptions enable row level security;
alter table public.processed_stripe_events enable row level security;

-- A signed-in owner can read the subscription row of their own farm.
drop policy if exists "owner reads own subscription" on public.farm_subscriptions;
create policy "owner reads own subscription"
  on public.farm_subscriptions
  for select
  to authenticated
  using (
    exists (
      select 1 from public.farm_profiles fp
      where fp.id = farm_subscriptions.farm_id
        and fp.user_id = auth.uid()
    )
  );

-- No insert, update or delete policies: only the service role (which bypasses
-- row level security) writes these tables, from the Stripe webhook.
-- processed_stripe_events has no policies at all, so only the service role can read it.

revoke all on public.processed_stripe_events from anon, authenticated;
revoke insert, update, delete on public.farm_subscriptions from anon, authenticated;
