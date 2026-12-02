import type { BloodGroup, Gender, PatientRegistrationInput } from './types.ts';

export const GENDERS: readonly Gender[] = ['Female', 'Male', 'Other'];
export const BLOOD_GROUPS: readonly BloodGroup[] = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];
export const CLINIC_SLOTS: readonly string[] = [
  '09:00 AM',
  '09:30 AM',
  '10:00 AM',
  '10:30 AM',
  '11:00 AM',
  '11:30 AM',
  '02:00 PM',
  '02:30 PM',
  '03:00 PM',
  '03:30 PM',
  '04:00 PM',
  '04:30 PM',
];

export const PAYMENT_METHODS = [
  'UPI',
  'Credit / debit card',
  'Cash at counter',
  'Health insurance',
] as const;

export function normalizeEmail(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

export function digitsOnly(value: unknown): string {
  return String(value ?? '').replace(/\D/g, '');
}

export function normalizePhone(value: unknown): string {
  const digits = digitsOnly(value);
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export function isValidEmail(value: unknown): boolean {
  const email = normalizeEmail(value);
  if (!email || email.length > 254) {
    return false;
  }
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

export function isValidPhone(value: unknown): boolean {
  const raw = String(value ?? '').trim();
  if (!raw || !/^\+?[\d\s\-()]+$/.test(raw)) {
    return false;
  }
  const digits = digitsOnly(raw);
  return !(digits.length < 10 || digits.length > 15 || /^(\d)\1+$/.test(digits));
}

export function computeAgeFromDob(dob: unknown, now = new Date()): number | null {
  const raw = String(dob ?? '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  const curYear = now.getUTCFullYear();
  const curMonth = now.getUTCMonth();
  const curDay = now.getUTCDate();
  const today = new Date(Date.UTC(curYear, curMonth, curDay));
  if (parsed.getTime() > today.getTime()) {
    return null;
  }
  let age = curYear - year;
  if (curMonth < month - 1 || (curMonth === month - 1 && curDay < day)) {
    age -= 1;
  }
  if (age < 0 || age > 125) {
    return null;
  }
  return age;
}

export function validatePasswordStrength(password: unknown): {
  valid: boolean;
  checks: {
    minLength: boolean;
    hasUpper: boolean;
    hasLower: boolean;
    hasDigit: boolean;
  };
  message?: string;
} {
  const pw = String(password ?? '');
  const checks = {
    minLength: pw.length >= 8,
    hasUpper: /[A-Z]/.test(pw),
    hasLower: /[a-z]/.test(pw),
    hasDigit: /\d/.test(pw),
  };
  const valid = checks.minLength && checks.hasUpper && checks.hasLower && checks.hasDigit;
  return {
    valid,
    checks,
    message: valid
      ? undefined
      : 'Password must be at least 8 characters and include uppercase, lowercase, and a number.',
  };
}

export function validateRegistrationInput(
  input: PatientRegistrationInput,
  mode: 'self' | 'staff',
  now = new Date()
): {
  valid: boolean;
  errors: Record<string, string>;
  resolvedAge: number | null;
} {
  const errors: Record<string, string> = {};
  const name = String(input.name ?? '').trim();
  if (name.length < 2) {
    errors.name = 'Enter the patient’s full name (at least 2 characters).';
  } else if (name.length > 100) {
    errors.name = 'Full name must be 100 characters or fewer.';
  } else if (!/[a-zA-Z]/.test(name)) {
    errors.name = 'Full name must contain alphabetic characters.';
  }

  const email = normalizeEmail(input.email);
  if (!email) {
    errors.email = 'Email address is required.';
  } else if (!isValidEmail(email)) {
    errors.email = 'Enter a valid email address (e.g. name@domain.com).';
  }

  const phone = String(input.phone ?? '').trim();
  if (!phone) {
    errors.phone = 'Mobile or contact number is required.';
  } else if (!isValidPhone(phone)) {
    errors.phone = 'Enter a valid 10 to 15 digit phone number.';
  }

  let resolvedAge: number | null = null;
  const dob = String(input.dob ?? '').trim();
  if (dob) {
    const computed = computeAgeFromDob(dob, now);
    if (computed === null) {
      errors.dob = 'Enter a valid past date of birth (age 0–125).';
    } else {
      resolvedAge = computed;
    }
  } else if (
    input.age !== undefined &&
    input.age !== null &&
    String(input.age).trim() !== ''
  ) {
    const ageNum = Number(input.age);
    if (!Number.isInteger(ageNum) || ageNum < 0 || ageNum > 125) {
      errors.age = 'Age must be a whole number between 0 and 125.';
    } else {
      resolvedAge = ageNum;
    }
  } else if (mode === 'self') {
    errors.dob = 'Date of birth is required.';
  } else {
    errors.age = 'Enter a date of birth or valid age (0–125).';
  }

  if (!GENDERS.includes(input.gender as Gender)) {
    errors.gender = 'Select a gender option.';
  }
  if (!BLOOD_GROUPS.includes(input.blood as BloodGroup)) {
    errors.blood = 'Select a valid blood group.';
  }

  const emergencyPhone = String(input.emergencyContactPhone ?? '').trim();
  if (emergencyPhone && !isValidPhone(emergencyPhone)) {
    errors.emergencyContactPhone =
      'Emergency contact phone must be a valid 10 to 15 digit number.';
  }

  if (mode === 'self') {
    const pwCheck = validatePasswordStrength(input.password ?? '');
    if (!pwCheck.valid && pwCheck.message) {
      errors.password = pwCheck.message;
    }
    if ((input.password ?? '') !== (input.confirmPassword ?? '')) {
      errors.confirmPassword = 'Passwords do not match.';
    }
    if (!input.consent) {
      errors.consent = 'Confirm consent to create your electronic health record.';
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    resolvedAge,
  };
}

export function isoDateOffset(daysOffset = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + daysOffset);
  return date.toISOString().slice(0, 10);
}

export function formatInr(amount: number): string {
  return `₹${Number(amount).toLocaleString('en-IN')}`;
}
