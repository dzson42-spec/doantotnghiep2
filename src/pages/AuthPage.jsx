import React, { useState, useEffect } from "react";
import { ArrowLeft, Film, Eye, EyeOff, Check, X, Loader2 } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { forgotPassword, login, register, resetPassword } from "../lib/api";
import {
  PASSWORD_RULES,
  getPasswordStrength,
  validatePasswordPolicy,
} from "../utils/passwordPolicy";
import "./AuthPage.css";

const AuthPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [isLogin, setIsLogin] = useState(
    searchParams.get("mode") === "register" || searchParams.get("email") ? false : true
  );
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState(searchParams.get("email") || "");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resetToken, setResetToken] = useState(searchParams.get("token") || "");
  const [isResetStep, setIsResetStep] = useState(Boolean(searchParams.get("token")));
  const [resetPasswordValue, setResetPasswordValue] = useState("");

  // Redirect if already logged in
  useEffect(() => {
    const userStr = localStorage.getItem("currentUser");
    if (userStr) {
      try {
        const u = JSON.parse(userStr);
        if (["admin", "superadmin"].includes(u.role)) {
          navigate("/admin");
          return;
        }
      } catch {
        // ignore
      }
      navigate("/account");
    }
  }, [navigate]);

  // Sync mode from URL
  useEffect(() => {
    const mode = searchParams.get("mode");
    if (mode === "register") {
      setIsLogin(false);
      setIsForgotPassword(false);
    } else if (mode === "login") {
      setIsLogin(true);
      setIsForgotPassword(false);
    }
  }, [searchParams]);

  const validateRegisterForm = () => {
    const errors = {};
    if (!name.trim()) errors.name = "Vui lòng nhập họ tên";
    if (!email.trim()) {
      errors.email = "Vui lòng nhập email";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.email = "Định dạng email không hợp lệ";
    }
    if (phone && !/^(0|\+84)[0-9]{9,10}$/.test(phone.replace(/\s/g, ''))) {
      errors.phone = "Số điện thoại không hợp lệ";
    }
    const passwordErr = validatePasswordPolicy(password);
    if (passwordErr) {
      errors.password = passwordErr;
    }
    if (password !== confirmPassword) {
      errors.confirmPassword = "Mật khẩu xác nhận không khớp";
    }
    return errors;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setFieldErrors({});

    if (!isLogin) {
      const errors = validateRegisterForm();
      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors);
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const user = isLogin
        ? await login(email, password)
        : await register(name, email, password, phone);
      localStorage.setItem("currentUser", JSON.stringify(user));
      if (rememberMe) {
        localStorage.setItem("cinevite_remember_me", "true");
      }
      window.dispatchEvent(new Event("authChange"));
      if (["admin", "superadmin"].includes(user?.role)) {
        const token = localStorage.getItem("cinevite_access_token");
        if (token) localStorage.setItem("cinevite_admin_access_token", token);
        navigate("/admin");
      } else {
        navigate("/");
      }
    } catch (err) {
      setError(err.message || "Đã xảy ra lỗi, vui lòng thử lại");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotPassword = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setIsSubmitting(true);
    try {
      const serverMsg = await forgotPassword(email);
      setIsResetStep(true);
      setMessage(serverMsg);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPassword = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");
    const passwordErr = validatePasswordPolicy(resetPasswordValue);
    if (passwordErr) {
      setError(passwordErr);
      return;
    }
    setIsSubmitting(true);
    try {
      await resetPassword(resetToken, resetPasswordValue);
      setMessage("Đổi mật khẩu thành công. Bạn có thể đăng nhập lại.");
      setIsResetStep(false);
      setIsForgotPassword(false);
      setIsLogin(true);
      setResetToken("");
      setResetPasswordValue("");
    } catch (err) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const switchMode = () => {
    setError("");
    setMessage("");
    setFieldErrors({});
    setPassword("");
    setConfirmPassword("");
    if (isForgotPassword) {
      setIsForgotPassword(false);
      setIsResetStep(false);
      setIsLogin(true);
      setResetToken("");
      setResetPasswordValue("");
      return;
    }
    setIsLogin((current) => !current);
  };

  const passwordStrength = getPasswordStrength(password);

  const title = isForgotPassword
    ? "Đặt lại mật khẩu"
    : isLogin
      ? "Chào mừng trở lại"
      : "Tạo tài khoản mới";
  const submitLabel = isSubmitting
    ? "Đang xử lý..."
    : isForgotPassword
      ? isResetStep
        ? "Đổi mật khẩu"
        : "Gửi mã đặt lại"
      : isLogin
        ? "Đăng nhập"
        : "Tạo tài khoản";

  return (
    <div className="auth-page animate-fade-in">
      <div className="auth-page-layout">
        <section className="auth-page-intro">
          <Link to="/" className="auth-back-link">
            <ArrowLeft size={18} /> Về trang chủ
          </Link>
          <div className="auth-page-brand">
            <Film size={30} /> CineVite
          </div>
          <h1>Đặt vé hay, bắt đầu từ đây.</h1>
          <p>
            Lưu thông tin đặt vé và trải nghiệm điện ảnh thuận tiện hơn với tài
            khoản CineVite.
          </p>
        </section>

        <section className="auth-card">
          <div className="auth-card-heading">
            <span className="auth-kicker">TÀI KHOẢN CINEVITE</span>
            <h2>{title}</h2>
            <p>
              {isForgotPassword
                ? "Nhập email để nhận mã đặt lại mật khẩu."
                : isLogin
                  ? "Đăng nhập để tiếp tục đặt vé."
                  : "Đăng ký nhanh để bắt đầu đặt vé."}
            </p>
          </div>
          {error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}
          {message && (
            <div className="auth-success" role="status">
              {message}
            </div>
          )}

          <form
            className="auth-form"
            onSubmit={
              isForgotPassword
                ? isResetStep
                  ? handleResetPassword
                  : handleForgotPassword
                : handleSubmit
            }
          >
            {/* --- Registration: Name --- */}
            {!isLogin && !isForgotPassword && (
              <div className={`form-group ${fieldErrors.name ? 'has-error' : ''}`}>
                <label htmlFor="auth-name">Họ tên <span className="required">*</span></label>
                <input
                  id="auth-name"
                  type="text"
                  placeholder="Nhập họ tên"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
                {fieldErrors.name && <span className="field-error">{fieldErrors.name}</span>}
              </div>
            )}

            {/* --- Registration: Phone --- */}
            {!isLogin && !isForgotPassword && (
              <div className={`form-group ${fieldErrors.phone ? 'has-error' : ''}`}>
                <label htmlFor="auth-phone">Số điện thoại</label>
                <input
                  id="auth-phone"
                  type="tel"
                  placeholder="VD: 0901234567"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
                {fieldErrors.phone && <span className="field-error">{fieldErrors.phone}</span>}
              </div>
            )}

            {/* --- Email --- */}
            <div className={`form-group ${fieldErrors.email ? 'has-error' : ''}`}>
              <label htmlFor="auth-email">
                {isLogin && !isForgotPassword
                  ? "Email hoặc số điện thoại"
                  : "Email"}
                {!isLogin && !isForgotPassword && <span className="required">*</span>}
              </label>
              <input
                id="auth-email"
                type={isLogin && !isForgotPassword ? "text" : "email"}
                placeholder={
                  isLogin && !isForgotPassword
                    ? "Email hoặc số điện thoại"
                    : "you@example.com"
                }
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              {fieldErrors.email && <span className="field-error">{fieldErrors.email}</span>}
            </div>

            {/* --- Forgot Password: Reset Token --- */}
            {isForgotPassword && isResetStep && (
              <div className="form-group">
                <label htmlFor="reset-token">Mã đặt lại (từ email)</label>
                <input
                  id="reset-token"
                  placeholder="Nhập mã đặt lại đã gửi qua email"
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  required
                />
              </div>
            )}
            {isForgotPassword && isResetStep && (
              <div className="form-group">
                <label htmlFor="reset-password">Mật khẩu mới</label>
                <input
                  id="reset-password"
                  type="password"
                  placeholder="Tối thiểu 8 ký tự, gồm hoa, thường, số, ký tự đặc biệt"
                  value={resetPasswordValue}
                  onChange={(e) => setResetPasswordValue(e.target.value)}
                  required
                />
              </div>
            )}

            {/* --- Password --- */}
            {!isForgotPassword && (
              <div className={`form-group ${fieldErrors.password ? 'has-error' : ''}`}>
                <label htmlFor="auth-password">Mật khẩu {!isLogin && <span className="required">*</span>}</label>
                <div className="password-input-wrapper">
                  <input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Tối thiểu 8 ký tự"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowPassword(!showPassword)}
                    tabIndex={-1}
                    aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {fieldErrors.password && <span className="field-error">{fieldErrors.password}</span>}

                {/* Password strength indicator - only on register */}
                {!isLogin && password && (
                  <div className="password-strength">
                    <div className="strength-bar-track">
                      {[1, 2, 3, 4, 5].map((level) => (
                        <div
                          key={level}
                          className={`strength-bar-segment ${passwordStrength.score >= level ? 'active' : ''}`}
                          style={passwordStrength.score >= level ? { backgroundColor: passwordStrength.color } : {}}
                        />
                      ))}
                    </div>
                    <span className="strength-label" style={{ color: passwordStrength.color }}>
                      {passwordStrength.label}
                    </span>
                    <ul className="password-rules">
                      {PASSWORD_RULES.map((rule) => (
                        <li key={rule.id} className={rule.test(password) ? 'rule-pass' : 'rule-fail'}>
                          {rule.test(password) ? <Check size={14} /> : <X size={14} />}
                          {rule.label}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* --- Confirm Password (register only) --- */}
            {!isLogin && !isForgotPassword && (
              <div className={`form-group ${fieldErrors.confirmPassword ? 'has-error' : ''}`}>
                <label htmlFor="auth-confirm-password">Xác nhận mật khẩu <span className="required">*</span></label>
                <div className="password-input-wrapper">
                  <input
                    id="auth-confirm-password"
                    type={showConfirmPassword ? "text" : "password"}
                    placeholder="Nhập lại mật khẩu"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    tabIndex={-1}
                    aria-label={showConfirmPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                  >
                    {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {fieldErrors.confirmPassword && <span className="field-error">{fieldErrors.confirmPassword}</span>}
                {!fieldErrors.confirmPassword && confirmPassword && password === confirmPassword && (
                  <span className="field-success"><Check size={14} /> Mật khẩu khớp</span>
                )}
              </div>
            )}

            {/* --- Remember Me (login only) --- */}
            {isLogin && !isForgotPassword && (
              <div className="form-group-inline">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />
                  <span className="checkbox-custom"></span>
                  Ghi nhớ đăng nhập
                </label>
              </div>
            )}

            <button
              type="submit"
              className="btn btn-primary btn-full"
              disabled={isSubmitting}
            >
              {isSubmitting && <Loader2 size={18} className="spin-icon" />}
              {submitLabel}
            </button>
          </form>

          {isLogin && !isForgotPassword && (
            <button
              className="switch-btn auth-forgot"
              type="button"
              onClick={() => {
                setIsForgotPassword(true);
                setError("");
                setMessage("");
              }}
            >
              Quên mật khẩu?
            </button>
          )}

          <p className="auth-switch">
            {isForgotPassword
              ? "Đã nhớ mật khẩu? "
              : isLogin
                ? "Chưa có tài khoản? "
                : "Đã có tài khoản? "}
            <button className="switch-btn" type="button" onClick={switchMode}>
              {isForgotPassword
                ? "Đăng nhập"
                : isLogin
                  ? "Đăng ký ngay"
                  : "Đăng nhập"}
            </button>
          </p>
        </section>
      </div>
    </div>
  );
};

export default AuthPage;
