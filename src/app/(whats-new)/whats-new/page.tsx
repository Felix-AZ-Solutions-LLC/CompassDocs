import { WhatsNewScreen, type WhatsNewSearch } from "../screen";

export const dynamic = "force-dynamic";
export const metadata = { title: "What's new", robots: { index: false, follow: false } };

export default function WhatsNewPage({ searchParams }: { searchParams: WhatsNewSearch }) {
  return <WhatsNewScreen home="app" searchParams={searchParams} />;
}
