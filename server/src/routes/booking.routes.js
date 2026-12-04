import { Router } from "express";
import rateLimit from "express-rate-limit";
import {
  cancelBooking,
  checkInBooking,
  createClientBooking,
  getBooking,
  getShowtimeSeats,
  guestLookupBooking,
  holdSeats,
  listBookings,
} from "../controllers/booking.controller.js";
import { optionalAuth, requireAuth, requireRoles } from "../middleware/auth.middleware.js";

const router = Router();

const lookupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: {
    success: false,
    message: "Quá nhiều yêu cầu tra cứu vé. Vui lòng thử lại sau 15 phút.",
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Public / Guest accessible routes
router.get("/lookup", lookupLimiter, guestLookupBooking);
router.get("/showtimes/:showtimeId/seats", getShowtimeSeats);
router.post("/hold-seats", optionalAuth, holdSeats);
router.post("/client-complete", optionalAuth, createClientBooking);

// Member / Account routes
router.get("/my", requireAuth, listBookings);

// Staff / Admin routes
router.get(
  "/admin",
  requireAuth,
  requireRoles("staff", "manager", "admin", "superadmin"),
  listBookings,
);
router.post(
  "/check-in",
  requireAuth,
  requireRoles("staff", "manager", "admin", "superadmin"),
  checkInBooking,
);

// Individual booking routes
router.get("/:id", optionalAuth, getBooking);
router.post("/:id/cancel", optionalAuth, cancelBooking);

export default router;
