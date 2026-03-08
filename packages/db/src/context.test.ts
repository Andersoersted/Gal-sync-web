import { describe, expect, test } from "bun:test";

import { makePublicId, slugify } from "./utils";

describe("db utilities", () => {
  test("slugify normalises tenant names", () => {
    expect(slugify(" ACME North / Europe ")).toBe("acme-north-europe");
  });

  test("makePublicId prefixes random ids", () => {
    expect(makePublicId("ten")).toMatch(/^ten_[a-f0-9]{20}$/);
  });
});
