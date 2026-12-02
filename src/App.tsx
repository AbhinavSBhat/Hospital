import { useCallback, useEffect, useState } from 'react';
import {
  bookAppointmentApi,
  cancelAppointmentApi,
  createInvoiceApi,
  fetchPortalState,
  fetchPublicSummary,
  loginPortal,
  logoutPortal,
  payInvoiceApi,
  registerPatientSelf,
  registerPatientStaff,
  issuePrescriptionApi,
  resetBaselineApi,
  toggleUserActiveApi,
} from './api';
import { LandingPage } from './components/LandingPage';
import {
  EmergencySosModal,
  InvoiceModal,
  PortalAuthModal,
  RxModal,
} from './components/PortalModals';
import { PortalWorkspace } from './components/PortalWorkspace';
import type {
  InvoiceLineItem,
  MedicationItem,
  PatientRegistrationFormValues,
  PortalState,
  PrescriptionRecord,
  PublicSummary,
  RegistrationActionResult,
  Role,
  SafeUser,
} from './types';

const THEME_STORAGE_KEY = 'vx_theme';

interface ToastItem {
  id: number;
  message: string;
  isError: boolean;
}

const FALLBACK_SUMMARY: PublicSummary = {
  patientCount: 0,
  doctors: [],
  slots: [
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
  ],
};

