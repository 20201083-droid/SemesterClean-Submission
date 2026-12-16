// Preserve the original prototype regression suite against the archived entry.
import { test as base, expect } from "@playwright/test";
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.route("**/*", async (route) => {
      const request = route.request(),
        url = new URL(request.url());
      if (request.isNavigationRequest() && url.pathname === "/") {
        const response = await route.fetch({ url: url.origin + "/demo.html" });
        await route.fulfill({ response });
      } else await route.continue();
    });
    await use(page);
  },
});
export { expect };
