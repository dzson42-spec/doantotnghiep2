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
