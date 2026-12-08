import * as catalogRepo from "../repositories/catalog.repository.js";

export const listMovies = async (req, res, next) => {
  try {
    const items = await catalogRepo.listMovies();
    return res.json({ success: true, data: { items } });
  } catch (error) {
    return next(error);
  }
};

export const getMovie = async (req, res, next) => {
  try {
    const movie = await catalogRepo.getMovieById(req.params.id);
    if (!movie) {
      return res.status(404).json({ success: false, message: "Không tìm thấy phim" });
    }
    return res.json({ success: true, data: movie });
  } catch (error) {
    return next(error);
  }
};

export const createMovie = async (req, res, next) => {
  try {
    const movie = await catalogRepo.createMovie(req.body);
    return res.status(201).json({ success: true, data: movie });
  } catch (error) {
    return next(error);
  }
};

export const updateMovie = async (req, res, next) => {
  try {
    const movie = await catalogRepo.updateMovie(req.params.id, req.body);
    if (!movie) return res.status(404).json({ success: false, message: "Không tìm thấy phim" });
    return res.json({ success: true, data: movie });
  } catch (error) {
    return next(error);
  }
};

export const deleteMovie = async (req, res, next) => {
  try {
    await catalogRepo.deleteMovie(req.params.id);
    return res.json({ success: true, message: "Đã xóa phim" });
  } catch (error) {
    return next(error);
  }
};

export const listTheaters = async (req, res, next) => {
  try {
    const items = await catalogRepo.listTheaters();
    return res.json({ success: true, data: items });
  } catch (error) {
    return next(error);
  }
};

export const createTheater = async (req, res, next) => {
  try {
    const theater = await catalogRepo.createTheater(req.body);
    return res.status(201).json({ success: true, data: theater });
  } catch (error) {
    return next(error);
  }
};

export const listAuditoriums = async (req, res, next) => {
  try {
    const items = await catalogRepo.listAuditoriums();
    return res.json({ success: true, data: items });
  } catch (error) {
    return next(error);
  }
};

export const listShowtimes = async (req, res, next) => {
  try {
    const includePast = req.query.includePast === "true" && ["admin", "superadmin", "manager"].includes(req.user?.role);
    const items = await catalogRepo.listShowtimes({
      movieId: req.query.movieId,
      theaterId: req.query.theaterId,
      includePast,
    });
    return res.json({ success: true, data: items });
  } catch (error) {
    return next(error);
  }
};

export const createShowtime = async (req, res, next) => {
  try {
    const showtime = await catalogRepo.createShowtime(req.body);
    return res.status(201).json({ success: true, data: showtime });
  } catch (error) {
    return next(error);
  }
};

export const createWeeklyShowtimes = async (req, res, next) => {
  try {
    const result = await catalogRepo.createWeeklyShowtimes(req.body);
    return res.status(201).json({ success: true, data: result });
  } catch (error) {
    return next(error);
  }
};

export const deleteShowtime = async (req, res, next) => {
  try {
    await catalogRepo.deleteShowtime(req.params.id);
    return res.json({ success: true, message: "Đã xóa suất chiếu" });
  } catch (error) {
    return next(error);
  }
};

export const listCombos = async (req, res, next) => {
  try {
    const items = await catalogRepo.listCombos();
    return res.json({ success: true, data: items });
  } catch (error) {
    return next(error);
  }
};

export const validatePromotion = async (req, res, next) => {
  try {
    const result = await catalogRepo.validateAndComputePromotion({
      code: req.body.code,
      orderAmount: Number(req.body.orderAmount || 0),
      userId: req.user?.id || null,
      email: req.body.email || req.user?.email || "",
    });
    return res.json({ success: true, data: result });
  } catch (error) {
    return next(error);
  }
};
