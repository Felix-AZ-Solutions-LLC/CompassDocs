// The What's new page (STYLEGUIDE §What's new): the workspace's mark, what
// changed for this person in one card per audience, and one button on. No
// app shell: it stands between signing in and the work, so it offers one way
// on. Everything on it is plain text. Server-safe.

import Link from "next/link";
import { Gift } from "lucide-react";
import { Brand } from "@/components/Brand";
import { Button } from "@/components/Button";
import { CARD_CLASS } from "@/components/Card";
import { EmptyState } from "@/components/form";
import { SectionHeading } from "@/components/Heading";
import type { Audience, NewsCard, NewsItem } from "@/lib/whats-new/select";
import { NewsPicture } from "./NewsPicture";

const AUDIENCE_LABEL: Record<Audience, string> = {
  admins: "For admins",
  agents: "For helpdesk agents",
  everyone: "For everyone",
};

export interface EarlierRelease {
  version: string;
  title: string;
  date: string;
  items: NewsItem[];
}

function ItemLink({ item }: { item: NewsItem }) {
  if (!item.link) return null;
  return (
    <p className="mt-2 text-sm font-semibold print:hidden">
      <Link href={item.link.href} prefetch={false} className="link">
        {item.link.label}
      </Link>
    </p>
  );
}

/** The items beside or under the lead: two columns where there is room (on paper real columns, which break between items). */
function ItemGrid({ items, as: Title = "h3" }: { items: NewsItem[]; as?: "h3" | "h4" }) {
  return (
    <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 print:block print:columns-2">
      {items.map((item, i) => (
        <div key={i} className="min-w-0 break-inside-avoid print:mb-4">
          <Title className="text-base font-semibold text-slate-900">{item.title}</Title>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{item.text}</p>
          <ItemLink item={item} />
        </div>
      ))}
    </div>
  );
}

function AudienceCard({ card }: { card: NewsCard }) {
  const { lead, items, audience } = card;
  const id = `whats-new-${audience}`;
  return (
    <section aria-labelledby={id} data-testid={id} className={`${CARD_CLASS} p-5 sm:p-8`}>
      <h2 id={id} className="break-after-avoid text-sm font-semibold text-compass-700">
        {AUDIENCE_LABEL[audience]}
      </h2>
      <div className="mt-5 grid items-center gap-6 md:grid-cols-2 md:gap-8 print:block print:break-inside-avoid">
        <div className={`min-w-0 ${lead.picture ? "" : "md:col-span-2"}`}>
          <h3 className="text-balance text-xl font-bold text-slate-900">{lead.title}</h3>
          <p className="mt-2 text-base leading-relaxed text-slate-700">{lead.text}</p>
          <ItemLink item={lead} />
        </div>
        {lead.picture && <NewsPicture name={lead.picture} />}
      </div>
      {items.length > 0 && (
        <div className="mt-7">
          <ItemGrid items={items} />
        </div>
      )}
    </section>
  );
}

export function WhatsNewView({
  brand,
  version,
  opened,
  since,
  cards,
  earlier,
  next,
  home,
}: {
  brand: { name: string; logoUrl?: string };
  /** The running version. */
  version: string;
  /** "after-update": it opened by itself. "again": the person opened it. */
  opened: "after-update" | "again";
  /** The version they last saw, when what changed spans several. */
  since: string | null;
  cards: NewsCard[];
  earlier: EarlierRelease[];
  /** Where the button goes: always a page of the app. */
  next: string;
  home: "app" | "desk";
}) {
  const lead = opened === "after-update" ? `Your workspace was updated to ${version}.` : `Your workspace runs ${version}.`;
  const rest = cards.length
    ? `Here's what changed for you${since ? ` since ${since}` : ""}.`
    : earlier.length
      ? "It has nothing new for you. Here's what came before it."
      : "";
  const path = next.split(/[?#]/)[0];
  const onward = path === "/account" ? "Back to your account" : path === "/desk" || path.startsWith("/desk/") ? "Continue to the desk" : "Continue to CompassDocs";
  return (
    <div className="min-h-screen bg-canvas print:min-h-0">
      <header className="flex border-b border-slate-200 bg-surface px-4 py-3 sm:px-8">
        <Brand name={brand.name} logoUrl={brand.logoUrl} />
      </header>
      <main id="main" className="mx-auto max-w-standalone space-y-6 px-4 py-8 sm:px-6 sm:py-12">
        <div className="flex flex-wrap items-end justify-between gap-5 pb-2">
          <div className="min-w-0 flex-1 basis-80">
            <h1 className="text-balance text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">What&apos;s new in CompassDocs</h1>
            <p className="mt-2 text-base text-slate-700">
              {lead} {rest}
            </p>
          </div>
          <Button href={next} prefetch={false} size="lg" className="max-sm:w-full print:hidden">
            {onward}
          </Button>
        </div>

        {cards.map((card) => (
          <AudienceCard key={card.audience} card={card} />
        ))}
        {!cards.length && !earlier.length && <EmptyState icon={<Gift />} title="Nothing new yet" body="When an update changes something for you, it shows here." />}

        {earlier.length > 0 && (
          <section aria-labelledby="whats-new-earlier" className="pt-4">
            <SectionHeading id="whats-new-earlier">Earlier updates</SectionHeading>
            <div className="space-y-4">
              {earlier.map((r) => (
                <article key={r.version} className={`${CARD_CLASS} p-5`}>
                  <h3 className="text-base font-semibold text-slate-900">{r.title}</h3>
                  <p className="mb-4 mt-0.5 text-xs text-slate-500">
                    {r.version} · {r.date}
                  </p>
                  <ItemGrid items={r.items} as="h4" />
                </article>
              ))}
            </div>
          </section>
        )}

        <p className="pt-2 text-sm text-slate-500 print:hidden">
          {opened === "again"
            ? "After an update that changes something for you, this page opens once by itself."
            : home === "desk"
              ? "You'll see this page once. To read it again, open your menu at the top of the desk and choose What's new."
              : "You'll see this page once. To read it again, choose your picture at the bottom of the sidebar, then What's new."}
        </p>
      </main>
    </div>
  );
}
