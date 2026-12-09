import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { supabase } from '../../lib/supabase';
import { errorMessage } from '../../lib/api';
import { EmptyState, PageHeader } from '../../components/ui';
import { Bone, ListRowsSkeleton } from '../../components/skeletons';

import { CorrectModal, PaymentModal, ReasonModal } from './InvoiceModals';
import {
  type Invoice,
  type InvoiceEvent,
  type InvoiceItem,
  type InvoicePayment,
  customerChangeRoles,
  formatDay,
  formatMoment,
  invoiceFileTitle,
  invoiceReadRoles,
  invoiceWriteRoles,
  money,
  reverseVoidRoles,
  statusOf,
  todayIn,
  useInvoiceContext,
} from './invoiceUtils';

import './invoices.css';

type Bundle = {
  invoice: Invoice | null;
  items: InvoiceItem[];
  payments: InvoicePayment[];
  events: InvoiceEvent[];
  customers: { id: string; name: string }[];
};

async function fetchBundle(id: string): Promise<Bundle> {
  const found = await supabase
    .from('invoices')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (found.error) throw found.error;

  const invoice = (found.data as Invoice | null) ?? null;

  if (!invoice) {
    return { invoice: null, items: [], payments: [], events: [], customers: [] };
  }

  const [items, payments, events, customers] = await Promise.all([
    supabase
      .from('sale_items')
      .select('id, product_id, description, quantity, unit_price, line_total')
      .eq('sale_id', invoice.sale_id)
      .order('created_at', { ascending: true }),
    supabase
      .from('transactions')
      .select(
        'id, amount, transaction_date, payment_method, reference, notes, reversed_at, reversal_reason',
      )
      .eq('invoice_id', id)
      .order('transaction_date', { ascending: false }),
    supabase
      .from('invoice_events')
      .select('id, event_type, actor_role, amount, reason, details, created_at')
      .eq('invoice_id', id)
      .order('created_at', { ascending: false }),
    supabase
      .from('customers')
      .select('id, name')
      .eq('is_active', true)
      .order('name', { ascending: true }),
  ]);

  for (const result of [items, payments, events]) {
    if (result.error) throw result.error;
  }

  return {
    invoice,
    items: (items.data ?? []) as InvoiceItem[],
    payments: (payments.data ?? []) as InvoicePayment[],
    events: (events.data ?? []) as InvoiceEvent[],
    customers: (customers.data ?? []) as { id: string; name: string }[],
  };
}

const eventTitles: Record<InvoiceEvent['event_type'], string> = {
  created: 'Invoice created',
  payment_recorded: 'Payment recorded',
  payment_reversed: 'Payment reversed',
  details_corrected: 'Details corrected',
  voided: 'Invoice voided',
};

const fieldNames: Record<string, string> = {
  customer_id: 'Customer link',
  customer_name: 'Customer name',
  due_date: 'Due date',
  notes: 'Notes',
};

function changeLines(details: Record<string, unknown> | null): string[] {
  if (!details) return [];

  return Object.entries(details)
    .filter(([key]) => fieldNames[key])
    .map(([key, value]) => {
      const change = value as { from?: unknown; to?: unknown };
      const show = (x: unknown) =>
        x === null || x === undefined || x === '' ? 'none' : String(x);

      if (key === 'customer_id') return 'Customer link changed';

      return `${fieldNames[key]}: ${show(change.from)} → ${show(change.to)}`;
    });
}

type Modal =
  | { kind: 'payment' }
  | { kind: 'correct' }
  | { kind: 'void' }
  | { kind: 'reverse'; payment: InvoicePayment }
  | null;

