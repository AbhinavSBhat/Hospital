import { useId, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import type {
  BloodGroup,
  Gender,
  PatientRecord,
  PatientRegistrationFormValues,
  RegistrationActionResult,
  SafeUser,
} from '../types';

const GENDERS: readonly Gender[] = ['Female', 'Male', 'Other'];
const BLOOD_GROUPS: readonly BloodGroup[] = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];

function initialFormValues(): PatientRegistrationFormValues {
  return {
    name: '',
    email: '',
    phone: '',
    dob: '',
    age: '',
    gender: 'Female',
    blood: 'O+',
    address: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
    hist: '',
    password: '',
    confirmPassword: '',
    consent: false,
  };
}

function computeAge(dob: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob.trim());
  if (!match) return null;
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
  const now = new Date();
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (parsed.getTime() > today.getTime()) return null;
  let age = now.getUTCFullYear() - year;
  if (
    now.getUTCMonth() < month - 1 ||
    (now.getUTCMonth() === month - 1 && now.getUTCDate() < day)
  ) {
    age -= 1;
  }
  return age >= 0 && age <= 125 ? age : null;
}

function passwordChecks(password: string) {
  return {
    minLength: password.length >= 8,
    hasUpper: /[A-Z]/.test(password),
    hasLower: /[a-z]/.test(password),
    hasDigit: /\d/.test(password),
  };
}

interface PatientRegistrationFormProps {
  mode: 'self' | 'staff';
  compact?: boolean;
  onSubmit: (values: PatientRegistrationFormValues) => Promise<RegistrationActionResult>;
  onEnterPortal?: (user: SafeUser, token?: string) => void;
  onBookNow?: (user: SafeUser, token?: string) => void;
  onSwitchToLogin?: () => void;
}

