import * as bookingRepo from "../repositories/booking.repository.js";
import { sendTicketEmail } from "../utils/mailer.js";

export const getShowtimeSeats = async (req, res, next) => {
  try {
    const data = await bookingRepo.getSeatMapForShowtime(req.params.showtimeId);
    return res.json({ success: true, data });
  } catch (error) {
    return next(error);
  }
};

export const holdSeats = async (req, res, next) => {
  try {
    const { showtimeId, seatIds, holdToken } = req.body;
    const hold = await bookingRepo.holdSeats({
      showtimeId,
      seatIds,
      userId: req.user?.id || null,
      holdToken,
    });
    return res.status(201).json({ success: true, data: hold });
  } catch (error) {
    return next(error);
  }
};

export const createClientBooking = async (req, res, next) => {
  try {
    const { booking: bData, seatIds, showtimeId, holdToken, combos, promoCode, paymentMethod, customer } = req.body;
    const resolvedShowtimeId = showtimeId || bData?.showtimeId;
    const resolvedSeatIds = seatIds || (bData?.selectedSeats || []).map((s) => s.id);

    const created = await bookingRepo.createServerPricedBooking({
      user: req.user,
      showtimeId: resolvedShowtimeId,
      seatIds: resolvedSeatIds,
      holdToken,
      combos: combos || bData?.combos || [],
      promoCode: promoCode || bData?.promoCode || "",
      paymentMethod: paymentMethod || "momo",
      customer,
    });

    let emailSent = false;
    if (created.status === "paid" && created.customerEmail) {
      const mailRes = await sendTicketEmail({ to: created.customerEmail, booking: created });
      emailSent = Boolean(mailRes?.delivered);
    }

    return res.status(201).json({ success: true, data: { ...created, emailSent } });
  } catch (error) {
    return next(error);
  }
};

export const listBookings = async (req, res, next) => {
  try {
    if (req.baseUrl.includes("admin") || req.path.includes("admin")) {
      const items = await bookingRepo.listAllBookings();
      return res.json({ success: true, data: { items } });
    }
    const items = await bookingRepo.listBookingsForUser(req.user);
    return res.json({ success: true, data: { items } });
  } catch (error) {
    return next(error);
  }
};

export const getBooking = async (req, res, next) => {
  try {
    const booking = await bookingRepo.findBookingByIdOrCode(req.params.id);
    if (!booking) {
      return res.status(404).json({ success: false, message: "Không tìm thấy đơn đặt vé" });
    }
    if (req.user) {
      const isPrivileged = ["staff", "manager", "admin", "superadmin"].includes(req.user.role);
      if (!isPrivileged && String(booking.userId || "") !== String(req.user.id)) {
        return res.status(403).json({ success: false, message: "Bạn không có quyền xem đơn đặt vé này" });
      }
      return res.json({ success: true, data: booking });
    }

    const contact = String(req.query.contact || "").trim();
    if (!contact) {
      return res.status(403).json({
        success: false,
        message: "Khách vãng lai cần cung cấp email hoặc số điện thoại để xác thực đơn đặt vé",
      });
    }
    const matched = await bookingRepo.findExactBookingByCodeAndContact(booking.bookingCode, contact);
    if (!matched) {
      return res.status(403).json({ success: false, message: "Thông tin xác thực đơn đặt vé không khớp" });
    }
    return res.json({ success: true, data: matched });
  } catch (error) {
    return next(error);
  }
};

export const cancelBooking = async (req, res, next) => {
  try {
    const booking = await bookingRepo.cancelBookingWithRefund(
      req.params.id,
      req.user,
      req.body?.reason,
    );
    return res.json({ success: true, data: booking });
  } catch (error) {
    return next(error);
  }
};

export const checkInBooking = async (req, res, next) => {
  try {
    const { qrToken, bookingCode, showtimeId } = req.body;
    const booking = await bookingRepo.checkInBookingByQrOrCode({
      qrToken,
      bookingCode,
      showtimeId,
    });
    return res.json({ success: true, data: booking, message: "Check-in vé thành công!" });
  } catch (error) {
    return next(error);
  }
};

export const guestLookupBooking = async (req, res, next) => {
  try {
    const { code, contact } = req.query;
    if (!code || !contact) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập đầy đủ Mã vé và Số điện thoại hoặc Email",
      });
    }
    const booking = await bookingRepo.findExactBookingByCodeAndContact(code, contact);
    if (!booking) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy vé phù hợp với mã và thông tin liên hệ đã cung cấp",
      });
    }
    return res.json({ success: true, data: booking });
  } catch (error) {
    return next(error);
  }
};
