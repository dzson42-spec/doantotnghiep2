import crypto from "crypto";
import { getDbDriver, getPool } from "../config/database.js";
import { normalizeKeywords } from "../utils/chatbotMatcher.js";

const DEFAULT_CHATBOT_SETTINGS = {
  enabled: true,
  displayName: "Trợ lý CineVite",
  greeting:
    "Xin chào! Mình là trợ lý tự động của CineVite. Bạn cần tìm lịch chiếu, giá vé, combo hay chính sách hủy vé?",
  maxMessagesPerSession: 20,
  hotline: "",
  aiEnabled: true,
};

const SEED_ANSWERS = [
  {
    id: "cb_ans_cancel",
    question: "Cách hủy vé đã đặt như thế nào?",
    keywords: ["hủy", "vé"],
    answer:
      "Bạn có thể tự hủy vé trực tuyến trước giờ chiếu bằng cách đăng nhập vào mục Tài khoản (/account) và chọn nút Hủy vé tại đơn hàng còn hạn. Nếu đặt không đăng nhập, vui lòng tra cứu tại trang Tra cứu vé (/lookup) hoặc liên hệ hotline hỗ trợ của CineVite.",
    isActive: true,
    priority: 10,
  },
  {
    id: "cb_ans_refund",
    question: "Chính sách hoàn tiền khi hủy vé ra sao?",
    keywords: ["hoàn tiền"],
    answer:
      "Các vé đủ điều kiện hủy sẽ được hệ thống ghi nhận hoàn tiền theo phương thức thanh toán ban đầu. Thời gian tiền về tài khoản phụ thuộc vào ngân hàng/ví điện tử (thông thường từ 3–7 ngày làm việc). Bạn có thể xem trạng thái hoàn tiền tại mục Tài khoản (/account).",
    isActive: true,
    priority: 10,
  },
  {
    id: "cb_ans_hours",
    question: "Rạp CineVite mở cửa từ mấy giờ đến mấy giờ?",
    keywords: ["giờ mở cửa"],
    answer:
      "Các cụm rạp CineVite mở cửa đón khách hàng ngày từ 08:30 sáng đến 23:30 tối (hoặc kết thúc sau suất chiếu cuối cùng trong ngày). Bạn có thể xem danh sách rạp và địa chỉ chi tiết tại trang Hệ thống rạp (/theaters).",
    isActive: true,
    priority: 8,
  },
  {
    id: "cb_ans_change_seat",
    question: "Tôi có thể đổi ghế sau khi đặt vé không?",
    keywords: ["đổi ghế"],
    answer:
      "Sau khi vé đã thanh toán thành công, hệ thống chưa hỗ trợ đổi ghế trực tiếp trên giao diện. Bạn có thể hủy vé cũ (nếu còn đủ điều kiện) tại Tài khoản (/account) rồi đặt lại suất/ghế mong muốn, hoặc liên hệ hotline để nhân viên hỗ trợ.",
    isActive: true,
    priority: 9,
  },
  {
    id: "cb_ans_payment",
    question: "CineVite hỗ trợ những phương thức thanh toán nào?",
    keywords: ["thanh toán"],
    answer:
      "CineVite hỗ trợ thanh toán trực tuyến qua VNPay, MoMo, ZaloPay hoặc giữ chỗ và thanh toán tại quầy (tùy cấu hình từng rạp). Vui lòng hoàn tất thanh toán trong thời gian giữ ghế 5 phút tại trang Thanh toán (/checkout).",
    isActive: true,
    priority: 8,
  },
];

const memoryAnswers = new Map();
const memoryConversations = new Map(); // id -> conversation
const memorySessionToConvId = new Map(); // sessionId -> convId
const memoryMessages = new Map(); // convId -> message[]
let memorySettings = { ...DEFAULT_CHATBOT_SETTINGS };
let chatbotSeeded = false;

