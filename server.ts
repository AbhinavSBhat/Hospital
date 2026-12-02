import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  signSessionToken,
  stripPasswordHash,
  verifyPassword,
  verifySessionToken,
} from './server/auth.ts';
import { createVitalisDatabase } from './server/db.ts';
import type { PortalStateResponse, Role, SafeUser } from './server/types.ts';
import { CLINIC_SLOTS } from './server/validation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const VALID_ROLES: readonly Role[] = ['PATIENT', 'DOCTOR', 'STAFF', 'ADMIN'];

interface AuthenticatedRequest extends express.Request {
  authUser?: SafeUser;
}

async function startServer(): Promise<void> {
  const db = createVitalisDatabase();
  await db.init();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  const requireAuth: express.RequestHandler = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    const verified = verifySessionToken(token);
    if (!verified) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }
    const userRow = await db.findUserById(verified.uid);
    if (!userRow) {
      res.status(401).json({ error: 'Account not found.' });
      return;
    }
    if (!userRow.active) {
      res.status(403).json({ error: 'This account is suspended. Contact the administrator.' });
      return;
    }
    (req as AuthenticatedRequest).authUser = stripPasswordHash(userRow);
    next();
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, storage: db.kind });
  });

  app.get('/api/public/summary', async (_req, res) => {
    try {
      const summary = await db.getPublicSummary();
      res.json({
        patientCount: summary.patientCount,
        doctors: summary.doctors,
        slots: CLINIC_SLOTS,
      });
    } catch {
      res.status(500).json({ error: 'Unable to load clinic summary.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const identifier = String(req.body?.identifier ?? '').trim();
      const password = String(req.body?.password ?? '');
      const role = String(req.body?.role ?? '') as Role;

      if (!identifier || !password || !VALID_ROLES.includes(role)) {
        res.status(400).json({ error: 'Provide account ID, password, and portal role.' });
        return;
      }

      const found = await db.findUserByIdentifier(identifier);
      if (!found) {
        await db.appendAuditLog(
          'LOGIN_FAILED',
          `Unknown account: ${identifier.slice(0, 40)}`,
          'ANON',
          identifier.slice(0, 40) || 'Unknown'
        );
        res.status(401).json({ error: 'No account matches that ID.' });
        return;
      }

      if (!found.active) {
        await db.appendAuditLog(
          'LOGIN_BLOCKED',
          'Suspended account attempted sign-in.',
          found.role,
          found.name
        );
        res.status(403).json({ error: 'This account is suspended. Contact the administrator.' });
        return;
      }

      if (!verifyPassword(password, found.passwordHash)) {
        await db.appendAuditLog('LOGIN_FAILED', 'Incorrect password.', found.role, found.name);
        res.status(401).json({ error: 'Incorrect password.' });
        return;
      }

      if (found.role !== role) {
        await db.appendAuditLog(
          'RBAC_BLOCKED',
          `${found.role} tried the ${role} portal.`,
          found.role,
          found.name
        );
        res.status(403).json({
          error: `These credentials belong to the ${found.role} portal, not ${role}.`,
        });
        return;
      }

      const safeUser = stripPasswordHash(found);
      const token = signSessionToken(safeUser);
      await db.appendAuditLog('LOGIN_SUCCESS', 'Signed in.', found.role, found.name);
      res.json({ token, user: safeUser });
    } catch {
      res.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });

  app.post('/api/auth/logout', requireAuth, async (req, res) => {
    try {
      const user = (req as AuthenticatedRequest).authUser!;
      await db.appendAuditLog('LOGOUT', 'Signed out.', user.role, user.name);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Failed to log out.' });
    }
  });

  app.get('/api/auth/me', requireAuth, (req, res) => {
    const user = (req as AuthenticatedRequest).authUser!;
    res.json({ user });
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      const result = await db.registerPatient(req.body ?? {}, 'self', null);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error, errors: result.errors });
        return;
      }
      const token = signSessionToken(result.user);
      res.status(201).json({
        ok: true,
        patient: result.patient,
        user: result.user,
        token,
      });
    } catch {
      res.status(500).json({ error: 'Registration failed.' });
    }
  });

  app.get('/api/portal/state', requireAuth, async (req, res) => {
    try {
      const user = (req as AuthenticatedRequest).authUser!;
      const [doctors, bookedSlots] = await Promise.all([db.getDoctors(), db.getBookedSlots()]);

      let response: PortalStateResponse;

      if (user.role === 'PATIENT') {
        const pid = user.pid || '';
        const [patients, appts, rx, inv] = await Promise.all([
          db.getPatients(pid),
          db.getAppointments({ pid }),
          db.getPrescriptions({ pid }),
          db.getInvoices({ pid }),
        ]);
        response = {
          user,
          doctors,
          slots: [...CLINIC_SLOTS],
          patients,
          appts,
          rx,
          inv,
          users: [],
          log: [],
          bookedSlots,
        };
      } else if (user.role === 'DOCTOR') {
        const doc = user.doc || '';
        const [appts, rx] = await Promise.all([
          db.getAppointments({ doc }),
          db.getPrescriptions({ doc }),
        ]);
        response = {
          user,
          doctors,
          slots: [...CLINIC_SLOTS],
          patients: [],
          appts,
          rx,
          inv: [],
          users: [],
          log: [],
          bookedSlots,
        };
      } else if (user.role === 'STAFF') {
        const [patients, appts, rx, inv] = await Promise.all([
          db.getPatients(),
          db.getAppointments(),
          db.getPrescriptions(),
          db.getInvoices(),
        ]);
        response = {
          user,
          doctors,
          slots: [...CLINIC_SLOTS],
          patients,
          appts,
          rx,
          inv,
          users: [],
          log: [],
          bookedSlots,
        };
      } else {
        const [users, patients, appts, rx, inv, log] = await Promise.all([
          db.getAllUsers(),
          db.getPatients(),
          db.getAppointments(),
          db.getPrescriptions(),
          db.getInvoices(),
          db.getAuditLogs(120),
        ]);
        response = {
          user,
          doctors,
          slots: [...CLINIC_SLOTS],
          patients,
          appts,
          rx,
          inv,
          users,
          log,
          bookedSlots,
        };
      }

      res.json(response);
    } catch {
      res.status(500).json({ error: 'Unable to load portal state.' });
    }
  });

  app.post('/api/patients', requireAuth, async (req, res) => {
    try {
      const actor = (req as AuthenticatedRequest).authUser!;
      const result = await db.registerPatient(req.body ?? {}, 'staff', actor);
      if (!result.ok) {
        res.status(result.status).json({ error: result.error, errors: result.errors });
        return;
      }
      res.status(201).json({ ok: true, patient: result.patient, user: result.user });
    } catch {
      res.status(500).json({ error: 'Could not register patient.' });
    }
  });

  app.post('/api/appointments', requireAuth, async (req, res) => {
    try {
      const actor = (req as AuthenticatedRequest).authUser!;
      const result = await db.bookAppointment(actor, {
        pid: req.body?.pid ? String(req.body.pid) : undefined,
        doc: String(req.body?.doc ?? ''),
        date: String(req.body?.date ?? ''),
        slot: String(req.body?.slot ?? ''),
        reason: req.body?.reason ? String(req.body.reason) : '',
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json({ ok: true, appointment: result.appointment });
    } catch {
      res.status(500).json({ error: 'Could not book appointment.' });
    }
  });

  app.post('/api/appointments/:id/cancel', requireAuth, async (req, res) => {
    try {
      const actor = (req as AuthenticatedRequest).authUser!;
      const result = await db.cancelAppointment(actor, String(req.params.id));
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ ok: true, appointment: result.appointment });
    } catch {
      res.status(500).json({ error: 'Could not cancel appointment.' });
    }
  });

  app.post('/api/prescriptions', requireAuth, async (req, res) => {
    try {
      const actor = (req as AuthenticatedRequest).authUser!;
      const result = await db.issuePrescription(actor, {
        aptId: String(req.body?.aptId ?? ''),
        diagnosis: String(req.body?.diagnosis ?? ''),
        meds: Array.isArray(req.body?.meds) ? req.body.meds : [],
        note: req.body?.note ? String(req.body.note) : '',
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json({ ok: true, rx: result.rx });
    } catch {
      res.status(500).json({ error: 'Could not issue prescription.' });
    }
  });

  app.post('/api/invoices', requireAuth, async (req, res) => {
    try {
      const actor = (req as AuthenticatedRequest).authUser!;
      const result = await db.createInvoice(actor, {
        pid: String(req.body?.pid ?? ''),
        items: Array.isArray(req.body?.items) ? req.body.items : [],
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.status(201).json({ ok: true, invoice: result.invoice });
    } catch {
      res.status(500).json({ error: 'Could not generate invoice.' });
    }
  });

  app.post('/api/invoices/:id/pay', requireAuth, async (req, res) => {
    try {
      const actor = (req as AuthenticatedRequest).authUser!;
      const result = await db.payInvoice(
        actor,
        String(req.params.id),
        String(req.body?.method ?? 'UPI')
      );
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ ok: true, invoice: result.invoice });
    } catch {
      res.status(500).json({ error: 'Payment failed.' });
    }
  });

  app.post('/api/admin/users/:id/toggle', requireAuth, async (req, res) => {
    try {
      const actor = (req as AuthenticatedRequest).authUser!;
      const result = await db.toggleUserActive(actor, String(req.params.id));
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ ok: true, user: result.user });
    } catch {
      res.status(500).json({ error: 'Could not update account status.' });
    }
  });

  app.post('/api/admin/reset', requireAuth, async (req, res) => {
    try {
      const actor = (req as AuthenticatedRequest).authUser!;
      if (actor.role !== 'ADMIN') {
        res.status(403).json({ error: 'Administrator access required.' });
        return;
      }
      await db.resetBaseline(actor);
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: 'Could not restore baseline data.' });
    }
  });

  const isProduction = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Vitalis Health server running on http://0.0.0.0:${port} (${db.kind})`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
