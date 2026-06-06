import { expect, test } from "@playwright/test";

// Dev server hits the real Neon DB (seeded with Manila spots in Plan 2) and the
// default map center is Manila — so real data renders without any mocking.
test("home page loads the map with attribution", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".leaflet-container")).toBeVisible();
  await expect(page.locator(".leaflet-control-attribution")).toContainText("OpenStreetMap");
});

test("logo chip shows the app name", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("SeatSignal")).toBeVisible();
});

test("list populates with seeded Manila spots", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("spot-list-item").first()).toBeVisible({ timeout: 20_000 });
});

test("markers render on the map", async ({ page }) => {
  await page.goto("/");
  // CircleMarkers render as SVG <path> elements inside the overlay pane.
  // toBeVisible is unreliable for zero-bounding-box SVG paths so we poll
  // until at least one path is attached to the DOM, then assert the count.
  await page.waitForFunction(
    () => document.querySelectorAll(".leaflet-overlay-pane path").length > 0,
    { timeout: 20_000 },
  );
  expect(await page.locator(".leaflet-overlay-pane path").count()).toBeGreaterThan(0);
});

test("mobile shows the bottom sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByTestId("bottom-sheet")).toBeVisible();
});

test("add-spot button opens the add sheet", async ({ page }) => {
  await page.goto("/");
  const btn = page.getByTestId("add-spot-button");
  await expect(btn).toBeVisible({ timeout: 20_000 });
  await btn.dispatchEvent("click");
  await expect(page.getByTestId("add-spot-sheet")).toBeVisible();
});
