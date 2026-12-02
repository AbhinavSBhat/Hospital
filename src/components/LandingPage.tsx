import { Calendar, Moon, Phone, Stethoscope, Sun, UserPlus } from 'lucide-react';
import { formatInr } from '../api';
import type {
  PatientRegistrationFormValues,
  PublicSummary,
  RegistrationActionResult,
  Role,
  SafeUser,
} from '../types';
import { PatientRegistrationForm } from './PatientRegistrationForm';
import { SyringeCanvas } from './SyringeCanvas';

const DEPARTMENTS = [
  {
    name: 'Cardiology',
    desc: 'Non-invasive cardiac imaging, interventional procedures, and preventive heart clinics.',
  },
  {
    name: 'Neurology',
    desc: 'Migraine care, neuro-electrophysiology, and stroke rehabilitation.',
  },
  {
    name: 'Orthopedics',
    desc: 'Arthroscopy, sports injury recovery, and spine rehabilitation.',
  },
];

interface LandingPageProps {
  summary: PublicSummary;
  dark: boolean;
  onToggleTheme: () => void;
  onOpenPortal: (role: Role, mode?: 'login' | 'register') => void;
  onOpenSos: () => void;
  onRegisterSelf: (values: PatientRegistrationFormValues) => Promise<RegistrationActionResult>;
  onQuickEnterPortal: (user: SafeUser, token?: string, openBookTab?: boolean) => void;
}

