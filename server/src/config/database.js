import mysql from "mysql2/promise";

let pool = null;

export const getDbDriver = () => {
  if (process.env.DB_DRIVER) {
    return process.env.DB_DRIVER.toLowerCase();
  }
  return process.env.MYSQL_HOST || process.env.MYSQL_URL ? "mysql" : "memory";
};

export const getPool = () => pool;

export const connectDatabase = async () => {
  const driver = getDbDriver();
  if (driver === "memory") {
    return { driver: "memory" };
  }

  if (pool) return pool;

  const config = process.env.MYSQL_URL
    ? process.env.MYSQL_URL
    : {
        host: process.env.MYSQL_HOST || "127.0.0.1",
        port: Number(process.env.MYSQL_PORT || 3306),
        user: process.env.MYSQL_USER || "root",
        password: process.env.MYSQL_PASSWORD || "",
        database: process.env.MYSQL_DATABASE || "cinevite",
        waitForConnections: true,
        connectionLimit: 10,
        allowPublicKeyRetrieval: process.env.MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL !== "false",
      };

  pool = mysql.createPool(config);
  await pool.query("SELECT 1");
  return pool;
};

export const closeDatabase = async () => {
  if (pool) {
    await pool.end();
    pool = null;
  }
};
