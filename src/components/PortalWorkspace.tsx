import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  CheckCircle2,
  Clock,
  LogOut,
  Moon,
  Plus,
  Sun,
  XCircle,
} from 'lucide-react';
import { formatInr, isoDateOffset } from '../api';
import type {
  AppointmentRecord,
  InvoiceLineItem,
  InvoiceRecord,
  MedicationItem,
  PatientRegistrationFormValues,
  PortalState,
  PrescriptionRecord,
  RegistrationActionResult,
  Role,
} from '../types';
import { PatientRegistrationForm } from './PatientRegistrationForm';

const ROLE_TABS: Record<Role, [string, string][]> = {
  PATIENT: [
    ['home', 'Overview'],
    ['book', 'Book a visit'],
    ['rx', 'Prescriptions'],
    ['bill', 'Billing'],
  ],
  DOCTOR: [
    ['home', 'Schedule'],
    ['write', 'Write prescription'],
    ['issued', 'Issued'],
  ],
  STAFF: [
    ['home', 'Front desk'],
    ['reg', 'Register patient'],
    ['book', 'Schedule a visit'],
    ['bill', 'Billing'],
  ],
  ADMIN: [
    ['home', 'Operations'],
    ['users', 'Accounts'],
    ['audit', 'Audit log'],
  ],
};

function StatusLabel({ status }: { status: string }) {
  if (status === 'Completed' || status === 'Paid' || status === 'Active') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0a7a45] dark:text-[#5fdb9b]">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
        {status}
      </span>
    );
  }
  if (status === 'Scheduled' || status === 'Unpaid') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9a5b00] dark:text-[#f5bd5c]">
        <Clock className="h-3.5 w-3.5 shrink-0" />
        {status}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#b42318] dark:text-[#ff8d82]">
      <XCircle className="h-3.5 w-3.5 shrink-0" />
      {status}
    </span>
  );
}

function MetricCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-[#dde3ec] bg-white px-5 py-4 dark:border-[#26304a] dark:bg-[#121826]">
      <div className="text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]">{label}</div>
      <div className="font-display font-mono-tabular mt-1 text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">
        {value}
      </div>
    </div>
  );
}

interface PortalWorkspaceProps {
  state: PortalState;
  tab: string;
  dark: boolean;
  onChangeTab: (tab: string) => void;
  onToggleTheme: () => void;
  onLogout: () => void;
  onBookAppointment: (input: {
    pid?: string;
    doc: string;
    date: string;
    slot: string;
    reason: string;
  }) => Promise<boolean>;
  onCancelAppointment: (aptId: string) => Promise<void>;
  onIssuePrescription: (input: {
    aptId: string;
    diagnosis: string;
    meds: MedicationItem[];
    note: string;
  }) => Promise<boolean>;
  onRegisterPatientStaff: (
    values: PatientRegistrationFormValues
  ) => Promise<RegistrationActionResult>;
  onCreateInvoice: (input: { pid: string; items: InvoiceLineItem[] }) => Promise<boolean>;
  onToggleUser: (userId: string) => Promise<void>;
  onResetDemo: () => Promise<void>;
  onShowInvoice: (inv: InvoiceRecord) => void;
  onShowRx: (rx: PrescriptionRecord) => void;
}

