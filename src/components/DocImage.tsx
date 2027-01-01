"use client";

// Inline document image: honors an author-chosen display width and opens the
// viewer on click (1.36.0: every picture of the document is in it, in order,
// with Previous and Next, and what the author wrote about each). The width
// travels in the markdown image *title* as "w=NN%" (e.g.
// ![shot](/api/attachments/3 "w=50%")): still plain CommonMark, so the
// content renders sanely in any other markdown tool.

import { useRef, useState } from "react";
import { Lightbox } from "./Lightbox";

export function parseImageWidth(title?: string | null): string | undefined {
  const m = /^w=(\d{1,3})%$/.exec(title ?? "");
  if (!m) return undefined;
  const pct = Math.min(100, Math.max(5, Number(m[1])));
  return `${pct}%`;
}

interface Picture {
  src: string;
  alt: string;
  /** What the author wrote about it: its title, else its alternative text. */
  caption: string;
}

/** The pictures of the text this one is in, as they come, hidden tabs and closed accordions included. */
function picturesAround(img: HTMLImageElement): { all: Picture[]; at: number } {
  const text = img.closest("article, .doc-prose") ?? document.body;
  const els = [...text.querySelectorAll<HTMLImageElement>("img[data-picture]")];
  return {
    all: els.map((i) => ({ src: i.getAttribute("src") ?? "", alt: i.alt, caption: i.dataset.picture || i.alt })),
    at: els.indexOf(img),
  };
}

export function DocImage({ src, alt, title, linked = false }: { src: string; alt?: string; title?: string; /** In a link: a click follows it. */ linked?: boolean }) {
  const ref = useRef<HTMLImageElement>(null);
  const [view, setView] = useState<{ all: Picture[]; at: number } | null>(null);
  const width = parseImageWidth(title);
  const words = width ? "" : title || "";

  if (linked) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={alt || ""} title={words || undefined} style={width ? { width } : undefined} />;
  }

  const open = () => ref.current && setView(picturesAround(ref.current));
  const pic = view?.all[view.at];
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={ref}
        src={src}
        alt={alt || ""}
        title={words || undefined}
        style={width ? { width } : undefined}
        data-picture={words}
        className="cursor-zoom-in"
        role="button"
        tabIndex={0}
        aria-label={alt || words ? `Enlarge picture: ${alt || words}` : "Enlarge picture"}
        onClick={open}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          open();
        }}
      />
      {view && pic && (
        <Lightbox
          open
          onClose={() => setView(null)}
          label={pic.caption || "Picture"}
          steps={{ at: view.at, of: view.all.length, name: pic.caption, go: (at) => setView({ ...view, at }) }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={view.at} src={pic.src} alt={pic.alt} draggable={false} className="max-h-[78vh] max-w-[92vw] select-none rounded-lg bg-surface shadow-2xl" />
        </Lightbox>
      )}
    </>
  );
}
