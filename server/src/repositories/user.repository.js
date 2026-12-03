import crypto from "crypto";
import bcrypt from "bcryptjs";
import { getDbDriver, getPool } from "../config/database.js";

const memoryUsers = new Map();
const memoryRefreshTokens = new Map(); // tokenHash -> { userId, expiresAt }
let memorySeeded = false;

const sanitizeUser = (row) => {
  if (!row) return null;
  return {
    id: row.id,
    _id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone || "",
    address: row.address || "",
    role: row.role,
    avatar: row.avatar || "",
    isActive: Boolean(row.isActive ?? row.is_active ?? true),
    isEmailVerified: Boolean(row.isEmailVerified ?? row.is_email_verified ?? false),
    lastLogin: row.lastLogin || row.last_login || null,
    createdAt: row.createdAt || row.created_at || null,
  };
};

export const ensureMemoryUsersSeeded = async () => {
  if (memorySeeded) return;
  memorySeeded = true;

  const demoPassHash = await bcrypt.hash("Demo@1234", 10);
  const adminPassHash = await bcrypt.hash("Admin@1234", 10);

  const seeds = [
    {
      id: "u_customer",
      name: "Khách Hàng Demo",
      email: "khachhang@cinevite.demo",
      phone: "0900000000",
      address: "Hà Nội, Việt Nam",
      passwordHash: demoPassHash,
      role: "user",
      isActive: true,
      isEmailVerified: true,
      passwordResetToken: null,
      passwordResetExpires: null,
      lastLogin: null,
      createdAt: new Date().toISOString(),
    },
    {
      id: "u_admin",
      name: "Quản Trị Viên Demo",
      email: "admin@cinevite.demo",
      phone: "0900000001",
      address: "Hà Nội, Việt Nam",
      passwordHash: adminPassHash,
      role: "superadmin",
      isActive: true,
      isEmailVerified: true,
      passwordResetToken: null,
      passwordResetExpires: null,
      lastLogin: null,
      createdAt: new Date().toISOString(),
    },
  ];

  for (const user of seeds) {
    memoryUsers.set(user.id, user);
  }
};

export const resetMemoryUsersForTest = async () => {
  memoryUsers.clear();
  memoryRefreshTokens.clear();
  memorySeeded = false;
  await ensureMemoryUsersSeeded();
};

export const findById = async (id) => {
  if (getDbDriver() === "memory") {
    await ensureMemoryUsersSeeded();
    return sanitizeUser(memoryUsers.get(String(id)));
  }

  const [rows] = await getPool().query("SELECT * FROM users WHERE id = ? LIMIT 1", [id]);
  return sanitizeUser(rows[0]);
};

export const findByEmailOrPhoneWithPassword = async (candidates, phone) => {
  if (getDbDriver() === "memory") {
    await ensureMemoryUsersSeeded();
    const lowerCandidates = candidates.map((c) => c.toLowerCase());
    for (const user of memoryUsers.values()) {
      if (lowerCandidates.includes(user.email.toLowerCase()) || (phone && user.phone === phone)) {
        return { ...user };
      }
    }
    return null;
  }

  const placeholders = candidates.map(() => "?").join(", ");
  const [rows] = await getPool().query(
    `SELECT * FROM users WHERE LOWER(email) IN (${placeholders}) OR phone = ? LIMIT 1`,
    [...candidates.map((c) => c.toLowerCase()), phone],
  );
  if (!rows[0]) return null;
  const r = rows[0];
  return {
    ...sanitizeUser(r),
    passwordHash: r.password_hash,
    passwordResetToken: r.password_reset_token,
    passwordResetExpires: r.password_reset_expires,
  };
};

export const findByIdWithPassword = async (id) => {
  if (getDbDriver() === "memory") {
    await ensureMemoryUsersSeeded();
    const user = memoryUsers.get(String(id));
    return user ? { ...user } : null;
  }

  const [rows] = await getPool().query("SELECT * FROM users WHERE id = ? LIMIT 1", [id]);
  if (!rows[0]) return null;
  return { ...sanitizeUser(rows[0]), passwordHash: rows[0].password_hash };
};

export const existsByEmailOrPhone = async (email, phone) => {
  if (getDbDriver() === "memory") {
    await ensureMemoryUsersSeeded();
    for (const user of memoryUsers.values()) {
      if (email && user.email.toLowerCase() === email.toLowerCase()) return "email";
      if (phone && user.phone === phone) return "phone";
    }
    return null;
  }

  const [emailRows] = await getPool().query("SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1", [
    email.toLowerCase(),
  ]);
  if (emailRows.length > 0) return "email";

  if (phone) {
    const [phoneRows] = await getPool().query("SELECT id FROM users WHERE phone = ? LIMIT 1", [phone]);
    if (phoneRows.length > 0) return "phone";
  }
  return null;
};

export const createUser = async ({ name, email, phone, passwordHash, role = "user" }) => {
  const id = `u_${crypto.randomUUID()}`;
  const normalizedEmail = email.toLowerCase().trim();

  if (getDbDriver() === "memory") {
    await ensureMemoryUsersSeeded();
    const user = {
      id,
      name: name.trim(),
      email: normalizedEmail,
      phone: phone || null,
      address: "",
      passwordHash,
      role,
      avatar: "",
      isActive: true,
      isEmailVerified: false,
      passwordResetToken: null,
      passwordResetExpires: null,
      lastLogin: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };
    memoryUsers.set(id, user);
    return sanitizeUser(user);
  }

  await getPool().query(
    `INSERT INTO users (id, name, email, phone, password_hash, role, is_active, last_login)
     VALUES (?, ?, ?, ?, ?, ?, 1, NOW())`,
    [id, name.trim(), normalizedEmail, phone || null, passwordHash, role],
  );
  return findById(id);
};

