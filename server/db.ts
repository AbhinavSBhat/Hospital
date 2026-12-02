import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { Pool } from 'pg';
import { hashPassword, stripPasswordHash } from './auth.ts';
import type {
  AppointmentRecord,
  AuditLogRecord,
  BookedSlot,
  DoctorSummary,
  InvoiceLineItem,
  InvoiceRecord,
  MedicationItem,
  PatientRecord,
  PatientRegistrationInput,
  PrescriptionRecord,
  Role,
  SafeUser,
  StoredUser,
} from './types.ts';
import {
  isoDateOffset,
  normalizeEmail,
  normalizePhone,
  validateRegistrationInput,
} from './validation.ts';

export type StorageKind = 'postgres' | 'sqlite';

export interface DbMutationError {
  ok: false;
  status: number;
  error: string;
  errors?: Record<string, string>;
}

export interface DbRegisterResult {
  ok: true;
  patient: PatientRecord;
  user: SafeUser;
}

export interface VitalisDatabase {
  kind: StorageKind;
  init(): Promise<void>;
  getPublicSummary(): Promise<{ patientCount: number; doctors: DoctorSummary[] }>;
  findUserByIdentifier(identifier: string): Promise<StoredUser | null>;
  findUserById(id: string): Promise<StoredUser | null>;
  getDoctors(): Promise<DoctorSummary[]>;
  getBookedSlots(): Promise<BookedSlot[]>;
  getAllUsers(): Promise<SafeUser[]>;
  getPatients(filterPid?: string): Promise<PatientRecord[]>;
  getAppointments(filter?: { pid?: string; doc?: string }): Promise<AppointmentRecord[]>;
  getPrescriptions(filter?: { pid?: string; doc?: string }): Promise<PrescriptionRecord[]>;
  getInvoices(filter?: { pid?: string }): Promise<InvoiceRecord[]>;
  getAuditLogs(limit?: number): Promise<AuditLogRecord[]>;
  appendAuditLog(act: string, det: string, role?: string, who?: string): Promise<void>;
  registerPatient(
    input: PatientRegistrationInput,
    mode: 'self' | 'staff',
    actor: SafeUser | null
  ): Promise<DbRegisterResult | DbMutationError>;
  bookAppointment(
    actor: SafeUser,
    input: { pid?: string; doc: string; date: string; slot: string; reason?: string }
  ): Promise<{ ok: true; appointment: AppointmentRecord } | DbMutationError>;
  cancelAppointment(
    actor: SafeUser,
    aptId: string
  ): Promise<{ ok: true; appointment: AppointmentRecord } | DbMutationError>;
  issuePrescription(
    actor: SafeUser,
    input: { aptId: string; diagnosis: string; meds: MedicationItem[]; note?: string }
  ): Promise<{ ok: true; rx: PrescriptionRecord } | DbMutationError>;
  createInvoice(
    actor: SafeUser,
    input: { pid: string; items: InvoiceLineItem[] }
  ): Promise<{ ok: true; invoice: InvoiceRecord } | DbMutationError>;
  payInvoice(
    actor: SafeUser,
    invoiceId: string,
    method: string
  ): Promise<{ ok: true; invoice: InvoiceRecord } | DbMutationError>;
  toggleUserActive(
    actor: SafeUser,
    targetUserId: string
  ): Promise<{ ok: true; user: SafeUser } | DbMutationError>;
  resetBaseline(actor: SafeUser): Promise<void>;
}

