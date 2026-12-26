import { instant } from "@next/playwright";
import { expect, test } from "@playwright/test";

for (const width of [390, 1280]) {
  test(`login header renders before the session resolves at ${width}px`, async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    const heading = page.getByRole("heading", { name: "Open your inbox" });
    const header = page.getByTestId("login-header").filter({ visible: true });

    await instant(
      page,
      async () => {
        await page.goto("/login");
        await expect(header).toBeVisible();
        await expect(header.getByRole("link", { name: "Docs" })).toBeVisible();
        await expect(heading).toBeHidden();
      },
      { baseURL },
    );

    await expect(heading).toBeVisible();
    await expect(header).toBeVisible();
  });
}

test("Get started opens sign-in and the sample inbox can be dismissed", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Get started" }).first().click();
  await expect(page).toHaveURL("/login");
  await page.getByRole("button", { name: "Explore a sample inbox" }).click();
  await page.getByRole("button", { name: "Exit inbox" }).click();
  await expect(
    page.getByRole("heading", { name: "Open your inbox" }),
  ).toBeVisible();
});
