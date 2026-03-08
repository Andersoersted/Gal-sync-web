import { describe, expect, test } from "bun:test";

import { buildMobileConfig, generateCardDavPassword } from "./carddav";

describe("carddav helpers", () => {
  test("generates long passwords", () => {
    expect(generateCardDavPassword()).toHaveLength(40);
  });

  test("renders a mobileconfig payload", () => {
    const config = buildMobileConfig({
      accountName: "Acme Directory",
      serverUrl: "https://contacts.example.com",
      username: "acme-user",
      password: "secret",
    });

    expect(config).toContain("com.apple.carddav.account");
    expect(config).toContain("contacts.example.com");
  });
});
