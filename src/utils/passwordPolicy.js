export const PASSWORD_RULES = [
  { id: "length", label: "Ít nhất 8 ký tự", test: (p) => p.length >= 8 },
  { id: "lower", label: "Chứa chữ thường (a-z)", test: (p) => /[a-z]/.test(p) },
  { id: "upper", label: "Chứa chữ hoa (A-Z)", test: (p) => /[A-Z]/.test(p) },
  { id: "number", label: "Chứa số (0-9)", test: (p) => /\d/.test(p) },
  { id: "special", label: "Chứa ký tự đặc biệt (!@#$...)", test: (p) => /[^A-Za-z0-9]/.test(p) },
];

export const PASSWORD_POLICY_MESSAGE =
  "Mật khẩu phải có ít nhất 8 ký tự, gồm chữ thường, chữ hoa, số và ký tự đặc biệt";

export const validatePasswordPolicy = (password) => {
  if (!password) return PASSWORD_POLICY_MESSAGE;
  const allPassed = PASSWORD_RULES.every((rule) => rule.test(password));
  return allPassed ? "" : PASSWORD_POLICY_MESSAGE;
};

export const getPasswordStrength = (password) => {
  if (!password) return { score: 0, label: "", color: "" };
  const passed = PASSWORD_RULES.filter((r) => r.test(password)).length;
  if (passed <= 1) return { score: 1, label: "Rất yếu", color: "var(--strength-very-weak, #ef4444)" };
  if (passed === 2) return { score: 2, label: "Yếu", color: "var(--strength-weak, #f97316)" };
  if (passed === 3) return { score: 3, label: "Trung bình", color: "var(--strength-fair, #eab308)" };
  if (passed === 4) return { score: 4, label: "Mạnh", color: "var(--strength-strong, #22c55e)" };
  return { score: 5, label: "Rất mạnh", color: "var(--strength-very-strong, #16a34a)" };
};
