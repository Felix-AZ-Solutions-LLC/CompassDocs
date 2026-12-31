// Every test file that installs a helpdesk mail transport holds the
// workspace's mail lock (test/support/mail-lock says why): without it, its
// mail runs into another file's mail settings, and that file fails now and then.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

test("a file that installs a helpdesk mail transport takes the mail lock and lets it go", () => {
  const files = readdirSync(__dirname).filter((f) => f.endsWith(".test.ts") && f !== path.basename(__filename));
  const sends = files.filter((f) => /setHelpdeskTransportForTests\(/.test(readFileSync(path.join(__dirname, f), "utf8")));
  assert.ok(sends.length > 20, `the files are found (${sends.length})`);
  const without = sends.filter((f) => {
    const s = readFileSync(path.join(__dirname, f), "utf8");
    return !/lockWorkspaceMail\("(shared|exclusive)"\)/.test(s) || !/\.release\(/.test(s);
  });
  assert.deepEqual(without, []);
});
