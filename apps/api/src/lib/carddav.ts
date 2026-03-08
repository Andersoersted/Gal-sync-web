import { Algorithm, hash, verify } from "@node-rs/argon2";

const PASSWORD_LENGTH = 40;

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@$%^*_-+=";

export function generateCardDavPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(PASSWORD_LENGTH));
  let password = "";

  for (const byte of bytes) {
    password += alphabet[byte % alphabet.length];
  }

  return password;
}

export async function hashCardDavPassword(password: string): Promise<string> {
  return hash(password, {
    algorithm: Algorithm.Argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });
}

export async function verifyCardDavPassword(passwordHash: string, password: string): Promise<boolean> {
  return verify(passwordHash, password, {
    algorithm: Algorithm.Argon2id,
  });
}

export function buildMobileConfig(input: {
  accountName: string;
  serverUrl: string;
  username: string;
  password: string;
}): string {
  const payloadUuid = crypto.randomUUID().toUpperCase();
  const rootUuid = crypto.randomUUID().toUpperCase();
  const host = new URL(input.serverUrl).host;

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>PayloadType</key>
      <string>com.apple.carddav.account</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
      <key>PayloadIdentifier</key>
      <string>com.galsync.carddav.${payloadUuid}</string>
      <key>PayloadUUID</key>
      <string>${payloadUuid}</string>
      <key>PayloadDisplayName</key>
      <string>${escapeXml(input.accountName)}</string>
      <key>CardDAVAccountDescription</key>
      <string>${escapeXml(input.accountName)}</string>
      <key>CardDAVHostName</key>
      <string>${escapeXml(host)}</string>
      <key>CardDAVPort</key>
      <integer>443</integer>
      <key>CardDAVUseSSL</key>
      <true/>
      <key>CardDAVPrincipalURL</key>
      <string>${escapeXml(input.serverUrl)}</string>
      <key>CardDAVUsername</key>
      <string>${escapeXml(input.username)}</string>
      <key>CardDAVPassword</key>
      <string>${escapeXml(input.password)}</string>
    </dict>
  </array>
  <key>PayloadDisplayName</key>
  <string>GalSync Contacts</string>
  <key>PayloadIdentifier</key>
  <string>com.galsync.profile.${rootUuid}</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>${rootUuid}</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>`;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
