"use client";

// useListParam that also remembers the choice in this browser (1.29.7): My requests opens on the filter the person
// used last. The address still wins, so Back and a shared link show what they say; only a plain address asks the
// browser. For a choice, never for words someone typed (a shared computer would show them to the next person).

import { useCallback, useEffect } from "react";
import { storeDel, storeGet, storeSet } from "./drafts";
import { useListParam, type ListParam, type ListParamOptions } from "./use-list-state";

export function useRememberedParam<T>(key: string, param: ListParam<T>, storageKey: string, options: ListParamOptions = {}): [T, (next: T) => void] {
  const [value, setValue] = useListParam(key, param, options);
  // After the first paint, which matches what the server drew.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has(key)) return;
    const kept = storeGet(storageKey);
    if (kept !== null) setValue(param.read(kept));
    // Only on arrival: Back and links are the address's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const choose = useCallback(
    (next: T) => {
      const raw = param.write(next);
      if (raw === null) storeDel(storageKey);
      else storeSet(storageKey, raw);
      setValue(next);
    },
    [param, setValue, storageKey]
  );
  return [value, choose];
}
