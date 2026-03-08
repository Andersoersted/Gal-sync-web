export type PlanCode = "free" | "paid";
export type TenantRole = "owner" | "admin" | "viewer";
export type SyncStatus = "idle" | "running" | "success" | "error";
export type PrincipalStatus = "active" | "disabled";
export type BillingStatus = "trialing" | "active" | "past_due" | "canceled" | "not_configured";

export type PortalUser = {
  userId: string;
  publicId: string;
  email: string;
  displayName: string | null;
  microsoftOid: string;
  avatarUrl: string | null;
  lastLoginAt: string | null;
};

export type TenantMembership = {
  tenantId: string;
  tenantPublicId: string;
  tenantName: string;
  tenantSlug: string;
  allowedDomain: string | null;
  microsoftTenantId: string | null;
  role: TenantRole;
  plan: PlanCode;
};

export type CardDavPrincipal = {
  principalId: string;
  publicId: string;
  tenantId: string;
  email: string;
  displayName: string | null;
  username: string;
  principalPath: string;
  addressbookPath: string;
  status: PrincipalStatus;
  lastRotatedAt: string | null;
};

export type DashboardSnapshot = {
  tenant: {
    tenantId: string;
    publicId: string;
    name: string;
    slug: string;
    plan: PlanCode;
    allowedDomain: string | null;
    microsoftTenantId: string | null;
  };
  sync: {
    lastSyncAt: string | null;
    lastSyncStatus: SyncStatus;
    lastSyncError: string | null;
  };
  metrics: {
    principalCount: number;
    activeContactCount: number;
    contactLimit: number;
  };
};