const parseJsonField = (val, fallback) => {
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

const mapAnswerRow = (row) => {
  if (!row) return null;
  return {
    id: row.id,
    question: row.question,
    keywords: parseJsonField(row.keywords_json, []),
    answer: row.answer,
    isActive: Boolean(row.is_active),
    priority: Number(row.priority || 0),
    updatedBy: row.updated_by || null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
};

const mapConversationRow = (row) => {
  if (!row) return null;
  return {
    id: row.id,
    sessionId: row.session_id,
    userId: row.user_id || null,
    messageCount: Number(row.message_count || 0),
    lastSource: row.last_source || null,
    hasUnanswered: Boolean(row.has_unanswered),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
    updatedAt: row.updated_at ? new Date(row.updated_at).toISOString() : null,
  };
};

const mapMessageRow = (row) => {
  if (!row) return null;
  return {
    id: row.id,
    conversationId: row.conversation_id,
    role: row.role,
    content: row.content,
    source: row.source,
    matchedAnswerId: row.matched_answer_id || null,
    isUnanswered: Boolean(row.is_unanswered),
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
  };
};

export const ensureChatbotSeeded = () => {
  if (chatbotSeeded) return;
  chatbotSeeded = true;
  const now = new Date().toISOString();
  for (const item of SEED_ANSWERS) {
    memoryAnswers.set(item.id, {
      ...item,
      updatedBy: "system",
      createdAt: now,
      updatedAt: now,
    });
  }
  memorySettings = { ...DEFAULT_CHATBOT_SETTINGS };
};

export const resetChatbotForTest = () => {
  memoryAnswers.clear();
  memoryConversations.clear();
  memorySessionToConvId.clear();
  memoryMessages.clear();
  memorySettings = { ...DEFAULT_CHATBOT_SETTINGS };
  chatbotSeeded = false;
  ensureChatbotSeeded();
};

const sanitizeKeywords = (keywords) => {
  if (Array.isArray(keywords)) {
    return keywords.map((k) => String(k || "").trim()).filter(Boolean);
  }
  return String(keywords || "")
    .split(/[,;\n]+/)
    .map((k) => k.trim())
    .filter(Boolean);
};

// ==========================================
// ANSWERS CRUD
// ==========================================
export const listAnswers = async ({ onlyActive = false } = {}) => {
  if (getDbDriver() === "memory") {
    ensureChatbotSeeded();
    return Array.from(memoryAnswers.values())
      .filter((a) => (!onlyActive ? true : a.isActive))
      .sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0) || String(b.updatedAt).localeCompare(String(a.updatedAt)));
  }

  const sql = onlyActive
    ? "SELECT * FROM chatbot_answers WHERE is_active = 1 ORDER BY priority DESC, updated_at DESC"
    : "SELECT * FROM chatbot_answers ORDER BY priority DESC, updated_at DESC";
  const [rows] = await getPool().query(sql);
  return rows.map(mapAnswerRow);
};

export const getAnswerById = async (id) => {
  if (getDbDriver() === "memory") {
    ensureChatbotSeeded();
    return memoryAnswers.get(String(id)) || null;
  }
  const [rows] = await getPool().query("SELECT * FROM chatbot_answers WHERE id = ? LIMIT 1", [id]);
  return mapAnswerRow(rows[0]);
};

