// The same page at an address inside the desk: the installed desk app only
// covers /desk, and any other address would open with a browser bar.

import type { Metadata } from "next";
import { deskPwaMetadata } from "@/components/helpdesk/desk/pwa/metadata";
import { WhatsNewScreen, type WhatsNewSearch } from "../../screen";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "What's new", robots: { index: false, follow: false }, ...deskPwaMetadata };

export default function DeskWhatsNewPage({ searchParams }: { searchParams: WhatsNewSearch }) {
  return <WhatsNewScreen home="desk" searchParams={searchParams} />;
}
