import type { Sql } from "postgres";

import { makePublicId, slugify } from "./utils";
import type {
  CardDavPrincipal,
  DashboardSnapshot,
  PortalUser,
  TenantMembership,
  TenantRole,
} from "./types";

type Tx = any;

export type PortalIdentity = {
  email: string;
  displayName?: string | null;
  microsoftOid: string;
  avatarUrl?: string | null;
};

export async function upsertPortalUser(sql: Sql | Tx, identity: PortalIdentity): Promise<PortalUser> {
  const publicId = makePublicId("usr");
  const rows = await sql<PortalUser[]>`
    insert into app.portal_users (
      user_id,
      public_id,
      email,
      display_name,
      microsoft_oid,
      avatar_url,
      last_login_at
    )
    values (
      gen_random_uuid(),
      ${publicId},
      ${identity.email.toLowerCase()},
      ${identity.displayName ?? null},
      ${identity.microsoftOid},
      ${identity.avatarUrl ?? null},
      now()
    )
    on conflict (microsoft_oid)
    do update set
      email = excluded.email,
      display_name = excluded.display_name,
      avatar_url = excluded.avatar_url,
      last_login_at = now()
    returning
      user_id as "userId",
      public_id as "publicId",
      email,
      display_name as "displayName",
      microsoft_oid as "microsoftOid",
      avatar_url as "avatarUrl",
      last_login_at as "lastLoginAt"
  `;

  return rows[0]!;
}

export async function getPortalUserByPublicId(sql: Sql | Tx, publicId: string): Promise<PortalUser | null> {
  const rows = await sql<PortalUser[]>`
    select
      user_id as "userId",
      public_id as "publicId",
      email,
      display_name as "displayName",
      microsoft_oid as "microsoftOid",
      avatar_url as "avatarUrl",
      last_login_at as "lastLoginAt"
    from app.portal_users
    where public_id = ${publicId}
    limit 1
  `;

  return rows[0] ?? null;
}

export async function listMembershipsForUser(
  sql: Sql | Tx,
  userId: string,
): Promise<TenantMembership[]> {
  return sql<TenantMembership[]>`
    select
      tenant_id as "tenantId",
      tenant_public_id as "tenantPublicId",
      tenant_name as "tenantName",
      tenant_slug as "tenantSlug",
      allowed_domain as "allowedDomain",
      microsoft_tenant_id as "microsoftTenantId",
      role,
      plan
    from app.list_memberships_for_user(${userId}::uuid)
  `;
}

export async function bootstrapTenant(
  tx: Sql | Tx,
  input: {
    userId: string;
    displayName: string;
    allowedDomain?: string | null;
    microsoftTenantId?: string | null;
  },
): Promise<TenantMembership> {
  const baseSlug = slugify(input.displayName);
  const slug = baseSlug || `tenant-${crypto.randomUUID().slice(0, 8)}`;
  const publicId = makePublicId("ten");

  const tenantRows = await tx<{ tenantId: string }[]>`
    select tenant_id as "tenantId"
    from app.bootstrap_tenant(
      ${input.userId}::uuid,
      ${input.displayName},
      ${slug},
      ${publicId},
      ${input.allowedDomain?.toLowerCase() ?? null},
      ${input.microsoftTenantId ?? null}
    )
  `;

  const tenantId = tenantRows[0]!.tenantId;

  const memberships = await listMembershipsForUser(tx, input.userId);
  return memberships.find((membership) => membership.tenantId === tenantId)!;
}

export async function listSyncableTenants(sql: Sql | Tx): Promise<
  {
    tenantId: string;
    slug: string;
    microsoftTenantId: string | null;
    syncPhotos: boolean;
    contactLimit: number;
    usersDeltaLink: string | null;
    orgContactsDeltaLink: string | null;
    syncRequestedAt: string | null;
  }[]
> {
  return sql<
    {
      tenantId: string;
      slug: string;
      microsoftTenantId: string | null;
      syncPhotos: boolean;
      contactLimit: number;
      usersDeltaLink: string | null;
      orgContactsDeltaLink: string | null;
      syncRequestedAt: string | null;
    }[]
  >`
    select
      tenant_id as "tenantId",
      slug,
      microsoft_tenant_id as "microsoftTenantId",
      sync_photos as "syncPhotos",
      contact_limit as "contactLimit",
      users_delta_link as "usersDeltaLink",
      org_contacts_delta_link as "orgContactsDeltaLink",
      sync_requested_at as "syncRequestedAt"
    from app.list_syncable_tenants()
  `;
}