export const createAnswer = async (data, userId = null) => {
  const id = `cb_ans_${crypto.randomBytes(6).toString("hex")}`;
  const now = new Date().toISOString();
  const cleanKeywords = sanitizeKeywords(data.keywords);
  if (!cleanKeywords.length) {
    // Derive fallback keyword from question if none provided
    const fallback = normalizeKeywords([data.question || ""]);
    if (fallback.length) cleanKeywords.push(fallback[0]);
  }
  const record = {
    id,
    question: String(data.question || "").trim(),
    keywords: cleanKeywords,
    answer: String(data.answer || "").trim(),
    isActive: data.isActive !== false,
    priority: Number.isFinite(Number(data.priority)) ? Number(data.priority) : 0,
    updatedBy: userId ? String(userId) : null,
    createdAt: now,
    updatedAt: now,
  };

  if (getDbDriver() === "memory") {
    ensureChatbotSeeded();
    memoryAnswers.set(id, record);
    return record;
  }

  await getPool().query(
    `INSERT INTO chatbot_answers (id, question, keywords_json, answer, is_active, priority, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.question,
      JSON.stringify(record.keywords),
      record.answer,
      record.isActive ? 1 : 0,
      record.priority,
      record.updatedBy,
    ],
  );
  return getAnswerById(id);
};

export const updateAnswer = async (id, data, userId = null) => {
  const existing = await getAnswerById(id);
  if (!existing) return null;

  const updated = {
    ...existing,
    question: data.question !== undefined ? String(data.question).trim() : existing.question,
    keywords: data.keywords !== undefined ? sanitizeKeywords(data.keywords) : existing.keywords,
    answer: data.answer !== undefined ? String(data.answer).trim() : existing.answer,
    isActive: data.isActive !== undefined ? Boolean(data.isActive) : existing.isActive,
    priority: data.priority !== undefined ? Number(data.priority) || 0 : existing.priority,
    updatedBy: userId ? String(userId) : existing.updatedBy,
    updatedAt: new Date().toISOString(),
  };

  if (getDbDriver() === "memory") {
    memoryAnswers.set(String(id), updated);
    return updated;
  }

  await getPool().query(
    `UPDATE chatbot_answers
     SET question = ?, keywords_json = ?, answer = ?, is_active = ?, priority = ?, updated_by = ?
     WHERE id = ?`,
    [
      updated.question,
      JSON.stringify(updated.keywords),
      updated.answer,
      updated.isActive ? 1 : 0,
      updated.priority,
      updated.updatedBy,
      id,
    ],
  );
  return getAnswerById(id);
};

export const deleteAnswer = async (id) => {
  if (getDbDriver() === "memory") {
    ensureChatbotSeeded();
    return memoryAnswers.delete(String(id));
  }
  const [res] = await getPool().query("DELETE FROM chatbot_answers WHERE id = ?", [id]);
  return res.affectedRows > 0;
};

// ==========================================
// CONVERSATIONS & MESSAGES
// ==========================================
export const getOrCreateConversation = async (sessionId, userId = null) => {
  const cleanSession = String(sessionId || "").trim().slice(0, 128);
  if (getDbDriver() === "memory") {
    ensureChatbotSeeded();
    const existingId = memorySessionToConvId.get(cleanSession);
    if (existingId && memoryConversations.has(existingId)) {
      return memoryConversations.get(existingId);
    }
    const id = `cb_conv_${crypto.randomBytes(6).toString("hex")}`;
    const now = new Date().toISOString();
    const conv = {
      id,
      sessionId: cleanSession,
      userId: userId ? String(userId) : null,
      messageCount: 0,
      lastSource: null,
      hasUnanswered: false,
      createdAt: now,
      updatedAt: now,
    };
    memoryConversations.set(id, conv);
    memorySessionToConvId.set(cleanSession, id);
    memoryMessages.set(id, []);
    return conv;
  }

  const pool = getPool();
  const [rows] = await pool.query(
    "SELECT * FROM chatbot_conversations WHERE session_id = ? LIMIT 1",
    [cleanSession],
  );
  if (rows[0]) return mapConversationRow(rows[0]);

  const id = `cb_conv_${crypto.randomBytes(6).toString("hex")}`;
  await pool.query(
    `INSERT INTO chatbot_conversations (id, session_id, user_id, message_count, last_source, has_unanswered)
     VALUES (?, ?, ?, 0, NULL, 0)`,
    [id, cleanSession, userId || null],
  );
  const [created] = await pool.query("SELECT * FROM chatbot_conversations WHERE id = ? LIMIT 1", [id]);
  return mapConversationRow(created[0]);
};

export const countUserMessagesInSession = async (sessionId) => {
  const cleanSession = String(sessionId || "").trim().slice(0, 128);
  if (getDbDriver() === "memory") {
    ensureChatbotSeeded();
    const convId = memorySessionToConvId.get(cleanSession);
    if (!convId) return 0;
    const msgs = memoryMessages.get(convId) || [];
    return msgs.filter((m) => m.role === "user").length;
  }

  const [rows] = await getPool().query(
    `SELECT COUNT(*) AS cnt
     FROM chatbot_messages m
     JOIN chatbot_conversations c ON c.id = m.conversation_id
     WHERE c.session_id = ? AND m.role = 'user'`,
    [cleanSession],
  );
  return Number(rows[0]?.cnt || 0);
};

export const appendMessage = async ({
  conversationId,
  role,
  content,
  source = "user",
  matchedAnswerId = null,
  isUnanswered = false,
}) => {
  const id = `cb_msg_${crypto.randomBytes(6).toString("hex")}`;
  const now = new Date().toISOString();
  const msg = {
    id,
    conversationId: String(conversationId),
    role,
    content: String(content || ""),
    source,
    matchedAnswerId: matchedAnswerId ? String(matchedAnswerId) : null,
    isUnanswered: Boolean(isUnanswered),
    createdAt: now,
  };

  if (getDbDriver() === "memory") {
    ensureChatbotSeeded();
    const list = memoryMessages.get(msg.conversationId) || [];
    list.push(msg);
    memoryMessages.set(msg.conversationId, list);
    const conv = memoryConversations.get(msg.conversationId);
    if (conv) {
      conv.messageCount = list.length;
      if (role !== "user") conv.lastSource = source;
      if (isUnanswered) conv.hasUnanswered = true;
      conv.updatedAt = now;
    }
    return msg;
  }

  const pool = getPool();
  await pool.query(
    `INSERT INTO chatbot_messages (id, conversation_id, role, content, source, matched_answer_id, is_unanswered)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      msg.id,
      msg.conversationId,
      msg.role,
      msg.content,
      msg.source,
      msg.matchedAnswerId,
      msg.isUnanswered ? 1 : 0,
    ],
  );
  await pool.query(
    `UPDATE chatbot_conversations
     SET message_count = message_count + 1,
         last_source = IF(? <> 'user', ?, last_source),
         has_unanswered = IF(? = 1, 1, has_unanswered)
     WHERE id = ?`,
    [role, source, isUnanswered ? 1 : 0, conversationId],
  );
  return msg;
};

