import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { supabase } from '../../lib/supabase';
import { errorMessage } from '../../lib/api';
import { EmptyState, PageHeader } from '../../components/ui';
import {
  Bone,
  ListRowsSkeleton,
  StatCardsSkeleton,
  ToolbarSkeleton,
} from '../../components/skeletons';

import { NewInvoiceModal } from './NewInvoiceModal';
import {
  type Invoice,
  type ReceivablesSummary,
  formatDay,
  invoiceReadRoles,
  invoiceWriteRoles,
  isOverdue,
  money,
  statusOf,
  todayIn,
  useInvoiceContext,
} from './invoiceUtils';

import './invoices.css';

type Filter = 'all' | 'open' | 'overdue' | 'paid' | 'void';

const filters: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'paid', label: 'Paid' },
  { key: 'void', label: 'Void' },
];

export function InvoicesPage() {
  const context = useInvoiceContext();
  const navigate = useNavigate();

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [summary, setSummary] = useState<ReceivablesSummary | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [creating, setCreating] = useState(false);

  const canRead =
    context.role !== null && invoiceReadRoles.includes(context.role);
  const canWrite =
    context.role !== null && invoiceWriteRoles.includes(context.role);

  useEffect(() => {
    if (context.loading) return;

    if (!canRead) {
      setLoaded(true);
      return;
    }

    let alive = true;

    Promise.all([
      supabase
        .from('invoices')
        .select('*')
        .order('created_at', { ascending: false }),
      supabase.rpc('receivables_summary'),
    ]).then(([list, owed]) => {
      if (!alive) return;

      if (list.error) {
        setError(errorMessage(list.error));
      } else {
        setInvoices((list.data ?? []) as Invoice[]);
      }

      if (!owed.error && owed.data) {
        setSummary(owed.data as ReceivablesSummary);
      }

      setLoaded(true);
    });

    return () => {
      alive = false;
    };
  }, [context.loading, canRead]);

  const today = todayIn(context.timezone);

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();

    return invoices.filter((invoice) => {
      if (filter === 'open') {
        if (
          invoice.status !== 'issued' &&
          invoice.status !== 'partially_paid'
        ) {
          return false;
        }
      }
      if (filter === 'overdue' && !isOverdue(invoice, today)) return false;
      if (filter === 'paid' && invoice.status !== 'paid') return false;
      if (filter === 'void' && invoice.status !== 'void') return false;

      if (!query) return true;

      return [invoice.invoice_number, invoice.customer_name]
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  }, [invoices, search, filter, today]);

  if (context.loading || !loaded) {
    return (
      <>
        <PageHeader
          title="Invoices"
          text="Bills you have sent and what is still owed."
          action={<Bone width={132} height={42} radius={10} />}
        />

        <StatCardsSkeleton count={3} />
        <ToolbarSkeleton tabs={0} />
        <ListRowsSkeleton rows={6} />
      </>
    );
  }

  if (!canRead) {
    return (
      <>
        <PageHeader
          title="Invoices"
          text="Bills you have sent and what is still owed."
        />

        <EmptyState
          title="Not available for your role"
          text="Ask the owner or a manager if you need to see invoices."
        />
      </>
    );
  }

  const currency = summary?.currency || context.currency;

  return (
    <>
      <PageHeader
        title="Invoices"
        text="Bills you have sent and what is still owed."
        action={
          canWrite ? (
            <button
              type="button"
              className="primary invoice-add"
              onClick={() => setCreating(true)}
            >
              New invoice
            </button>
          ) : undefined
        }
      />

      {error && <div className="alert error invoice-alert">{error}</div>}

      <section className="invoice-stats" aria-label="Summary">
        <div className="invoice-stat">
          <span>Owed to you</span>
          <strong>{money(Number(summary?.outstanding ?? 0), currency)}</strong>
        </div>

        <div className="invoice-stat">
          <span>Overdue</span>
          <strong
            className={Number(summary?.overdue ?? 0) > 0 ? 'bad' : ''}
          >
            {money(Number(summary?.overdue ?? 0), currency)}
          </strong>
          <small>
            {Number(summary?.overdue_count ?? 0)} invoice
            {Number(summary?.overdue_count ?? 0) === 1 ? '' : 's'}
          </small>
        </div>

        <div className="invoice-stat">
          <span>Open invoices</span>
          <strong>{Number(summary?.open_count ?? 0)}</strong>
        </div>
      </section>

      {invoices.length > 0 && (
        <section className="invoice-toolbar">
          <div className="invoice-search">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by number or customer..."
              aria-label="Search invoices"
            />
          </div>

          <div className="invoice-tabs" role="group" aria-label="Show">
            {filters.map((item) => (
              <button
                key={item.key}
                type="button"
                className={`invoice-tab ${filter === item.key ? 'active' : ''}`}
                aria-pressed={filter === item.key}
                onClick={() => setFilter(item.key)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {!invoices.length ? (
        <EmptyState
          title="No invoices yet"
          text="Create an invoice when a customer will pay later. It keeps a clear record of what each customer owes."
          action={
            canWrite ? (
              <button
                type="button"
                className="secondary"
                onClick={() => setCreating(true)}
              >
                New invoice
              </button>
            ) : undefined
          }
        />
      ) : !shown.length ? (
        <div className="invoice-none">
          <h3>No matches</h3>
          <p>Try a different search or change the filter.</p>

          <button
            type="button"
            className="secondary"
            onClick={() => {
              setSearch('');
              setFilter('all');
            }}
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="invoice-list">
          {shown.map((invoice) => {
            const status = statusOf(invoice, today);
            const open =
              invoice.status === 'issued' ||
              invoice.status === 'partially_paid';

            return (
              <Link
                key={invoice.id}
                to={`/invoices/${invoice.id}`}
                className="invoice-row"
              >
                <span className="invoice-main">
                  <span className="invoice-number">
                    {invoice.invoice_number}
                  </span>

                  <span className="invoice-customer">
                    {invoice.customer_name}
                  </span>

                  <span className="invoice-due">
                    {invoice.due_date
                      ? `Due ${formatDay(invoice.due_date)}`
                      : `Issued ${formatDay(invoice.issue_date)}`}
                  </span>
                </span>

                <span className="invoice-side">
                  <span className={`invoice-chip ${status.tone}`}>
                    {status.label}
                  </span>

                  <span className="invoice-amount">
                    {money(
                      open ? Number(invoice.balance) : Number(invoice.total),
                      invoice.currency,
                    )}
                  </span>

                  {open && invoice.status === 'partially_paid' && (
                    <small>of {money(Number(invoice.total), invoice.currency)}</small>
                  )}
                </span>
              </Link>
            );
          })}
        </div>
      )}

      {creating && (
        <NewInvoiceModal
          context={context}
          onClose={() => setCreating(false)}
          onCreated={(id) => navigate(`/invoices/${id}`)}
        />
      )}
    </>
  );
}
