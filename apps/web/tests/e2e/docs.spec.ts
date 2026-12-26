import { expect, test } from "@playwright/test";

test("docs utilities stay out of the homepage after client navigation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");

  const header = page.getByRole("banner");
  const workflow = header.getByRole("link", { name: "How it works" });
  await expect(workflow).toBeVisible();
  await header.getByRole("link", { name: "Docs" }).click();
  await expect(page.getByRole("heading", { name: "Quickstart" })).toBeVisible();

  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.goBack();

  // A second global .hidden rule would override the desktop md:block.
  await expect(workflow).toBeVisible();
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(workflow).toBeHidden();
});
