// Playwright E2E Test Specification (Giai đoạn 5)
// Cài đặt: npm i -D @playwright/test && npx playwright install
// Chạy khi cả server (5000) và client (5173) đang hoạt động: npx playwright test

import { test, expect } from "@playwright/test";

test.describe("CineVite E2E Flows", () => {
  test("Guest booking flow: movie -> theater -> seats -> checkout -> sandbox IPN -> signed QR", async ({ page }) => {
    await page.goto("http://localhost:5173/movie/1");
    await expect(page.getByText("Chọn Rạp Chiếu")).toBeVisible();

    await page.locator(".time-btn").first().click();
    await page.getByRole("button", { name: "Tiếp tục chọn ghế" }).click();

    await expect(page).toHaveURL(/\/book\/1/);
    await page.locator(".seat-btn:not([disabled])").first().click();
    await page.getByRole("button", { name: /Tiếp tục/i }).click();

    await expect(page).toHaveURL(/\/checkout/);
    await page.fill("#name", "Khách E2E");
    await page.fill("#email", "e2e@cinevite.demo");
    await page.fill("#phone", "0901234567");
    await page.getByRole("button", { name: /Xác nhận thanh toán/i }).click();

    await expect(page.getByText(/Cổng Thanh Toán Sandbox/i)).toBeVisible();
    await page.getByRole("button", { name: /Xác nhận thanh toán thành công/i }).click();

    await expect(page.getByText(/Thanh Toán Thành Công/i)).toBeVisible();
    await expect(page.locator(".ticket-qr svg")).toBeVisible();
  });

  test("404 page renders NotFound instead of Home", async ({ page }) => {
    await page.goto("http://localhost:5173/duong-dan-khong-ton-tai");
    await expect(page.getByText("404")).toBeVisible();
    await expect(page.getByText(/Không tìm thấy trang/i)).toBeVisible();
  });
});
