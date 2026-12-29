// What's new, for one person: shared by /whats-new and /desk/whats-new (the
// same page inside the installed desk's own scope). lib/whats-new says who
// sees what; components/whats-new draws it.
//
//   ?from=1.26.0   opened by itself after an update: everything newer than
//                  that version ("0": only the running one's)
//   ?next=/path    where Continue goes (reduced to a page of the app)
//
// Both are only a view of the person's own news, so a hand-written address
// shows nothing they could not already read.

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { requireUser } from "@/lib/auth";
import { resolveDarkStyle } from "@/lib/dark-style";
import { formatDay, settingsForUser } from "@/lib/format";
import { isPrefetch } from "@/lib/helpdesk/help-centre";
import { safeReturnPath } from "@/lib/return-to";
import { getAppSettings } from "@/lib/settings-store";
import { currentVersion } from "@/lib/version";
import { WHATS_NEW_PATH, markWhatsNewSeen, newsViewer, whatsNewReleases, type WhatsNewHome } from "@/lib/whats-new";
import { MAX_EARLIER, newsCards, parseFrom, releasesFor, releasesSince } from "@/lib/whats-new/select";
import { DarkStyleSync } from "@/components/DarkStyleSync";
import { UiScaleSync } from "@/components/UiScale";
import { WhatsNewView } from "@/components/whats-new/WhatsNewView";
import { linkOpener, withOpenLinks } from "./links";

export type WhatsNewSearch = Promise<{ from?: string | string[]; next?: string | string[] }>;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function WhatsNewScreen({ home, searchParams }: { home: WhatsNewHome; searchParams: WhatsNewSearch }) {
  const user = await requireUser(home === "desk" ? "desk" : "app");
  const [query, viewer, settings] = await Promise.all([searchParams, newsViewer(user), getAppSettings()]);
  // The desk's address is for people with the desk.
  if (home === "desk" && !viewer.desk) redirect(WHATS_NEW_PATH.app);

  const running = currentVersion();
  const from = parseFrom(one(query.from));
  const mine = await withOpenLinks(releasesFor(whatsNewReleases(running), viewer), await linkOpener(user));
  const shown = releasesSince(mine, from ?? null, running);
  const earlier = mine.filter((r) => !shown.includes(r)).slice(0, MAX_EARLIER);

  // Seen once it is shown, whatever happens to the tab afterwards.
  if (!user.support && !isPrefetch(await headers())) {
    await markWhatsNewSeen(user.id, running).catch((e) => console.error("[whats-new] couldn't record that it was seen:", e));
  }

  const start = home === "desk" ? "/desk" : "/";
  const next = safeReturnPath(one(query.next), start);
  const loops = Object.values(WHATS_NEW_PATH).some((p) => next.split(/[?#]/)[0] === p);
  const display = settingsForUser(settings, user);

  return (
    <>
      <UiScaleSync accountPref={user.ui_scale} />
      <DarkStyleSync style={resolveDarkStyle(user.dark_style, settings.dark_style)} pref={user.dark_style ?? "workspace"} />
      <WhatsNewView
        brand={{ name: settings.company_name, logoUrl: settings.logo_url || undefined }}
        version={running}
        // Opened by itself, or opened again by hand.
        opened={from === undefined ? "again" : "after-update"}
        since={from && shown.length > 1 ? from : null}
        cards={newsCards(shown)}
        earlier={(from === undefined || !shown.length ? earlier : []).map((r) => ({ version: r.version, title: r.title ?? "", date: formatDay(r.date, display), items: r.items ?? [] }))}
        next={loops ? start : next}
        home={home}
      />
    </>
  );
}