export function LandingPage({
  summary,
  dark,
  onToggleTheme,
  onOpenPortal,
  onOpenSos,
  onRegisterSelf,
  onQuickEnterPortal,
}: LandingPageProps) {
  const doctors = summary.doctors;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-[#dde3ec] bg-white/85 backdrop-blur-md dark:border-[#26304a] dark:bg-[#121826]/85">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-3.5">
          <a
            href="#top"
            className="flex items-center gap-2.5 text-lg font-semibold tracking-tight text-[#101828] whitespace-nowrap shrink-0 dark:text-[#e8edf6]"
          >
            <span
              aria-hidden="true"
              className="relative inline-block h-7 w-7 rounded-lg bg-[#2556e0] dark:bg-[#6b93ff]"
            >
              <span className="absolute left-1/2 top-1/2 h-1 w-4 -translate-x-1/2 -translate-y-1/2 rounded-xs bg-white dark:bg-[#0b0f17]" />
              <span className="absolute left-1/2 top-1/2 h-4 w-1 -translate-x-1/2 -translate-y-1/2 rounded-xs bg-white dark:bg-[#0b0f17]" />
            </span>
            <span className="font-display">Vitalis Health</span>
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-6 text-sm font-medium text-[#5b6678] md:flex dark:text-[#98a3b8]"
          >
            <a
              href="#register"
              className="hover:text-[#101828] hover:underline underline-offset-4 whitespace-nowrap shrink-0 dark:hover:text-[#e8edf6]"
            >
              Patient registration
            </a>
            <a
              href="#departments"
              className="hover:text-[#101828] hover:underline underline-offset-4 whitespace-nowrap shrink-0 dark:hover:text-[#e8edf6]"
            >
              Departments
            </a>
            <a
              href="#specialists"
              className="hover:text-[#101828] hover:underline underline-offset-4 whitespace-nowrap shrink-0 dark:hover:text-[#e8edf6]"
            >
              Specialists
            </a>
            <button
              type="button"
              onClick={() => onOpenPortal('DOCTOR', 'login')}
              className="hover:text-[#101828] hover:underline underline-offset-4 whitespace-nowrap shrink-0 dark:hover:text-[#e8edf6]"
            >
              Clinician access
            </button>
          </nav>

          <button
            type="button"
            onClick={() => onOpenPortal('PATIENT', 'login')}
            className="rounded-lg bg-[#2556e0] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1e46bd] whitespace-nowrap shrink-0 dark:bg-[#6b93ff] dark:text-[#0b0f17] dark:hover:bg-[#82a5ff]"
          >
            Patient portal
          </button>
        </div>
      </header>

      <section
        id="top"
        className="border-b border-[#dde3ec] bg-[#e8eefd]/70 dark:border-[#26304a] dark:bg-[#1b2748]/45"
      >
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-stretch gap-10 px-6 py-12 lg:grid-cols-12 lg:py-16">
          <div className="flex flex-col justify-between gap-6 lg:col-span-7">
            <div>
              <p className="text-xs font-medium text-[#2556e0] dark:text-[#6b93ff]">
                HAL 2nd Stage, Bengaluru · Outpatient &amp; Specialist Network
              </p>
              <h1 className="mt-3 max-w-xl text-balance text-4xl font-semibold tracking-tight text-[#101828] sm:text-5xl dark:text-[#e8edf6]">
                Care that keeps its appointments.
              </h1>
              <p className="mt-4 max-w-lg text-base leading-relaxed text-[#5b6678] dark:text-[#98a3b8]">
                Register your patient profile in minutes, book specialist slots without
                double-booking, review digital prescriptions, and settle itemised bills from one
                shared clinical record.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <a
                  href="#register"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#2556e0] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1e46bd] whitespace-nowrap shrink-0 dark:bg-[#6b93ff] dark:text-[#0b0f17] dark:hover:bg-[#82a5ff]"
                >
                  <UserPlus className="h-4 w-4" />
                  Register as new patient
                </a>
                <button
                  type="button"
                  onClick={() => onOpenPortal('PATIENT', 'login')}
                  className="inline-flex items-center gap-2 rounded-lg border border-[#dde3ec] bg-white px-4 py-2.5 text-sm font-medium text-[#101828] transition-colors hover:bg-[#f6f8fb] whitespace-nowrap shrink-0 dark:border-[#26304a] dark:bg-[#121826] dark:text-[#e8edf6] dark:hover:bg-[#182033]"
                >
                  Sign in to portal
                </button>
              </div>
            </div>

            <svg className="h-14 w-full max-w-md" viewBox="0 0 420 64" aria-hidden="true">
              <path
                className="ecg-path fill-none stroke-[#2556e0] dark:stroke-[#6b93ff]"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M0 36h110l14-26 22 48 18-34 12 12h244"
              />
            </svg>

            <div className="grid grid-cols-2 gap-6 border-t border-[#dde3ec] pt-6 sm:grid-cols-4 dark:border-[#26304a]">
              <div>
                <div className="font-display font-mono-tabular text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">
                  {summary.patientCount}
                </div>
                <div className="mt-0.5 text-xs text-[#5b6678] dark:text-[#98a3b8]">
                  Registered patients
                </div>
              </div>
              <div>
                <div className="font-display font-mono-tabular text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">
                  {doctors.length}
                </div>
                <div className="mt-0.5 text-xs text-[#5b6678] dark:text-[#98a3b8]">
                  Specialists on call
                </div>
              </div>
              <div>
                <div className="font-display font-mono-tabular text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">
                  {summary.slots.length}
                </div>
                <div className="mt-0.5 text-xs text-[#5b6678] dark:text-[#98a3b8]">
                  Daily clinic slots
                </div>
              </div>
              <div>
                <div className="font-display font-mono-tabular text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">
                  24/7
                </div>
                <div className="mt-0.5 text-xs text-[#5b6678] dark:text-[#98a3b8]">
                  Emergency triage
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-6 lg:col-span-5">
            <div className="flex items-center justify-center rounded-xl border border-[#dde3ec] bg-white/80 p-4 dark:border-[#26304a] dark:bg-[#121826]/80">
              <SyringeCanvas dark={dark} />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1">
              {doctors.map((doc) => (
                <div
                  key={doc.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#dde3ec] bg-white px-4 py-3 dark:border-[#26304a] dark:bg-[#121826]"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[#101828] dark:text-[#e8edf6]">
                      {doc.name}
                    </div>
                    <div className="text-xs text-[#5b6678] dark:text-[#98a3b8]">
                      {doc.spec} · {doc.exp}
                    </div>
                  </div>
                  <div className="font-mono-tabular text-xs font-semibold text-[#101828] whitespace-nowrap shrink-0 dark:text-[#e8edf6]">
                    {formatInr(doc.fee)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-[#dde3ec] bg-white dark:border-[#26304a] dark:bg-[#121826]">
        <div className="mx-auto grid max-w-6xl grid-cols-1 divide-y divide-[#dde3ec] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x dark:divide-[#26304a]">
          <a
            href="#register"
            className="flex flex-col gap-1.5 px-6 py-5 text-left transition-colors hover:bg-[#e8eefd]/60 dark:hover:bg-[#1b2748]/50"
          >
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#101828] dark:text-[#e8edf6]">
              <UserPlus className="h-4 w-4 text-[#2556e0] dark:text-[#6b93ff]" />
              New patient registration
            </span>
            <span className="text-xs text-[#5b6678] dark:text-[#98a3b8]">
              Create your patient ID online
            </span>
          </a>

          <button
            type="button"
            onClick={() => onOpenPortal('PATIENT', 'login')}
            className="flex flex-col gap-1.5 px-6 py-5 text-left transition-colors hover:bg-[#e8eefd]/60 dark:hover:bg-[#1b2748]/50"
          >
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#101828] dark:text-[#e8edf6]">
              <Calendar className="h-4 w-4 text-[#2556e0] dark:text-[#6b93ff]" />
              Book an appointment
            </span>
            <span className="text-xs text-[#5b6678] dark:text-[#98a3b8]">
              Live slots, no double bookings
            </span>
          </button>

          <a
            href="#specialists"
            className="flex flex-col gap-1.5 px-6 py-5 text-left transition-colors hover:bg-[#e8eefd]/60 dark:hover:bg-[#1b2748]/50"
          >
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#101828] dark:text-[#e8edf6]">
              <Stethoscope className="h-4 w-4 text-[#2556e0] dark:text-[#6b93ff]" />
              Our service providers
            </span>
            <span className="text-xs text-[#5b6678] dark:text-[#98a3b8]">
              {doctors.length} specialists across 3 clinics
            </span>
          </a>

          <button
            type="button"
            onClick={onOpenSos}
            className="flex flex-col gap-1.5 bg-[#fde4e1] px-6 py-5 text-left text-[#b42318] transition-colors hover:bg-[#fbd2cd] dark:bg-[#3a1512] dark:text-[#ff8d82] dark:hover:bg-[#491b17]"
          >
            <span className="inline-flex items-center gap-2 text-sm font-semibold">
              <Phone className="h-4 w-4" />
              Have an emergency?
            </span>
            <span className="text-xs">Call 1-800-900, open 24/7</span>
          </button>
        </div>
      </section>

      <section
        id="register"
        className="mx-auto max-w-6xl px-6 py-16"
        aria-labelledby="register-heading"
      >
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <h2
              id="register-heading"
              className="text-3xl font-semibold text-[#101828] dark:text-[#e8edf6]"
            >
              Patient registration
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#5b6678] dark:text-[#98a3b8]">
              New to Vitalis Health? Complete your intake profile once to receive your permanent
              patient ID and direct access to appointment booking, digital prescriptions, and
              billing receipts.
            </p>
            <ol className="mt-6 space-y-4 border-t border-[#dde3ec] pt-6 text-sm dark:border-[#26304a]">
              <li>
                <div className="font-semibold text-[#101828] dark:text-[#e8edf6]">
                  01. Instant patient ID assignment
                </div>
                <p className="mt-0.5 text-xs text-[#5b6678] dark:text-[#98a3b8]">
                  Generates your unique PAT-2026 record number upon validation.
                </p>
              </li>
              <li>
                <div className="font-semibold text-[#101828] dark:text-[#e8edf6]">
                  02. Duplicate &amp; safety checks
                </div>
                <p className="mt-0.5 text-xs text-[#5b6678] dark:text-[#98a3b8]">
                  Prevents duplicate email or phone records and logs consent in the audit trail.
                </p>
              </li>
              <li>
                <div className="font-semibold text-[#101828] dark:text-[#e8edf6]">
                  03. Immediate portal access
                </div>
                <p className="mt-0.5 text-xs text-[#5b6678] dark:text-[#98a3b8]">
                  Sign in right away to reserve an appointment slot with any specialist.
                </p>
              </li>
            </ol>
          </div>

          <div className="rounded-xl border border-[#dde3ec] bg-white p-6 sm:p-8 lg:col-span-8 dark:border-[#26304a] dark:bg-[#121826]">
            <PatientRegistrationForm
              mode="self"
              onSubmit={onRegisterSelf}
              onEnterPortal={(user, token) => onQuickEnterPortal(user, token, false)}
              onBookNow={(user, token) => onQuickEnterPortal(user, token, true)}
              onSwitchToLogin={() => onOpenPortal('PATIENT', 'login')}
            />
          </div>
        </div>
      </section>

      <section
        id="departments"
        className="mx-auto max-w-6xl border-t border-[#dde3ec] px-6 py-16 dark:border-[#26304a]"
      >
        <h2 className="text-3xl font-semibold text-[#101828] dark:text-[#e8edf6]">Departments</h2>
        <p className="mt-2 text-sm text-[#5b6678] dark:text-[#98a3b8]">
          Diagnostics, records, and specialist consultations in one network.
        </p>

        <div className="mt-8 divide-y divide-[#dde3ec] border-y border-[#dde3ec] dark:divide-[#26304a] dark:border-[#26304a]">
          {DEPARTMENTS.map((dept) => (
            <div
              key={dept.name}
              className="grid grid-cols-1 gap-3 py-5 transition-colors hover:bg-white/60 sm:grid-cols-3 sm:px-3 dark:hover:bg-[#121826]/60"
            >
              <h3 className="text-xl font-semibold text-[#101828] dark:text-[#e8edf6]">
                {dept.name}
              </h3>
              <p className="text-sm text-[#5b6678] sm:col-span-2 dark:text-[#98a3b8]">
                {dept.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section id="specialists" className="mx-auto max-w-6xl px-6 pb-16">
        <h2 className="text-3xl font-semibold text-[#101828] dark:text-[#e8edf6]">Specialists</h2>
        <p className="mt-2 text-sm text-[#5b6678] dark:text-[#98a3b8]">
          Register or sign in to the patient portal to see live availability.
        </p>

        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {doctors.map((doc) => {
            const initials = doc.name
              .replace(/^Dr\.\s*/, '')
              .split(' ')
              .map((part) => part[0])
              .slice(0, 2)
              .join('');

            return (
              <div
                key={doc.id}
                className="flex flex-col justify-between rounded-xl border border-[#dde3ec] bg-white p-6 transition-transform duration-200 hover:-translate-y-0.5 dark:border-[#26304a] dark:bg-[#121826]"
              >
                <div>
                  <div className="flex items-center gap-3.5">
                    <div className="font-display flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#e8eefd] text-base font-semibold text-[#2556e0] dark:bg-[#1b2748] dark:text-[#6b93ff]">
                      {initials}
                    </div>
                    <div>
                      <div className="text-base font-semibold text-[#101828] dark:text-[#e8edf6]">
                        {doc.name}
                      </div>
                      <div className="text-xs text-[#5b6678] dark:text-[#98a3b8]">
                        {doc.spec} · {doc.exp}
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[#dde3ec] pt-4 text-sm dark:border-[#26304a]">
                    <span className="text-[#5b6678] dark:text-[#98a3b8]">Consultation fee</span>
                    <span className="font-mono-tabular font-semibold text-[#101828] dark:text-[#e8edf6]">
                      {formatInr(doc.fee)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenPortal('PATIENT', 'login')}
                  className="mt-5 w-full rounded-lg bg-[#2556e0] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1e46bd] dark:bg-[#6b93ff] dark:text-[#0b0f17] dark:hover:bg-[#82a5ff]"
                >
                  Schedule consultation
                </button>
              </div>
            );
          })}
        </div>
      </section>

      <footer className="border-t border-[#dde3ec] bg-white dark:border-[#26304a] dark:bg-[#121826]">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-10 px-6 py-10">
          <div className="max-w-xs">
            <div className="flex items-center gap-2.5 text-lg font-semibold text-[#101828] dark:text-[#e8edf6]">
              <span
                aria-hidden="true"
                className="relative inline-block h-6 w-6 rounded-md bg-[#2556e0] dark:bg-[#6b93ff]"
              >
                <span className="absolute left-1/2 top-1/2 h-0.5 w-3.5 -translate-x-1/2 -translate-y-1/2 bg-white dark:bg-[#0b0f17]" />
                <span className="absolute left-1/2 top-1/2 h-3.5 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-white dark:bg-[#0b0f17]" />
              </span>
              <span className="font-display">Vitalis Health</span>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-[#5b6678] dark:text-[#98a3b8]">
              Hospital management with patient registration, role-based access, conflict-free
              scheduling, and a full audit trail.
            </p>
            <button
              type="button"
              onClick={onToggleTheme}
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#dde3ec] px-3 py-1.5 text-xs font-medium text-[#101828] hover:bg-[#f6f8fb] dark:border-[#26304a] dark:text-[#e8edf6] dark:hover:bg-[#182033]"
            >
              {dark ? (
                <>
                  <Sun className="h-3.5 w-3.5" />
                  Light mode
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5" />
                  Dark mode
                </>
              )}
            </button>
          </div>

          <div>
            <div className="text-xs font-semibold text-[#101828] dark:text-[#e8edf6]">
              Portals &amp; registration
            </div>
            <div className="mt-2.5 flex flex-col items-start gap-1.5 text-xs text-[#5b6678] dark:text-[#98a3b8]">
              <button
                type="button"
                onClick={() => onOpenPortal('PATIENT', 'register')}
                className="hover:text-[#101828] dark:hover:text-[#e8edf6]"
              >
                New patient registration
              </button>
              <button
                type="button"
                onClick={() => onOpenPortal('PATIENT', 'login')}
                className="hover:text-[#101828] dark:hover:text-[#e8edf6]"
              >
                Patient portal
              </button>
              <button
                type="button"
                onClick={() => onOpenPortal('DOCTOR', 'login')}
                className="hover:text-[#101828] dark:hover:text-[#e8edf6]"
              >
                Doctor portal
              </button>
              <button
                type="button"
                onClick={() => onOpenPortal('STAFF', 'login')}
                className="hover:text-[#101828] dark:hover:text-[#e8edf6]"
              >
                Front desk and billing
              </button>
              <button
                type="button"
                onClick={() => onOpenPortal('ADMIN', 'login')}
                className="hover:text-[#101828] dark:hover:text-[#e8edf6]"
              >
                Administration
              </button>
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-[#101828] dark:text-[#e8edf6]">Contact</div>
            <p className="mt-2.5 text-xs leading-relaxed text-[#5b6678] dark:text-[#98a3b8]">
              Emergency: 1-800-900
              <br />
              HAL 2nd Stage, Bengaluru
              <br />
              care@vitalishealth.org
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
