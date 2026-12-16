import "dotenv/config";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
process.env.DB_DRIVER = "mysql";

const { connectDatabase, closeDatabase, getPool } = await import("../src/config/database.js");
const bookingRepo = await import("../src/repositories/booking.repository.js");

const PREFIX = `verify_${Date.now()}`;
const MOVIE_ID = `${PREFIX}_mov`;
const THEATER_ID = `${PREFIX}_th`;
const AUD_ID = `${PREFIX}_aud`;
const SHOWTIME_ID = `${PREFIX}_st`;
const COMBO_ID = `${PREFIX}_cb`;
const PROMO_ID = `${PREFIX}_pr`;
const PROMO_CODE = `VERIFY10_${Date.now()}`;

const results = [];
const runStep = async (name, fn) => {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (err) {
    results.push({ name, ok: false, error: err?.message || String(err) });
    console.error(`FAIL ${name}: ${err?.message || err}`);
  }
};

let pool;

try {
  await connectDatabase();
  pool = getPool();

  // Setup isolated test data with verify_ prefix
  await pool.query(
    `INSERT INTO movies (id, title, duration, genre, age_rating, language, status, is_active)
     VALUES (?, 'Verify Movie', 120, 'Action', 'P', 'Tiếng Việt', 'showing', 1)`,
    [MOVIE_ID],
  );
  await pool.query(
    `INSERT INTO theaters (id, name, city, address, is_active)
     VALUES (?, 'Verify Theater', 'TP.HCM', '123 Verify St', 1)`,
    [THEATER_ID],
  );
  await pool.query(
    `INSERT INTO auditoriums (id, theater_id, name, format, total_seats, is_active)
     VALUES (?, ?, 'Verify Room 01', '2D', 96, 1)`,
    [AUD_ID, THEATER_ID],
  );

  // 3 days ahead so cancellation >= 24h gives 100% refund
  const threeDaysAhead = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  await pool.query(
    `INSERT INTO showtimes (id, movie_id, theater_id, auditorium_id, format, base_price, start_time, is_active)
     VALUES (?, ?, ?, ?, '2D', 120000, ?, 1)`,
    [SHOWTIME_ID, MOVIE_ID, THEATER_ID, AUD_ID, threeDaysAhead],
  );
  await pool.query(
    `INSERT INTO combos (id, name, description, price, original_price, is_active)
     VALUES (?, 'Verify Combo', '1 Popcorn + 1 Drink', 65000, 80000, 1)`,
    [COMBO_ID],
  );
  await pool.query(
    `INSERT INTO promotions (id, code, name, type, value, min_order_amount, max_discount, usage_limit, used_count, per_user_limit, start_date, end_date, is_active)
     VALUES (?, ?, 'Verify 10%', 'percentage', 10, 50000, 100000, 50, 0, 5, DATE_SUB(NOW(), INTERVAL 1 DAY), DATE_ADD(NOW(), INTERVAL 30 DAY), 1)`,
    [PROMO_ID, PROMO_CODE],
  );

  let onlineBooking;

  // 1. Giữ ghế, tạo đơn online, kiểm tra giá phía server (120000 + 65000 - 10% = 166500)
  await runStep("1. Hold seats & create online booking with server pricing", async () => {
    const hold = await bookingRepo.holdSeats({ showtimeId: SHOWTIME_ID, seatIds: ["A1"] });
    assert.ok(hold.holdToken);
    onlineBooking = await bookingRepo.createServerPricedBooking({
      showtimeId: SHOWTIME_ID,
      seatIds: ["A1"],
      holdToken: hold.holdToken,
      combos: [{ comboId: COMBO_ID, quantity: 1 }],
      promoCode: PROMO_CODE,
      paymentMethod: "momo",
      customer: { name: "Verify User", email: "verify@cinevite.local", phone: "0901234567" },
    });
    assert.equal(onlineBooking.status, "pending");
    assert.equal(onlineBooking.seatAmount, 120000);
    assert.equal(onlineBooking.comboAmount, 65000);
    assert.equal(onlineBooking.discount, 18500);
    assert.equal(onlineBooking.finalAmount, 166500);
    assert.ok(onlineBooking.expiresAt);
  });

  // 2. Ghế hiển thị "booked" sau khi đặt
  await runStep("2. Seat shows booked after booking creation", async () => {
    const map = await bookingRepo.getSeatMapForShowtime(SHOWTIME_ID);
    const a1 = map.seats.find((s) => s.id === "A1");
    assert.equal(a1?.status, "booked");
  });

  // 3. Giữ ghế lần hai bởi token khác bị 409
  await runStep("3. Second hold on same seat by another token returns 409", async () => {
    await assert.rejects(
      () => bookingRepo.holdSeats({ showtimeId: SHOWTIME_ID, seatIds: ["A1"] }),
      (err) => err?.statusCode === 409,
    );
  });

  // 4. Đọc lại đơn từ MySQL: đúng số tiền, ghế, combo
  await runStep("4. Re-read booking from MySQL matches amounts, seats, combos", async () => {
    const fetched = await bookingRepo.findBookingByIdOrCode(onlineBooking.id);
    assert.ok(fetched);
    assert.equal(fetched.finalAmount, 166500);
    assert.deepEqual(fetched.clientSeatLabels, ["A1"]);
    assert.equal(fetched.combos.length, 1);
    assert.equal(fetched.combos[0].comboId, COMBO_ID);
  });

  // 5. Khuyến mãi được ghi vào promotion_usages và tăng used_count
  await runStep("5. Promotion recorded in promotion_usages and increments used_count", async () => {
    const [usages] = await pool.query(
      "SELECT * FROM promotion_usages WHERE promotion_id = ? AND booking_id = ?",
      [PROMO_ID, onlineBooking.id],
    );
    assert.equal(usages.length, 1);
    const [promos] = await pool.query("SELECT used_count FROM promotions WHERE id = ?", [PROMO_ID]);
    assert.equal(Number(promos[0].used_count), 1);
  });

  // 6. Hết hạn thanh toán: expireHeldBookings(now + 16 phút) làm ghế trở lại "available"
  await runStep("6. Payment expiry releases seat back to available", async () => {
    const expiredCount = await bookingRepo.expireHeldBookings(new Date(Date.now() + 16 * 60 * 1000));
    assert.ok(expiredCount >= 1);
    const map = await bookingRepo.getSeatMapForShowtime(SHOWTIME_ID);
    const a1 = map.seats.find((s) => s.id === "A1");
    assert.equal(a1?.status, "available");
  });

  // 7. IPN muộn bị 409
  await runStep("7. Late IPN on expired booking rejected with 409", async () => {
    await assert.rejects(
      () =>
        bookingRepo.markBookingPaidByIpn({
          bookingCode: onlineBooking.bookingCode,
          paymentRef: onlineBooking.paymentRef,
          status: "paid",
        }),
      (err) => err?.statusCode === 409,
    );
  });

  // 8. Đơn cash không hết hạn
  await runStep("8. Cash booking does not expire", async () => {
    const hold = await bookingRepo.holdSeats({ showtimeId: SHOWTIME_ID, seatIds: ["A2"] });
    const cashBooking = await bookingRepo.createServerPricedBooking({
      showtimeId: SHOWTIME_ID,
      seatIds: ["A2"],
      holdToken: hold.holdToken,
      paymentMethod: "cash",
      customer: { name: "Cash User", email: "cash@cinevite.local", phone: "0901234568" },
    });
    assert.equal(cashBooking.expiresAt, null);
    await bookingRepo.expireHeldBookings(new Date(Date.now() + 60 * 60 * 1000));
    const fetched = await bookingRepo.findBookingByIdOrCode(cashBooking.id);
    assert.equal(fetched.status, "pending");
  });

  // 9. Hai đơn đồng thời cho cùng một ghế: đúng một đơn thành công, đơn kia 409
  await runStep("9. Two concurrent bookings for same seat: 1 succeeds, 1 gets 409", async () => {
    const settled = await Promise.allSettled([
      bookingRepo.createServerPricedBooking({
        showtimeId: SHOWTIME_ID,
        seatIds: ["B1"],
        paymentMethod: "momo",
        customer: { name: "Race 1", email: "r1@cinevite.local", phone: "0900000011" },
      }),
      bookingRepo.createServerPricedBooking({
        showtimeId: SHOWTIME_ID,
        seatIds: ["B1"],
        paymentMethod: "momo",
        customer: { name: "Race 2", email: "r2@cinevite.local", phone: "0900000012" },
      }),
    ]);
    const ok = settled.filter((r) => r.status === "fulfilled");
    const err = settled.filter((r) => r.status === "rejected");
    assert.equal(ok.length, 1);
    assert.equal(err.length, 1);
    assert.equal(err[0].reason?.statusCode, 409);
  });

  // 10. Đơn paid: IPN paid, check-in một lần, check-in lần hai bị 409
  await runStep("10. Paid booking IPN, single check-in, second check-in 409", async () => {
    const hold = await bookingRepo.holdSeats({ showtimeId: SHOWTIME_ID, seatIds: ["C1"] });
    const created = await bookingRepo.createServerPricedBooking({
      showtimeId: SHOWTIME_ID,
      seatIds: ["C1"],
      holdToken: hold.holdToken,
      paymentMethod: "vnpay",
      customer: { name: "Checkin User", email: "checkin@cinevite.local", phone: "0900000022" },
    });
    const paid = await bookingRepo.markBookingPaidByIpn({
      bookingCode: created.bookingCode,
      paymentRef: created.paymentRef,
      status: "paid",
    });
    assert.equal(paid.status, "paid");

    const checked = await bookingRepo.checkInBookingByQrOrCode({
      qrToken: paid.qrToken,
      showtimeId: SHOWTIME_ID,
    });
    assert.equal(checked.status, "used");

    await assert.rejects(
      () => bookingRepo.checkInBookingByQrOrCode({ qrToken: paid.qrToken, showtimeId: SHOWTIME_ID }),
      (err) => err?.statusCode === 409,
    );
  });

  // 11. Đơn paid hủy trước 3 ngày: hoàn 100%, ghế giải phóng
  let cancelBooking;
  await runStep("11. Paid booking cancelled 3 days ahead: 100% refund & seat released", async () => {
    const hold = await bookingRepo.holdSeats({ showtimeId: SHOWTIME_ID, seatIds: ["C2"] });
    const created = await bookingRepo.createServerPricedBooking({
      showtimeId: SHOWTIME_ID,
      seatIds: ["C2"],
      holdToken: hold.holdToken,
      paymentMethod: "momo",
      customer: { name: "Cancel User", email: "cancel@cinevite.local", phone: "0900000033" },
    });
    const paid = await bookingRepo.markBookingPaidByIpn({
      bookingCode: created.bookingCode,
      paymentRef: created.paymentRef,
      status: "paid",
    });
    cancelBooking = await bookingRepo.cancelBookingWithRefund(paid.id, null, "Verify cancel");
    assert.equal(cancelBooking.status, "cancelled");
    assert.equal(cancelBooking.refundAmount, paid.finalAmount);

    const map = await bookingRepo.getSeatMapForShowtime(SHOWTIME_ID);
    const c2 = map.seats.find((s) => s.id === "C2");
    assert.equal(c2?.status, "available");
  });

  // 12. Tra cứu bằng mã và email trả về đơn; mã sai trả về null
  await runStep("12. Lookup by booking code and email returns booking; wrong code returns null", async () => {
    const found = await bookingRepo.findExactBookingByCodeAndContact(
      cancelBooking.bookingCode,
      "cancel@cinevite.local",
    );
    assert.ok(found);
    assert.equal(found.id, cancelBooking.id);

    const missing = await bookingRepo.findExactBookingByCodeAndContact("CVWRONG999", "cancel@cinevite.local");
    assert.equal(missing, null);
  });
} finally {
  if (pool) {
    await pool.query("DELETE FROM seat_locks WHERE showtime_id = ?", [SHOWTIME_ID]).catch(() => {});
    await pool.query("DELETE FROM promotion_usages WHERE promotion_id = ?", [PROMO_ID]).catch(() => {});
    await pool.query("DELETE FROM bookings WHERE showtime_id = ?", [SHOWTIME_ID]).catch(() => {});
    await pool.query("DELETE FROM showtimes WHERE id = ?", [SHOWTIME_ID]).catch(() => {});
    await pool.query("DELETE FROM promotions WHERE id = ?", [PROMO_ID]).catch(() => {});
    await pool.query("DELETE FROM combos WHERE id = ?", [COMBO_ID]).catch(() => {});
    await pool.query("DELETE FROM auditoriums WHERE id = ?", [AUD_ID]).catch(() => {});
    await pool.query("DELETE FROM theaters WHERE id = ?", [THEATER_ID]).catch(() => {});
    await pool.query("DELETE FROM movies WHERE id = ?", [MOVIE_ID]).catch(() => {});
  }
  await closeDatabase().catch(() => {});
}

const failed = results.filter((r) => !r.ok);
if (failed.length === 0) {
  console.log("ALL MYSQL CHECKS PASSED");
} else {
  console.error(`${failed.length} MYSQL CHECK(S) FAILED`);
  process.exitCode = 1;
}
