"use client";

// The customer portal's sign-in (mock #13): one card, "How can we help?",
// an email field and "Email me a sign-in link". The answer is always the
// same sentence (the portal never says whether an address is known), shown
// in place of the form. 1.29.7: the mail also has a 6-digit code to type
// right here, for whoever reads mail on another device, and "Send again".
// The step is kept for the tab (its 15 minutes), so going to the mail app
// and back on a phone doesn't lose it.

import { useEffect, useRef, useState } from "react";
import { MailCheck } from "lucide-react";
import { Button } from "@/components/Button";
import { Field, FormError, TextInput } from "@/components/form";
import { portalFetch } from "./client";
import { adoptJourney, journeyId } from "./help/journey";
import { keepStep, readStep, type SignInStep } from "./sign-in-step";

/** "Send again" rests this long: the first mail is usually still on its way. */
const AGAIN_MS = 20_000;

export function PortalSignIn({ next, notice }: { next: string; notice?: string }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [step, setStep] = useState<SignInStep | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const kept = readStep();
    if (kept) {
      setStep(kept);
      setEmail(kept.email);
    }
  }, []);

  /** Ask for the mail; the sentence when it could not be asked for. */
  async function ask(to: string): Promise<string> {
    const r = await portalFetch<{ message: string }>(
      "/support/api/link",
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: to, next, ...(journeyId() ? { j: journeyId() } : {}) }) },
      "Couldn't send the email. Try again."
    );
    if (!r.ok) return r.error;
    const s = { email: to, message: r.data.message, at: Date.now() };
    keepStep(s);
    setStep(s);
    return "";
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter your email address, like name@example.com.");
      input.current?.focus();
      return;
    }
    setBusy(true);
    setError(await ask(email.trim()));
    setBusy(false);
  }

  return (
    <div className="mx-auto mt-10 w-full max-w-md rounded-2xl border border-slate-200 bg-surface p-6 shadow-xs sm:mt-20 sm:p-7">
      {step ? (
        <CodeStep
          step={step}
          again={() => ask(step.email)}
          other={() => {
            keepStep(null);
            setStep(null);
            setTimeout(() => input.current?.focus(), 0);
          }}
        />
      ) : (
        <form onSubmit={submit} noValidate>
          <h1 className="text-2xl font-bold text-slate-900">How can we help?</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            Enter your email and we&apos;ll send you a link to raise a request or see your requests. No password needed.
          </p>
          {notice && <p className="notice-warn mt-4 rounded-lg border px-3 py-2 text-sm">{notice}</p>}
          <Field label="Email" className="mt-5">
            <TextInput
              ref={input}
              type="email"
              name="email"
              autoComplete="email"
              inputMode="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="h-11 text-base sm:text-sm"
            />
          </Field>
          <FormError className="mt-3">{error}</FormError>
          <Button type="submit" size="lg" busy={busy} className="mt-4 w-full">
            Email me a sign-in link
          </Button>
          <p className="mt-3 text-xs text-slate-500">The link works once and for 15 minutes. Reading email on another device? There&apos;s a code to type here instead.</p>
        </form>
      )}
    </div>
  );
}

function CodeStep({ step, again, other }: { step: SignInStep; again: () => Promise<string>; other: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"" | "code" | "again">("");
  const [rested, setRested] = useState(false);
  const box = useRef<HTMLInputElement>(null);

  useEffect(() => {
    box.current?.focus();
  }, []);
  useEffect(() => {
    setRested(false);
    const t = setTimeout(() => setRested(true), Math.max(0, step.at + AGAIN_MS - Date.now()));
    return () => clearTimeout(t);
  }, [step.at]);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setNote("");
    if (code.replace(/\D/g, "").length !== 6) {
      setError("Enter the 6 digits from the email.");
      box.current?.focus();
      return;
    }
    setError("");
    setBusy("code");
    const r = await portalFetch<{ next: string; journey?: string }>(
      "/support/api/session",
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) },
      "Couldn't sign you in. Send the email again."
    );
    if (r.ok) {
      keepStep(null);
      adoptJourney(r.data.journey);
      window.location.replace(r.data.next || "/support/requests");
      return;
    }
    setBusy("");
    setError(r.error);
    box.current?.select();
  }

  async function sendAgain() {
    setError("");
    setNote("");
    setBusy("again");
    const refused = await again();
    setBusy("");
    if (refused) return setError(refused);
    setCode("");
    setNote("Sent again. Only the code in the newest email works.");
    box.current?.focus();
  }

  return (
    <form onSubmit={signIn} noValidate>
      <MailCheck className="h-6 w-6 text-compass-600" aria-hidden />
      <h1 className="mt-2 text-2xl font-bold text-slate-900">Check your email</h1>
      <p className="mt-1.5 break-words text-sm text-slate-600" role="status">
        {step.message} You asked for <span className="font-medium text-slate-800">{step.email}</span>.
      </p>
      <p className="mt-3 text-sm text-slate-500">Open the link, or type the code here. Either works once and for 15 minutes.</p>
      <Field label="6-digit code" className="mt-4" error={error || undefined}>
        <TextInput
          ref={box}
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          enterKeyHint="go"
          maxLength={12}
          value={code}
          onChange={(e) => {
            setCode(e.target.value);
            setError("");
          }}
          className="h-11 text-center font-mono text-lg tracking-[0.3em]"
        />
      </Field>
      <Button type="submit" size="lg" busy={busy === "code"} disabled={busy === "again"} className="mt-4 w-full">
        Sign in
      </Button>
      <p role="status" className={note ? "mt-3 text-sm text-slate-600" : "sr-only"}>
        {note}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        {rested && (
          <button type="button" className="link font-medium" disabled={busy !== ""} onClick={() => void sendAgain()}>
            Send again
          </button>
        )}
        <button type="button" className="link font-medium" onClick={other}>
          Use a different address
        </button>
      </div>
    </form>
  );
}