export const updateLastLogin = async (id) => {
  if (getDbDriver() === "memory") {
    const user = memoryUsers.get(String(id));
    if (user) user.lastLogin = new Date().toISOString();
    return;
  }
  await getPool().query("UPDATE users SET last_login = NOW() WHERE id = ?", [id]);
};

export const saveRefreshToken = async (userId, rawToken, ttlMs = 7 * 24 * 60 * 60 * 1000) => {
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(Date.now() + ttlMs);

  if (getDbDriver() === "memory") {
    memoryRefreshTokens.set(tokenHash, { userId: String(userId), expiresAt: expiresAt.getTime() });
    return;
  }

  await getPool().query(
    "INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)",
    [userId, tokenHash, expiresAt],
  );
};

export const hasValidRefreshToken = async (userId, rawToken) => {
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

  if (getDbDriver() === "memory") {
    const entry = memoryRefreshTokens.get(tokenHash);
    if (!entry) return false;
    if (entry.userId !== String(userId) || entry.expiresAt <= Date.now()) {
      memoryRefreshTokens.delete(tokenHash);
      return false;
    }
    return true;
  }

  const [rows] = await getPool().query(
    "SELECT id FROM refresh_tokens WHERE user_id = ? AND token_hash = ? AND expires_at > NOW() LIMIT 1",
    [userId, tokenHash],
  );
  return rows.length > 0;
};

export const deleteRefreshToken = async (userId, rawToken) => {
  if (!rawToken) return;
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");

  if (getDbDriver() === "memory") {
    memoryRefreshTokens.delete(tokenHash);
    return;
  }

  await getPool().query("DELETE FROM refresh_tokens WHERE user_id = ? AND token_hash = ?", [
    userId,
    tokenHash,
  ]);
};

export const deleteAllRefreshTokensForUser = async (userId) => {
  if (getDbDriver() === "memory") {
    for (const [hash, entry] of memoryRefreshTokens.entries()) {
      if (entry.userId === String(userId)) memoryRefreshTokens.delete(hash);
    }
    return;
  }

  await getPool().query("DELETE FROM refresh_tokens WHERE user_id = ?", [userId]);
};

export const setPasswordResetToken = async (userId, hashedToken, expiresAtMs) => {
  if (getDbDriver() === "memory") {
    const user = memoryUsers.get(String(userId));
    if (user) {
      user.passwordResetToken = hashedToken;
      user.passwordResetExpires = expiresAtMs;
    }
    return;
  }

  await getPool().query(
    "UPDATE users SET password_reset_token = ?, password_reset_expires = ? WHERE id = ?",
    [hashedToken, new Date(expiresAtMs), userId],
  );
};

export const findByValidResetToken = async (hashedToken) => {
  if (getDbDriver() === "memory") {
    await ensureMemoryUsersSeeded();
    for (const user of memoryUsers.values()) {
      if (
        user.passwordResetToken === hashedToken &&
        user.passwordResetExpires &&
        user.passwordResetExpires > Date.now()
      ) {
        return { ...user };
      }
    }
    return null;
  }

  const [rows] = await getPool().query(
    "SELECT * FROM users WHERE password_reset_token = ? AND password_reset_expires > NOW() LIMIT 1",
    [hashedToken],
  );
  return rows[0] ? sanitizeUser(rows[0]) : null;
};

export const updatePasswordAndClearReset = async (userId, newPasswordHash) => {
  if (getDbDriver() === "memory") {
    const user = memoryUsers.get(String(userId));
    if (user) {
      user.passwordHash = newPasswordHash;
      user.passwordResetToken = null;
      user.passwordResetExpires = null;
    }
    await deleteAllRefreshTokensForUser(userId);
    return;
  }

  await getPool().query(
    "UPDATE users SET password_hash = ?, password_reset_token = NULL, password_reset_expires = NULL WHERE id = ?",
    [newPasswordHash, userId],
  );
  await deleteAllRefreshTokensForUser(userId);
};

export const updateProfile = async (userId, updates) => {
  if (getDbDriver() === "memory") {
    const user = memoryUsers.get(String(userId));
    if (!user) return null;
    Object.assign(user, updates);
    return sanitizeUser(user);
  }

  const fields = [];
  const values = [];
  for (const [k, v] of Object.entries(updates)) {
    fields.push(`${k} = ?`);
    values.push(v);
  }
  if (fields.length > 0) {
    values.push(userId);
    await getPool().query(`UPDATE users SET ${fields.join(", ")} WHERE id = ?`, values);
  }
  return findById(userId);
};

export const listUsers = async ({ page = 1, limit = 50, search = "", role = "" }) => {
  if (getDbDriver() === "memory") {
    await ensureMemoryUsersSeeded();
    let items = Array.from(memoryUsers.values()).map(sanitizeUser);
    if (search) {
      const q = search.trim().toLowerCase();
      items = items.filter(
        (u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q),
      );
    }
    if (role) {
      items = items.filter((u) => u.role === role);
    }
    const total = items.length;
    const sliced = items.slice((page - 1) * limit, page * limit);
    return {
      items: sliced,
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  const conditions = [];
  const params = [];
  if (search) {
    conditions.push("(LOWER(name) LIKE ? OR LOWER(email) LIKE ?)");
    const pattern = `%${search.trim().toLowerCase()}%`;
    params.push(pattern, pattern);
  }
  if (role) {
    conditions.push("role = ?");
    params.push(role);
  }
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const [countRows] = await getPool().query(`SELECT COUNT(*) AS total FROM users ${where}`, params);
  const total = countRows[0]?.total || 0;
  const [rows] = await getPool().query(
    `SELECT * FROM users ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit],
  );
  return {
    items: rows.map(sanitizeUser),
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};
