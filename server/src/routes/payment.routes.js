import crypto from "crypto";
import { Router } from "express";
import * as bookingRepo from "../repositories/booking.repository.js";
import { sendTicketEmail } from "../utils/mailer.js";

const router = Router();
const IPN_SECRET = process.env.PAYMENT_IPN_SECRET || process.env.JWT_ACCESS_SECRET || "cinevite_sandbox_ipn";

export const signSandboxPayment = ({ bookingCode, paymentRef, amount, provider }) => {
  const raw = `${bookingCode}|${paymentRef}|${amount}|${provider}`;
  return crypto.createHmac("sha256", IPN_SECRET).update(raw).digest("hex");
};

router.post("/sandbox/create", async (req, res, next) => {
  try {
    const { bookingCode, provider = "momo" } = req.body;
    const booking = await bookingRepo.findBookingByIdOrCode(bookingCode);
    if (!booking) {
      return res.status(404).json({ success: false, message: "Không tìm thấy đơn đặt vé" });
    }
    if (booking.status !== "pending") {
      return res.status(400).json({ success: false, message: "Đơn đặt vé không ở trạng thái chờ thanh toán" });
    }

    const signature = signSandboxPayment({
      bookingCode: booking.bookingCode,
      paymentRef: booking.paymentRef,
      amount: booking.finalAmount,
      provider,
    });

    return res.json({
      success: true,
      data: {
        provider,
        bookingCode: booking.bookingCode,
        paymentRef: booking.paymentRef,
        amount: booking.finalAmount,
        signature,
        sandboxPayUrl: `/api/payments/sandbox/ipn`,
      },
    });
  } catch (error) {
    return next(error);
  }
});

router.post("/sandbox/ipn", async (req, res, next) => {
  try {
    const { bookingCode, paymentRef, provider = "momo", resultCode = 0, signature } = req.body;
    const booking = await bookingRepo.findBookingByIdOrCode(bookingCode);
    if (!booking) {
      return res.status(404).json({ success: false, message: "Không tìm thấy đơn đặt vé" });
    }

    const expectedSig = signSandboxPayment({
      bookingCode: booking.bookingCode,
      paymentRef: paymentRef || booking.paymentRef,
      amount: booking.finalAmount,
      provider,
    });

    if (!signature || signature !== expectedSig) {
      return res.status(400).json({ success: false, message: "Chữ ký IPN không hợp lệ" });
    }

    const updated = await bookingRepo.markBookingPaidByIpn({
      bookingCode: booking.bookingCode,
      paymentRef: booking.paymentRef,
      status: Number(resultCode) === 0 ? "paid" : "cancelled",
    });

    let emailSent = false;
    if (updated.status === "paid" && updated.customerEmail) {
      const mailRes = await sendTicketEmail({ to: updated.customerEmail, booking: updated });
      emailSent = Boolean(mailRes?.delivered);
    }

    return res.json({ success: true, data: { ...updated, emailSent } });
  } catch (error) {
    return next(error);
  }
});

export default router;
