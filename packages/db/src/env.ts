import { z } from "zod";

const schema = z
  .object({
    DATABASE_URL: z.string().min(1).optional(),
    DATABASE_ADMIN_URL: z.string().min(1).optional(),
    DATABASE_MAX_CONNECTIONS: z.coerce.number().int().positive().default(10),
  })
  .refine((value) => Boolean(value.DATABASE_URL || value.DATABASE_ADMIN_URL), {
    message: "DATABASE_URL or DATABASE_ADMIN_URL must be set",
  });

export type DbEnv = z.infer<typeof schema>;

export function readDbEnv(source: Record<string, string | undefined> = process.env): DbEnv {
  return schema.parse(source);
}

export function readDefaultDatabaseUrl(source: Record<string, string | undefined> = process.env): string {
  const env = readDbEnv(source);
  const connectionUrl = env.DATABASE_URL ?? env.DATABASE_ADMIN_URL;
  if (!connectionUrl) {
    throw new Error("DATABASE_URL or DATABASE_ADMIN_URL must be set");
  }

  return connectionUrl;
}