export async function getDashboardSnapshot(
  sql: Sql | Tx,
  tenantId: string,
): Promise<DashboardSnapshot | null> {
  const rows = await sql<DashboardSnapshot[]>`
    select
      json_build_object(
        'tenantId', t.tenant_id,
        'publicId', t.public_id,
        'name', t.display_name,
        'slug', t.slug,
        'plan', t.plan,
        'allowedDomain', t.allowed_domain,
        'microsoftTenantId', t.microsoft_tenant_id
      ) as tenant,
      json_build_object(
        'lastSyncAt', s.last_sync_at,
        'lastSyncStatus', s.last_sync_status,
        'lastSyncError', s.last_sync_error
      ) as sync,
      json_build_object(
        'principalCount', coalesce(p.principal_count, 0),
        'activeContactCount', coalesce(c.contact_count, 0),
        'contactLimit', coalesce(b.contact_limit, 13)
      ) as metrics
    from app.tenants t
    left join app.sync_states s on s.tenant_id = t.tenant_id
    left join app.billing_subscriptions b on b.tenant_id = t.tenant_id
    left join lateral (
      select count(*)::int as principal_count
      from app.carddav_principals cp
      where cp.tenant_id = t.tenant_id
        and cp.status = 'active'
    ) p on true
    left join lateral (
      select count(*)::int as contact_count
      from app.gal_contacts gc
      where gc.tenant_id = t.tenant_id
        and gc.is_deleted = false
    ) c on true
    where t.tenant_id = ${tenantId}
    limit 1
  `;

  return rows[0] ?? null;
}

export async function listOpsTenantSummaries(sql: Sql | Tx) {
  return sql<
    {
      tenantId: string;
      publicId: string;
      displayName: string;
      slug: string;
      plan: string;
      status: string;
      contactLimit: number;
      lastSyncStatus: string;
      lastSyncAt: string | null;
      principalCount: number;
    }[]
  >`
    select
      t.tenant_id as "tenantId",
      t.public_id as "publicId",
      t.display_name as "displayName",
      t.slug,
      b.plan,
      b.status,
      b.contact_limit as "contactLimit",
      s.last_sync_status as "lastSyncStatus",
      s.last_sync_at as "lastSyncAt",
      coalesce(p.principal_count, 0) as "principalCount"
    from app.tenants t
    left join app.billing_subscriptions b on b.tenant_id = t.tenant_id
    left join app.sync_states s on s.tenant_id = t.tenant_id
    left join lateral (
      select count(*)::int as principal_count
      from app.carddav_principals cp
      where cp.tenant_id = t.tenant_id
        and cp.status = 'active'
    ) p on true
    order by t.created_at desc
  `;
}

export async function requestTenantSync(sql: Sql | Tx, tenantId: string): Promise<void> {
  await sql`
    update app.sync_states
    set
      sync_requested_at = now(),
      updated_at = now()
    where tenant_id = ${tenantId}
  `;
}

export async function listCardDavPrincipals(
  sql: Sql | Tx,
  tenantId: string,
): Promise<CardDavPrincipal[]> {
  return sql<CardDavPrincipal[]>`
    select
      principal_id as "principalId",
      public_id as "publicId",
      tenant_id as "tenantId",
      email,
      display_name as "displayName",
      username,
      principal_path as "principalPath",
      addressbook_path as "addressbookPath",
      status,
      last_rotated_at as "lastRotatedAt"
    from app.carddav_principals
    where tenant_id = ${tenantId}
    order by email asc
  `;
}

export async function createCardDavPrincipal(
  tx: Tx,
  input: {
    tenantId: string;
    email: string;
    displayName?: string | null;
    tenantSlug: string;
  },
): Promise<CardDavPrincipal> {
  const publicId = makePublicId("prn");
  const principalToken = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  const username = `${input.tenantSlug}-${principalToken}`.toLowerCase();
  const principalPath = `/${username}`;
  const addressbookPath = `${principalPath}/gal`;

  const rows = await tx<CardDavPrincipal[]>`
    insert into app.carddav_principals (
      principal_id,
      public_id,
      tenant_id,
      email,
      display_name,
      username,
      principal_path,
      addressbook_path,
      status,
      last_rotated_at
    )
    values (
      gen_random_uuid(),
      ${publicId},
      ${input.tenantId},
      ${input.email.toLowerCase()},
      ${input.displayName ?? null},
      ${username},
      ${principalPath},
      ${addressbookPath},
      'active',
      now()
    )
    on conflict (tenant_id, email)
    do update set
      display_name = coalesce(excluded.display_name, app.carddav_principals.display_name),
      status = 'active',
      last_rotated_at = now()
    returning
      principal_id as "principalId",
      public_id as "publicId",
      tenant_id as "tenantId",
      email,
      display_name as "displayName",
      username,
      principal_path as "principalPath",
      addressbook_path as "addressbookPath",
      status,
      last_rotated_at as "lastRotatedAt"
  `;

  return rows[0]!;
}

