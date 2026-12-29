"use client";

// "New document" starts where you are (1.29.5): on a space's page, or a
// document's (its editor and history too), the new one starts in that space,
// with the space's template. Anywhere else, or in a space the person can't
// write in, the page itself picks one (doc/new).

import { usePathname } from "next/navigation";
import { usePlace, type Place } from "./nav-place";

export function newDocumentHref(pathname: string, place: Pick<Place, "spaceId" | "docId"> | null, spaces: { id: number; slug: string }[]): string {
  const [, root, name] = pathname.split("/");
  const space =
    root === "spaces"
      ? spaces.find((s) => s.slug === decodeURIComponent(name ?? ""))
      : root === "doc" && place && String(place.docId) === name
        ? spaces.find((s) => s.id === place.spaceId)
        : undefined;
  return space ? `/doc/new?space=${encodeURIComponent(space.slug)}` : "/doc/new";
}

export function useNewDocumentHref(spaces: { id: number; slug: string }[]): string {
  return newDocumentHref(usePathname(), usePlace(), spaces);
}
