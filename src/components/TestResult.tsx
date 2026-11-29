// The answer to a "Send test" that stays on screen (1.24.0, STYLEGUIDE
// §Settings pages, "A test's answer"): one role="status" line under the
// controls it tested, an `sm` chip in words (Delivered `ok`, Not delivered
// `error`) then the service's answer in a sentence. It stays until the
// URL changes or the next test, so it can be read, copied and shown to
// whoever owns the chat space. No toast besides: the line is the answer.

import { CircleCheckBig, CircleX } from "lucide-react";
import { Chip } from "@/components/Chip";

export interface TestOutcome {
  ok: boolean;
  message: string;
}

export function TestResult({ result, className = "" }: { result: TestOutcome | null; className?: string }) {
  if (!result) return null;
  return (
    <p role="status" className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 ${className}`} data-testid="test-result">
      <Chip tone={result.ok ? "ok" : "error"} size="sm">
        {result.ok ? <CircleCheckBig className="h-3 w-3" aria-hidden /> : <CircleX className="h-3 w-3" aria-hidden />}
        {result.ok ? "Delivered" : "Not delivered"}
      </Chip>
      <span className="min-w-0 [overflow-wrap:anywhere]">{result.message}</span>
    </p>
  );
}
