import { Hono } from "hono";
import { z } from "zod";

import { findPrincipalCredentialByUsername } from "@galsync/db";

import { verifyCardDavPassword } from "../lib/carddav";

const basicAuthSchema = z
  .string()
  .startsWith("Basic ")
  .transform((value) => Buffer.from(value.slice(6), "base64").toString("utf8"))
  .transform((value) => {
    const separator = value.indexOf(":");
    return {
      username: value.slice(0, separator),
      password: value.slice(separator + 1),
    };
  });

export function createInternalRoutes(dependencies: {
  db: Parameters<typeof findPrincipalCredentialByUsername>[0];
}) {
  const app = new Hono();

  app.all("/traefik/carddav-auth", async (c) => {
    const authorization = c.req.header("authorization");
    if (!authorization) {
      c.header("www-authenticate", 'Basic realm="GalSync CardDAV"');
      return c.text("missing authorization", 401);
    }

    let credentials: { username: string; password: string };
    try {
      credentials = basicAuthSchema.parse(authorization);
    } catch {
      c.header("www-authenticate", 'Basic realm="GalSync CardDAV"');
      return c.text("invalid authorization", 401);
    }

    const principal = await findPrincipalCredentialByUsername(dependencies.db, credentials.username);
    if (!principal) {
      c.header("www-authenticate", 'Basic realm="GalSync CardDAV"');
      return c.text("unknown principal", 401);
    }

    const isValid = await verifyCardDavPassword(principal.passwordHash, credentials.password);
    if (!isValid) {
      c.header("www-authenticate", 'Basic realm="GalSync CardDAV"');
      return c.text("invalid credentials", 401);
    }

    c.header("X-Remote-User", principal.principalPath.slice(1));
    return c.body(null, 200);
  });

  return app;
}
