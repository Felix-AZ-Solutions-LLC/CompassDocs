"use client";

// Files on a portal request or reply (components/files): picked, pasted or
// dropped here, held until the message is sent (they travel with it, nothing
// is uploaded ahead), shown as chips that fill as the message goes up. Five
// files of up to 10 MB; the server checks the same and the contact's daily
// quota, and its refusal shows under the box.

import { useFileList, type Files } from "@/components/files/use-file-list";

export const PORTAL_MAX_FILES = 5;
export const PORTAL_MAX_MB = 10;

export function usePortalFiles(): Files<File> {
  return useFileList<File>({
    max: PORTAL_MAX_FILES,
    tooMany: `Attach up to ${PORTAL_MAX_FILES} files at a time.`,
    check: (f) => (f.size > PORTAL_MAX_MB * 1024 * 1024 ? `“${f.name}” is too big. Files can be up to ${PORTAL_MAX_MB} MB.` : f.size === 0 ? `“${f.name}” is empty.` : null),
  });
}
