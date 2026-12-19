import crypto from "crypto";
import { getDbDriver, getPool } from "../config/database.js";
import * as catalogRepo from "./catalog.repository.js";

const ACTIVE_BOOKING_STATUSES = ["held", "pending", "paid", "confirmed", "used"];
const HOLD_TTL_MS = 5 * 60 * 1000;
const ONLINE_PAYMENT_TTL_MS = 15 * 60 * 1000;
const BOOKING_LOCK_AFTER_SHOWTIME_MS = 4 * 60 * 60 * 1000;
const QR_SECRET = process.env.QR_HMAC_SECRET || process.env.JWT_ACCESS_SECRET || "cinevite_qr_secret";

const isRetryableLockError = (err) =>
  ["ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(err?.code);

const withDeadlockRetry = async (fn, maxRetries = 3) => {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      attempt += 1;
      if (!isRetryableLockError(err) || attempt >= maxRetries) {
        throw err;
      }
    }
  }
};

const memoryBookings = [];
const memorySeatLocks = new Map(); // `${showtimeId}:${seatId}` -> { showtimeId, seatId, holdToken, userId, expiresAt }
let bookingsSeeded = false;

catalogRepo.registerActiveShowtimeBookingChecker(async (showtimeId) => {
  ensureBookingsSeeded();
  return memoryBookings.some(
    (b) => String(b.showtimeId) === String(showtimeId) && ["paid", "confirmed", "used"].includes(b.status),
  );
});

const parseJsonField = (val, fallback = []) => {
  if (val === null || val === undefined) return fallback;
  if (typeof val === "string") {
    try {
      return JSON.parse(val);
    } catch {
      return fallback;
    }
  }
  return val;
};

const mapBookingRow = (row) => {
  if (!row) return null;
  const seatLabels = parseJsonField(row.seat_labels, []);
  const combos = parseJsonField(row.combos_json, []);
  const seats = seatLabels.map((sid) => {
    const str = String(sid);
    const r = str[0] || "A";
    const c = Number(str.slice(1)) || 1;
    return { id: str, row: r, col: c, type: getSeatType(r) };
  });
  return {
    _id: row.id,
    id: row.id,
    bookingCode: row.booking_code,
    userId: row.user_id || null,
    showtimeId: row.showtime_id || null,
    movieTitle: row.movie_title,
    movie: { title: row.movie_title },
    showDate: row.show_date || "",
    date: row.show_date || "",
    showTime: row.show_time || "",
    time: row.show_time || "",
    theaterId: row.theater_id || null,
    theaterName: row.theater_name || "",
    auditoriumName: row.auditorium_name || "",
    format: row.format || "2D",
    seats,
    clientSeatLabels: seatLabels,
    combos,
    seatAmount: Number(row.seat_amount || 0),
    comboAmount: Number(row.combo_amount || 0),
    totalAmount: Number(row.total_amount || 0),
    discount: Number(row.discount || 0),
    finalAmount: Number(row.final_amount || 0),
    promoCode: row.promo_code || null,
    status: row.status,
    paymentMethod: row.payment_method || null,
    paymentRef: row.payment_ref || null,
    qrToken: row.qr_token || null,
    refundAmount: Number(row.refund_amount || 0),
    refundStatus: row.refund_status || null,
    customerName: row.customer_name || "",
    customerEmail: row.customer_email || "",
    customerPhone: row.customer_phone || "",
    paidAt: row.paid_at ? new Date(row.paid_at).toISOString() : null,
    confirmedAt: row.confirmed_at ? new Date(row.confirmed_at).toISOString() : null,
    usedAt: row.used_at ? new Date(row.used_at).toISOString() : null,
    cancelledAt: row.cancelled_at ? new Date(row.cancelled_at).toISOString() : null,
    cancelReason: row.cancel_reason || null,
    expiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
  };
};

export const signQrToken = ({ bookingCode, showtimeId }) => {
  const payload = Buffer.from(JSON.stringify({ bookingCode, showtimeId })).toString("base64url");
  const sig = crypto.createHmac("sha256", QR_SECRET).update(payload).digest("base64url");
  return `CV1.${payload}.${sig}`;
};