export async function storeCardDavCredential(
  tx: Tx,
  input: {
    tenantId: string;
    principalId: string;
    passwordHash: string;
  },
): Promise<void> {
  await tx`
    update app.carddav_credentials
    set revoked_at = now()
    where principal_id = ${input.principalId}
      and revoked_at is null
  `;

  await tx`
    insert into app.carddav_credentials (
      credential_id,
      tenant_id,
      principal_id,
      password_hash,
      hash_algorithm,
      issued_at
    )
    values (
      gen_random_uuid(),
      ${input.tenantId},
      ${input.principalId},
      ${input.passwordHash},
      'argon2id',
      now()
    )
  `;

  await tx`
    update app.carddav_principals
    set last_rotated_at = now()
    where principal_id = ${input.principalId}
  `;
}

export async function findPrincipalCredentialByUsername(
  sql: Sql | Tx,
  username: string,
): Promise<
  | {
      tenantId: string;
      principalId: string;
      principalPath: string;
      addressbookPath: string;
      status: string;
      passwordHash: string;
    }
  | null
> {
  const rows = await sql<
    {
      tenantId: string;
      principalId: string;
      principalPath: string;
      addressbookPath: string;
      status: string;
      passwordHash: string;
    }[]
  >`
    select
      tenant_id as "tenantId",
      principal_id as "principalId",
      principal_path as "principalPath",
      addressbook_path as "addressbookPath",
      status,
      password_hash as "passwordHash"
    from app.carddav_auth_lookup(${username.toLowerCase()})
  `;

  return rows[0] ?? null;
}

export async function getTenantById(
  sql: Sql | Tx,
  tenantId: string,
): Promise<{
  tenantId: string;
  publicId: string;
  displayName: string;
  slug: string;
  allowedDomain: string | null;
  microsoftTenantId: string | null;
  plan: string;
} | null> {
  const rows = await sql<
    {
      tenantId: string;
      publicId: string;
      displayName: string;
      slug: string;
      allowedDomain: string | null;
      microsoftTenantId: string | null;
      plan: string;
    }[]
  >`
    select
      tenant_id as "tenantId",
      public_id as "publicId",
      display_name as "displayName",
      slug,
      allowed_domain as "allowedDomain",
      microsoft_tenant_id as "microsoftTenantId",
      plan
    from app.tenants
    where tenant_id = ${tenantId}
    limit 1
  `;

  return rows[0] ?? null;
}

export async function addAuditEvent(
  sql: Sql | Tx,
  input: {
    tenantId: string;
    actorUserId: string;
    action: string;
    entityType: string;
    entityPublicId?: string | null;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await sql`
    insert into app.customer_audit_logs (
      audit_log_id,
      tenant_id,
      actor_user_id,
      action,
      entity_type,
      entity_public_id,
      metadata
    )
    values (
      gen_random_uuid(),
      ${input.tenantId},
      ${input.actorUserId},
      ${input.action},
      ${input.entityType},
      ${input.entityPublicId ?? null},
      ${JSON.stringify(input.metadata ?? {})}::jsonb
    )
  `;
}

export async function addOpsAuditEvent(
  sql: Sql | Tx,
  input: {
    actorUserId: string;
    tenantId?: string | null;
    action: string;
    metadata?: Record<string, unknown>;
  },
): Promise<void> {
  await sql`
    insert into audit.ops_audit_logs (
      ops_audit_log_id,
      tenant_id,
      actor_user_id,
      action,
      metadata
    )
    values (
      gen_random_uuid(),
      ${input.tenantId ?? null},
      ${input.actorUserId},
      ${input.action},
      ${JSON.stringify(input.metadata ?? {})}::jsonb
    )
  `;
}
