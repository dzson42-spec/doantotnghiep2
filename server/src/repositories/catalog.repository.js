import crypto from "crypto";
import { getDbDriver, getPool } from "../config/database.js";
import { extraSeedMovies } from "../db/seedMovies50.js";

const memoryMovies = new Map();
const memoryTheaters = new Map();
const memoryAuditoriums = new Map();
const memoryShowtimes = new Map();
const memoryCombos = new Map();
const memoryPromotions = new Map();
const memoryPromoUsages = []; // { promotionId, userId, email, bookingId, usedAt }
const memorySettings = new Map();
let seeded = false;

const buildFutureIso = (daysAhead, hour, minute = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
};

export const ensureCatalogSeeded = () => {
  if (seeded) return;
  seeded = true;

  const movies = [
    {
      id: "1",
      _id: "1",
      title: "Mai",
      duration: 131,
      releaseDate: "2026-11-20",
      genre: "Tâm lý, Tình cảm",
      synopsis: "Bộ phim xoay quanh cuộc đời của Mai, một người phụ nữ mang nhiều tổn thương quá khứ tìm lại hạnh phúc.",
      ageRating: "T18",
      language: "Tiếng Việt",
      poster: "https://upload.wikimedia.org/wikipedia/vi/3/36/Mai_2024_poster.jpg",
      backdrop: "https://image.tmdb.org/t/p/original/m1MwwG60sI0j0q7sDUDX4Vb1Y2e.jpg",
      trailerUrl: "https://www.youtube.com/watch?v=EX6clvId19s",
      cast: "Phương Anh Đào, Tuấn Trần, Trấn Thành",
      isActive: true,
    },
    {
      id: "2",
      _id: "2",
      title: "Dune: Hành Tinh Cát - Phần 2",
      duration: 166,
      releaseDate: "2026-12-01",
      genre: "Hành động, Khoa học viễn tưởng",
      synopsis: "Paul Atreides hợp nhất cùng Chani và người Fremen trong cuộc chiến báo thù những kẻ hủy diệt gia tộc.",
      ageRating: "T13",
      language: "Phụ đề Tiếng Việt",
      poster: "https://upload.wikimedia.org/wikipedia/en/5/52/Dune_Part_Two_poster.jpeg",
      backdrop: "https://image.tmdb.org/t/p/original/8rpDcsfLJypbO6vtec01z8aH6zE.jpg",
      trailerUrl: "https://www.youtube.com/watch?v=Way9Dexny3w",
      cast: "Timothée Chalamet, Zendaya, Rebecca Ferguson",
      isActive: true,
    },
    {
      id: "3",
      _id: "3",
      title: "Godzilla x Kong: Đế Chế Mới",
      duration: 115,
      releaseDate: "2026-12-02",
      genre: "Hành động, Phiêu lưu",
      synopsis: "Hai titan huyền thoại hợp sức đối đầu với mối đe dọa ẩn sâu trong lòng Trái Đất.",
      ageRating: "T13",
      language: "Phụ đề Tiếng Việt",
      poster: "https://upload.wikimedia.org/wikipedia/en/b/be/Godzilla_x_kong_the_new_empire_poster.jpg",
      backdrop: "https://image.tmdb.org/t/p/original/xOMo8BRqQkGG0jZzH1N57fA9hE.jpg",
      trailerUrl: "https://www.youtube.com/watch?v=lV1OOlGwExM",
      cast: "Rebecca Hall, Brian Tyree Henry, Dan Stevens",
      isActive: true,
    },
    ...extraSeedMovies,
  ];
  movies.forEach((m) => memoryMovies.set(m.id, m));

  const theaters = [
    { id: "th_landmark", _id: "th_landmark", name: "CineVite Landmark", city: "TP.HCM", address: "720A Điện Biên Phủ, Bình Thạnh", isActive: true },
    { id: "th_crescent", _id: "th_crescent", name: "CineVite Crescent Mall", city: "TP.HCM", address: "101 Tôn Dật Tiên, Quận 7", isActive: true },
    { id: "th_vincom", _id: "th_vincom", name: "CineVite Vincom Bà Triệu", city: "Hà Nội", address: "191 Bà Triệu, Hai Bà Trưng", isActive: true },
  ];
  theaters.forEach((t) => memoryTheaters.set(t.id, t));

  const auditoriums = [
    { id: "aud_lm_1", _id: "aud_lm_1", theaterId: "th_landmark", name: "Phòng 01 (IMAX)", format: "IMAX", totalSeats: 96, isActive: true },
    { id: "aud_lm_2", _id: "aud_lm_2", theaterId: "th_landmark", name: "Phòng 02 (2D)", format: "2D", totalSeats: 96, isActive: true },
    { id: "aud_cm_1", _id: "aud_cm_1", theaterId: "th_crescent", name: "Phòng 01 (3D)", format: "3D", totalSeats: 96, isActive: true },
    { id: "aud_vc_1", _id: "aud_vc_1", theaterId: "th_vincom", name: "Phòng 01 (2D)", format: "2D", totalSeats: 96, isActive: true },
  ];
  auditoriums.forEach((a) => memoryAuditoriums.set(a.id, a));

  const showtimes = [
    {
      id: "st_future_1",
      _id: "st_future_1",
      movieId: "1",
      theaterId: "th_landmark",
      auditoriumId: "aud_lm_1",
      format: "IMAX",
      basePrice: 120000,
      startTime: buildFutureIso(1, 19, 30),
      isActive: true,
    },
    {
      id: "st_future_2",
      _id: "st_future_2",
      movieId: "1",
      theaterId: "th_crescent",
      auditoriumId: "aud_cm_1",
      format: "2D",
      basePrice: 80000,
      startTime: buildFutureIso(1, 20, 15),
      isActive: true,
    },
    {
      id: "st_future_3",
      _id: "st_future_3",
      movieId: "2",
      theaterId: "th_landmark",
      auditoriumId: "aud_lm_1",
      format: "IMAX",
      basePrice: 130000,
      startTime: buildFutureIso(2, 18, 0),
      isActive: true,
    },
    {
      id: "st_future_4",
      _id: "st_future_4",
      movieId: "3",
      theaterId: "th_vincom",
      auditoriumId: "aud_vc_1",
      format: "3D",
      basePrice: 100000,
      startTime: buildFutureIso(2, 21, 0),
      isActive: true,
    },
    // Expired showtime in the past to verify filtering
    {
      id: "st_expired_1",
      _id: "st_expired_1",
      movieId: "1",
      theaterId: "th_landmark",
      auditoriumId: "aud_lm_2",
      format: "2D",
      basePrice: 80000,
      startTime: "2026-09-15T19:30:00.000Z",
      isActive: true,
    },
  ];
  showtimes.forEach((s) => memoryShowtimes.set(s.id, s));

  const combos = [
    { id: "cb1", _id: "cb1", name: "Combo Bắp Rang & Nước Ngọt", description: "1 Bắp ngọt lớn + 1 Coca 32oz", price: 65000, originalPrice: 80000, isActive: true },
    { id: "cb2", _id: "cb2", name: "Couple Combo Siêu Tiết Kiệm", description: "1 Bắp phô mai lớn + 2 Coca 32oz", price: 99000, originalPrice: 125000, isActive: true },
    { id: "cb3", _id: "cb3", name: "Combo Gia Đình (4 Nước + 2 Bắp)", description: "2 Bắp lớn + 4 Nước ngọt 22oz", price: 179000, originalPrice: 220000, isActive: true },
  ];
  combos.forEach((c) => memoryCombos.set(c.id, c));

  const now = Date.now();
  const promotions = [
    {
      id: "pm1",
      _id: "pm1",
      code: "CINEVITE10",
      name: "Giảm 10% tổng đơn",
      type: "percentage",
      value: 10,
      minOrderAmount: 0,
      maxDiscount: 50000,
      usageLimit: 100,
      usedCount: 0,
      perUserLimit: 1,
      startDate: new Date(now - 86400000).toISOString(),
      endDate: new Date(now + 90 * 86400000).toISOString(),
      isActive: true,
    },
    {
      id: "pm2",
      _id: "pm2",
      code: "VIP20K",
      name: "Giảm 20.000đ cho đơn từ 50k",
      type: "fixed",
      value: 20000,
      minOrderAmount: 50000,
      maxDiscount: 20000,
      usageLimit: 50,
      usedCount: 0,
      perUserLimit: 1,
      startDate: new Date(now - 86400000).toISOString(),
      endDate: new Date(now + 90 * 86400000).toISOString(),
      isActive: true,
    },
    {
      id: "pm3",
      _id: "pm3",
      code: "CHAOBANMOI",
      name: "Ưu đãi bạn mới giảm 30.000đ",
      type: "fixed",
      value: 30000,
      minOrderAmount: 80000,
      maxDiscount: 30000,
      usageLimit: 50,
      usedCount: 0,
      perUserLimit: 1,
      startDate: new Date(now - 86400000).toISOString(),
      endDate: new Date(now + 90 * 86400000).toISOString(),
      isActive: true,
    },
  ];
  promotions.forEach((p) => memoryPromotions.set(p.id, p));

  memorySettings.set("cms_banners", []);
  memorySettings.set("cms_articles", []);
};

