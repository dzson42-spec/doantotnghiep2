import crypto from "crypto";
import { getDbDriver, getPool } from "../config/database.js";
import * as catalogRepo from "./catalog.repository.js";

const ACTIVE_BOOKING_STATUSES = ["held", "pending", "paid", "confirmed", "used"];
const HOLD_TTL_MS = 5 * 60 * 1000;
const QR_SECRET = process.env.QR_HMAC_SECRET || process.env.JWT_ACCESS_SECRET || "cinevite_qr_secret";

const memoryBookings = [];
const memorySeatLocks = new Map(); // `${showtimeId}:${seatId}` -> { showtimeId, seatId, holdToken, userId, expiresAt }
let bookingsSeeded = false;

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

export const cleanExpiredSeatLocks = () => {
  const now = Date.now();
  for (const [key, lock] of memorySeatLocks.entries()) {
    if (lock.expiresAt <= now) {
      memorySeatLocks.delete(key);
    }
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
  ensureBookingsSeeded();
  cleanExpiredSeatLocks();

  const showtime = await catalogRepo.getShowtimeById(showtimeId);
  if (!showtime) {
    const err = new Error("Không tìm thấy suất chiếu");
    err.statusCode = 404;
    throw err;
  }

  const bookedSeats = new Set();
  for (const b of memoryBookings) {
    if (String(b.showtimeId) === String(showtimeId) && ACTIVE_BOOKING_STATUSES.includes(b.status)) {
      (b.clientSeatLabels || []).forEach((s) => bookedSeats.add(s));
    }
  }

  const heldSeats = new Map();
  for (const lock of memorySeatLocks.values()) {
    if (String(lock.showtimeId) === String(showtimeId) && lock.expiresAt > Date.now()) {
      heldSeats.set(lock.seatId, lock);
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
  ensureBookingsSeeded();
  cleanExpiredSeatLocks();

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

  // Check if already booked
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

  // Check if held by another token
  const token = holdToken || `hold_${crypto.randomUUID()}`;
  const now = Date.now();
  for (const sid of uniqueSeatIds) {
    const existingLock = memorySeatLocks.get(`${showtimeId}:${sid}`);
    if (existingLock && existingLock.expiresAt > now && existingLock.holdToken !== token) {
      const err = new Error(`Ghế ${sid} đang được giữ bởi người dùng khác. Vui lòng chọn ghế khác.`);
      err.statusCode = 409;
      throw err;
    }
  }

  // Acquire locks atomically with 5-minute TTL
  const expiresAt = now + HOLD_TTL_MS;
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
  ensureBookingsSeeded();
  cleanExpiredSeatLocks();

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

  // Verify seats are not booked & not held by someone else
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
    // Start in pending state for BOTH cash and online gateways until IPN/cashier confirms!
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
    createdAt: new Date().toISOString(),
  };

  memoryBookings.unshift(booking);

  if (appliedPromo) {
    await catalogRepo.recordPromotionUsage({
      promotionId: appliedPromo.promotionId,
      userId: user?.id || null,
      email: customerEmail,
      bookingId: booking.id,
    });
  }

  // Release seat locks held by this session
  for (const sid of uniqueSeatIds) {
    memorySeatLocks.delete(`${showtimeId}:${sid}`);
  }

  return booking;
};

export const markBookingPaidByIpn = async ({ bookingCode, paymentRef, status = "paid" }) => {
  ensureBookingsSeeded();
  const booking = memoryBookings.find(
    (b) => b.bookingCode === bookingCode || (paymentRef && b.paymentRef === paymentRef),
  );
  if (!booking) {
    const err = new Error("Không tìm thấy đơn đặt vé");
    err.statusCode = 404;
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
};

export const checkInBookingByQrOrCode = async ({ qrToken, bookingCode, showtimeId = null }) => {
  ensureBookingsSeeded();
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

  // Check showtime window: disallow check-in if showtime already ended (> 3 hours past startTime)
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
};

export const cancelBookingWithRefund = async (bookingIdOrCode, user = null, reason = "") => {
  ensureBookingsSeeded();
  const booking = memoryBookings.find(
    (b) => b.id === bookingIdOrCode || b._id === bookingIdOrCode || b.bookingCode === bookingIdOrCode,
  );
  if (!booking) {
    const err = new Error("Không tìm thấy đơn đặt vé");
    err.statusCode = 404;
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
};

export const findExactBookingByCodeAndContact = async (code, contact) => {
  ensureBookingsSeeded();
  const normalizedCode = String(code || "").trim().toUpperCase().replace(/^#/, "");
  const trimmedContact = String(contact || "").trim();
  const normalizedEmail = trimmedContact.toLowerCase();

  if (!normalizedCode || !trimmedContact) {
    return null;
  }

  if (getDbDriver() === "memory") {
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
  return rows[0] || null;
};

export const findBookingByIdOrCode = async (idOrCode) => {
  ensureBookingsSeeded();
  return (
    memoryBookings.find(
      (b) => b.id === idOrCode || b._id === idOrCode || b.bookingCode === idOrCode,
    ) || null
  );
};

export const listBookingsForUser = async (user) => {
  ensureBookingsSeeded();
  return memoryBookings.filter(
    (b) =>
      (user.id && b.userId === String(user.id)) ||
      (user.email && b.customerEmail?.toLowerCase() === user.email.toLowerCase()),
  );
};

export const listAllBookings = async () => {
  ensureBookingsSeeded();
  return memoryBookings;
};