export default function App() {
  const [summary, setSummary] = useState<PublicSummary>(FALLBACK_SUMMARY);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [portalState, setPortalState] = useState<PortalState | null>(null);
  const [dark, setDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return (
        saved === 'dark' ||
        (saved !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)
      );
    } catch {
      return false;
    }
  });
  const [tab, setTab] = useState('home');
  const [authModal, setAuthModal] = useState<{
    open: boolean;
    role: Role;
    mode: 'login' | 'register';
  }>({ open: false, role: 'PATIENT', mode: 'login' });
  const [sosOpen, setSosOpen] = useState(false);
  const [activeInvoiceId, setActiveInvoiceId] = useState<string | null>(null);
  const [activeRx, setActiveRx] = useState<PrescriptionRecord | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, dark ? 'dark' : 'light');
    } catch {
      // ignore storage failure
    }
  }, [dark]);

  const showToast = useCallback((message: string, isError = false) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, message, isError }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4000);
  }, []);

  const refreshPublicSummary = useCallback(async () => {
    const res = await fetchPublicSummary();
    if (res.ok) {
      setSummary(res.data);
    }
  }, []);

  const refreshPortalState = useCallback(
    async (token: string): Promise<boolean> => {
      const res = await fetchPortalState(token);
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          setAuthToken(null);
          setPortalState(null);
        }
        showToast(res.error, true);
        return false;
      }
      setPortalState(res.data);
      return true;
    },
    [showToast]
  );

  useEffect(() => {
    void refreshPublicSummary();
  }, [refreshPublicSummary]);

  const handleLogin = async (
    identifier: string,
    password: string,
    role: Role
  ): Promise<string | null> => {
    const res = await loginPortal(identifier, password, role);
    if (!res.ok) {
      return res.error || 'Unable to sign in.';
    }
    const { token, user } = res.data;
    setAuthToken(token);
    const loaded = await refreshPortalState(token);
    if (!loaded) {
      return 'Unable to load portal session.';
    }
    setTab('home');
    setAuthModal((prev) => ({ ...prev, open: false }));
    showToast(`Welcome, ${user.name}.`);
    return null;
  };

  const handleLogout = async () => {
    if (authToken) {
      await logoutPortal(authToken);
    }
    setAuthToken(null);
    setPortalState(null);
    setTab('home');
    setActiveInvoiceId(null);
    setActiveRx(null);
    showToast('Signed out.');
    void refreshPublicSummary();
  };

  const handleRegisterSelf = async (
    values: PatientRegistrationFormValues
  ): Promise<RegistrationActionResult> => {
    const result = await registerPatientSelf(values);
    if (result.ok && result.patient) {
      showToast(`Registered ${result.patient.pid} (${result.patient.name}).`);
      void refreshPublicSummary();
    } else if (result.errorMessage) {
      showToast(result.errorMessage, true);
    }
    return result;
  };

  const handleRegisterStaff = async (
    values: PatientRegistrationFormValues
  ): Promise<RegistrationActionResult> => {
    if (!authToken) {
      return { ok: false, errorMessage: 'Authentication required.' };
    }
    const result = await registerPatientStaff(authToken, values);
    if (result.ok && result.patient) {
      showToast(`Registered ${result.patient.pid}.`);
      await refreshPortalState(authToken);
      void refreshPublicSummary();
    } else if (result.errorMessage) {
      showToast(result.errorMessage, true);
    }
    return result;
  };

  const handleQuickEnterPortal = async (
    user: SafeUser,
    token?: string,
    openBookTab = false
  ) => {
    if (!token) return;
    setAuthToken(token);
    const loaded = await refreshPortalState(token);
    if (!loaded) return;
    setTab(openBookTab ? 'book' : 'home');
    setAuthModal((prev) => ({ ...prev, open: false }));
    showToast(`Signed in as ${user.name}.`);
  };

  const handleBookAppointment = async (input: {
    pid?: string;
    doc: string;
    date: string;
    slot: string;
    reason: string;
  }): Promise<boolean> => {
    if (!authToken) return false;
    const res = await bookAppointmentApi(authToken, input);
    if (!res.ok) {
      showToast(res.error || 'Could not book appointment.', true);
      await refreshPortalState(authToken);
      return false;
    }
    await refreshPortalState(authToken);
    showToast(`Booked ${res.data.appointment.id} for ${input.date} at ${input.slot}.`);
    setTab('home');
    return true;
  };

  const handleCancelAppointment = async (aptId: string) => {
    if (!authToken) return;
    const res = await cancelAppointmentApi(authToken, aptId);
    if (!res.ok) {
      showToast(res.error || 'Could not cancel appointment.', true);
      return;
    }
    await refreshPortalState(authToken);
    showToast(`${aptId} cancelled.`);
  };

  const handleIssuePrescription = async (input: {
    aptId: string;
    diagnosis: string;
    meds: MedicationItem[];
    note: string;
  }): Promise<boolean> => {
    if (!authToken) return false;
    const res = await issuePrescriptionApi(authToken, input);
    if (!res.ok) {
      showToast(res.error || 'Could not issue prescription.', true);
      return false;
    }
    await refreshPortalState(authToken);
    showToast(`Prescription ${res.data.rx.id} attached to the patient record.`);
    setTab('home');
    return true;
  };

  const handleCreateInvoice = async (input: {
    pid: string;
    items: InvoiceLineItem[];
  }): Promise<boolean> => {
    if (!authToken) return false;
    const res = await createInvoiceApi(authToken, input);
    if (!res.ok) {
      showToast(res.error || 'Could not generate invoice.', true);
      return false;
    }
    await refreshPortalState(authToken);
    showToast(`Invoice ${res.data.invoice.id} created.`);
    return true;
  };

  const handlePayInvoice = async (invoiceId: string, method: string) => {
    if (!authToken) return;
    const res = await payInvoiceApi(authToken, invoiceId, method);
    if (!res.ok) {
      showToast(res.error || 'Payment failed.', true);
      return;
    }
    await refreshPortalState(authToken);
    showToast(`Payment received. Receipt ${res.data.invoice.rcpt}`);
  };

  const handleToggleUser = async (userId: string) => {
    if (!authToken) return;
    const res = await toggleUserActiveApi(authToken, userId);
    if (!res.ok) {
      showToast(res.error || 'Could not update account status.', true);
      return;
    }
    await refreshPortalState(authToken);
  };

  const handleResetDemo = async () => {
    if (!authToken) return;
    const res = await resetBaselineApi(authToken);
    if (!res.ok) {
      showToast(res.error || 'Could not restore baseline data.', true);
      return;
    }
    await refreshPortalState(authToken);
    await refreshPublicSummary();
    showToast('Baseline data restored.');
  };

  const activeInvoice =
    activeInvoiceId && portalState
      ? portalState.inv.find((inv) => inv.id === activeInvoiceId) ?? null
      : null;

  return (
    <>
      <div aria-live="polite" className="no-print fixed right-4 top-4 z-[99] grid max-w-sm gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`rounded-lg px-4 py-2.5 text-sm font-medium shadow-lg ${
              toast.isError
                ? 'bg-[#b42318] text-white dark:bg-[#ff8d82] dark:text-[#0b0f17]'
                : 'bg-[#101828] text-white dark:bg-[#e8edf6] dark:text-[#0b0f17]'
            }`}
          >
            {toast.message}
          </div>
        ))}
      </div>

      {portalState ? (
        <PortalWorkspace
          state={portalState}
          tab={tab}
          dark={dark}
          onChangeTab={setTab}
          onToggleTheme={() => setDark((d) => !d)}
          onLogout={handleLogout}
          onBookAppointment={handleBookAppointment}
          onCancelAppointment={handleCancelAppointment}
          onIssuePrescription={handleIssuePrescription}
          onRegisterPatientStaff={handleRegisterStaff}
          onCreateInvoice={handleCreateInvoice}
          onToggleUser={handleToggleUser}
          onResetDemo={handleResetDemo}
          onShowInvoice={(inv) => setActiveInvoiceId(inv.id)}
          onShowRx={(rx) => setActiveRx(rx)}
        />
      ) : (
        <LandingPage
          summary={summary}
          dark={dark}
          onToggleTheme={() => setDark((d) => !d)}
          onOpenPortal={(role, mode = 'login') => setAuthModal({ open: true, role, mode })}
          onOpenSos={() => setSosOpen(true)}
          onRegisterSelf={handleRegisterSelf}
          onQuickEnterPortal={handleQuickEnterPortal}
        />
      )}

      <PortalAuthModal
        open={authModal.open}
        initialRole={authModal.role}
        initialMode={authModal.mode}
        onClose={() => setAuthModal((prev) => ({ ...prev, open: false }))}
        onLogin={handleLogin}
        onRegisterSelf={handleRegisterSelf}
        onQuickEnterPortal={handleQuickEnterPortal}
      />

      <EmergencySosModal open={sosOpen} onClose={() => setSosOpen(false)} />

      <InvoiceModal
        invoice={activeInvoice}
        onClose={() => setActiveInvoiceId(null)}
        onPay={handlePayInvoice}
      />

      <RxModal rx={activeRx} onClose={() => setActiveRx(null)} />
    </>
  );
}