function randomCode(prefix: string): string {
  return `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
}

function buildBaselineSeed() {
  const adminPass = process.env.ADMIN_PASSCODE?.trim() || 'abhinav123';
  const users: StoredUser[] = [
    {
      id: 'U-ADM',
      user: 'abhinav',
      passwordHash: hashPassword(adminPass),
      role: 'ADMIN',
      name: 'Abhinav',
      active: true,
    },
    {
      id: 'U-D1',
      doc: 'DOC-101',
      user: 'dr.sharma@vitalis.org',
      passwordHash: hashPassword('Doctor@123'),
      role: 'DOCTOR',
      name: 'Dr. Ananya Sharma, MD',
      spec: 'Cardiology',
      exp: '14 years',
      fee: 800,
      active: true,
    },
    {
      id: 'U-D2',
      doc: 'DOC-102',
      user: 'dr.menon@vitalis.org',
      passwordHash: hashPassword('Doctor@123'),
      role: 'DOCTOR',
      name: 'Dr. Rohan Menon, MS',
      spec: 'Neurology',
      exp: '11 years',
      fee: 950,
      active: true,
    },
    {
      id: 'U-D3',
      doc: 'DOC-103',
      user: 'dr.kapoor@vitalis.org',
      passwordHash: hashPassword('Doctor@123'),
      role: 'DOCTOR',
      name: 'Dr. Meera Kapoor, DNB',
      spec: 'Orthopedics',
      exp: '9 years',
      fee: 700,
      active: true,
    },
    {
      id: 'U-S1',
      user: 'reception@vitalis.org',
      passwordHash: hashPassword('Staff@123'),
      role: 'STAFF',
      name: 'Priya Nair',
      active: true,
    },
    {
      id: 'U-P1',
      pid: 'PAT-2026-001',
      user: 'arjun.verma@gmail.com',
      passwordHash: hashPassword('Patient@123'),
      role: 'PATIENT',
      name: 'Arjun Verma',
      active: true,
    },
    {
      id: 'U-P2',
      pid: 'PAT-2026-002',
      user: 'sneha.kulkarni@gmail.com',
      passwordHash: hashPassword('Patient@123'),
      role: 'PATIENT',
      name: 'Sneha Kulkarni',
      active: true,
    },
  ];

  const patients: PatientRecord[] = [
    {
      pid: 'PAT-2026-001',
      name: 'Arjun Verma',
      age: 38,
      dob: '1988-04-12',
      gender: 'Male',
      blood: 'O+',
      phone: '+91 98450 11223',
      email: 'arjun.verma@gmail.com',
      hist: 'Mild hypertension, lifestyle managed. No known drug allergies.',
      on: isoDateOffset(-12),
    },
    {
      pid: 'PAT-2026-002',
      name: 'Sneha Kulkarni',
      age: 29,
      dob: '1997-08-21',
      gender: 'Female',
      blood: 'A+',
      phone: '+91 98450 44556',
      email: 'sneha.kulkarni@gmail.com',
      hist: 'Seasonal allergic rhinitis. Penicillin sensitivity.',
      on: isoDateOffset(-5),
    },
  ];

  const appts: AppointmentRecord[] = [
    {
      id: 'APT-8801',
      pid: 'PAT-2026-001',
      pn: 'Arjun Verma',
      doc: 'DOC-101',
      dn: 'Dr. Ananya Sharma, MD',
      spec: 'Cardiology',
      date: isoDateOffset(0),
      slot: '10:00 AM',
      reason: 'Routine cardiac evaluation and ECG review',
      st: 'Scheduled',
    },
    {
      id: 'APT-8802',
      pid: 'PAT-2026-002',
      pn: 'Sneha Kulkarni',
      doc: 'DOC-102',
      dn: 'Dr. Rohan Menon, MS',
      spec: 'Neurology',
      date: isoDateOffset(0),
      slot: '11:00 AM',
      reason: 'Recurring migraine, visual aura assessment',
      st: 'Completed',
    },
  ];

  const rx: PrescriptionRecord[] = [
    {
      id: 'RX-5001',
      apt: 'APT-8802',
      pid: 'PAT-2026-002',
      pn: 'Sneha Kulkarni',
      doc: 'DOC-102',
      dn: 'Dr. Rohan Menon, MS',
      dx: 'Episodic migraine',
      meds: [
        {
          n: 'Sumatriptan 50mg',
          d: '1 tablet',
          f: 'At onset, as needed',
          t: '10 days',
        },
        {
          n: 'Naproxen 250mg',
          d: '1 tablet',
          f: 'Twice daily after meals',
          t: '5 days',
        },
      ],
      note: 'Stay hydrated, limit screen glare, follow up in 2 weeks.',
      date: isoDateOffset(0),
    },
  ];

  const inv: InvoiceRecord[] = [
    {
      id: 'INV-9001',
      apt: 'APT-8802',
      pid: 'PAT-2026-002',
      pn: 'Sneha Kulkarni',
      items: [
        { d: 'Neurology consultation', c: 'Consultation', a: 950 },
        { d: 'Pharmacy: Sumatriptan and Naproxen', c: 'Medicine', a: 420 },
        { d: 'Digital neuro-screening panel', c: 'Lab', a: 650 },
      ],
      total: 2020,
      paid: false,
      method: null,
      rcpt: null,
      date: isoDateOffset(0),
      paidAt: null,
    },
  ];

  const log: AuditLogRecord[] = [
    {
      id: 'LOG-1',
      ts: new Date().toLocaleString(),
      role: 'SYSTEM',
      who: 'Vitalis core',
      act: 'SYSTEM_INITIALIZED',
      det: 'Persistent database storage, role isolation, and audit logging are active.',
    },
  ];

  return { users, patients, appts, rx, inv, log };
}

function nextPatientSequence(pids: string[]): number {
  let maxSeq = pids.length;
  for (const pid of pids) {
    const match = /-(\d+)$/.exec(pid);
    if (match) {
      const n = Number(match[1]);
      if (n > maxSeq) {
        maxSeq = n;
      }
    }
  }
  return maxSeq + 1;
}

function mapUserRow(row: Record<string, unknown>): StoredUser {
  return {
    id: String(row.id),
    user: String(row.username),
    passwordHash: String(row.password_hash),
    role: String(row.role) as Role,
    name: String(row.name),
    pid: row.pid ? String(row.pid) : undefined,
    doc: row.doc ? String(row.doc) : undefined,
    spec: row.spec ? String(row.spec) : undefined,
    exp: row.exp ? String(row.exp) : undefined,
    fee: row.fee !== null && row.fee !== undefined ? Number(row.fee) : undefined,
    active: Boolean(row.active),
  };
}

function mapPatientRow(row: Record<string, unknown>): PatientRecord {
  return {
    pid: String(row.pid),
    name: String(row.name),
    age: Number(row.age),
    dob: row.dob ? String(row.dob) : undefined,
    gender: String(row.gender) as PatientRecord['gender'],
    blood: String(row.blood) as PatientRecord['blood'],
    phone: String(row.phone),
    email: String(row.email),
    address: row.address ? String(row.address) : undefined,
    emergencyContactName: row.emergency_contact_name
      ? String(row.emergency_contact_name)
      : undefined,
    emergencyContactPhone: row.emergency_contact_phone
      ? String(row.emergency_contact_phone)
      : undefined,
    hist: String(row.hist),
    on: String(row.registered_on),
  };
}

function mapApptRow(row: Record<string, unknown>): AppointmentRecord {
  return {
    id: String(row.id),
    pid: String(row.pid),
    pn: String(row.patient_name),
    doc: String(row.doc),
    dn: String(row.doctor_name),
    spec: String(row.spec),
    date: String(row.appt_date),
    slot: String(row.slot),
    reason: String(row.reason),
    st: String(row.status) as AppointmentRecord['st'],
  };
}

function mapRxRow(row: Record<string, unknown>): PrescriptionRecord {
  return {
    id: String(row.id),
    apt: String(row.apt_id),
    pid: String(row.pid),
    pn: String(row.patient_name),
    doc: String(row.doc),
    dn: String(row.doctor_name),
    dx: String(row.diagnosis),
    meds: JSON.parse(String(row.meds_json)) as MedicationItem[],
    note: String(row.note),
    date: String(row.rx_date),
  };
}

function mapInvRow(row: Record<string, unknown>): InvoiceRecord {
  return {
    id: String(row.id),
    apt: String(row.apt_id),
    pid: String(row.pid),
    pn: String(row.patient_name),
    items: JSON.parse(String(row.items_json)) as InvoiceLineItem[],
    total: Number(row.total),
    paid: Boolean(row.paid),
    method: row.method ? String(row.method) : null,
    rcpt: row.rcpt ? String(row.rcpt) : null,
    date: String(row.inv_date),
    paidAt: row.paid_at ? String(row.paid_at) : null,
  };
}

function mapLogRow(row: Record<string, unknown>): AuditLogRecord {
  return {
    id: String(row.id),
    ts: String(row.ts),
    role: String(row.role),
    who: String(row.who),
    act: String(row.act),
    det: String(row.det),
  };
}

class SqliteVitalisDatabase implements VitalisDatabase {
  public readonly kind: StorageKind = 'sqlite';
  private db: Database.Database;

  constructor(dbPath: string) {
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
  }

  async init(): Promise<void> {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL,
        name TEXT NOT NULL,
        pid TEXT,
        doc TEXT,
        spec TEXT,
        exp TEXT,
        fee INTEGER,
        active INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS patients (
        pid TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        age INTEGER NOT NULL,
        dob TEXT,
        gender TEXT NOT NULL,
        blood TEXT NOT NULL,
        phone TEXT NOT NULL,
        phone_norm TEXT UNIQUE NOT NULL,
        email TEXT UNIQUE NOT NULL,
        address TEXT,
        emergency_contact_name TEXT,
        emergency_contact_phone TEXT,
        hist TEXT NOT NULL,
        registered_on TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS appointments (
        id TEXT PRIMARY KEY,
        pid TEXT NOT NULL,
        patient_name TEXT NOT NULL,
        doc TEXT NOT NULL,
        doctor_name TEXT NOT NULL,
        spec TEXT NOT NULL,
        appt_date TEXT NOT NULL,
        slot TEXT NOT NULL,
        reason TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS prescriptions (
        id TEXT PRIMARY KEY,
        apt_id TEXT NOT NULL,
        pid TEXT NOT NULL,
        patient_name TEXT NOT NULL,
        doc TEXT NOT NULL,
        doctor_name TEXT NOT NULL,
        diagnosis TEXT NOT NULL,
        meds_json TEXT NOT NULL,
        note TEXT NOT NULL,
        rx_date TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS invoices (
        id TEXT PRIMARY KEY,
        apt_id TEXT NOT NULL,
        pid TEXT NOT NULL,
        patient_name TEXT NOT NULL,
        items_json TEXT NOT NULL,
        total INTEGER NOT NULL,
        paid INTEGER NOT NULL DEFAULT 0,
        method TEXT,
        rcpt TEXT,
        inv_date TEXT NOT NULL,
        paid_at TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        ts TEXT NOT NULL,
        role TEXT NOT NULL,
        who TEXT NOT NULL,
        act TEXT NOT NULL,
        det TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);

    const countRow = this.db.prepare('SELECT COUNT(*) AS cnt FROM users').get() as { cnt: number };
    if (countRow.cnt === 0) {
      this.seedBaselineSync();
    }
  }

  private seedBaselineSync(): void {
    const seed = buildBaselineSeed();
    const now = Date.now();
    const insertUser = this.db.prepare(`
      INSERT INTO users (id, username, password_hash, role, name, pid, doc, spec, exp, fee, active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertPatient = this.db.prepare(`
      INSERT INTO patients (pid, name, age, dob, gender, blood, phone, phone_norm, email, address, emergency_contact_name, emergency_contact_phone, hist, registered_on, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertAppt = this.db.prepare(`
      INSERT INTO appointments (id, pid, patient_name, doc, doctor_name, spec, appt_date, slot, reason, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertRx = this.db.prepare(`
      INSERT INTO prescriptions (id, apt_id, pid, patient_name, doc, doctor_name, diagnosis, meds_json, note, rx_date, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertInv = this.db.prepare(`
      INSERT INTO invoices (id, apt_id, pid, patient_name, items_json, total, paid, method, rcpt, inv_date, paid_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertLog = this.db.prepare(`
      INSERT INTO audit_logs (id, ts, role, who, act, det, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const tx = this.db.transaction(() => {
      this.db.prepare('DELETE FROM audit_logs').run();
      this.db.prepare('DELETE FROM invoices').run();
      this.db.prepare('DELETE FROM prescriptions').run();
      this.db.prepare('DELETE FROM appointments').run();
      this.db.prepare('DELETE FROM patients').run();
      this.db.prepare('DELETE FROM users').run();

      seed.users.forEach((u, idx) => {
        insertUser.run(
          u.id,
          u.user.toLowerCase(),
          u.passwordHash,
          u.role,
          u.name,
          u.pid ?? null,
          u.doc ?? null,
          u.spec ?? null,
          u.exp ?? null,
          u.fee ?? null,
          u.active ? 1 : 0,
          now + idx
        );
      });

      seed.patients.forEach((p, idx) => {
        insertPatient.run(
          p.pid,
          p.name,
          p.age,
          p.dob ?? null,
          p.gender,
          p.blood,
          p.phone,
          normalizePhone(p.phone),
          normalizeEmail(p.email),
          p.address ?? null,
          p.emergencyContactName ?? null,
          p.emergencyContactPhone ?? null,
          p.hist,
          p.on,
          now + idx
        );
      });

      seed.appts.forEach((a, idx) => {
        insertAppt.run(
          a.id,
          a.pid,
          a.pn,
          a.doc,
          a.dn,
          a.spec,
          a.date,
          a.slot,
          a.reason,
          a.st,
          now - idx
        );
      });

      seed.rx.forEach((r, idx) => {
        insertRx.run(
          r.id,
          r.apt,
          r.pid,
          r.pn,
          r.doc,
          r.dn,
          r.dx,
          JSON.stringify(r.meds),
          r.note,
          r.date,
          now - idx
        );
      });

      seed.inv.forEach((v, idx) => {
        insertInv.run(
          v.id,
          v.apt,
          v.pid,
          v.pn,
          JSON.stringify(v.items),
          v.total,
          v.paid ? 1 : 0,
          v.method,
          v.rcpt,
          v.date,
          v.paidAt,
          now - idx
        );
      });

      seed.log.forEach((l, idx) => {
        insertLog.run(l.id, l.ts, l.role, l.who, l.act, l.det, now - idx);
      });
    });

    tx();
  }

  private insertAuditSync(act: string, det: string, role = 'ANON', who = 'Unknown'): void {
    this.db
      .prepare(
        'INSERT INTO audit_logs (id, ts, role, who, act, det, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        `${randomCode('LOG')}-${Math.floor(Math.random() * 999)}`,
        new Date().toLocaleString(),
        role,
        who,
        act,
        det,
        Date.now()
      );
  }

  async appendAuditLog(act: string, det: string, role = 'ANON', who = 'Unknown'): Promise<void> {
    this.insertAuditSync(act, det, role, who);
  }

  async getPublicSummary(): Promise<{ patientCount: number; doctors: DoctorSummary[] }> {
    const countRow = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM patients')
      .get() as { cnt: number };
    const doctors = await this.getDoctors();
    return { patientCount: countRow.cnt, doctors };
  }

  async findUserByIdentifier(identifier: string): Promise<StoredUser | null> {
    const row = this.db
      .prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1')
      .get(identifier.trim()) as Record<string, unknown> | undefined;
    return row ? mapUserRow(row) : null;
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    const row = this.db
      .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
      .get(id) as Record<string, unknown> | undefined;
    return row ? mapUserRow(row) : null;
  }

  async getDoctors(): Promise<DoctorSummary[]> {
    const rows = this.db
      .prepare("SELECT id, doc, name, spec, exp, fee FROM users WHERE role = 'DOCTOR' ORDER BY id ASC")
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: String(r.id),
      doc: String(r.doc ?? ''),
      name: String(r.name),
      spec: String(r.spec ?? ''),
      exp: String(r.exp ?? ''),
      fee: Number(r.fee ?? 0),
    }));
  }

  async getBookedSlots(): Promise<BookedSlot[]> {
    const rows = this.db
      .prepare("SELECT doc, appt_date, slot FROM appointments WHERE status != 'Cancelled'")
      .all() as Record<string, unknown>[];
    return rows.map((r) => ({
      doc: String(r.doc),
      date: String(r.appt_date),
      slot: String(r.slot),
    }));
  }

  async getAllUsers(): Promise<SafeUser[]> {
    const rows = this.db
      .prepare('SELECT * FROM users ORDER BY created_at ASC')
      .all() as Record<string, unknown>[];
    return rows.map((r) => stripPasswordHash(mapUserRow(r)));
  }

  async getPatients(filterPid?: string): Promise<PatientRecord[]> {
    const rows = filterPid
      ? (this.db
          .prepare('SELECT * FROM patients WHERE pid = ? ORDER BY created_at ASC')
          .all(filterPid) as Record<string, unknown>[])
      : (this.db
          .prepare('SELECT * FROM patients ORDER BY created_at ASC')
          .all() as Record<string, unknown>[]);
    return rows.map(mapPatientRow);
  }

  async getAppointments(filter?: { pid?: string; doc?: string }): Promise<AppointmentRecord[]> {
    if (filter?.pid) {
      const rows = this.db
        .prepare('SELECT * FROM appointments WHERE pid = ? ORDER BY created_at DESC')
        .all(filter.pid) as Record<string, unknown>[];
      return rows.map(mapApptRow);
    }
    if (filter?.doc) {
      const rows = this.db
        .prepare('SELECT * FROM appointments WHERE doc = ? ORDER BY created_at DESC')
        .all(filter.doc) as Record<string, unknown>[];
      return rows.map(mapApptRow);
    }
    const rows = this.db
      .prepare('SELECT * FROM appointments ORDER BY created_at DESC')
      .all() as Record<string, unknown>[];
    return rows.map(mapApptRow);
  }

  async getPrescriptions(filter?: { pid?: string; doc?: string }): Promise<PrescriptionRecord[]> {
    if (filter?.pid) {
      const rows = this.db
        .prepare('SELECT * FROM prescriptions WHERE pid = ? ORDER BY created_at DESC')
        .all(filter.pid) as Record<string, unknown>[];
      return rows.map(mapRxRow);
    }
    if (filter?.doc) {
      const rows = this.db
        .prepare('SELECT * FROM prescriptions WHERE doc = ? ORDER BY created_at DESC')
        .all(filter.doc) as Record<string, unknown>[];
      return rows.map(mapRxRow);
    }
    const rows = this.db
      .prepare('SELECT * FROM prescriptions ORDER BY created_at DESC')
      .all() as Record<string, unknown>[];
    return rows.map(mapRxRow);
  }

  async getInvoices(filter?: { pid?: string }): Promise<InvoiceRecord[]> {
    const rows = filter?.pid
      ? (this.db
          .prepare('SELECT * FROM invoices WHERE pid = ? ORDER BY created_at DESC')
          .all(filter.pid) as Record<string, unknown>[])
      : (this.db
          .prepare('SELECT * FROM invoices ORDER BY created_at DESC')
          .all() as Record<string, unknown>[]);
    return rows.map(mapInvRow);
  }

  async getAuditLogs(limit = 120): Promise<AuditLogRecord[]> {
    const rows = this.db
      .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?')
      .all(limit) as Record<string, unknown>[];
    return rows.map(mapLogRow);
  }

  async registerPatient(
    input: PatientRegistrationInput,
    mode: 'self' | 'staff',
    actor: SafeUser | null
  ): Promise<DbRegisterResult | DbMutationError> {
    if (mode === 'staff' && (!actor || (actor.role !== 'STAFF' && actor.role !== 'ADMIN'))) {
      this.insertAuditSync(
        'RBAC_BLOCKED',
        'Unauthorized attempt to register patient via staff flow.',
        actor?.role ?? 'ANON',
        actor?.name ?? 'Unknown'
      );
      return {
        ok: false,
        status: 403,
        error: 'Only reception staff or administrators can register walk-in patients.',
        errors: { form: 'Only reception staff or administrators can register walk-in patients.' },
      };
    }

    const now = new Date();
    const validation = validateRegistrationInput(input, mode, now);
    if (!validation.valid || validation.resolvedAge === null) {
      const firstError =
        Object.values(validation.errors)[0] || 'Please fix the highlighted registration fields.';
      return { ok: false, status: 400, error: firstError, errors: validation.errors };
    }

    const email = normalizeEmail(input.email);
    const phoneNorm = normalizePhone(input.phone);

    const tx = this.db.transaction((): DbRegisterResult | DbMutationError => {
      const existingPatientEmail = this.db
        .prepare('SELECT pid, name FROM patients WHERE email = ? LIMIT 1')
        .get(email) as { pid: string; name: string } | undefined;
      if (existingPatientEmail) {
        return {
          ok: false,
          status: 409,
          error: `Email already registered as ${existingPatientEmail.pid} (${existingPatientEmail.name}).`,
          errors: {
            email: `An account with this email is already registered (${existingPatientEmail.pid}).`,
          },
        };
      }

      const existingUser = this.db
        .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) LIMIT 1')
        .get(email) as { id: string } | undefined;
      if (existingUser) {
        return {
          ok: false,
          status: 409,
          error: 'This email is already in use by another portal account.',
          errors: { email: 'This email is already associated with an existing Vitalis account.' },
        };
      }

      const existingPhone = this.db
        .prepare('SELECT pid, name FROM patients WHERE phone_norm = ? LIMIT 1')
        .get(phoneNorm) as { pid: string; name: string } | undefined;
      if (existingPhone) {
        return {
          ok: false,
          status: 409,
          error: `Phone already registered as ${existingPhone.pid} (${existingPhone.name}).`,
          errors: {
            phone: `This phone number is already linked to patient ${existingPhone.pid}.`,
          },
        };
      }

      const allPids = (
        this.db.prepare('SELECT pid FROM patients').all() as { pid: string }[]
      ).map((r) => r.pid);
      const seq = String(nextPatientSequence(allPids)).padStart(3, '0');
      const pid = `PAT-${now.getFullYear()}-${seq}`;
      const name = String(input.name ?? '').trim();
      const phone = String(input.phone ?? '').trim();
      const rawPassword =
        mode === 'self' ? String(input.password) : input.password?.trim() || 'Patient@123';

      const patient: PatientRecord = {
        pid,
        name,
        age: validation.resolvedAge as number,
        dob: input.dob?.trim() || undefined,
        gender: input.gender as PatientRecord['gender'],
        blood: input.blood as PatientRecord['blood'],
        phone,
        email,
        address: input.address?.trim() || undefined,
        emergencyContactName: input.emergencyContactName?.trim() || undefined,
        emergencyContactPhone: input.emergencyContactPhone?.trim() || undefined,
        hist: input.hist?.trim() || 'No prior conditions reported.',
        on: isoDateOffset(0),
      };

      const user: SafeUser = {
        id: `U-P${seq}`,
        pid,
        user: email,
        role: 'PATIENT',
        name,
        active: true,
      };

      const createdAt = Date.now();
      this.db
        .prepare(
          `INSERT INTO patients (
            pid, name, age, dob, gender, blood, phone, phone_norm, email,
            address, emergency_contact_name, emergency_contact_phone, hist, registered_on, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          patient.pid,
          patient.name,
          patient.age,
          patient.dob ?? null,
          patient.gender,
          patient.blood,
          patient.phone,
          phoneNorm,
          patient.email,
          patient.address ?? null,
          patient.emergencyContactName ?? null,
          patient.emergencyContactPhone ?? null,
          patient.hist,
          patient.on,
          createdAt
        );

      this.db
        .prepare(
          `INSERT INTO users (id, username, password_hash, role, name, pid, active, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
        )
        .run(user.id, user.user, hashPassword(rawPassword), user.role, user.name, user.pid, createdAt);

      this.insertAuditSync(
        mode === 'self' ? 'PATIENT_SELF_REGISTERED' : 'PATIENT_REGISTERED',
        `${pid} ${name} (${email})`,
        actor ? actor.role : 'PATIENT',
        actor ? actor.name : name
      );

      return { ok: true, patient, user };
    });

    return tx.immediate();
  }

  async bookAppointment(
    actor: SafeUser,
    input: { pid?: string; doc: string; date: string; slot: string; reason?: string }
  ): Promise<{ ok: true; appointment: AppointmentRecord } | DbMutationError> {
    if (!['PATIENT', 'STAFF', 'ADMIN'].includes(actor.role)) {
      return { ok: false, status: 403, error: 'Your role cannot book appointments.' };
    }
    const targetPid = actor.role === 'PATIENT' ? actor.pid || '' : input.pid || '';
    if (!targetPid || !input.doc || !input.date || !input.slot) {
      return { ok: false, status: 400, error: 'Choose a patient, doctor, date, and time slot.' };
    }

    const tx = this.db.transaction(
      (): { ok: true; appointment: AppointmentRecord } | DbMutationError => {
        const patientRow = this.db
          .prepare('SELECT * FROM patients WHERE pid = ? LIMIT 1')
          .get(targetPid) as Record<string, unknown> | undefined;
        const doctorRow = this.db
          .prepare("SELECT * FROM users WHERE doc = ? AND role = 'DOCTOR' LIMIT 1")
          .get(input.doc) as Record<string, unknown> | undefined;

        if (!patientRow || !doctorRow) {
          return {
            ok: false,
            status: 400,
            error: 'Choose a patient, doctor, date, and time slot.',
          };
        }

        const conflict = this.db
          .prepare(
            `SELECT id FROM appointments
             WHERE status != 'Cancelled' AND appt_date = ? AND slot = ? AND (doc = ? OR pid = ?)
             LIMIT 1`
          )
          .get(input.date, input.slot, input.doc, targetPid) as { id: string } | undefined;

        if (conflict) {
          return {
            ok: false,
            status: 409,
            error: 'That slot was just taken. Pick another time.',
          };
        }

        const appointment: AppointmentRecord = {
          id: randomCode('APT'),
          pid: targetPid,
          pn: String(patientRow.name),
          doc: input.doc,
          dn: String(doctorRow.name),
          spec: String(doctorRow.spec ?? 'General'),
          date: input.date,
          slot: input.slot,
          reason: String(input.reason ?? '').trim() || 'General consultation',
          st: 'Scheduled',
        };

        this.db
          .prepare(
            `INSERT INTO appointments (id, pid, patient_name, doc, doctor_name, spec, appt_date, slot, reason, status, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            appointment.id,
            appointment.pid,
            appointment.pn,
            appointment.doc,
            appointment.dn,
            appointment.spec,
            appointment.date,
            appointment.slot,
            appointment.reason,
            appointment.st,
            Date.now()
          );

        this.insertAuditSync(
          'APPOINTMENT_BOOKED',
          `${appointment.id}: ${appointment.pid} with ${appointment.dn}, ${appointment.date} ${appointment.slot}`,
          actor.role,
          actor.name
        );

        return { ok: true, appointment };
      }
    );

    return tx.immediate();
  }

  async cancelAppointment(
    actor: SafeUser,
    aptId: string
  ): Promise<{ ok: true; appointment: AppointmentRecord } | DbMutationError> {
    const row = this.db
      .prepare('SELECT * FROM appointments WHERE id = ? LIMIT 1')
      .get(aptId) as Record<string, unknown> | undefined;
    if (!row) {
      return { ok: false, status: 404, error: 'Appointment not found.' };
    }
    const appt = mapApptRow(row);
    if (
      (actor.role === 'PATIENT' && appt.pid !== actor.pid) ||
      (actor.role === 'DOCTOR' && appt.doc !== actor.doc)
    ) {
      return { ok: false, status: 403, error: 'You can only cancel your own appointments.' };
    }

    this.db.prepare("UPDATE appointments SET status = 'Cancelled' WHERE id = ?").run(aptId);
    this.insertAuditSync('APPOINTMENT_CANCELLED', aptId, actor.role, actor.name);
    return { ok: true, appointment: { ...appt, st: 'Cancelled' } };
  }

  async issuePrescription(
    actor: SafeUser,
    input: { aptId: string; diagnosis: string; meds: MedicationItem[]; note?: string }
  ): Promise<{ ok: true; rx: PrescriptionRecord } | DbMutationError> {
    if (actor.role !== 'DOCTOR') {
      return { ok: false, status: 403, error: 'Only doctors can issue prescriptions.' };
    }

    const meds = (input.meds ?? []).filter((m) => String(m.n ?? '').trim().length > 0);
    if (!meds.length) {
      return { ok: false, status: 400, error: 'Add at least one medicine.' };
    }
    const diagnosis = String(input.diagnosis ?? '').trim();
    if (!diagnosis) {
      return { ok: false, status: 400, error: 'Diagnosis is required.' };
    }

    const tx = this.db.transaction(
      (): { ok: true; rx: PrescriptionRecord } | DbMutationError => {
        const apptRow = this.db
          .prepare('SELECT * FROM appointments WHERE id = ? LIMIT 1')
          .get(input.aptId) as Record<string, unknown> | undefined;
        if (!apptRow || String(apptRow.doc) !== actor.doc) {
          return {
            ok: false,
            status: 403,
            error: 'That appointment is not on your schedule.',
          };
        }

        const rx: PrescriptionRecord = {
          id: randomCode('RX'),
          apt: String(apptRow.id),
          pid: String(apptRow.pid),
          pn: String(apptRow.patient_name),
          doc: actor.doc || '',
          dn: actor.name,
          dx: diagnosis,
          meds: meds.map((m) => ({
            n: String(m.n).trim(),
            d: String(m.d ?? '').trim(),
            f: String(m.f ?? '').trim(),
            t: String(m.t ?? '').trim(),
          })),
          note: String(input.note ?? '').trim() || 'Follow the prescribed dosage.',
          date: isoDateOffset(0),
        };

        this.db
          .prepare(
            `INSERT INTO prescriptions (id, apt_id, pid, patient_name, doc, doctor_name, diagnosis, meds_json, note, rx_date, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            rx.id,
            rx.apt,
            rx.pid,
            rx.pn,
            rx.doc,
            rx.dn,
            rx.dx,
            JSON.stringify(rx.meds),
            rx.note,
            rx.date,
            Date.now()
          );

        this.db.prepare("UPDATE appointments SET status = 'Completed' WHERE id = ?").run(rx.apt);
        this.insertAuditSync('PRESCRIPTION_ISSUED', `${rx.id} for ${rx.pid}`, actor.role, actor.name);

        return { ok: true, rx };
      }
    );

    return tx.immediate();
  }

  async createInvoice(
    actor: SafeUser,
    input: { pid: string; items: InvoiceLineItem[] }
  ): Promise<{ ok: true; invoice: InvoiceRecord } | DbMutationError> {
    if (actor.role !== 'STAFF' && actor.role !== 'ADMIN') {
      return { ok: false, status: 403, error: 'Only staff or admin can create invoices.' };
    }

    const patientRow = this.db
      .prepare('SELECT * FROM patients WHERE pid = ? LIMIT 1')
      .get(input.pid) as Record<string, unknown> | undefined;
    const validItems = (input.items ?? [])
      .map((item) => ({
        d: String(item.d ?? '').trim(),
        c: item.c,
        a: Number(item.a),
      }))
      .filter((item) => item.d.length > 0 && Number.isFinite(item.a) && item.a > 0);

    if (!patientRow || !validItems.length) {
      return {
        ok: false,
        status: 400,
        error: 'Add at least one line item with an amount above ₹0.',
      };
    }

    const total = validItems.reduce((sum, item) => sum + item.a, 0);
    const invoice: InvoiceRecord = {
      id: randomCode('INV'),
      apt: 'DIRECT',
      pid: String(patientRow.pid),
      pn: String(patientRow.name),
      items: validItems,
      total,
      paid: false,
      method: null,
      rcpt: null,
      date: isoDateOffset(0),
      paidAt: null,
    };

    this.db
      .prepare(
        `INSERT INTO invoices (id, apt_id, pid, patient_name, items_json, total, paid, method, rcpt, inv_date, paid_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, NULL, NULL, ?, NULL, ?)`
      )
      .run(
        invoice.id,
        invoice.apt,
        invoice.pid,
        invoice.pn,
        JSON.stringify(invoice.items),
        invoice.total,
        invoice.date,
        Date.now()
      );

    this.insertAuditSync(
      'INVOICE_GENERATED',
      `${invoice.id} ₹${total.toLocaleString('en-IN')} for ${invoice.pid}`,
      actor.role,
      actor.name
    );

    return { ok: true, invoice };
  }

  async payInvoice(
    actor: SafeUser,
    invoiceId: string,
    method: string
  ): Promise<{ ok: true; invoice: InvoiceRecord } | DbMutationError> {
    const row = this.db
      .prepare('SELECT * FROM invoices WHERE id = ? LIMIT 1')
      .get(invoiceId) as Record<string, unknown> | undefined;

    if (!row || Boolean(row.paid)) {
      return { ok: false, status: 404, error: 'Invoice not found or already settled.' };
    }
    const invoice = mapInvRow(row);
    if (actor.role === 'PATIENT' && invoice.pid !== actor.pid) {
      return { ok: false, status: 403, error: 'Not your invoice.' };
    }
    if (!['PATIENT', 'STAFF', 'ADMIN'].includes(actor.role)) {
      return { ok: false, status: 403, error: 'Your role cannot settle invoices.' };
    }

    const rcpt = `RCP-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
    const paidAt = new Date().toLocaleString();
    const cleanMethod = String(method || 'UPI').trim() || 'UPI';

    this.db
      .prepare('UPDATE invoices SET paid = 1, method = ?, rcpt = ?, paid_at = ? WHERE id = ?')
      .run(cleanMethod, rcpt, paidAt, invoiceId);

    this.insertAuditSync(
      'PAYMENT_SETTLED',
      `${invoiceId} via ${cleanMethod} (${rcpt})`,
      actor.role,
      actor.name
    );

    return {
      ok: true,
      invoice: { ...invoice, paid: true, method: cleanMethod, rcpt, paidAt },
    };
  }

  async toggleUserActive(
    actor: SafeUser,
    targetUserId: string
  ): Promise<{ ok: true; user: SafeUser } | DbMutationError> {
    if (actor.role !== 'ADMIN') {
      return { ok: false, status: 403, error: 'Administrator access required.' };
    }
    if (targetUserId === actor.id) {
      return { ok: false, status: 400, error: 'You cannot suspend your own account.' };
    }
    const row = this.db
      .prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
      .get(targetUserId) as Record<string, unknown> | undefined;
    if (!row) {
      return { ok: false, status: 404, error: 'Account not found.' };
    }

    const target = mapUserRow(row);
    const nextActive = !target.active;
    this.db
      .prepare('UPDATE users SET active = ? WHERE id = ?')
      .run(nextActive ? 1 : 0, targetUserId);

    this.insertAuditSync(
      'ACCOUNT_STATUS_CHANGED',
      `${target.user} is now ${nextActive ? 'active' : 'suspended'}`,
      actor.role,
      actor.name
    );

    return { ok: true, user: { ...stripPasswordHash(target), active: nextActive } };
  }

  async resetBaseline(actor: SafeUser): Promise<void> {
    this.seedBaselineSync();
    this.insertAuditSync('DATABASE_RESET', 'Baseline restored.', actor.role, actor.name);
  }
}

class PostgresVitalisDatabase implements VitalisDatabase {
  public readonly kind: StorageKind = 'postgres';
  private pool: Pool;

  constructor(connectionString: string) {
    const isLocal =
      connectionString.includes('localhost') || connectionString.includes('127.0.0.1');
    this.pool = new Pool({
      connectionString,
      ssl:
        process.env.DATABASE_SSL === 'false' || isLocal
          ? false
          : { rejectUnauthorized: false },
    });
  }

  async init(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL,
        name TEXT NOT NULL,
        pid TEXT,
        doc TEXT,
        spec TEXT,
        exp TEXT,
        fee INTEGER,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS patients (
        pid TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        age INTEGER NOT NULL,
        dob TEXT,
        gender TEXT NOT NULL,
        blood TEXT NOT NULL,
        phone TEXT NOT NULL,
        phone_norm TEXT UNIQUE NOT NULL,
        email TEXT UNIQUE NOT NULL,
        address TEXT,
        emergency_contact_name TEXT,
        emergency_contact_phone TEXT,
        hist TEXT NOT NULL,
        registered_on TEXT NOT NULL,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS appointments (
        id TEXT PRIMARY KEY,
        pid TEXT NOT NULL,
        patient_name TEXT NOT NULL,
        doc TEXT NOT NULL,
        doctor_name TEXT NOT NULL,
        spec TEXT NOT NULL,
        appt_date TEXT NOT NULL,
        slot TEXT NOT NULL,
        reason TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS prescriptions (
        id TEXT PRIMARY KEY,
        apt_id TEXT NOT NULL,
        pid TEXT NOT NULL,
        patient_name TEXT NOT NULL,
        doc TEXT NOT NULL,
        doctor_name TEXT NOT NULL,
        diagnosis TEXT NOT NULL,
        meds_json TEXT NOT NULL,
        note TEXT NOT NULL,
        rx_date TEXT NOT NULL,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS invoices (
        id TEXT PRIMARY KEY,
        apt_id TEXT NOT NULL,
        pid TEXT NOT NULL,
        patient_name TEXT NOT NULL,
        items_json TEXT NOT NULL,
        total INTEGER NOT NULL,
        paid BOOLEAN NOT NULL DEFAULT FALSE,
        method TEXT,
        rcpt TEXT,
        inv_date TEXT NOT NULL,
        paid_at TEXT,
        created_at BIGINT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        ts TEXT NOT NULL,
        role TEXT NOT NULL,
        who TEXT NOT NULL,
        act TEXT NOT NULL,
        det TEXT NOT NULL,
        created_at BIGINT NOT NULL
      );
    `);

    const countRes = await this.pool.query<{ cnt: string }>('SELECT COUNT(*) AS cnt FROM users');
    if (Number(countRes.rows[0]?.cnt ?? 0) === 0) {
      await this.seedBaseline();
    }
  }

  private async seedBaseline(): Promise<void> {
    const seed = buildBaselineSeed();
    const now = Date.now();
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM audit_logs');
      await client.query('DELETE FROM invoices');
      await client.query('DELETE FROM prescriptions');
      await client.query('DELETE FROM appointments');
      await client.query('DELETE FROM patients');
      await client.query('DELETE FROM users');

      for (let idx = 0; idx < seed.users.length; idx += 1) {
        const u = seed.users[idx];
        await client.query(
          `INSERT INTO users (id, username, password_hash, role, name, pid, doc, spec, exp, fee, active, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            u.id,
            u.user.toLowerCase(),
            u.passwordHash,
            u.role,
            u.name,
            u.pid ?? null,
            u.doc ?? null,
            u.spec ?? null,
            u.exp ?? null,
            u.fee ?? null,
            u.active,
            now + idx,
          ]
        );
      }

      for (let idx = 0; idx < seed.patients.length; idx += 1) {
        const p = seed.patients[idx];
        await client.query(
          `INSERT INTO patients (pid, name, age, dob, gender, blood, phone, phone_norm, email, address, emergency_contact_name, emergency_contact_phone, hist, registered_on, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
          [
            p.pid,
            p.name,
            p.age,
            p.dob ?? null,
            p.gender,
            p.blood,
            p.phone,
            normalizePhone(p.phone),
            normalizeEmail(p.email),
            p.address ?? null,
            p.emergencyContactName ?? null,
            p.emergencyContactPhone ?? null,
            p.hist,
            p.on,
            now + idx,
          ]
        );
      }

      for (let idx = 0; idx < seed.appts.length; idx += 1) {
        const a = seed.appts[idx];
        await client.query(
          `INSERT INTO appointments (id, pid, patient_name, doc, doctor_name, spec, appt_date, slot, reason, status, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [a.id, a.pid, a.pn, a.doc, a.dn, a.spec, a.date, a.slot, a.reason, a.st, now - idx]
        );
      }

      for (let idx = 0; idx < seed.rx.length; idx += 1) {
        const r = seed.rx[idx];
        await client.query(
          `INSERT INTO prescriptions (id, apt_id, pid, patient_name, doc, doctor_name, diagnosis, meds_json, note, rx_date, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
          [
            r.id,
            r.apt,
            r.pid,
            r.pn,
            r.doc,
            r.dn,
            r.dx,
            JSON.stringify(r.meds),
            r.note,
            r.date,
            now - idx,
          ]
        );
      }

      for (let idx = 0; idx < seed.inv.length; idx += 1) {
        const v = seed.inv[idx];
        await client.query(
          `INSERT INTO invoices (id, apt_id, pid, patient_name, items_json, total, paid, method, rcpt, inv_date, paid_at, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
          [
            v.id,
            v.apt,
            v.pid,
            v.pn,
            JSON.stringify(v.items),
            v.total,
            v.paid,
            v.method,
            v.rcpt,
            v.date,
            v.paidAt,
            now - idx,
          ]
        );
      }

      for (let idx = 0; idx < seed.log.length; idx += 1) {
        const l = seed.log[idx];
        await client.query(
          `INSERT INTO audit_logs (id, ts, role, who, act, det, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [l.id, l.ts, l.role, l.who, l.act, l.det, now - idx]
        );
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async appendAuditLog(act: string, det: string, role = 'ANON', who = 'Unknown'): Promise<void> {
    await this.pool.query(
      'INSERT INTO audit_logs (id, ts, role, who, act, det, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
      [
        `${randomCode('LOG')}-${Math.floor(Math.random() * 999)}`,
        new Date().toLocaleString(),
        role,
        who,
        act,
        det,
        Date.now(),
      ]
    );
  }

  async getPublicSummary(): Promise<{ patientCount: number; doctors: DoctorSummary[] }> {
    const countRes = await this.pool.query<{ cnt: string }>('SELECT COUNT(*) AS cnt FROM patients');
    const doctors = await this.getDoctors();
    return { patientCount: Number(countRes.rows[0]?.cnt ?? 0), doctors };
  }

  async findUserByIdentifier(identifier: string): Promise<StoredUser | null> {
    const res = await this.pool.query(
      'SELECT * FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1',
      [identifier.trim()]
    );
    return res.rows[0] ? mapUserRow(res.rows[0]) : null;
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    const res = await this.pool.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [id]);
    return res.rows[0] ? mapUserRow(res.rows[0]) : null;
  }

  async getDoctors(): Promise<DoctorSummary[]> {
    const res = await this.pool.query(
      "SELECT id, doc, name, spec, exp, fee FROM users WHERE role = 'DOCTOR' ORDER BY id ASC"
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      doc: String(r.doc ?? ''),
      name: String(r.name),
      spec: String(r.spec ?? ''),
      exp: String(r.exp ?? ''),
      fee: Number(r.fee ?? 0),
    }));
  }

  async getBookedSlots(): Promise<BookedSlot[]> {
    const res = await this.pool.query(
      "SELECT doc, appt_date, slot FROM appointments WHERE status != 'Cancelled'"
    );
    return res.rows.map((r) => ({
      doc: String(r.doc),
      date: String(r.appt_date),
      slot: String(r.slot),
    }));
  }

  async getAllUsers(): Promise<SafeUser[]> {
    const res = await this.pool.query('SELECT * FROM users ORDER BY created_at ASC');
    return res.rows.map((r) => stripPasswordHash(mapUserRow(r)));
  }

  async getPatients(filterPid?: string): Promise<PatientRecord[]> {
    const res = filterPid
      ? await this.pool.query('SELECT * FROM patients WHERE pid = $1 ORDER BY created_at ASC', [
          filterPid,
        ])
      : await this.pool.query('SELECT * FROM patients ORDER BY created_at ASC');
    return res.rows.map(mapPatientRow);
  }

  async getAppointments(filter?: { pid?: string; doc?: string }): Promise<AppointmentRecord[]> {
    if (filter?.pid) {
      const res = await this.pool.query(
        'SELECT * FROM appointments WHERE pid = $1 ORDER BY created_at DESC',
        [filter.pid]
      );
      return res.rows.map(mapApptRow);
    }
    if (filter?.doc) {
      const res = await this.pool.query(
        'SELECT * FROM appointments WHERE doc = $1 ORDER BY created_at DESC',
        [filter.doc]
      );
      return res.rows.map(mapApptRow);
    }
    const res = await this.pool.query('SELECT * FROM appointments ORDER BY created_at DESC');
    return res.rows.map(mapApptRow);
  }

  async getPrescriptions(filter?: { pid?: string; doc?: string }): Promise<PrescriptionRecord[]> {
    if (filter?.pid) {
      const res = await this.pool.query(
        'SELECT * FROM prescriptions WHERE pid = $1 ORDER BY created_at DESC',
        [filter.pid]
      );
      return res.rows.map(mapRxRow);
    }
    if (filter?.doc) {
      const res = await this.pool.query(
        'SELECT * FROM prescriptions WHERE doc = $1 ORDER BY created_at DESC',
        [filter.doc]
      );
      return res.rows.map(mapRxRow);
    }
    const res = await this.pool.query('SELECT * FROM prescriptions ORDER BY created_at DESC');
    return res.rows.map(mapRxRow);
  }

  async getInvoices(filter?: { pid?: string }): Promise<InvoiceRecord[]> {
    const res = filter?.pid
      ? await this.pool.query('SELECT * FROM invoices WHERE pid = $1 ORDER BY created_at DESC', [
          filter.pid,
        ])
      : await this.pool.query('SELECT * FROM invoices ORDER BY created_at DESC');
    return res.rows.map(mapInvRow);
  }

  async getAuditLogs(limit = 120): Promise<AuditLogRecord[]> {
    const res = await this.pool.query(
      'SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT $1',
      [limit]
    );
    return res.rows.map(mapLogRow);
  }

  async registerPatient(
    input: PatientRegistrationInput,
    mode: 'self' | 'staff',
    actor: SafeUser | null
  ): Promise<DbRegisterResult | DbMutationError> {
    if (mode === 'staff' && (!actor || (actor.role !== 'STAFF' && actor.role !== 'ADMIN'))) {
      await this.appendAuditLog(
        'RBAC_BLOCKED',
        'Unauthorized attempt to register patient via staff flow.',
        actor?.role ?? 'ANON',
        actor?.name ?? 'Unknown'
      );
      return {
        ok: false,
        status: 403,
        error: 'Only reception staff or administrators can register walk-in patients.',
        errors: { form: 'Only reception staff or administrators can register walk-in patients.' },
      };
    }

    const now = new Date();
    const validation = validateRegistrationInput(input, mode, now);
    if (!validation.valid || validation.resolvedAge === null) {
      const firstError =
        Object.values(validation.errors)[0] || 'Please fix the highlighted registration fields.';
      return { ok: false, status: 400, error: firstError, errors: validation.errors };
    }

    const email = normalizeEmail(input.email);
    const phoneNorm = normalizePhone(input.phone);

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      const pEmail = await client.query<{ pid: string; name: string }>(
        'SELECT pid, name FROM patients WHERE email = $1 LIMIT 1',
        [email]
      );
      if (pEmail.rows[0]) {
        await client.query('ROLLBACK');
        return {
          ok: false,
          status: 409,
          error: `Email already registered as ${pEmail.rows[0].pid} (${pEmail.rows[0].name}).`,
          errors: {
            email: `An account with this email is already registered (${pEmail.rows[0].pid}).`,
          },
        };
      }

      const uEmail = await client.query(
        'SELECT id FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1',
        [email]
      );
      if (uEmail.rows[0]) {
        await client.query('ROLLBACK');
        return {
          ok: false,
          status: 409,
          error: 'This email is already in use by another portal account.',
          errors: { email: 'This email is already associated with an existing Vitalis account.' },
        };
      }

      const pPhone = await client.query<{ pid: string; name: string }>(
        'SELECT pid, name FROM patients WHERE phone_norm = $1 LIMIT 1',
        [phoneNorm]
      );
      if (pPhone.rows[0]) {
        await client.query('ROLLBACK');
        return {
          ok: false,
          status: 409,
          error: `Phone already registered as ${pPhone.rows[0].pid} (${pPhone.rows[0].name}).`,
          errors: {
            phone: `This phone number is already linked to patient ${pPhone.rows[0].pid}.`,
          },
        };
      }

      const pidRes = await client.query<{ pid: string }>('SELECT pid FROM patients');
      const seq = String(nextPatientSequence(pidRes.rows.map((r) => r.pid))).padStart(3, '0');
      const pid = `PAT-${now.getFullYear()}-${seq}`;
      const name = String(input.name ?? '').trim();
      const phone = String(input.phone ?? '').trim();
      const rawPassword =
        mode === 'self' ? String(input.password) : input.password?.trim() || 'Patient@123';

      const patient: PatientRecord = {
        pid,
        name,
        age: validation.resolvedAge,
        dob: input.dob?.trim() || undefined,
        gender: input.gender as PatientRecord['gender'],
        blood: input.blood as PatientRecord['blood'],
        phone,
        email,
        address: input.address?.trim() || undefined,
        emergencyContactName: input.emergencyContactName?.trim() || undefined,
        emergencyContactPhone: input.emergencyContactPhone?.trim() || undefined,
        hist: input.hist?.trim() || 'No prior conditions reported.',
        on: isoDateOffset(0),
      };

      const user: SafeUser = {
        id: `U-P${seq}`,
        pid,
        user: email,
        role: 'PATIENT',
        name,
        active: true,
      };

      const createdAt = Date.now();
      await client.query(
        `INSERT INTO patients (
          pid, name, age, dob, gender, blood, phone, phone_norm, email,
          address, emergency_contact_name, emergency_contact_phone, hist, registered_on, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
        [
          patient.pid,
          patient.name,
          patient.age,
          patient.dob ?? null,
          patient.gender,
          patient.blood,
          patient.phone,
          phoneNorm,
          patient.email,
          patient.address ?? null,
          patient.emergencyContactName ?? null,
          patient.emergencyContactPhone ?? null,
          patient.hist,
          patient.on,
          createdAt,
        ]
      );

      await client.query(
        `INSERT INTO users (id, username, password_hash, role, name, pid, active, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, TRUE, $7)`,
        [user.id, user.user, hashPassword(rawPassword), user.role, user.name, user.pid, createdAt]
      );

      await client.query(
        `INSERT INTO audit_logs (id, ts, role, who, act, det, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          `${randomCode('LOG')}-${Math.floor(Math.random() * 999)}`,
          new Date().toLocaleString(),
          actor ? actor.role : 'PATIENT',
          actor ? actor.name : name,
          mode === 'self' ? 'PATIENT_SELF_REGISTERED' : 'PATIENT_REGISTERED',
          `${pid} ${name} (${email})`,
          createdAt,
        ]
      );

      await client.query('COMMIT');
      return { ok: true, patient, user };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async bookAppointment(
    actor: SafeUser,
    input: { pid?: string; doc: string; date: string; slot: string; reason?: string }
  ): Promise<{ ok: true; appointment: AppointmentRecord } | DbMutationError> {
    if (!['PATIENT', 'STAFF', 'ADMIN'].includes(actor.role)) {
      return { ok: false, status: 403, error: 'Your role cannot book appointments.' };
    }
    const targetPid = actor.role === 'PATIENT' ? actor.pid || '' : input.pid || '';
    if (!targetPid || !input.doc || !input.date || !input.slot) {
      return { ok: false, status: 400, error: 'Choose a patient, doctor, date, and time slot.' };
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const patientRes = await client.query('SELECT * FROM patients WHERE pid = $1 LIMIT 1', [
        targetPid,
      ]);
      const doctorRes = await client.query(
        "SELECT * FROM users WHERE doc = $1 AND role = 'DOCTOR' LIMIT 1",
        [input.doc]
      );
      if (!patientRes.rows[0] || !doctorRes.rows[0]) {
        await client.query('ROLLBACK');
        return {
          ok: false,
          status: 400,
          error: 'Choose a patient, doctor, date, and time slot.',
        };
      }

      const conflict = await client.query(
        `SELECT id FROM appointments
         WHERE status != 'Cancelled' AND appt_date = $1 AND slot = $2 AND (doc = $3 OR pid = $4)
         LIMIT 1 FOR UPDATE`,
        [input.date, input.slot, input.doc, targetPid]
      );
      if (conflict.rows[0]) {
        await client.query('ROLLBACK');
        return { ok: false, status: 409, error: 'That slot was just taken. Pick another time.' };
      }

      const appointment: AppointmentRecord = {
        id: randomCode('APT'),
        pid: targetPid,
        pn: String(patientRes.rows[0].name),
        doc: input.doc,
        dn: String(doctorRes.rows[0].name),
        spec: String(doctorRes.rows[0].spec ?? 'General'),
        date: input.date,
        slot: input.slot,
        reason: String(input.reason ?? '').trim() || 'General consultation',
        st: 'Scheduled',
      };

      const now = Date.now();
      await client.query(
        `INSERT INTO appointments (id, pid, patient_name, doc, doctor_name, spec, appt_date, slot, reason, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          appointment.id,
          appointment.pid,
          appointment.pn,
          appointment.doc,
          appointment.dn,
          appointment.spec,
          appointment.date,
          appointment.slot,
          appointment.reason,
          appointment.st,
          now,
        ]
      );

      await client.query(
        'INSERT INTO audit_logs (id, ts, role, who, act, det, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [
          `${randomCode('LOG')}-${Math.floor(Math.random() * 999)}`,
          new Date().toLocaleString(),
          actor.role,
          actor.name,
          'APPOINTMENT_BOOKED',
          `${appointment.id}: ${appointment.pid} with ${appointment.dn}, ${appointment.date} ${appointment.slot}`,
          now,
        ]
      );

      await client.query('COMMIT');
      return { ok: true, appointment };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async cancelAppointment(
    actor: SafeUser,
    aptId: string
  ): Promise<{ ok: true; appointment: AppointmentRecord } | DbMutationError> {
    const res = await this.pool.query('SELECT * FROM appointments WHERE id = $1 LIMIT 1', [aptId]);
    if (!res.rows[0]) {
      return { ok: false, status: 404, error: 'Appointment not found.' };
    }
    const appt = mapApptRow(res.rows[0]);
    if (
      (actor.role === 'PATIENT' && appt.pid !== actor.pid) ||
      (actor.role === 'DOCTOR' && appt.doc !== actor.doc)
    ) {
      return { ok: false, status: 403, error: 'You can only cancel your own appointments.' };
    }
    await this.pool.query("UPDATE appointments SET status = 'Cancelled' WHERE id = $1", [aptId]);
    await this.appendAuditLog('APPOINTMENT_CANCELLED', aptId, actor.role, actor.name);
    return { ok: true, appointment: { ...appt, st: 'Cancelled' } };
  }

  async issuePrescription(
    actor: SafeUser,
    input: { aptId: string; diagnosis: string; meds: MedicationItem[]; note?: string }
  ): Promise<{ ok: true; rx: PrescriptionRecord } | DbMutationError> {
    if (actor.role !== 'DOCTOR') {
      return { ok: false, status: 403, error: 'Only doctors can issue prescriptions.' };
    }
    const meds = (input.meds ?? []).filter((m) => String(m.n ?? '').trim().length > 0);
    if (!meds.length) {
      return { ok: false, status: 400, error: 'Add at least one medicine.' };
    }
    const diagnosis = String(input.diagnosis ?? '').trim();
    if (!diagnosis) {
      return { ok: false, status: 400, error: 'Diagnosis is required.' };
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const apptRes = await client.query('SELECT * FROM appointments WHERE id = $1 LIMIT 1', [
        input.aptId,
      ]);
      const apptRow = apptRes.rows[0];
      if (!apptRow || String(apptRow.doc) !== actor.doc) {
        await client.query('ROLLBACK');
        return { ok: false, status: 403, error: 'That appointment is not on your schedule.' };
      }

      const rx: PrescriptionRecord = {
        id: randomCode('RX'),
        apt: String(apptRow.id),
        pid: String(apptRow.pid),
        pn: String(apptRow.patient_name),
        doc: actor.doc || '',
        dn: actor.name,
        dx: diagnosis,
        meds: meds.map((m) => ({
          n: String(m.n).trim(),
          d: String(m.d ?? '').trim(),
          f: String(m.f ?? '').trim(),
          t: String(m.t ?? '').trim(),
        })),
        note: String(input.note ?? '').trim() || 'Follow the prescribed dosage.',
        date: isoDateOffset(0),
      };

      const now = Date.now();
      await client.query(
        `INSERT INTO prescriptions (id, apt_id, pid, patient_name, doc, doctor_name, diagnosis, meds_json, note, rx_date, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          rx.id,
          rx.apt,
          rx.pid,
          rx.pn,
          rx.doc,
          rx.dn,
          rx.dx,
          JSON.stringify(rx.meds),
          rx.note,
          rx.date,
          now,
        ]
      );
      await client.query("UPDATE appointments SET status = 'Completed' WHERE id = $1", [rx.apt]);
      await client.query(
        'INSERT INTO audit_logs (id, ts, role, who, act, det, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [
          `${randomCode('LOG')}-${Math.floor(Math.random() * 999)}`,
          new Date().toLocaleString(),
          actor.role,
          actor.name,
          'PRESCRIPTION_ISSUED',
          `${rx.id} for ${rx.pid}`,
          now,
        ]
      );
      await client.query('COMMIT');
      return { ok: true, rx };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async createInvoice(
    actor: SafeUser,
    input: { pid: string; items: InvoiceLineItem[] }
  ): Promise<{ ok: true; invoice: InvoiceRecord } | DbMutationError> {
    if (actor.role !== 'STAFF' && actor.role !== 'ADMIN') {
      return { ok: false, status: 403, error: 'Only staff or admin can create invoices.' };
    }
    const pRes = await this.pool.query('SELECT * FROM patients WHERE pid = $1 LIMIT 1', [input.pid]);
    const validItems = (input.items ?? [])
      .map((item) => ({
        d: String(item.d ?? '').trim(),
        c: item.c,
        a: Number(item.a),
      }))
      .filter((item) => item.d.length > 0 && Number.isFinite(item.a) && item.a > 0);

    if (!pRes.rows[0] || !validItems.length) {
      return {
        ok: false,
        status: 400,
        error: 'Add at least one line item with an amount above ₹0.',
      };
    }

    const total = validItems.reduce((sum, item) => sum + item.a, 0);
    const invoice: InvoiceRecord = {
      id: randomCode('INV'),
      apt: 'DIRECT',
      pid: String(pRes.rows[0].pid),
      pn: String(pRes.rows[0].name),
      items: validItems,
      total,
      paid: false,
      method: null,
      rcpt: null,
      date: isoDateOffset(0),
      paidAt: null,
    };

    await this.pool.query(
      `INSERT INTO invoices (id, apt_id, pid, patient_name, items_json, total, paid, method, rcpt, inv_date, paid_at, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, FALSE, NULL, NULL, $7, NULL, $8)`,
      [
        invoice.id,
        invoice.apt,
        invoice.pid,
        invoice.pn,
        JSON.stringify(invoice.items),
        invoice.total,
        invoice.date,
        Date.now(),
      ]
    );
    await this.appendAuditLog(
      'INVOICE_GENERATED',
      `${invoice.id} ₹${total.toLocaleString('en-IN')} for ${invoice.pid}`,
      actor.role,
      actor.name
    );
    return { ok: true, invoice };
  }

  async payInvoice(
    actor: SafeUser,
    invoiceId: string,
    method: string
  ): Promise<{ ok: true; invoice: InvoiceRecord } | DbMutationError> {
    const res = await this.pool.query('SELECT * FROM invoices WHERE id = $1 LIMIT 1', [invoiceId]);
    if (!res.rows[0] || Boolean(res.rows[0].paid)) {
      return { ok: false, status: 404, error: 'Invoice not found or already settled.' };
    }
    const invoice = mapInvRow(res.rows[0]);
    if (actor.role === 'PATIENT' && invoice.pid !== actor.pid) {
      return { ok: false, status: 403, error: 'Not your invoice.' };
    }
    if (!['PATIENT', 'STAFF', 'ADMIN'].includes(actor.role)) {
      return { ok: false, status: 403, error: 'Your role cannot settle invoices.' };
    }

    const rcpt = `RCP-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;
    const paidAt = new Date().toLocaleString();
    const cleanMethod = String(method || 'UPI').trim() || 'UPI';

    await this.pool.query(
      'UPDATE invoices SET paid = TRUE, method = $1, rcpt = $2, paid_at = $3 WHERE id = $4',
      [cleanMethod, rcpt, paidAt, invoiceId]
    );
    await this.appendAuditLog(
      'PAYMENT_SETTLED',
      `${invoiceId} via ${cleanMethod} (${rcpt})`,
      actor.role,
      actor.name
    );
    return {
      ok: true,
      invoice: { ...invoice, paid: true, method: cleanMethod, rcpt, paidAt },
    };
  }

  async toggleUserActive(
    actor: SafeUser,
    targetUserId: string
  ): Promise<{ ok: true; user: SafeUser } | DbMutationError> {
    if (actor.role !== 'ADMIN') {
      return { ok: false, status: 403, error: 'Administrator access required.' };
    }
    if (targetUserId === actor.id) {
      return { ok: false, status: 400, error: 'You cannot suspend your own account.' };
    }
    const res = await this.pool.query('SELECT * FROM users WHERE id = $1 LIMIT 1', [targetUserId]);
    if (!res.rows[0]) {
      return { ok: false, status: 404, error: 'Account not found.' };
    }
    const target = mapUserRow(res.rows[0]);
    const nextActive = !target.active;
    await this.pool.query('UPDATE users SET active = $1 WHERE id = $2', [nextActive, targetUserId]);
    await this.appendAuditLog(
      'ACCOUNT_STATUS_CHANGED',
      `${target.user} is now ${nextActive ? 'active' : 'suspended'}`,
      actor.role,
      actor.name
    );
    return { ok: true, user: { ...stripPasswordHash(target), active: nextActive } };
  }

  async resetBaseline(actor: SafeUser): Promise<void> {
    await this.seedBaseline();
    await this.appendAuditLog('DATABASE_RESET', 'Baseline restored.', actor.role, actor.name);
  }
}

export function createVitalisDatabase(): VitalisDatabase {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    return new PostgresVitalisDatabase(databaseUrl);
  }
  const dataDir = path.resolve(process.env.DATA_DIR?.trim() || './data');
  const dbPath = path.join(dataDir, 'vitalis.db');
  return new SqliteVitalisDatabase(dbPath);
}
