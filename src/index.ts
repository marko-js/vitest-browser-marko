import { beforeEach, expect } from "vitest";
import { page } from "vitest/browser";

import { cleanup, render, snapshotSerializer } from "./pure.js";

export * from "./pure.js";

page.extend({ render, [Symbol.for("vitest:component-cleanup")]: cleanup });
// Before each test rather than after, so the last test's DOM stays inspectable.
beforeEach(cleanup);
expect.addSnapshotSerializer(snapshotSerializer);

declare module "vitest/browser" {
  interface BrowserPage {
    render: typeof render;
  }
}
