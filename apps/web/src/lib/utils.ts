import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function isOpsHostname(hostname: string): boolean {
  return hostname.startsWith("ops.");
}

export function downloadTextFile(filename: string, contents: string): void {
  const blob = new Blob([contents], { type: "application/x-apple-aspen-config" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
