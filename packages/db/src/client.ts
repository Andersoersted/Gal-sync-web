import postgres, { type Sql } from "postgres";

import { readDbEnv, readDefaultDatabaseUrl } from "./env";

export function createSqlClient(connectionString = readDefaultDatabaseUrl()): Sql {
  const env = readDbEnv();

  return postgres(connectionString, {
    max: env.DATABASE_MAX_CONNECTIONS,
    transform: {
      undefined: null,
    },
  });
}

export type DbClient = ReturnType<typeof createSqlClient>;
