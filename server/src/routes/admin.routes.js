import { Router } from "express";
import { requireAuth, requireRoles } from "../middleware/auth.middleware.js";
import * as userRepo from "../repositories/user.repository.js";
import * as bookingRepo from "../repositories/booking.repository.js";
import * as catalogRepo from "../repositories/catalog.repository.js";
import * as chatbotController from "../controllers/chatbot.controller.js";

const router = Router();

router.use(requireAuth);
const allowManagerAndAdmin = requireRoles("manager", "admin", "superadmin");
const allowAdminOnly = requireRoles("admin", "superadmin");

// ==========================================
// 1. DASHBOARD & ANALYTICS
// ==========================================
router.get("/dashboard/summary", allowManagerAndAdmin, async (req, res, next) => {
  try {
    const [bookings, usersData, movies, theaters, showtimes] = await Promise.all([
      bookingRepo.listAllBookings(),
      userRepo.listUsers({ page: 1, limit: 1 }),
      catalogRepo.listMovies(),
      catalogRepo.listTheaters(),
      catalogRepo.listShowtimes({ includePast: false }),
    ]);
    const paid = bookings.filter((b) => ["paid", "confirmed", "used"].includes(b.status));
    const revenue = paid.reduce((sum, b) => sum + Number(b.finalAmount || b.final_amount || 0), 0);
    const ticketsSold = paid.reduce((sum, b) => sum + (b.clientSeatLabels?.length || b.seats?.length || 1), 0);

    return res.json({
      success: true,
      data: {
        role: req.user.role,
        totalMovies: movies.length,
        movies: movies.length,
        theaters: theaters.length,
        showtimes: showtimes.length,
        bookings: bookings.length,
        ticketsSold,
        totalUsers: usersData.pagination.total,
        users: usersData.pagination.total,
        revenue,
      },
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/reports/revenue", allowManagerAndAdmin, async (req, res, next) => {
  try {
    const bookings = await bookingRepo.listAllBookings();
    const expectedList = bookings.filter((b) => ["pending", "held", "paid", "confirmed", "used"].includes(b.status));
    const actualList = bookings.filter((b) => ["paid", "confirmed", "used"].includes(b.status));
    return res.json({
      success: true,
      data: {
        expected: {
          total: expectedList.reduce((s, b) => s + Number(b.finalAmount || 0), 0),
          orders: expectedList.length,
        },
        actual: {
          total: actualList.reduce((s, b) => s + Number(b.finalAmount || 0), 0),
          orders: actualList.length,
        },
      },
    });
  } catch (error) {
    return next(error);
  }
});

router.get("/reports/top-movies", allowManagerAndAdmin, async (req, res, next) => {
  try {
    const bookings = await bookingRepo.listAllBookings();
    const map = new Map();
    for (const b of bookings) {
      if (!["paid", "confirmed", "used"].includes(b.status)) continue;
      const title = b.movieTitle || b.movie?.title || "Khác";
      const cur = map.get(title) || { _id: title, totalRevenue: 0, ticketCount: 0, orderCount: 0 };
      cur.totalRevenue += Number(b.finalAmount || 0);
      cur.ticketCount += b.clientSeatLabels?.length || b.seats?.length || 1;
      cur.orderCount += 1;
      map.set(title, cur);
    }
    const sorted = Array.from(map.values()).sort((a, b) => b.totalRevenue - a.totalRevenue).slice(0, 10);
    return res.json({ success: true, data: sorted });
  } catch (error) {
    return next(error);
  }
});

router.get("/reviews", allowAdminOnly, async (req, res, next) => {
  try {
    return res.json({ success: true, data: [] });
  } catch (error) {
    return next(error);
  }
});

router.use(allowAdminOnly);

// ==========================================
// 2. BOOKINGS MANAGEMENT & POS
// ==========================================
router.patch("/bookings/:id/collect", async (req, res, next) => {
  try {
    const booking = await bookingRepo.findBookingByIdOrCode(req.params.id);
    if (!booking || !["pending", "held"].includes(booking.status)) {
      return res.status(404).json({
        success: false,
        message: "Đơn đặt vé không ở trạng thái chờ thanh toán",
      });
    }
    const updated = await bookingRepo.markBookingPaidByIpn({
      bookingCode: booking.bookingCode,
      paymentRef: booking.paymentRef,
      status: "paid",
    });
    return res.json({ success: true, data: updated });
  } catch (error) {
    return next(error);
  }
});

router.patch("/bookings/:id/status", async (req, res, next) => {
  try {
    const { status, cancelReason } = req.body;
    const booking = await bookingRepo.findBookingByIdOrCode(req.params.id);
    if (!booking) {
      return res.status(404).json({ success: false, message: "Không tìm thấy đơn đặt vé" });
    }
    if (status === "cancelled") {
      const updated = await bookingRepo.cancelBookingWithRefund(
        booking.bookingCode,
        req.user,
        cancelReason || "Hủy bởi Quản trị viên",
      );
      return res.json({ success: true, data: updated });
    }
    if (status === "paid") {
      const updated = await bookingRepo.markBookingPaidByIpn({
        bookingCode: booking.bookingCode,
        paymentRef: booking.paymentRef,
        status: "paid",
      });
      return res.json({ success: true, data: updated });
    }
    if (status === "used") {
      const updated = await bookingRepo.checkInBookingByQrOrCode({
        bookingCode: booking.bookingCode,
      });
      return res.json({ success: true, data: updated });
    }
    booking.status = status;
    return res.json({ success: true, data: booking });
  } catch (error) {
    return next(error);
  }
});

router.post("/bookings/manual", async (req, res, next) => {
  try {
    const { showtimeId, seats, customerName, customerPhone, customerEmail, paymentMethod } = req.body;
    const seatIds = Array.isArray(seats)
      ? seats
      : String(seats || "A1").split(",").map((s) => s.trim()).filter(Boolean);
    const created = await bookingRepo.createServerPricedBooking({
      user: req.user,
      showtimeId: showtimeId || "st_future_1",
      seatIds,
      paymentMethod: paymentMethod || "cash",
      customer: {
        name: customerName || "Khách mua tại quầy",
        phone: customerPhone || "",
        email: customerEmail || "",
      },
    });
    if (req.body.isPaid || paymentMethod !== "cash") {
      await bookingRepo.markBookingPaidByIpn({
        bookingCode: created.bookingCode,
        paymentRef: created.paymentRef,
        status: "paid",
      });
    }
    return res.status(201).json({ success: true, data: created });
  } catch (error) {
    return next(error);
  }
});

// ==========================================
// 3. COMBOS (F&B / BẮP NƯỚC)
// ==========================================
router.get("/combos", async (req, res, next) => {
  try {
    return res.json({ success: true, data: await catalogRepo.listCombos() });
  } catch (error) {
    return next(error);
  }
});

router.post("/combos", async (req, res, next) => {
  try {
    const combo = await catalogRepo.createCombo(req.body);
    return res.status(201).json({ success: true, data: combo });
  } catch (error) {
    return next(error);
  }
});

router.put("/combos/:id", async (req, res, next) => {
  try {
    const combo = await catalogRepo.updateCombo(req.params.id, req.body);
    if (!combo) return res.status(404).json({ success: false, message: "Không tìm thấy combo" });
    return res.json({ success: true, data: combo });
  } catch (error) {
    return next(error);
  }
});

router.delete("/combos/:id", async (req, res, next) => {
  try {
    await catalogRepo.deleteCombo(req.params.id);
    return res.json({ success: true, message: "Đã xóa combo thành công" });
  } catch (error) {
    return next(error);
  }
});

// ==========================================
// 4. PROMOTIONS / VOUCHERS
// ==========================================
router.get("/promotions", async (req, res, next) => {
  try {
    return res.json({ success: true, data: await catalogRepo.listPromotions() });
  } catch (error) {
    return next(error);
  }
});

router.post("/promotions", async (req, res, next) => {
  try {
    const promotion = await catalogRepo.createPromotion(req.body);
    return res.status(201).json({ success: true, data: promotion });
  } catch (error) {
    return next(error);
  }
});

router.delete("/promotions/:id", async (req, res, next) => {
  try {
    await catalogRepo.deletePromotion(req.params.id);
    return res.json({ success: true, message: "Đã xóa mã khuyến mãi" });
  } catch (error) {
    return next(error);
  }
});

// ==========================================
// 5. CMS (BANNERS & ARTICLES)
// ==========================================
router.get("/cms/banners", async (req, res, next) => {
  try {
    return res.json({ success: true, data: await catalogRepo.getSetting("cms_banners", []) });
  } catch (error) {
    return next(error);
  }
});

router.post("/cms/banners", async (req, res, next) => {
  try {
    const saved = await catalogRepo.saveSetting(
      "cms_banners",
      req.body.banners || [],
      "Danh sách banner trang chủ",
    );
    return res.json({ success: true, data: saved });
  } catch (error) {
    return next(error);
  }
});

router.get("/cms/articles", async (req, res, next) => {
  try {
    return res.json({ success: true, data: await catalogRepo.getSetting("cms_articles", []) });
  } catch (error) {
    return next(error);
  }
});

router.post("/cms/articles", async (req, res, next) => {
  try {
    const saved = await catalogRepo.saveSetting(
      "cms_articles",
      req.body.articles || [],
      "Danh sách bài viết tin tức",
    );
    return res.json({ success: true, data: saved });
  } catch (error) {
    return next(error);
  }
});

// ==========================================
// 6. USER & RBAC MANAGEMENT
// ==========================================
router.get("/users", async (req, res, next) => {
  try {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 100);
    const data = await userRepo.listUsers({
      page,
      limit,
      search: req.query.search || "",
      role: req.query.role || "",
    });
    return res.json({ success: true, data });
  } catch (error) {
    return next(error);
  }
});

router.get("/settings", async (req, res, next) => {
  try {
    return res.json({ success: true, data: [] });
  } catch (error) {
    return next(error);
  }
});

router.get("/audit-logs", async (req, res, next) => {
  try {
    return res.json({ success: true, data: [] });
  } catch (error) {
    return next(error);
  }
});

// ==========================================
// 7. CHATBOT AI MANAGEMENT (ADMIN ONLY)
// ==========================================
router.get("/chatbot/answers", chatbotController.adminListAnswers);
router.post("/chatbot/answers", chatbotController.adminCreateAnswer);
router.put("/chatbot/answers/:id", chatbotController.adminUpdateAnswer);
router.patch("/chatbot/answers/:id", chatbotController.adminUpdateAnswer);
router.delete("/chatbot/answers/:id", chatbotController.adminDeleteAnswer);

router.get("/chatbot/conversations", chatbotController.adminListConversations);
router.get("/chatbot/conversations/:id", chatbotController.adminGetConversation);
router.post("/chatbot/conversations/:id/promote", chatbotController.adminPromoteConversation);
router.patch(
  "/chatbot/conversations/:id/messages/:messageId/flag",
  chatbotController.adminFlagMessageUnanswered,
);

router.get("/chatbot/settings", chatbotController.adminGetSettings);
router.patch("/chatbot/settings", chatbotController.adminUpdateSettings);

export default router;
