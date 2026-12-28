import type { Locator, Page, Request } from "playwright";
import { expect } from "vitest";
import { thread } from "./comment-fixture";
import { worker } from "./member-helpers";

const changed = import.meta.env.MODE === "changed";

// Measure the text itself. Ghost's frame clips some labels even when the button is visible.
async function clippedLabels(menu: Locator) {
  return menu.locator("button, a").evaluateAll((controls) =>
    controls.flatMap((control) => {
      const text = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      while (text.nextNode()) {
        range.selectNodeContents(text.currentNode);
        const box = range.getBoundingClientRect();
        if (box.left < 0 || box.right > window.innerWidth) return [control.textContent];
      }
      return [];
    }),
  );
}

function focused(control: Locator) {
  return control.evaluate(
    (el) => document.hasFocus() && document.activeElement === el && el.matches(":focus-visible"),
  );
}

export async function moderateByKeyboard(
  page: Page,
  id: string,
  show: boolean,
  calls: Request[],
  capture: (page: Page, scene: string) => Promise<void>,
) {
  const row = thread(page).getByTestId("animated-comment").nth(1);
  const timestamp = row.locator('a[href="#ghost-comments-' + id + '"]');
  const wrapper = row.getByTestId("more-button");
  const more = wrapper.getByRole("button").first();
  const menu = row.getByTestId("comment-context-menu-inner");
  const name = worker ? "More actions" : "";
  const stage = show ? "show" : "hide";
  const label = show ? "Show comment" : "Hide comment";
  const copy = !show && (worker || !!process.env.PARITY_COMMENTS_BUNDLE);
  const labels = [...(copy ? ["Copy link"] : []), "View in admin", label];
  const clipped =
    !worker && page.viewportSize()!.width === 390
      ? show
        ? [label]
        : ["View in admin", label]
      : [];
  const press = (key: string) => page.keyboard.press(key);

  async function tabTo(control: Locator, key = "Tab") {
    await press(key);
    expect(await focused(control), key + " to " + control).toBe(true);
  }

  async function trigger(open: boolean) {
    expect(await wrapper.getByRole("button", { name, exact: true }).count()).toBe(1);
    expect(await more.getAttribute("aria-expanded")).toBe(worker ? String(open) : null);
  }

  async function closed(step: string) {
    await menu.waitFor({ state: "hidden" });
    await trigger(false);
    const body = await row.evaluate(
      () => document.hasFocus() && document.activeElement === document.body,
    );
    expect.soft(changed ? !body : body, "Focus after " + step + " / " + stage).toBe(true);
  }

  // Enter the answer by Tab, including the frame boundary on the first visit.
  // The rest of the page can differ between Source implementations.
  for (let i = 0; i < 40 && !(await focused(timestamp)); i++) await press("Tab");
  expect(await focused(timestamp), "Tab to the answer timestamp").toBe(true);
  if (!show) {
    for (const action of ["Like", "Dislike", "Reply"])
      await tabTo(row.getByRole("button", { name: action, exact: true }));
  }
  await tabTo(more);
  await trigger(false);
  await capture(page, stage + "-trigger");

  for (const dismiss of [true, false]) {
    await press("Enter");
    await menu.waitFor();
    expect(await focused(more)).toBe(true);
    await trigger(true);
    expect(await menu.innerText()).toBe(labels.join("\n"));
    const link = menu.getByRole("link", { name: "View in admin", exact: true });
    expect(await link.getAttribute("href")).toBe(
      new URL("/ghost/#/comments/?id=is:" + id, page.url()).href,
    );
    expect(await clippedLabels(menu)).toEqual(clipped);
    if (dismiss) await capture(page, stage + "-open");
    for (const text of labels) {
      await tabTo(
        text === "View in admin" ? link : menu.getByRole("button", { name: text, exact: true }),
      );
    }
    expect(calls).toHaveLength(0);
    const cut = await clippedLabels(menu);
    if (!dismiss) {
      expect(cut).toEqual(clipped);
      await capture(page, stage + "-action");
      await press("Enter");
      await expect
        .poll(() => row.getByText("Hidden for members", { exact: true }).isVisible())
        .toBe(!show);
      await closed("activation");
      return;
    }
    expect.soft(changed ? ["Copy link"] : cut, "Clipped labels / " + stage).toEqual(clipped);
    await press("Escape");
    await closed("Escape");
    await capture(page, stage + "-escape");
    await tabTo(more, "Shift+Tab");
  }
}
