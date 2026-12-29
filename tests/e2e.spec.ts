import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

mkdirSync("test-results/screenshots", { recursive: true });

async function openReady(page: Page): Promise<void> {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect
    .poll(async () => page.locator('[data-engine="ready"]').count().catch(() => 0), { timeout: 45000 })
    .toBeGreaterThan(0);
  await page.evaluate(() => document.fonts.ready);
}

function uciSquares(uci: string): [string, string] {
  const match = /^([a-i])(10|[1-9])([a-i])(10|[1-9])$/.exec(uci);
  if (!match) throw new Error(uci);
  return [`${match[1]}${match[2]}`, `${match[3]}${match[4]}`];
}

test("start, reject an illegal move, get engine replies, and reach mate", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.setViewportSize({ width: 1280, height: 860 });
  await openReady(page);

  await expect(page.getByTestId("dedication")).toHaveText("친구를 위해 만든 장기판");
  await page.screenshot({ path: "test-results/screenshots/desktop-start.png", fullPage: true });

  await page.getByTestId("lang-ja").click();
  await expect(page.getByTestId("dedication")).toHaveText("友だちのために作ったチャンギ盤");
  await page.getByTestId("lang-ko").click();

  await page.getByTestId("rules-toggle").click();
  await expect(page.getByTestId("rules-panel")).toBeVisible();
  await expect(page.getByTestId("rule-bikjang")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("rule-perpetualCheck")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("rule-repetition")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("rule-chase")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("lang-ja").click();
  await expect(page.getByTestId("rules-toggle")).toHaveText("規則");
  await expect(page.getByTestId("rules-panel")).toContainText("飛将");
  await page.getByTestId("lang-ko").click();
  await page.getByTestId("rules-toggle").click();

  await page.getByTestId("level").evaluate((input: HTMLInputElement) => {
    input.value = "1";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.locator("[data-think='1000']").click();
  await page.getByTestId("start-button").click();
  await expect(page.locator('[data-phase="play"]')).toHaveCount(1);
  await expect
    .poll(async () => page.evaluate(() => window.__janggiAudio?.().loaded ?? false), { timeout: 10000 })
    .toBe(true);
  const sounds = await page.evaluate(() => window.__janggiAudio?.());
  expect(sounds?.durations.move ?? 0).toBeGreaterThan(0.08);
  expect(sounds?.durations.capture ?? 0).toBeGreaterThan(0.15);
  expect(sounds?.durations.check ?? 0).toBeGreaterThan(0.08);
  expect(sounds?.durations.end ?? 0).toBeGreaterThan(0.4);
  expect(sounds?.unlocks).toBe(1);
  expect(sounds?.state).toBe("running");

  const opening = await page.evaluate(() => window.__janggi?.snapshot().fen);
  await page.locator('[data-square="a1"]').click();
  await page.locator('[data-square="b2"]').click();
  await expect.poll(async () => page.evaluate(() => window.__janggi?.snapshot().fen)).toBe(opening);
  expect(await page.evaluate(() => window.__janggi?.play("a1b2"))).toBe(false);

  await page.locator('[data-square="a2"]').click();
  await expect
    .poll(async () => page.evaluate(() => window.__janggi?.snapshot().history.length ?? 0), { timeout: 20000 })
    .toBeGreaterThanOrEqual(2);
  await expect
    .poll(async () => page.evaluate(() => window.__janggi?.snapshot().nnue ?? "unknown"), { timeout: 20000 })
    .toBe("on");
  expect(await page.evaluate(() => window.__janggiAudio?.().recent ?? [])).toContain("move");
  const played = await page.evaluate(() => window.__janggiAudio?.());
  expect(played?.route).toBe("buffer");
  expect(played?.unlocks).toBe(1);
  expect(played?.state).toBe("running");

  await page.getByTestId("level").evaluate((input: HTMLInputElement) => {
    input.value = "6";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  const before = await page.evaluate(() => window.__janggi?.snapshot());
  const legal = before?.legal.find((move) => {
    const match = /^([a-i])(10|[1-9])([a-i])(10|[1-9])$/.exec(move);
    return match && (match[1] !== match[3] || match[2] !== match[4]);
  });
  expect(legal).toBeTruthy();
  const [from, to] = uciSquares(legal!);
  await page.locator(`[data-square="${from}"]`).click();
  await page.locator(`[data-square="${to}"]`).click();
  await expect
    .poll(async () => page.evaluate(() => window.__janggi?.snapshot().history.length ?? 0), { timeout: 20000 })
    .toBeGreaterThanOrEqual(4);
  await expect(page.getByTestId("thinking")).toContainText(/\d/);
  await expect(page.getByTestId("history")).toBeVisible();
  await page.screenshot({ path: "test-results/screenshots/desktop-game.png", fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "test-results/screenshots/mobile-game.png", fullPage: true });

  const loaded = await page.evaluate(() =>
    window.__janggi?.loadFen("4k4/R8/9/3N5/9/9/9/9/9/3K5 w - - 0 1"),
  );
  expect(loaded).toBe(true);
  await page.locator('[data-square="a9"]').click();
  await page.locator('[data-square="a10"]').click();
  await expect(page.getByTestId("game-over")).toBeVisible();
  await expect(page.getByTestId("game-over")).toContainText("외통수");
  const end = await page.evaluate(() => window.__janggi?.snapshot());
  expect(end?.result).toBe("1-0");
  expect(end?.over?.reason).toBe("checkmate");
  await expect
    .poll(async () => page.evaluate(() => window.__janggiAudio?.().recent ?? []))
    .toContain("end");
  expect(errors, errors.join("\n")).toEqual([]);

  const lined = await page.evaluate(() =>
    window.__janggi?.loadLine("5k3/9/2n6/9/9/1R7/9/9/9/4K4 w - - 0 1", [
      "b5c5",
      "c8b6",
      "c5b5",
      "b6c8",
      "b5c5",
      "c8b6",
    ]),
  );
  expect(lined).toBe(true);
  await page.locator('[data-square="c5"]').click();
  await page.locator('[data-square="b5"]').click();
  await expect(page.getByTestId("status")).toContainText("세 번까지");
  expect(await page.evaluate(() => window.__janggi?.snapshot().history.length ?? 0)).toBe(6);

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect
    .poll(async () => page.locator('[data-engine="ready"]').count().catch(() => 0), { timeout: 45000 })
    .toBeGreaterThan(0);
  await page.getByTestId("side-han").click();
  await page.getByTestId("level").evaluate((input: HTMLInputElement) => {
    input.value = "1";
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await page.locator("[data-think='1000']").click();
  await page.getByTestId("start-button").click();
  const aiLine = await page.evaluate(() =>
    window.__janggi?.loadLine("5k3/9/2n6/9/9/1R7/9/9/9/4K4 w - - 0 1", [
      "b5c5",
      "c8b6",
      "c5b5",
      "b6c8",
      "b5c5",
      "c8b6",
    ]),
  );
  expect(aiLine).toBe(true);
  await expect
    .poll(async () => page.evaluate(() => window.__janggi?.snapshot().history.length ?? 0), { timeout: 20000 })
    .toBeGreaterThanOrEqual(7);
  const aiMove = await page.evaluate(() => window.__janggi?.snapshot().history.at(-1));
  expect(aiMove).not.toBe("c5b5");

  const facing = await page.evaluate(() => {
    const loaded = window.__janggi?.loadFen("4k4/9/9/9/9/9/9/9/9/R3K4 w - - 0 1") ?? false;
    return { loaded, snap: window.__janggi?.snapshot() };
  });
  expect(facing.loaded).toBe(true);
  expect(facing.snap?.over).toBeNull();
  expect(facing.snap?.legal).toContain("e1e2");
  await expect(page.getByTestId("status")).not.toContainText("빅장");
  await expect(page.getByTestId("status")).not.toContainText("飛将");
  await expect
    .poll(async () => page.evaluate(() => window.__janggi?.snapshot().history.length ?? 0), { timeout: 20000 })
    .toBeGreaterThanOrEqual(1);
  const reply = await page.evaluate(() => window.__janggi?.snapshot());
  expect(reply?.over).toBeNull();
  expect(reply?.history.length).toBeGreaterThanOrEqual(1);

  await page.getByTestId("rules-toggle").click();
  await page.getByTestId("rule-bikjang").click();
  await expect(page.getByTestId("rule-bikjang")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("rules-note")).toContainText("다음 대국부터");
  const unchanged = await page.evaluate(() => {
    const loaded = window.__janggi?.loadFen("4k4/9/9/9/9/9/9/9/9/R3K4 w - - 0 1") ?? false;
    return { loaded, snap: window.__janggi?.snapshot() };
  });
  expect(unchanged.snap?.legal.includes("e1e2")).toBe(true);
  await page.getByTestId("rules-toggle").click();
  await page.getByTestId("new-game").click();
  await page.getByTestId("start-button").click();
  const enabled = await page.evaluate(() => {
    const loaded = window.__janggi?.loadFen("4k4/9/9/9/9/9/9/9/9/R3K4 w - - 0 1") ?? false;
    return {
      loaded,
      snap: window.__janggi?.snapshot(),
      status: document.querySelector("[data-testid=status]")?.textContent ?? "",
    };
  });
  expect(enabled.snap?.legal.includes("e1e2")).toBe(false);
  expect(enabled.status).toContain("빅장");
});
