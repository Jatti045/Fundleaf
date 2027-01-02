/**
 * Shared validation helpers.
 *
 * Every auth screen (login, signup, forgot-password, reset-password) and
 * every CRUD hook (budget, transaction) now calls into these pure functions
 * instead of duplicating regex / length checks inline.
 *
 * Each validator returns `{ valid: true }` or `{ valid: false, message }`.
 */

import {
  PASSWORD_MIN_LENGTH,
  MAX_TRANSACTION_AMOUNT,
} from "@/constants/appConfig";

// ── Primitives ───────────────────────────────────────────────────────────────

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface ValidationResult {
  valid: boolean;
  message?: string;
}

export const validateEmail = (email: string): ValidationResult => {
  if (!email.trim()) return { valid: false, message: "Email is required" };
  if (!EMAIL_REGEX.test(email.trim()))
    return { valid: false, message: "Please enter a valid email address" };
  return { valid: true };
};

export const validatePassword = (password: string): ValidationResult => {
  if (!password) return { valid: false, message: "Password is required" };
  if (password.length < PASSWORD_MIN_LENGTH)
    return {
      valid: false,
      message: `Password must be at least ${PASSWORD_MIN_LENGTH} characters`,
    };
  return { valid: true };
};

/**
 * Normalizes a user-supplied email for transmission/storage: trims surrounding
 * whitespace and lowercases the address. Shared by every auth flow that sends
 * an email (login, forgot password, OTP, reset password).
 */
export const normalizeEmail = (email: string): string =>
  email.trim().toLowerCase();

// ── Composite form validators ────────────────────────────────────────────────

export const validateLoginForm = (
  email: string,
  password: string,
): ValidationResult => {
  if (!email.trim() || !password.trim())
    return { valid: false, message: "Please fill in all fields" };
  const emailCheck = validateEmail(email);
  if (!emailCheck.valid) return emailCheck;
  const pwCheck = validatePassword(password);
  if (!pwCheck.valid) return pwCheck;
  return { valid: true };
};

export const validateSignupForm = (
  username: string,
  email: string,
  password: string,
  confirmPassword: string,
): ValidationResult => {
  if (
    !username.trim() ||
    !email.trim() ||
    !password.trim() ||
    !confirmPassword.trim()
  )
    return { valid: false, message: "Please fill in all fields" };
  const emailCheck = validateEmail(email);
  if (!emailCheck.valid) return emailCheck;
  const pwCheck = validatePassword(password);
  if (!pwCheck.valid) return pwCheck;
  if (password !== confirmPassword)
    return { valid: false, message: "Passwords do not match" };
  return { valid: true };
};

export const validateResetPasswordForm = (
  newPassword: string,
  confirmPassword: string,
): ValidationResult => {
  if (!newPassword || !confirmPassword)
    return { valid: false, message: "Please fill both password fields" };
  const pwCheck = validatePassword(newPassword);
  if (!pwCheck.valid) return pwCheck;
  if (newPassword !== confirmPassword)
    return { valid: false, message: "Passwords do not match" };
  return { valid: true };
};

// ── Budget & Transaction field validators ────────────────────────────────────

export const validateBudgetForm = (
  category: string,
  limit: string,
): ValidationResult => {
  if (!category.trim() || !limit.trim())
    return {
      valid: false,
      message: "Please enter category and limit",
    };
  const parsed = Number(limit);
  if (!Number.isFinite(parsed) || parsed < 0.01)
    return { valid: false, message: "Please enter a valid numeric limit" };
  return { valid: true };
};

export const validateTransactionAmount = (
  amountStr: string,
): ValidationResult => {
  const text = amountStr.trim();
  const amount = Number(text);
  if (
    !/^\+?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) ||
    amount < 0.01 ||
    amount > MAX_TRANSACTION_AMOUNT
  )
    return {
      valid: false,
      message: `Enter a decimal amount between 0.01 and ${MAX_TRANSACTION_AMOUNT.toLocaleString()}.`,
    };
  return { valid: true };
};
