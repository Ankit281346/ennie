import { test, expect } from "@playwright/test";

test.describe("Twiggy Genie Comprehensive E2E Browser Suite", () => {
  test("registration, login, dietary/allergen profile, unsafe rejection, substitution, multi-turn cart qty, preview, place & track order", async ({
    page,
  }) => {
    const email = `e2e-${Date.now()}@twiggy-genie.local`;
    await page.goto("/");

    // 1. Register a new vegetarian user with peanut allergen
    await page.getByRole("button", { name: "register" }).click();
    await page.getByPlaceholder("Ankit Jaiswal").fill("E2E Tester");
    await page.getByPlaceholder("you@example.com").fill(email);
    await page.getByPlaceholder("••••••••").fill("password123");
    await page.getByRole("button", { name: "Create Account" }).click();

    await expect(page.getByText("What are you craving today?")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("no peanut", { exact: true })).toBeVisible();

    // Verify browser auth uses HttpOnly cookies with zero JWT leaked in localStorage
    const leakedToken = await page.evaluate(() => localStorage.getItem("twiggy_token"));
    expect(leakedToken).toBeNull();

    // Verify session restoration on full page reload
    await page.reload();
    await expect(page.getByText("What are you craving today?")).toBeVisible({ timeout: 10_000 });

    // 2. Logout and verify Login flow
    await page.getByTitle("Switch Profile / Logout").click();
    await page.getByRole("button", { name: "login" }).click();
    await page.getByPlaceholder("you@example.com").fill(email);
    await page.getByPlaceholder("••••••••").fill("password123");
    await page.getByRole("button", { name: "Sign In" }).click();

    await expect(page.getByText("What are you craving today?")).toBeVisible({ timeout: 10_000 });

    // 3. Natural-language constrained request + restaurant/dish discovery + MCP tool trace
    const chatInput = page.getByPlaceholder(/Ask Genie to find dishes/i);
    await chatInput.fill(
      "Order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian"
    );
    await page.locator('form button[type="submit"]').click();

    await expect(page.getByText(/MCP Tool Trace/i)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Order Preview Ready")).toBeVisible({ timeout: 20_000 });

    // 4. Reject unsafe non-veg dish for vegetarian profile
    await chatInput.fill("Add chicken biryani");
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByText(/conflicts with your/i)).toBeVisible({ timeout: 20_000 });

    // 5. Multi-turn dish substitution ("Swap for something less spicy")
    await chatInput.fill("Swap for something less spicy");
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByText(/Swapped your cart item for/i)).toBeVisible({ timeout: 20_000 });

    // 6. Multi-turn quantity update ("Make it two") + Live Cart verification
    await chatInput.fill("Make it two");
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByText(/Updated .* quantity/i)).toBeVisible({ timeout: 20_000 });

    const cartSidebar = page.locator("aside").nth(1);
    await expect(cartSidebar.getByText("2", { exact: true })).toBeVisible();

    // 7. Preview -> Explicit Approve -> Confirm & Place Order
    const previewBtn = page.getByRole("button", { name: "Preview Order" });
    if (await previewBtn.isVisible()) {
      await previewBtn.click();
    }
    await expect(page.getByText("Order Preview Ready")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("PENDING APPROVAL")).toBeVisible();
    await page.getByRole("button", { name: /Approve Order/i }).click();
    await expect(page.getByText("APPROVED", { exact: true })).toBeVisible({ timeout: 10_000 });
    await page.getByRole("button", { name: /Confirm & Place Order/i }).click();

    // 8. Verify Order History & Live Order Tracking + responsive mobile drawer
    const orderBadge = page.getByText(/ORD-[A-Z0-9]+/).first();
    await expect(orderBadge).toBeVisible({ timeout: 15_000 });
    const orderIdText = await orderBadge.innerText();

    await chatInput.fill(`Where is my order ${orderIdText}?`);
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByText(new RegExp(`${orderIdText}.*currently`, "i"))).toBeVisible({
      timeout: 15_000,
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await expect(page.getByRole("button").first()).toBeVisible();
  });

  test("typing 'yes' in web chat records explicit approval and places the order without clicking Approve button", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Start Isolated Session" }).click();
    await expect(page.getByText("What are you craving today?")).toBeVisible({ timeout: 10_000 });

    const chatInput = page.getByPlaceholder(/Ask Genie to find dishes/i);
    await chatInput.fill(
      "Order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian"
    );
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByText("Order Preview Ready")).toBeVisible({ timeout: 20_000 });

    // User types "yes" directly in web chat instead of clicking the Approve button
    await chatInput.fill("yes");
    await page.locator('form button[type="submit"]').click();

    await expect(page.getByText(/has been placed!/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/ORD-[A-Z0-9]+/).first()).toBeVisible({ timeout: 10_000 });
  });
});
