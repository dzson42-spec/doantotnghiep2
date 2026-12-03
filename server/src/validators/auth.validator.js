import Joi from "joi";

// Unified password policy: >= 8 chars, lowercase, uppercase, digit, special char
export const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;
export const PASSWORD_MESSAGE =
  "Mật khẩu phải có ít nhất 8 ký tự, gồm chữ thường, chữ hoa, số và ký tự đặc biệt";

export const registerSchema = Joi.object({
  name: Joi.string().trim().required().messages({
    "string.empty": "Vui lòng nhập họ tên",
    "any.required": "Vui lòng nhập họ tên",
  }),
  email: Joi.string().trim().email({ tlds: { allow: false } }).required().messages({
    "string.email": "Định dạng email không hợp lệ",
    "string.empty": "Vui lòng nhập email",
    "any.required": "Vui lòng nhập email",
  }),
  phone: Joi.string().trim().optional().allow("").messages({
    "string.base": "Số điện thoại không hợp lệ",
  }),
  password: Joi.string().regex(PASSWORD_REGEX).required().messages({
    "string.pattern.base": PASSWORD_MESSAGE,
    "string.empty": "Vui lòng nhập mật khẩu",
    "any.required": "Vui lòng nhập mật khẩu",
  }),
});

export const loginSchema = Joi.object({
  identifier: Joi.string().required().messages({
    "string.empty": "Vui lòng nhập email hoặc số điện thoại",
    "any.required": "Vui lòng nhập email hoặc số điện thoại",
  }),
  password: Joi.string().required().messages({
    "string.empty": "Vui lòng nhập mật khẩu",
    "any.required": "Vui lòng nhập mật khẩu",
  }),
});

export const forgotPasswordSchema = Joi.object({
  email: Joi.string().trim().email({ tlds: { allow: false } }).required().messages({
    "string.email": "Định dạng email không hợp lệ",
    "string.empty": "Vui lòng nhập email",
    "any.required": "Vui lòng nhập email",
  }),
});

export const resetPasswordSchema = Joi.object({
  token: Joi.string().trim().required().messages({
    "string.empty": "Vui lòng nhập mã đặt lại mật khẩu",
    "any.required": "Vui lòng nhập mã đặt lại mật khẩu",
  }),
  password: Joi.string().regex(PASSWORD_REGEX).required().messages({
    "string.pattern.base": PASSWORD_MESSAGE,
    "string.empty": "Vui lòng nhập mật khẩu mới",
    "any.required": "Vui lòng nhập mật khẩu mới",
  }),
});

export const changePasswordSchema = Joi.object({
  currentPassword: Joi.string().required().messages({
    "string.empty": "Vui lòng nhập mật khẩu hiện tại",
    "any.required": "Vui lòng nhập mật khẩu hiện tại",
  }),
  newPassword: Joi.string().regex(PASSWORD_REGEX).required().messages({
    "string.pattern.base": PASSWORD_MESSAGE,
    "string.empty": "Vui lòng nhập mật khẩu mới",
    "any.required": "Vui lòng nhập mật khẩu mới",
  }),
});
