import bcrypt from "bcryptjs";
import crypto from "crypto";
import jwt from "jsonwebtoken";
import * as userRepo from "../repositories/user.repository.js";
import { sendPasswordResetEmail } from "../utils/mailer.js";

const generateTokens = (user) => {
  const accessToken = jwt.sign(
    { id: user.id, role: user.role },
    process.env.JWT_ACCESS_SECRET || "default_jwt_secret_please_change",
    { expiresIn: process.env.JWT_ACCESS_EXPIRES || "15m" },
  );

  const refreshToken = jwt.sign(
    { id: user.id },
    process.env.JWT_REFRESH_SECRET || "default_refresh_secret_please_change",
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d" },
  );

  return { accessToken, refreshToken };
};

export const register = async (userData) => {
  const { name, email, phone, password } = userData;

  const normalizedEmail = email ? email.toLowerCase().trim() : "";
  const cleanedPhone =
    phone && typeof phone === "string" && phone.trim().length > 0 ? phone.trim() : undefined;

  const duplicate = await userRepo.existsByEmailOrPhone(normalizedEmail, cleanedPhone);
  if (duplicate === "email") {
    const error = new Error("Email này đã được sử dụng");
    error.statusCode = 400;
    throw error;
  }
  if (duplicate === "phone") {
    const error = new Error("Số điện thoại này đã được sử dụng");
    error.statusCode = 400;
    throw error;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await userRepo.createUser({
    name: name?.trim(),
    email: normalizedEmail,
    phone: cleanedPhone,
    passwordHash,
    role: "user",
  });

  const { accessToken, refreshToken } = generateTokens(user);
  await userRepo.saveRefreshToken(user.id, refreshToken);

  return { user, accessToken, refreshToken };
};

export const login = async (identifier, password) => {
  if (!identifier || !password) {
    const error = new Error("Vui lòng nhập đầy đủ thông tin đăng nhập");
    error.statusCode = 400;
    throw error;
  }

  const normalizedIdentifier = identifier.includes("@")
    ? identifier.toLowerCase().trim()
    : identifier.trim();
  const candidates = [normalizedIdentifier];
  if (normalizedIdentifier.endsWith("@gmail")) {
    candidates.push(`${normalizedIdentifier}.com`);
  } else if (normalizedIdentifier.endsWith("@gmail.com")) {
    candidates.push(normalizedIdentifier.replace(/@gmail\.com$/, "@gmail"));
  }

  const user = await userRepo.findByEmailOrPhoneWithPassword(candidates, normalizedIdentifier);
  if (!user || !user.isActive || !user.passwordHash) {
    const error = new Error("Email/Số điện thoại hoặc mật khẩu không chính xác");
    error.statusCode = 401;
    throw error;
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    const error = new Error("Email/Số điện thoại hoặc mật khẩu không chính xác");
    error.statusCode = 401;
    throw error;
  }

  await userRepo.updateLastLogin(user.id);
  const sanitizedUser = await userRepo.findById(user.id);
  const { accessToken, refreshToken } = generateTokens(sanitizedUser);
  await userRepo.saveRefreshToken(sanitizedUser.id, refreshToken);

  return { user: sanitizedUser, accessToken, refreshToken };
};

export const logout = async (userId, refreshToken) => {
  if (userId && refreshToken) {
    await userRepo.deleteRefreshToken(userId, refreshToken);
  }
};

export const refreshToken = async (token) => {
  if (!token) {
    const error = new Error("Refresh token is required");
    error.statusCode = 401;
    throw error;
  }

  try {
    const decoded = jwt.verify(
      token,
      process.env.JWT_REFRESH_SECRET || "default_refresh_secret_please_change",
    );
    const user = await userRepo.findById(decoded.id);
    const isValid = user && user.isActive && (await userRepo.hasValidRefreshToken(user.id, token));
    if (!isValid) {
      throw new Error("Invalid refresh token");
    }

    const accessToken = jwt.sign(
      { id: user.id, role: user.role },
      process.env.JWT_ACCESS_SECRET || "default_jwt_secret_please_change",
      { expiresIn: process.env.JWT_ACCESS_EXPIRES || "15m" },
    );

    return { accessToken };
  } catch {
    const error = new Error("Invalid or expired refresh token");
    error.statusCode = 401;
    throw error;
  }
};

export const forgotPassword = async (email) => {
  const normalizedEmail = String(email || "").toLowerCase().trim();
  const user = await userRepo.findByEmailOrPhoneWithPassword([normalizedEmail], null);

  // Never leak whether email exists; only send email if user exists
  if (!user) {
    return { sent: true };
  }

  const resetToken = crypto.randomBytes(32).toString("hex");
  const hashedToken = crypto.createHash("sha256").update(resetToken).digest("hex");
  const expiresAtMs = Date.now() + 10 * 60 * 1000;

  await userRepo.setPasswordResetToken(user.id, hashedToken, expiresAtMs);
  await sendPasswordResetEmail({
    to: user.email,
    name: user.name,
    resetToken,
  });

  return { sent: true };
};

export const resetPassword = async (token, newPassword) => {
  const hashedToken = crypto.createHash("sha256").update(String(token || "").trim()).digest("hex");
  const user = await userRepo.findByValidResetToken(hashedToken);

  if (!user) {
    const error = new Error("Mã đặt lại mật khẩu không hợp lệ hoặc đã hết hạn");
    error.statusCode = 400;
    throw error;
  }

  const newPasswordHash = await bcrypt.hash(newPassword, 10);
  await userRepo.updatePasswordAndClearReset(user.id, newPasswordHash);
};

export const getProfile = async (userId) => {
  const user = await userRepo.findById(userId);
  if (!user) {
    const error = new Error("User not found");
    error.statusCode = 404;
    throw error;
  }
  return user;
};

export const updateProfile = async (userId, data) => {
  const allowedFields = ["name", "phone", "address", "avatar"];
  const updates = Object.fromEntries(
    allowedFields.filter((field) => data[field] !== undefined).map((field) => [field, data[field]]),
  );
  const user = await userRepo.updateProfile(userId, updates);
  if (!user) {
    const error = new Error("User not found");
    error.statusCode = 404;
    throw error;
  }
  return user;
};

export const changePassword = async (userId, currentPassword, newPassword) => {
  const user = await userRepo.findByIdWithPassword(userId);
  if (!user) {
    const error = new Error("User not found");
    error.statusCode = 404;
    throw error;
  }

  const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!isMatch) {
    const error = new Error("Mật khẩu hiện tại không chính xác");
    error.statusCode = 401;
    throw error;
  }

  const newPasswordHash = await bcrypt.hash(newPassword, 10);
  await userRepo.updatePasswordAndClearReset(user.id, newPasswordHash);
};