export const resetCatalogForTest = () => {
  memoryMovies.clear();
  memoryTheaters.clear();
  memoryAuditoriums.clear();
  memoryShowtimes.clear();
  memoryCombos.clear();
  memoryPromotions.clear();
  memoryPromoUsages.length = 0;
  memorySettings.clear();
  seeded = false;
  ensureCatalogSeeded();
};

export const getSeedCatalogData = () => {
  ensureCatalogSeeded();
  return {
    movies: Array.from(memoryMovies.values()),
    theaters: Array.from(memoryTheaters.values()),
    auditoriums: Array.from(memoryAuditoriums.values()),
    combos: Array.from(memoryCombos.values()),
    promotions: Array.from(memoryPromotions.values()),
    showtimes: Array.from(memoryShowtimes.values()).filter((st) => new Date(st.startTime).getTime() > Date.now()),
  };
};

const enrichShowtime = (st) => {
  const movie = memoryMovies.get(String(st.movieId));
  const theater = memoryTheaters.get(String(st.theaterId));
  const auditorium = memoryAuditoriums.get(String(st.auditoriumId));
  const dt = new Date(st.startTime);
  const date = dt.toISOString().split("T")[0];
  const time = dt.toTimeString().slice(0, 5);
  return {
    ...st,
    date,
    time,
    movieTitle: movie?.title || "",
    theaterName: theater?.name || "",
    theaterCity: theater?.city || "",
    auditoriumName: auditorium?.name || "",
  };
};

