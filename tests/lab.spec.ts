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
  await expect(page.locator("#selection-detail")).toContainText("owner local");
  await expect(page.locator("#regional-block")).not.toHaveText("—");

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

test("returns a persistent regional house through holonomy unchanged", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Build test house" }).click();
  await expect(page.locator("#regional-stored")).toHaveText(/^20 \/ /);
  await expect(page.locator("#regional-return")).toHaveText("ready · 20 IDs");
  await expect(page.locator("#metric-feature-images")).toHaveText("0 / 20 / 0");

  await page.getByRole("button", { name: "House return loop" }).click();
  await expect(page.locator("#regional-return")).toHaveText(/stable · 20\/20 visible · [0-9a-f]{8}/, {
    timeout: 30_000,
  });
  await expect(page.locator("#metric-holonomy")).toHaveText(/^-?90\.0°$/);
  await expect(page.locator("#metric-feature-images")).toHaveText("0 / 20 / 0");
});

test("supports immersive continuous first-person movement", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Fullscreen first person" }).click();
  await expect(page.locator("#voxel-panel")).toHaveClass(/first-person-active/);
  await expect(page.locator("#first-person-hud")).toBeVisible();
  await page.waitForTimeout(400);
  const canvas = page.locator("#voxel-view canvas");
  const initialForward = await canvas.getAttribute("data-camera-forward");
  expect(initialForward).not.toBeNull();
  const initialDirection = initialForward!.split(",").map(Number);
  expect(Math.abs(initialDirection[0]!)).toBeLessThan(0.15);
  expect(initialDirection[1]!).toBeGreaterThan(-0.4);
  expect(initialDirection[2]!).toBeGreaterThan(0.85);

  await expect(page.locator("#first-person-zones")).toContainText("cyan exact ≤4");
  await page.getByRole("button", { name: "Increase first person view distance" }).click();
  await expect(page.locator("#first-person-view-distance")).toHaveText("10");
  await expect(page.locator("#first-person-zones")).toContainText("white view ≤10 · purple halo ≤14");

  const terrainText = (await page.locator("#first-person-terrain").textContent()) ?? "";
  const terrainRange = terrainText.match(/h(\d+)–(\d+)/);
  expect(terrainRange).not.toBeNull();
  expect(Number(terrainRange![2])).toBeGreaterThan(Number(terrainRange![1]));

  await page.keyboard.down("w");
  await page.waitForTimeout(1_500);
  await page.keyboard.up("w");
  await expect.poll(async () => Number.parseFloat((await page.locator("#metric-path").textContent()) ?? "0"))
    .toBeGreaterThan(3);
  await expect(page.locator("#first-person-location")).toContainText("transported frame · Δ0.0°");
  const transportedForward = ((await canvas.getAttribute("data-camera-forward")) ?? "").split(",").map(Number);
  expect(Math.abs(transportedForward[0]!)).toBeLessThan(0.02);
  expect(transportedForward[2]!).toBeGreaterThan(0.85);

  await page.locator("#first-person-place").click();
  await expect(page.locator("#regional-stored")).toHaveText(/^1 \/ /);
  await page.waitForTimeout(350);

  await page.keyboard.down("e");
  await page.waitForTimeout(750);
  await page.keyboard.up("e");
  await expect.poll(async () => {
    const forward = (await canvas.getAttribute("data-camera-forward"))?.split(",").map(Number);
    return forward?.[0] ?? 0;
  }).toBeGreaterThan(0.03);

  await page.getByRole("button", { name: "Exit first person" }).click();
  await expect(page.locator("#voxel-panel")).not.toHaveClass(/first-person-active/);
  await expect(page.locator("#first-person-hud")).toBeHidden();
});
