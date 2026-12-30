// One more server for test/news.test.ts: a process of its own that runs the
// minute's news work against the same database, and writes who it mailed to
// the file it is given, one line each.

import fs from "node:fs";

async function main() {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { pool, dbReady } = require("../../src/lib/db") as typeof import("../../src/lib/db");
  const { announcementTick, setAnnouncementSenderForTests } = require("../../src/lib/announcements") as typeof import("../../src/lib/announcements");
  const { sendDueNewsletters } = require("../../src/lib/newsletter-scheduler") as typeof import("../../src/lib/newsletter-scheduler");
  const { setNewsletterSenderForTests } = require("../../src/lib/newsletter-delivery") as typeof import("../../src/lib/newsletter-delivery");
  /* eslint-enable @typescript-eslint/no-require-imports */
  const [file, start] = process.argv.slice(2);
  const say = async (to: string[], subject: string) => {
    fs.appendFileSync(file, `${to[0]}\t${subject}\n`);
    await new Promise((r) => setTimeout(r, 5));
  };
  setAnnouncementSenderForTests(say as never);
  setNewsletterSenderForTests(say as never);
  await dbReady();
  // Both processes at the same moment.
  fs.writeFileSync(`${file}.${process.pid}.ready`, "");
  while (!fs.existsSync(start)) await new Promise((r) => setTimeout(r, 5));
  await Promise.all([announcementTick(), sendDueNewsletters()]);
  await announcementTick();
  await pool().end();
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  }
);
