// The access grid (test/support/access-grid.ts) for the helpdesk, without
// its settings: every role against every route.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/access-desk.test.ts

import { runGrid } from "./support/access-run";

runGrid((address) => address.startsWith("api/helpdesk/") && !address.startsWith("api/helpdesk/admin/"));
