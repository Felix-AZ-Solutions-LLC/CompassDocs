// The access grid (test/support/access-grid.ts) for the helpdesk's
// settings: every role against every route under /api/helpdesk/admin.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/access-desk-settings.test.ts

import { runGrid } from "./support/access-run";

runGrid((address) => address.startsWith("api/helpdesk/admin/"));
