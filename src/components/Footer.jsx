import React from 'react';
import { Link } from 'react-router-dom';
import './Footer.css';

const Footer = () => {
  return (
    <footer className="footer">
      <div className="container footer-container">
        <div className="footer-section">
          <h3 className="footer-title">CineVite</h3>
          <p className="footer-text">Hệ thống đặt vé xem phim trực tuyến hàng đầu với trải nghiệm tuyệt vời nhất.</p>
        </div>
        <div className="footer-section">
          <h4 className="footer-subtitle">Liên kết</h4>
          <ul className="footer-links">
            <li><Link to="/theaters">Hệ thống rạp</Link></li>
            <li><Link to="/movies">Phim đang chiếu</Link></li>
            <li><Link to="/lookup">Tra cứu vé điện tử</Link></li>
          </ul>
        </div>
        <div className="footer-section">
          <h4 className="footer-subtitle">Hỗ trợ</h4>
          <ul className="footer-links">
            <li><Link to="/lookup">Hướng dẫn nhận vé QR</Link></li>
            <li><Link to="/auth">Tài khoản thành viên</Link></li>
          </ul>
        </div>
      </div>
      <div className="footer-bottom">
        <p>&copy; 2026 CineVite. All rights reserved.</p>
      </div>
    </footer>
  );
};

export default Footer;
