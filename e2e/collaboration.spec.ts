import { expect, test, type Page } from "@playwright/test";

async function drawLine(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const box = await page.getByTestId("board").boundingBox();
  if (box === null) throw new Error("board not visible");
  await page.mouse.move(box.x + from[0], box.y + from[1]);
  await page.mouse.down();
  for (let step = 1; step <= 10; step++) {
    const t = step / 10;
    await page.mouse.move(box.x + from[0] + (to[0] - from[0]) * t, box.y + from[1] + (to[1] - from[1]) * t);
  }
  await page.mouse.up();
}

async function openBoard(browser: import("@playwright/test").Browser, board: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`/?board=${board}`);
  await expect(page.getByRole("status")).toHaveAttribute("data-status", "connected");
  return page;
}

test("two people see each other's strokes and erasures live", async ({ browser }) => {
  const board = `e2e-${Date.now()}`;
  const alice = await openBoard(browser, board);
  const bob = await openBoard(browser, board);

  await drawLine(alice, [100, 100], [300, 160]);
  await expect(bob.getByTestId("board")).toHaveAttribute("data-stroke-count", "1");

  await bob.getByRole("button", { name: "Eraser" }).click();
  await drawLine(bob, [200, 90], [200, 170]);
  await expect(alice.getByTestId("board")).toHaveAttribute("data-stroke-count", "0");
});
