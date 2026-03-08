import { describe, expect, test } from "vitest";

import { isOpsHostname } from "./utils";

describe("host mode detection", () => {
  test("detects ops subdomains", () => {
    expect(isOpsHostname("ops.example.com")).toBe(true);
    expect(isOpsHostname("portal.example.com")).toBe(false);
  });
});
