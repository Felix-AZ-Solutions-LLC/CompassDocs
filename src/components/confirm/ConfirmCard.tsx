"use client";

// The one confirmation there is (1.39.0, STYLEGUIDE §One confirmation): the
// card a person confirms on that they have read something. A document on its
// own page or in a handbook (AckCard) and a handbook as a whole
// (HandbookConfirm) are this card with their own words in it; what is sent,
// what is recorded and who may confirm are theirs. Always in this order: what
// it is about, when it is due, why it is asked again, the statement, the
// version, what changed, the signature when one is asked, the button.
//
// The statement is printed beside the button, so pressing the button is the
// attestation: no dialog, no box to tick first. The one thing that holds the
// button back is a signature that isn't there yet, and then it stays focusable
// (aria-disabled) with the reason under it.

import { useId, useState, type ReactNode, type Ref } from "react";
import Link from "next/link";
import { CalendarClock, CircleAlert, CircleCheckBig, ClipboardCheck, PenLine, ShieldCheck } from "lucide-react";
import { Button } from "@/components/Button";
import { CARD_CLASS } from "@/components/Card";
import { chipClass } from "@/components/Chip";
import { CardTitle, SubHeading } from "@/components/Heading";
import { Field, TextInput } from "@/components/form";
import type { DueTone } from "@/lib/ack-due";
import { SIGN_FIRST_HELP, nameKey } from "@/lib/handbook-confirm-shared";
import { CONFIRM_SECTION_ID } from "@/lib/use-reached-end";

/** The words on the button, wherever something is confirmed. */
export const CONFIRM_BUTTON = "I've read and understood this";

/** What was typed to sign; the password is "" for an account without one. */
export interface Signed {
  name: string;
  password: string;
}

/** A statement's Markdown at the card's own size. !important: the prose rules in globals.css are unlayered. */
export const STATEMENT_TEXT = "[&_.doc-prose]:text-sm! [&_.doc-prose]:leading-6! [&_.doc-prose]:text-slate-600! [&_.doc-prose_p]:my-0!";

