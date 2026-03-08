# Microsoft Entra and Graph Permissions

## Portal login

Portal login uses Microsoft OIDC through SuperTokens-backed sessions.

Requested sign-in scopes:

- `openid`
- `profile`
- `email`
- `offline_access`

## Graph sync app

The background sync worker uses a separate multi-tenant confidential client with application permissions.

Required Microsoft Graph application permissions:

- `User.Read.All`
- `OrgContact.Read.All`
- `ProfilePhoto.Read.All`

## Admin consent

The customer tenant admin must grant admin consent for the Graph sync app before production sync is expected to work.

## Notes

- v1 sync scope is the whole GAL only.
- User photos are fetched from Microsoft Graph when `sync_photos` is enabled.
- `orgContact` photo retrieval is implemented as a best-effort Graph call and still needs live-tenant verification.
