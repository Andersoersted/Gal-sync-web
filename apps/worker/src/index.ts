import { createSqlClient, listCardDavPrincipals, listSyncableTenants, withTenantContext } from "@galsync/db";

import { readEnv } from "./env";
import { fetchTenantGraphDelta } from "./lib/graph";
import { materializeTenantAddressBooks } from "./lib/radicale";

const env = readEnv();
const sql = createSqlClient(env.DATABASE_URL);

await runLoop();

async function runLoop(): Promise<void> {
  while (true) {
    try {
      await runSyncPass();
    } catch (error) {
      console.error("worker_pass_failed", error);
    }

    await Bun.sleep(env.WORKER_INTERVAL_MS);
  }
}

async function runSyncPass(): Promise<void> {
  const tenants = await listSyncableTenants(sql);

  for (const tenant of tenants) {
    const microsoftTenantId = tenant.microsoftTenantId;

    if (!microsoftTenantId) {
      continue;
    }

    await syncTenant({
      ...tenant,
      microsoftTenantId,
    });
  }
}

async function syncTenant(tenant: {
  tenantId: string;
  slug: string;
  microsoftTenantId: string;
  syncPhotos: boolean;
  contactLimit: number;
  usersDeltaLink: string | null;
  orgContactsDeltaLink: string | null;
  syncRequestedAt?: string | null;
}) {
  try {
    await withTenantContext(sql, { tenantId: tenant.tenantId, userId: tenant.tenantId, role: "worker" }, async (tx) => {
      await tx`
        update app.sync_states
        set last_sync_status = 'running',
            last_sync_error = null,
            updated_at = now()
        where tenant_id = ${tenant.tenantId}
      `;
    });

    const delta = await fetchTenantGraphDelta({
      env,
      microsoftTenantId: tenant.microsoftTenantId,
      syncPhotos: tenant.syncPhotos,
      usersDeltaLink: tenant.usersDeltaLink,
      orgContactsDeltaLink: tenant.orgContactsDeltaLink,
    });

    await withTenantContext(sql, { tenantId: tenant.tenantId, userId: tenant.tenantId, role: "worker" }, async (tx) => {
      for (const contact of delta.contacts) {
        await tx`
          insert into app.gal_contacts (
            contact_id,
            tenant_id,
            external_id,
            source,
            display_name,
            first_name,
            last_name,
            mobile_phone,
            business_phone,
            company_name,
            department,
            job_title,
            email,
            photo_base64,
            photo_content_type,
            is_deleted,
            last_seen_at,
            updated_at
          )
          values (
            gen_random_uuid(),
            ${tenant.tenantId},
            ${contact.externalId},
            ${contact.source},
            ${contact.displayName},
            ${contact.firstName ?? null},
            ${contact.lastName ?? null},
            ${contact.mobilePhone ?? null},
            ${contact.businessPhone ?? null},
            ${contact.companyName ?? null},
            ${contact.department ?? null},
            ${contact.jobTitle ?? null},
            ${contact.email ?? null},
            ${contact.photoBase64 ?? null},
            ${contact.photoContentType ?? null},
            ${contact.removed ?? false},
            now(),
            now()
          )
          on conflict (tenant_id, source, external_id)
          do update set
            display_name = excluded.display_name,
            first_name = excluded.first_name,
            last_name = excluded.last_name,
            mobile_phone = excluded.mobile_phone,
            business_phone = excluded.business_phone,
            company_name = excluded.company_name,
            department = excluded.department,
            job_title = excluded.job_title,
            email = excluded.email,
            photo_base64 = excluded.photo_base64,
            photo_content_type = excluded.photo_content_type,
            is_deleted = excluded.is_deleted,
            last_seen_at = now(),
            updated_at = now()
        `;
      }

      const principals = await listCardDavPrincipals(tx, tenant.tenantId);
      const contacts = await tx<
        {
          externalId: string;
          displayName: string;
          firstName: string | null;
          lastName: string | null;
          companyName: string | null;
          department: string | null;
          jobTitle: string | null;
          email: string | null;
          mobilePhone: string | null;
          businessPhone: string | null;
          photoBase64: string | null;
          tenantName: string;
        }[]
      >`
        select
          gc.external_id as "externalId",
          gc.display_name as "displayName",
          gc.first_name as "firstName",
          gc.last_name as "lastName",
          gc.company_name as "companyName",
          gc.department as "department",
          gc.job_title as "jobTitle",
          gc.email,
          gc.mobile_phone as "mobilePhone",
          gc.business_phone as "businessPhone",
          gc.photo_content_type as "photoContentType",
          gc.photo_base64 as "photoBase64",
          t.display_name as "tenantName"
        from app.gal_contacts gc
        join app.tenants t on t.tenant_id = gc.tenant_id
        where gc.tenant_id = ${tenant.tenantId}
          and gc.is_deleted = false
        order by gc.display_name asc
        limit ${tenant.contactLimit}
      `;

      const tenantName = contacts[0]?.tenantName ?? tenant.slug;
      await materializeTenantAddressBooks({
        storageRoot: env.RADICALE_STORAGE_ROOT,
        tenantName,
        principals,
        contacts,
      });

      await tx`
        update app.sync_states
        set
          users_delta_link = ${delta.usersDeltaLink ?? null},
          org_contacts_delta_link = ${delta.orgContactsDeltaLink ?? null},
          last_sync_status = 'success',
          last_sync_at = now(),
          last_sync_error = null,
          sync_requested_at = null,
          updated_at = now()
        where tenant_id = ${tenant.tenantId}
      `;
    });
  } catch (error) {
    await withTenantContext(sql, { tenantId: tenant.tenantId, userId: tenant.tenantId, role: "worker" }, async (tx) => {
      await tx`
        update app.sync_states
        set
          last_sync_status = 'error',
          last_sync_error = ${error instanceof Error ? error.message : "unknown_error"},
          updated_at = now()
        where tenant_id = ${tenant.tenantId}
      `;
    });
  }
}