export const listConversations = async ({ source = "", onlyUnanswered = false, limit = 50 } = {}) => {
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
  if (getDbDriver() === "memory") {
    ensureChatbotSeeded();
    return Array.from(memoryConversations.values())
      .filter((c) => {
        if (onlyUnanswered && !c.hasUnanswered) return false;
        if (source && c.lastSource !== source) return false;
        return true;
      })
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
      .slice(0, safeLimit)
      .map((c) => {
        const msgs = memoryMessages.get(c.id) || [];
        const firstUser = msgs.find((m) => m.role === "user");
        return { ...c, preview: firstUser ? firstUser.content.slice(0, 120) : "" };
      });
  }

  const params = [];
  const clauses = [];
  if (onlyUnanswered) clauses.push("c.has_unanswered = 1");
  if (source) {
    clauses.push("c.last_source = ?");
    params.push(source);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  params.push(safeLimit);

  const [rows] = await getPool().query(
    `SELECT c.*,
       (SELECT m.content FROM chatbot_messages m
        WHERE m.conversation_id = c.id AND m.role = 'user'
        ORDER BY m.created_at ASC LIMIT 1) AS preview
     FROM chatbot_conversations c
     ${where}
     ORDER BY c.updated_at DESC
     LIMIT ?`,
    params,
  );
  return rows.map((r) => ({ ...mapConversationRow(r), preview: (r.preview || "").slice(0, 120) }));
};

export const getConversationWithMessages = async (conversationId) => {
  if (getDbDriver() === "memory") {
    ensureChatbotSeeded();
    const conv = memoryConversations.get(String(conversationId));
    if (!conv) return null;
    const messages = (memoryMessages.get(String(conversationId)) || []).slice();
    return { ...conv, messages };
  }

  const pool = getPool();
  const [convRows] = await pool.query("SELECT * FROM chatbot_conversations WHERE id = ? LIMIT 1", [
    conversationId,
  ]);
  if (!convRows[0]) return null;
  const [msgRows] = await pool.query(
    "SELECT * FROM chatbot_messages WHERE conversation_id = ? ORDER BY created_at ASC",
    [conversationId],
  );
  return {
    ...mapConversationRow(convRows[0]),
    messages: msgRows.map(mapMessageRow),
  };
};

export const flagMessageUnanswered = async (conversationId, messageId, isUnanswered = true) => {
  if (getDbDriver() === "memory") {
    const msgs = memoryMessages.get(String(conversationId));
    if (!msgs) return null;
    const target = msgs.find((m) => m.id === String(messageId));
    if (!target) return null;
    target.isUnanswered = Boolean(isUnanswered);
    const conv = memoryConversations.get(String(conversationId));
    if (conv) {
      conv.hasUnanswered = msgs.some((m) => m.isUnanswered);
      conv.updatedAt = new Date().toISOString();
    }
    return target;
  }

  const pool = getPool();
  await pool.query(
    "UPDATE chatbot_messages SET is_unanswered = ? WHERE id = ? AND conversation_id = ?",
    [isUnanswered ? 1 : 0, messageId, conversationId],
  );
  const [agg] = await pool.query(
    "SELECT MAX(is_unanswered) AS has_u FROM chatbot_messages WHERE conversation_id = ?",
    [conversationId],
  );
  await pool.query("UPDATE chatbot_conversations SET has_unanswered = ? WHERE id = ?", [
    agg[0]?.has_u ? 1 : 0,
    conversationId,
  ]);
  const [rows] = await pool.query("SELECT * FROM chatbot_messages WHERE id = ? LIMIT 1", [messageId]);
  return mapMessageRow(rows[0]);
};

// ==========================================
// SETTINGS (NEVER STORE API KEYS HERE)
// ==========================================
const ALLOWED_SETTING_KEYS = new Set([
  "enabled",
  "displayName",
  "greeting",
  "maxMessagesPerSession",
  "hotline",
  "aiEnabled",
]);

export const getChatbotSettings = async () => {
  if (getDbDriver() === "memory") {
    ensureChatbotSeeded();
    return { ...DEFAULT_CHATBOT_SETTINGS, ...memorySettings };
  }

  const [rows] = await getPool().query("SELECT setting_key, setting_value FROM chatbot_settings");
  const merged = { ...DEFAULT_CHATBOT_SETTINGS };
  for (const row of rows) {
    if (ALLOWED_SETTING_KEYS.has(row.setting_key)) {
      merged[row.setting_key] = parseJsonField(row.setting_value, merged[row.setting_key]);
    }
  }
  return merged;
};

export const updateChatbotSettings = async (patch = {}) => {
  const sanitized = {};
  if (patch.enabled !== undefined) sanitized.enabled = Boolean(patch.enabled);
  if (patch.displayName !== undefined) sanitized.displayName = String(patch.displayName || "").trim().slice(0, 80) || DEFAULT_CHATBOT_SETTINGS.displayName;
  if (patch.greeting !== undefined) sanitized.greeting = String(patch.greeting || "").trim().slice(0, 500) || DEFAULT_CHATBOT_SETTINGS.greeting;
  if (patch.maxMessagesPerSession !== undefined) {
    const n = Number.parseInt(patch.maxMessagesPerSession, 10);
    if (Number.isFinite(n)) sanitized.maxMessagesPerSession = Math.min(Math.max(n, 1), 100);
  }
  if (patch.hotline !== undefined) sanitized.hotline = String(patch.hotline || "").trim().slice(0, 40);
  if (patch.aiEnabled !== undefined) sanitized.aiEnabled = Boolean(patch.aiEnabled);

  if (getDbDriver() === "memory") {
    ensureChatbotSeeded();
    memorySettings = { ...memorySettings, ...sanitized };
    return { ...DEFAULT_CHATBOT_SETTINGS, ...memorySettings };
  }

  const pool = getPool();
  for (const [key, value] of Object.entries(sanitized)) {
    if (!ALLOWED_SETTING_KEYS.has(key)) continue;
    await pool.query(
      `INSERT INTO chatbot_settings (setting_key, setting_value) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
      [key, JSON.stringify(value)],
    );
  }
  return getChatbotSettings();
};
