// What a piece of work holds in memory while it runs (test/size-and-memory):
// not what it allocated, which depends on when the collector came by, but
// what is still held each time it is looked at, garbage taken out first. A copy made
// and dropped between two waits isn't seen.

import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";

setFlagsFromString("--expose-gc");
const collect = runInNewContext("gc") as () => void;

export const MB = 1024 * 1024;

function heldNow(): number {
  // Twice: what the first one frees of a Buffer's memory is counted off by the second.
  collect();
  collect();
  const m = process.memoryUsage();
  return m.heapUsed + m.external;
}

export interface Held<T> {
  result: T;
  /** The most held at once over what was held before, in MB. */
  most: number;
  /** What is still held once it is over, in MB. */
  after: number;
}

/**
 * Run `work` and say what it held, looked at all the while it runs: whenever
 * it waits for something, and wherever it calls `look` itself, as work that
 * never waits (a body already in memory) has to.
 */
export async function held<T>(work: (look: () => void) => Promise<T>): Promise<Held<T>> {
  const before = heldNow();
  let most = before;
  let timer: NodeJS.Timeout;
  const look = () => {
    most = Math.max(most, heldNow());
  };
  const keepLooking = () => {
    const from = performance.now();
    look();
    // The more there is to go through the longer a look takes: the work gets as long itself.
    timer = setTimeout(keepLooking, performance.now() - from);
  };
  timer = setTimeout(keepLooking, 0);
  try {
    const result = await work(look);
    return { result, most: (most - before) / MB, after: (heldNow() - before) / MB };
  } finally {
    clearTimeout(timer!);
  }
}

/**
 * A body of `bytes` sent a megabyte at a time without saying how long it is,
 * and how much of it was taken; `look` is called every 10 MB and at the end.
 */
export function trickle(bytes: number, look: () => void, head = "", tail = "", fill: (n: number) => Buffer = (n) => Buffer.alloc(n, 0x61)): { body: ReadableStream<Uint8Array>; taken: () => number } {
  let left = bytes;
  let taken = 0;
  let opened = false;
  const give = (c: ReadableStreamDefaultController<Uint8Array>, b: Buffer) => {
    taken += b.length;
    c.enqueue(new Uint8Array(b));
  };
  const body = new ReadableStream<Uint8Array>(
    {
      pull(c) {
        if (!opened && head) give(c, Buffer.from(head));
        else if (left > 0) {
          const n = Math.min(left, MB);
          left -= n;
          give(c, fill(n));
          if (left % (10 * MB) < MB) look();
        } else {
          if (tail) give(c, Buffer.from(tail));
          c.close();
        }
        opened = true;
      },
    },
    { highWaterMark: 0 }
  );
  return { body, taken: () => taken };
}