export const computeMovieStatus = (movie, futureShowtimes = []) => {
  const hasFutureShowtime = futureShowtimes.some((st) => String(st.movieId) === String(movie.id));
  if (hasFutureShowtime) return "showing";
  if (movie.releaseDate) {
    const releaseMs = new Date(movie.releaseDate).getTime();
    if (!Number.isNaN(releaseMs) && releaseMs > Date.now()) {
      return "upcoming";
    }
  }
  return movie.status || "ended";
};

const mapMovieRow = (r) => {
  if (!r) return null;
  return {
    id: r.id,
    _id: r.id,
    title: r.title,
    duration: Number(r.duration || 120),
    genre: r.genre || "",
    synopsis: r.synopsis || "",
    ageRating: r.age_rating || "P",
    language: r.language || "Tiếng Việt",
    status: r.status || "showing",
    poster: r.poster || "",
    backdrop: r.backdrop || "",
    trailerUrl: r.trailer_url || "",
    cast: r.cast_list || "",
    isActive: Boolean(r.is_active ?? true),
    createdAt: r.created_at || null,
  };
};

const mapTheaterRow = (r) => {
  if (!r) return null;
  return {
    id: r.id,
    _id: r.id,
    name: r.name,
    city: r.city,
    address: r.address,
    isActive: Boolean(r.is_active ?? true),
  };
};

const mapAuditoriumRow = (r) => {
  if (!r) return null;
  return {
    id: r.id,
    _id: r.id,
    theaterId: r.theater_id,
    name: r.name,
    format: r.format || "2D",
    totalSeats: Number(r.total_seats || 96),
    isActive: Boolean(r.is_active ?? true),
  };
};

const mapShowtimeRow = (r) => {
  if (!r) return null;
  const dt = new Date(r.start_time);
  return {
    id: r.id,
    _id: r.id,
    movieId: r.movie_id,
    theaterId: r.theater_id,
    auditoriumId: r.auditorium_id,
    format: r.format || "2D",
    basePrice: Number(r.base_price || 80000),
    startTime: dt.toISOString(),
    isActive: Boolean(r.is_active ?? true),
    date: dt.toISOString().split("T")[0],
    time: dt.toTimeString().slice(0, 5),
    movieTitle: r.movie_title || "",
    theaterName: r.theater_name || "",
    theaterCity: r.theater_city || "",
    auditoriumName: r.auditorium_name || "",
  };
};

