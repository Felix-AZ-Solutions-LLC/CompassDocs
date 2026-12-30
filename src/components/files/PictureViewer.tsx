"use client";

// The pictures of a page, one at a time over it (1.29.8, STYLEGUIDE.md
// "Opening a file"): next and previous, zoom, Download and the picture in a
// tab of its own. Escape closes it and focus goes back to what opened it
// (<Modal>, through the Lightbox). The server decides from the bytes whether
// a file is a picture (lib/file-preview); one that isn't says so here.

import { useEffect, useState } from "react";
import { Download, ExternalLink } from "lucide-react";
import { LIGHTBOX_CONTROL, Lightbox } from "@/components/Lightbox";
import { PREVIEW_PARAM, previewHref } from "@/lib/file-preview-shared";

export interface ViewerPicture {
  /** The file's own address, the one that downloads it. */
  href: string;
  name: string;
}

export function PictureViewer({ pictures, at, onAt, onClose }: { pictures: ViewerPicture[]; /** The one shown; null: closed. */ at: number | null; onAt: (at: number) => void; onClose: () => void }) {
  const pic = at === null ? undefined : pictures[at];
  const [failed, setFailed] = useState("");
  useEffect(() => setFailed(""), [pic?.href]);
  if (at === null || !pic) return null;
  return (
    <Lightbox
      open
      onClose={onClose}
      label={pic.name}
      steps={{ at, of: pictures.length, name: pic.name, go: onAt }}
      actions={
        <>
          <a href={previewHref(pic.href)} target="_blank" rel="noopener noreferrer" data-tt="Open in a new tab" aria-label="Open in a new tab" className={LIGHTBOX_CONTROL}>
            <ExternalLink className="h-4 w-4" aria-hidden />
          </a>
          <a href={pic.href} download={pic.name} data-tt="Download" aria-label={`Download ${pic.name}`} className={LIGHTBOX_CONTROL}>
            <Download className="h-4 w-4" aria-hidden />
          </a>
        </>
      }
    >
      {failed === pic.href ? (
        <p className="rounded-lg bg-dark-panel-raised px-4 py-3 text-sm text-slate-200">This picture can&apos;t be shown here. Download it to open it.</p>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={pic.href}
          src={`${pic.href}${pic.href.includes("?") ? "&" : "?"}${PREVIEW_PARAM}=media`}
          alt={pic.name}
          draggable={false}
          onError={() => setFailed(pic.href)}
          className="max-h-[80vh] max-w-[90vw] select-none rounded-lg shadow-2xl"
        />
      )}
    </Lightbox>
  );
}
