import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, expect, test } from "vitest";
import { helpSupportFits } from "../../portal-fixture";

let browser: Browser;
beforeAll(async () => {
  browser = await chromium.launch({ channel: "chrome" });
});
afterAll(async () => browser?.close());

async function help() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.setContent(`
    <style>
      @keyframes popup { from { transform: translateY(30px) } to { transform: none } }
      .gh-portal-popup-container { position: absolute; top: 780px; left: 0 }
      a { display: block; width: 120px; height: 20px }
    </style>
    <div class="gh-portal-popup-container"><a href="mailto:">Support</a></div>
  `);
  return page.locator("a");
}

test("A clipped link fits after the popup finishes without scrolling", async () => {
  const link = await help();
  const start = await link.evaluate((el) => {
    el.parentElement!.style.animation = "popup 250ms steps(1, end)";
    return el.getBoundingClientRect().bottom;
  });
  expect(start).toBe(830);
  expect(await helpSupportFits(link)).toBe(true);
  expect(await link.evaluate((el) => [el.getBoundingClientRect().bottom, scrollY])).toEqual([
    800, 0,
  ]);
});

test("A permanent one-pixel overhang fails at every viewport edge", async () => {
  const link = await help();
  for (const [x, y] of [
    [-1, 0],
    [1161, 0],
    [0, -781],
    [0, 1],
  ]) {
    await link.evaluate(
      (el, [x, y]) => {
        el.style.transform = `translate(${x}px, ${y}px)`;
      },
      [x, y],
    );
    expect(await helpSupportFits(link), `offset ${x}, ${y}`).toBe(false);
  }
});

test("A hidden or missing link cannot pass as below the fold", async () => {
  const link = await help();
  for (const style of ["display: none", "visibility: hidden", "opacity: 0"]) {
    await link.evaluate((el, css) => (el.style.cssText = css), style);
    await expect(helpSupportFits(link)).rejects.toThrow("Hidden help support link");
  }
  await link.evaluate((el) => (el.style.cssText = "width: 0"));
  await expect(helpSupportFits(link)).rejects.toThrow("measurable help support link");
  await link.evaluate((el) => el.remove());
  await expect(helpSupportFits(link)).rejects.toThrow("One help support link");
});