const mapComboRow = (r) => {
  if (!r) return null;
  return {
    id: r.id,
    _id: r.id,
    name: r.name,
    description: r.description || "",
    price: Number(r.price),
    originalPrice: Number(r.original_price ?? r.price),
    image: r.image || "",
    isActive: Boolean(r.is_active ?? true),
  };
};

const mapPromoRow = (r) => {
  if (!r) return null;
  return {
    id: r.id,
    _id: r.id,
    code: r.code,
    name: r.name,
    type: r.type || "fixed",
    value: Number(r.value),
    minOrderAmount: Number(r.min_order_amount || 0),
    maxDiscount: r.max_discount !== null && r.max_discount !== undefined ? Number(r.max_discount) : null,
    usageLimit: Number(r.usage_limit || 100),
    usedCount: Number(r.used_count || 0),
    perUserLimit: Number(r.per_user_limit || 1),
    startDate: new Date(r.start_date).toISOString(),
    endDate: new Date(r.end_date).toISOString(),
    isActive: Boolean(r.is_active ?? true),
  };
};

// MOVIES
export const listMovies = async () => {
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    const now = Date.now();
    const futureSt = Array.from(memoryShowtimes.values()).filter(
      (st) => st.isActive && new Date(st.startTime).getTime() > now,
    );
    return Array.from(memoryMovies.values())
      .filter((m) => m.isActive)
      .map((m) => ({ ...m, status: computeMovieStatus(m, futureSt) }));
  }
  const [rows] = await getPool().query("SELECT * FROM movies WHERE is_active = 1 ORDER BY created_at DESC");
  const [stRows] = await getPool().query("SELECT id, movie_id, start_time FROM showtimes WHERE is_active = 1 AND start_time > NOW()");
  const futureSt = stRows.map((s) => ({ id: s.id, movieId: s.movie_id, startTime: s.start_time }));
  return rows.map(mapMovieRow).map((m) => ({ ...m, status: computeMovieStatus(m, futureSt) }));
};

export const getMovieById = async (id) => {
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    const m = memoryMovies.get(String(id));
    if (!m) return null;
    const now = Date.now();
    const futureSt = Array.from(memoryShowtimes.values()).filter(
      (st) => st.isActive && new Date(st.startTime).getTime() > now,
    );
    return { ...m, status: computeMovieStatus(m, futureSt) };
  }
  const [rows] = await getPool().query("SELECT * FROM movies WHERE id = ? LIMIT 1", [id]);
  if (!rows[0]) return null;
  const [stRows] = await getPool().query("SELECT id, movie_id, start_time FROM showtimes WHERE is_active = 1 AND movie_id = ? AND start_time > NOW()", [id]);
  const futureSt = stRows.map((s) => ({ id: s.id, movieId: s.movie_id, startTime: s.start_time }));
  const mapped = mapMovieRow(rows[0]);
  return { ...mapped, status: computeMovieStatus(mapped, futureSt) };
};

