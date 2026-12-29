"use client";

// Files on a portal request or reply (components/files): picked, pasted or
// dropped here, held until the message is sent (they travel with it, nothing
// is uploaded before Send), shown as chips that fill as the message goes up.
// How many and how large is the admin's setting (1.29.7, Desk settings,
// Customer portal): the page hands it over; the server checks the same and
// the contact's daily quota, and its refusal shows under the box.

import { useFileList, type Files } from "@/components/files/use-file-list";

export interface PortalFileLimits {
  files: number;
  mb: number;
}

/** What the picker's row says beside the paperclip. */
export const portalFilesHint = ({ files, mb }: PortalFileLimits) => (files === 1 ? `One file, up to ${mb} MB` : `Up to ${files} files, ${mb} MB each`);

export function usePortalFiles({ files, mb }: PortalFileLimits): Files<File> {
  return useFileList<File>({
    max: files,
    tooMany: `Attach up to ${files} ${files === 1 ? "file" : "files"} at a time.`,
    check: (f) => (f.size > mb * 1024 * 1024 ? `“${f.name}” is too big. Files can be up to ${mb} MB.` : f.size === 0 ? `“${f.name}” is empty.` : null),
  });
}
