import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import bcrypt from "bcryptjs";

process.env.NODE_ENV = "test";
process.env.DB_DRIVER = "memory";

const { default: app } = await import("../src/app.js");
const userRepo = await import("../src/repositories/user.repository.js");
const { resetCatalogForTest } = await import("../src/repositories/catalog.repository.js");
const { resetBookingsForTest } = await import("../src/repositories/booking.repository.js");

let server;
let baseUrl;
let adminCookie = "";
let customerCookie = "";
let otherUserCookie = "";
let staffCookie = "";
let managerCookie = "";

const extractCookies = (res) => {
  const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  return setCookie.map((c) => c.split(";")[0]).join("; ");
};

const loginAs = async (identifier, password) => {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier, password }),
  });
  return extractCookies(res);
};

describe("Phase 4: Ownership, RBAC (Manager/Staff), Weekly Showtimes & Conflict Guards", () => {
  before(async () => {
    await userRepo.resetMemoryUsersForTest();
    resetCatalogForTest();
    resetBookingsForTest();

    await userRepo.createUser({
      name: "Other Customer",
      email: "other@cinevite.demo",
      phone: "0988888888",
      passwordHash: await bcrypt.hash("Other@1234", 10),
      role: "user",
    });
    await userRepo.createUser({
      name: "Staff Demo",
      email: "staff@cinevite.demo",
      phone: "0977777777",
      passwordHash: await bcrypt.hash("Staff@1234", 10),
      role: "staff",
    });
    await userRepo.createUser({
      name: "Manager Demo",
      email: "manager@cinevite.demo",
      phone: "0966666666",
      passwordHash: await bcrypt.hash("Manager@1234", 10),
      role: "manager",
    });

    await new Promise((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    adminCookie = await loginAs("admin@cinevite.demo", "Admin@1234");
    customerCookie = await loginAs("khachhang@cinevite.demo", "Demo@1234");
    otherUserCookie = await loginAs("other@cinevite.demo", "Other@1234");
    staffCookie = await loginAs("staff@cinevite.demo", "Staff@1234");
    managerCookie = await loginAs("manager@cinevite.demo", "Manager@1234");
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it("enforces booking ownership on GET /api/bookings/:id (403 for other user & unverified guest, 200 for owner/admin/verified guest)", async () => {
    // BK_0704 belongs to u_customer (khachhang@cinevite.demo)
    const otherRes = await fetch(`${baseUrl}/api/bookings/BK_0704`, {
      headers: { Cookie: otherUserCookie },
    });
    assert.equal(otherRes.status, 403);

    const guestNoContact = await fetch(`${baseUrl}/api/bookings/BK_0704`);
    assert.equal(guestNoContact.status, 403);

    const guestWithContact = await fetch(
      `${baseUrl}/api/bookings/BK_0704?contact=${encodeURIComponent("khachhang@cinevite.demo")}`,
    );
    assert.equal(guestWithContact.status, 200);

    const ownerRes = await fetch(`${baseUrl}/api/bookings/BK_0704`, {
      headers: { Cookie: customerCookie },
    });
    assert.equal(ownerRes.status, 200);

    const adminRes = await fetch(`${baseUrl}/api/bookings/BK_0704`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(adminRes.status, 200);
  });

  it("returns 403 when staff calls /api/admin/reports/revenue and 200 when manager calls it", async () => {
    const staffRes = await fetch(`${baseUrl}/api/admin/reports/revenue`, {
      headers: { Cookie: staffCookie },
    });
    assert.equal(staffRes.status, 403);

    const managerRes = await fetch(`${baseUrl}/api/admin/reports/revenue`, {
      headers: { Cookie: managerCookie },
    });
    assert.equal(managerRes.status, 200);
  });

  it("rejects overlapping showtimes in the same auditorium with 409 (TC09)", async () => {
    const futureBase = new Date(Date.now() + 5 * 86400000);
    futureBase.setHours(14, 0, 0, 0);

    const okRes = await fetch(`${baseUrl}/api/admin/showtimes`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: managerCookie },
      body: JSON.stringify({
        movieId: "1",
        theaterId: "th_landmark",
        auditoriumId: "aud_lm_2",
        format: "2D",
        basePrice: 80000,
        startTime: futureBase.toISOString(),
      }),
    });
    assert.equal(okRes.status, 201);

    // 30 minutes later in same auditorium -> overlaps (131m + 15m cleanup)
    const overlapTime = new Date(futureBase.getTime() + 30 * 60000);
    const conflictRes = await fetch(`${baseUrl}/api/admin/showtimes`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: managerCookie },
      body: JSON.stringify({
        movieId: "2",
        theaterId: "th_landmark",
        auditoriumId: "aud_lm_2",
        format: "2D",
        basePrice: 80000,
        startTime: overlapTime.toISOString(),
      }),
    });
    assert.equal(conflictRes.status, 409);
  });

  it("generates weekly showtimes via POST /api/admin/showtimes/weekly and skips existing/past slots", async () => {
    const res1 = await fetch(`${baseUrl}/api/admin/showtimes/weekly`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: managerCookie },
      body: JSON.stringify({
        movieId: "3",
        theaterId: "th_vincom",
        auditoriumId: "aud_vc_1",
        format: "2D",
        basePrice: 85000,
      }),
    });
    assert.equal(res1.status, 201);
    const body1 = await res1.json();
    assert.ok(body1.data.createdCount > 0);

    // Calling again immediately should create 0 duplicates
    const res2 = await fetch(`${baseUrl}/api/admin/showtimes/weekly`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: managerCookie },
      body: JSON.stringify({
        movieId: "3",
        theaterId: "th_vincom",
        auditoriumId: "aud_vc_1",
        format: "2D",
        basePrice: 85000,
      }),
    });
    assert.equal(res2.status, 201);
    const body2 = await res2.json();
    assert.equal(body2.data.createdCount, 0);
  });

  it("blocks deleting a showtime that already has paid/confirmed/used bookings", async () => {
    // st_future_1 has seeded paid bookings BK_0704 and BK_0705
    const delRes = await fetch(`${baseUrl}/api/admin/showtimes/st_future_1`, {
      method: "DELETE",
      headers: { Cookie: adminCookie },
    });
    assert.equal(delRes.status, 409);
  });

  it("enforces promotion usageLimit under concurrent bookings without exceeding limit", async () => {
    const promoRes = await fetch(`${baseUrl}/api/admin/promotions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        code: "ONCEONLY",
        name: "1 lượt duy nhất",
        type: "fixed",
        value: 10000,
        minOrderAmount: 50000,
        usageLimit: 1,
        perUserLimit: 5,
      }),
    });
    assert.equal(promoRes.status, 201);

    const holdA = await (await fetch(`${baseUrl}/api/bookings/hold-seats`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: customerCookie },
      body: JSON.stringify({ showtimeId: "st_future_1", seatIds: ["E1"] }),
    })).json();
    const holdB = await (await fetch(`${baseUrl}/api/bookings/hold-seats`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: otherUserCookie },
      body: JSON.stringify({ showtimeId: "st_future_1", seatIds: ["E2"] }),
    })).json();

    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/bookings/client-complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: customerCookie },
        body: JSON.stringify({
          showtimeId: "st_future_1",
          seatIds: ["E1"],
          holdToken: holdA.data.holdToken,
          promoCode: "ONCEONLY",
          customer: { name: "A", email: "khachhang@cinevite.demo", phone: "0900000000" },
        }),
      }),
      fetch(`${baseUrl}/api/bookings/client-complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: otherUserCookie },
        body: JSON.stringify({
          showtimeId: "st_future_1",
          seatIds: ["E2"],
          holdToken: holdB.data.holdToken,
          promoCode: "ONCEONLY",
          customer: { name: "B", email: "other@cinevite.demo", phone: "0988888888" },
        }),
      }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [201, 400]);
  });
});
