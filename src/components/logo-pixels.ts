"use client";

// The pixels of a logo, for lib/logo-look canBeSeen: drawn small on a canvas
// nobody sees. null when it can't be read (no canvas, a broken picture, or
// one on another site, which a browser won't hand over).

import { useEffect, useState } from "react";
import type { Pixels } from "@/lib/logo-look";

const LONG_EDGE = 96;

export async function readPixels(address: string): Promise<Pixels | null> {
  try {
    const img = new Image();
    img.src = address;
    await img.decode();
    const scale = Math.min(1, LONG_EDGE / Math.max(img.naturalWidth, img.naturalHeight, 1));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  } catch {
    return null;
  }
}

/** The same, for a picture on the page; null until it is read. */
export function usePixels(address: string | undefined): Pixels | null {
  const [read, setRead] = useState<{ address: string; px: Pixels | null } | null>(null);
  useEffect(() => {
    if (!address) return;
    let gone = false;
    void readPixels(address).then((px) => {
      if (!gone) setRead({ address, px });
    });
    return () => {
      gone = true;
    };
  }, [address]);
  return read && read.address === address ? read.px : null;
}
