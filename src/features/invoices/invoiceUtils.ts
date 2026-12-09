import { useEffect, useState } from 'react';

import { supabase } from '../../lib/supabase';
import { useWorkspace } from '../../lib/useWorkspace';

// Who may do what. The database checks every one of these again.
// These lists only decide which buttons the screen shows.
export const invoiceReadRoles = [
  'owner',
  'admin',
  'manager',
  'accountant',
  'viewer',
];
export const invoiceWriteRoles = [
  'owner',
  'admin',
  'manager',
  'accountant',
];
export const customerChangeRoles = ['owner', 'admin', 'manager'];
export const reverseVoidRoles = ['owner', 'admin'];
export const stockSellRoles = ['owner', 'admin', 'manager', 'staff'];

export type InvoiceStatus =
  | 'issued'
  | 'partially_paid'
  | 'paid'
  | 'void';

export type Invoice = {
  id: string;
  business_id: string;
  sale_id: string;
  customer_id: string | null;
  customer_name: string;
  invoice_number: string;
  currency: string;
  status: InvoiceStatus;
  issue_date: string;
  due_date: string | null;
  subtotal: number;
  discount: number;
  total: number;
  amount_paid: number;
  balance: number;
  notes: string | null;
  void_reason: string | null;
  voided_at: string | null;
  created_at: string;
};

export type InvoiceItem = {
  id: string;
  product_id: string | null;
  description: string;
  quantity: number;
  unit_price: number;
  line_total: number;
};

export type InvoicePayment = {
  id: string;
  amount: number;
  transaction_date: string;
  payment_method: string | null;
  reference: string | null;
  notes: string | null;
  reversed_at: string | null;
  reversal_reason: string | null;
};

export type InvoiceEvent = {
  id: string;
  event_type:
    | 'created'
    | 'payment_recorded'
    | 'payment_reversed'
    | 'details_corrected'
    | 'voided';
  actor_role: string | null;
  amount: number | null;
  reason: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
};

export type ReceivablesSummary = {
  can_see: boolean;
  currency?: string;
  outstanding?: number;
  overdue?: number;
  open_count?: number;
  overdue_count?: number;
};

// Today's date (YYYY-MM-DD) on the calendar of the business timezone
export function todayIn(timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days));

  return next.toISOString().slice(0, 10);
}

// A date without a time, such as a due date
export function formatDay(date: string | null): string {
  if (!date) return '';

  const [y, m, d] = date.split('-').map(Number);

  return new Intl.DateTimeFormat('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

// A moment in time, shown on the business calendar
export function formatMoment(
  value: string,
  timezone: string,
  withTime = false,
): string {
  try {
    return new Intl.DateTimeFormat('en-NG', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
      timeZone: timezone,
    }).format(new Date(value));
  } catch {
    return value.slice(0, 10);
  }
}

// Whole amounts show no decimals. Amounts with kobo show two.
export function money(value: number, currency = 'NGN'): string {
  const n = Number(value) || 0;
  const whole = Math.abs(n - Math.round(n)) < 0.005;

  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n);
}

export function isOverdue(invoice: Invoice, today: string): boolean {
  return (
    (invoice.status === 'issued' ||
      invoice.status === 'partially_paid') &&
    invoice.due_date !== null &&
    invoice.due_date < today
  );
}

export type StatusTone = 'open' | 'partly' | 'paid' | 'void' | 'overdue';

export function statusOf(
  invoice: Invoice,
  today: string,
): { label: string; tone: StatusTone } {
  if (invoice.status === 'void') return { label: 'Void', tone: 'void' };
  if (invoice.status === 'paid') return { label: 'Paid', tone: 'paid' };
  if (isOverdue(invoice, today)) {
    return { label: 'Overdue', tone: 'overdue' };
  }
  if (invoice.status === 'partially_paid') {
    return { label: 'Part paid', tone: 'partly' };
  }
  return { label: 'Open', tone: 'open' };
}

// The browser names a saved PDF after the page title, so an open invoice gets a useful one.
// Characters that file names cannot hold are removed.
export function invoiceFileTitle(
  businessName: string,
  invoiceNumber: string,
  customerName: string,
): string {
  const clean = (text: string) =>
    text
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  return [
    clean(businessName),
    `Invoice ${clean(invoiceNumber)}`,
    clean(customerName),
  ]
    .filter(Boolean)
    .join(' - ')
    .slice(0, 120)
    .trim();
}

export type InvoiceContext = {
  loading: boolean;
  businessId: string | null;
  role: string | null;
  timezone: string;
  currency: string;
  name: string;
  phone: string | null;
  email: string | null;
};

// The signed-in person's role plus the business settings that invoices need
export function useInvoiceContext(): InvoiceContext {
  const workspace = useWorkspace();
  const [info, setInfo] = useState<{
    done: boolean;
    timezone: string;
    currency: string;
    name: string;
    phone: string | null;
    email: string | null;
  }>({
    done: false,
    timezone: 'Africa/Lagos',
    currency: 'NGN',
    name: '',
    phone: null,
    email: null,
  });

  useEffect(() => {
    let alive = true;

    supabase
      .from('businesses')
      .select('name, phone, email, timezone, currency')
      .maybeSingle()
      .then(({ data }) => {
        if (!alive) return;

        setInfo((previous) => ({
          done: true,
          timezone: (data?.timezone as string) || previous.timezone,
          currency: (data?.currency as string) || previous.currency,
          name: (data?.name as string) || '',
          phone: (data?.phone as string | null) ?? null,
          email: (data?.email as string | null) ?? null,
        }));
      });

    return () => {
      alive = false;
    };
  }, []);

  return {
    loading: workspace.loading || !info.done,
    businessId: workspace.businessId,
    role: workspace.role,
    timezone: info.timezone,
    currency: info.currency,
    name: info.name,
    phone: info.phone,
    email: info.email,
  };
}
