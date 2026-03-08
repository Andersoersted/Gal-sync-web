import type { WorkerEnv } from "../env";

export type SyncedContact = {
  externalId: string;
  source: "user" | "orgContact";
  displayName: string;
  firstName?: string | null;
  lastName?: string | null;
  mobilePhone?: string | null;
  businessPhone?: string | null;
  companyName?: string | null;
  department?: string | null;
  jobTitle?: string | null;
  email?: string | null;
  photoContentType?: string | null;
  photoBase64?: string | null;
  removed?: boolean;
};

type DeltaPageResponse = {
  value: any[];
  "@odata.nextLink"?: string;
  "@odata.deltaLink"?: string;
};

export async function fetchTenantGraphDelta(input: {
  env: WorkerEnv;
  microsoftTenantId: string;
  syncPhotos?: boolean;
  usersDeltaLink?: string | null;
  orgContactsDeltaLink?: string | null;
}): Promise<{
  contacts: SyncedContact[];
  usersDeltaLink?: string;
  orgContactsDeltaLink?: string;
}> {
  const token = await fetchTenantAccessToken(input.env, input.microsoftTenantId);

  const userResult = await fetchAllPages<SyncedContact>({
    accessToken: token,
    initialUrl: input.usersDeltaLink ?? input.env.GRAPH_USERS_DELTA_URL,
    source: "user",
  });

  const orgContactResult = await fetchAllPages<SyncedContact>({
    accessToken: token,
    initialUrl: input.orgContactsDeltaLink ?? input.env.GRAPH_ORGCONTACTS_DELTA_URL,
    source: "orgContact",
  });

  const contacts = [...userResult.items, ...orgContactResult.items];
  if (input.syncPhotos) {
    await enrichContactsWithPhotos(contacts, token);
  }

  return {
    contacts,
    usersDeltaLink: userResult.deltaLink,
    orgContactsDeltaLink: orgContactResult.deltaLink,
  };
}

async function fetchTenantAccessToken(env: WorkerEnv, microsoftTenantId: string): Promise<string> {
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: env.MICROSOFT_CLIENT_ID,
    client_secret: env.MICROSOFT_CLIENT_SECRET,
    scope: env.MICROSOFT_GRAPH_SCOPE,
  });

  const response = await fetch(
    `https://login.microsoftonline.com/${encodeURIComponent(microsoftTenantId)}/oauth2/v2.0/token`,
    {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
      },
      body,
    },
  );

  if (!response.ok) {
    throw new Error(`token_request_failed:${response.status}`);
  }

  const payload = (await response.json()) as { access_token: string };
  return payload.access_token;
}

async function fetchAllPages<T extends SyncedContact>(input: {
  accessToken: string;
  initialUrl: string;
  source: T["source"];
}): Promise<{ items: T[]; deltaLink?: string }> {
  let url: string | undefined = input.initialUrl;
  let deltaLink: string | undefined;
  const items: T[] = [];

  while (url) {
    const response = await fetch(url, {
      headers: {
        authorization: `Bearer ${input.accessToken}`,
      },
    });

    if (!response.ok) {
      throw new Error(`graph_fetch_failed:${response.status}`);
    }

    const payload = (await response.json()) as DeltaPageResponse;
    for (const value of payload.value) {
      items.push(mapGraphContact(value, input.source) as T);
    }

    url = payload["@odata.nextLink"];
    deltaLink = payload["@odata.deltaLink"] ?? deltaLink;
  }

  return {
    items,
    deltaLink,
  };
}

async function enrichContactsWithPhotos(contacts: SyncedContact[], accessToken: string): Promise<void> {
  const activeContacts = contacts.filter((contact) => !contact.removed);
  const concurrency = 6;

  for (let index = 0; index < activeContacts.length; index += concurrency) {
    const batch = activeContacts.slice(index, index + concurrency);
    await Promise.all(
      batch.map(async (contact) => {
        const photo = await fetchContactPhoto(accessToken, contact);
        contact.photoBase64 = photo?.photoBase64 ?? null;
        contact.photoContentType = photo?.photoContentType ?? null;
      }),
    );
  }
}

async function fetchContactPhoto(
  accessToken: string,
  contact: Pick<SyncedContact, "externalId" | "source">,
): Promise<{ photoBase64: string; photoContentType: string | null } | null> {
  const resourcePath = contact.source === "user" ? "users" : "contacts";
  const response = await fetch(
    `https://graph.microsoft.com/v1.0/${resourcePath}/${encodeURIComponent(contact.externalId)}/photo/$value`,
    {
      headers: {
        authorization: `Bearer ${accessToken}`,
      },
    },
  );

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`graph_photo_fetch_failed:${response.status}`);
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  return {
    photoBase64: Buffer.from(bytes).toString("base64"),
    photoContentType: normalisePhotoContentType(response.headers.get("content-type")),
  };
}

function normalisePhotoContentType(value: string | null): string | null {
  if (!value) {
    return null;
  }

  return value.split(";")[0]?.trim().toLowerCase() ?? null;
}

function mapGraphContact(value: any, source: "user" | "orgContact"): SyncedContact {
  const removed = Boolean(value["@removed"]);
  const businessPhone = Array.isArray(value.businessPhones) ? value.businessPhones[0] : null;

  return {
    externalId: value.id,
    source,
    displayName: value.displayName ?? (`${value.givenName ?? ""} ${value.surname ?? ""}`.trim() || value.mail),
    firstName: value.givenName ?? null,
    lastName: value.surname ?? null,
    mobilePhone: value.mobilePhone ?? null,
    businessPhone,
    companyName: value.companyName ?? null,
    department: value.department ?? null,
    jobTitle: value.jobTitle ?? null,
    email: value.mail ?? value.userPrincipalName ?? null,
    photoContentType: null,
    photoBase64: null,
    removed,
  };
}
