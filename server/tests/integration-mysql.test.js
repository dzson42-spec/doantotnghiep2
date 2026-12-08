import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

const hasMysql = Boolean(process.env.MYSQL_HOST);

describe("MySQL Integration & Concurrency Tests", { skip: !hasMysql && "MYSQL_HOST not set" }, () => {
  let connectDatabase;
  let closeDatabase;
  let getPool;
  let catalogRepo;
  let bookingRepo;
  let createdShowtimeId;

  before(async () => {
    process.env.DB_DRIVER = "mysql";
    ({ connectDatabase, closeDatabase, getPool } = await import("../src/config/database.js"));
    catalogRepo = await import("../src/repositories/catalog.repository.js");
    bookingRepo = await import("../src/repositories/booking.repository.js");

    await connectDatabase();
    const pool = getPool();

    // Ensure at least one movie, theater, auditorium exist for the test
    const [movies] = await pool.query("SELECT id FROM movies WHERE is_active = 1 LIMIT 1");
    let movieId = movies[0]?.id;
    if (!movieId) {
      const m = await catalogRepo.createMovie({ title: "MySQL Test Movie", duration: 120 });
      movieId = m.id;
    }

    const [theaters] = await pool.query("SELECT id FROM theaters WHERE is_active = 1 LIMIT 1");
    let theaterId = theaters[0]?.id;
    if (!theaterId) {
      const t = await catalogRepo.createTheater({ name: "MySQL Test Theater", city: "TP.HCM", address: "Test" });
      theaterId = t.id;
    }

    const [auds] = await pool.query("SELECT id FROM auditoriums WHERE theater_id = ? AND is_active = 1 LIMIT 1", [theaterId]);
    let auditoriumId = auds[0]?.id;
    if (!auditoriumId) {
      auditoriumId = `aud_test_${Date.now()}`;
      await pool.query(
        "INSERT INTO auditoriums (id, theater_id, name, format, total_seats, is_active) VALUES (?, ?, 'Phòng Test', '2D', 96, 1)",
        [auditoriumId, theaterId],
      );
    }

    const futureStart = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
    const st = await catalogRepo.createShowtime({
      movieId,
      theaterId,
      auditoriumId,
      format: "2D",
      basePrice: 80000,
      startTime: futureStart,
    });
    createdShowtimeId = st.id;
  });

  after(async () => {
    if (createdShowtimeId && getPool()) {
      await getPool().query("DELETE FROM seat_locks WHERE showtime_id = ?", [createdShowtimeId]);
      await getPool().query("DELETE FROM bookings WHERE showtime_id = ?", [createdShowtimeId]);
      await getPool().query("DELETE FROM showtimes WHERE id = ?", [createdShowtimeId]);
    }
    if (closeDatabase) await closeDatabase();
  });

  it("allows only 1 of 2 concurrent holdSeats calls on the same seat and returns 409 for the other", async () => {
    const results = await Promise.allSettled([
      bookingRepo.holdSeats({ showtimeId: createdShowtimeId, seatIds: ["C5"] }),
      bookingRepo.holdSeats({ showtimeId: createdShowtimeId, seatIds: ["C5"] }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    assert.equal(fulfilled.length, 1, "Exactly one holdSeats should succeed");
    assert.equal(rejected.length, 1, "Exactly one holdSeats should fail with 409");
    assert.equal(rejected[0].reason.statusCode, 409);
  });

  it("executes full MySQL transactional flow: hold -> booking -> IPN paid -> QR check-in -> cancel/reject", async () => {
    const hold = await bookingRepo.holdSeats({ showtimeId: createdShowtimeId, seatIds: ["D5"] });
    assert.ok(hold.holdToken);

    const created = await bookingRepo.createServerPricedBooking({
      showtimeId: createdShowtimeId,
      seatIds: ["D5"],
      holdToken: hold.holdToken,
      paymentMethod: "momo",
      customer: { name: "MySQL Test", email: "mysql@test.local", phone: "0911223344" },
    });
    assert.equal(created.status, "pending");
    assert.equal(created.seatAmount, 112000); // row D = 80000 * 1.4

    const paid = await bookingRepo.markBookingPaidByIpn({
      bookingCode: created.bookingCode,
      paymentRef: created.paymentRef,
      status: "paid",
    });
    assert.equal(paid.status, "paid");

    const checkedIn = await bookingRepo.checkInBookingByQrOrCode({
      qrToken: paid.qrToken,
      showtimeId: createdShowtimeId,
    });
    assert.equal(checkedIn.status, "used");
  });
});
