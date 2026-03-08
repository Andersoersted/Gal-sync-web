import { describe, expect, test } from "bun:test";

import { buildVCard } from "./vcard";

describe("vcard generation", () => {
  test("renders a basic vcard payload", () => {
    const card = buildVCard({
      displayName: "Jane Doe",
      firstName: "Jane",
      lastName: "Doe",
      email: "jane@example.com",
      mobilePhone: "+4511122233",
    });

    expect(card).toContain("BEGIN:VCARD");
    expect(card).toContain("FN:Jane Doe");
    expect(card).toContain("EMAIL;TYPE=INTERNET:jane@example.com");
  });

  test("preserves the photo MIME subtype when embedding contact photos", () => {
    const card = buildVCard({
      displayName: "Jane Doe",
      photoContentType: "image/png",
      photoBase64: "ZmFrZS1pbWFnZQ==",
    });

    expect(card).toContain("PHOTO;ENCODING=b;TYPE=PNG:ZmFrZS1pbWFnZQ==");
  });
});