export function PatientRegistrationForm({
  mode,
  compact = false,
  onSubmit,
  onEnterPortal,
  onBookNow,
  onSwitchToLogin,
}: PatientRegistrationFormProps) {
  const idPrefix = useId();
  const [values, setValues] = useState<PatientRegistrationFormValues>(initialFormValues);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showPw, setShowPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState<{
    patient: PatientRecord;
    user: SafeUser;
    token?: string;
  } | null>(null);

  const computedAge = values.dob ? computeAge(values.dob) : null;
  const pwCheck = passwordChecks(values.password);

  const updateField = <K extends keyof PatientRegistrationFormValues>(
    field: K,
    value: PatientRegistrationFormValues[K]
  ) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field] || errors.form) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        delete next.form;
        return next;
      });
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      const result = await onSubmit(values);
      if (result.ok && result.patient && result.user) {
        setConfirmed({ patient: result.patient, user: result.user, token: result.token });
        setValues(initialFormValues());
        setErrors({});
      } else {
        setErrors(
          result.errors || { form: result.errorMessage || 'Could not complete registration.' }
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmed) {
    return (
      <div
        className="rounded-xl border border-[#dde3ec] bg-white p-6 dark:border-[#26304a] dark:bg-[#121826]"
        role="status"
        aria-live="polite"
      >
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#0a7a45] dark:text-[#5fdb9b]" />
          <div className="min-w-0 flex-1">
            <h3 className="text-xl font-semibold text-[#101828] dark:text-[#e8edf6]">
              Patient registration confirmed
            </h3>
            <p className="mt-1 text-sm text-[#5b6678] dark:text-[#98a3b8]">
              Electronic health record and portal login are active immediately.
            </p>
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-1 gap-4 border-y border-[#dde3ec] py-4 sm:grid-cols-3 dark:border-[#26304a]">
          <div>
            <dt className="text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]">Patient ID</dt>
            <dd className="font-mono-tabular mt-1 text-base font-semibold text-[#2556e0] dark:text-[#6b93ff]">
              {confirmed.patient.pid}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]">Patient name</dt>
            <dd className="mt-1 text-sm font-semibold text-[#101828] dark:text-[#e8edf6]">
              {confirmed.patient.name}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]">Login email</dt>
            <dd className="mt-1 truncate text-sm text-[#101828] dark:text-[#e8edf6]">
              {confirmed.patient.email}
            </dd>
          </div>
        </dl>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          {onBookNow && (
            <button
              type="button"
              onClick={() => onBookNow(confirmed.user, confirmed.token)}
              className="inline-flex items-center gap-2 rounded-lg bg-[#2556e0] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1e46bd] whitespace-nowrap shrink-0 dark:bg-[#6b93ff] dark:text-[#0b0f17] dark:hover:bg-[#82a5ff]"
            >
              Book first appointment
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
          {onEnterPortal && (
            <button
              type="button"
              onClick={() => onEnterPortal(confirmed.user, confirmed.token)}
              className="inline-flex items-center rounded-lg border border-[#dde3ec] px-4 py-2.5 text-sm font-medium text-[#101828] transition-colors hover:bg-[#f6f8fb] whitespace-nowrap shrink-0 dark:border-[#26304a] dark:text-[#e8edf6] dark:hover:bg-[#182033]"
            >
              Open patient overview
            </button>
          )}
          <button
            type="button"
            onClick={() => setConfirmed(null)}
            className="text-sm font-medium text-[#5b6678] hover:text-[#101828] dark:text-[#98a3b8] dark:hover:text-[#e8edf6]"
          >
            Register another patient
          </button>
        </div>
      </div>
    );
  }

  const inputClass = (hasError?: string) =>
    `w-full rounded-lg border px-3 py-2 text-sm bg-[#f6f8fb] text-[#101828] placeholder:text-[#5b6678]/70 focus-visible:outline-2 focus-visible:outline-[#2556e0] dark:bg-[#182033] dark:text-[#e8edf6] dark:placeholder:text-[#98a3b8]/60 dark:focus-visible:outline-[#6b93ff] ${
      hasError ? 'border-[#b42318] dark:border-[#ff8d82]' : 'border-[#dde3ec] dark:border-[#26304a]'
    }`;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className={compact ? 'grid gap-4' : 'grid gap-5'}
      aria-label="Patient registration form"
    >
      {errors.form && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-[#b42318]/30 bg-[#fde4e1] px-3.5 py-2.5 text-sm text-[#b42318] dark:border-[#ff8d82]/30 dark:bg-[#3a1512] dark:text-[#ff8d82]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errors.form}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor={`${idPrefix}-name`}
            className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]"
          >
            Full legal name *
          </label>
          <input
            id={`${idPrefix}-name`}
            type="text"
            required
            autoComplete="name"
            placeholder="e.g. Kavya Rao"
            value={values.name}
            onChange={(e) => updateField('name', e.target.value)}
            className={inputClass(errors.name)}
            aria-invalid={!!errors.name}
          />
          {errors.name && (
            <p className="mt-1 text-xs text-[#b42318] dark:text-[#ff8d82]">{errors.name}</p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-email`}
            className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]"
          >
            Email address *
          </label>
          <input
            id={`${idPrefix}-email`}
            type="email"
            required
            autoComplete="email"
            placeholder="name@example.com"
            value={values.email}
            onChange={(e) => updateField('email', e.target.value)}
            className={inputClass(errors.email)}
            aria-invalid={!!errors.email}
          />
          {errors.email && (
            <p className="mt-1 text-xs text-[#b42318] dark:text-[#ff8d82]">{errors.email}</p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-phone`}
            className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]"
          >
            Mobile number *
          </label>
          <input
            id={`${idPrefix}-phone`}
            type="tel"
            required
            autoComplete="tel"
            placeholder="+91 98450 00000"
            value={values.phone}
            onChange={(e) => updateField('phone', e.target.value)}
            className={inputClass(errors.phone)}
            aria-invalid={!!errors.phone}
          />
          {errors.phone && (
            <p className="mt-1 text-xs text-[#b42318] dark:text-[#ff8d82]">{errors.phone}</p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-dob`}
            className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]"
          >
            Date of birth {mode === 'self' ? '*' : ''}
            {computedAge !== null ? (
              <span className="font-mono-tabular ml-1.5 text-[#2556e0] dark:text-[#6b93ff]">
                ({computedAge} yrs)
              </span>
            ) : null}
          </label>
          <input
            id={`${idPrefix}-dob`}
            type="date"
            required={mode === 'self'}
            value={values.dob}
            onChange={(e) => updateField('dob', e.target.value)}
            className={inputClass(errors.dob || errors.age)}
            aria-invalid={!!(errors.dob || errors.age)}
          />
          {(errors.dob || errors.age) && (
            <p className="mt-1 text-xs text-[#b42318] dark:text-[#ff8d82]">
              {errors.dob || errors.age}
            </p>
          )}
        </div>

        {mode === 'staff' && (
          <div>
            <label
              htmlFor={`${idPrefix}-age`}
              className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]"
            >
              Or enter age (if DOB unknown)
            </label>
            <input
              id={`${idPrefix}-age`}
              type="number"
              min={0}
              max={125}
              placeholder="e.g. 34"
              value={values.age}
              onChange={(e) => updateField('age', e.target.value)}
              className={inputClass(errors.age)}
            />
          </div>
        )}

        <div>
          <label
            htmlFor={`${idPrefix}-gender`}
            className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]"
          >
            Gender *
          </label>
          <select
            id={`${idPrefix}-gender`}
            value={values.gender}
            onChange={(e) => updateField('gender', e.target.value as Gender)}
            className={inputClass(errors.gender)}
          >
            {GENDERS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          {errors.gender && (
            <p className="mt-1 text-xs text-[#b42318] dark:text-[#ff8d82]">{errors.gender}</p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-blood`}
            className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]"
          >
            Blood group *
          </label>
          <select
            id={`${idPrefix}-blood`}
            value={values.blood}
            onChange={(e) => updateField('blood', e.target.value as BloodGroup)}
            className={inputClass(errors.blood)}
          >
            {BLOOD_GROUPS.map((bg) => (
              <option key={bg} value={bg}>
                {bg}
              </option>
            ))}
          </select>
          {errors.blood && (
            <p className="mt-1 text-xs text-[#b42318] dark:text-[#ff8d82]">{errors.blood}</p>
          )}
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-ecname`}
            className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]"
          >
            Emergency contact name
          </label>
          <input
            id={`${idPrefix}-ecname`}
            type="text"
            placeholder="Full name"
            value={values.emergencyContactName}
            onChange={(e) => updateField('emergencyContactName', e.target.value)}
            className={inputClass()}
          />
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-ecphone`}
            className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]"
          >
            Emergency contact phone
          </label>
          <input
            id={`${idPrefix}-ecphone`}
            type="tel"
            placeholder="+91 98450 00001"
            value={values.emergencyContactPhone}
            onChange={(e) => updateField('emergencyContactPhone', e.target.value)}
            className={inputClass(errors.emergencyContactPhone)}
            aria-invalid={!!errors.emergencyContactPhone}
          />
          {errors.emergencyContactPhone && (
            <p className="mt-1 text-xs text-[#b42318] dark:text-[#ff8d82]">
              {errors.emergencyContactPhone}
            </p>
          )}
        </div>
      </div>

      <div>
        <label
          htmlFor={`${idPrefix}-address`}
          className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]"
        >
          Residential address
        </label>
        <input
          id={`${idPrefix}-address`}
          type="text"
          autoComplete="street-address"
          placeholder="Street, locality, Bengaluru"
          value={values.address}
          onChange={(e) => updateField('address', e.target.value)}
          className={inputClass()}
        />
      </div>

      <div>
        <label
          htmlFor={`${idPrefix}-hist`}
          className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]"
        >
          Allergies or existing medical conditions
        </label>
        <textarea
          id={`${idPrefix}-hist`}
          rows={2}
          placeholder="e.g. Penicillin allergy, Type 2 diabetes (optional)"
          value={values.hist}
          onChange={(e) => updateField('hist', e.target.value)}
          className={inputClass()}
        />
      </div>

      {mode === 'self' && (
        <div className="grid gap-4 border-t border-[#dde3ec] pt-4 dark:border-[#26304a]">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor={`${idPrefix}-pw`}
                className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]"
              >
                Create portal password *
              </label>
              <div className="relative">
                <input
                  id={`${idPrefix}-pw`}
                  type={showPw ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  placeholder="Min 8 chars, mixed case & digit"
                  value={values.password}
                  onChange={(e) => updateField('password', e.target.value)}
                  className={`${inputClass(errors.password)} pr-10`}
                  aria-invalid={!!errors.password}
                />
                <button
                  type="button"
                  onClick={() => setShowPw((s) => !s)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#5b6678] hover:text-[#101828] dark:text-[#98a3b8] dark:hover:text-[#e8edf6]"
                >
                  {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && (
                <p className="mt-1 text-xs text-[#b42318] dark:text-[#ff8d82]">
                  {errors.password}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor={`${idPrefix}-cpw`}
                className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]"
              >
                Confirm password *
              </label>
              <div className="relative">
                <input
                  id={`${idPrefix}-cpw`}
                  type={showConfirmPw ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  placeholder="Re-enter password"
                  value={values.confirmPassword}
                  onChange={(e) => updateField('confirmPassword', e.target.value)}
                  className={`${inputClass(errors.confirmPassword)} pr-10`}
                  aria-invalid={!!errors.confirmPassword}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPw((s) => !s)}
                  aria-label={showConfirmPw ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#5b6678] hover:text-[#101828] dark:text-[#98a3b8] dark:hover:text-[#e8edf6]"
                >
                  {showConfirmPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.confirmPassword && (
                <p className="mt-1 text-xs text-[#b42318] dark:text-[#ff8d82]">
                  {errors.confirmPassword}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#5b6678] dark:text-[#98a3b8]">
            {[
              { ok: pwCheck.minLength, label: '8+ characters' },
              { ok: pwCheck.hasUpper, label: 'Uppercase letter' },
              { ok: pwCheck.hasLower, label: 'Lowercase letter' },
              { ok: pwCheck.hasDigit, label: 'Number' },
            ].map((item) => (
              <span
                key={item.label}
                className={`inline-flex items-center gap-1 ${
                  item.ok
                    ? 'text-[#0a7a45] dark:text-[#5fdb9b]'
                    : 'text-[#5b6678] dark:text-[#98a3b8]'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {item.label}
              </span>
            ))}
          </div>

          <div>
            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-[#101828] dark:text-[#e8edf6]">
              <input
                type="checkbox"
                checked={values.consent}
                onChange={(e) => updateField('consent', e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#dde3ec] accent-[#2556e0] dark:border-[#26304a] dark:accent-[#6b93ff]"
              />
              <span className="text-xs leading-relaxed text-[#5b6678] dark:text-[#98a3b8]">
                I consent to Vitalis Health creating my patient record for appointment scheduling,
                prescriptions, and clinical billing.
              </span>
            </label>
            {errors.consent && (
              <p className="mt-1 text-xs text-[#b42318] dark:text-[#ff8d82]">{errors.consent}</p>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center gap-2 rounded-lg bg-[#2556e0] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1e46bd] disabled:opacity-60 whitespace-nowrap shrink-0 dark:bg-[#6b93ff] dark:text-[#0b0f17] dark:hover:bg-[#82a5ff]"
        >
          {submitting
            ? 'Saving record...'
            : mode === 'self'
              ? 'Complete patient registration'
              : 'Create patient record'}
        </button>

        {onSwitchToLogin && (
          <button
            type="button"
            onClick={onSwitchToLogin}
            className="text-xs font-medium text-[#2556e0] hover:underline dark:text-[#6b93ff]"
          >
            Already registered? Sign in
          </button>
        )}
      </div>
    </form>
  );
}
