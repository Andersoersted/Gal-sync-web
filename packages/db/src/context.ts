import type { Sql } from "postgres";

export type TenantContext = {
  tenantId: string;
  userId: string;
  role?: "owner" | "admin" | "viewer" | "worker";
};

type Tx = any;

async function setContext(tx: Tx, context: Partial<TenantContext>): Promise<void> {
  if (context.tenantId) {
    await tx`select set_config('app.tenant_id', ${context.tenantId}, true)`;
  }

  if (context.userId) {
    await tx`select set_config('app.user_id', ${context.userId}, true)`;
  }

  if (context.role) {
    await tx`select set_config('app.role', ${context.role}, true)`;
  }
}

export async function withTenantContext<T>(
  sql: Sql,
  context: TenantContext,
  callback: (tx: Tx) => Promise<T>,
): Promise<T> {
  return (await sql.begin(async (tx) => {
    await setContext(tx, context);
    return callback(tx);
  })) as T;
}

export async function withOpsContext<T>(
  sql: Sql,
  userId: string,
  callback: (tx: Tx) => Promise<T>,
): Promise<T> {
  return (await sql.begin(async (tx) => {
    await setContext(tx, { userId });
    return callback(tx);
  })) as T;
}
