import "server-only";

// A person's profile for one viewer (1.29.12): the page at /directory/[id]
// and the pane beside the Directory's list are drawn from this, so a detail
// kept from someone is kept from both. A hidden person has no profile.

import QRCode from "qrcode";
import { getAppSettings } from "./settings-store";
import { getSetting, listDocumentsByAuthor, listLinkedUserNames } from "./db";
import { draftScopeFor, spaceScopeFor, userHolds } from "./access";
import { findScopeFor } from "./handbook-visibility";
import { listFields, listPeople, personPhotoLarge, type DirectoryPerson } from "./directory";
import { getDirectoryGraphConfig } from "./directory-config";
import { EDIT_PERMISSION, openCorrections, waitingFrom } from "./directory-corrections";
import { correctableFields } from "./directory-corrections-shared";
import { displayValue, formatDateValue, parseDateValue } from "./directory-display";
import { officeBlock, officeKeyOf, officeProfileFor } from "./directory-offices";
import { getOfficeConfig } from "./directory-offices-store";
import { buildOrgChart, chainAbove, managerField, peersOf, teamBelow } from "./directory-org";
import { peopleForViewer, personForViewer, viewerScope } from "./directory-viewer";
import { eePresent, featureEnabled } from "./ee";
import { buildVCard } from "./vcard";
import { originForDomain } from "./workspace-origin";
import type { ProfileData, TeamPerson } from "./directory-profile-shared";
import type { SessionUser } from "./types";

/** `stored` as the database has it; the redaction is made here. */
export async function profileFor(user: SessionUser, stored: DirectoryPerson | undefined): Promise<ProfileData | null> {
  if (!stored || stored.hidden) return null;
  const scope = await viewerScope(user, await listFields());
  const person = personForViewer(scope, stored);
  const fields = scope.fields;
  const mf = managerField(fields);
  const [offices, settings, domain, large, everyone, edits, reads, waiting] = await Promise.all([
    getOfficeConfig(),
    getAppSettings(),
    getSetting("custom_domain"),
    personPhotoLarge(person.id),
    // Only the org chart needs the others.
    mf ? listPeople({ photoUrls: true }).then((all) => peopleForViewer(scope, all)) : [],
    userHolds(user, EDIT_PERMISSION, { legacyMin: "admin" }),
    userHolds(user, "directory.read", { legacyMin: "viewer" }),
    waitingFrom(user.id, person.id),
  ]);

  // Where they sit in the org chart, when the directory has one.
  const chart = mf ? buildOrgChart(everyone, fields) : null;
  const slim = (p: DirectoryPerson): TeamPerson => ({ id: p.id, name: p.name, title: p.title, photo: p.photo });
  const levels = chart ? teamBelow(chart, person.id) : [];

  const officeField = fields.find((f) => f.key === "office");
  const profile = officeProfileFor(offices, officeKeyOf(person.office, officeField));
  const block = profile ? officeBlock(profile, offices.fields, officeField) : null;
  const pick = (re: RegExp) => block?.rows.find((r) => re.test(r.label))?.value;

  const startField = fields.find((f) => f.kind === "date" && f.date_role === "start");
  const started = startField ? (person.custom?.[startField.key] ?? "") : "";
  const start = parseDateValue(started);
  const tenure = start?.y ? tenureLabel(start.y, start.m, start.d) : "";

  // The QR code carries the card itself (no photo: it would not scan), so a
  // phone camera adds the contact with no app and no account.
  const origin = originForDomain(domain) ?? "";
  const card = buildVCard({
    person,
    fields,
    company: settings.company_name || "",
    profileUrl: origin ? `${origin}/directory/${person.id}` : "",
    office: block ? { name: block.name, address: pick(/address/i), phone: pick(/main|phone|line/i), fax: pick(/fax/i) } : null,
    photo: false,
  });
  const microsoft = person.source === "graph";

  return {
    id: person.id,
    name: person.name,
    title: person.title,
    department: person.department,
    photo: person.photo ? `/api/directory/${person.id}/photo?size=large&v=${Math.floor((Date.parse(person.updated_at) || 0) / 1000)}` : "",
    photoLarge: !!large,
    email: person.email,
    phone: person.phone,
    mobile: person.mobile,
    office: officeField ? displayValue(officeField, person.office) : person.office,
    ...(tenure ? { tenure: { label: tenure, date: formatDateValue(started) } } : {}),
    microsoft,
    presence: microsoft && eePresent() && (await featureEnabled("directory_sync")) && (await getDirectoryGraphConfig()).presence,
    // Both directions: "Assistant: Dana" on the attorney, "Assists: Amy, Bob" on Dana. The manager field is the Team block.
    people: [false, true].flatMap((inverse) =>
      fields
        .filter((f) => f.kind === "people" && f.key !== mf?.key)
        .map((f) => ({
          key: f.key,
          label: inverse ? f.inverse_label || `${f.label} to` : f.label,
          refs: ((inverse ? person.linked_by : person.links)[f.key] ?? []).map((r) => ({ id: r.id, name: r.name })),
          inverse,
        }))
        .filter((l) => l.refs.length)
    ),
    details: fields
      .filter((f) => !f.builtin && f.kind !== "people" && person.custom?.[f.key])
      .map((f) => ({ field: f, value: person.custom[f.key], shown: displayValue(f, person.custom[f.key]) })),
    ...(block?.rows.length ? { officeBlock: { name: block.name, rows: block.rows } } : {}),
    ...(chart && mf
      ? {
          team: {
            chain: chainAbove(chart, person.id).map(slim),
            reports: (levels[0]?.people ?? []).map(slim),
            size: levels.reduce((n, l) => n + l.people.length, 0),
            peers: peersOf(chart, person.id).map(slim),
            labels: { manager: mf.label, reports: mf.inverse_label || "Direct reports" },
          },
        }
      : {}),
    qr: await QRCode.toDataURL(card, { margin: 1, width: 220, errorCorrectionLevel: "M" }).catch(() => ""),
    // What the corrections route asks for; whoever edits has the editor instead.
    correctable: edits || !reads ? [] : correctableFields(person, fields, scope.hidden),
    waiting,
    ...(edits ? { corrections: await openCorrections(person.id) } : {}),
    // The editor is a page of the settings, with a right of its own.
    ...(edits && (await userHolds(user, "directory.sync_manage", { legacyMin: "admin" })) ? { editHref: `/admin/directory?edit=${person.id}` } : {}),
  };
}

/** The documents credited to them that this viewer can find. */
export async function documentsBy(user: SessionUser, person: { id: number; name: string }) {
  const aliases = [...new Set([person.name, ...(await listLinkedUserNames(person.id))])];
  // Handbooks 1.18.0 (H6): handbook-only documents stay out of a reader's list.
  return listDocumentsByAuthor(aliases, await draftScopeFor(user), await spaceScopeFor(user), await findScopeFor(user));
}

/** "Since May 2020 · 6 years", or "Started this month" (or last month) for a new hire. */
export function tenureLabel(y: number, m: number, d: number, now: Date = new Date()): string {
  const months = (now.getFullYear() - y) * 12 + (now.getMonth() + 1 - m) - (now.getDate() < d ? 1 : 0);
  if (months < 0) return "";
  const since = `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${y}`;
  if (months < 1) return m === now.getMonth() + 1 ? "Started this month" : "Started last month";
  const years = Math.floor(months / 12);
  return years >= 1 ? `Since ${since} · ${years} ${years === 1 ? "year" : "years"}` : `Since ${since} · ${months} ${months === 1 ? "month" : "months"}`;
}
