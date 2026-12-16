import React, { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bot, MessageCircle, Minus, PhoneCall, Send, Sparkles, UserCheck, X } from "lucide-react";
import { fetchChatConfig, sendChatMessage } from "../lib/api";
import "./ChatWidget.css";

const SESSION_ID_KEY = "cinevite_chat_session_id";
const MESSAGES_KEY = "cinevite_chat_messages";
const MAX_LOCAL_LENGTH = 500;

const DEFAULT_CONFIG = {
  enabled: true,
  displayName: "Trợ lý CineVite",
  greeting:
    "Xin chào! Mình là trợ lý tự động của CineVite. Bạn cần tìm lịch chiếu, combo bắp nước hay chính sách hủy vé?",
  maxMessagesPerSession: 20,
  hotline: "",
  suggestions: [
    "Cách hủy vé đã đặt như thế nào?",
    "Chính sách hoàn tiền khi hủy vé?",
    "Rạp mở cửa từ mấy giờ?",
    "Phương thức thanh toán hỗ trợ?",
  ],
};

const ROUTE_LINK_LABELS = {
  "/movies": "Danh sách phim",
  "/theaters": "Hệ thống rạp",
  "/lookup": "Tra cứu vé",
  "/account": "Tài khoản & Hủy vé",
  "/checkout": "Thanh toán",
};

