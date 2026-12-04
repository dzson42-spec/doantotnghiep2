import React from "react";
import { Link } from "react-router-dom";
import { Film, Home as HomeIcon } from "lucide-react";

const NotFound = () => {
  return (
    <div
      className="container animate-fade-in"
      style={{
        minHeight: "65vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        textAlign: "center",
        padding: "3rem 1.5rem",
      }}
    >
      <Film size={56} style={{ color: "hsl(var(--color-primary))", marginBottom: "1rem" }} />
      <h1 style={{ fontSize: "3rem", margin: "0 0 0.5rem" }}>404</h1>
      <h2 style={{ margin: "0 0 0.75rem" }}>Không tìm thấy trang bạn yêu cầu</h2>
      <p style={{ color: "hsl(var(--color-text-secondary))", maxWidth: "460px", marginBottom: "1.5rem" }}>
        Đường dẫn có thể đã bị thay đổi hoặc không tồn tại trên hệ thống CineVite.
      </p>
      <Link to="/" className="btn btn-primary" style={{ display: "inline-flex", alignItems: "center", gap: "8px" }}>
        <HomeIcon size={18} /> Quay về Trang Chủ
      </Link>
    </div>
  );
};

export default NotFound;
