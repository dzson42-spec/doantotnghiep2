-- CineVite MySQL 8.0 Schema (Phase 1 + Phase 2)
CREATE DATABASE IF NOT EXISTS cinevite CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE cinevite;

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  phone VARCHAR(30) UNIQUE NULL,
  address VARCHAR(255) NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('user', 'staff', 'manager', 'admin', 'superadmin') NOT NULL DEFAULT 'user',
  avatar VARCHAR(500) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  is_email_verified TINYINT(1) NOT NULL DEFAULT 0,
  password_reset_token VARCHAR(128) NULL,
  password_reset_expires DATETIME NULL,
  last_login DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id VARCHAR(64) NOT NULL,
  token_hash VARCHAR(128) NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_refresh_user (user_id),
  INDEX idx_refresh_token (token_hash),
  CONSTRAINT fk_refresh_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS movies (
  id VARCHAR(64) PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  duration INT NOT NULL DEFAULT 120,
  genre VARCHAR(255) NULL,
  synopsis TEXT NULL,
  age_rating VARCHAR(20) DEFAULT 'P',
  language VARCHAR(100) DEFAULT 'Tiếng Việt',
  status ENUM('showing', 'upcoming', 'ended') NOT NULL DEFAULT 'showing',
  poster VARCHAR(500) NULL,
  backdrop VARCHAR(500) NULL,
  trailer_url VARCHAR(500) NULL,
  cast_list VARCHAR(500) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS theaters (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  city VARCHAR(100) NOT NULL,
  address VARCHAR(255) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS auditoriums (
  id VARCHAR(64) PRIMARY KEY,
  theater_id VARCHAR(64) NOT NULL,
  name VARCHAR(150) NOT NULL,
  format VARCHAR(30) NOT NULL DEFAULT '2D',
  total_seats INT NOT NULL DEFAULT 96,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  CONSTRAINT fk_aud_theater FOREIGN KEY (theater_id) REFERENCES theaters(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS showtimes (
  id VARCHAR(64) PRIMARY KEY,
  movie_id VARCHAR(64) NOT NULL,
  theater_id VARCHAR(64) NOT NULL,
  auditorium_id VARCHAR(64) NOT NULL,
  format VARCHAR(30) NOT NULL DEFAULT '2D',
  base_price DECIMAL(12, 2) NOT NULL DEFAULT 80000,
  start_time DATETIME NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_showtime_movie_time (movie_id, start_time),
  CONSTRAINT fk_st_movie FOREIGN KEY (movie_id) REFERENCES movies(id) ON DELETE CASCADE,
  CONSTRAINT fk_st_theater FOREIGN KEY (theater_id) REFERENCES theaters(id) ON DELETE CASCADE,
  CONSTRAINT fk_st_aud FOREIGN KEY (auditorium_id) REFERENCES auditoriums(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS seat_locks (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  showtime_id VARCHAR(64) NOT NULL,
  seat_id VARCHAR(16) NOT NULL,
  hold_token VARCHAR(128) NOT NULL,
  user_id VARCHAR(64) NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_showtime_seat_lock (showtime_id, seat_id),
  INDEX idx_lock_expires (expires_at)
);

CREATE TABLE IF NOT EXISTS combos (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  description VARCHAR(500) NULL,
  price DECIMAL(12, 2) NOT NULL,
  original_price DECIMAL(12, 2) NULL,
  image VARCHAR(500) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS promotions (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  type ENUM('percentage', 'fixed') NOT NULL DEFAULT 'fixed',
  value DECIMAL(12, 2) NOT NULL,
  min_order_amount DECIMAL(12, 2) NOT NULL DEFAULT 0,
  max_discount DECIMAL(12, 2) NULL,
  usage_limit INT NOT NULL DEFAULT 100,
  used_count INT NOT NULL DEFAULT 0,
  per_user_limit INT NOT NULL DEFAULT 1,
  start_date DATETIME NOT NULL,
  end_date DATETIME NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS promotion_usages (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  promotion_id VARCHAR(64) NOT NULL,
  user_id VARCHAR(64) NULL,
  customer_email VARCHAR(255) NULL,
  booking_id VARCHAR(64) NOT NULL,
  used_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_promo_usage (promotion_id, user_id, customer_email)
);

CREATE TABLE IF NOT EXISTS bookings (
  id VARCHAR(64) PRIMARY KEY,
  booking_code VARCHAR(32) NOT NULL UNIQUE,
  user_id VARCHAR(64) NULL,
  showtime_id VARCHAR(64) NULL,
  movie_title VARCHAR(255) NOT NULL,
  show_date VARCHAR(32) NULL,
  show_time VARCHAR(32) NULL,
  theater_id VARCHAR(64) NULL,
  theater_name VARCHAR(150) NULL,
  auditorium_name VARCHAR(150) NULL,
  format VARCHAR(30) NULL,
  seat_labels JSON NULL,
  combos_json JSON NULL,
  seat_amount DECIMAL(12, 2) NOT NULL DEFAULT 0,
  combo_amount DECIMAL(12, 2) NOT NULL DEFAULT 0,
  total_amount DECIMAL(12, 2) NOT NULL DEFAULT 0,
  discount DECIMAL(12, 2) NOT NULL DEFAULT 0,
  final_amount DECIMAL(12, 2) NOT NULL DEFAULT 0,
  promo_code VARCHAR(50) NULL,
  status ENUM('held', 'pending', 'paid', 'confirmed', 'used', 'cancelled', 'expired') NOT NULL DEFAULT 'pending',
  payment_method VARCHAR(50) NULL,
  payment_ref VARCHAR(128) NULL,
  qr_token VARCHAR(512) NULL,
  refund_amount DECIMAL(12, 2) NOT NULL DEFAULT 0,
  refund_status VARCHAR(50) NULL,
  customer_name VARCHAR(150) NULL,
  customer_email VARCHAR(255) NULL,
  customer_phone VARCHAR(30) NULL,
  paid_at DATETIME NULL,
  confirmed_at DATETIME NULL,
  used_at DATETIME NULL,
  cancelled_at DATETIME NULL,
  cancel_reason VARCHAR(255) NULL,
  expires_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_booking_lookup (booking_code, customer_email, customer_phone),
  INDEX idx_booking_showtime (showtime_id, status)
);

CREATE TABLE IF NOT EXISTS settings (
  setting_key VARCHAR(100) PRIMARY KEY,
  setting_value JSON NOT NULL,
  description VARCHAR(255) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS chatbot_answers (
  id VARCHAR(64) PRIMARY KEY,
  question VARCHAR(500) NOT NULL,
  keywords_json JSON NOT NULL,
  answer TEXT NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  priority INT NOT NULL DEFAULT 0,
  updated_by VARCHAR(64) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_chatbot_answers_active_priority (is_active, priority)
);

CREATE TABLE IF NOT EXISTS chatbot_conversations (
  id VARCHAR(64) PRIMARY KEY,
  session_id VARCHAR(128) NOT NULL UNIQUE,
  user_id VARCHAR(64) NULL,
  message_count INT NOT NULL DEFAULT 0,
  last_source VARCHAR(32) NULL,
  has_unanswered TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_chatbot_conv_updated (updated_at)
);

CREATE TABLE IF NOT EXISTS chatbot_messages (
  id VARCHAR(64) PRIMARY KEY,
  conversation_id VARCHAR(64) NOT NULL,
  role ENUM('user', 'assistant', 'staff') NOT NULL,
  content TEXT NOT NULL,
  source ENUM('user', 'answer', 'ai', 'error', 'system', 'staff') NOT NULL DEFAULT 'user',
  matched_answer_id VARCHAR(64) NULL,
  is_unanswered TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_chatbot_msg_conv (conversation_id, created_at),
  INDEX idx_chatbot_msg_source (source),
  CONSTRAINT fk_chatbot_msg_conv FOREIGN KEY (conversation_id) REFERENCES chatbot_conversations(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS chatbot_settings (
  setting_key VARCHAR(100) PRIMARY KEY,
  setting_value JSON NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