export function PortalWorkspace({
  state,
  tab,
  dark,
  onChangeTab,
  onToggleTheme,
  onLogout,
  onBookAppointment,
  onCancelAppointment,
  onIssuePrescription,
  onRegisterPatientStaff,
  onCreateInvoice,
  onToggleUser,
  onResetDemo,
  onShowInvoice,
  onShowRx,
}: PortalWorkspaceProps) {
  const me = state.user;
  const tabs = ROLE_TABS[me.role];
  const activeTab = tabs.some(([key]) => key === tab) ? tab : 'home';
  const doctors = state.doctors;

  const [bookDoc, setBookDoc] = useState(doctors[0]?.doc || 'DOC-101');
  const [bookDate, setBookDate] = useState(isoDateOffset(0));
  const [bookSlot, setBookSlot] = useState(state.slots[0] || '09:00 AM');
  const [bookReason, setBookReason] = useState('');
  const [bookPid, setBookPid] = useState(state.patients[0]?.pid || '');
  const [bookingBusy, setBookingBusy] = useState(false);

  const [rxAptId, setRxAptId] = useState('');
  const [rxDiagnosis, setRxDiagnosis] = useState('');
  const [rxMeds, setRxMeds] = useState<MedicationItem[]>([{ n: '', d: '', f: '', t: '' }]);
  const [rxNote, setRxNote] = useState('');
  const [rxBusy, setRxBusy] = useState(false);

  const [invPid, setInvPid] = useState(state.patients[0]?.pid || '');
  const [invItems, setInvItems] = useState<InvoiceLineItem[]>([
    { d: 'Specialist consultation', c: 'Consultation', a: 800 },
  ]);
  const [invBusy, setInvBusy] = useState(false);

  useEffect(() => {
    if (!bookPid && state.patients[0]?.pid) {
      setBookPid(state.patients[0].pid);
    }
    if (!invPid && state.patients[0]?.pid) {
      setInvPid(state.patients[0].pid);
    }
  }, [state.patients, bookPid, invPid]);

  const inputClass =
    'w-full rounded-lg border border-[#dde3ec] bg-[#f6f8fb] px-3 py-2 text-sm text-[#101828] focus-visible:outline-2 focus-visible:outline-[#2556e0] dark:border-[#26304a] dark:bg-[#182033] dark:text-[#e8edf6] dark:focus-visible:outline-[#6b93ff]';

  const doctorScheduledAppts = state.appts.filter(
    (a) => a.doc === me.doc && a.st === 'Scheduled'
  );

  const hasSlotConflict = (doc: string, date: string, slot: string, pid?: string) =>
    state.bookedSlots.some(
      (b) => b.date === date && b.slot === slot && b.doc === doc
    ) ||
    (pid
      ? state.appts.some(
          (a) => a.st !== 'Cancelled' && a.date === date && a.slot === slot && a.pid === pid
        )
      : false);

  const renderBookingForm = (isStaff: boolean) => {
    const patientId = isStaff ? bookPid || state.patients[0]?.pid || '' : me.pid || '';
    const availableSlots = state.slots.filter(
      (s) => !hasSlotConflict(bookDoc, bookDate, s, patientId)
    );
    const chosenSlot = availableSlots.includes(bookSlot) ? bookSlot : availableSlots[0] || '';

    const handleBook = async (e: FormEvent) => {
      e.preventDefault();
      if (!chosenSlot || bookingBusy) return;
      setBookingBusy(true);
      try {
        const ok = await onBookAppointment({
          pid: isStaff ? patientId : undefined,
          doc: bookDoc,
          date: bookDate,
          slot: chosenSlot,
          reason: bookReason,
        });
        if (ok) {
          setBookReason('');
        }
      } finally {
        setBookingBusy(false);
      }
    };

    return (
      <form
        onSubmit={handleBook}
        className="max-w-2xl space-y-4 rounded-xl border border-[#dde3ec] bg-white p-6 dark:border-[#26304a] dark:bg-[#121826]"
      >
        {isStaff && (
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]">
              Patient
            </label>
            <select
              value={patientId}
              onChange={(e) => setBookPid(e.target.value)}
              className={inputClass}
            >
              {state.patients.map((p) => (
                <option key={p.pid} value={p.pid}>
                  {p.pid} · {p.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]">
              Specialist
            </label>
            <select
              value={bookDoc}
              onChange={(e) => setBookDoc(e.target.value)}
              className={inputClass}
            >
              {doctors.map((d) => (
                <option key={d.doc} value={d.doc}>
                  {d.name} ({d.spec})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]">
              Date
            </label>
            <input
              type="date"
              min={isoDateOffset(0)}
              value={bookDate}
              onChange={(e) => setBookDate(e.target.value)}
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]">
            Time slot
          </label>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {state.slots.map((slot) => {
              const taken = hasSlotConflict(bookDoc, bookDate, slot, patientId);
              const selected = chosenSlot === slot;
              return (
                <button
                  key={slot}
                  type="button"
                  disabled={taken}
                  onClick={() => setBookSlot(slot)}
                  className={`font-mono-tabular rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                    taken
                      ? 'cursor-not-allowed border-[#dde3ec] bg-[#f6f8fb] text-[#5b6678]/40 line-through dark:border-[#26304a] dark:bg-[#182033] dark:text-[#98a3b8]/40'
                      : selected
                        ? 'border-[#2556e0] bg-[#2556e0] text-white dark:border-[#6b93ff] dark:bg-[#6b93ff] dark:text-[#0b0f17]'
                        : 'border-[#dde3ec] bg-white text-[#101828] hover:border-[#2556e0] dark:border-[#26304a] dark:bg-[#121826] dark:text-[#e8edf6] dark:hover:border-[#6b93ff]'
                  }`}
                >
                  {slot}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]">
            Reason for visit
          </label>
          <input
            type="text"
            placeholder="Symptoms or follow-up"
            value={bookReason}
            onChange={(e) => setBookReason(e.target.value)}
            className={inputClass}
          />
        </div>

        <button
          type="submit"
          disabled={!chosenSlot || bookingBusy}
          className="rounded-lg bg-[#2556e0] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1e46bd] disabled:opacity-50 dark:bg-[#6b93ff] dark:text-[#0b0f17]"
        >
          {bookingBusy ? 'Booking...' : 'Confirm appointment'}
        </button>
      </form>
    );
  };

  const renderAppointmentsTable = (
    appts: AppointmentRecord[],
    actionCol: (a: AppointmentRecord) => ReactNode,
    emptyText: string
  ) => (
    <div className="overflow-x-auto rounded-xl border border-[#dde3ec] bg-white dark:border-[#26304a] dark:bg-[#121826]">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-[#dde3ec] bg-[#f6f8fb] text-xs text-[#5b6678] dark:border-[#26304a] dark:bg-[#182033] dark:text-[#98a3b8]">
          <tr>
            <th className="px-4 py-3 font-medium">ID</th>
            <th className="px-4 py-3 font-medium">Patient / Doctor</th>
            <th className="px-4 py-3 font-medium">Date &amp; slot</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 text-right font-medium">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#dde3ec] dark:divide-[#26304a]">
          {appts.length ? (
            appts.map((a) => (
              <tr key={a.id}>
                <td className="font-mono-tabular px-4 py-3 text-xs text-[#5b6678] dark:text-[#98a3b8]">
                  {a.id}
                </td>
                <td className="px-4 py-3">
                  <div className="font-semibold text-[#101828] dark:text-[#e8edf6]">{a.pn}</div>
                  <div className="text-xs text-[#5b6678] dark:text-[#98a3b8]">
                    {a.dn} · {a.spec}
                  </div>
                </td>
                <td className="font-mono-tabular px-4 py-3 text-xs text-[#101828] dark:text-[#e8edf6]">
                  {a.date} · {a.slot}
                </td>
                <td className="px-4 py-3">
                  <StatusLabel status={a.st} />
                </td>
                <td className="px-4 py-3 text-right">{actionCol(a)}</td>
              </tr>
            ))
          ) : (
            <tr>
              <td
                colSpan={5}
                className="px-4 py-10 text-center text-sm text-[#5b6678] dark:text-[#98a3b8]"
              >
                {emptyText}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );

  const renderInvoicesTable = (invoices: InvoiceRecord[], isStaffView: boolean) => (
    <div className="overflow-x-auto rounded-xl border border-[#dde3ec] bg-white dark:border-[#26304a] dark:bg-[#121826]">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-[#dde3ec] bg-[#f6f8fb] text-xs text-[#5b6678] dark:border-[#26304a] dark:bg-[#182033] dark:text-[#98a3b8]">
          <tr>
            <th className="px-4 py-3 font-medium">Invoice</th>
            <th className="px-4 py-3 font-medium">Patient</th>
            <th className="px-4 py-3 font-medium">Date</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 text-right font-medium">Total</th>
            <th className="px-4 py-3 text-right font-medium">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#dde3ec] dark:divide-[#26304a]">
          {invoices.length ? (
            invoices.map((inv) => (
              <tr key={inv.id}>
                <td className="font-mono-tabular px-4 py-3 text-xs font-semibold text-[#101828] dark:text-[#e8edf6]">
                  {inv.id}
                </td>
                <td className="px-4 py-3 text-[#101828] dark:text-[#e8edf6]">{inv.pn}</td>
                <td className="font-mono-tabular px-4 py-3 text-xs text-[#5b6678] dark:text-[#98a3b8]">
                  {inv.date}
                </td>
                <td className="px-4 py-3">
                  <StatusLabel status={inv.paid ? 'Paid' : 'Unpaid'} />
                </td>
                <td className="font-mono-tabular px-4 py-3 text-right font-semibold text-[#101828] dark:text-[#e8edf6]">
                  {formatInr(inv.total)}
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => onShowInvoice(inv)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                      inv.paid
                        ? 'border border-[#dde3ec] text-[#101828] hover:bg-[#f6f8fb] dark:border-[#26304a] dark:text-[#e8edf6] dark:hover:bg-[#182033]'
                        : 'bg-[#2556e0] text-white hover:bg-[#1e46bd] dark:bg-[#6b93ff] dark:text-[#0b0f17]'
                    }`}
                  >
                    {inv.paid ? 'View receipt' : isStaffView ? 'Record payment' : 'Pay now'}
                  </button>
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td
                colSpan={6}
                className="px-4 py-10 text-center text-sm text-[#5b6678] dark:text-[#98a3b8]"
              >
                No invoices yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );

  const renderPrescriptionsList = (rxList: PrescriptionRecord[]) =>
    rxList.length ? (
      <div className="grid gap-3">
        {rxList.map((rx) => (
          <div
            key={rx.id}
            className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#dde3ec] bg-white p-5 dark:border-[#26304a] dark:bg-[#121826]"
          >
            <div>
              <div className="font-mono-tabular text-xs text-[#5b6678] dark:text-[#98a3b8]">
                {rx.id} · {rx.date}
              </div>
              <h3 className="mt-1 text-lg font-semibold text-[#101828] dark:text-[#e8edf6]">
                {rx.dx}
              </h3>
              <p className="text-xs text-[#5b6678] dark:text-[#98a3b8]">
                {rx.pn} · {rx.dn} · {rx.meds.length} medicine(s)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onShowRx(rx)}
              className="rounded-lg bg-[#2556e0] px-4 py-2 text-xs font-medium text-white hover:bg-[#1e46bd] dark:bg-[#6b93ff] dark:text-[#0b0f17]"
            >
              Open
            </button>
          </div>
        ))}
      </div>
    ) : (
      <div className="rounded-xl border border-[#dde3ec] bg-white p-6 text-sm text-[#5b6678] dark:border-[#26304a] dark:bg-[#121826] dark:text-[#98a3b8]">
        No prescriptions yet.
      </div>
    );

  const renderMainContent = () => {
    if (me.role === 'PATIENT') {
      const pid = me.pid || '';
      const patient = state.patients.find((p) => p.pid === pid);
      const myAppts = state.appts.filter((a) => a.pid === pid);
      const myRx = state.rx.filter((r) => r.pid === pid);
      const myInv = state.inv.filter((v) => v.pid === pid);

      if (activeTab === 'book') {
        return (
          <>
            <div className="mb-5">
              <h1 className="text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">
                Book a visit
              </h1>
              <p className="mt-1 text-sm text-[#5b6678] dark:text-[#98a3b8]">
                Slots update live, so you cannot double-book.
              </p>
            </div>
            {renderBookingForm(false)}
          </>
        );
      }

      if (activeTab === 'rx') {
        return (
          <>
            <div className="mb-5">
              <h1 className="text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">
                Prescriptions
              </h1>
              <p className="mt-1 text-sm text-[#5b6678] dark:text-[#98a3b8]">
                Issued by your consulting doctors.
              </p>
            </div>
            {renderPrescriptionsList(myRx)}
          </>
        );
      }

      if (activeTab === 'bill') {
        return (
          <>
            <div className="mb-5">
              <h1 className="text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">
                Billing
              </h1>
              <p className="mt-1 text-sm text-[#5b6678] dark:text-[#98a3b8]">
                Itemised invoices and payment receipts.
              </p>
            </div>
            {renderInvoicesTable(myInv, false)}
          </>
        );
      }

      const amountDue = myInv.filter((v) => !v.paid).reduce((sum, v) => sum + v.total, 0);

      return (
        <>
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">
                Hello, {me.name.split(' ')[0]}
              </h1>
              <p className="font-mono-tabular mt-1 text-xs text-[#5b6678] dark:text-[#98a3b8]">
                {pid} · {patient?.age ?? '–'} yrs · {patient?.gender ?? '–'} · Blood group{' '}
                {patient?.blood ?? '–'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onChangeTab('book')}
              className="rounded-lg bg-[#2556e0] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e46bd] dark:bg-[#6b93ff] dark:text-[#0b0f17]"
            >
              Book a visit
            </button>
          </div>

          <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <MetricCard label="Visits" value={myAppts.length} />
            <MetricCard label="Prescriptions" value={myRx.length} />
            <MetricCard label="Amount due" value={formatInr(amountDue)} />
          </div>

          {patient && (
            <div className="mb-6 rounded-xl border border-[#dde3ec] bg-white p-5 dark:border-[#26304a] dark:bg-[#121826]">
              <div className="text-xs font-semibold text-[#101828] dark:text-[#e8edf6]">
                Registered clinical profile
              </div>
              <div className="mt-2 grid grid-cols-1 gap-3 text-xs text-[#5b6678] sm:grid-cols-3 dark:text-[#98a3b8]">
                <div>
                  <span className="block font-medium text-[#101828] dark:text-[#e8edf6]">
                    Contact
                  </span>
                  {patient.phone} · {patient.email}
                </div>
                <div>
                  <span className="block font-medium text-[#101828] dark:text-[#e8edf6]">
                    Emergency contact
                  </span>
                  {patient.emergencyContactName || 'Not provided'}
                  {patient.emergencyContactPhone ? ` · ${patient.emergencyContactPhone}` : ''}
                </div>
                <div>
                  <span className="block font-medium text-[#101828] dark:text-[#e8edf6]">
                    History &amp; allergies
                  </span>
                  {patient.hist}
                </div>
              </div>
            </div>
          )}

          {renderAppointmentsTable(
            myAppts,
            (a) =>
              a.st === 'Scheduled' ? (
                <button
                  type="button"
                  onClick={() => onCancelAppointment(a.id)}
                  className="rounded-lg bg-[#fde4e1] px-3 py-1 text-xs font-medium text-[#b42318] hover:bg-[#fbd2cd] dark:bg-[#3a1512] dark:text-[#ff8d82]"
                >
                  Cancel
                </button>
              ) : null,
            'No visits yet. Book your first one.'
          )}
        </>
      );
    }

    if (me.role === 'DOCTOR') {
      const docAppts = state.appts.filter((a) => a.doc === me.doc);
      const docRx = state.rx.filter((r) => r.doc === me.doc);

      if (activeTab === 'write') {
        const handleRxSubmit = async (e: FormEvent) => {
          e.preventDefault();
          if (rxBusy) return;
          setRxBusy(true);
          try {
            const ok = await onIssuePrescription({
              aptId: rxAptId || doctorScheduledAppts[0]?.id || '',
              diagnosis: rxDiagnosis,
              meds: rxMeds,
              note: rxNote,
            });
            if (ok) {
              setRxDiagnosis('');
              setRxNote('');
              setRxMeds([{ n: '', d: '', f: '', t: '' }]);
            }
          } finally {
            setRxBusy(false);
          }
        };

        return (
          <>
            <div className="mb-5">
              <h1 className="text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">
                Write prescription
              </h1>
              <p className="mt-1 text-sm text-[#5b6678] dark:text-[#98a3b8]">
                Attaches to the patient record and marks the visit completed.
              </p>
            </div>
            {doctorScheduledAppts.length === 0 ? (
              <div className="rounded-xl border border-[#dde3ec] bg-white p-6 text-sm text-[#5b6678] dark:border-[#26304a] dark:bg-[#121826] dark:text-[#98a3b8]">
                No scheduled appointments awaiting a prescription.
              </div>
            ) : (
              <form
                onSubmit={handleRxSubmit}
                className="max-w-3xl space-y-4 rounded-xl border border-[#dde3ec] bg-white p-6 dark:border-[#26304a] dark:bg-[#121826]"
              >
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]">
                    Scheduled appointment
                  </label>
                  <select
                    value={rxAptId || doctorScheduledAppts[0]?.id}
                    onChange={(e) => setRxAptId(e.target.value)}
                    className={inputClass}
                  >
                    {doctorScheduledAppts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.id} · {a.pn} ({a.date} {a.slot})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]">
                    Diagnosis *
                  </label>
                  <input
                    required
                    value={rxDiagnosis}
                    onChange={(e) => setRxDiagnosis(e.target.value)}
                    placeholder="Primary clinical diagnosis"
                    className={inputClass}
                  />
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]">
                      Medications
                    </span>
                    <button
                      type="button"
                      onClick={() => setRxMeds((prev) => [...prev, { n: '', d: '', f: '', t: '' }])}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#2556e0] hover:underline dark:text-[#6b93ff]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add medicine
                    </button>
                  </div>
                  <div className="space-y-2">
                    {rxMeds.map((med, idx) => (
                      <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                        <input
                          required
                          placeholder="Medicine"
                          value={med.n}
                          onChange={(e) =>
                            setRxMeds((prev) =>
                              prev.map((m, i) => (i === idx ? { ...m, n: e.target.value } : m))
                            )
                          }
                          className={inputClass}
                        />
                        <input
                          required
                          placeholder="Dose"
                          value={med.d}
                          onChange={(e) =>
                            setRxMeds((prev) =>
                              prev.map((m, i) => (i === idx ? { ...m, d: e.target.value } : m))
                            )
                          }
                          className={inputClass}
                        />
                        <input
                          required
                          placeholder="Frequency"
                          value={med.f}
                          onChange={(e) =>
                            setRxMeds((prev) =>
                              prev.map((m, i) => (i === idx ? { ...m, f: e.target.value } : m))
                            )
                          }
                          className={inputClass}
                        />
                        <input
                          required
                          placeholder="Duration"
                          value={med.t}
                          onChange={(e) =>
                            setRxMeds((prev) =>
                              prev.map((m, i) => (i === idx ? { ...m, t: e.target.value } : m))
                            )
                          }
                          className={inputClass}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]">
                    Clinical notes
                  </label>
                  <textarea
                    rows={2}
                    value={rxNote}
                    onChange={(e) => setRxNote(e.target.value)}
                    placeholder="Lifestyle instructions or follow-up timeline"
                    className={inputClass}
                  />
                </div>

                <button
                  type="submit"
                  disabled={rxBusy}
                  className="rounded-lg bg-[#2556e0] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1e46bd] disabled:opacity-60 dark:bg-[#6b93ff] dark:text-[#0b0f17]"
                >
                  {rxBusy ? 'Issuing...' : 'Issue prescription'}
                </button>
              </form>
            )}
          </>
        );
      }

      if (activeTab === 'issued') {
        return (
          <>
            <div className="mb-5">
              <h1 className="text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">
                Issued prescriptions
              </h1>
              <p className="mt-1 text-sm text-[#5b6678] dark:text-[#98a3b8]">
                Completed consultations and attached orders.
              </p>
            </div>
            {renderPrescriptionsList(docRx)}
          </>
        );
      }

      return (
        <>
          <div className="mb-5">
            <h1 className="text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">
              Doctor schedule
            </h1>
            <p className="mt-1 text-sm text-[#5b6678] dark:text-[#98a3b8]">
              {me.name} · {me.spec}
            </p>
          </div>
          <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <MetricCard label="Assigned visits" value={docAppts.length} />
            <MetricCard label="Awaiting review" value={doctorScheduledAppts.length} />
            <MetricCard label="Prescriptions issued" value={docRx.length} />
          </div>
          {renderAppointmentsTable(
            docAppts,
            (a) =>
              a.st === 'Scheduled' ? (
                <button
                  type="button"
                  onClick={() => {
                    setRxAptId(a.id);
                    onChangeTab('write');
                  }}
                  className="rounded-lg bg-[#2556e0] px-3 py-1 text-xs font-medium text-white hover:bg-[#1e46bd] dark:bg-[#6b93ff] dark:text-[#0b0f17]"
                >
                  Prescribe
                </button>
              ) : null,
            'No appointments assigned yet.'
          )}
        </>
      );
    }

    if (me.role === 'STAFF') {
      if (activeTab === 'reg') {
        return (
          <>
            <div className="mb-5">
              <h1 className="text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">
                Register patient
              </h1>
              <p className="mt-1 text-sm text-[#5b6678] dark:text-[#98a3b8]">
                Creates a unique patient ID and a portal login (default password Patient@123).
              </p>
            </div>
            <div className="max-w-3xl rounded-xl border border-[#dde3ec] bg-white p-6 dark:border-[#26304a] dark:bg-[#121826]">
              <PatientRegistrationForm mode="staff" onSubmit={onRegisterPatientStaff} />
            </div>
          </>
        );
      }

      if (activeTab === 'book') {
        return (
          <>
            <div className="mb-5">
              <h1 className="text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">
                Schedule a visit
              </h1>
              <p className="mt-1 text-sm text-[#5b6678] dark:text-[#98a3b8]">
                Book on behalf of a registered patient.
              </p>
            </div>
            {renderBookingForm(true)}
          </>
        );
      }

      if (activeTab === 'bill') {
        const handleInvoiceSubmit = async (e: FormEvent) => {
          e.preventDefault();
          if (invBusy) return;
          setInvBusy(true);
          try {
            const ok = await onCreateInvoice({
              pid: invPid || state.patients[0]?.pid || '',
              items: invItems,
            });
            if (ok) {
              setInvItems([{ d: 'Specialist consultation', c: 'Consultation', a: 800 }]);
            }
          } finally {
            setInvBusy(false);
          }
        };

        return (
          <>
            <div className="mb-5">
              <h1 className="text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">
                Billing
              </h1>
              <p className="mt-1 text-sm text-[#5b6678] dark:text-[#98a3b8]">
                Create invoices and record payments.
              </p>
            </div>
            <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
              <form
                onSubmit={handleInvoiceSubmit}
                className="space-y-4 rounded-xl border border-[#dde3ec] bg-white p-5 xl:col-span-5 dark:border-[#26304a] dark:bg-[#121826]"
              >
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]">
                    Patient
                  </label>
                  <select
                    value={invPid || state.patients[0]?.pid || ''}
                    onChange={(e) => setInvPid(e.target.value)}
                    className={inputClass}
                  >
                    {state.patients.map((p) => (
                      <option key={p.pid} value={p.pid}>
                        {p.pid} · {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <span className="block text-xs font-medium text-[#5b6678] dark:text-[#98a3b8]">
                    Line items
                  </span>
                  {invItems.map((item, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2">
                      <input
                        placeholder="Description"
                        value={item.d}
                        onChange={(e) =>
                          setInvItems((prev) =>
                            prev.map((line, i) =>
                              i === idx ? { ...line, d: e.target.value } : line
                            )
                          )
                        }
                        className={`${inputClass} col-span-6`}
                      />
                      <select
                        value={item.c}
                        onChange={(e) =>
                          setInvItems((prev) =>
                            prev.map((line, i) =>
                              i === idx
                                ? { ...line, c: e.target.value as InvoiceLineItem['c'] }
                                : line
                            )
                          )
                        }
                        className={`${inputClass} col-span-3`}
                      >
                        <option value="Consultation">Consultation</option>
                        <option value="Medicine">Medicine</option>
                        <option value="Lab">Lab</option>
                      </select>
                      <input
                        type="number"
                        min={0}
                        value={item.a}
                        onChange={(e) =>
                          setInvItems((prev) =>
                            prev.map((line, i) =>
                              i === idx ? { ...line, a: Number(e.target.value) || 0 } : line
                            )
                          )
                        }
                        className={`${inputClass} font-mono-tabular col-span-3`}
                      />
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setInvItems((prev) => [...prev, { d: '', c: 'Consultation', a: 0 }])
                    }
                    className="rounded-lg border border-[#dde3ec] px-3 py-1.5 text-xs font-medium text-[#101828] hover:bg-[#f6f8fb] dark:border-[#26304a] dark:text-[#e8edf6] dark:hover:bg-[#182033]"
                  >
                    Add line
                  </button>
                  <button
                    type="submit"
                    disabled={invBusy}
                    className="rounded-lg bg-[#2556e0] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#1e46bd] disabled:opacity-60 dark:bg-[#6b93ff] dark:text-[#0b0f17]"
                  >
                    {invBusy ? 'Generating...' : 'Generate invoice'}
                  </button>
                </div>
              </form>

              <div className="xl:col-span-7">{renderInvoicesTable(state.inv, true)}</div>
            </div>
          </>
        );
      }

      const collected = state.inv.filter((v) => v.paid).reduce((sum, v) => sum + v.total, 0);

      return (
        <>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">
                Front desk
              </h1>
              <p className="mt-1 text-sm text-[#5b6678] dark:text-[#98a3b8]">
                Registered patients and daily operations.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onChangeTab('reg')}
              className="rounded-lg bg-[#2556e0] px-4 py-2 text-sm font-medium text-white hover:bg-[#1e46bd] dark:bg-[#6b93ff] dark:text-[#0b0f17]"
            >
              Register patient
            </button>
          </div>

          <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard label="Patients" value={state.patients.length} />
            <MetricCard label="Appointments" value={state.appts.length} />
            <MetricCard label="Unpaid invoices" value={state.inv.filter((v) => !v.paid).length} />
            <MetricCard label="Collected" value={formatInr(collected)} />
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#dde3ec] bg-white dark:border-[#26304a] dark:bg-[#121826]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#dde3ec] bg-[#f6f8fb] text-xs text-[#5b6678] dark:border-[#26304a] dark:bg-[#182033] dark:text-[#98a3b8]">
                <tr>
                  <th className="px-4 py-3 font-medium">ID</th>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Age / sex</th>
                  <th className="px-4 py-3 font-medium">Blood</th>
                  <th className="px-4 py-3 font-medium">Contact</th>
                  <th className="px-4 py-3 font-medium">Registered</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#dde3ec] dark:divide-[#26304a]">
                {state.patients.map((p) => (
                  <tr key={p.pid}>
                    <td className="font-mono-tabular px-4 py-3 text-xs font-semibold text-[#2556e0] dark:text-[#6b93ff]">
                      {p.pid}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#101828] dark:text-[#e8edf6]">
                      {p.name}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#5b6678] dark:text-[#98a3b8]">
                      {p.age} · {p.gender}
                    </td>
                    <td className="font-mono-tabular px-4 py-3 text-xs font-semibold text-[#101828] dark:text-[#e8edf6]">
                      {p.blood}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#5b6678] dark:text-[#98a3b8]">
                      <div>{p.phone}</div>
                      <div>{p.email}</div>
                    </td>
                    <td className="font-mono-tabular px-4 py-3 text-xs text-[#5b6678] dark:text-[#98a3b8]">
                      {p.on}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      );
    }

    // ADMIN role
    const renderAuditTable = (limit: number) => (
      <div className="overflow-x-auto rounded-xl border border-[#dde3ec] bg-white dark:border-[#26304a] dark:bg-[#121826]">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#dde3ec] bg-[#f6f8fb] text-xs text-[#5b6678] dark:border-[#26304a] dark:bg-[#182033] dark:text-[#98a3b8]">
            <tr>
              <th className="px-4 py-3 font-medium">Time</th>
              <th className="px-4 py-3 font-medium">Event</th>
              <th className="px-4 py-3 font-medium">Actor</th>
              <th className="px-4 py-3 font-medium">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#dde3ec] dark:divide-[#26304a]">
            {state.log.slice(0, limit).map((entry) => {
              const isAlert = /FAILED|BLOCKED/.test(entry.act);
              return (
                <tr key={entry.id}>
                  <td className="font-mono-tabular whitespace-nowrap px-4 py-2.5 text-xs text-[#5b6678] dark:text-[#98a3b8]">
                    {entry.ts}
                  </td>
                  <td
                    className={`font-mono-tabular px-4 py-2.5 text-xs font-semibold ${
                      isAlert
                        ? 'text-[#b42318] dark:text-[#ff8d82]'
                        : 'text-[#2556e0] dark:text-[#6b93ff]'
                    }`}
                  >
                    {entry.act}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-[#101828] dark:text-[#e8edf6]">
                    {entry.who} ({entry.role})
                  </td>
                  <td className="px-4 py-2.5 text-xs text-[#5b6678] dark:text-[#98a3b8]">
                    {entry.det}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );

    if (activeTab === 'users') {
      return (
        <>
          <div className="mb-5">
            <h1 className="text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">Accounts</h1>
            <p className="mt-1 text-sm text-[#5b6678] dark:text-[#98a3b8]">
              Suspend or restore portal access.
            </p>
          </div>
          <div className="overflow-x-auto rounded-xl border border-[#dde3ec] bg-white dark:border-[#26304a] dark:bg-[#121826]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#dde3ec] bg-[#f6f8fb] text-xs text-[#5b6678] dark:border-[#26304a] dark:bg-[#182033] dark:text-[#98a3b8]">
                <tr>
                  <th className="px-4 py-3 font-medium">ID</th>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Login</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#dde3ec] dark:divide-[#26304a]">
                {state.users.map((u) => (
                  <tr key={u.id}>
                    <td className="font-mono-tabular px-4 py-3 text-xs text-[#5b6678] dark:text-[#98a3b8]">
                      {u.id}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#101828] dark:text-[#e8edf6]">
                      {u.name}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#5b6678] dark:text-[#98a3b8]">
                      {u.user}
                    </td>
                    <td className="font-mono-tabular px-4 py-3 text-xs font-medium text-[#2556e0] dark:text-[#6b93ff]">
                      {u.role}
                    </td>
                    <td className="px-4 py-3">
                      <StatusLabel status={u.active ? 'Active' : 'Suspended'} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {u.id !== me.id && (
                        <button
                          type="button"
                          onClick={() => onToggleUser(u.id)}
                          className={`rounded-lg px-3 py-1 text-xs font-medium ${
                            u.active
                              ? 'bg-[#fde4e1] text-[#b42318] hover:bg-[#fbd2cd] dark:bg-[#3a1512] dark:text-[#ff8d82]'
                              : 'bg-[#dff5e9] text-[#0a7a45] hover:bg-[#ccecd9] dark:bg-[#0f2e20] dark:text-[#5fdb9b]'
                          }`}
                        >
                          {u.active ? 'Suspend' : 'Activate'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      );
    }

    if (activeTab === 'audit') {
      return (
        <>
          <div className="mb-5">
            <h1 className="text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">
              Audit log
            </h1>
            <p className="mt-1 text-sm text-[#5b6678] dark:text-[#98a3b8]">
              Every registration, sign-in, booking, prescription, and payment.
            </p>
          </div>
          {renderAuditTable(120)}
        </>
      );
    }

    const revenue = state.inv.filter((v) => v.paid).reduce((sum, v) => sum + v.total, 0);

    return (
      <>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-[#101828] dark:text-[#e8edf6]">
              Operations
            </h1>
            <p className="mt-1 text-sm text-[#5b6678] dark:text-[#98a3b8]">
              Hospital-wide snapshot.
            </p>
          </div>
          <button
            type="button"
            onClick={onResetDemo}
            className="rounded-lg border border-[#dde3ec] px-4 py-2 text-xs font-medium text-[#101828] hover:bg-[#f6f8fb] dark:border-[#26304a] dark:text-[#e8edf6] dark:hover:bg-[#182033]"
          >
            Restore demo data
          </button>
        </div>

        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <MetricCard label="Accounts" value={state.users.length} />
          <MetricCard label="Patients" value={state.patients.length} />
          <MetricCard label="Prescriptions" value={state.rx.length} />
          <MetricCard label="Revenue" value={formatInr(revenue)} />
        </div>

        <div className="mb-2 text-sm font-semibold text-[#101828] dark:text-[#e8edf6]">
          Recent activity
        </div>
        {renderAuditTable(8)}
      </>
    );
  };

  return (
    <div className="grid min-h-screen grid-cols-1 md:grid-cols-[240px_1fr]">
      <aside className="no-print flex flex-row items-center gap-2 overflow-x-auto border-b border-[#dde3ec] bg-white px-4 py-3 md:sticky md:top-0 md:h-screen md:flex-col md:items-stretch md:border-b-0 md:border-r md:px-3.5 md:py-5 dark:border-[#26304a] dark:bg-[#121826]">
        <div className="mr-4 flex items-center gap-2.5 text-lg font-semibold text-[#101828] whitespace-nowrap shrink-0 md:mb-4 md:mr-0 md:px-2 dark:text-[#e8edf6]">
          <span
            aria-hidden="true"
            className="relative inline-block h-7 w-7 rounded-lg bg-[#2556e0] dark:bg-[#6b93ff]"
          >
            <span className="absolute left-1/2 top-1/2 h-1 w-4 -translate-x-1/2 -translate-y-1/2 bg-white dark:bg-[#0b0f17]" />
            <span className="absolute left-1/2 top-1/2 h-4 w-1 -translate-x-1/2 -translate-y-1/2 bg-white dark:bg-[#0b0f17]" />
          </span>
          <span className="font-display">Vitalis</span>
        </div>

        <nav className="flex flex-row gap-1 md:flex-col">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => onChangeTab(key)}
              className={`rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                activeTab === key
                  ? 'bg-[#e8eefd] text-[#2556e0] dark:bg-[#1b2748] dark:text-[#6b93ff]'
                  : 'text-[#5b6678] hover:bg-[#f6f8fb] hover:text-[#101828] dark:text-[#98a3b8] dark:hover:bg-[#182033] dark:hover:text-[#e8edf6]'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2 md:ml-0 md:mt-auto md:flex-col md:items-stretch md:border-t md:border-[#dde3ec] md:pt-4 md:dark:border-[#26304a]">
          <div className="hidden px-2 md:block">
            <div className="truncate text-sm font-semibold text-[#101828] dark:text-[#e8edf6]">
              {me.name}
            </div>
            <div className="font-mono-tabular text-xs text-[#5b6678] dark:text-[#98a3b8]">
              {me.role.toLowerCase()} · {me.pid || me.doc || me.id}
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#dde3ec] px-3 py-1.5 text-xs font-medium text-[#101828] hover:bg-[#f6f8fb] whitespace-nowrap dark:border-[#26304a] dark:text-[#e8edf6] dark:hover:bg-[#182033]"
          >
            {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span className="hidden md:inline">{dark ? 'Light mode' : 'Dark mode'}</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#dde3ec] px-3 py-1.5 text-xs font-medium text-[#101828] hover:bg-[#f6f8fb] whitespace-nowrap dark:border-[#26304a] dark:text-[#e8edf6] dark:hover:bg-[#182033]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </button>
        </div>
      </aside>

      <main className="mx-auto w-full max-w-5xl px-6 py-8">{renderMainContent()}</main>
    </div>
  );
}
