// "Needs your answer" (1.29.7, the approved mock-up): the requests whose
// team asked this person something and waits, above everything else on Get
// help and on the customer portal's Help Center. Icon, sentence and one
// button, so it reads the same without the color. Nothing when nobody waits.
// Server-safe.

import Link from "next/link";
import { Reply } from "lucide-react";
import { Button } from "@/components/Button";

export interface WaitingRequest {
  number: number;
  subject: string;
  /** Who asked: "IT", or "We" in the portal. */
  who: string;
}

const SHOWN = 3;

export function NeedsAnswer({ requests, base, className = "" }: { requests: WaitingRequest[]; /** "/help/requests" or "/support/requests". */ base: string; className?: string }) {
  if (!requests.length) return null;
  const more = requests.length - SHOWN;
  return (
    <section aria-label="Needs your answer" className={`flex flex-col gap-2 print:hidden ${className}`.trim()} data-testid="needs-answer">
      {requests.slice(0, SHOWN).map((r) => (
        <div key={r.number} className="notice-warn flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm">
          <Reply className="h-4 w-4 shrink-0" aria-hidden />
          <p className="min-w-0 flex-1 break-words">
            {r.who} asked you a question about <span className="font-semibold">“{r.subject}”</span>
          </p>
          <Button href={`${base}/${r.number}#reply`} size="sm" className="shrink-0">
            Answer<span className="sr-only"> #{r.number}</span>
          </Button>
        </div>
      ))}
      {more > 0 && (
        <Link href={`${base}?show=open`} className="link self-start text-sm font-medium">
          {more} more waiting for your answer
        </Link>
      )}
    </section>
  );
}
