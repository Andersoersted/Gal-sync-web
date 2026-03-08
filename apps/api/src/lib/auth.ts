import Session, { type SessionContainer } from "supertokens-node/recipe/session";
import { getCookie } from "hono/cookie";
import type { Context } from "hono";

import type { DbClient } from "@galsync/db";
import { getPortalUserByPublicId, listMembershipsForUser, type PortalUser, type TenantMembership } from "@galsync/db";

import type { ApiEnv } from "../env";

type AppSession = {
  portalUser: PortalUser;
  memberships: TenantMembership[];
  currentMembership: TenantMembership | null;
  isOpsEligible: boolean;
  session: SessionContainer;
};

export type AppContextVariables = {
  auth: AppSession;
};

export async function requireSessionContext(
  c: Context<{ Variables: AppContextVariables }>,
  dependencies: { env: ApiEnv; db: DbClient },
): Promise<AppSession> {
  const accessToken = getCookie(c, "sAccessToken");
  if (!accessToken) {
    throw new Error("UNAUTHENTICATED");
  }

  const session = await Session.getSessionWithoutRequestResponse(accessToken, undefined, {
    antiCsrfCheck: false,
  });

  if (!session) {
    throw new Error("UNAUTHENTICATED");
  }

  const portalUserPublicId = session.getUserId();
  const portalUser = await getPortalUserByPublicId(dependencies.db, portalUserPublicId);
  if (!portalUser) {
    throw new Error("UNAUTHENTICATED");
  }

  const memberships = await listMembershipsForUser(dependencies.db, portalUser.userId);
  const requestedTenantPublicId = c.req.header("x-galsync-tenant");
  const currentMembership =
    memberships.find((membership) => membership.tenantPublicId === requestedTenantPublicId) ??
    memberships[0] ??
    null;

  return {
    portalUser,
    memberships,
    currentMembership,
    isOpsEligible: dependencies.env.opsAllowlistEmails.has(portalUser.email.toLowerCase()),
    session,
  };
}

const roleWeight = {
  viewer: 0,
  admin: 1,
  owner: 2,
} as const;

export function assertTenantRole(session: AppSession, minimumRole: keyof typeof roleWeight): void {
  if (!session.currentMembership) {
    throw new Error("TENANT_REQUIRED");
  }

  const currentRoleWeight = roleWeight[session.currentMembership.role];
  if (currentRoleWeight < roleWeight[minimumRole]) {
    throw new Error("FORBIDDEN");
  }
}
