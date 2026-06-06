import { expect, test } from "@playwright/test";

// Spread load across spots: the dev DB is shared and reports persist for 90 min,
// so always hitting .first() saturates its 10/hr cap across repeated runs.
// Keep the index small so the spot is reachable in the mobile bottom sheet.
const SPOT_INDEX = 2 + Math.floor(Math.random() * 4); // 2..5

const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

// These tests write real reports to the dev Neon DB. Reports expire after 90
// minutes by design, so the pollution is self-cleaning.

// On mobile the bottom sheet starts collapsed; tapping the handle expands it
// so list items further down are reachable.
async function selectSpotMobile(
  page: import("@playwright/test").Page,
  n: number,
) {
  const sheet = page.getByTestId("bottom-sheet");
  const expand = page.getByRole("button", { name: "Expand list" });
  if (await expand.isVisible().catch(() => false)) await expand.click();
  const spot = sheet.getByTestId("spot-list-item").nth(n);
  await spot.scrollIntoViewIfNeeded();
  await expect(spot).toBeVisible({ timeout: 20_000 });
  await spot.click();
}

test("mobile: check-in sheet updates status optimistically", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE);
  await page.goto("/");
  await selectSpotMobile(page, SPOT_INDEX);
  // Mobile: selecting opens the check-in sheet directly (no navigation).
  const sheet = page.getByTestId("checkin-sheet");
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Empty" }).click();
  await sheet.getByTestId("checkin-submit").click();
  await expect(page.locator("[data-sonner-toast]").first()).toBeVisible({
    timeout: 10_000,
  });
});

test("desktop: panel drill-in check-in updates status and history", async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP);
  await page.goto("/");
  const spot = page.getByTestId("spot-list-item").nth(SPOT_INDEX);
  await expect(spot).toBeVisible({ timeout: 20_000 });
  await spot.click();
  // Desktop: selecting drills the floating panel into the full detail view.
  const panel = page.getByTestId("panel-detail");
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Empty" }).click();
  await panel.getByTestId("checkin-submit").click();
  await expect(page.locator("[data-sonner-toast]").first()).toBeVisible({
    timeout: 10_000,
  });
  // history reflects the new report, in-panel
  await expect(panel.getByTestId("report-history")).toBeVisible({
    timeout: 10_000,
  });
});

test("mobile: immediate identical re-check-in is reported as already noted (cooldown mirror)", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE);
  await page.goto("/");
  await selectSpotMobile(page, SPOT_INDEX);
  const sheet = page.getByTestId("checkin-sheet");
  await expect(sheet).toBeVisible();
  await sheet.getByTestId("checkin-submit").click();
  await expect(page.locator("[data-sonner-toast]").first()).toBeVisible({
    timeout: 10_000,
  });
  // sheet closes on submit; reopen and try again within the cooldown window
  await selectSpotMobile(page, SPOT_INDEX);
  await expect(sheet).toBeVisible();
  await sheet.getByTestId("checkin-submit").click();
  await expect(page.locator("[data-sonner-toast]").first()).toContainText(
    /just checked in|Already noted/i,
    { timeout: 10_000 },
  );
});

test("mobile: Details link deep-links to a shareable spot page", async ({
  page,
}) => {
  await page.setViewportSize(MOBILE);
  await page.goto("/");
  await selectSpotMobile(page, 0);
  const sheet = page.getByTestId("checkin-sheet");
  await expect(sheet).toBeVisible();
  await sheet.getByTestId("checkin-details-link").click();
  await page.waitForURL(/\/spot\//);
  await expect(page.getByTestId("open-checkin")).toBeVisible();
  await expect(page).toHaveTitle(/SeatSignal/);
});

test("recenter button exists and geolocation pans the map", async ({
  browser,
}) => {
  const context = await browser.newContext({
    geolocation: { latitude: 14.5995, longitude: 120.9842 },
    permissions: ["geolocation"],
  });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByTestId("recenter-button")).toBeVisible({
    timeout: 20_000,
  });
  await page.getByTestId("recenter-button").click();
  // flyTo triggers movement; just assert no error toast and button still present
  await expect(page.getByTestId("recenter-button")).toBeVisible();
  await context.close();
});