export const createMovie = async (data) => {
  const id = `mov_${crypto.randomUUID().slice(0, 8)}`;
  const movie = { id, _id: id, ...data, isActive: true };
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    memoryMovies.set(id, movie);
    return movie;
  }
  await getPool().query(
    `INSERT INTO movies (id, title, duration, genre, synopsis, age_rating, language, status, poster, backdrop, trailer_url, cast_list)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, movie.title, Number(movie.duration || 120), movie.genre || "", movie.synopsis || "", movie.ageRating || "P", movie.language || "Tiếng Việt", movie.status || "showing", movie.poster || "", movie.backdrop || "", movie.trailerUrl || "", movie.cast || ""],
  );
  return movie;
};

export const updateMovie = async (id, data) => {
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    const existing = memoryMovies.get(String(id));
    if (!existing) return null;
    const updated = { ...existing, ...data };
    memoryMovies.set(String(id), updated);
    return updated;
  }
  await getPool().query("UPDATE movies SET title = COALESCE(?, title), status = COALESCE(?, status) WHERE id = ?", [
    data.title || null,
    data.status || null,
    id,
  ]);
  return getMovieById(id);
};

export const deleteMovie = async (id) => {
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    return memoryMovies.delete(String(id));
  }
  await getPool().query("UPDATE movies SET is_active = 0 WHERE id = ?", [id]);
  return true;
};

// THEATERS & AUDITORIUMS
export const listTheaters = async () => {
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    return Array.from(memoryTheaters.values()).filter((t) => t.isActive);
  }
  const [rows] = await getPool().query("SELECT * FROM theaters WHERE is_active = 1");
  return rows.map(mapTheaterRow);
};

export const createTheater = async (data) => {
  const id = `th_${crypto.randomUUID().slice(0, 8)}`;
  const theater = { id, _id: id, ...data, isActive: true };
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    memoryTheaters.set(id, theater);
    return theater;
  }
  await getPool().query("INSERT INTO theaters (id, name, city, address) VALUES (?, ?, ?, ?)", [
    id,
    theater.name,
    theater.city || "TP.HCM",
    theater.address || "",
  ]);
  return theater;
};

export const listAuditoriums = async () => {
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    return Array.from(memoryAuditoriums.values()).filter((a) => a.isActive);
  }
  const [rows] = await getPool().query("SELECT * FROM auditoriums WHERE is_active = 1");
  return rows.map(mapAuditoriumRow);
};

// SHOWTIMES (Future-only for public, all for admin if requested)
export const listShowtimes = async ({ movieId, theaterId, includePast = false } = {}) => {
  const now = Date.now();
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    return Array.from(memoryShowtimes.values())
      .filter((st) => st.isActive)
      .filter((st) => (includePast ? true : new Date(st.startTime).getTime() > now))
      .filter((st) => (movieId ? String(st.movieId) === String(movieId) : true))
      .filter((st) => (theaterId ? String(st.theaterId) === String(theaterId) : true))
      .sort((a, b) => new Date(a.startTime) - new Date(b.startTime))
      .map(enrichShowtime);
  }
  const conditions = ["s.is_active = 1"];
  const params = [];
  if (!includePast) conditions.push("s.start_time > NOW()");
  if (movieId) {
    conditions.push("s.movie_id = ?");
    params.push(movieId);
  }
  if (theaterId) {
    conditions.push("s.theater_id = ?");
    params.push(theaterId);
  }
  const [rows] = await getPool().query(
    `SELECT s.*, m.title AS movie_title, t.name AS theater_name, t.city AS theater_city, a.name AS auditorium_name
     FROM showtimes s
     LEFT JOIN movies m ON m.id = s.movie_id
     LEFT JOIN theaters t ON t.id = s.theater_id
     LEFT JOIN auditoriums a ON a.id = s.auditorium_id
     WHERE ${conditions.join(" AND ")}
     ORDER BY s.start_time ASC`,
    params,
  );
  return rows.map(mapShowtimeRow);
};

export const getShowtimeById = async (id) => {
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    const st = memoryShowtimes.get(String(id));
    return st ? enrichShowtime(st) : null;
  }
  const [rows] = await getPool().query(
    `SELECT s.*, m.title AS movie_title, t.name AS theater_name, t.city AS theater_city, a.name AS auditorium_name
     FROM showtimes s
     LEFT JOIN movies m ON m.id = s.movie_id
     LEFT JOIN theaters t ON t.id = s.theater_id
     LEFT JOIN auditoriums a ON a.id = s.auditorium_id
     WHERE s.id = ? LIMIT 1`,
    [id],
  );
  return mapShowtimeRow(rows[0]);
};

const CLEANUP_MINUTES = 15;

export const createShowtime = async ({ movieId, theaterId, auditoriumId, format = "2D", basePrice = 80000, startTime }) => {
  const dt = new Date(startTime);
  if (Number.isNaN(dt.getTime()) || dt.getTime() <= Date.now()) {
    const err = new Error("Thời gian suất chiếu phải ở tương lai");
    err.statusCode = 400;
    throw err;
  }
  const targetMovie = await getMovieById(movieId);
  const newDurationMin = Number(targetMovie?.duration || 120) + CLEANUP_MINUTES;
  const newStartMs = dt.getTime();
  const newEndMs = newStartMs + newDurationMin * 60000;

  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    for (const existing of memoryShowtimes.values()) {
      if (!existing.isActive || String(existing.auditoriumId) !== String(auditoriumId)) continue;
      const existMovie = memoryMovies.get(String(existing.movieId));
      const existDurMin = Number(existMovie?.duration || 120) + CLEANUP_MINUTES;
      const existStartMs = new Date(existing.startTime).getTime();
      const existEndMs = existStartMs + existDurMin * 60000;
      if (newStartMs < existEndMs && existStartMs < newEndMs) {
        const err = new Error("Trùng lịch phòng chiếu");
        err.statusCode = 409;
        throw err;
      }
    }
    const id = `st_${crypto.randomUUID().slice(0, 8)}`;
    const showtime = {
      id,
      _id: id,
      movieId: String(movieId),
      theaterId: String(theaterId),
      auditoriumId: String(auditoriumId),
      format,
      basePrice: Number(basePrice),
      startTime: dt.toISOString(),
      isActive: true,
    };
    memoryShowtimes.set(id, showtime);
    return enrichShowtime(showtime);
  }

  const [existingRows] = await getPool().query(
    `SELECT s.id, s.start_time, COALESCE(m.duration, 120) AS duration
     FROM showtimes s
     LEFT JOIN movies m ON m.id = s.movie_id
     WHERE s.is_active = 1 AND s.auditorium_id = ?`,
    [auditoriumId],
  );
  for (const row of existingRows) {
    const existStartMs = new Date(row.start_time).getTime();
    const existEndMs = existStartMs + (Number(row.duration || 120) + CLEANUP_MINUTES) * 60000;
    if (newStartMs < existEndMs && existStartMs < newEndMs) {
      const err = new Error("Trùng lịch phòng chiếu");
      err.statusCode = 409;
      throw err;
    }
  }

  const id = `st_${crypto.randomUUID().slice(0, 8)}`;
  await getPool().query(
    "INSERT INTO showtimes (id, movie_id, theater_id, auditorium_id, format, base_price, start_time) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [id, movieId, theaterId, auditoriumId, format, Number(basePrice), dt],
  );
  return getShowtimeById(id);
};

const WEEKLY_SLOTS = ["09:00", "11:30", "14:15", "16:45", "19:15", "21:45"];

export const createWeeklyShowtimes = async ({ movieId, theaterId, auditoriumId, format = "2D", basePrice = 80000 }) => {
  const created = [];
  const now = new Date();
  for (let dayOffset = 0; dayOffset < 7; dayOffset += 1) {
    const day = new Date(now);
    day.setDate(now.getDate() + dayOffset);
    for (const slot of WEEKLY_SLOTS) {
      const [hh, mm] = slot.split(":").map(Number);
      const slotDate = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hh, mm, 0, 0);
      if (slotDate.getTime() <= Date.now()) continue;
      try {
        const st = await createShowtime({
          movieId,
          theaterId,
          auditoriumId,
          format,
          basePrice,
          startTime: slotDate.toISOString(),
        });
        created.push(st);
      } catch (err) {
        if (err.statusCode === 409) continue; // skip existing / overlapping slots
        throw err;
      }
    }
  }
  return { createdCount: created.length, showtimes: created };
};

let activeShowtimeChecker = null;
export const registerActiveShowtimeBookingChecker = (fn) => {
  activeShowtimeChecker = fn;
};

export const deleteShowtime = async (id) => {
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    if (activeShowtimeChecker && (await activeShowtimeChecker(id))) {
      const err = new Error("Không thể xóa suất chiếu đã có vé thanh toán hoặc đã xác nhận");
      err.statusCode = 409;
      throw err;
    }
    return memoryShowtimes.delete(String(id));
  }
  const [rows] = await getPool().query(
    `SELECT id FROM bookings WHERE showtime_id = ? AND status IN ('paid', 'confirmed', 'used') LIMIT 1`,
    [id],
  );
  if (rows.length > 0) {
    const err = new Error("Không thể xóa suất chiếu đã có vé thanh toán hoặc đã xác nhận");
    err.statusCode = 409;
    throw err;
  }
  await getPool().query("UPDATE showtimes SET is_active = 0 WHERE id = ?", [id]);
  return true;
};

// COMBOS
export const listCombos = async () => {
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    return Array.from(memoryCombos.values()).filter((c) => c.isActive);
  }
  const [rows] = await getPool().query("SELECT * FROM combos WHERE is_active = 1");
  return rows.map(mapComboRow);
};

export const getComboById = async (id) => {
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    return memoryCombos.get(String(id)) || null;
  }
  const [rows] = await getPool().query("SELECT * FROM combos WHERE id = ? LIMIT 1", [id]);
  return mapComboRow(rows[0]);
};

export const createCombo = async (data) => {
  const id = `cb_${crypto.randomUUID().slice(0, 8)}`;
  const combo = {
    id,
    _id: id,
    name: data.name,
    description: data.description || "",
    price: Number(data.price),
    originalPrice: Number(data.originalPrice || data.price),
    image: data.image || "",
    isActive: true,
  };
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    memoryCombos.set(id, combo);
    return combo;
  }
  await getPool().query(
    "INSERT INTO combos (id, name, description, price, original_price, image) VALUES (?, ?, ?, ?, ?, ?)",
    [id, combo.name, combo.description, combo.price, combo.originalPrice, combo.image],
  );
  return combo;
};

export const updateCombo = async (id, data) => {
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    const existing = memoryCombos.get(String(id));
    if (!existing) return null;
    const updated = { ...existing, ...data, price: Number(data.price ?? existing.price) };
    memoryCombos.set(String(id), updated);
    return updated;
  }
  const existing = await getComboById(id);
  if (!existing) return null;
  const nextName = data.name ?? existing.name;
  const nextDescription = data.description ?? existing.description;
  const nextPrice = Number(data.price ?? existing.price);
  const nextOriginalPrice = Number(data.originalPrice ?? existing.originalPrice ?? nextPrice);
  const nextImage = data.image ?? existing.image;
  const nextIsActive = data.isActive !== undefined ? (data.isActive ? 1 : 0) : (existing.isActive ? 1 : 0);
  await getPool().query(
    `UPDATE combos
     SET name = ?, description = ?, price = ?, original_price = ?, image = ?, is_active = ?
     WHERE id = ?`,
    [nextName, nextDescription, nextPrice, nextOriginalPrice, nextImage, nextIsActive, id],
  );
  return getComboById(id);
};

export const deleteCombo = async (id) => {
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    return memoryCombos.delete(String(id));
  }
  await getPool().query("UPDATE combos SET is_active = 0 WHERE id = ?", [id]);
  return true;
};

// PROMOTIONS
export const listPromotions = async () => {
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    return Array.from(memoryPromotions.values());
  }
  const [rows] = await getPool().query("SELECT * FROM promotions ORDER BY created_at DESC");
  return rows.map(mapPromoRow);
};

export const createPromotion = async (data) => {
  const id = `pm_${crypto.randomUUID().slice(0, 8)}`;
  const promo = {
    id,
    _id: id,
    code: String(data.code || "").trim().toUpperCase(),
    name: data.name,
    type: data.type || "fixed",
    value: Number(data.value || 0),
    minOrderAmount: Number(data.minOrderAmount || 0),
    maxDiscount: data.maxDiscount ? Number(data.maxDiscount) : null,
    usageLimit: Number(data.usageLimit || 100),
    usedCount: 0,
    perUserLimit: Number(data.perUserLimit || 1),
    startDate: data.startDate || new Date(Date.now() - 60000).toISOString(),
    endDate: data.endDate || new Date(Date.now() + 30 * 86400000).toISOString(),
    isActive: true,
  };
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    memoryPromotions.set(id, promo);
    return promo;
  }
  await getPool().query(
    `INSERT INTO promotions (id, code, name, type, value, min_order_amount, max_discount, usage_limit, per_user_limit, start_date, end_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, promo.code, promo.name, promo.type, promo.value, promo.minOrderAmount, promo.maxDiscount, promo.usageLimit, promo.perUserLimit, new Date(promo.startDate), new Date(promo.endDate)],
  );
  return promo;
};

