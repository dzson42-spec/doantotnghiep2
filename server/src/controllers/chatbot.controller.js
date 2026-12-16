import * as chatbotRepo from "../repositories/chatbot.repository.js";
import { matchAnswer } from "../utils/chatbotMatcher.js";
import {
  formatFallbackMessage,
  generateAiReply,
  resolveHotline,
} from "../services/chatbot.service.js";

const MAX_MESSAGE_LENGTH = 500;
const SUGGESTED_QUESTIONS = [
  "Cách hủy vé đã đặt như thế nào?",
  "Chính sách hoàn tiền khi hủy vé?",
  "Rạp mở cửa từ mấy giờ?",
  "Phương thức thanh toán hỗ trợ?",
];

export const getPublicChatConfig = async (req, res, next) => {
  try {
    const settings = await chatbotRepo.getChatbotSettings();
    const hotline = await resolveHotline(settings);
    return res.json({
      success: true,
      data: {
        enabled: Boolean(settings.enabled),
        displayName: settings.displayName,
        greeting: settings.greeting,
        maxMessagesPerSession: settings.maxMessagesPerSession,
        hotline,
        suggestions: SUGGESTED_QUESTIONS,
      },
    });
  } catch (error) {
    return next(error);
  }
};

export const postChatMessage = async (req, res, next) => {
  try {
    const rawMessage = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";

    if (!sessionId || sessionId.length < 4 || sessionId.length > 128) {
      return res.status(400).json({
        success: false,
        message: "Mã phiên trò chuyện (sessionId) không hợp lệ.",
      });
    }

    if (!rawMessage) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập nội dung câu hỏi.",
      });
    }

    if (rawMessage.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Tin nhắn tối đa ${MAX_MESSAGE_LENGTH} ký tự.`,
      });
    }

    const settings = await chatbotRepo.getChatbotSettings();
    const hotline = await resolveHotline(settings);

    if (!settings.enabled) {
      return res.status(503).json({
        success: false,
        message: hotline
          ? `Trợ lý tự động đang tạm ngưng hoạt động. Vui lòng liên hệ hotline ${hotline} để được hỗ trợ.`
          : "Trợ lý tự động đang tạm ngưng hoạt động. Vui lòng thử lại sau.",
      });
    }

    const userMsgCount = await chatbotRepo.countUserMessagesInSession(sessionId);
    const maxPerSession = Number(settings.maxMessagesPerSession || 20);
    if (userMsgCount >= maxPerSession) {
      return res.status(429).json({
        success: false,
        message: hotline
          ? `Bạn đã đạt giới hạn ${maxPerSession} tin nhắn trong phiên này. Vui lòng liên hệ hotline ${hotline} nếu cần hỗ trợ thêm.`
          : `Bạn đã đạt giới hạn ${maxPerSession} tin nhắn trong phiên này. Vui lòng bắt đầu phiên mới.`,
        data: { limitReached: true, maxMessagesPerSession: maxPerSession, hotline },
      });
    }

    const conv = await chatbotRepo.getOrCreateConversation(sessionId, req.user?.id || null);
    await chatbotRepo.appendMessage({
      conversationId: conv.id,
      role: "user",
      content: rawMessage,
      source: "user",
    });

    // Layer 1: Admin-authored answers (highest priority, never calls AI)
    const activeAnswers = await chatbotRepo.listAnswers({ onlyActive: true });
    const matched = matchAnswer(rawMessage, activeAnswers);

    let replyText = "";
    let replySource = "answer";
    let matchedAnswerId = null;
    let isUnanswered = false;

    if (matched) {
      replyText = matched.answer;
      replySource = "answer";
      matchedAnswerId = matched.id;
    } else if (settings.aiEnabled) {
      // Layer 2: AI with real catalog context
      const existing = await chatbotRepo.getConversationWithMessages(conv.id);
      const priorHistory = (existing?.messages || []).slice(0, -1);
      try {
        replyText = await generateAiReply({
          userMessage: rawMessage,
          history: priorHistory,
          hotline,
        });
        replySource = "ai";
      } catch (aiErr) {
        const logger = req.app?.get?.("logger");
        if (logger) {
          logger.warn("Chatbot AI reply failed", {
            code: aiErr?.code || "AI_ERROR",
            status: aiErr?.status || null,
            conversationId: conv.id,
          });
        }
        replyText = formatFallbackMessage(hotline, "error");
        replySource = "error";
        isUnanswered = true;
      }
    } else {
      replyText = formatFallbackMessage(hotline, "disabled_ai");
      replySource = "system";
      isUnanswered = true;
    }

    const savedReply = await chatbotRepo.appendMessage({
      conversationId: conv.id,
      role: "assistant",
      content: replyText,
      source: replySource,
      matchedAnswerId,
      isUnanswered,
    });

    return res.json({
      success: true,
      data: {
        conversationId: conv.id,
        message: savedReply,
        reply: replyText,
        source: replySource,
        authorType: "assistant",
        hotline,
        remainingMessages: Math.max(0, maxPerSession - (userMsgCount + 1)),
      },
    });
  } catch (error) {
    return next(error);
  }
};

// ==========================================
// ADMIN HANDLERS
// ==========================================
export const adminListAnswers = async (req, res, next) => {
  try {
    const items = await chatbotRepo.listAnswers({ onlyActive: false });
    return res.json({ success: true, data: items });
  } catch (error) {
    return next(error);
  }
};

export const adminCreateAnswer = async (req, res, next) => {
  try {
    const { question, keywords, answer, isActive, priority } = req.body || {};
    if (!String(question || "").trim() || !String(answer || "").trim()) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng nhập đầy đủ câu hỏi mẫu và nội dung trả lời.",
      });
    }
    const created = await chatbotRepo.createAnswer(
      { question, keywords, answer, isActive, priority },
      req.user?.id || null,
    );
    return res.status(201).json({ success: true, data: created });
  } catch (error) {
    return next(error);
  }
};

export const adminUpdateAnswer = async (req, res, next) => {
  try {
    const updated = await chatbotRepo.updateAnswer(
      req.params.id,
      req.body || {},
      req.user?.id || null,
    );
    if (!updated) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy câu trả lời.",
      });
    }
    return res.json({ success: true, data: updated });
  } catch (error) {
    return next(error);
  }
};

export const adminDeleteAnswer = async (req, res, next) => {
  try {
    const deleted = await chatbotRepo.deleteAnswer(req.params.id);
    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy câu trả lời.",
      });
    }
    return res.json({ success: true, message: "Đã xóa câu trả lời thành công." });
  } catch (error) {
    return next(error);
  }
};

export const adminListConversations = async (req, res, next) => {
  try {
    const source = typeof req.query.source === "string" ? req.query.source.trim() : "";
    const onlyUnanswered = req.query.unanswered === "1" || req.query.unanswered === "true";
    const limit = Number.parseInt(req.query.limit, 10) || 50;
    const items = await chatbotRepo.listConversations({ source, onlyUnanswered, limit });
    return res.json({ success: true, data: items });
  } catch (error) {
    return next(error);
  }
};

export const adminGetConversation = async (req, res, next) => {
  try {
    const conv = await chatbotRepo.getConversationWithMessages(req.params.id);
    if (!conv) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy cuộc hội thoại.",
      });
    }
    return res.json({ success: true, data: conv });
  } catch (error) {
    return next(error);
  }
};

export const adminFlagMessageUnanswered = async (req, res, next) => {
  try {
    const isUnanswered = req.body?.isUnanswered !== false;
    const updated = await chatbotRepo.flagMessageUnanswered(
      req.params.id,
      req.params.messageId,
      isUnanswered,
    );
    if (!updated) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy tin nhắn.",
      });
    }
    return res.json({ success: true, data: updated });
  } catch (error) {
    return next(error);
  }
};

export const adminPromoteConversation = async (req, res, next) => {
  try {
    const conv = await chatbotRepo.getConversationWithMessages(req.params.id);
    if (!conv) {
      return res.status(404).json({
        success: false,
        message: "Không tìm thấy cuộc hội thoại.",
      });
    }
    const { messageId, question, keywords, answer, priority, isActive } = req.body || {};
    let resolvedQuestion = String(question || "").trim();
    if (!resolvedQuestion && messageId) {
      const targetMsg = conv.messages.find((m) => m.id === String(messageId));
      if (targetMsg) {
        if (targetMsg.role === "user") {
          resolvedQuestion = targetMsg.content;
        } else {
          const idx = conv.messages.indexOf(targetMsg);
          const prevUser = conv.messages
            .slice(0, idx)
            .reverse()
            .find((m) => m.role === "user");
          if (prevUser) resolvedQuestion = prevUser.content;
        }
      }
    }
    if (!resolvedQuestion) {
      const firstUser = conv.messages.find((m) => m.role === "user");
      resolvedQuestion = firstUser?.content || "";
    }
    if (!resolvedQuestion || !String(answer || "").trim()) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng cung cấp câu hỏi mẫu và nội dung trả lời.",
      });
    }

    const created = await chatbotRepo.createAnswer(
      {
        question: resolvedQuestion,
        keywords,
        answer,
        priority: priority ?? 5,
        isActive: isActive !== false,
      },
      req.user?.id || null,
    );

    if (messageId) {
      await chatbotRepo.flagMessageUnanswered(conv.id, messageId, false);
    }

    return res.status(201).json({ success: true, data: created });
  } catch (error) {
    return next(error);
  }
};

export const adminGetSettings = async (req, res, next) => {
  try {
    const settings = await chatbotRepo.getChatbotSettings();
    const effectiveHotline = await resolveHotline(settings);
    return res.json({
      success: true,
      data: {
        ...settings,
        effectiveHotline,
      },
    });
  } catch (error) {
    return next(error);
  }
};

export const adminUpdateSettings = async (req, res, next) => {
  try {
    const updated = await chatbotRepo.updateChatbotSettings(req.body || {});
    const effectiveHotline = await resolveHotline(updated);
    return res.json({
      success: true,
      data: {
        ...updated,
        effectiveHotline,
      },
    });
  } catch (error) {
    return next(error);
  }
};
