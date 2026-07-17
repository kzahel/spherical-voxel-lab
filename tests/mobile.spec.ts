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

  await page.getByRole("button", { name: "Fullscreen first person" }).tap();
  await expect(page.locator("#voxel-panel")).toHaveClass(/first-person-active/);
  await expect(page.locator("#first-person-hud")).toBeVisible();
  await page.waitForTimeout(400);
  const forward = page.getByRole("button", { name: "Move forward" });
  const left = page.getByRole("button", { name: "Strafe left" });
  const back = page.getByRole("button", { name: "Move backward" });
  const right = page.getByRole("button", { name: "Strafe right" });
  const [forwardLayout, leftLayout, backLayout, rightLayout] = await Promise.all([
    forward.boundingBox(), left.boundingBox(), back.boundingBox(), right.boundingBox(),
  ]);
  expect(forwardLayout).not.toBeNull();
  expect(leftLayout).not.toBeNull();
  expect(backLayout).not.toBeNull();
  expect(rightLayout).not.toBeNull();
  expect(forwardLayout!.y).toBeLessThan(leftLayout!.y);
  expect(leftLayout!.x).toBeLessThan(backLayout!.x);
  expect(backLayout!.x).toBeLessThan(rightLayout!.x);
  await expect(page.locator("#first-person-zones")).toBeVisible();
  await expect(page.getByRole("button", { name: "Increase first person view distance" })).toBeVisible();
  const immersiveWidth = await page.locator("#voxel-panel").evaluate((panel) => panel.scrollWidth);
  expect(immersiveWidth).toBeLessThanOrEqual(390);
  const forwardBox = await forward.boundingBox();
  expect(forwardBox).not.toBeNull();
  await page.mouse.move(forwardBox!.x + forwardBox!.width / 2, forwardBox!.y + forwardBox!.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(750);
  await page.mouse.up();
  await expect.poll(async () => Number.parseFloat((await page.locator("#metric-path").textContent()) ?? "0"))
    .toBeGreaterThan(2);
  await page.getByRole("button", { name: "Exit first person" }).tap();
  await expect(page.locator("#first-person-hud")).toBeHidden();
  expect(consoleErrors).toEqual([]);
  await context.close();
});