export function ConfirmCard({
  what,
  cardRef,
  done = null,
  due = null,
  reason,
  statement,
  lines = [],
  more,
  signature = null,
  before,
  busy,
  onConfirm,
  foot,
}: {
  /** "document", "handbook": the title says "Confirm you've read this …". */
  what: string;
  /** Focus goes here once it is confirmed. */
  cardRef: Ref<HTMLElement>;
  /** It is confirmed: the sentence, what stands under it, and the button's words when the newer text may be confirmed as well. */
  done?: { sentence: string; children?: ReactNode; again?: string | null } | null;
  due?: { tone: DueTone; label: string } | null;
  /** Why it is asked again. */
  reason?: string | null;
  statement: ReactNode;
  /** Small print under the statement: the version, its dates. */
  lines?: (string | null)[];
  /** Under those, as wide as the card: what changed, statements in a policy's own words. */
  more?: ReactNode;
  /** A typed signature is asked: the name it must match, whether the account has a password, and why it is asked. */
  signature?: { readerName: string; localAccount: boolean; why?: string } | null;
  /** The last sentence before the button. */
  before?: string | null;
  busy: boolean;
  /** True once it is recorded. Called only with a name that matches, when one is asked. */
  onConfirm: (signed: Signed) => Promise<boolean>;
  /** Under the card's own, in both states: the way back. */
  foot?: ReactNode;
}) {
  const helpId = useId();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const signed = !signature || (name.trim() !== "" && nameKey(name) === nameKey(signature.readerName));
  const titleId = `${CONFIRM_SECTION_ID}-title`;

  async function press() {
    if (!signed) return;
    if (await onConfirm({ name: name.trim(), password })) setPassword("");
  }

  const sign = signature && (
    <SignToConfirm
      className="mt-5"
      readerName={signature.readerName}
      localAccount={signature.localAccount}
      why={signature.why}
      name={name}
      onName={setName}
      password={password}
      onPassword={setPassword}
      busy={busy}
    />
  );
  const gate = signed ? {} : ({ "aria-disabled": true, "aria-describedby": helpId } as const);
  const held = "aria-disabled:cursor-not-allowed aria-disabled:opacity-60";
  const help = !signed && (
    <p id={helpId} className="mt-2 text-xs text-slate-500">
      {SIGN_FIRST_HELP}
    </p>
  );

  return (
    <section
      id={CONFIRM_SECTION_ID}
      ref={cardRef}
      tabIndex={-1}
      aria-labelledby={titleId}
      // scroll-mt-20 is the 5rem the headings use to clear the slim bar.
      className={`${CARD_CLASS} mt-10 scroll-mt-20 p-6 print:hidden sm:p-8`}
    >
      <div className="flex flex-col items-center text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-compass-50 text-compass-600">
          {done ? <CircleCheckBig className="h-6 w-6 text-emerald-500" aria-hidden /> : <ShieldCheck className="h-6 w-6" aria-hidden />}
        </span>
        <CardTitle as="h2" id={titleId} className="mt-3">
          {done ? "Confirmation recorded" : `Confirm you've read this ${what}`}
        </CardTitle>

        {done ? (
          <>
            <p className="mt-2 max-w-md text-sm text-slate-600">{done.sentence}</p>
            {/* The reader's own record: every policy they must confirm, with the evidence and prior cycles. */}
            <Link href="/compliance/person/me" className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-compass-700 hover:underline">
              <ClipboardCheck className="h-4 w-4" aria-hidden />
              View your record
            </Link>
            {done.children}
            {done.again && (
              <>
                {sign}
                <Button variant="secondary" size="sm" icon={<ShieldCheck />} busy={busy} onClick={() => void press()} {...gate} className={`mt-3 ${held}`}>
                  {done.again}
                </Button>
                {help}
              </>
            )}
          </>
        ) : (
          <>
            {/* A status, never a gate. */}
            {due && (
              <span className={chipClass(due.tone, "md", "mt-2")}>
                {due.tone === "error" ? <CircleAlert className="h-3 w-3" aria-hidden /> : <CalendarClock className="h-3 w-3" aria-hidden />}
                {due.label}
              </span>
            )}
            {reason && <p className="mt-2 max-w-md text-sm font-medium text-slate-700">{reason}</p>}
            <div className={`mt-2 max-w-md text-sm text-slate-600 ${STATEMENT_TEXT}`}>{statement}</div>
            {lines.filter(Boolean).map((line) => (
              <p key={line} className="mt-1 text-xs text-slate-500">
                {line}
              </p>
            ))}
            {more}
            {sign}
            {before && <p className="mt-4 max-w-md text-sm text-slate-700">{before}</p>}
            <Button variant="primary" size="lg" icon={<ShieldCheck />} busy={busy} onClick={() => void press()} {...gate} className={`mt-5 w-full sm:w-auto ${held}`}>
              {CONFIRM_BUTTON}
            </Button>
            {help}
          </>
        )}
        {foot}
      </div>
    </section>
  );
}

/** The typed signature, between the statement and the button: the full name, and the password of an account that has one. */
export function SignToConfirm({
  readerName,
  localAccount,
  why,
  name,
  onName,
  password,
  onPassword,
  busy = false,
  className = "",
}: {
  readerName: string;
  localAccount: boolean;
  /** Why it is asked, or what becomes of it. */
  why?: string;
  name: string;
  onName: (v: string) => void;
  password: string;
  onPassword: (v: string) => void;
  busy?: boolean;
  className?: string;
}) {
  return (
    <div className={`w-full max-w-md rounded-lg border border-slate-200 bg-canvas p-4 text-left ${className}`.trim()}>
      <SubHeading as="h3" icon={<PenLine />}>
        Sign to confirm
      </SubHeading>
      <Field label="Type your full name to sign" help={`Exactly as it appears on your account: ${readerName}`} className="mt-2">
        <TextInput autoComplete="name" value={name} onChange={(e) => onName(e.target.value)} disabled={busy} />
      </Field>
      {localAccount && (
        <Field label="Re-enter your account password" className="mt-3">
          <TextInput type="password" autoComplete="current-password" value={password} onChange={(e) => onPassword(e.target.value)} disabled={busy} />
        </Field>
      )}
      {why && <p className="mt-3 text-xs text-slate-500">{why}</p>}
    </div>
  );
}
