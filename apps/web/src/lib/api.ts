export type SessionPayload = {
  user: {
    publicId: string;
    email: string;
    displayName: string | null;
  };
  memberships: Array<{
    tenantId: string;
    tenantPublicId: string;
    tenantName: string;
    tenantSlug: string;
    allowedDomain: string | null;
    microsoftTenantId: string | null;
    role: "owner" | "admin" | "viewer";
    plan: "free" | "paid";
  }>;
  currentMembership: null | {
    tenantId: string;
    tenantPublicId: string;
    tenantName: string;
    tenantSlug: string;
    allowedDomain: string | null;
    microsoftTenantId: string | null;
    role: "owner" | "admin" | "viewer";
    plan: "free" | "paid";
  };
  isOpsEligible: boolean;
};

export type DashboardPayload = {
  snapshot: {
    tenant: {
      publicId: string;
      name: string;
      slug: string;
      plan: "free" | "paid";
      allowedDomain: string | null;
      microsoftTenantId: string | null;
    };
    sync: {
      lastSyncAt: string | null;
      lastSyncStatus: "idle" | "running" | "success" | "error";
      lastSyncError: string | null;
    };
    metrics: {
      principalCount: number;
      activeContactCount: number;
      contactLimit: number;
    };
  } | null;
};

export type PrincipalPayload = {
  principals: Array<{
    principalId: string;
    publicId: string;
    email: string;
    displayName: string | null;
    username: string;
    principalPath: string;
    addressbookPath: string;
    status: "active" | "disabled";
    lastRotatedAt: string | null;
  }>;
};

export type GeneratedSetup = {
  serverUrl: string;
  username: string;
  password: string;
  mobileconfig: string;
};

async function refreshSession(): Promise<boolean> {
  const response = await fetch("/auth/refresh", {
    method: "POST",
    credentials: "include",
  });

  return response.ok;
}

export async function apiFetch<T>(
  input: string,
  init: RequestInit = {},
  options: {
    tenantPublicId?: string | null;
    retry?: boolean;
  } = {},
): Promise<T> {
  const response = await fetch(input, {
    ...init,
    credentials: "include",
    headers: {
      "content-type": "application/json",
      ...(options.tenantPublicId ? { "x-galsync-tenant": options.tenantPublicId } : {}),
      ...(init.headers ?? {}),
    },
  });

  if (response.status === 401 && options.retry !== false) {
    const refreshed = await refreshSession();
    if (refreshed) {
      return apiFetch<T>(input, init, {
        ...options,
        retry: false,
      });
    }
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.error ?? `request_failed_${response.status}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export async function logout(): Promise<void> {
  await fetch("/auth/logout", {
    method: "POST",
    credentials: "include",
  });
}
