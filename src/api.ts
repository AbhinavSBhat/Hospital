import type {
  AppointmentRecord,
  InvoiceLineItem,
  InvoiceRecord,
  MedicationItem,
  PatientRegistrationFormValues,
  PortalState,
  PrescriptionRecord,
  PublicSummary,
  RegistrationActionResult,
  Role,
  SafeUser,
} from './types';

async function requestJson<T>(
  url: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
  } = {}
): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string; errors?: Record<string, string> }> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }

  try {
    const response = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        error: typeof payload?.error === 'string' ? payload.error : 'Request failed.',
        errors:
          payload?.errors && typeof payload.errors === 'object' ? payload.errors : undefined,
      };
    }
    return { ok: true, data: payload as T };
  } catch {
    return {
      ok: false,
      status: 0,
      error: 'Unable to reach the Vitalis server. Please check your connection.',
    };
  }
}

export function fetchPublicSummary() {
  return requestJson<PublicSummary>('/api/public/summary');
}

export function loginPortal(identifier: string, password: string, role: Role) {
  return requestJson<{ token: string; user: SafeUser }>('/api/auth/login', {
    method: 'POST',
    body: { identifier, password, role },
  });
}

export function logoutPortal(token: string) {
  return requestJson<{ ok: boolean }>('/api/auth/logout', {
    method: 'POST',
    token,
  });
}

export async function registerPatientSelf(
  form: PatientRegistrationFormValues
): Promise<RegistrationActionResult> {
  const res = await requestJson<{
    ok: boolean;
    patient: RegistrationActionResult['patient'];
    user: RegistrationActionResult['user'];
    token: string;
  }>('/api/auth/register', {
    method: 'POST',
    body: form,
  });
  if (!res.ok) {
    return {
      ok: false,
      errors: res.errors,
      errorMessage: res.error,
    };
  }
  return {
    ok: true,
    patient: res.data.patient,
    user: res.data.user,
    token: res.data.token,
  };
}

export async function registerPatientStaff(
  token: string,
  form: PatientRegistrationFormValues
): Promise<RegistrationActionResult> {
  const res = await requestJson<{
    ok: boolean;
    patient: RegistrationActionResult['patient'];
    user: RegistrationActionResult['user'];
  }>('/api/patients', {
    method: 'POST',
    token,
    body: form,
  });
  if (!res.ok) {
    return {
      ok: false,
      errors: res.errors,
      errorMessage: res.error,
    };
  }
  return {
    ok: true,
    patient: res.data.patient,
    user: res.data.user,
  };
}

export function fetchPortalState(token: string) {
  return requestJson<PortalState>('/api/portal/state', { token });
}

export function bookAppointmentApi(
  token: string,
  input: { pid?: string; doc: string; date: string; slot: string; reason: string }
) {
  return requestJson<{ ok: boolean; appointment: AppointmentRecord }>('/api/appointments', {
    method: 'POST',
    token,
    body: input,
  });
}

export function cancelAppointmentApi(token: string, aptId: string) {
  return requestJson<{ ok: boolean; appointment: AppointmentRecord }>(
    `/api/appointments/${encodeURIComponent(aptId)}/cancel`,
    {
      method: 'POST',
      token,
    }
  );
}

export function issuePrescriptionApi(
  token: string,
  input: { aptId: string; diagnosis: string; meds: MedicationItem[]; note: string }
) {
  return requestJson<{ ok: boolean; rx: PrescriptionRecord }>('/api/prescriptions', {
    method: 'POST',
    token,
    body: input,
  });
}

export function createInvoiceApi(
  token: string,
  input: { pid: string; items: InvoiceLineItem[] }
) {
  return requestJson<{ ok: boolean; invoice: InvoiceRecord }>('/api/invoices', {
    method: 'POST',
    token,
    body: input,
  });
}

export function payInvoiceApi(token: string, invoiceId: string, method: string) {
  return requestJson<{ ok: boolean; invoice: InvoiceRecord }>(
    `/api/invoices/${encodeURIComponent(invoiceId)}/pay`,
    {
      method: 'POST',
      token,
      body: { method },
    }
  );
}

export function toggleUserActiveApi(token: string, userId: string) {
  return requestJson<{ ok: boolean; user: SafeUser }>(
    `/api/admin/users/${encodeURIComponent(userId)}/toggle`,
    {
      method: 'POST',
      token,
    }
  );
}

export function resetBaselineApi(token: string) {
  return requestJson<{ ok: boolean }>('/api/admin/reset', {
    method: 'POST',
    token,
  });
}

export function formatInr(value: number): string {
  return `₹${Number(value).toLocaleString('en-IN')}`;
}

export function isoDateOffset(daysOffset = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + daysOffset);
  return date.toISOString().slice(0, 10);
}
