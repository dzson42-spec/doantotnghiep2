import crypto from "crypto";
import { getDbDriver, getPool } from "../config/database.js";

const memoryBookings = [
  {
    _id: "BK_0704",
    id: "BK_0704",
    bookingCode: "CVCDFC0704",
    userId: "u_customer",
    movieTitle: "Mai",
    movie: { title: "Mai" },
    showDate: "2026-09-15",
    date: "2026-09-15",
    showTime: "19:30",
    time: "19:30",
    theaterName: "CineVite Landmark",
    seats: [{ id: "H10", row: "H", col: 10, type: "couple", price: 200000 }],
    clientSeatLabels: ["H10"],
    totalAmount: 200000,
    discount: 0,
    finalAmount: 200000,
    status: "paid",
    paymentMethod: "vnpay",
    customerName: "Khách Hàng Demo",
    customerEmail: "khachhang@cinevite.demo",
    customerPhone: "0900000000",
    createdAt: "2026-09-15T09:30:00.000Z",
  },
];

export const createBookingRecord = async (data) => {
  const id = `BK_${crypto.randomUUID().slice(0, 8)}`;
  const booking = {
    _id: id,
    id,
    ...data,
    createdAt: new Date().toISOString(),
  };

  if (getDbDriver() === "memory") {
    memoryBookings.unshift(booking);
    return booking;
  }

  await getPool().query(
    `INSERT INTO bookings (
      id, booking_code, user_id, client_showtime_id, movie_title, show_date, show_time,
      theater_name, seat_labels, total_amount, discount, final_amount, status,
      payment_method, customer_name, customer_email, customer_phone, paid_at, confirmed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      booking.bookingCode,
      booking.userId || null,
      booking.clientShowtimeId || null,
      booking.movieTitle,
      booking.showDate || null,
      booking.showTime || null,
      booking.theaterName || null,
      JSON.stringify(booking.clientSeatLabels || []),
      booking.totalAmount,
      booking.discount || 0,
      booking.finalAmount,
      booking.status,
      booking.paymentMethod || null,
      booking.customerName || null,
      booking.customerEmail || null,
      booking.customerPhone || null,
      booking.paidAt || null,
      booking.confirmedAt || null,
    ],
  );
  return booking;
};

export const findExactBookingByCodeAndContact = async (code, contact) => {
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
  if (!rows[0]) return null;
  const r = rows[0];
  return {
    _id: r.id,
    id: r.id,
    bookingCode: r.booking_code,
    movie: { title: r.movie_title },
    movieTitle: r.movie_title,
    date: r.show_date,
    time: r.show_time,
    theaterName: r.theater_name,
    clientSeatLabels: typeof r.seat_labels === "string" ? JSON.parse(r.seat_labels) : r.seat_labels || [],
    totalAmount: Number(r.total_amount),
    discount: Number(r.discount),
    finalAmount: Number(r.final_amount),
    status: r.status,
    paymentMethod: r.payment_method,
    customerName: r.customer_name,
    customerEmail: r.customer_email,
    customerPhone: r.customer_phone,
    createdAt: r.created_at,
  };
};

export const listAllBookings = async () => {
  if (getDbDriver() === "memory") {
    return memoryBookings;
  }
  const [rows] = await getPool().query("SELECT * FROM bookings ORDER BY created_at DESC LIMIT 200");
  return rows;
};
