export type Role = 'PATIENT' | 'DOCTOR' | 'STAFF' | 'ADMIN';

export type AppointmentStatus = 'Scheduled' | 'Completed' | 'Cancelled';

export type Gender = 'Female' | 'Male' | 'Other';

export type BloodGroup = 'O+' | 'O-' | 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-';

export interface SafeUser {
  id: string;
  user: string;
  role: Role;
  name: string;
  pid?: string;
  doc?: string;
  spec?: string;
  exp?: string;
  fee?: number;
  active: boolean;
}

export interface DoctorSummary {
  id: string;
  doc: string;
  name: string;
  spec: string;
  exp: string;
  fee: number;
}

export interface PatientRecord {
  pid: string;
  name: string;
  age: number;
  dob?: string;
  gender: Gender;
  blood: BloodGroup;
  phone: string;
  email: string;
  address?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  hist: string;
  on: string;
}

export interface AppointmentRecord {
  id: string;
  pid: string;
  pn: string;
  doc: string;
  dn: string;
  spec: string;
  date: string;
  slot: string;
  reason: string;
  st: AppointmentStatus;
}

export interface BookedSlot {
  doc: string;
  date: string;
  slot: string;
}

export interface MedicationItem {
  n: string;
  d: string;
  f: string;
  t: string;
}

export interface PrescriptionRecord {
  id: string;
  apt: string;
  pid: string;
  pn: string;
  doc: string;
  dn: string;
  dx: string;
  meds: MedicationItem[];
  note: string;
  date: string;
}

export interface InvoiceLineItem {
  d: string;
  c: 'Consultation' | 'Medicine' | 'Lab';
  a: number;
}

export interface InvoiceRecord {
  id: string;
  apt: string;
  pid: string;
  pn: string;
  items: InvoiceLineItem[];
  total: number;
  paid: boolean;
  method: string | null;
  rcpt: string | null;
  date: string;
  paidAt: string | null;
}

export interface AuditLogRecord {
  id: string;
  ts: string;
  role: string;
  who: string;
  act: string;
  det: string;
}

export interface PublicSummary {
  patientCount: number;
  doctors: DoctorSummary[];
  slots: string[];
}

export interface PortalState {
  user: SafeUser;
  doctors: DoctorSummary[];
  slots: string[];
  patients: PatientRecord[];
  appts: AppointmentRecord[];
  rx: PrescriptionRecord[];
  inv: InvoiceRecord[];
  users: SafeUser[];
  log: AuditLogRecord[];
  bookedSlots: BookedSlot[];
}

export interface PatientRegistrationFormValues {
  name: string;
  email: string;
  phone: string;
  dob: string;
  age: string;
  gender: Gender;
  blood: BloodGroup;
  address: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  hist: string;
  password: string;
  confirmPassword: string;
  consent: boolean;
}

export interface RegistrationActionResult {
  ok: boolean;
  patient?: PatientRecord;
  user?: SafeUser;
  token?: string;
  errors?: Record<string, string>;
  errorMessage?: string;
}
