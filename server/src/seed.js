import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { closeDatabase, connectDatabase, getDbDriver, getPool } from './config/database.js';
import * as userRepo from './repositories/user.repository.js';
import * as catalogRepo from './repositories/catalog.repository.js';

const seedUserIfMissing = async ({ id, name, email, phone, password, role }) => {
  const existing = await userRepo.existsByEmailOrPhone(email, phone);
  if (existing) {
    console.log(`User already exists (${existing}): ${email}`);
    return;
  }
  const passwordHash = await bcrypt.hash(password, 10);
  if (getDbDriver() === 'mysql') {
    await getPool().query(
      `INSERT INTO users (id, name, email, phone, password_hash, role, is_active, is_email_verified)
       VALUES (?, ?, ?, ?, ?, ?, 1, 1)`,
      [id, name, email.toLowerCase(), phone || null, passwordHash, role],
    );
  } else {
    await userRepo.createUser({ name, email, phone, passwordHash, role });
  }
  console.log(`Seeded user (${role}): ${email}`);
};

const seedMysqlCatalog = async () => {
  const pool = getPool();
  if (!pool) return;

  const [[{ cnt: movieCnt }]] = await pool.query('SELECT COUNT(*) AS cnt FROM movies');
  if (movieCnt === 0) {
    const movies = await catalogRepo.listMovies({ includeAll: true });
    for (const m of movies) {
      await pool.query(
        `INSERT INTO movies (id, title, duration, genre, synopsis, age_rating, language, status, poster, backdrop, trailer_url, cast_list, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          m.id,
          m.title,
          m.duration || 120,
          m.genre || '',
          m.synopsis || '',
          m.ageRating || 'P',
          m.language || 'Tiếng Việt',
          m.status || 'showing',
          m.poster || '',
          m.backdrop || '',
          m.trailerUrl || '',
          m.cast || '',
        ],
      );
    }
    console.log(`Seeded ${movies.length} movies`);
  }

  const [[{ cnt: theaterCnt }]] = await pool.query('SELECT COUNT(*) AS cnt FROM theaters');
  if (theaterCnt === 0) {
    const theaters = await catalogRepo.listTheaters();
    for (const t of theaters) {
      await pool.query(
        `INSERT INTO theaters (id, name, city, address, is_active) VALUES (?, ?, ?, ?, 1)`,
        [t.id, t.name, t.city, t.address],
      );
    }
    const auditoriums = await catalogRepo.listAuditoriums();
    for (const a of auditoriums) {
      await pool.query(
        `INSERT INTO auditoriums (id, theater_id, name, format, total_seats, is_active) VALUES (?, ?, ?, ?, ?, 1)`,
        [a.id, a.theaterId, a.name, a.format || '2D', a.totalSeats || 96],
      );
    }
    console.log(`Seeded ${theaters.length} theaters & ${auditoriums.length} auditoriums`);
  }

  const [[{ cnt: comboCnt }]] = await pool.query('SELECT COUNT(*) AS cnt FROM combos');
  if (comboCnt === 0) {
    const combos = await catalogRepo.listCombos();
    for (const c of combos) {
      await pool.query(
        `INSERT INTO combos (id, name, description, price, original_price, image, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)`,
        [c.id, c.name, c.description || '', c.price, c.originalPrice || c.price, c.image || ''],
      );
    }
    console.log(`Seeded ${combos.length} combos`);
  }

  const [[{ cnt: promoCnt }]] = await pool.query('SELECT COUNT(*) AS cnt FROM promotions');
  if (promoCnt === 0) {
    const promos = await catalogRepo.listPromotions();
    for (const p of promos) {
      await pool.query(
        `INSERT INTO promotions (id, code, name, type, value, min_order_amount, max_discount, usage_limit, used_count, per_user_limit, start_date, end_date, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          p.id,
          p.code,
          p.name,
          p.type || 'fixed',
          p.value,
          p.minOrderAmount || 0,
          p.maxDiscount || null,
          p.usageLimit || 100,
          p.usedCount || 0,
          p.perUserLimit || 1,
          new Date(p.startDate),
          new Date(p.endDate),
        ],
      );
    }
    console.log(`Seeded ${promos.length} promotions`);
  }

  const [[{ cnt: stCnt }]] = await pool.query('SELECT COUNT(*) AS cnt FROM showtimes');
  if (stCnt === 0) {
    const showtimes = await catalogRepo.listShowtimes();
    for (const st of showtimes) {
      await pool.query(
        `INSERT INTO showtimes (id, movie_id, theater_id, auditorium_id, format, base_price, start_time, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
        [st.id, st.movieId, st.theaterId, st.auditoriumId, st.format || '2D', st.basePrice || 80000, new Date(st.startTime)],
      );
    }
    console.log(`Seeded ${showtimes.length} showtimes`);
  }
};

const seed = async () => {
  await connectDatabase();

  if (process.env.SEED_ADMIN_PASSWORD) {
    await seedUserIfMissing({
      id: 'u_seed_superadmin',
      name: 'CineVite Super Admin',
      email: process.env.SEED_ADMIN_EMAIL || 'admin@cinevite.local',
      phone: null,
      password: process.env.SEED_ADMIN_PASSWORD,
      role: 'superadmin',
    });
  }

  await seedUserIfMissing({
    id: 'u_admin',
    name: 'Quản Trị Viên Demo',
    email: 'admin@cinevite.demo',
    phone: '0900000001',
    password: process.env.DEMO_ADMIN_PASSWORD || 'Admin@1234',
    role: 'superadmin',
  });

  await seedUserIfMissing({
    id: 'u_manager',
    name: 'Quản Lý Rạp Demo',
    email: 'manager@cinevite.demo',
    phone: '0900000002',
    password: process.env.DEMO_MANAGER_PASSWORD || 'Manager@1234',
    role: 'manager',
  });

  await seedUserIfMissing({
    id: 'u_staff',
    name: 'Nhân Viên Soát Vé Demo',
    email: 'staff@cinevite.demo',
    phone: '0900000003',
    password: process.env.DEMO_STAFF_PASSWORD || 'Staff@1234',
    role: 'staff',
  });

  await seedUserIfMissing({
    id: 'u_customer',
    name: 'Khách Hàng Demo',
    email: 'khachhang@cinevite.demo',
    phone: '0900000000',
    password: process.env.DEMO_USER_PASSWORD || 'Demo@1234',
    role: 'user',
  });

  if (getDbDriver() === 'mysql') {
    await seedMysqlCatalog();
  }

  console.log('Seed completed successfully.');
};

seed()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDatabase();
  });
