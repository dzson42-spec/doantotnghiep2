import nodemailer from "nodemailer";

const createTransporter = () => {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER) {
    return null;
  }

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASSWORD,
    },
  });
};

export const sendPasswordResetEmail = async ({ to, name, resetToken }) => {
  const clientUrl = process.env.CLIENT_URL || "http://localhost:5173";
  const resetUrl = `${clientUrl}/auth?mode=reset&token=${encodeURIComponent(resetToken)}`;
  const transporter = createTransporter();

  if (!transporter) {
    if (process.env.NODE_ENV !== "test") {
      console.info(
        `[Mailer:Dev] SMTP chưa cấu hình. Đã tạo yêu cầu đặt lại mật khẩu cho ${to} (token chỉ gửi qua email khi cấu hình SMTP).`,
      );
    }
    return { delivered: false, channel: "log" };
  }

  await transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to,
    subject: "[CineVite] Đặt lại mật khẩu tài khoản",
    text: [
      `Xin chào ${name || "bạn"},`,
      "",
      "Bạn đã yêu cầu đặt lại mật khẩu tại CineVite.",
      `Mã đặt lại mật khẩu của bạn là: ${resetToken}`,
      `Hoặc truy cập: ${resetUrl}`,
      "",
      "Mã có hiệu lực trong 10 phút. Nếu bạn không yêu cầu, hãy bỏ qua email này.",
    ].join("\n"),
  });

  return { delivered: true, channel: "smtp" };
};

export const sendTicketEmail = async ({ to, booking }) => {
  if (!to) return { delivered: false, channel: "none" };
  const transporter = createTransporter();
  if (!transporter) {
    return { delivered: false, channel: "unconfigured" };
  }

  await transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to,
    subject: `[CineVite] Vé điện tử ${booking.bookingCode} - ${booking.movieTitle}`,
    text: [
      `Xin chào ${booking.customerName || "Quý khách"},`,
      "",
      `Mã vé: ${booking.bookingCode}`,
      `Phim: ${booking.movieTitle}`,
      `Rạp: ${booking.theaterName || "CineVite"} (${booking.auditoriumName || ""})`,
      `Suất chiếu: ${booking.showTime} - ${booking.showDate}`,
      `Ghế: ${(booking.clientSeatLabels || []).join(", ")}`,
      `Tổng thanh toán: ${Number(booking.finalAmount || 0).toLocaleString("vi-VN")} đ`,
      "",
      "Vui lòng xuất trình mã QR tại rạp để check-in.",
    ].join("\n"),
  });

  return { delivered: true, channel: "smtp" };
};
