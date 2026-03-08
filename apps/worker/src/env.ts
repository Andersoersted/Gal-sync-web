import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1).optional(),
  WORKER_DATABASE_URL: z.string().min(1).optional(),
  MICROSOFT_CLIENT_ID: z.string().min(1),
  MICROSOFT_CLIENT_SECRET: z.string().min(1),
  MICROSOFT_GRAPH_SCOPE: z.string().default("https://graph.microsoft.com/.default"),
  GRAPH_USERS_DELTA_URL: z
    .string()
    .default(
      "https://graph.microsoft.com/v1.0/users/delta?$select=id,displayName,givenName,surname,mobilePhone,businessPhones,companyName,department,jobTitle,mail,userPrincipalName",
    ),
  GRAPH_ORGCONTACTS_DELTA_URL: z
    .string()
    .default(
      "https://graph.microsoft.com/v1.0/contacts/delta?$select=id,displayName,givenName,surname,mobilePhone,businessPhones,companyName,department,jobTitle,mail",
    ),
  RADICALE_STORAGE_ROOT: z.string().default("./radicale-data/collections"),
  WORKER_INTERVAL_MS: z.coerce.number().int().positive().default(300000),
});

export type WorkerEnv = z.infer<typeof schema> & {
  DATABASE_URL: string;
};

export function readEnv(source: Record<string, string | undefined> = process.env): WorkerEnv {
  const parsed = schema.parse(source);
  const databaseUrl = parsed.WORKER_DATABASE_URL ?? parsed.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("WORKER_DATABASE_URL or DATABASE_URL must be set");
  }

  return {
    ...parsed,
    DATABASE_URL: databaseUrl,
  };
}