const getOrCreateSessionId = () => {
  try {
    let existing = sessionStorage.getItem(SESSION_ID_KEY);
    if (!existing) {
      existing = `cv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem(SESSION_ID_KEY, existing);
    }
    return existing;
  } catch {
    return `cv_${Date.now().toString(36)}`;
  }
};

const loadStoredMessages = () => {
  try {
    const raw = sessionStorage.getItem(MESSAGES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const saveStoredMessages = (messages) => {
  try {
    const sanitized = messages.slice(-40).map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      source: m.source,
      authorType: m.authorType,
      createdAt: m.createdAt,
    }));
    sessionStorage.setItem(MESSAGES_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore storage quota errors
  }
};

const renderMessageContent = (content) => {
  const regex = /(\/(?:movies|theaters|lookup|account|checkout))/g;
  const parts = String(content || "").split(regex);
  return parts.map((part, idx) => {
    if (ROUTE_LINK_LABELS[part]) {
      return (
        <Link key={`${part}-${idx}`} to={part} className="cb-inline-link">
          {ROUTE_LINK_LABELS[part]}
        </Link>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
};

const ChatWidget = () => {
  const location = useLocation();
  const titleId = useId();
  const inputId = useId();
  const toggleBtnRef = useRef(null);
  const inputRef = useRef(null);
  const endRef = useRef(null);

  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [messages, setMessages] = useState(() => loadStoredMessages());
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const [unreadCount, setUnreadCount] = useState(0);
  const [sessionId] = useState(() => getOrCreateSessionId());

  const isRaised = location.pathname.startsWith("/checkout") || location.pathname.startsWith("/book/");

  useEffect(() => {
    let active = true;
    fetchChatConfig()
      .then((data) => {
        if (active && data && typeof data === "object" && "enabled" in data) {
          setConfig({ ...DEFAULT_CONFIG, ...data });
        }
      })
      .catch(() => {
        // Keep defaults gracefully if config endpoint unavailable
      })
      .finally(() => {
        if (active) setConfigLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    saveStoredMessages(messages);
  }, [messages]);

  useEffect(() => {
    if (isOpen && !isMinimized) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
      inputRef.current?.focus();
    }
  }, [isOpen, isMinimized, messages.length, isSending]);

  const openWidget = () => {
    setIsOpen(true);
    setIsMinimized(false);
    setUnreadCount(0);
  };

  const closeWidget = () => {
    setIsOpen(false);
    setIsMinimized(false);
    window.requestAnimationFrame(() => {
      toggleBtnRef.current?.focus();
    });
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setIsOpen(false);
        setIsMinimized(false);
        window.requestAnimationFrame(() => {
          toggleBtnRef.current?.focus();
        });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  const handleSend = async (rawText) => {
    const text = String(rawText ?? input).trim();
    if (!text || isSending) return;
    if (text.length > MAX_LOCAL_LENGTH) {
      setError(`Tin nhắn tối đa ${MAX_LOCAL_LENGTH} ký tự.`);
      return;
    }

    setError("");
    const userMsg = {
      id: `local_u_${Date.now()}`,
      role: "user",
      content: text,
      source: "user",
      authorType: "user",
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setIsSending(true);

    try {
      const res = await sendChatMessage({ sessionId, message: text });
      const replyMsg = {
        id: res?.message?.id || `local_a_${Date.now()}`,
        role: res?.authorType === "staff" ? "staff" : "assistant",
        content: res?.reply || "Mình chưa có câu trả lời phù hợp lúc này.",
        source: res?.source || "answer",
        authorType: res?.authorType || "assistant",
        createdAt: res?.message?.createdAt || new Date().toISOString(),
      };
      setMessages((prev) => [...prev, replyMsg]);
      if (res?.hotline && res.hotline !== config.hotline) {
        setConfig((prev) => ({ ...prev, hotline: res.hotline }));
      }
      if (!isOpen || isMinimized) {
        setUnreadCount((c) => c + 1);
      }
    } catch (err) {
      const hotlineHint = config.hotline
        ? ` Bạn có thể liên hệ hotline ${config.hotline} để được nhân viên hỗ trợ.`
        : "";
      setError((err?.message || "Không thể gửi tin nhắn lúc này.") + hotlineHint);
    } finally {
      setIsSending(false);
    }
  };

  const onSubmit = (e) => {
    e.preventDefault();
    handleSend(input);
  };

  if (configLoaded && !config.enabled) {
    return null;
  }

  return (
    <div className={`cb-root${isRaised ? " cb-root--raised" : ""}`}>
      {!isOpen ? (
        <div className="cb-fab-wrap">
          <span className="cb-tooltip" role="tooltip">
            Hỏi {config.displayName}
          </span>
          <button
            ref={toggleBtnRef}
            type="button"
            className="cb-fab"
            onClick={openWidget}
            aria-label={`Mở ${config.displayName}`}
            aria-expanded={false}
          >
            <MessageCircle size={26} />
            {unreadCount > 0 && (
              <span className="cb-fab-badge" aria-label={`${unreadCount} tin nhắn mới`}>
                {unreadCount}
              </span>
            )}
          </button>
        </div>
      ) : (
        <section
          className={`cb-panel${isMinimized ? " cb-panel--minimized" : ""}`}
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
        >
          <header className="cb-header">
            <div className="cb-header-info">
              <span className="cb-avatar" aria-hidden="true">
                <Sparkles size={19} />
              </span>
              <div>
                <h2 id={titleId} className="cb-title">
                  {config.displayName}
                </h2>
                <span className="cb-subtitle">
                  <span className="cb-status-dot" aria-hidden="true" />
                  Trợ lý tự động CineVite
                </span>
              </div>
            </div>
            <div className="cb-header-actions">
              <button
                type="button"
                className="cb-icon-btn"
                onClick={() => setIsMinimized((prev) => !prev)}
                aria-label={isMinimized ? "Mở rộng khung chat" : "Thu nhỏ khung chat"}
                title={isMinimized ? "Mở rộng" : "Thu nhỏ"}
              >
                <Minus size={18} />
              </button>
              <button
                type="button"
                className="cb-icon-btn"
                onClick={closeWidget}
                aria-label="Đóng khung chat"
                title="Đóng (Esc)"
              >
                <X size={18} />
              </button>
            </div>
          </header>

          {!isMinimized && (
            <>
              <div className="cb-messages" role="log" aria-live="polite" aria-relevant="additions">
                <div className="cb-greeting">{config.greeting}</div>

                {messages.length === 0 && (
                  <div className="cb-suggestions" aria-label="Câu hỏi gợi ý">
                    {(config.suggestions || DEFAULT_CONFIG.suggestions).slice(0, 4).map((q) => (
                      <button
                        key={q}
                        type="button"
                        className="cb-chip"
                        onClick={() => handleSend(q)}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}

                {messages.map((msg) => {
                  const isUser = msg.role === "user";
                  const isStaff = msg.role === "staff" || msg.authorType === "staff";
                  const isAi = msg.source === "ai";
                  return (
                    <div
                      key={msg.id}
                      className={`cb-msg ${isUser ? "cb-msg--user" : isStaff ? "cb-msg--staff" : "cb-msg--assistant"}`}
                    >
                      {!isUser && (
                        <div className="cb-msg-meta">
                          <span
                            className={`cb-role-tag${isStaff ? " cb-role-tag--staff" : isAi ? " cb-role-tag--ai" : ""}`}
                          >
                            {isStaff ? <UserCheck size={11} /> : <Bot size={11} />}
                            {isStaff
                              ? "Nhân viên"
                              : isAi
                                ? "Trợ lý tự động (AI)"
                                : "Trợ lý tự động"}
                          </span>
                        </div>
                      )}
                      <div className="cb-bubble">
                        {isUser ? msg.content : renderMessageContent(msg.content)}
                      </div>
                    </div>
                  );
                })}

                {isSending && (
                  <div className="cb-msg cb-msg--assistant" aria-label="Trợ lý đang trả lời">
                    <div className="cb-msg-meta">
                      <span className="cb-role-tag">
                        <Bot size={11} /> Đang trả lời...
                      </span>
                    </div>
                    <div className="cb-typing" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </div>
                  </div>
                )}
                <div ref={endRef} />
              </div>

              {error && (
                <div className="cb-error-banner" role="alert">
                  {error}
                </div>
              )}

              {config.hotline && (
                <div className="cb-hotline-bar">
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
                    <PhoneCall size={13} /> Cần gặp nhân viên? Hotline:{" "}
                    <strong>{config.hotline}</strong>
                  </span>
                </div>
              )}

              <form className="cb-composer" onSubmit={onSubmit}>
                <label htmlFor={inputId} className="sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>
                  Nhập câu hỏi cho {config.displayName}
                </label>
                <input
                  id={inputId}
                  ref={inputRef}
                  type="text"
                  className="cb-input"
                  value={input}
                  maxLength={MAX_LOCAL_LENGTH}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Nhập câu hỏi của bạn..."
                  disabled={isSending}
                  autoComplete="off"
                />
                <button
                  type="submit"
                  className="cb-send-btn"
                  disabled={isSending || !input.trim()}
                  aria-label="Gửi tin nhắn"
                >
                  <Send size={18} />
                </button>
              </form>
            </>
          )}
        </section>
      )}
    </div>
  );
};

export default ChatWidget;
