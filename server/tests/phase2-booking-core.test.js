import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

process.env.NODE_ENV = "test";
process.env.DB_DRIVER = "memory";

const { default: app } = await import("../src/app.js");
const { resetMemoryUsersForTest } = await import("../src/repositories/user.repository.js");
const { resetCatalogForTest } = await import("../src/repositories/catalog.repository.js");
const { resetBookingsForTest, expireHeldBookings } = await import("../src/repositories/booking.repository.js");

let server;
let baseUrl;
let adminCookie = "";
let userCookie = "";

const extractCookies = (res) => {
  const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  return setCookie.map((c) => c.split(";")[0]).join("; ");
};

describe("Phase 2: Booking Core, Seat Lock, Pricing, Promos, Sandbox IPN & QR Check-in", () => {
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

  it("filters out expired showtimes and returns only future showtimes with theater info", async () => {
    const res = await fetch(`${baseUrl}/api/showtimes`);
    assert.equal(res.status, 200);
    const body = await res.json();
    const list = body.data;
    assert.ok(list.length >= 4);
    assert.ok(list.every((st) => new Date(st.startTime).getTime() > Date.now()));
    assert.ok(list.every((st) => st.theaterName && st.auditoriumName && st.format));
    assert.equal(list.some((st) => st.id === "st_expired_1"), false);
  });

  it("serves DB-backed seat map where seeded sold seats H10, D11, B9 are marked booked", async () => {
    const res = await fetch(`${baseUrl}/api/bookings/showtimes/st_future_1/seats`);
    assert.equal(res.status, 200);
    const body = await res.json();
    const seats = body.data.seats;
    for (const soldId of ["H10", "D11", "B9"]) {
      const seat = seats.find((s) => s.id === soldId);
      assert.equal(seat?.status, "booked", `${soldId} should be booked`);
    }
    const freeSeat = seats.find((s) => s.id === "A1");
    assert.equal(freeSeat?.status, "available");
  });

  it("enforces 5-min TTL seat lock and returns 409 on concurrent hold attempt", async () => {
    const hold1 = await fetch(`${baseUrl}/api/bookings/hold-seats`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ showtimeId: "st_future_1", seatIds: ["A1"] }),
    });
    assert.equal(hold1.status, 201);
    const hold1Body = await hold1.json();
    assert.ok(hold1Body.data.holdToken);
    assert.equal(hold1Body.data.ttlSeconds, 300);

    const hold2 = await fetch(`${baseUrl}/api/bookings/hold-seats`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ showtimeId: "st_future_1", seatIds: ["A1"] }),
    });
    assert.equal(hold2.status, 409);
  });

  it("computes price server-side (seats + combos - promo), enforces promo perUserLimit, transitions pending->paid via IPN, and verifies signed QR check-in", async () => {
    const holdRes = await fetch(`${baseUrl}/api/bookings/hold-seats`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: userCookie },
      body: JSON.stringify({ showtimeId: "st_future_1", seatIds: ["A2"] }),
    });
    assert.equal(holdRes.status, 201);
    const { holdToken } = (await holdRes.json()).data;

    // st_future_1 basePrice is 120000; combo cb1 is 65000 => 185000; CINEVITE10 => -18500 => 166500
    const createRes = await fetch(`${baseUrl}/api/bookings/client-complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: userCookie },
      body: JSON.stringify({
        showtimeId: "st_future_1",
        seatIds: ["A2"],
        holdToken,
        combos: [{ comboId: "cb1", quantity: 1 }],
        promoCode: "CINEVITE10",
        paymentMethod: "momo",
        // Attempted client tampering should be ignored
        totalPrice: 1,
        finalAmount: 1,
        customer: { name: "Khách Hàng Demo", email: "khachhang@cinevite.demo", phone: "0900000000" },
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()).data;
    assert.equal(created.status, "pending");
    assert.equal(created.seatAmount, 120000);
    assert.equal(created.comboAmount, 65000);
    assert.equal(created.discount, 18500);
    assert.equal(created.finalAmount, 166500);
    assert.ok(created.qrToken.startsWith("CV1."));

    // Reusing CINEVITE10 by the same user must be rejected
    const reusePromo = await fetch(`${baseUrl}/api/promotions/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: userCookie },
      body: JSON.stringify({ code: "CINEVITE10", orderAmount: 100000, email: "khachhang@cinevite.demo" }),
    });
    assert.equal(reusePromo.status, 400);

    // Sandbox payment create + IPN transition pending -> paid
    const payCreate = await fetch(`${baseUrl}/api/payments/sandbox/create`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookingCode: created.bookingCode, provider: "momo" }),
    });
    assert.equal(payCreate.status, 200);
    const sandbox = (await payCreate.json()).data;

    const ipnRes = await fetch(`${baseUrl}/api/payments/sandbox/ipn`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bookingCode: sandbox.bookingCode,
        paymentRef: sandbox.paymentRef,
        provider: "momo",
        resultCode: 0,
        signature: sandbox.signature,
      }),
    });
    assert.equal(ipnRes.status, 200);
    const paidBooking = (await ipnRes.json()).data;
    assert.equal(paidBooking.status, "paid");

    // Forged QR rejected
    const forgedCheckIn = await fetch(`${baseUrl}/api/bookings/check-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ qrToken: "CV1.forged.token" }),
    });
    assert.equal(forgedCheckIn.status, 400);

    // Valid signed QR check-in succeeds
    const validCheckIn = await fetch(`${baseUrl}/api/bookings/check-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ qrToken: created.qrToken }),
    });
    assert.equal(validCheckIn.status, 200);
    const checked = (await validCheckIn.json()).data;
    assert.equal(checked.status, "used");

    // Duplicate QR check-in rejected with 409
    const dupCheckIn = await fetch(`${baseUrl}/api/bookings/check-in`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({ qrToken: created.qrToken }),
    });
    assert.equal(dupCheckIn.status, 409);
  });

  it("persists admin-created promotions and allows cancelling future paid bookings with refund", async () => {
    const createPromo = await fetch(`${baseUrl}/api/admin/promotions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        code: "TET2027",
        name: "Ưu đãi Tết",
        type: "fixed",
        value: 25000,
        minOrderAmount: 100000,
        usageLimit: 10,
      }),
    });
    assert.equal(createPromo.status, 201);

    const listPromos = await fetch(`${baseUrl}/api/admin/promotions`, {
      headers: { Cookie: adminCookie },
    });
    assert.equal(listPromos.status, 200);
    const promos = (await listPromos.json()).data;
    assert.ok(promos.some((p) => p.code === "TET2027"));

    // Cancel seeded future booking CVCDFC0704 -> refunded & seat H10 released
    const cancelRes = await fetch(`${baseUrl}/api/bookings/CVCDFC0704/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: userCookie },
      body: JSON.stringify({ reason: "Đổi lịch" }),
    });
    assert.equal(cancelRes.status, 200);
    const cancelled = (await cancelRes.json()).data;
    assert.equal(cancelled.status, "cancelled");
    assert.ok(cancelled.refundAmount > 0);
  });

  it("expires online pending bookings after 15 minutes, releases seats, and rejects late IPN with 409", async () => {
    const holdRes = await fetch(`${baseUrl}/api/bookings/hold-seats`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: userCookie },
      body: JSON.stringify({ showtimeId: "st_future_1", seatIds: ["A9"] }),
    });
    assert.equal(holdRes.status, 201);
    const { holdToken } = (await holdRes.json()).data;

    const createRes = await fetch(`${baseUrl}/api/bookings/client-complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: userCookie },
      body: JSON.stringify({
        showtimeId: "st_future_1",
        seatIds: ["A9"],
        holdToken,
        paymentMethod: "momo",
        customer: { name: "Khách Hàng Demo", email: "khachhang@cinevite.demo", phone: "0900000000" },
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()).data;
    assert.equal(created.status, "pending");
    assert.ok(created.expiresAt, "Online booking must have expiresAt");

    // User initiates sandbox payment before expiry
    const payCreate = await fetch(`${baseUrl}/api/payments/sandbox/create`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bookingCode: created.bookingCode, provider: "momo" }),
    });
    assert.equal(payCreate.status, 200);
    const sandbox = (await payCreate.json()).data;

    // Before expiry: should not be marked expired
    const notYetCount = await expireHeldBookings(new Date(Date.now() + 5 * 60 * 1000));
    assert.equal(notYetCount, 0);

    // After 16 minutes: should expire and release seat A9
    const expiredCount = await expireHeldBookings(new Date(Date.now() + 16 * 60 * 1000));
    assert.ok(expiredCount >= 1);

    const seatMapRes = await fetch(`${baseUrl}/api/bookings/showtimes/st_future_1/seats`);
    assert.equal(seatMapRes.status, 200);
    const seats = (await seatMapRes.json()).data.seats;
    const seatA9 = seats.find((s) => s.id === "A9");
    assert.equal(seatA9?.status, "available");

    // Late IPN on expired booking must be rejected with 409
    const lateIpn = await fetch(`${baseUrl}/api/payments/sandbox/ipn`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bookingCode: sandbox.bookingCode,
        paymentRef: sandbox.paymentRef,
        provider: "momo",
        resultCode: 0,
        signature: sandbox.signature,
      }),
    });
    assert.equal(lateIpn.status, 409);
  });

  it("does not expire cash bookings", async () => {
    const holdRes = await fetch(`${baseUrl}/api/bookings/hold-seats`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: userCookie },
      body: JSON.stringify({ showtimeId: "st_future_1", seatIds: ["A8"] }),
    });
    assert.equal(holdRes.status, 201);
    const { holdToken } = (await holdRes.json()).data;

    const createRes = await fetch(`${baseUrl}/api/bookings/client-complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: userCookie },
      body: JSON.stringify({
        showtimeId: "st_future_1",
        seatIds: ["A8"],
        holdToken,
        paymentMethod: "cash",
        customer: { name: "Khách Hàng Demo", email: "khachhang@cinevite.demo", phone: "0900000000" },
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()).data;
    assert.equal(created.status, "pending");
    assert.equal(created.expiresAt, null);

    await expireHeldBookings(new Date(Date.now() + 60 * 60 * 1000));

    const lookupRes = await fetch(
      `${baseUrl}/api/bookings/lookup?code=${encodeURIComponent(created.bookingCode)}&contact=${encodeURIComponent("khachhang@cinevite.demo")}`,
    );
    assert.equal(lookupRes.status, 200);
    const fetched = (await lookupRes.json()).data;
    assert.equal(fetched.status, "pending");
  });
});
