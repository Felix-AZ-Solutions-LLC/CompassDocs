// The access grid (test/support/access-grid.ts) for the workspace's own
// settings: every role against every route under /api/admin.
//
// Run: DATABASE_URL=… npx tsx --tsconfig ./tsconfig.test.json --test test/access-admin.test.ts

import { runGrid } from "./support/access-run";

runGrid((address) => address.startsWith("api/admin/"));