export const verifyQrToken = (token) => {
  const parts = String(token || "").trim().split(".");
  if (parts.length !== 3 || parts[0] !== "CV1") return null;
  const [, payload, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", QR_SECRET).update(payload).digest("base64url");
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
};

export const ensureBookingsSeeded = () => {
  if (bookingsSeeded) return;
  bookingsSeeded = true;
  catalogRepo.ensureCatalogSeeded();

  const futureDate = new Date(Date.now() + 86400000).toISOString().split("T")[0];
  const seeds = [
    {
      _id: "BK_0704",
      id: "BK_0704",
      bookingCode: "CVCDFC0704",
      userId: "u_customer",
      showtimeId: "st_future_1",
      movieTitle: "Mai",
      movie: { title: "Mai" },
      showDate: futureDate,
      date: futureDate,
      showTime: "19:30",
      time: "19:30",
      theaterId: "th_landmark",
      theaterName: "CineVite Landmark",
      auditoriumName: "Phòng 01 (IMAX)",
      format: "IMAX",
      seats: [{ id: "H10", row: "H", col: 10, type: "couple", price: 200000 }],
      clientSeatLabels: ["H10"],
      combos: [],
      seatAmount: 200000,
      comboAmount: 0,
      totalAmount: 200000,
      discount: 0,
      finalAmount: 200000,
      status: "paid",
      paymentMethod: "vnpay",
      qrToken: signQrToken({ bookingCode: "CVCDFC0704", showtimeId: "st_future_1" }),
      customerName: "Khách Hàng Demo",
      customerEmail: "khachhang@cinevite.demo",
      customerPhone: "0900000000",
      paidAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    },
    {
      _id: "BK_0705",
      id: "BK_0705",
      bookingCode: "CVCDFC0705",
      userId: "u_admin",
      showtimeId: "st_future_1",
      movieTitle: "Mai",
      movie: { title: "Mai" },
      showDate: futureDate,
      date: futureDate,
      showTime: "19:30",
      time: "19:30",
      theaterId: "th_landmark",
      theaterName: "CineVite Landmark",
      auditoriumName: "Phòng 01 (IMAX)",
      format: "IMAX",
      seats: [
        { id: "D11", row: "D", col: 11, type: "vip", price: 120000 },
        { id: "B9", row: "B", col: 9, type: "standard", price: 80000 },
      ],
      clientSeatLabels: ["D11", "B9"],
      combos: [],
      seatAmount: 200000,
      comboAmount: 0,
      totalAmount: 200000,
      discount: 0,
      finalAmount: 200000,
      status: "paid",
      paymentMethod: "momo",
      qrToken: signQrToken({ bookingCode: "CVCDFC0705", showtimeId: "st_future_1" }),
      customerName: "Quản Trị Viên Demo",
      customerEmail: "admin@cinevite.demo",
      customerPhone: "0900000001",
      paidAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    },
  ];
  seeds.forEach((s) => memoryBookings.push(s));
};

export const resetBookingsForTest = () => {
  memoryBookings.length = 0;
  memorySeatLocks.clear();
  bookingsSeeded = false;
  ensureBookingsSeeded();
};

export const cleanExpiredSeatLocks = (nowMs = Date.now()) => {
  for (const [key, lock] of memorySeatLocks.entries()) {
    if (lock.expiresAt <= nowMs) {
      memorySeatLocks.delete(key);
    }
  }
};

export const expireHeldBookings = async (now = new Date()) => {
  const nowDate = now instanceof Date ? now : new Date(now);
  const nowMs = nowDate.getTime();
  if (getDbDriver() === "memory") {
    ensureBookingsSeeded();
    cleanExpiredSeatLocks(nowMs);
    let modified = 0;
    for (const b of memoryBookings) {
      if (
        ["held", "pending"].includes(b.status) &&
        b.expiresAt &&
        new Date(b.expiresAt).getTime() <= nowMs
      ) {
        b.status = "expired";
        modified += 1;
      }
    }
    return modified;
  }

  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const [expiredRows] = await conn.query(
      `SELECT id FROM bookings
       WHERE status IN ('held', 'pending') AND expires_at IS NOT NULL AND expires_at <= ?
       FOR UPDATE`,
      [nowDate],
    );
    if (expiredRows.length > 0) {
      const ids = expiredRows.map((r) => r.id);
      const idPlaceholders = ids.map(() => "?").join(", ");
      await conn.query(
        `UPDATE bookings SET status = 'expired' WHERE id IN (${idPlaceholders})`,
        ids,
      );
      const lockTokens = ids.map((id) => `booking:${id}`);
      await conn.query(
        `DELETE FROM seat_locks WHERE hold_token IN (${idPlaceholders})`,
        lockTokens,
      );
    }
    await conn.query(`DELETE FROM seat_locks WHERE expires_at <= ?`, [nowDate]);
    await conn.commit();
    return expiredRows.length;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

export const computeSeatPrice = (row, basePrice = 80000) => {
  const base = Number(basePrice || 80000);
  if (row === "H") return Math.round(base * 2.2);
  if (["D", "E", "F", "G"].includes(row)) return Math.round(base * 1.4);
  return base;
};

export const getSeatType = (row) => {
  if (row === "H") return "couple";
  if (["D", "E", "F", "G"].includes(row)) return "vip";
  return "standard";
};

export const getSeatMapForShowtime = async (showtimeId) => {
  const showtime = await catalogRepo.getShowtimeById(showtimeId);
  if (!showtime) {
    const err = new Error("Không tìm thấy suất chiếu");
    err.statusCode = 404;
    throw err;
  }

  const bookedSeats = new Set();
  const heldSeats = new Set();

  if (getDbDriver() === "memory") {
    ensureBookingsSeeded();
    cleanExpiredSeatLocks();
    for (const b of memoryBookings) {
      if (String(b.showtimeId) === String(showtimeId) && ACTIVE_BOOKING_STATUSES.includes(b.status)) {
        (b.clientSeatLabels || []).forEach((s) => bookedSeats.add(s));
      }
    }
    for (const lock of memorySeatLocks.values()) {
      if (String(lock.showtimeId) === String(showtimeId) && lock.expiresAt > Date.now()) {
        heldSeats.add(lock.seatId);
      }
    }
  } else {
    const pool = getPool();
    const now = new Date();
    await pool.query("DELETE FROM seat_locks WHERE showtime_id = ? AND expires_at <= ?", [showtimeId, now]);
    const [bRows] = await pool.query(
      `SELECT seat_labels FROM bookings WHERE showtime_id = ? AND status IN ('held', 'pending', 'paid', 'confirmed', 'used')`,
      [showtimeId],
    );
    for (const r of bRows) {
      parseJsonField(r.seat_labels, []).forEach((s) => bookedSeats.add(String(s).toUpperCase()));
    }
    const [lRows] = await pool.query(
      `SELECT seat_id FROM seat_locks WHERE showtime_id = ? AND expires_at > ?`,
      [showtimeId, now],
    );
    for (const r of lRows) {
      heldSeats.add(String(r.seat_id).toUpperCase());
    }
  }

  const rows = ["A", "B", "C", "D", "E", "F", "G", "H"];
  const seats = [];
  for (const row of rows) {
    const type = getSeatType(row);
    const price = computeSeatPrice(row, showtime.basePrice);
    for (let col = 1; col <= 12; col += 1) {
      const seatId = `${row}${col}`;
      let status = "available";
      if (bookedSeats.has(seatId)) {
        status = "booked";
      } else if (heldSeats.has(seatId)) {
        status = "held";
      }
      seats.push({ id: seatId, row, col, type, price, status });
    }
  }

  return { showtime, seats };
};

export const holdSeats = async ({ showtimeId, seatIds, userId = null, holdToken = null }) => {
  const showtime = await catalogRepo.getShowtimeById(showtimeId);
  if (!showtime) {
    const err = new Error("Không tìm thấy suất chiếu");
    err.statusCode = 404;
    throw err;
  }
  if (new Date(showtime.startTime).getTime() <= Date.now()) {
    const err = new Error("Suất chiếu đã qua thời gian đặt vé");
    err.statusCode = 400;
    throw err;
  }

  const uniqueSeatIds = [...new Set((seatIds || []).map((s) => String(s).trim().toUpperCase()))];
  if (uniqueSeatIds.length === 0 || uniqueSeatIds.length > 8) {
    const err = new Error("Vui lòng chọn từ 1 đến 8 ghế");
    err.statusCode = 400;
    throw err;
  }

  const token = holdToken || `hold_${crypto.randomUUID()}`;
  const now = Date.now();
  const expiresAt = now + HOLD_TTL_MS;

  if (getDbDriver() === "memory") {
    ensureBookingsSeeded();
    cleanExpiredSeatLocks();

    for (const b of memoryBookings) {
      if (String(b.showtimeId) === String(showtimeId) && ACTIVE_BOOKING_STATUSES.includes(b.status)) {
        const conflict = uniqueSeatIds.find((sid) => (b.clientSeatLabels || []).includes(sid));
        if (conflict) {
          const err = new Error(`Ghế ${conflict} đã được đặt bởi khách hàng khác`);
          err.statusCode = 409;
          throw err;
        }
      }
    }

    for (const sid of uniqueSeatIds) {
      const existingLock = memorySeatLocks.get(`${showtimeId}:${sid}`);
      if (existingLock && existingLock.expiresAt > now && existingLock.holdToken !== token) {
        const err = new Error(`Ghế ${sid} đang được giữ bởi người dùng khác. Vui lòng chọn ghế khác.`);
        err.statusCode = 409;
        throw err;
      }
    }

    for (const sid of uniqueSeatIds) {
      memorySeatLocks.set(`${showtimeId}:${sid}`, {
        showtimeId: String(showtimeId),
        seatId: sid,
        holdToken: token,
        userId: userId ? String(userId) : null,
        expiresAt,
      });
    }

    return {
      holdToken: token,
      showtimeId: String(showtimeId),
      seatIds: uniqueSeatIds,
      expiresAt: new Date(expiresAt).toISOString(),
      ttlSeconds: Math.floor(HOLD_TTL_MS / 1000),
    };
  }

  return withDeadlockRetry(async () => {
    const conn = await getPool().getConnection();
    try {
      await conn.beginTransaction();

      const nowDate = new Date(now);
      const lockExpiresAt = new Date(expiresAt);
      await conn.query("DELETE FROM seat_locks WHERE showtime_id = ? AND expires_at <= ?", [showtimeId, nowDate]);
      await conn.query("DELETE FROM seat_locks WHERE showtime_id = ? AND hold_token = ?", [showtimeId, token]);

      const [bookedRows] = await conn.query(
        `SELECT seat_labels FROM bookings
         WHERE showtime_id = ? AND status IN ('held', 'pending', 'paid', 'confirmed', 'used')`,
        [showtimeId],
      );
      for (const row of bookedRows) {
        const labels = parseJsonField(row.seat_labels, []).map((s) => String(s).toUpperCase());
        const conflict = uniqueSeatIds.find((sid) => labels.includes(sid));
        if (conflict) {
          const err = new Error(`Ghế ${conflict} đã được đặt bởi khách hàng khác`);
          err.statusCode = 409;
          throw err;
        }
      }

      for (const sid of uniqueSeatIds) {
        try {
          await conn.query(
            `INSERT INTO seat_locks (showtime_id, seat_id, hold_token, user_id, expires_at)
             VALUES (?, ?, ?, ?, ?)`,
            [showtimeId, sid, token, userId ? String(userId) : null, lockExpiresAt],
          );
        } catch (insertErr) {
          if (insertErr?.code === "ER_DUP_ENTRY") {
            const err = new Error(`Ghế ${sid} đang được giữ bởi người dùng khác. Vui lòng chọn ghế khác.`);
            err.statusCode = 409;
            throw err;
          }
          throw insertErr;
        }
      }

      await conn.commit();
      return {
        holdToken: token,
        showtimeId: String(showtimeId),
        seatIds: uniqueSeatIds,
        expiresAt: new Date(expiresAt).toISOString(),
        ttlSeconds: Math.floor(HOLD_TTL_MS / 1000),
      };
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  });
};

export const createServerPricedBooking = async ({
  user = null,
  showtimeId,
  seatIds,
  holdToken = null,
  combos = [],
  promoCode = "",
  paymentMethod = "momo",
  customer = {},
}) => {
  const showtime = await catalogRepo.getShowtimeById(showtimeId);
  if (!showtime) {
    const err = new Error("Không tìm thấy suất chiếu");
    err.statusCode = 404;
    throw err;
  }
  if (new Date(showtime.startTime).getTime() <= Date.now()) {
    const err = new Error("Không thể đặt vé cho suất chiếu đã bắt đầu hoặc đã qua");
    err.statusCode = 400;
    throw err;
  }

  const uniqueSeatIds = [...new Set((seatIds || []).map((s) => String(s).trim().toUpperCase()))];
  if (uniqueSeatIds.length === 0 || uniqueSeatIds.length > 8) {
    const err = new Error("Vui lòng chọn từ 1 đến 8 ghế");
    err.statusCode = 400;
    throw err;
  }

  // Server-side seat pricing
  const seatDetails = uniqueSeatIds.map((sid) => {
    const row = sid[0];
    const col = Number(sid.slice(1));
    return {
      id: sid,
      row,
      col,
      type: getSeatType(row),
      price: computeSeatPrice(row, showtime.basePrice),
    };
  });
  const seatAmount = seatDetails.reduce((sum, s) => sum + s.price, 0);

  // Server-side combo pricing
  const resolvedCombos = [];
  let comboAmount = 0;
  for (const item of combos || []) {
    const qty = Math.max(0, Number(item.quantity || 0));
    if (qty === 0) continue;
    const combo = await catalogRepo.getComboById(item.comboId || item.id);
    if (!combo) {
      const err = new Error("Combo không tồn tại");
      err.statusCode = 400;
      throw err;
    }
    const lineTotal = combo.price * qty;
    comboAmount += lineTotal;
    resolvedCombos.push({
      comboId: combo.id,
      name: combo.name,
      price: combo.price,
      quantity: qty,
      total: lineTotal,
    });
  }

  const totalAmount = seatAmount + comboAmount;
  const customerEmail = customer?.email || user?.email || "";
  const customerPhone = customer?.phone || user?.phone || "";
  const customerName = customer?.name || user?.name || "Khách vãng lai";

  if (getDbDriver() === "memory") {
    ensureBookingsSeeded();
    cleanExpiredSeatLocks();

    for (const b of memoryBookings) {
      if (String(b.showtimeId) === String(showtimeId) && ACTIVE_BOOKING_STATUSES.includes(b.status)) {
        const conflict = uniqueSeatIds.find((sid) => (b.clientSeatLabels || []).includes(sid));
        if (conflict) {
          const err = new Error(`Ghế ${conflict} đã có người đặt`);
          err.statusCode = 409;
          throw err;
        }
      }
    }

    const now = Date.now();
    for (const sid of uniqueSeatIds) {
      const lock = memorySeatLocks.get(`${showtimeId}:${sid}`);
      if (lock && lock.expiresAt > now && lock.holdToken !== holdToken) {
        const err = new Error(`Ghế ${sid} đang được giữ bởi phiên giao dịch khác`);
        err.statusCode = 409;
        throw err;
      }
    }

    let discount = 0;
    let appliedPromo = null;
    if (promoCode && String(promoCode).trim()) {
      appliedPromo = await catalogRepo.validateAndComputePromotion({
        code: promoCode,
        orderAmount: totalAmount,
        userId: user?.id || null,
        email: customerEmail,
      });
      discount = appliedPromo.discount;
    }

    const finalAmount = Math.max(0, totalAmount - discount);
    const bookingCode = `CV${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    const id = `BK_${crypto.randomUUID().slice(0, 8)}`;
    const qrToken = signQrToken({ bookingCode, showtimeId: showtime.id });
    const isCash = String(paymentMethod || "").toLowerCase() === "cash";
    const expiresAt = isCash ? null : new Date(Date.now() + ONLINE_PAYMENT_TTL_MS).toISOString();

    const booking = {
      _id: id,
      id,
      bookingCode,
      userId: user?.id || null,
      showtimeId: showtime.id,
      movieTitle: showtime.movieTitle,
      movie: { title: showtime.movieTitle },
      showDate: showtime.date,
      date: showtime.date,
      showTime: showtime.time,
      time: showtime.time,
      theaterId: showtime.theaterId,
      theaterName: showtime.theaterName,
      auditoriumName: showtime.auditoriumName,
      format: showtime.format,
      seats: seatDetails,
      clientSeatLabels: uniqueSeatIds,
      combos: resolvedCombos,
      seatAmount,
      comboAmount,
      totalAmount,
      discount,
      finalAmount,
      promoCode: appliedPromo?.code || null,
      status: "pending",
      paymentMethod,
      paymentRef: `PAY_${crypto.randomBytes(6).toString("hex").toUpperCase()}`,
      qrToken,
      refundAmount: 0,
      refundStatus: null,
      customerName,
      customerEmail,
      customerPhone,
      paidAt: null,
      confirmedAt: null,
      usedAt: null,
      cancelledAt: null,
      expiresAt,
      createdAt: new Date().toISOString(),
    };

    if (appliedPromo) {
      await catalogRepo.recordPromotionUsage({
        promotionId: appliedPromo.promotionId,
        userId: user?.id || null,
        email: customerEmail,
        bookingId: booking.id,
      });
    }

    memoryBookings.unshift(booking);

    for (const sid of uniqueSeatIds) {
      memorySeatLocks.delete(`${showtimeId}:${sid}`);
    }

    return booking;
  }

  return withDeadlockRetry(async () => {
    const conn = await getPool().getConnection();
    try {
      await conn.beginTransaction();

      const nowDate = new Date();
      await conn.query("DELETE FROM seat_locks WHERE showtime_id = ? AND expires_at <= ?", [showtimeId, nowDate]);

      if (holdToken) {
        const [ownedLocks] = await conn.query(
          `SELECT seat_id FROM seat_locks WHERE showtime_id = ? AND hold_token = ?`,
          [showtimeId, holdToken],
        );
        const ownedSet = new Set(ownedLocks.map((l) => String(l.seat_id).toUpperCase()));
        const missingSid = uniqueSeatIds.find((sid) => !ownedSet.has(sid));
        if (missingSid) {
          const err = new Error(`Phiên giữ ghế ${missingSid} đã hết hạn hoặc không tồn tại`);
          err.statusCode = 409;
          throw err;
        }
        await conn.query(
          `DELETE FROM seat_locks WHERE showtime_id = ? AND hold_token = ?`,
          [showtimeId, holdToken],
        );
      }

      const id = `BK_${crypto.randomUUID().slice(0, 8)}`;
      const bookingLockToken = `booking:${id}`;
      const lockExpiresAt = new Date(new Date(showtime.startTime).getTime() + BOOKING_LOCK_AFTER_SHOWTIME_MS);

      for (const sid of uniqueSeatIds) {
        try {
          await conn.query(
            `INSERT INTO seat_locks (showtime_id, seat_id, hold_token, user_id, expires_at)
             VALUES (?, ?, ?, ?, ?)`,
            [showtimeId, sid, bookingLockToken, user?.id ? String(user.id) : null, lockExpiresAt],
          );
        } catch (insertErr) {
          if (insertErr?.code === "ER_DUP_ENTRY") {
            const err = new Error(`Ghế ${sid} đang được giữ bởi phiên giao dịch khác`);
            err.statusCode = 409;
            throw err;
          }
          throw insertErr;
        }
      }

      const [bookedRows] = await conn.query(
        `SELECT seat_labels FROM bookings
         WHERE showtime_id = ? AND status IN ('held', 'pending', 'paid', 'confirmed', 'used')`,
        [showtimeId],
      );
      for (const row of bookedRows) {
        const labels = parseJsonField(row.seat_labels, []).map((s) => String(s).toUpperCase());
        const conflict = uniqueSeatIds.find((sid) => labels.includes(sid));
        if (conflict) {
          const err = new Error(`Ghế ${conflict} đã có người đặt`);
          err.statusCode = 409;
          throw err;
        }
      }

      let discount = 0;
      let appliedPromo = null;
      if (promoCode && String(promoCode).trim()) {
        appliedPromo = await catalogRepo.validateAndComputePromotion({
          code: promoCode,
          orderAmount: totalAmount,
          userId: user?.id || null,
          email: customerEmail,
          conn,
        });
        discount = appliedPromo.discount;
      }

      const finalAmount = Math.max(0, totalAmount - discount);
      const bookingCode = `CV${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
      const qrToken = signQrToken({ bookingCode, showtimeId: showtime.id });
      const paymentRef = `PAY_${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
      const isCash = String(paymentMethod || "").toLowerCase() === "cash";
      const bookingExpiresAt = isCash ? null : new Date(nowDate.getTime() + ONLINE_PAYMENT_TTL_MS);

      await conn.query(
        `INSERT INTO bookings (
          id, booking_code, user_id, showtime_id, movie_title, show_date, show_time,
          theater_id, theater_name, auditorium_name, format, seat_labels, combos_json,
          seat_amount, combo_amount, total_amount, discount, final_amount, promo_code,
          status, payment_method, payment_ref, qr_token, refund_amount, refund_status,
          customer_name, customer_email, customer_phone, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, 0, NULL, ?, ?, ?, ?)`,
        [
          id,
          bookingCode,
          user?.id || null,
          showtime.id,
          showtime.movieTitle,
          showtime.date,
          showtime.time,
          showtime.theaterId,
          showtime.theaterName,
          showtime.auditoriumName,
          showtime.format,
          JSON.stringify(uniqueSeatIds),
          JSON.stringify(resolvedCombos),
          seatAmount,
          comboAmount,
          totalAmount,
          discount,
          finalAmount,
          appliedPromo?.code || null,
          paymentMethod,
          paymentRef,
          qrToken,
          customerName,
          customerEmail,
          customerPhone,
          bookingExpiresAt,
        ],
      );

      if (appliedPromo) {
        await catalogRepo.recordPromotionUsage({
          promotionId: appliedPromo.promotionId,
          userId: user?.id || null,
          email: customerEmail,
          bookingId: id,
          conn,
        });
      }

      const [inserted] = await conn.query("SELECT * FROM bookings WHERE id = ? LIMIT 1", [id]);
      await conn.commit();

      const mapped = mapBookingRow(inserted[0]);
      mapped.seats = seatDetails;
      return mapped;
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
  });
};

export const markBookingPaidByIpn = async ({ bookingCode, paymentRef, status = "paid" }) => {
  if (getDbDriver() === "memory") {
    ensureBookingsSeeded();
    const booking = memoryBookings.find(
      (b) => b.bookingCode === bookingCode || (paymentRef && b.paymentRef === paymentRef),
    );
    if (!booking) {
      const err = new Error("Không tìm thấy đơn đặt vé");
      err.statusCode = 404;
      throw err;
    }
    if (booking.status === "expired") {
      const err = new Error("Đơn đã hết hạn thanh toán, cần hoàn tiền thủ công");
      err.statusCode = 409;
      throw err;
    }
    if (status === "paid") {
      booking.status = "paid";
      booking.paidAt = new Date().toISOString();
      booking.confirmedAt = new Date().toISOString();
    } else {
      booking.status = "cancelled";
      booking.cancelledAt = new Date().toISOString();
      booking.cancelReason = "Thanh toán thất bại hoặc bị hủy tại cổng thanh toán";
    }
    return booking;
  }

  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      `SELECT * FROM bookings WHERE booking_code = ? OR (? IS NOT NULL AND payment_ref = ?) LIMIT 1 FOR UPDATE`,
      [bookingCode || "", paymentRef || null, paymentRef || null],
    );
    if (!rows[0]) {
      const err = new Error("Không tìm thấy đơn đặt vé");
      err.statusCode = 404;
      throw err;
    }
    if (rows[0].status === "expired") {
      const err = new Error("Đơn đã hết hạn thanh toán, cần hoàn tiền thủ công");
      err.statusCode = 409;
      throw err;
    }
    const targetId = rows[0].id;
    if (status === "paid") {
      await conn.query(
        `UPDATE bookings SET status = 'paid', paid_at = NOW(), confirmed_at = NOW() WHERE id = ?`,
        [targetId],
      );
    } else {
      await conn.query(
        `UPDATE bookings SET status = 'cancelled', cancelled_at = NOW(), cancel_reason = ? WHERE id = ?`,
        ["Thanh toán thất bại hoặc bị hủy tại cổng thanh toán", targetId],
      );
      await conn.query(`DELETE FROM seat_locks WHERE hold_token = ?`, [`booking:${targetId}`]);
    }
    const [updated] = await conn.query("SELECT * FROM bookings WHERE id = ? LIMIT 1", [targetId]);
    await conn.commit();
    return mapBookingRow(updated[0]);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

export const checkInBookingByQrOrCode = async ({ qrToken, bookingCode, showtimeId = null }) => {
  let targetCode = bookingCode ? String(bookingCode).trim().toUpperCase() : null;
  let tokenShowtimeId = null;

  if (qrToken) {
    const decoded = verifyQrToken(qrToken);
    if (!decoded) {
      const err = new Error("Mã QR không hợp lệ hoặc chữ ký bị giả mạo");
      err.statusCode = 400;
      throw err;
    }
    targetCode = decoded.bookingCode;
    tokenShowtimeId = decoded.showtimeId;
  }

  if (getDbDriver() === "memory") {
    ensureBookingsSeeded();
    const booking = memoryBookings.find((b) => b.bookingCode === targetCode);
    if (!booking) {
      const err = new Error("Không tìm thấy vé trong hệ thống");
      err.statusCode = 404;
      throw err;
    }

    if (tokenShowtimeId && String(booking.showtimeId) !== String(tokenShowtimeId)) {
      const err = new Error("Mã QR không khớp suất chiếu của vé");
      err.statusCode = 400;
      throw err;
    }

    if (showtimeId && String(booking.showtimeId) !== String(showtimeId)) {
      const err = new Error("Vé này không thuộc suất chiếu đang soát");
      err.statusCode = 400;
      throw err;
    }

    if (booking.status === "used") {
      const err = new Error("Vé này đã được soát và sử dụng trước đó");
      err.statusCode = 409;
      throw err;
    }

    if (!["paid", "confirmed"].includes(booking.status)) {
      const err = new Error(`Vé chưa hợp lệ để vào rạp (trạng thái hiện tại: ${booking.status})`);
      err.statusCode = 400;
      throw err;
    }

    const showtime = await catalogRepo.getShowtimeById(booking.showtimeId);
    if (showtime) {
      const startMs = new Date(showtime.startTime).getTime();
      if (Date.now() > startMs + 3 * 60 * 60 * 1000) {
        const err = new Error("Suất chiếu đã kết thúc, vé đã hết hạn sử dụng");
        err.statusCode = 400;
        throw err;
      }
    }

    booking.status = "used";
    booking.usedAt = new Date().toISOString();
    return booking;
  }

  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      "SELECT * FROM bookings WHERE booking_code = ? LIMIT 1 FOR UPDATE",
      [targetCode],
    );
    if (!rows[0]) {
      const err = new Error("Không tìm thấy vé trong hệ thống");
      err.statusCode = 404;
      throw err;
    }
    const booking = mapBookingRow(rows[0]);

    if (tokenShowtimeId && String(booking.showtimeId) !== String(tokenShowtimeId)) {
      const err = new Error("Mã QR không khớp suất chiếu của vé");
      err.statusCode = 400;
      throw err;
    }
    if (showtimeId && String(booking.showtimeId) !== String(showtimeId)) {
      const err = new Error("Vé này không thuộc suất chiếu đang soát");
      err.statusCode = 400;
      throw err;
    }
    if (booking.status === "used") {
      const err = new Error("Vé này đã được soát và sử dụng trước đó");
      err.statusCode = 409;
      throw err;
    }
    if (!["paid", "confirmed"].includes(booking.status)) {
      const err = new Error(`Vé chưa hợp lệ để vào rạp (trạng thái hiện tại: ${booking.status})`);
      err.statusCode = 400;
      throw err;
    }

    const showtime = await catalogRepo.getShowtimeById(booking.showtimeId);
    if (showtime) {
      const startMs = new Date(showtime.startTime).getTime();
      if (Date.now() > startMs + 3 * 60 * 60 * 1000) {
        const err = new Error("Suất chiếu đã kết thúc, vé đã hết hạn sử dụng");
        err.statusCode = 400;
        throw err;
      }
    }

    await conn.query("UPDATE bookings SET status = 'used', used_at = NOW() WHERE id = ?", [booking.id]);
    const [updated] = await conn.query("SELECT * FROM bookings WHERE id = ? LIMIT 1", [booking.id]);
    await conn.commit();
    return mapBookingRow(updated[0]);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

export const cancelBookingWithRefund = async (bookingIdOrCode, user = null, reason = "") => {
  if (getDbDriver() === "memory") {
    ensureBookingsSeeded();
    const booking = memoryBookings.find(
      (b) => b.id === bookingIdOrCode || b._id === bookingIdOrCode || b.bookingCode === bookingIdOrCode,
    );
    if (!booking) {
      const err = new Error("Không tìm thấy đơn đặt vé");
      err.statusCode = 404;
      throw err;
    }
    if (booking.status === "expired") {
      const err = new Error("Đơn đã hết hạn thanh toán, cần hoàn tiền thủ công");
      err.statusCode = 409;
      throw err;
    }

    if (
      user &&
      !["admin", "superadmin"].includes(user.role) &&
      booking.userId &&
      String(booking.userId) !== String(user.id) &&
      booking.customerEmail?.toLowerCase() !== user.email?.toLowerCase()
    ) {
      const err = new Error("Bạn không có quyền hủy đơn đặt vé này");
      err.statusCode = 403;
      throw err;
    }

    if (["used", "cancelled", "expired"].includes(booking.status)) {
      const err = new Error(`Không thể hủy vé ở trạng thái "${booking.status}"`);
      err.statusCode = 400;
      throw err;
    }

    const showtime = await catalogRepo.getShowtimeById(booking.showtimeId);
    if (showtime) {
      const msBeforeStart = new Date(showtime.startTime).getTime() - Date.now();
      if (msBeforeStart <= 0) {
        const err = new Error("Không thể hủy vé khi suất chiếu đã bắt đầu hoặc đã qua");
        err.statusCode = 400;
        throw err;
      }
      const hoursBefore = msBeforeStart / (60 * 60 * 1000);
      if (booking.status === "paid") {
        if (hoursBefore >= 24) {
          booking.refundAmount = booking.finalAmount;
          booking.refundStatus = "refunded_100";
        } else if (hoursBefore >= 2) {
          booking.refundAmount = Math.round(booking.finalAmount * 0.5);
          booking.refundStatus = "refunded_50";
        } else {
          booking.refundAmount = 0;
          booking.refundStatus = "no_refund_under_2h";
        }
      }
    }

    booking.status = "cancelled";
    booking.cancelledAt = new Date().toISOString();
    booking.cancelReason = reason || "Khách hàng yêu cầu hủy vé";
    return booking;
  }

  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query(
      "SELECT * FROM bookings WHERE id = ? OR booking_code = ? LIMIT 1 FOR UPDATE",
      [bookingIdOrCode, bookingIdOrCode],
    );
    if (!rows[0]) {
      const err = new Error("Không tìm thấy đơn đặt vé");
      err.statusCode = 404;
      throw err;
    }
    const booking = mapBookingRow(rows[0]);

    if (
      user &&
      !["admin", "superadmin"].includes(user.role) &&
      booking.userId &&
      String(booking.userId) !== String(user.id) &&
      booking.customerEmail?.toLowerCase() !== user.email?.toLowerCase()
    ) {
      const err = new Error("Bạn không có quyền hủy đơn đặt vé này");
      err.statusCode = 403;
      throw err;
    }

    if (["used", "cancelled", "expired"].includes(booking.status)) {
      const err = new Error(`Không thể hủy vé ở trạng thái "${booking.status}"`);
      err.statusCode = 400;
      throw err;
    }

    let refundAmount = booking.refundAmount;
    let refundStatus = booking.refundStatus;
    const showtime = await catalogRepo.getShowtimeById(booking.showtimeId);
    if (showtime) {
      const msBeforeStart = new Date(showtime.startTime).getTime() - Date.now();
      if (msBeforeStart <= 0) {
        const err = new Error("Không thể hủy vé khi suất chiếu đã bắt đầu hoặc đã qua");
        err.statusCode = 400;
        throw err;
      }
      const hoursBefore = msBeforeStart / (60 * 60 * 1000);
      if (booking.status === "paid") {
        if (hoursBefore >= 24) {
          refundAmount = booking.finalAmount;
          refundStatus = "refunded_100";
        } else if (hoursBefore >= 2) {
          refundAmount = Math.round(booking.finalAmount * 0.5);
          refundStatus = "refunded_50";
        } else {
          refundAmount = 0;
          refundStatus = "no_refund_under_2h";
        }
      }
    }

    await conn.query(
      `UPDATE bookings
       SET status = 'cancelled', refund_amount = ?, refund_status = ?, cancelled_at = NOW(), cancel_reason = ?
       WHERE id = ?`,
      [refundAmount, refundStatus, reason || "Khách hàng yêu cầu hủy vé", booking.id],
    );
    await conn.query(`DELETE FROM seat_locks WHERE hold_token = ?`, [`booking:${booking.id}`]);
    const [updated] = await conn.query("SELECT * FROM bookings WHERE id = ? LIMIT 1", [booking.id]);
    await conn.commit();
    return mapBookingRow(updated[0]);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

export const findExactBookingByCodeAndContact = async (code, contact) => {
  const normalizedCode = String(code || "").trim().toUpperCase().replace(/^#/, "");
  const trimmedContact = String(contact || "").trim();
  const normalizedEmail = trimmedContact.toLowerCase();

  if (!normalizedCode || !trimmedContact) {
    return null;
  }

  if (getDbDriver() === "memory") {
    ensureBookingsSeeded();
    return (
      memoryBookings.find((b) => {
        const bCode = String(b.bookingCode || "").trim().toUpperCase();
        const bEmail = String(b.customerEmail || "").trim().toLowerCase();
        const bPhone = String(b.customerPhone || "").trim();
        return bCode === normalizedCode && (bEmail === normalizedEmail || bPhone === trimmedContact);
      }) || null
    );
  }

  const [rows] = await getPool().query(
    `SELECT * FROM bookings
     WHERE UPPER(booking_code) = ?
       AND (LOWER(TRIM(customer_email)) = ? OR TRIM(customer_phone) = ?)
     LIMIT 1`,
    [normalizedCode, normalizedEmail, trimmedContact],
  );
  return mapBookingRow(rows[0]);
};

export const findBookingByIdOrCode = async (idOrCode) => {
  if (getDbDriver() === "memory") {
    ensureBookingsSeeded();
    return (
      memoryBookings.find(
        (b) => b.id === idOrCode || b._id === idOrCode || b.bookingCode === idOrCode,
      ) || null
    );
  }
  const [rows] = await getPool().query(
    "SELECT * FROM bookings WHERE id = ? OR booking_code = ? LIMIT 1",
    [idOrCode, idOrCode],
  );
  return mapBookingRow(rows[0]);
};

export const listBookingsForUser = async (user) => {
  if (getDbDriver() === "memory") {
    ensureBookingsSeeded();
    return memoryBookings.filter(
      (b) =>
        (user.id && b.userId === String(user.id)) ||
        (user.email && b.customerEmail?.toLowerCase() === user.email.toLowerCase()),
    );
  }
  const [rows] = await getPool().query(
    `SELECT * FROM bookings
     WHERE (? IS NOT NULL AND user_id = ?)
        OR (? <> '' AND LOWER(customer_email) = ?)
     ORDER BY created_at DESC`,
    [user.id || null, user.id || null, (user.email || "").toLowerCase(), (user.email || "").toLowerCase()],
  );
  return rows.map(mapBookingRow);
};

export const listAllBookings = async () => {
  if (getDbDriver() === "memory") {
    ensureBookingsSeeded();
    return memoryBookings;
  }
  const [rows] = await getPool().query("SELECT * FROM bookings ORDER BY created_at DESC");
  return rows.map(mapBookingRow);
};
