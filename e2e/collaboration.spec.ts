import { expect, test, type Page } from "@playwright/test";

async function drawLine(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const box = await page.getByTestId("board").boundingBox();
  if (box === null) throw new Error("board not visible");
  await page.mouse.move(box.x + from[0], box.y + from[1]);
  await page.mouse.down();
  for (let step = 1; step <= 10; step++) {
    const t = step / 10;
    await page.mouse.move(
      box.x + from[0] + (to[0] - from[0]) * t,
      box.y + from[1] + (to[1] - from[1]) * t,
    );
  }
  await page.mouse.up();
}

async function openBoard(
  browser: import("@playwright/test").Browser,
  board: string,
): Promise<Page> {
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

test("each person sees the other's named cursor", async ({ browser }) => {
  const board = `e2e-presence-${Date.now()}`;
  const alice = await openBoard(browser, board);
  const nameField = alice.getByLabel("You");
  await nameField.fill("Alice");
  await nameField.press("Enter");
  const bob = await openBoard(browser, board);

  await expect(bob.getByRole("list", { name: "Also here" })).toContainText("Alice");
  const box = await alice.getByTestId("board").boundingBox();
  await alice.mouse.move(box!.x + 150, box!.y + 120);
  const cursor = bob.getByTestId("remote-cursor");
  await expect(cursor).toContainText("Alice");

  await alice.close();
  await expect(cursor).toHaveCount(0);
});

test("rewinding shows earlier states and a fork keeps the chosen one", async ({ browser }) => {
  const board = `e2e-rewind-${Date.now()}`;
  const page = await openBoard(browser, board);
  const canvas = page.getByTestId("board");
  await drawLine(page, [80, 80], [240, 80]);
  await expect(canvas).toHaveAttribute("data-stroke-count", "1");
  // Let the server's 250 ms batch close, so the first entry cannot also hold
  // the start of the second stroke (it did on a fast CI runner).
  await page.waitForTimeout(400);
  await drawLine(page, [80, 200], [240, 200]);
  await expect(canvas).toHaveAttribute("data-stroke-count", "2");

  await page.getByRole("button", { name: "Rewind" }).click();
  const slider = page.getByRole("slider", { name: "Point in time" });
  // A stroke can span several batches, so the exact entry count varies.
  // Entry 1 holds the start of the first stroke and nothing of the second.
  await expect(page.getByTestId("rewind-position")).not.toContainText("0 / 0");
  const entries = Number(await slider.getAttribute("max"));
  expect(entries).toBeGreaterThanOrEqual(2);
  await expect(canvas).toHaveAttribute("data-stroke-count", "2");
  await slider.fill("0");
  await expect(canvas).toHaveAttribute("data-stroke-count", "0");

  await slider.fill("1");
  await expect(canvas).toHaveAttribute("data-stroke-count", "1");
  await page.getByRole("button", { name: "Fork from here" }).click();
  await expect(page).toHaveURL(new RegExp(`board=${board}-fork-[0-9a-f]{6}`));
  await expect(page.getByText(`Forked from ${board}`)).toBeVisible();
  await expect(canvas).toHaveAttribute("data-stroke-count", "1");

  // The original board still has both strokes.
  const original = await openBoard(browser, board);
  await expect(original.getByTestId("board")).toHaveAttribute("data-stroke-count", "2");
});

test("a thread pinned to a shape is flagged when someone moves the shape", async ({ browser }) => {
  const board = `e2e-threads-${Date.now()}`;
  const alice = await openBoard(browser, board);
  const bob = await openBoard(browser, board);
  await drawLine(alice, [100, 100], [200, 100]);

  await alice.getByRole("button", { name: "Comment" }).click();
  await drawLine(alice, [80, 80], [220, 130]);
  await alice.getByPlaceholder("Start a thread about this area").fill("Should this be longer?");
  await alice.getByRole("button", { name: "Pin thread" }).click();

  const bobThread = bob.getByTestId("thread");
  await expect(bobThread).toContainText("Should this be longer?");
  await expect(bob.getByTestId("anchor-state")).toHaveCount(0);

  await bob.getByRole("button", { name: "Move" }).click();
  await drawLine(bob, [150, 100], [150, 300]);
  await expect(alice.getByRole("heading", { name: "Needs a look" })).toBeVisible();
  await expect(alice.getByTestId("anchor-state")).toHaveText("Shapes moved");

  await bob.getByRole("button", { name: /^Thread 1:/ }).click();
  await bob.getByPlaceholder("Reply").fill("Moved it lower");
  await bob.getByRole("button", { name: "Reply", exact: true }).click();
  await expect(alice.getByTestId("thread")).toContainText("Moved it lower");
});
