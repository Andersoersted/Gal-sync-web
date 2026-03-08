type Contact = {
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

export function buildVCard(contact: Contact): string {
  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${escapeVCard(contact.displayName)}`,
    `N:${escapeVCard(contact.lastName ?? "")};${escapeVCard(contact.firstName ?? "")};;;`,
  ];

  if (contact.companyName) {
    lines.push(`ORG:${escapeVCard(contact.companyName)}`);
  }

  if (contact.department) {
    lines.push(`X-DEPARTMENT:${escapeVCard(contact.department)}`);
  }

  if (contact.jobTitle) {
    lines.push(`TITLE:${escapeVCard(contact.jobTitle)}`);
  }

  if (contact.email) {
    lines.push(`EMAIL;TYPE=INTERNET:${escapeVCard(contact.email)}`);
  }

  if (contact.mobilePhone) {
    lines.push(`TEL;TYPE=CELL:${escapeVCard(contact.mobilePhone)}`);
  }

  if (contact.businessPhone) {
    lines.push(`TEL;TYPE=WORK:${escapeVCard(contact.businessPhone)}`);
  }

  if (contact.photoBase64) {
    lines.push(`PHOTO;ENCODING=b;TYPE=${toVCardPhotoType(contact.photoContentType)}:${contact.photoBase64}`);
  }

  lines.push("END:VCARD");
  return foldVCardLines(lines).join("\r\n");
}

function toVCardPhotoType(contentType: string | null | undefined): string {
  const subtype = contentType?.split("/")[1]?.trim();
  return subtype ? subtype.toUpperCase() : "JPEG";
}

function escapeVCard(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,")
    .replaceAll("\n", "\\n");
}

function foldVCardLines(lines: string[]): string[] {
  const output: string[] = [];

  for (const line of lines) {
    if (line.length <= 75) {
      output.push(line);
      continue;
    }

    let start = 0;
    output.push(line.slice(start, start + 75));
    start += 75;

    while (start < line.length) {
      output.push(` ${line.slice(start, start + 74)}`);
      start += 74;
    }
  }

  return output;
}
