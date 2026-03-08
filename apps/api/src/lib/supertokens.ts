import SuperTokens from "supertokens-node";
import Session from "supertokens-node/recipe/session";

import type { ApiEnv } from "../env";

let initialised = false;

export function initSuperTokens(env: ApiEnv): void {
  if (initialised) {
    return;
  }

  SuperTokens.init({
    supertokens: {
      connectionURI: env.SUPERTOKENS_CONNECTION_URI,
      apiKey: env.SUPERTOKENS_API_KEY,
    },
    appInfo: {
      appName: "GalSync",
      apiDomain: env.API_ORIGIN,
      websiteDomain: env.PORTAL_ORIGIN,
      apiBasePath: "/auth",
      websiteBasePath: "/auth",
    },
    recipeList: [
      Session.init({
        antiCsrf: "NONE",
        cookieDomain: env.SESSION_COOKIE_DOMAIN,
        cookieSameSite: "lax",
        cookieSecure: env.isProduction,
        accessTokenPath: "/",
        exposeAccessTokenToFrontendInCookieBasedAuth: false,
      }),
    ],
  });

  initialised = true;
}
