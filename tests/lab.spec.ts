import { expect, test } from "@playwright/test";

test("loads all linked views and completes the first experiment loop", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(error.message));

  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Spherical voxel lab" })).toBeVisible();
  await expect(page.locator("#globe-view canvas")).toBeVisible();
  await expect(page.locator("#voxel-view canvas")).toBeVisible();
  await expect(page.locator("#raster-canvas")).toBeVisible();

  const raster = page.locator("#raster-canvas");
  const box = await raster.boundingBox();
  expect(box).not.toBeNull();
  await raster.click({ position: { x: box!.width / 2, y: box!.height / 2 } });
  await expect(page.locator("#metric-feature-images")).not.toHaveText("0 / 0 / 0");
  await expect(page.locator("#selection-detail")).toContainText("feature");

  await page.keyboard.press("w");
  await page.keyboard.press("d");
  await expect(page.locator("#metric-path")).toHaveText("2.0 blocks");

  await page.getByRole("button", { name: "Reset player" }).click();
  await page.getByRole("button", { name: "Transport triangle" }).click();
  await expect(page.locator("#metric-holonomy")).toHaveText(/^-?90\.0°$/, { timeout: 30_000 });
  await expect(page.locator("#metric-path")).toContainText("84.");

  expect(consoleErrors).toEqual([]);
});

test("measures a chunk-spaced planetary view without integer churn", async ({ page }) => {
  await page.goto("./");
  await page.locator("#planet-radius").evaluate((input: HTMLInputElement) => {
    input.value = "116";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.locator("#sample-spacing").selectOption("16");
  await page.locator("#view-radius").evaluate((input: HTMLInputElement) => {
    input.value = "16";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.locator("#patch-radius").evaluate((input: HTMLInputElement) => {
    input.value = "20";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.locator("#threshold").evaluate((input: HTMLInputElement) => {
    input.value = "1";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

  await page.getByRole("button", { name: "Forward" }).click();
  await page.getByRole("button", { name: "Recenter now" }).click();

  await expect(page.locator("#metric-drift")).not.toHaveText("—");
  await expect(page.locator("#metric-churn")).toHaveText("0 · 0.0%");
  await expect(page.locator("#metric-protected")).toHaveText("0");
});

test("compares frozen regional frame policies around a holonomy loop", async ({ page }) => {
  await page.goto("./");
  await expect(page.getByRole("heading", { name: /Persistent regional atlas/ })).toBeVisible();
  await expect(page.locator("#wallpaper-canvas")).toBeVisible();
  await expect(page.locator("#atlas-expected")).toHaveText("90.0° / 90.0°");
  await expect(page.locator("#atlas-closing")).toHaveText("90.0°");
  await expect(page.locator("#atlas-house")).toContainText("stable");

  await page.locator("#atlas-policy").selectOption("geographic");
  await expect(page.locator("#atlas-closing")).not.toHaveText("90.0°");
  await expect(page.locator("#atlas-detail")).toContainText("path-independent frame");

  await page.locator("#atlas-policy").selectOption("cube-gauge");
  await expect(page.locator("#atlas-closing")).toHaveText("0.0°");
  await expect(page.locator("#atlas-largest")).toHaveText("90.0°");
});
