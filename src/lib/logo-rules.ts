// What a workspace logo may be (1.29.14): said beside the drop area, checked
// there before anything is sent, and by the server. Pure.

export const LOGO_TYPES: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/x-icon": ".ico",
  "image/vnd.microsoft.icon": ".ico",
};
export const LOGO_MAX_BYTES = 1024 * 1024;
export const LOGO_WRONG_TYPE = "Use a PNG, JPEG, GIF, WebP, or ICO image.";
export const LOGO_TOO_BIG = "Logos are limited to 1 MB.";

/** Why this file can't be the logo, or undefined. */
export function logoProblem(file: { type: string; size: number }): string | undefined {
  if (!LOGO_TYPES[(file.type || "").toLowerCase()]) return LOGO_WRONG_TYPE;
  if (file.size > LOGO_MAX_BYTES) return LOGO_TOO_BIG;
}