export const deletePromotion = async (id) => {
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    return memoryPromotions.delete(String(id));
  }
  await getPool().query("DELETE FROM promotions WHERE id = ?", [id]);
  return true;
};

export const validateAndComputePromotion = async ({ code, orderAmount, userId = null, email = "", conn = null }) => {
  const normalizedCode = String(code || "").trim().toUpperCase();
  const normalizedEmail = String(email || "").trim().toLowerCase();
  if (!normalizedCode) {
    const err = new Error("Vui lòng nhập mã khuyến mãi");
    err.statusCode = 400;
    throw err;
  }

  let promo = null;
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    promo = Array.from(memoryPromotions.values()).find(
      (p) => p.code.toUpperCase() === normalizedCode && p.isActive,
    );
  } else {
    const executor = conn || getPool();
    const [rows] = await executor.query(
      "SELECT * FROM promotions WHERE UPPER(code) = ? AND is_active = 1 LIMIT 1",
      [normalizedCode],
    );
    promo = mapPromoRow(rows[0]);
  }

  if (!promo) {
    const err = new Error("Mã giảm giá không tồn tại hoặc đã bị vô hiệu hóa");
    err.statusCode = 404;
    throw err;
  }

  const now = Date.now();
  if (now < new Date(promo.startDate).getTime() || now > new Date(promo.endDate).getTime()) {
    const err = new Error("Mã giảm giá đã hết hạn hoặc chưa đến thời gian áp dụng");
    err.statusCode = 400;
    throw err;
  }

  if (promo.usedCount >= promo.usageLimit) {
    const err = new Error("Mã giảm giá đã hết lượt sử dụng");
    err.statusCode = 400;
    throw err;
  }

  if (orderAmount < promo.minOrderAmount) {
    const err = new Error(
      `Đơn hàng tối thiểu phải từ ${promo.minOrderAmount.toLocaleString("vi-VN")} đ để áp dụng mã này`,
    );
    err.statusCode = 400;
    throw err;
  }

  if (userId || normalizedEmail) {
    let userUses = 0;
    if (getDbDriver() === "memory") {
      userUses = memoryPromoUsages.filter(
        (u) =>
          u.promotionId === promo.id &&
          ((userId && u.userId === String(userId)) ||
            (normalizedEmail && u.email === normalizedEmail)),
      ).length;
    } else {
      const executor = conn || getPool();
      const [usageRows] = await executor.query(
        `SELECT COUNT(*) AS cnt FROM promotion_usages
         WHERE promotion_id = ?
           AND ((? IS NOT NULL AND user_id = ?) OR (? <> '' AND LOWER(customer_email) = ?))`,
        [promo.id, userId || null, userId || null, normalizedEmail, normalizedEmail],
      );
      userUses = Number(usageRows[0]?.cnt || 0);
    }
    if (userUses >= promo.perUserLimit) {
      const err = new Error("Bạn đã sử dụng mã giảm giá này đạt giới hạn cho phép");
      err.statusCode = 400;
      throw err;
    }
  }

  let discount =
    promo.type === "percentage"
      ? Math.round((orderAmount * promo.value) / 100)
      : promo.value;
  if (promo.maxDiscount && discount > promo.maxDiscount) {
    discount = promo.maxDiscount;
  }
  discount = Math.min(discount, orderAmount);

  return {
    promotionId: promo.id,
    code: promo.code,
    name: promo.name,
    discount,
    finalAmount: Math.max(0, orderAmount - discount),
  };
};