export function InvoiceDetailPage() {
  const { id = '' } = useParams();
  const context = useInvoiceContext();

  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [error, setError] = useState('');
  const [modal, setModal] = useState<Modal>(null);

  const canRead =
    context.role !== null && invoiceReadRoles.includes(context.role);
  const canWrite =
    context.role !== null && invoiceWriteRoles.includes(context.role);
  const canChangeCustomer =
    context.role !== null && customerChangeRoles.includes(context.role);
  const canReverseVoid =
    context.role !== null && reverseVoidRoles.includes(context.role);

  useEffect(() => {
    if (context.loading || !canRead) return;

    let alive = true;

    fetchBundle(id)
      .then((result) => {
        if (alive) setBundle(result);
      })
      .catch((err) => {
        if (alive) {
          setError(errorMessage(err));
          setBundle({
            invoice: null,
            items: [],
            payments: [],
            events: [],
            customers: [],
          });
        }
      });

    return () => {
      alive = false;
    };
  }, [id, context.loading, canRead]);

  // While an invoice is open, the page title is what the browser suggests as the PDF name
  const fileTitle = bundle?.invoice
    ? invoiceFileTitle(
        context.name,
        bundle.invoice.invoice_number,
        bundle.invoice.customer_name,
      )
    : '';

  useEffect(() => {
    if (!fileTitle) return;

    const previous = document.title;
    document.title = fileTitle;

    return () => {
      document.title = previous;
    };
  }, [fileTitle]);

  function reload() {
    setModal(null);

    fetchBundle(id)
      .then(setBundle)
      .catch((err) => setError(errorMessage(err)));
  }

  if (context.loading || (canRead && !bundle)) {
    return (
      <>
        <div className="invoice-back-row">
          <Bone width={110} height={16} />
        </div>

        <PageHeader
          title="Invoice"
          action={<Bone width={132} height={42} radius={10} />}
        />

        <div className="invoice-detail-skeleton">
          <Bone width="100%" height={120} radius={16} />
        </div>

        <ListRowsSkeleton rows={4} />
      </>
    );
  }

  if (!canRead) {
    return (
      <EmptyState
        title="Not available for your role"
        text="Ask the owner or a manager if you need to see invoices."
      />
    );
  }

  const invoice = bundle?.invoice ?? null;

  if (!invoice || !bundle) {
    return (
      <>
        <div className="invoice-back-row">
          <Link to="/invoices" className="invoice-back">
            ← All invoices
          </Link>
        </div>

        {error && <div className="alert error invoice-alert">{error}</div>}

        <EmptyState
          title="Invoice not found"
          text="It may belong to another business, or the link may be wrong."
        />
      </>
    );
  }

  const tz = context.timezone;
  const today = todayIn(tz);
  const status = statusOf(invoice, today);
  const isOpen =
    invoice.status === 'issued' || invoice.status === 'partially_paid';
  const isVoid = invoice.status === 'void';
  const total = Number(invoice.total);
  const paid = Number(invoice.amount_paid);
  const balance = Number(invoice.balance);
  const activePayments = bundle.payments.filter((p) => !p.reversed_at);

  return (
    <>
      <div className="invoice-back-row no-print">
        <Link to="/invoices" className="invoice-back">
          ← All invoices
        </Link>
      </div>

      <div className="invoice-screen no-print">
        <PageHeader
          title={invoice.invoice_number}
          text={invoice.customer_name}
          action={
            <div className="invoice-header-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => window.print()}
              >
                Print
              </button>

              {canWrite && isOpen && (
                <button
                  type="button"
                  className="primary"
                  onClick={() => setModal({ kind: 'payment' })}
                >
                  Record payment
                </button>
              )}
            </div>
          }
        />

        {error && <div className="alert error invoice-alert">{error}</div>}

        <section className="invoice-panel">
          <div className="invoice-panel-top">
            <span className={`invoice-chip ${status.tone}`}>
              {status.label}
            </span>

            <span className="invoice-meta">
              Issued {formatDay(invoice.issue_date)}
              {invoice.due_date
                ? ` · Due ${formatDay(invoice.due_date)}`
                : ' · No due date'}
            </span>
          </div>

          <div className="invoice-amounts">
            <div>
              <span>Total</span>
              <strong>{money(total, invoice.currency)}</strong>
            </div>

            <div>
              <span>Paid</span>
              <strong>{money(paid, invoice.currency)}</strong>
            </div>

            <div>
              <span>{isVoid ? 'Balance (void)' : 'Balance'}</span>
              <strong className={balance > 0 && status.tone === 'overdue' ? 'bad' : ''}>
                {money(balance, invoice.currency)}
              </strong>
            </div>
          </div>

          {invoice.notes && <p className="invoice-notes-text">{invoice.notes}</p>}

          {isVoid && (
            <div className="invoice-void-note">
              Voided on {formatMoment(invoice.voided_at ?? invoice.created_at, tz)}.
              Reason: {invoice.void_reason}
            </div>
          )}
        </section>

        <section className="invoice-section">
          <h2>Items</h2>

          <div className="invoice-table">
            {bundle.items.map((item) => (
              <div className="invoice-table-row" key={item.id}>
                <span className="invoice-table-main">{item.description}</span>
                <span className="invoice-table-sub">
                  {Number(item.quantity)} × {money(Number(item.unit_price), invoice.currency)}
                </span>
                <strong>{money(Number(item.line_total), invoice.currency)}</strong>
              </div>
            ))}

            {Number(invoice.discount) > 0 && (
              <div className="invoice-table-row muted">
                <span className="invoice-table-main">Discount</span>
                <span />
                <strong>-{money(Number(invoice.discount), invoice.currency)}</strong>
              </div>
            )}
          </div>
        </section>

        <section className="invoice-section">
          <h2>Payments</h2>

          {bundle.payments.length === 0 ? (
            <p className="invoice-empty">No payments yet.</p>
          ) : (
            <div className="invoice-table">
              {bundle.payments.map((payment) => (
                <div
                  className={`invoice-table-row ${payment.reversed_at ? 'reversed' : ''}`}
                  key={payment.id}
                >
                  <span className="invoice-table-main">
                    {formatMoment(payment.transaction_date, tz)}
                    {payment.payment_method ? ` · ${payment.payment_method}` : ''}
                  </span>

                  <span className="invoice-table-sub">
                    {payment.reference || ''}
                    {payment.reversed_at && (
                      <>
                        {' '}
                        <em className="invoice-chip void">Reversed</em>
                        {payment.reversal_reason
                          ? ` ${payment.reversal_reason}`
                          : ''}
                      </>
                    )}
                  </span>

                  <strong>{money(Number(payment.amount), invoice.currency)}</strong>

                  {canReverseVoid && !payment.reversed_at && !isVoid && (
                    <button
                      type="button"
                      className="invoice-link-button"
                      onClick={() => setModal({ kind: 'reverse', payment })}
                    >
                      Reverse
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {!isVoid && (canWrite || canReverseVoid) && (
          <section className="invoice-section">
            <h2>Manage</h2>

            <div className="invoice-manage">
              {canWrite && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setModal({ kind: 'correct' })}
                >
                  Correct details
                </button>
              )}

              {canReverseVoid && (
                <button
                  type="button"
                  className="invoice-danger"
                  disabled={paid > 0}
                  onClick={() => setModal({ kind: 'void' })}
                >
                  Void invoice
                </button>
              )}
            </div>

            {canReverseVoid && paid > 0 && (
              <p className="invoice-hint">
                To void this invoice, reverse its payments first.
              </p>
            )}
          </section>
        )}

        <section className="invoice-section">
          <h2>History</h2>

          <div className="invoice-history">
            {bundle.events.map((event) => (
              <div className="invoice-event" key={event.id}>
                <span className="invoice-event-dot" aria-hidden="true" />

                <div>
                  <strong>
                    {eventTitles[event.event_type]}
                    {event.amount !== null && event.event_type !== 'created' && event.event_type !== 'voided'
                      ? ` · ${money(Number(event.amount), invoice.currency)}`
                      : ''}
                  </strong>

                  {event.reason && <p>{event.reason}</p>}

                  {changeLines(event.details).map((line) => (
                    <p key={line}>{line}</p>
                  ))}

                  <small>
                    {formatMoment(event.created_at, tz, true)}
                    {event.actor_role ? ` · ${event.actor_role}` : ''}
                  </small>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <InvoiceSheet
        invoice={invoice}
        items={bundle.items}
        payments={activePayments}
        context={context}
        statusLabel={status.label}
      />

      {modal?.kind === 'payment' && (
        <PaymentModal
          invoice={invoice}
          today={today}
          onClose={() => setModal(null)}
          onDone={reload}
        />
      )}

      {modal?.kind === 'reverse' && (
        <ReasonModal
          title="Reverse payment"
          text={`This puts ${money(Number(modal.payment.amount), invoice.currency)} back on the balance. The payment stays on record, marked as reversed.`}
          confirmLabel="Reverse payment"
          danger
          summary={[
            { label: 'Action', value: 'Reverse a payment' },
            { label: 'Invoice', value: `${invoice.invoice_number} · ${invoice.customer_name}` },
            { label: 'Payment', value: `${money(Number(modal.payment.amount), invoice.currency)} on ${formatMoment(modal.payment.transaction_date, tz)}` },
            { label: 'Balance after', value: money(balance + Number(modal.payment.amount), invoice.currency) },
          ]}
          consequence="The payment stays on record, marked reversed, and no longer counts as money received. The balance goes back up."
          run={(reason) =>
            supabase.rpc('reverse_invoice_payment', {
              p_transaction_id: modal.payment.id,
              p_reason: reason,
            })
          }
          onClose={() => setModal(null)}
          onDone={reload}
        />
      )}

      {modal?.kind === 'void' && (
        <ReasonModal
          title="Void invoice"
          text="The invoice and its number stay on record, marked as void. The sale is cancelled and any stock goes back."
          confirmLabel="Void invoice"
          danger
          summary={[
            { label: 'Action', value: 'Void an invoice' },
            { label: 'Invoice', value: `${invoice.invoice_number} · ${invoice.customer_name}` },
            { label: 'Amount', value: money(total, invoice.currency) },
          ]}
          consequence="The invoice and its number stay on record, marked void. The sale is cancelled, any stock goes back, and it no longer counts as owed."
          run={(reason) =>
            supabase.rpc('void_invoice', {
              p_invoice_id: invoice.id,
              p_reason: reason,
            })
          }
          onClose={() => setModal(null)}
          onDone={reload}
        />
      )}

      {modal?.kind === 'correct' && (
        <CorrectModal
          invoice={invoice}
          customers={bundle.customers}
          canChangeCustomer={canChangeCustomer}
          onClose={() => setModal(null)}
          onDone={reload}
        />
      )}
    </>
  );
}

// The page that comes out of the printer. Hidden on screen.
function InvoiceSheet({
  invoice,
  items,
  payments,
  context,
  statusLabel,
}: {
  invoice: Invoice;
  items: InvoiceItem[];
  payments: InvoicePayment[];
  context: ReturnType<typeof useInvoiceContext>;
  statusLabel: string;
}) {
  const tz = context.timezone;
  const c = invoice.currency;

  return (
    <article className="invoice-sheet" aria-hidden="true">
      <header className="sheet-head">
        <div>
          <h1>{context.name || 'Invoice'}</h1>
          {context.phone && <p>{context.phone}</p>}
          {context.email && <p>{context.email}</p>}
        </div>

        <div className="sheet-title">
          <h2>INVOICE</h2>
          <p>{invoice.invoice_number}</p>
          <p className="sheet-status">{statusLabel}</p>
        </div>
      </header>

      <section className="sheet-meta">
        <div>
          <span>Bill to</span>
          <strong>{invoice.customer_name}</strong>
        </div>

        <div>
          <span>Invoice date</span>
          <strong>{formatDay(invoice.issue_date)}</strong>
        </div>

        <div>
          <span>Due date</span>
          <strong>{invoice.due_date ? formatDay(invoice.due_date) : 'On receipt'}</strong>
        </div>
      </section>

      <table className="sheet-table">
        <thead>
          <tr>
            <th>Description</th>
            <th>Qty</th>
            <th>Price</th>
            <th>Amount</th>
          </tr>
        </thead>

        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td>{item.description}</td>
              <td>{Number(item.quantity)}</td>
              <td>{money(Number(item.unit_price), c)}</td>
              <td>{money(Number(item.line_total), c)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className="sheet-totals">
        <div>
          <span>Subtotal</span>
          <strong>{money(Number(invoice.subtotal), c)}</strong>
        </div>

        {Number(invoice.discount) > 0 && (
          <div>
            <span>Discount</span>
            <strong>-{money(Number(invoice.discount), c)}</strong>
          </div>
        )}

        <div>
          <span>Total</span>
          <strong>{money(Number(invoice.total), c)}</strong>
        </div>

        <div>
          <span>Paid</span>
          <strong>{money(Number(invoice.amount_paid), c)}</strong>
        </div>

        <div className="due">
          <span>Balance due</span>
          <strong>{money(Number(invoice.balance), c)}</strong>
        </div>
      </section>

      {payments.length > 0 && (
        <section className="sheet-payments">
          <h3>Payments received</h3>

          {payments.map((payment) => (
            <p key={payment.id}>
              {formatMoment(payment.transaction_date, tz)} ·{' '}
              {money(Number(payment.amount), c)}
              {payment.payment_method ? ` · ${payment.payment_method}` : ''}
            </p>
          ))}
        </section>
      )}

      {invoice.notes && <p className="sheet-notes">{invoice.notes}</p>}

      {invoice.status === 'void' && <div className="sheet-void">VOID</div>}
    </article>
  );
}
