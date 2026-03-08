import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { CardDavPrincipal } from "@galsync/db";

import { buildVCard } from "./vcard";

type MaterializedContact = {
  externalId: string;
  displayName: string;
  firstName?: string | null;
  lastName?: string | null;
  companyName?: string | null;
  department?: string | null;
  jobTitle?: string | null;
  email?: string | null;
  mobilePhone?: string | null;
  businessPhone?: string | null;
  photoContentType?: string | null;
  photoBase64?: string | null;
};

export async function materializeTenantAddressBooks(input: {
  storageRoot: string;
  tenantName: string;
  principals: CardDavPrincipal[];
  contacts: MaterializedContact[];
}): Promise<void> {
  await mkdir(input.storageRoot, { recursive: true });

  for (const principal of input.principals) {
    const principalDir = join(input.storageRoot, principal.username);
    const addressbookDir = join(principalDir, "gal");

    await mkdir(addressbookDir, { recursive: true });
    await writeFile(
      join(addressbookDir, ".Radicale.props"),
      JSON.stringify(
        {
          "D:displayname": `${input.tenantName} Directory`,
          tag: "VADDRESSBOOK",
        },
        null,
        2,
      ),
      "utf8",
    );

    const expectedFiles = new Set<string>([".Radicale.props"]);

    for (const contact of input.contacts) {
      const fileName = `${sanitiseFileName(contact.externalId)}.vcf`;
      expectedFiles.add(fileName);

      await writeFile(
        join(addressbookDir, fileName),
        buildVCard({
          displayName: contact.displayName,
          firstName: contact.firstName,
          lastName: contact.lastName,
          companyName: contact.companyName,
          department: contact.department,
          jobTitle: contact.jobTitle,
          email: contact.email,
          mobilePhone: contact.mobilePhone,
          businessPhone: contact.businessPhone,
          photoContentType: contact.photoContentType,
          photoBase64: contact.photoBase64,
        }),
        "utf8",
      );
    }

    const existingFiles = await readdir(addressbookDir);
    await Promise.all(
      existingFiles
        .filter((entry) => !expectedFiles.has(entry))
        .map((entry) => rm(join(addressbookDir, entry), { force: true, recursive: true })),
    );
  }
}

function sanitiseFileName(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}
