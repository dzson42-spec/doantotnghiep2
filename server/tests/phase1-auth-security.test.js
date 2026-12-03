import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

process.env.NODE_ENV = "test";
process.env.DB_DRIVER = "memory";

const { default: app } = await import("../src/app.js");
const { resetMemoryUsersForTest } = await import("../src/repositories/user.repository.js");

let server;
let baseUrl;

const extractCookies = (res) => {
  const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  return setCookie.map((c) => c.split(";")[0]).join("; ");
};

describe("Phase 1: Security, Auth, RBAC & Booking Lookup", () => {
  before(async () => {
    await resetMemoryUsersForTest();
    await new Promise((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it("returns 401 when logging in with wrong password", async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: "khachhang@cinevite.demo",
        password: "WrongPassword1!",
      }),
    });
    assert.equal(res.status, 401);
    const body = await res.json();
    assert.equal(body.success, false);
  });

  it("issues httpOnly accessToken and refreshToken cookies on valid login and authenticates /auth/me", async () => {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: "khachhang@cinevite.demo",
        password: "Demo@1234",
      }),
    });
    assert.equal(res.status, 200);

    const rawCookies = res.headers.getSetCookie();
    assert.ok(rawCookies.some((c) => c.startsWith("accessToken=") && c.includes("HttpOnly")));
    assert.ok(rawCookies.some((c) => c.startsWith("refreshToken=") && c.includes("HttpOnly")));

    const cookieHeader = extractCookies(res);
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.data.user.email, "khachhang@cinevite.demo");
    assert.equal(meBody.data.user.role, "user");
  });

  it("returns 403 when a regular user calls /api/admin/* endpoints", async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: "khachhang@cinevite.demo",
        password: "Demo@1234",
      }),
    });
    const cookieHeader = extractCookies(loginRes);

    const adminSummaryRes = await fetch(`${baseUrl}/api/admin/dashboard/summary`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(adminSummaryRes.status, 403);

    const adminUsersRes = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(adminUsersRes.status, 403);
  });

  it("returns 200 when an admin calls /api/admin/dashboard/summary", async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identifier: "admin@cinevite.demo",
        password: "Admin@1234",
      }),
    });
    assert.equal(loginRes.status, 200);
    const cookieHeader = extractCookies(loginRes);

    const adminSummaryRes = await fetch(`${baseUrl}/api/admin/dashboard/summary`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(adminSummaryRes.status, 200);
  });

  it("enforces unified 8-char complex password policy on register", async () => {
    const weakRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Test Weak",
        email: "weak@cinevite.demo",
        password: "123456",
      }),
    });
    assert.equal(weakRes.status, 400);

    const strongRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Test Strong",
        email: "strong@cinevite.demo",
        password: "Strong@123",
      }),
    });
    assert.equal(strongRes.status, 201);
  });

  it("does not expose resetToken in /api/auth/forgot-password response", async () => {
    const res = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "khachhang@cinevite.demo" }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data?.resetToken, undefined);
  });

  it("requires exact matching code and contact for booking lookup and returns 404 on mismatch", async () => {
    const missingContactRes = await fetch(`${baseUrl}/api/bookings/lookup?code=CVCDFC0704`);
    assert.equal(missingContactRes.status, 400);

    const wrongCodeRes = await fetch(
      `${baseUrl}/api/bookings/lookup?code=WRONGCODE&contact=khachhang@cinevite.demo`,
    );
    assert.equal(wrongCodeRes.status, 404);

    const partialPhoneRes = await fetch(
      `${baseUrl}/api/bookings/lookup?code=CVCDFC0704&contact=0900`,
    );
    assert.equal(partialPhoneRes.status, 404);

    const exactRes = await fetch(
      `${baseUrl}/api/bookings/lookup?code=CVCDFC0704&contact=khachhang@cinevite.demo`,
    );
    assert.equal(exactRes.status, 200);
    const exactBody = await exactRes.json();
    assert.equal(exactBody.data.bookingCode, "CVCDFC0704");
  });
});
