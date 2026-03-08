import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { createSqlClient } from "./client";
import { readDbEnv } from "./env";

const migrationsDir = new URL("../migrations", import.meta.url);

async function run(): Promise<void> {
  const env = readDbEnv();
  const sql = createSqlClient(env.DATABASE_ADMIN_URL ?? env.DATABASE_URL);

  await provisionRuntimeRoles(sql);
  const entries = (await readdir(migrationsDir)).filter((entry) => entry.endsWith(".sql")).sort();

  for (const entry of entries) {
    const fullPath = join(migrationsDir.pathname, entry);
    const contents = await readFile(fullPath, "utf8");
    await sql.unsafe(contents);
  }

  await sql.end();
}

async function provisionRuntimeRoles(sql: ReturnType<typeof createSqlClient>): Promise<void> {
  const runtimeRoles = [
    ["app_runtime", process.env.APP_DATABASE_URL ?? process.env.DATABASE_URL],
    ["worker_runtime", process.env.WORKER_DATABASE_URL],
    ["ops_runtime", process.env.OPS_DATABASE_URL],
  ] as const;

  for (const [roleName, connectionUrl] of runtimeRoles) {
    if (!connectionUrl) {
      throw new Error(`Missing connection string for ${roleName}. Set ${roleEnvName(roleName)}.`);
    }

    const parsed = new URL(connectionUrl);
    const username = decodeURIComponent(parsed.username);
    const password = decodeURIComponent(parsed.password);
    if (!username || !password) {
      throw new Error(`${roleEnvName(roleName)} must include a username and password`);
    }

    if (username !== roleName) {
      throw new Error(`${roleEnvName(roleName)} must use the ${roleName} role`);
    }

    await sql`
      do $$
      begin
        if not exists (select 1 from pg_roles where rolname = ${roleName}) then
          execute format('create role %I login password %L', ${roleName}, ${password});
        else
          execute format('alter role %I login password %L', ${roleName}, ${password});
          execute format('alter role %I login', ${roleName});
        end if;
      end
      $$;
    `;
  }
}

function roleEnvName(roleName: "app_runtime" | "worker_runtime" | "ops_runtime"): string {
  switch (roleName) {
    case "app_runtime":
      return "APP_DATABASE_URL";
    case "worker_runtime":
      return "WORKER_DATABASE_URL";
    case "ops_runtime":
      return "OPS_DATABASE_URL";
  }
}

await run();
