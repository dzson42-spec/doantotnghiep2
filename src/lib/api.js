import {
  getStoredMovies,
  getStoredShowtimes,
  addStoredBooking,
  getStoredTheaters,
} from "../data/mockData.js";

const API_URL = (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_URL) || "/api";

const STRICT_BACKEND_PREFIXES = ["/auth/", "/admin/", "/bookings/lookup", "/bookings/admin"];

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
    if (isStrictBackendPath(path)) {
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

  if (path === "/showtimes") {
    return getStoredShowtimes();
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
      theaterName: "CineVite Landmark",
      seats: body.booking?.selectedSeats || [],
      totalAmount: body.booking?.totalPrice || 0,
      discount: body.booking?.discount || 0,
      finalAmount: body.booking?.finalAmount || body.booking?.totalPrice || 0,
      status: body.paymentMethod === "cash" ? "pending" : "paid",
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

export const validatePromotion = async (code, orderAmount) => {
  const upperCode = (code || "").trim().toUpperCase();
  const amt = Number(orderAmount) || 0;

  const samplePromotions = {
    CINEVITE10: { name: "Giảm 10% tổng đơn", discount: Math.round(amt * 0.1) },
    VIP20K: { name: "Giảm 20.000đ cho đơn từ 50k", minOrder: 50000, discount: 20000 },
    CHAOBANMOI: { name: "Ưu đãi bạn mới giảm 30.000đ", minOrder: 80000, discount: 30000 },
  };

  const promo = samplePromotions[upperCode];
  if (promo) {
    if (promo.minOrder && amt < promo.minOrder) {
      throw new Error(`Đơn hàng tối thiểu phải từ ${promo.minOrder.toLocaleString("vi-VN")} đ để áp dụng mã này.`);
    }
    return {
      code: upperCode,
      name: promo.name,
      discount: promo.discount,
      finalAmount: Math.max(0, amt - promo.discount),
    };
  }

  throw new Error("Mã giảm giá không hợp lệ hoặc đã hết hạn.");
};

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
