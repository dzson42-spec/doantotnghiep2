import { Router } from "express";
import {
  createMovie,
  createShowtime,
  createTheater,
  createWeeklyShowtimes,
  deleteMovie,
  deleteShowtime,
  getMovie,
  listAuditoriums,
  listCombos,
  listMovies,
  listShowtimes,
  listTheaters,
  updateMovie,
  validatePromotion,
} from "../controllers/catalog.controller.js";
import { optionalAuth, requireAuth, requireRoles } from "../middleware/auth.middleware.js";
import * as catalogRepo from "../repositories/catalog.repository.js";

const router = Router();
const admin = [requireAuth, requireRoles("manager", "admin", "superadmin")];

router.get("/movies", listMovies);
router.get("/movies/:id", getMovie);
router.get("/theaters", listTheaters);
router.get("/showtimes", optionalAuth, listShowtimes);
router.get("/combos", listCombos);

router.get("/cms/banners", async (req, res, next) => {
  try {
    return res.json({ success: true, data: await catalogRepo.getSetting("cms_banners", []) });
  } catch (error) {
    return next(error);
  }
});

router.post("/promotions/validate", optionalAuth, validatePromotion);

router.post("/admin/movies", ...admin, createMovie);
router.patch("/admin/movies/:id", ...admin, updateMovie);
router.delete("/admin/movies/:id", ...admin, deleteMovie);

router.post("/admin/theaters", ...admin, createTheater);
router.get("/admin/auditoriums", ...admin, listAuditoriums);

router.post("/admin/showtimes", ...admin, createShowtime);
router.post("/admin/showtimes/weekly", ...admin, createWeeklyShowtimes);
router.delete("/admin/showtimes/:id", ...admin, deleteShowtime);

export default router;
