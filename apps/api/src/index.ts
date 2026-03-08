import { createServer } from "node:http";

import cookieParser from "cookie-parser";
import express from "express";
import { Hono } from "hono";
import { getRequestListener } from "@hono/node-server";
import { createSqlClient, upsertPortalUser } from "@galsync/db";
import { convertToRecipeUserId } from "supertokens-node";
import Session from "supertokens-node/recipe/session";

import { readEnv } from "./env";
import { parseLoginTarget, buildMicrosoftLoginUrl, exchangeMicrosoftCode } from "./lib/oidc";
import { initSuperTokens } from "./lib/supertokens";
import { createApiRoutes } from "./routes/api";
import { createInternalRoutes } from "./routes/internal";

const env = readEnv();
initSuperTokens(env);

const db = createSqlClient(env.DATABASE_URL);
const opsDb = env.OPS_DATABASE_URL ? createSqlClient(env.OPS_DATABASE_URL) : null;

const api = createApiRoutes({ env, db, opsDb });
const internal = createInternalRoutes({ db });
const honoApp = new Hono();
honoApp.get("/healthz", (c) =>
  c.json({
    status: "ok",
    service: "api",
    time: new Date().toISOString(),
  }),
);
honoApp.route("/api/v1", api);
honoApp.route("/internal", internal);
const honoListener = getRequestListener(honoApp.fetch);

const expressApp = express();
expressApp.set("trust proxy", 1);
expressApp.use(express.json());
expressApp.use(cookieParser(env.OIDC_COOKIE_SECRET));

expressApp.get("/auth/login", async (req, res, next) => {
  try {
    const target = parseLoginTarget(req.query.target);
    const { codeVerifier, redirectUrl, state } = await buildMicrosoftLoginUrl(env);

    res.cookie("galsync_oidc_state", state, signedCookieOptions(env));
    res.cookie("galsync_oidc_verifier", codeVerifier, signedCookieOptions(env));
    res.cookie("galsync_oidc_target", target, signedCookieOptions(env));

    res.redirect(302, redirectUrl);
  } catch (error) {
    next(error);
  }
});

expressApp.get("/auth/callback", async (req, res, next) => {
  try {
    const expectedState = req.signedCookies.galsync_oidc_state;
    const codeVerifier = req.signedCookies.galsync_oidc_verifier;
    const target = parseLoginTarget(req.signedCookies.galsync_oidc_target);

    if (!expectedState || !codeVerifier) {
      return res.status(400).json({ error: "missing_login_state" });
    }

    const callbackUrl = new URL(env.OIDC_REDIRECT_URI);
    callbackUrl.search = new URL(req.originalUrl, env.API_ORIGIN).search;

    const tokenSet = await exchangeMicrosoftCode(env, callbackUrl.toString(), codeVerifier, expectedState);
    const claims = tokenSet.claims();
    if (!claims) {
      return res.status(400).json({ error: "missing_id_token_claims" });
    }

    const email = typeof claims.email === "string" ? claims.email : typeof claims.preferred_username === "string" ? claims.preferred_username : null;
    const microsoftOid = typeof claims.oid === "string" ? claims.oid : typeof claims.sub === "string" ? claims.sub : null;
    const microsoftTenantId = typeof claims.tid === "string" ? claims.tid : null;
    if (!email || !microsoftOid) {
      return res.status(400).json({ error: "missing_identity_claims" });
    }

    const portalUser = await upsertPortalUser(db, {
      email,
      displayName: typeof claims.name === "string" ? claims.name : null,
      microsoftOid,
      avatarUrl: null,
    });

    await Session.createNewSession(
      req,
      res,
      "public",
      convertToRecipeUserId(portalUser.publicId),
      {
        email: portalUser.email,
        displayName: portalUser.displayName,
        opsEligible: env.opsAllowlistEmails.has(portalUser.email.toLowerCase()),
        microsoftTenantId,
      },
      {
        appUserId: portalUser.userId,
      },
    );

    clearOidcCookies(res, env);
    res.redirect(302, target === "ops" ? env.OPS_ORIGIN : env.PORTAL_ORIGIN);
  } catch (error) {
    next(error);
  }
});

expressApp.post("/auth/refresh", async (req, res, next) => {
  try {
    await Session.refreshSession(req, res);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

expressApp.post("/auth/logout", async (req, res, next) => {
  try {
    const session = await Session.getSession(req, res, { sessionRequired: false });
    if (session) {
      await session.revokeSession();
    }

    clearOidcCookies(res, env);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

expressApp.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(error);
  res.status(500).json({ error: "internal_error" });
});

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", env.API_ORIGIN);

  if (url.pathname.startsWith("/auth/")) {
    expressApp(req, res);
    return;
  }

  honoListener(req, res);
});

server.listen(env.PORT, () => {
  console.log(`API listening on ${env.PORT}`);
});

function signedCookieOptions(envValue: typeof env) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: envValue.isProduction,
    signed: true,
    maxAge: 10 * 60 * 1000,
    domain: envValue.SESSION_COOKIE_DOMAIN,
  };
}

function clearOidcCookies(res: express.Response, envValue: typeof env): void {
  const options = {
    domain: envValue.SESSION_COOKIE_DOMAIN,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: envValue.isProduction,
  };

  res.clearCookie("galsync_oidc_state", options);
  res.clearCookie("galsync_oidc_verifier", options);
  res.clearCookie("galsync_oidc_target", options);
}
