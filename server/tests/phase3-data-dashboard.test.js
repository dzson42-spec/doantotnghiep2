import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

process.env.NODE_ENV = "test";
process.env.DB_DRIVER = "memory";

const { default: app } = await import("../src/app.js");
const { resetMemoryUsersForTest } = await import("../src/repositories/user.repository.js");
const { resetCatalogForTest } = await import("../src/repositories/catalog.repository.js");
const { resetBookingsForTest } = await import("../src/repositories/booking.repository.js");

let server;
let baseUrl;
let adminCookie = "";
let userCookie = "";

const extractCookies = (res) => {
  const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  return setCookie.map((c) => c.split(";")[0]).join("; ");
};

describe("Phase 3: Dynamic Movie Status, Real Dashboard Stats, Shapes & Profile", () => {
  before(async () => {
    await resetMemoryUsersForTest();
    resetCatalogForTest();
    resetBookingsForTest();

    await new Promise((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: "admin@cinevite.demo", password: "Admin@1234" }),
    });
    adminCookie = extractCookies(adminLogin);

    const userLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: "khachhang@cinevite.demo", password: "Demo@1234" }),
    });
    userCookie = extractCookies(userLogin);
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it("computes movie status dynamically (showing for movies with future showtimes, upcoming for future releaseDate without showtimes)", async () => {
    const createUpcoming = await fetch(`${baseUrl}/api/admin/movies`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        title: "Phim Sắp Chiếu 2027",
        duration: 110,
        releaseDate: "2027-06-01",
      }),
    });
    assert.equal(createUpcoming.status, 201);

    const res = await fetch(`${baseUrl}/api/movies`);
    assert.equal(res.status, 200);
    const items = (await res.json()).data.items;
    const mai = items.find((m) => m.id === "1");
    const upcoming = items.find((m) => m.title === "Phim Sắp Chiếu 2027");
    assert.equal(mai?.status, "showing");
    assert.equal(upcoming?.status, "upcoming");
  });

  it("returns real dashboard user counts (not hardcoded 142) and consistent array/object shapes", async () => {
    const summaryRes = await fetch(`${baseUrl}/api/admin/dashboard/summary`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(summaryRes.status, 200);
    const summary = (await summaryRes.json()).data;
    assert.equal(summary.totalUsers, 2);
    assert.notEqual(summary.totalUsers, 142);

    const [topMoviesRes, revenueRes, reviewsRes, bannersRes] = await Promise.all([
      fetch(`${baseUrl}/api/admin/reports/top-movies`, { headers: { Cookie: adminCookie } }),
      fetch(`${baseUrl}/api/admin/reports/revenue`, { headers: { Cookie: adminCookie } }),
      fetch(`${baseUrl}/api/admin/reviews`, { headers: { Cookie: adminCookie } }),
      fetch(`${baseUrl}/api/admin/cms/banners`, { headers: { Cookie: adminCookie } }),
    ]);

    assert.equal(topMoviesRes.status, 200);
    assert.ok(Array.isArray((await topMoviesRes.json()).data));
    assert.equal(revenueRes.status, 200);
    const rev = (await revenueRes.json()).data;
    assert.ok(rev.expected && rev.actual);
    assert.equal(reviewsRes.status, 200);
    assert.ok(Array.isArray((await reviewsRes.json()).data));
    assert.equal(bannersRes.status, 200);
    assert.ok(Array.isArray((await bannersRes.json()).data));
  });

  it("persists user profile updates via PATCH /api/auth/profile and returns updated user", async () => {
    const res = await fetch(`${baseUrl}/api/auth/profile`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: userCookie },
      body: JSON.stringify({ name: "Khách Hàng Đã Đổi Tên", address: "Quận 1, TP.HCM" }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.data.user.name, "Khách Hàng Đã Đổi Tên");
    assert.equal(body.data.user.address, "Quận 1, TP.HCM");
  });
});
