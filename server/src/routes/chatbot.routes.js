import { Router } from "express";
import rateLimit from "express-rate-limit";
import { optionalAuth } from "../middleware/auth.middleware.js";
import { getPublicChatConfig, postChatMessage } from "../controllers/chatbot.controller.js";

const router = Router();

const ipLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: "Bạn gửi tin nhắn quá nhanh. Vui lòng thử lại sau ít phút.",
  },
});

const sessionLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const sid = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
    return sid ? `chat_sess:${sid}` : `chat_ip:${req.ip}`;
  },
  message: {
    success: false,
    message: "Phiên chat gửi quá nhiều yêu cầu. Vui lòng chờ giây lát.",
  },
});

router.get("/config", getPublicChatConfig);
router.post("/messages", optionalAuth, ipLimiter, sessionLimiter, postChatMessage);

export default router;
