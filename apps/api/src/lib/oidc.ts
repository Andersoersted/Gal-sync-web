import {
  authorizationCodeGrant,
  buildAuthorizationUrl,
  calculatePKCECodeChallenge,
  ClientSecretPost,
  discovery,
  randomPKCECodeVerifier,
  randomState,
  type Configuration,
} from "openid-client";

import type { ApiEnv } from "../env";

let cachedConfig: Promise<Configuration> | undefined;

export type LoginTarget = "portal" | "ops";

export function parseLoginTarget(value: unknown): LoginTarget {
  return value === "ops" ? "ops" : "portal";
}

async function getOidcConfiguration(env: ApiEnv): Promise<Configuration> {
  cachedConfig ??= discovery(
    new URL(env.OIDC_ISSUER),
    env.OIDC_CLIENT_ID,
    undefined,
    ClientSecretPost(env.OIDC_CLIENT_SECRET),
  );

  return cachedConfig;
}

export async function buildMicrosoftLoginUrl(env: ApiEnv) {
  const configuration = await getOidcConfiguration(env);
  const state = randomState();
  const codeVerifier = randomPKCECodeVerifier();
  const codeChallenge = await calculatePKCECodeChallenge(codeVerifier);
  const redirectUrl = buildAuthorizationUrl(configuration, {
    redirect_uri: env.OIDC_REDIRECT_URI,
    response_type: "code",
    scope: env.OIDC_SCOPES,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    prompt: "select_account",
  });

  return {
    state,
    codeVerifier,
    redirectUrl: redirectUrl.toString(),
  };
}

export async function exchangeMicrosoftCode(
  env: ApiEnv,
  callbackUrl: string,
  codeVerifier: string,
  expectedState: string,
) {
  const configuration = await getOidcConfiguration(env);
  return authorizationCodeGrant(configuration, new URL(callbackUrl), {
    pkceCodeVerifier: codeVerifier,
    expectedState,
  });
}
