import {
  getStoredMovies,
  getStoredShowtimes,
  addStoredBooking,
  getStoredTheaters,
} from "../data/mockData.js";

const API_URL = (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_URL) || "/api";

const STRICT_BACKEND_PREFIXES = [
  "/auth/",
  "/admin/",
  "/bookings/",
  "/payments/",
  "/promotions/",
];

const isStrictBackendPath = (path) =>
  STRICT_BACKEND_PREFIXES.some((prefix) => path.startsWith(prefix));

export const apiRequest = async (path, options = {}) => {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      credentials: "include",
    });
  } catch {
    if (isStrictBackendPath(path) || (typeof import.meta !== "undefined" && import.meta.env?.PROD)) {
      throw new Error("Không thể kết nối tới máy chủ. Vui lòng thử lại sau.");
    }
    return handleMockApi(path, options);
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errorMsg =
      payload.details && payload.details.length
        ? payload.details.join(", ")
        : payload.message || "Yêu cầu thất bại";
    const err = new Error(errorMsg);
    err.status = response.status;
    throw err;
  }

  return payload.data;
};

const handleMockApi = (path, options = {}) => {
  const method = (options.method || "GET").toUpperCase();
  const body = options.body ? JSON.parse(options.body) : {};

  if (path === "/movies" || path.startsWith("/movies?")) {
    return { items: getStoredMovies() };
  }

  if (path === "/theaters") {
    return getStoredTheaters();
  }

  if (path === "/showtimes" || path.startsWith("/showtimes?")) {
    return getStoredShowtimes();
  }

  if (path === "/combos") {
    return [
      { id: "cb1", name: "Combo Bắp Rang & Nước Ngọt", price: 65000, description: "1 Bắp ngọt lớn + 1 Coca 32oz" },
      { id: "cb2", name: "Couple Combo Siêu Tiết Kiệm", price: 99000, description: "1 Bắp phô mai lớn + 2 Coca 32oz" },
    ];
  }

  if (path === "/bookings/client-complete" && method === "POST") {
    const code = "CV" + Math.random().toString(36).substring(2, 8).toUpperCase();
    const newBooking = {
      _id: "BK_" + Date.now(),
      bookingCode: code,
      movie: body.booking?.movie || { title: "Mai" },
      date: body.booking?.date || new Date().toISOString().split("T")[0],
      time: body.booking?.time || "19:00",
      showtimeId: body.booking?.showtimeId,
      theaterName: body.booking?.theaterName || "CineVite Landmark",
      seats: body.booking?.selectedSeats || [],
      totalAmount: body.booking?.totalPrice || 0,
      discount: body.booking?.discount || 0,
      finalAmount: body.booking?.finalAmount || body.booking?.totalPrice || 0,
      status: "pending",
      customerName: body.customer?.name || "Khách hàng",
      customerEmail: body.customer?.email || "khachhang@cinevite.demo",
      customerPhone: body.customer?.phone || "0900000000",
      createdAt: new Date().toISOString(),
    };
    addStoredBooking(newBooking);
    return newBooking;
  }

  return { items: [] };
};

export const login = async (identifier, password) => {
  const data = await apiRequest("/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier, password }),
  });
  localStorage.setItem("currentUser", JSON.stringify(data.user));
  window.dispatchEvent(new Event("authChange"));
  return data.user;
};

export const register = async (name, email, password, phone) => {
  const data = await apiRequest("/auth/register", {
    method: "POST",
    body: JSON.stringify({ name, email, password, phone }),
  });
  localStorage.setItem("currentUser", JSON.stringify(data.user));
  window.dispatchEvent(new Event("authChange"));
  return data.user;
};

export const forgotPassword = async (email) => {
  const data = await apiRequest("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
  return data?.message || "Nếu email tồn tại trong hệ thống, hướng dẫn đặt lại mật khẩu đã được gửi.";
};

export const resetPassword = async (token, password) => {
  return apiRequest("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, password }),
  });
};

