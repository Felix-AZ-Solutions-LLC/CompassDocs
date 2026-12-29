"use client";

import { Button } from "@/components/Button";
import { FormError } from "@/components/form";
import { loginHref } from "@/lib/return-to";
import { searchHref } from "@/lib/search-query";
import type { AskFailure } from "@/lib/kept-answers";

/** A failed search or question, said in place, with the way to try again: the same search, asked again if it was a question. */
export function Failed({ failure, back, onRetry }: { failure: AskFailure; back: { q: string; ask?: boolean }; onRetry: () => void }) {
  return (
    <FormError className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className="min-w-0 flex-1">{failure.message}</span>
      {failure.ended ? (
        <Button href={loginHref(searchHref(back.q, back.ask))} prefetch={false} variant="secondary" size="sm">
          Sign in again
        </Button>
      ) : (
        <Button onClick={onRetry} variant="secondary" size="sm">
          Try again
        </Button>
      )}
    </FormError>
  );
}
