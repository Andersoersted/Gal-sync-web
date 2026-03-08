import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";

import {
  addAuditEvent,
  addOpsAuditEvent,
  bootstrapTenant,
  createCardDavPrincipal,
  getDashboardSnapshot,
  getTenantById,
  listCardDavPrincipals,
  listOpsTenantSummaries,
  requestTenantSync,
  storeCardDavCredential,
  withTenantContext,
  withOpsContext,
} from "@galsync/db";

import type { ApiEnv } from "../env";
import { assertTenantRole, requireSessionContext, type AppContextVariables } from "../lib/auth";
import { buildMobileConfig, generateCardDavPassword, hashCardDavPassword } from "../lib/carddav";

const bootstrapSchema = z.object({
  displayName: z.string().min(2).max(120),
  allowedDomain: z.string().email().optional().transform((value) => value?.split("@")[1]),
});

const principalSchema = z.object({
  email: z.string().email(),
  displayName: z.string().min(1).max(120).optional(),
});

export function createApiRoutes(dependencies: {
  env: ApiEnv;
  db: any;
  opsDb: any | null;
}) {
  const app = new Hono<{ Variables: AppContextVariables }>();

  app.use("*", async (c, next) => {
    try {
      const auth = await requireSessionContext(c, {
        env: dependencies.env,
        db: dependencies.db,
      });

      c.set("auth", auth);
      await next();
    } catch (error) {
      if (error instanceof Error && error.message === "UNAUTHENTICATED") {
        return c.json({ error: "login_required" }, 401);
      }

      throw error;
    }
  });

  app.get("/session/me", async (c) => {
    const auth = c.get("auth");

    return c.json({
      user: auth.portalUser,
      memberships: auth.memberships,
      currentMembership: auth.currentMembership,
      isOpsEligible: auth.isOpsEligible,
    });
  });

  app.post("/tenants/bootstrap", zValidator("json", bootstrapSchema), async (c) => {
    const auth = c.get("auth");
    if (auth.memberships.length > 0) {
      return c.json({ error: "tenant_already_exists" }, 409);
    }

    const result = await bootstrapTenant(dependencies.db, {
      userId: auth.portalUser.userId,
      displayName: c.req.valid("json").displayName,
      allowedDomain: c.req.valid("json").allowedDomain,
      microsoftTenantId:
        typeof auth.session.getAccessTokenPayload().microsoftTenantId === "string"
          ? auth.session.getAccessTokenPayload().microsoftTenantId
          : null,
    });

    return c.json({ membership: result }, 201);
  });

  app.get("/dashboard", async (c) => {
    const auth = c.get("auth");
    if (!auth.currentMembership) {
      return c.json({ error: "tenant_required" }, 409);
    }

    const snapshot = await withTenantContext(
      dependencies.db,
      {
        tenantId: auth.currentMembership.tenantId,
        userId: auth.portalUser.userId,
        role: auth.currentMembership.role,
      },
      (tx) => getDashboardSnapshot(tx, auth.currentMembership!.tenantId),
    );

    return c.json({
      snapshot,
    });
  });

  app.get("/billing/summary", async (c) => {
    const auth = c.get("auth");
    if (!auth.currentMembership) {
      return c.json({ error: "tenant_required" }, 409);
    }

    return c.json({
      plan: auth.currentMembership.plan,
      contactLimit: auth.currentMembership.plan === "free" ? 13 : 10_000,
      stripeStatus: "not_configured",
    });
  });

  app.post("/sync/request", async (c) => {
    const auth = c.get("auth");
    assertTenantRole(auth, "admin");

    await withTenantContext(
      dependencies.db,
      {
        tenantId: auth.currentMembership!.tenantId,
        userId: auth.portalUser.userId,
        role: auth.currentMembership!.role,
      },
      async (tx) => {
        await requestTenantSync(tx, auth.currentMembership!.tenantId);
        await addAuditEvent(tx, {
          tenantId: auth.currentMembership!.tenantId,
          actorUserId: auth.portalUser.userId,
          action: "sync_requested",
          entityType: "sync_state",
        });
      },
    );

    return c.json({ status: "queued" }, 202);
  });

  app.get("/carddav/principals", async (c) => {
    const auth = c.get("auth");
    assertTenantRole(auth, "admin");

    const principals = await withTenantContext(
      dependencies.db,
      {
        tenantId: auth.currentMembership!.tenantId,
        userId: auth.portalUser.userId,
        role: auth.currentMembership!.role,
      },
      (tx) => listCardDavPrincipals(tx, auth.currentMembership!.tenantId),
    );

    return c.json({ principals });
  });

  app.post("/carddav/principals", zValidator("json", principalSchema), async (c) => {
    const auth = c.get("auth");
    assertTenantRole(auth, "admin");

    const tenant = await withTenantContext(
      dependencies.db,
      {
        tenantId: auth.currentMembership!.tenantId,
        userId: auth.portalUser.userId,
        role: auth.currentMembership!.role,
      },
      (tx) => getTenantById(tx, auth.currentMembership!.tenantId),
    );

    if (!tenant) {
      return c.json({ error: "tenant_not_found" }, 404);
    }

    const password = generateCardDavPassword();
    const passwordHash = await hashCardDavPassword(password);

    const principal = await withTenantContext(
      dependencies.db,
      {
        tenantId: auth.currentMembership!.tenantId,
        userId: auth.portalUser.userId,
        role: auth.currentMembership!.role,
      },
      async (tx) => {
        const created = await createCardDavPrincipal(tx, {
          tenantId: auth.currentMembership!.tenantId,
          email: c.req.valid("json").email,
          displayName: c.req.valid("json").displayName,
          tenantSlug: tenant.slug,
        });

        await storeCardDavCredential(tx, {
          tenantId: auth.currentMembership!.tenantId,
          principalId: created.principalId,
          passwordHash,
        });

        await addAuditEvent(tx, {
          tenantId: auth.currentMembership!.tenantId,
          actorUserId: auth.portalUser.userId,
          action: "carddav_principal_created",
          entityType: "carddav_principal",
          entityPublicId: created.publicId,
          metadata: {
            email: created.email,
          },
        });

        return created;
      },
    );

    return c.json(
      {
        principal,
        setup: {
          serverUrl: dependencies.env.RADICALE_BASE_URL,
          username: principal.username,
          password,
          mobileconfig: buildMobileConfig({
            accountName: `${tenant.displayName} Directory`,
            serverUrl: dependencies.env.RADICALE_BASE_URL,
            username: principal.username,
            password,
          }),
        },
      },
      201,
    );
  });

  app.post("/carddav/principals/:publicId/rotate", async (c) => {
    const auth = c.get("auth");
    assertTenantRole(auth, "admin");

    const principals = await withTenantContext(
      dependencies.db,
      {
        tenantId: auth.currentMembership!.tenantId,
        userId: auth.portalUser.userId,
        role: auth.currentMembership!.role,
      },
      (tx) => listCardDavPrincipals(tx, auth.currentMembership!.tenantId),
    );

    const principal = principals.find((item) => item.publicId === c.req.param("publicId"));
    if (!principal) {
      return c.json({ error: "principal_not_found" }, 404);
    }

    const tenant = await withTenantContext(
      dependencies.db,
      {
        tenantId: auth.currentMembership!.tenantId,
        userId: auth.portalUser.userId,
        role: auth.currentMembership!.role,
      },
      (tx) => getTenantById(tx, auth.currentMembership!.tenantId),
    );

    if (!tenant) {
      return c.json({ error: "tenant_not_found" }, 404);
    }

    const password = generateCardDavPassword();
    const passwordHash = await hashCardDavPassword(password);

    await withTenantContext(
      dependencies.db,
      {
        tenantId: auth.currentMembership!.tenantId,
        userId: auth.portalUser.userId,
        role: auth.currentMembership!.role,
      },
      async (tx) => {
        await storeCardDavCredential(tx, {
          tenantId: auth.currentMembership!.tenantId,
          principalId: principal.principalId,
          passwordHash,
        });

        await addAuditEvent(tx, {
          tenantId: auth.currentMembership!.tenantId,
          actorUserId: auth.portalUser.userId,
          action: "carddav_principal_rotated",
          entityType: "carddav_principal",
          entityPublicId: principal.publicId,
        });
      },
    );

    return c.json({
      principal,
      setup: {
        serverUrl: dependencies.env.RADICALE_BASE_URL,
        username: principal.username,
        password,
        mobileconfig: buildMobileConfig({
          accountName: `${tenant.displayName} Directory`,
          serverUrl: dependencies.env.RADICALE_BASE_URL,
          username: principal.username,
          password,
        }),
      },
    });
  });

  app.get("/ops/tenants", async (c) => {
    const auth = c.get("auth");
    if (!auth.isOpsEligible) {
      return c.json({ error: "forbidden" }, 403);
    }

    if (!dependencies.opsDb) {
      return c.json({ error: "ops_database_not_configured" }, 501);
    }

    const tenants = await withOpsContext(dependencies.opsDb, auth.portalUser.userId, async (tx) => {
      const rows = await listOpsTenantSummaries(tx);
      await addOpsAuditEvent(tx, {
        actorUserId: auth.portalUser.userId,
        action: "ops_tenant_list_viewed",
      });
      return rows;
    });

    return c.json({ tenants });
  });

  return app;
}