export const logout = async () => {
  try {
    await apiRequest("/auth/logout", { method: "POST" });
  } catch {
    // ignore network error on logout
  }
  localStorage.removeItem("cinevite_access_token");
  localStorage.removeItem("cinevite_admin_access_token");
  localStorage.removeItem("currentUser");
  window.dispatchEvent(new Event("authChange"));
};

export const fetchMovies = async () => {
  const data = await apiRequest("/movies");
  return Array.isArray(data) ? data : data?.items || [];
};

export const fetchMovieById = async (id) => apiRequest(`/movies/${encodeURIComponent(id)}`);

export const fetchTheaters = async () => apiRequest("/theaters");

export const fetchFutureShowtimes = async (movieId) => {
  const query = movieId ? `?movieId=${encodeURIComponent(movieId)}` : "";
  return apiRequest(`/showtimes${query}`);
};

export const fetchCombos = async () => apiRequest("/combos");

export const fetchShowtimeSeats = async (showtimeId) =>
  apiRequest(`/bookings/showtimes/${encodeURIComponent(showtimeId)}/seats`);

export const holdShowtimeSeats = async ({ showtimeId, seatIds, holdToken }) =>
  apiRequest("/bookings/hold-seats", {
    method: "POST",
    body: JSON.stringify({ showtimeId, seatIds, holdToken }),
  });

export const validatePromotion = async (code, orderAmount, email = "") => {
  return apiRequest("/promotions/validate", {
    method: "POST",
    body: JSON.stringify({ code, orderAmount, email }),
  });
};

export const createSandboxPayment = async (bookingCode, provider) =>
  apiRequest("/payments/sandbox/create", {
    method: "POST",
    body: JSON.stringify({ bookingCode, provider }),
  });

export const confirmSandboxPaymentIpn = async ({ bookingCode, paymentRef, provider, resultCode, signature }) =>
  apiRequest("/payments/sandbox/ipn", {
    method: "POST",
    body: JSON.stringify({ bookingCode, paymentRef, provider, resultCode, signature }),
  });

export const checkInTicket = async ({ qrToken, bookingCode, showtimeId }) =>
  apiRequest("/bookings/check-in", {
    method: "POST",
    body: JSON.stringify({ qrToken, bookingCode, showtimeId }),
  });

export const fetchMyBookings = async () => apiRequest("/bookings/my");

export const cancelUserBooking = async (bookingIdOrCode, reason = "") =>
  apiRequest(`/bookings/${encodeURIComponent(bookingIdOrCode)}/cancel`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });

export const lookupGuestBooking = async (code, contact) => {
  const cleanCode = (code || "").trim().toUpperCase().replace(/^#/, "");
  const cleanContact = (contact || "").trim();

  if (!cleanCode || !cleanContact) {
    throw new Error("Vui lòng nhập đầy đủ Mã vé và Email hoặc Số điện thoại.");
  }

  const params = new URLSearchParams({ code: cleanCode, contact: cleanContact });
  return apiRequest(`/bookings/lookup?${params.toString()}`);
};

export const claimGuestBooking = async (code) => {
  return apiRequest("/bookings/claim", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
};

export const adminApiRequest = async (path, options = {}) => {
  const normalizedPath = path.startsWith("/admin") || path.startsWith("/auth") || path.startsWith("/bookings")
    ? path
    : `/admin${path}`;
  return apiRequest(normalizedPath, options);
};

export const adminLogin = async (identifier, password) => {
  const user = await login(identifier, password);
  if (!["admin", "superadmin"].includes(user?.role)) {
    await logout();
    const err = new Error("Tài khoản không có quyền quản trị");
    err.status = 403;
    throw err;
  }
  return user;
};

export const adminLogout = async () => {
  await logout();
};

export const fetchChatConfig = async () => apiRequest("/chat/config");

export const sendChatMessage = async ({ sessionId, message }) =>
  apiRequest("/chat/messages", {
    method: "POST",
    body: JSON.stringify({ sessionId, message }),
  });
