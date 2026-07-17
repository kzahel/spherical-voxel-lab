import { expect, test } from "@playwright/test";

test("supports touch navigation, linked view switching, and placement on a phone", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    screen: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));

  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Spherical voxel lab" })).toBeVisible();
  await expect(page.locator("#settings-panel")).not.toHaveAttribute("open", "");

  await page.getByRole("button", { name: "Forward" }).tap();
  await expect(page.locator("#metric-path")).toHaveText("1.0 blocks");

  await page.getByRole("button", { name: "Raster", exact: true }).tap();
  await expect.poll(async () => {
    const box = await page.locator("#raster-panel").boundingBox();
    return box ? Math.round(box.x) : 999;
  }).toBeLessThan(20);

  const raster = page.locator("#raster-canvas");
  const box = await raster.boundingBox();
  expect(box).not.toBeNull();
  await raster.tap({ position: { x: box!.width / 2, y: box!.height / 2 } });
  await expect(page.locator("#metric-feature-images")).not.toHaveText("0 / 0 / 0");

  const bodyWidth = await page.locator("body").evaluate((body) => body.scrollWidth);
  expect(bodyWidth).toBeLessThanOrEqual(390);
  await expect(page.locator("#wallpaper-canvas")).toBeAttached();
  await expect(page.locator("#atlas-house")).toContainText("stable");
  expect(consoleErrors).toEqual([]);
  await context.close();
});