export const recordPromotionUsage = async ({ promotionId, userId = null, email = "", bookingId, conn = null }) => {
  if (getDbDriver() === "memory") {
    const promo = memoryPromotions.get(String(promotionId));
    if (promo) {
      if (promo.usedCount >= promo.usageLimit) {
        const err = new Error("Mã giảm giá đã hết lượt sử dụng");
        err.statusCode = 400;
        throw err;
      }
      promo.usedCount += 1;
    }
    memoryPromoUsages.push({
      promotionId: String(promotionId),
      userId: userId ? String(userId) : null,
      email: String(email || "").trim().toLowerCase(),
      bookingId: String(bookingId),
      usedAt: new Date().toISOString(),
    });
    return;
  }
  const executor = conn || getPool();
  const [updateRes] = await executor.query(
    "UPDATE promotions SET used_count = used_count + 1 WHERE id = ? AND used_count < usage_limit",
    [promotionId],
  );
  if (!updateRes.affectedRows) {
    const err = new Error("Mã giảm giá đã hết lượt sử dụng");
    err.statusCode = 400;
    throw err;
  }
  await executor.query(
    `INSERT INTO promotion_usages (promotion_id, user_id, customer_email, booking_id) VALUES (?, ?, ?, ?)`,
    [promotionId, userId || null, String(email || "").trim().toLowerCase(), bookingId],
  );
};

// SETTINGS (CMS BANNERS & ARTICLES)
export const getSetting = async (key, fallback = []) => {
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    return memorySettings.get(key) ?? fallback;
  }
  const [rows] = await getPool().query("SELECT setting_value FROM settings WHERE setting_key = ? LIMIT 1", [key]);
  if (!rows[0]) return fallback;
  return typeof rows[0].setting_value === "string" ? JSON.parse(rows[0].setting_value) : rows[0].setting_value;
};

export const saveSetting = async (key, value, description = "") => {
  if (getDbDriver() === "memory") {
    ensureCatalogSeeded();
    memorySettings.set(key, value);
    return value;
  }
  await getPool().query(
    `INSERT INTO settings (setting_key, setting_value, description) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)`,
    [key, JSON.stringify(value), description],
  );
  return value;
};
