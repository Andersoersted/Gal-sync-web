create extension if not exists pgcrypto;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'schema_owner') then
    create role schema_owner;
  end if;

  if not exists (select 1 from pg_roles where rolname = 'app_runtime') then
    create role app_runtime;
  end if;

  if not exists (select 1 from pg_roles where rolname = 'worker_runtime') then
    create role worker_runtime;
  end if;

  if not exists (select 1 from pg_roles where rolname = 'ops_runtime') then
    create role ops_runtime;
  end if;
end
$$;

set role schema_owner;

create schema if not exists app;
create schema if not exists audit;

create table if not exists app.portal_users (
  user_id uuid primary key default gen_random_uuid(),
  public_id text not null unique,
  email text not null unique,
  display_name text,
  microsoft_oid text not null unique,
  avatar_url text,
  created_at timestamptz not null default now(),
  last_login_at timestamptz
);

create table if not exists app.tenants (
  tenant_id uuid primary key default gen_random_uuid(),
  public_id text not null unique,
  display_name text not null,
  slug text not null unique,
  allowed_domain text unique,
  microsoft_tenant_id text unique,
  plan text not null check (plan in ('free', 'paid')),
  created_at timestamptz not null default now()
);

create table if not exists app.tenant_memberships (
  membership_id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references app.tenants(tenant_id) on delete cascade,
  user_id uuid not null references app.portal_users(user_id) on delete cascade,
  role text not null check (role in ('owner', 'admin', 'viewer')),
  created_at timestamptz not null default now(),
  unique (tenant_id, user_id)
);

