-- CineVite MySQL 8.0 Schema (Phase 1: Auth, RBAC & Booking Lookup)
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

CREATE TABLE IF NOT EXISTS bookings (
  id VARCHAR(64) PRIMARY KEY,
  booking_code VARCHAR(32) NOT NULL UNIQUE,
  user_id VARCHAR(64) NULL,
  client_showtime_id VARCHAR(100) NULL,
  movie_title VARCHAR(255) NOT NULL,
  show_date VARCHAR(32) NULL,
  show_time VARCHAR(32) NULL,
  theater_name VARCHAR(150) NULL,
  seat_labels JSON NULL,
  total_amount DECIMAL(12, 2) NOT NULL DEFAULT 0,
  discount DECIMAL(12, 2) NOT NULL DEFAULT 0,
  final_amount DECIMAL(12, 2) NOT NULL DEFAULT 0,
  status ENUM('held', 'pending', 'paid', 'confirmed', 'used', 'cancelled', 'expired') NOT NULL DEFAULT 'pending',
  payment_method VARCHAR(50) NULL,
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
  INDEX idx_booking_lookup (booking_code, customer_email, customer_phone)
);
