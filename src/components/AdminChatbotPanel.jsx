import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Edit3,
  MessageSquare,
  Plus,
  RefreshCw,
  Save,
  Settings,
  Trash2,
} from "lucide-react";
import { adminApiRequest as apiRequest } from "../lib/api";
import "./AdminChatbotPanel.css";

const EMPTY_ANSWER_FORM = {
  id: null,
  question: "",
  keywordsText: "",
  answer: "",
  priority: 5,
  isActive: true,
};

const SOURCE_LABELS = {
  answer: "Soạn sẵn",
  ai: "AI",
  error: "Lỗi AI",
  system: "Hệ thống",
  user: "Khách",
  staff: "Nhân viên",
};

const parseKeywordsInput = (raw) =>
  String(raw || "")
    .split(/[,;\n]+/)
    .map((k) => k.trim())
    .filter(Boolean);

const AdminChatbotPanel = ({ onMessage }) => {
  const [activeTab, setActiveTab] = useState("answers");
  const [loading, setLoading] = useState(false);

  // Answers state
  const [answers, setAnswers] = useState([]);
  const [form, setForm] = useState(EMPTY_ANSWER_FORM);
  const [promoteContext, setPromoteContext] = useState(null); // { conversationId, messageId }

  // Conversations state
  const [conversations, setConversations] = useState([]);
  const [sourceFilter, setSourceFilter] = useState("");
  const [onlyUnanswered, setOnlyUnanswered] = useState(false);
  const [selectedConv, setSelectedConv] = useState(null);

  // Settings state
  const [settings, setSettings] = useState({
    enabled: true,
    displayName: "Trợ lý CineVite",
    greeting: "",
    maxMessagesPerSession: 20,
    hotline: "",
    aiEnabled: true,
    effectiveHotline: "",
  });

  const notify = (text) => {
    if (typeof onMessage === "function") onMessage(text);
  };

  const loadAnswers = async () => {
    const data = await apiRequest("/admin/chatbot/answers");
    setAnswers(Array.isArray(data) ? data : []);
  };

  const loadConversations = async () => {
    const params = new URLSearchParams();
    if (sourceFilter) params.set("source", sourceFilter);
    if (onlyUnanswered) params.set("unanswered", "1");
    const query = params.toString() ? `?${params.toString()}` : "";
    const data = await apiRequest(`/admin/chatbot/conversations${query}`);
    setConversations(Array.isArray(data) ? data : []);
  };

  const loadSettings = async () => {
    const data = await apiRequest("/admin/chatbot/settings");
    if (data && typeof data === "object") {
      setSettings((prev) => ({ ...prev, ...data }));
    }
  };

  const refreshAll = async () => {
    setLoading(true);
    try {
      await Promise.all([loadAnswers(), loadConversations(), loadSettings()]);
    } catch (err) {
      notify(err.message || "Không thể tải dữ liệu trợ lý AI");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshAll();
  }, []);

  useEffect(() => {
    if (activeTab === "conversations") {
      loadConversations().catch((err) => notify(err.message));
    }
  }, [sourceFilter, onlyUnanswered]);

  const handleSaveAnswer = async (e) => {
    e.preventDefault();
    const keywords = parseKeywordsInput(form.keywordsText);
    const payload = {
      question: form.question.trim(),
      keywords,
      answer: form.answer.trim(),
      priority: Number(form.priority || 0),
      isActive: Boolean(form.isActive),
    };

    try {
      if (promoteContext) {
        await apiRequest(`/admin/chatbot/conversations/${promoteContext.conversationId}/promote`, {
          method: "POST",
          body: JSON.stringify({
            ...payload,
            messageId: promoteContext.messageId,
          }),
        });
        notify("Đã chuyển câu hỏi vào kho câu trả lời soạn sẵn.");
      } else if (form.id) {
        await apiRequest(`/admin/chatbot/answers/${form.id}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        notify("Đã cập nhật câu trả lời.");
      } else {
        await apiRequest("/admin/chatbot/answers", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        notify("Đã thêm câu trả lời mới vào kho.");
      }
      setForm(EMPTY_ANSWER_FORM);
      setPromoteContext(null);
      await loadAnswers();
      if (promoteContext) {
        await loadConversations();
        if (selectedConv?.id === promoteContext.conversationId) {
          await openConversation(promoteContext.conversationId);
        }
      }
    } catch (err) {
      notify(err.message || "Không thể lưu câu trả lời.");
    }
  };

  const handleEditAnswer = (item) => {
    setPromoteContext(null);
    setForm({
      id: item.id,
      question: item.question || "",
      keywordsText: Array.isArray(item.keywords) ? item.keywords.join(", ") : "",
      answer: item.answer || "",
      priority: Number(item.priority || 0),
      isActive: item.isActive !== false,
    });
    setActiveTab("answers");
  };

  const handleToggleActive = async (item) => {
    try {
      await apiRequest(`/admin/chatbot/answers/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      await loadAnswers();
    } catch (err) {
      notify(err.message);
    }
  };

  const handleDeleteAnswer = async (id) => {
    if (!window.confirm("Bạn chắc chắn muốn xóa câu trả lời này?")) return;
    try {
      await apiRequest(`/admin/chatbot/answers/${id}`, { method: "DELETE" });
      notify("Đã xóa câu trả lời.");
      await loadAnswers();
    } catch (err) {
      notify(err.message);
    }
  };

  const openConversation = async (id) => {
    try {
      const data = await apiRequest(`/admin/chatbot/conversations/${id}`);
      setSelectedConv(data);
    } catch (err) {
      notify(err.message);
    }
  };

  const handleFlagUnanswered = async (convId, messageId, nextValue) => {
    try {
      await apiRequest(`/admin/chatbot/conversations/${convId}/messages/${messageId}/flag`, {
        method: "PATCH",
        body: JSON.stringify({ isUnanswered: nextValue }),
      });
      await openConversation(convId);
      await loadConversations();
    } catch (err) {
      notify(err.message);
    }
  };

  const handlePromoteToLibrary = (conv, msg, idx) => {
    const questionText =
      msg.role === "user"
        ? msg.content
        : conv.messages
            .slice(0, idx)
            .reverse()
            .find((m) => m.role === "user")?.content || "";
    setPromoteContext({ conversationId: conv.id, messageId: msg.id });
    setForm({
      id: null,
      question: questionText,
      keywordsText: questionText
        .split(/\s+/)
        .slice(0, 3)
        .join(" "),
      answer: "",
      priority: 5,
      isActive: true,
    });
    setActiveTab("answers");
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      const updated = await apiRequest("/admin/chatbot/settings", {
        method: "PATCH",
        body: JSON.stringify({
          enabled: Boolean(settings.enabled),
          displayName: settings.displayName,
          greeting: settings.greeting,
          maxMessagesPerSession: Number(settings.maxMessagesPerSession || 20),
          hotline: settings.hotline,
          aiEnabled: Boolean(settings.aiEnabled),
        }),
      });
      setSettings((prev) => ({ ...prev, ...updated }));
      notify("Đã lưu cấu hình Trợ lý AI.");
    } catch (err) {
      notify(err.message || "Không thể lưu cấu hình.");
    }
  };

  return (
    <section className="admin-content admin-cb">
      <div className="admin-cb-tabs" role="tablist" aria-label="Quản lý Trợ lý AI">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "answers"}
          className={`admin-cb-tab${activeTab === "answers" ? " active" : ""}`}
          onClick={() => setActiveTab("answers")}
        >
          <Bot size={16} /> Kho câu trả lời ({answers.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "conversations"}
          className={`admin-cb-tab${activeTab === "conversations" ? " active" : ""}`}
          onClick={() => setActiveTab("conversations")}
        >
          <MessageSquare size={16} /> Hội thoại ({conversations.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "settings"}
          className={`admin-cb-tab${activeTab === "settings" ? " active" : ""}`}
          onClick={() => setActiveTab("settings")}
        >
          <Settings size={16} /> Cấu hình
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          style={{ marginLeft: "auto", minHeight: 40, padding: "0.4rem 0.8rem" }}
          onClick={refreshAll}
          disabled={loading}
        >
          <RefreshCw size={15} /> Làm mới
        </button>
      </div>

      {/* TAB 1: KHO CÂU TRẢ LỜI */}
      {activeTab === "answers" && (
        <div className="admin-cb-grid">
          <div className="admin-cb-card">
            <h3>
              <Plus size={18} />{" "}
              {promoteContext
                ? "Thêm câu hỏi từ hội thoại vào kho"
                : form.id
                  ? "Chỉnh sửa câu trả lời"
                  : "Thêm câu trả lời mới"}
            </h3>
            <form className="admin-cb-form" onSubmit={handleSaveAnswer}>
              <div className="admin-cb-field">
                <label htmlFor="cb-question">Câu hỏi mẫu</label>
                <input
                  id="cb-question"
                  type="text"
                  required
                  value={form.question}
                  onChange={(e) => setForm({ ...form, question: e.target.value })}
                  placeholder="Ví dụ: Cách hủy vé đã đặt như thế nào?"
                />
              </div>

              <div className="admin-cb-field">
                <label htmlFor="cb-keywords">Từ khóa (cách nhau bằng dấu phẩy)</label>
                <input
                  id="cb-keywords"
                  type="text"
                  required
                  value={form.keywordsText}
                  onChange={(e) => setForm({ ...form, keywordsText: e.target.value })}
                  placeholder="Ví dụ: hủy, vé"
                />
                <small>Khớp khi tất cả từ khóa đều xuất hiện trong câu hỏi (không phân biệt dấu).</small>
              </div>

              <div className="admin-cb-field">
                <label htmlFor="cb-answer">Nội dung trả lời</label>
                <textarea
                  id="cb-answer"
                  required
                  value={form.answer}
                  onChange={(e) => setForm({ ...form, answer: e.target.value })}
                  placeholder="Nhập câu trả lời chính xác cho khách hàng..."
                />
              </div>

              <div className="admin-cb-row-inline">
                <div className="admin-cb-field" style={{ width: 140 }}>
                  <label htmlFor="cb-priority">Độ ưu tiên</label>
                  <input
                    id="cb-priority"
                    type="number"
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value })}
                  />
                </div>
                <label className="admin-cb-check" style={{ marginTop: 18 }}>
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  />
                  Đang hoạt động
                </label>
              </div>

              <div className="admin-cb-actions">
                <button type="submit" className="btn btn-primary">
                  <Save size={15} /> {form.id ? "Lưu cập nhật" : "Thêm vào kho"}
                </button>
                {(form.id || promoteContext) && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setForm(EMPTY_ANSWER_FORM);
                      setPromoteContext(null);
                    }}
                  >
                    Hủy
                  </button>
                )}
              </div>
            </form>
          </div>

          <div className="admin-cb-card">
            <h3>Danh sách câu trả lời soạn sẵn</h3>
            <div className="admin-cb-list">
              {answers.length === 0 && (
                <p className="admin-cb-empty">Chưa có câu trả lời soạn sẵn nào.</p>
              )}
              {answers.map((item) => (
                <div className="admin-cb-item" key={item.id}>
                  <div className="admin-cb-item-head">
                    <strong>{item.question}</strong>
                    <div className="admin-cb-tags">
                      <span className="admin-cb-tag">Ưu tiên: {item.priority}</span>
                      <span className={`admin-cb-tag${item.isActive ? " admin-cb-tag--active" : ""}`}>
                        {item.isActive ? "Đang bật" : "Đang tắt"}
                      </span>
                    </div>
                  </div>
                  <div className="admin-cb-tags">
                    {(item.keywords || []).map((kw) => (
                      <span className="admin-cb-tag admin-cb-tag--ai" key={kw}>
                        #{kw}
                      </span>
                    ))}
                  </div>
                  <p style={{ fontSize: "0.88rem", whiteSpace: "pre-wrap" }}>{item.answer}</p>
                  <div className="admin-cb-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => handleEditAnswer(item)}
                    >
                      <Edit3 size={14} /> Sửa
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => handleToggleActive(item)}
                    >
                      {item.isActive ? "Tắt" : "Bật"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => handleDeleteAnswer(item.id)}
                    >
                      <Trash2 size={14} /> Xóa
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: HỘI THOẠI */}
      {activeTab === "conversations" && (
        <div className="admin-cb-grid">
          <div className="admin-cb-card">
            <h3>Hội thoại gần đây</h3>
            <div className="admin-cb-row-inline" style={{ marginBottom: "0.9rem" }}>
              <div className="admin-cb-field" style={{ flex: 1, minWidth: 150 }}>
                <label htmlFor="cb-filter-source">Lọc theo nguồn trả lời</label>
                <select
                  id="cb-filter-source"
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                >
                  <option value="">Tất cả nguồn</option>
                  <option value="answer">Soạn sẵn</option>
                  <option value="ai">AI</option>
                  <option value="error">Lỗi AI</option>
                  <option value="system">Hệ thống</option>
                </select>
              </div>
              <label className="admin-cb-check" style={{ marginTop: 18 }}>
                <input
                  type="checkbox"
                  checked={onlyUnanswered}
                  onChange={(e) => setOnlyUnanswered(e.target.checked)}
                />
                Chỉ câu chưa trả lời được
              </label>
            </div>

            <div className="admin-cb-list">
              {conversations.length === 0 && (
                <p className="admin-cb-empty">Chưa có cuộc hội thoại nào phù hợp bộ lọc.</p>
              )}
              {conversations.map((conv) => (
                <button
                  type="button"
                  key={conv.id}
                  onClick={() => openConversation(conv.id)}
                  className={`admin-cb-item${selectedConv?.id === conv.id ? " admin-cb-item--selected" : ""}`}
                  style={{ textAlign: "left", cursor: "pointer", width: "100%" }}
                >
                  <div className="admin-cb-item-head">
                    <strong>{conv.preview || "(Phiên trống)"}</strong>
                    {conv.hasUnanswered && (
                      <span className="admin-cb-tag admin-cb-tag--warn">
                        <AlertTriangle size={11} /> Cần bổ sung
                      </span>
                    )}
                  </div>
                  <div className="admin-cb-tags">
                    <span className="admin-cb-tag">{conv.messageCount} tin nhắn</span>
                    {conv.lastSource && (
                      <span className="admin-cb-tag admin-cb-tag--ai">
                        {SOURCE_LABELS[conv.lastSource] || conv.lastSource}
                      </span>
                    )}
                    <span className="admin-cb-tag">
                      {conv.updatedAt ? new Date(conv.updatedAt).toLocaleString("vi-VN") : ""}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="admin-cb-card">
            <h3>Chi tiết hội thoại</h3>
            {!selectedConv ? (
              <p className="admin-cb-empty">Chọn một cuộc hội thoại ở bên trái để xem chi tiết.</p>
            ) : (
              <div className="admin-cb-thread">
                {(selectedConv.messages || []).map((msg, idx) => (
                  <div
                    key={msg.id}
                    className={`admin-cb-bubble${msg.role === "user" ? " admin-cb-bubble--user" : ""}`}
                  >
                    <div className="admin-cb-item-head" style={{ marginBottom: 6 }}>
                      <div className="admin-cb-tags">
                        <span className="admin-cb-tag">
                          {msg.role === "user" ? "Khách hàng" : "Trợ lý"}
                        </span>
                        {msg.role !== "user" && (
                          <span className="admin-cb-tag admin-cb-tag--ai">
                            {SOURCE_LABELS[msg.source] || msg.source}
                          </span>
                        )}
                        {msg.isUnanswered && (
                          <span className="admin-cb-tag admin-cb-tag--warn">Chưa trả lời được</span>
                        )}
                      </div>
                      <small>
                        {msg.createdAt ? new Date(msg.createdAt).toLocaleTimeString("vi-VN") : ""}
                      </small>
                    </div>
                    <p style={{ fontSize: "0.9rem", whiteSpace: "pre-wrap", marginBottom: 8 }}>
                      {msg.content}
                    </p>
                    <div className="admin-cb-actions">
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => handlePromoteToLibrary(selectedConv, msg, idx)}
                      >
                        <Plus size={14} /> Thêm vào kho
                      </button>
                      {msg.role !== "user" && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() =>
                            handleFlagUnanswered(selectedConv.id, msg.id, !msg.isUnanswered)
                          }
                        >
                          <AlertTriangle size={14} />{" "}
                          {msg.isUnanswered ? "Bỏ đánh dấu" : "Đánh dấu chưa trả lời được"}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: CẤU HÌNH */}
      {activeTab === "settings" && (
        <div className="admin-cb-card" style={{ maxWidth: 680 }}>
          <h3>Cấu hình Trợ lý AI</h3>
          <form className="admin-cb-form" onSubmit={handleSaveSettings}>
            <div className="admin-cb-row-inline">
              <label className="admin-cb-check">
                <input
                  type="checkbox"
                  checked={Boolean(settings.enabled)}
                  onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })}
                />
                Bật chatbot trên website khách hàng
              </label>
              <label className="admin-cb-check">
                <input
                  type="checkbox"
                  checked={Boolean(settings.aiEnabled)}
                  onChange={(e) => setSettings({ ...settings, aiEnabled: e.target.checked })}
                />
                Bật lớp AI tự động (khi không khớp kho câu trả lời)
              </label>
            </div>

            <div className="admin-cb-field">
              <label htmlFor="cb-set-name">Tên hiển thị</label>
              <input
                id="cb-set-name"
                type="text"
                value={settings.displayName || ""}
                onChange={(e) => setSettings({ ...settings, displayName: e.target.value })}
              />
            </div>

            <div className="admin-cb-field">
              <label htmlFor="cb-set-greeting">Lời chào mặc định</label>
              <textarea
                id="cb-set-greeting"
                value={settings.greeting || ""}
                onChange={(e) => setSettings({ ...settings, greeting: e.target.value })}
              />
            </div>

            <div className="admin-cb-row-inline">
              <div className="admin-cb-field" style={{ flex: 1, minWidth: 180 }}>
                <label htmlFor="cb-set-max">Số tin nhắn tối đa mỗi phiên</label>
                <input
                  id="cb-set-max"
                  type="number"
                  min={1}
                  max={100}
                  value={settings.maxMessagesPerSession || 20}
                  onChange={(e) =>
                    setSettings({ ...settings, maxMessagesPerSession: e.target.value })
                  }
                />
              </div>

              <div className="admin-cb-field" style={{ flex: 1, minWidth: 180 }}>
                <label htmlFor="cb-set-hotline">Hotline hỗ trợ</label>
                <input
                  id="cb-set-hotline"
                  type="text"
                  value={settings.hotline || ""}
                  onChange={(e) => setSettings({ ...settings, hotline: e.target.value })}
                  placeholder="Để trống để lấy từ cài đặt hệ thống"
                />
              </div>
            </div>

            <small style={{ color: "hsl(var(--color-text-secondary))" }}>
              Khóa API AI (ANTHROPIC_API_KEY) và model (ANTHROPIC_MODEL) chỉ cấu hình qua biến môi
              trường server, không lưu vào cơ sở dữ liệu.
            </small>

            <div className="admin-cb-actions">
              <button type="submit" className="btn btn-primary">
                <Save size={15} /> Lưu cấu hình
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
};

export default AdminChatbotPanel;
