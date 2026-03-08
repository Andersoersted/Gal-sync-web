import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1).optional(),
  APP_DATABASE_URL: z.string().min(1).optional(),
  OPS_DATABASE_URL: z.string().min(1).optional(),
  SUPERTOKENS_CONNECTION_URI: z.string().min(1),
  SUPERTOKENS_API_KEY: z.string().min(1).optional(),
  API_ORIGIN: z.string().url(),
  PORTAL_ORIGIN: z.string().url(),
  OPS_ORIGIN: z.string().url(),
  SESSION_COOKIE_DOMAIN: z.string().min(1).optional(),
  OIDC_ISSUER: z.string().url().default("https://login.microsoftonline.com/common/v2.0"),
  OIDC_CLIENT_ID: z.string().min(1),
  OIDC_CLIENT_SECRET: z.string().min(1),
  OIDC_REDIRECT_URI: z.string().url(),
  OIDC_SCOPES: z.string().default("openid profile email offline_access"),
  OIDC_COOKIE_SECRET: z.string().min(16),
  OPS_ALLOWLIST_EMAILS: z.string().default(""),
  RADICALE_BASE_URL: z.string().url(),
});

export type ApiEnv = z.infer<typeof schema> & {
  DATABASE_URL: string;
  isProduction: boolean;
  opsAllowlistEmails: Set<string>;
};

export function readEnv(source: Record<string, string | undefined> = process.env): ApiEnv {
  const parsed = schema.parse(source);
  const databaseUrl = parsed.APP_DATABASE_URL ?? parsed.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("APP_DATABASE_URL or DATABASE_URL must be set");
  }

  return {
    ...parsed,
    DATABASE_URL: databaseUrl,
    isProduction: parsed.NODE_ENV === "production",
    opsAllowlistEmails: new Set(
      parsed.OPS_ALLOWLIST_EMAILS.split(",")
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean),
    ),
  };
}
