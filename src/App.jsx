import React, { useEffect } from "react";
import { BrowserRouter as Router, Routes, Route, Outlet, useLocation } from "react-router-dom";
import Header from "./components/Header";
import Footer from "./components/Footer";
import ChatWidget from "./components/ChatWidget";
import Home from "./pages/Home";
import MovieDetail from "./pages/MovieDetail";
import SeatSelection from "./pages/SeatSelection";
import Checkout from "./pages/Checkout";
import MoviesList from "./pages/MoviesList";
import TheatersList from "./pages/TheatersList";
import AuthPage from "./pages/AuthPage";
import AccountPage from "./pages/AccountPage";
import AdminApp from "./pages/AdminApp";
import OrderLookup from "./pages/OrderLookup";
import NotFound from "./pages/NotFound";
import "./App.css";

const ROUTE_META = {
  "/": {
    title: "CineVite - Đặt Vé Xem Phim Trực Tuyến",
    description: "Khám phá phim đang chiếu, chọn rạp, giữ ghế 5 phút và nhận vé QR điện tử tại CineVite.",
  },
  "/movies": {
    title: "Danh Sách Phim | CineVite",
    description: "Xem lịch chiếu các bộ phim mới nhất đang chiếu và sắp chiếu tại CineVite.",
  },
  "/theaters": {
    title: "Hệ Thống Rạp Chiếu | CineVite",
    description: "Tra cứu địa chỉ các cụm rạp CineVite trên toàn quốc.",
  },
  "/lookup": {
    title: "Tra Cứu Vé Điện Tử | CineVite",
    description: "Kiểm tra trạng thái vé và lấy mã QR vào rạp bằng mã đặt vé và thông tin liên hệ.",
  },
  "/auth": {
    title: "Đăng Nhập & Đăng Ký | CineVite",
    description: "Đăng nhập hoặc tạo tài khoản thành viên CineVite để quản lý vé đã đặt.",
  },
  "/account": {
    title: "Tài Khoản Của Tôi | CineVite",
    description: "Quản lý hồ sơ cá nhân và lịch sử vé xem phim tại CineVite.",
  },
  "/checkout": {
    title: "Thanh Toán Vé | CineVite",
    description: "Chọn combo bắp nước, áp dụng mã khuyến mãi và hoàn tất thanh toán vé CineVite.",
  },
};

const ClientLayout = () => {
  const location = useLocation();

  useEffect(() => {
    const meta = ROUTE_META[location.pathname] || {
      title: "CineVite - Hệ Thống Đặt Vé Xem Phim",
      description: "Đặt vé xem phim trực tuyến nhanh chóng và an toàn cùng CineVite.",
    };
    document.title = meta.title;
    const descEl = document.querySelector('meta[name="description"]');
    if (descEl) descEl.setAttribute("content", meta.description);
  }, [location.pathname]);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return undefined;
    const targets = document.querySelectorAll(".reveal-on-scroll, .movie-card, .theater-card");
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08 },
    );
    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [location.pathname]);

  return (
    <div className="app-wrapper">
      <Header />
      <main className="main-content">
        <Outlet />
      </main>
      <Footer />
      <ChatWidget />
    </div>
  );
};

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/admin/*" element={<AdminApp />} />
        <Route element={<ClientLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/account" element={<AccountPage />} />
          <Route path="/movies" element={<MoviesList />} />
          <Route path="/theaters" element={<TheatersList />} />
          <Route path="/lookup" element={<OrderLookup />} />
          <Route path="/movie/:id" element={<MovieDetail />} />
          <Route path="/book/:id" element={<SeatSelection />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Router>
  );
}

export default App;