create table if not exists app.tenant_settings (
  tenant_settings_id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null unique references app.tenants(tenant_id) on delete cascade,
  sync_photos boolean not null default true,
  remove_contacts_on_logout boolean not null default false,
  sync_frequency_minutes integer not null default 60,
  login_required boolean not null default true,
  export_allowed boolean not null default false,
  maximum_synced_contacts integer not null default 13,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists app.billing_subscriptions (
  billing_subscription_id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null unique references app.tenants(tenant_id) on delete cascade,
  stripe_customer_id text,
  stripe_subscription_id text,
  plan text not null check (plan in ('free', 'paid')),
  status text not null check (status in ('trialing', 'active', 'past_due', 'canceled', 'not_configured')),
  contact_limit integer not null default 13,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists app.sync_states (
  sync_state_id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null unique references app.tenants(tenant_id) on delete cascade,
  provider text not null,
  users_delta_link text,
  org_contacts_delta_link text,
  last_sync_status text not null check (last_sync_status in ('idle', 'running', 'success', 'error')),
  last_sync_at timestamptz,
  last_sync_error text,
  sync_requested_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists app.gal_contacts (
  contact_id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references app.tenants(tenant_id) on delete cascade,
  external_id text not null,
  source text not null check (source in ('user', 'orgContact')),
  etag text,
  display_name text not null,
  first_name text,
  last_name text,
  mobile_phone text,
  business_phone text,
  company_name text,
  department text,
  job_title text,
  email text,
  photo_etag text,
  photo_base64 text,
  photo_content_type text,
  photo_path text,
  is_deleted boolean not null default false,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, source, external_id)
);

create table if not exists app.carddav_principals (
  principal_id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references app.tenants(tenant_id) on delete cascade,
  public_id text not null unique,
  email text not null,
  display_name text,
  username text not null unique,
  principal_path text not null unique,
  addressbook_path text not null unique,
  status text not null check (status in ('active', 'disabled')),
  last_rotated_at timestamptz,
  created_at timestamptz not null default now(),
  unique (tenant_id, email)
);

create table if not exists app.carddav_credentials (
  credential_id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references app.tenants(tenant_id) on delete cascade,
  principal_id uuid not null references app.carddav_principals(principal_id) on delete cascade,
  password_hash text not null,
  hash_algorithm text not null default 'argon2id',
  issued_at timestamptz not null default now(),
  revoked_at timestamptz
);

create unique index if not exists carddav_credentials_one_active
  on app.carddav_credentials (principal_id)
  where revoked_at is null;

create table if not exists app.customer_audit_logs (
  audit_log_id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references app.tenants(tenant_id) on delete cascade,
  actor_user_id uuid not null references app.portal_users(user_id) on delete cascade,
  action text not null,
  entity_type text not null,
  entity_public_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists audit.ops_audit_logs (
  ops_audit_log_id uuid primary key default gen_random_uuid(),
  tenant_id uuid references app.tenants(tenant_id) on delete set null,
  actor_user_id uuid not null references app.portal_users(user_id) on delete restrict,
  action text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create or replace function app.current_tenant_id()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('app.tenant_id', true), '')::uuid
$$;

create or replace function app.current_user_id()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;

create or replace function app.is_tenant_member(check_tenant_id uuid, check_user_id uuid default app.current_user_id())
returns boolean
language sql
stable
security definer
set search_path = app, public, pg_temp
as $$
  select exists (
    select 1
    from app.tenant_memberships memberships
    where memberships.tenant_id = check_tenant_id
      and memberships.user_id = check_user_id
  )
$$;

create or replace function app.is_tenant_admin(check_tenant_id uuid, check_user_id uuid default app.current_user_id())
returns boolean
language sql
stable
security definer
set search_path = app, public, pg_temp
as $$
  select exists (
    select 1
    from app.tenant_memberships memberships
    where memberships.tenant_id = check_tenant_id
      and memberships.user_id = check_user_id
      and memberships.role in ('owner', 'admin')
  )
$$;

create or replace function app.bootstrap_tenant(
  p_user_id uuid,
  p_display_name text,
  p_slug text,
  p_public_id text,
  p_allowed_domain text,
  p_microsoft_tenant_id text
)
returns table(tenant_id uuid)
language plpgsql
security definer
set search_path = app, public, pg_temp
as $$
declare
  created_tenant_id uuid := gen_random_uuid();
begin
  insert into app.tenants (
    tenant_id,
    public_id,
    display_name,
    slug,
    allowed_domain,
    microsoft_tenant_id,
    plan
  )
  values (
    created_tenant_id,
    p_public_id,
    p_display_name,
    p_slug,
    lower(p_allowed_domain),
    p_microsoft_tenant_id,
    'free'
  );

  insert into app.tenant_settings (
    tenant_settings_id,
    tenant_id,
    sync_photos,
    remove_contacts_on_logout,
    sync_frequency_minutes,
    login_required,
    export_allowed,
    maximum_synced_contacts
  )
  values (
    gen_random_uuid(),
    created_tenant_id,
    true,
    false,
    60,
    true,
    false,
    13
  );

  insert into app.billing_subscriptions (
    billing_subscription_id,
    tenant_id,
    plan,
    status,
    contact_limit
  )
  values (
    gen_random_uuid(),
    created_tenant_id,
    'free',
    'trialing',
    13
  );

  insert into app.sync_states (
    sync_state_id,
    tenant_id,
    provider,
    last_sync_status
  )
  values (
    gen_random_uuid(),
    created_tenant_id,
    'microsoft',
    'idle'
  );

  insert into app.tenant_memberships (
    membership_id,
    tenant_id,
    user_id,
    role
  )
  values (
    gen_random_uuid(),
    created_tenant_id,
    p_user_id,
    'owner'
  );

  return query select created_tenant_id;
end
$$;

create or replace function app.list_memberships_for_user(p_user_id uuid)
returns table(
  tenant_id uuid,
  tenant_public_id text,
  tenant_name text,
  tenant_slug text,
  allowed_domain text,
  microsoft_tenant_id text,
  role text,
  plan text
)
language sql
stable
security definer
set search_path = app, public, pg_temp
as $$
  select
    memberships.tenant_id,
    tenants.public_id as tenant_public_id,
    tenants.display_name as tenant_name,
    tenants.slug as tenant_slug,
    tenants.allowed_domain,
    tenants.microsoft_tenant_id,
    memberships.role,
    tenants.plan
  from app.tenant_memberships memberships
  join app.tenants tenants on tenants.tenant_id = memberships.tenant_id
  where memberships.user_id = p_user_id
  order by tenants.display_name asc
$$;

create or replace function app.carddav_auth_lookup(p_username text)
returns table(
  tenant_id uuid,
  principal_id uuid,
  principal_path text,
  addressbook_path text,
  status text,
  password_hash text
)
language sql
stable
security definer
set search_path = app, public, pg_temp
as $$
  select
    principals.tenant_id,
    principals.principal_id,
    principals.principal_path,
    principals.addressbook_path,
    principals.status,
    credentials.password_hash
  from app.carddav_principals principals
  join app.carddav_credentials credentials on credentials.principal_id = principals.principal_id
  where principals.username = lower(p_username)
    and principals.status = 'active'
    and credentials.revoked_at is null
  order by credentials.issued_at desc
  limit 1
$$;

create or replace function app.list_syncable_tenants()
returns table(
  tenant_id uuid,
  slug text,
  microsoft_tenant_id text,
  sync_photos boolean,
  contact_limit integer,
  users_delta_link text,
  org_contacts_delta_link text,
  sync_requested_at timestamptz
)
language sql
stable
security definer
set search_path = app, public, pg_temp
as $$
  select
    tenants.tenant_id,
    tenants.slug,
    tenants.microsoft_tenant_id,
    settings.sync_photos,
    coalesce(billing.contact_limit, 13) as contact_limit,
    sync_states.users_delta_link,
    sync_states.org_contacts_delta_link,
    sync_states.sync_requested_at
  from app.tenants tenants
  join app.sync_states sync_states on sync_states.tenant_id = tenants.tenant_id
  join app.tenant_settings settings on settings.tenant_id = tenants.tenant_id
  left join app.billing_subscriptions billing on billing.tenant_id = tenants.tenant_id
  where settings.login_required = true
$$;

alter function app.is_tenant_member(uuid, uuid) owner to ops_runtime;
alter function app.is_tenant_admin(uuid, uuid) owner to ops_runtime;
alter function app.bootstrap_tenant(uuid, text, text, text, text, text) owner to ops_runtime;
alter function app.list_memberships_for_user(uuid) owner to ops_runtime;
alter function app.carddav_auth_lookup(text) owner to ops_runtime;
alter function app.list_syncable_tenants() owner to ops_runtime;

revoke all on function app.is_tenant_member(uuid, uuid) from public;
revoke all on function app.is_tenant_admin(uuid, uuid) from public;
revoke all on function app.bootstrap_tenant(uuid, text, text, text, text, text) from public;
revoke all on function app.list_memberships_for_user(uuid) from public;
revoke all on function app.carddav_auth_lookup(text) from public;
revoke all on function app.list_syncable_tenants() from public;

grant execute on function app.current_tenant_id() to app_runtime, worker_runtime, ops_runtime;
grant execute on function app.current_user_id() to app_runtime, worker_runtime, ops_runtime;
grant execute on function app.is_tenant_member(uuid, uuid) to app_runtime, worker_runtime, ops_runtime;
grant execute on function app.is_tenant_admin(uuid, uuid) to app_runtime, worker_runtime, ops_runtime;
grant execute on function app.bootstrap_tenant(uuid, text, text, text, text, text) to app_runtime, ops_runtime;
grant execute on function app.list_memberships_for_user(uuid) to app_runtime, ops_runtime;
grant execute on function app.carddav_auth_lookup(text) to app_runtime, ops_runtime;
grant execute on function app.list_syncable_tenants() to worker_runtime, ops_runtime;

alter table app.tenants enable row level security;
alter table app.tenants force row level security;
alter table app.tenant_memberships enable row level security;
alter table app.tenant_memberships force row level security;
alter table app.tenant_settings enable row level security;
alter table app.tenant_settings force row level security;
alter table app.billing_subscriptions enable row level security;
alter table app.billing_subscriptions force row level security;
alter table app.sync_states enable row level security;
alter table app.sync_states force row level security;
alter table app.gal_contacts enable row level security;
alter table app.gal_contacts force row level security;
alter table app.carddav_principals enable row level security;
alter table app.carddav_principals force row level security;
alter table app.carddav_credentials enable row level security;
alter table app.carddav_credentials force row level security;
alter table app.customer_audit_logs enable row level security;
alter table app.customer_audit_logs force row level security;

drop policy if exists tenant_policy_tenants on app.tenants;
create policy tenant_policy_tenants on app.tenants
  using (
    (tenant_id = app.current_tenant_id() and app.is_tenant_member(tenant_id))
    or (current_user = 'worker_runtime' and tenant_id = app.current_tenant_id())
    or current_user = 'ops_runtime'
  )
  with check (
    (tenant_id = app.current_tenant_id() and app.is_tenant_admin(tenant_id))
    or (current_user = 'worker_runtime' and tenant_id = app.current_tenant_id())
    or current_user = 'ops_runtime'
  );

drop policy if exists tenant_policy_memberships on app.tenant_memberships;
create policy tenant_policy_memberships on app.tenant_memberships
  using (
    (tenant_id = app.current_tenant_id() and app.is_tenant_member(tenant_id))
    or (current_user = 'worker_runtime' and tenant_id = app.current_tenant_id())
    or current_user = 'ops_runtime'
  )
  with check (
    (tenant_id = app.current_tenant_id() and app.is_tenant_admin(tenant_id))
    or (current_user = 'worker_runtime' and tenant_id = app.current_tenant_id())
    or current_user = 'ops_runtime'
  );

drop policy if exists tenant_policy_settings on app.tenant_settings;
create policy tenant_policy_settings on app.tenant_settings
  using (
    (tenant_id = app.current_tenant_id() and app.is_tenant_member(tenant_id))
    or (current_user = 'worker_runtime' and tenant_id = app.current_tenant_id())
    or current_user = 'ops_runtime'
  )
  with check (
    (tenant_id = app.current_tenant_id() and app.is_tenant_admin(tenant_id))
    or (current_user = 'worker_runtime' and tenant_id = app.current_tenant_id())
    or current_user = 'ops_runtime'
  );

drop policy if exists tenant_policy_billing on app.billing_subscriptions;
create policy tenant_policy_billing on app.billing_subscriptions
  using (
    (tenant_id = app.current_tenant_id() and app.is_tenant_member(tenant_id))
    or (current_user = 'worker_runtime' and tenant_id = app.current_tenant_id())
    or current_user = 'ops_runtime'
  )
  with check (
    (tenant_id = app.current_tenant_id() and app.is_tenant_admin(tenant_id))
    or (current_user = 'worker_runtime' and tenant_id = app.current_tenant_id())
    or current_user = 'ops_runtime'
  );

drop policy if exists tenant_policy_sync on app.sync_states;
create policy tenant_policy_sync on app.sync_states
  using (
    (tenant_id = app.current_tenant_id() and app.is_tenant_member(tenant_id))
    or (current_user = 'worker_runtime' and tenant_id = app.current_tenant_id())
    or current_user = 'ops_runtime'
  )
  with check (
    (tenant_id = app.current_tenant_id() and app.is_tenant_admin(tenant_id))
    or (current_user = 'worker_runtime' and tenant_id = app.current_tenant_id())
    or current_user = 'ops_runtime'
  );

drop policy if exists tenant_policy_contacts on app.gal_contacts;
create policy tenant_policy_contacts on app.gal_contacts
  using (
    (tenant_id = app.current_tenant_id() and app.is_tenant_member(tenant_id))
    or (current_user = 'worker_runtime' and tenant_id = app.current_tenant_id())
    or current_user = 'ops_runtime'
  )
  with check (
    (tenant_id = app.current_tenant_id() and app.is_tenant_admin(tenant_id))
    or (current_user = 'worker_runtime' and tenant_id = app.current_tenant_id())
    or current_user = 'ops_runtime'
  );

drop policy if exists tenant_policy_principals on app.carddav_principals;
create policy tenant_policy_principals on app.carddav_principals
  using (
    (tenant_id = app.current_tenant_id() and app.is_tenant_member(tenant_id))
    or (current_user = 'worker_runtime' and tenant_id = app.current_tenant_id())
    or current_user = 'ops_runtime'
  )
  with check (
    (tenant_id = app.current_tenant_id() and app.is_tenant_admin(tenant_id))
    or (current_user = 'worker_runtime' and tenant_id = app.current_tenant_id())
    or current_user = 'ops_runtime'
  );

drop policy if exists tenant_policy_credentials on app.carddav_credentials;
create policy tenant_policy_credentials on app.carddav_credentials
  using (
    (tenant_id = app.current_tenant_id() and app.is_tenant_member(tenant_id))
    or (current_user = 'worker_runtime' and tenant_id = app.current_tenant_id())
    or current_user = 'ops_runtime'
  )
  with check (
    (tenant_id = app.current_tenant_id() and app.is_tenant_admin(tenant_id))
    or (current_user = 'worker_runtime' and tenant_id = app.current_tenant_id())
    or current_user = 'ops_runtime'
  );

drop policy if exists tenant_policy_customer_audit on app.customer_audit_logs;
create policy tenant_policy_customer_audit on app.customer_audit_logs
  using (
    (tenant_id = app.current_tenant_id() and app.is_tenant_member(tenant_id))
    or (current_user = 'worker_runtime' and tenant_id = app.current_tenant_id())
    or current_user = 'ops_runtime'
  )
  with check (
    (tenant_id = app.current_tenant_id() and app.is_tenant_admin(tenant_id))
    or (current_user = 'worker_runtime' and tenant_id = app.current_tenant_id())
    or current_user = 'ops_runtime'
  );

grant usage on schema app, audit to app_runtime, worker_runtime, ops_runtime;
grant select, insert, update, delete on all tables in schema app to app_runtime, worker_runtime, ops_runtime;
grant select, insert, update on all tables in schema audit to ops_runtime;

alter default privileges in schema app
  grant select, insert, update, delete on tables to app_runtime, worker_runtime, ops_runtime;

alter default privileges in schema audit
  grant select, insert, update on tables to ops_runtime;

reset role;
