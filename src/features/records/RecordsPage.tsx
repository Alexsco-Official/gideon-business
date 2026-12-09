import { FormEvent, useEffect, useMemo, useState, useRef } from 'react';
import { supabase } from '../../lib/supabase';
import { errorMessage } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import { ReasonModal } from '../invoices/InvoiceModals';
import { useConfirm } from '../../components/useConfirm';
import { formatDay, todayIn, useInvoiceContext } from '../invoices/invoiceUtils';
import './records.css';
import {
  ListRowsSkeleton,
  StatCardsSkeleton,
} from '../../components/skeletons';

type RecordKind = 'sale' | 'expense' | 'payment';

type Sale = {
  id: string;
  customer_name: string | null;
  sale_number: string | null;
  status: string;
  sale_date: string;
  total: number;
  notes: string | null;
};

type Expense = {
  id: string;
  category: string;
  description: string;
  amount: number;
  expense_date: string;
  payment_status: string;
  voided_at: string | null;
};

type Transaction = {
  id: string;
  transaction_type: 'income' | 'expense';
  amount: number;
  transaction_date: string;
  category: string;
  payment_method: string | null;
  reference: string | null;
  notes: string | null;
  invoice_id: string | null;
  reversed_at: string | null;
};

type TimelineItem = {
  id: string;
  kind: RecordKind;
  title: string;
  subtitle: string;
  amount: number;
  date: string;
  direction: 'in' | 'out';
  meta?: string;
  reversed?: boolean;
  // What an owner or admin may do with this entry: void it, or reverse it
  action?: { kind: 'void_sale' | 'void_expense' | 'reverse_payment'; id: string };
  invoiceNumber?: string;
};

type Period = 'month' | 'last-month' | 'year' | 'all';

type SaleProduct = {
  id: string;
  name: string;
  item_type: 'product' | 'service';
  selling_price: number;
  track_inventory: boolean;
};

// Roles that may sell items whose stock is tracked. The database
// enforces the same rule. This only keeps the picker honest.
const stockRoles = ['owner', 'admin', 'manager', 'staff'];

type Summary = {
  can_see_sales: boolean;
  can_see_finance: boolean;
  sales_total: number | null;
  sales_count: number | null;
  expenses_total: number | null;
  expenses_count: number | null;
  payments_in: number | null;
  payments_out: number | null;
};

const periodLabels: Record<Period, string> = {
  month: 'This month',
  'last-month': 'Last month',
  year: 'This year',
  all: 'All time',
};

// Start (included) and end (excluded) of a period, in the person's own
// time zone, as the database expects them.
function periodRange(period: Period) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();

  const range = (from: Date, to: Date) => ({
    from: from.toISOString(),
    to: to.toISOString(),
  });

  if (period === 'month') {
    return range(new Date(year, month, 1), new Date(year, month + 1, 1));
  }

  if (period === 'last-month') {
    return range(new Date(year, month - 1, 1), new Date(year, month, 1));
  }

  if (period === 'year') {
    return range(new Date(year, 0, 1), new Date(year + 1, 0, 1));
  }

  return { from: null, to: null };
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function Icon({
  name,
  size = 19,
}: {
  name: 'sale' | 'expense' | 'payment' | 'arrow' | 'plus' | 'search';
  size?: number;
}) {
  if (name === 'plus') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true">
        <path
          d="M12 5v14M5 12h14"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (name === 'search') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true">
        <circle
          cx="10.8"
          cy="10.8"
          r="6.8"
          stroke="currentColor"
          strokeWidth="1.8"
        />
        <path
          d="m16 16 4.2 4.2"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (name === 'arrow') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true">
        <path
          d="M5 12h13M13 7l5 5-5 5"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (name === 'sale') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true">
        <path
          d="M4 7.5 7.5 4h9L20 7.5v9L16.5 20h-9L4 16.5v-9Z"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path
          d="M8 10h8M8 14h5"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (name === 'expense') {
    return (
      <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true">
        <path
          d="M4 7h16v13H4z"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path
          d="M8 7V5h8v2M8 12h8M8 16h5"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true">
      <circle
        cx="12"
        cy="12"
        r="8.5"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <path
        d="M12 7v5l3 2"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function RecordIcon({ kind }: { kind: RecordKind }) {
  return (
    <span className={`records-item-icon ${kind}`}>
      <Icon name={kind} size={17} />
    </span>
  );
}

export function RecordsPage() {
  const [sales, setSales] = useState<Sale[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);

  const [kind, setKind] = useState<RecordKind>('sale');
  const [open, setOpen] = useState(false);

  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const workspace = useInvoiceContext();
  const today = todayIn(workspace.timezone);
  const canVoid = workspace.role === 'owner' || workspace.role === 'admin';
  const [invoiceBySale, setInvoiceBySale] = useState<Record<string, string>>({});
  const [voidItem, setVoidItem] = useState<TimelineItem | null>(null);
  const voidTarget = voidItem?.action ?? null;
  const { confirm, dialog } = useConfirm();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [period, setPeriod] = useState<Period>('month');
  const [summary, setSummary] = useState<Summary | null>(null);
  const [customers, setCustomers] = useState<
    { id: string; name: string }[]
  >([]);
  const [products, setProducts] = useState<SaleProduct[]>([]);
  const [pickedProduct, setPickedProduct] = useState<SaleProduct | null>(
    null,
  );
  const canSellStock =
    workspace.role !== null && stockRoles.includes(workspace.role);
  const summaryRequest = useRef(0);

  // The totals come from the database and cover every record in the
  // chosen period, not just the latest ones shown in the list below.
  async function loadSummary(nextPeriod: Period = period) {
    const { from, to } = periodRange(nextPeriod);

    // If the period is changed again while an answer is still on its
    // way, only the newest answer may be shown.
    const requestId = ++summaryRequest.current;

    const { data, error: summaryError } = await supabase.rpc(
      'records_summary',
      { p_from: from, p_to: to },
    );

    if (requestId !== summaryRequest.current) {
      return;
    }

    if (summaryError) {
      setError(errorMessage(summaryError));
      return;
    }

    setSummary(data as Summary);
  }

  async function load() {
    setLoading(true);
    setError('');

    try {
      const [salesResult, expensesResult, transactionsResult, invoicesResult] =
        await Promise.all([
          supabase
            .from('sales')
            .select(
              'id, customer_name, sale_number, status, sale_date, total, notes',
            )
            .order('sale_date', { ascending: false })
            .limit(50),

          supabase
            .from('expenses')
            .select(
              'id, category, description, amount, expense_date, payment_status, voided_at',
            )
            .order('expense_date', { ascending: false })
            .limit(50),

          supabase
            .from('transactions')
            .select(
              'id, transaction_type, amount, transaction_date, category, payment_method, reference, notes, invoice_id, reversed_at',
            )
            .order('transaction_date', { ascending: false })
            .limit(50),

          // Which sales already have an invoice. Roles that cannot read invoices get nothing.
          supabase.from('invoices').select('sale_id, invoice_number'),
        ]);

      setInvoiceBySale(
        Object.fromEntries(
          ((invoicesResult.data ?? []) as { sale_id: string; invoice_number: string }[]).map(
            (row) => [row.sale_id, row.invoice_number],
          ),
        ),
      );

      if (salesResult.error) throw salesResult.error;
      if (expensesResult.error) throw expensesResult.error;
      if (transactionsResult.error) throw transactionsResult.error;

      setSales((salesResult.data ?? []) as Sale[]);
      setExpenses((expensesResult.data ?? []) as Expense[]);
      setTransactions((transactionsResult.data ?? []) as Transaction[]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    setSummary(null);
    loadSummary(period);
  }, [period]);

  // Saved customers for the sale form. Loaded each time the form opens,
  // so a customer added a minute ago is already there.
  useEffect(() => {
    if (!open || kind !== 'sale') {
      return;
    }

    let alive = true;

    supabase
      .from('customers')
      .select('id, name')
      .eq('is_active', true)
      .order('name', { ascending: true })
      .then(({ data }) => {
        if (alive && data) {
          setCustomers(data as { id: string; name: string }[]);
        }
      });

    supabase
      .from('products')
      .select('id, name, item_type, selling_price, track_inventory')
      .eq('active', true)
      .order('name', { ascending: true })
      .then(({ data }) => {
        if (alive && data) {
          setProducts(data as SaleProduct[]);
        }
      });

    return () => {
      alive = false;
    };
  }, [open, kind]);

  const timeline = useMemo<TimelineItem[]>(() => {
    const saleItems: TimelineItem[] = sales.map((sale) => ({
      id: `sale-${sale.id}`,
      kind: 'sale',
      title: sale.customer_name || 'Sale recorded',
      subtitle: sale.sale_number || 'Sales record',
      amount: Number(sale.total),
      date: sale.sale_date,
      direction: 'in',
      meta: invoiceBySale[sale.id]
        ? `${sale.status} · ${invoiceBySale[sale.id]}`
        : sale.status,
      reversed: sale.status === 'cancelled',
      invoiceNumber: invoiceBySale[sale.id],
      action:
        canVoid &&
        !invoiceBySale[sale.id] &&
        (sale.status === 'completed' || sale.status === 'confirmed')
          ? { kind: 'void_sale', id: sale.id }
          : undefined,
    }));

    const expenseItems: TimelineItem[] = expenses.map((expense) => ({
      id: `expense-${expense.id}`,
      kind: 'expense',
      title: expense.description,
      subtitle: expense.category,
      amount: Number(expense.amount),
      date: expense.expense_date,
      direction: 'out',
      meta: expense.voided_at
        ? `Voided · ${expense.payment_status}`
        : expense.payment_status,
      reversed: Boolean(expense.voided_at),
      action:
        canVoid && !expense.voided_at
          ? { kind: 'void_expense', id: expense.id }
          : undefined,
    }));

    const paymentItems: TimelineItem[] = transactions.map((transaction) => ({
      id: `payment-${transaction.id}`,
      kind: 'payment',
      title:
        transaction.reference ||
        (transaction.invoice_id ? 'Invoice payment' : 'Payment recorded'),
      subtitle: transaction.category,
      amount: Number(transaction.amount),
      date: transaction.transaction_date,
      direction:
        transaction.transaction_type === 'income' ? 'in' : 'out',
      meta: transaction.reversed_at
        ? `Reversed${transaction.payment_method ? ` · ${transaction.payment_method}` : ''}`
        : transaction.payment_method || transaction.transaction_type,
      reversed: Boolean(transaction.reversed_at),
      action:
        canVoid && !transaction.reversed_at && !transaction.invoice_id
          ? { kind: 'reverse_payment', id: transaction.id }
          : undefined,
    }));

    return [...saleItems, ...expenseItems, ...paymentItems].sort(
      (a, b) =>
        new Date(b.date).getTime() - new Date(a.date).getTime(),
    );
  }, [sales, expenses, transactions, invoiceBySale, canVoid]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();

    if (!q) return timeline;

    return timeline.filter((item) =>
      [item.title, item.subtitle, item.meta || '', item.kind]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [timeline, search]);

  // Choosing a product fills in its name and price. Both stay editable.
  function pickProduct(id: string, form: HTMLFormElement | null) {
    const product = products.find((item) => item.id === id) ?? null;

    setPickedProduct(product);

    if (!product || !form) {
      return;
    }

    const description = form.elements.namedItem('description');
    const price = form.elements.namedItem('unit_price');

    if (description instanceof HTMLInputElement) {
      description.value = product.name;
    }

    if (price instanceof HTMLInputElement) {
      price.value = String(Number(product.selling_price));
    }
  }

  function openCreate(nextKind: RecordKind) {
    setPickedProduct(null);
    setKind(nextKind);
    setError('');
    setOpen(true);
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setBusy(true);
    setError('');

    try {
      const form = new FormData(e.currentTarget);

      const dateValue = String(form.get('date') || '');
      const date = dateValue
        ? new Date(dateValue).toISOString()
        : new Date().toISOString();

      if (kind === 'sale') {
        const customerName =
          String(form.get('customer_name') || '').trim() || null;

        const customerId =
          String(form.get('customer_id') || '') || null;

        const productId = String(form.get('product_id') || '') || null;

        const description = String(
          form.get('description') || '',
        ).trim();

        const quantity = Number(form.get('quantity') || 1);
        const unitPrice = Number(form.get('unit_price') || 0);

        if (!description) {
          throw new Error('Enter what was sold.');
        }

        if (!Number.isFinite(quantity) || quantity <= 0) {
          throw new Error('Quantity must be greater than zero.');
        }

        if (!Number.isFinite(unitPrice) || unitPrice < 0) {
          throw new Error('Enter a valid selling price.');
        }

        const picked = products.find((item) => item.id === productId);
        const buyer =
          customers.find((c) => c.id === customerId)?.name ||
          customerName ||
          'Not stated';

        const okSale = await confirm({
          title: 'Record this sale?',
          lines: [
            { label: 'Action', value: 'Record a sale' },
            { label: 'Customer', value: buyer },
            { label: 'Item', value: `${description} · ${quantity} × ${formatMoney(unitPrice)}` },
            { label: 'Total', value: formatMoney(quantity * unitPrice) },
            { label: 'Date', value: formatDay(dateValue || today) },
          ],
          note:
            picked && picked.track_inventory && picked.item_type === 'product'
              ? `Stock goes down by ${quantity}. The sale can be voided later, but not edited.`
              : 'The sale can be voided later, but not edited.',
          confirmLabel: 'Record sale',
        });

        if (!okSale) return;

        // The database works out the totals and saves the sale and its
        // items together, so a failure never leaves a half-saved sale.
        const { error: saleError } = await supabase.rpc('record_sale', {
          p_items: [
            productId
              ? {
                  description,
                  quantity,
                  unit_price: unitPrice,
                  product_id: productId,
                }
              : { description, quantity, unit_price: unitPrice },
          ],
          p_customer_name: customerName,
          p_customer_id: customerId,
          p_sale_date: date,
          p_notes: String(form.get('notes') || '').trim() || null,
        });

        if (saleError) throw saleError;
      }

      if (kind === 'expense') {
        const amount = Number(form.get('amount') || 0);

        const description = String(
          form.get('description') || '',
        ).trim();

        if (!description) {
          throw new Error('Enter what the expense was for.');
        }

        if (!Number.isFinite(amount) || amount <= 0) {
          throw new Error(
            'Enter an expense amount greater than zero.',
          );
        }

        const statusText: Record<string, string> = {
          paid: 'Paid',
          unpaid: 'Not paid yet',
          partially_paid: 'Part paid',
        };

        const okExpense = await confirm({
          title: 'Record this expense?',
          lines: [
            { label: 'Action', value: 'Record an expense' },
            { label: 'What for', value: description },
            { label: 'Category', value: String(form.get('category') || 'general') },
            { label: 'Amount', value: formatMoney(amount) },
            { label: 'Date', value: formatDay(dateValue || today) },
            { label: 'Status', value: statusText[String(form.get('payment_status') || 'paid')] ?? 'Paid' },
          ],
          note: 'It counts in your expense totals. It can be voided later, but not edited.',
          confirmLabel: 'Record expense',
        });

        if (!okExpense) return;

        // The database checks the role, the amount, the date and the category
        const { error } = await supabase.rpc('record_expense', {
          p_description: description,
          p_amount: amount,
          p_category: String(form.get('category') || 'general'),
          p_expense_date: dateValue || null,
          p_payment_status: String(form.get('payment_status') || 'paid'),
          p_payment_method:
            String(form.get('payment_method') || '').trim() || null,
          p_notes: String(form.get('notes') || '').trim() || null,
        });

        if (error) throw error;
      }

      if (kind === 'payment') {
        const amount = Number(form.get('amount') || 0);

        if (!Number.isFinite(amount) || amount <= 0) {
          throw new Error(
            'Enter a payment amount greater than zero.',
          );
        }

        const incoming = String(form.get('transaction_type') || 'income') === 'income';
        const methodText = String(form.get('payment_method') || '').trim();
        const referenceText = String(form.get('reference') || '').trim();

        const okPayment = await confirm({
          title: incoming ? 'Record money received?' : 'Record money paid out?',
          lines: [
            { label: 'Action', value: incoming ? 'Record money received' : 'Record money paid out' },
            { label: 'Amount', value: formatMoney(amount) },
            { label: 'Date', value: formatDay(dateValue || today) },
            { label: 'Category', value: String(form.get('category') || 'general') },
            ...(methodText ? [{ label: 'How paid', value: methodText }] : []),
            ...(referenceText ? [{ label: 'Reference', value: referenceText }] : []),
          ],
          note: 'It counts in your payment totals. It can be reversed later, but not edited.',
          confirmLabel: incoming ? 'Record money received' : 'Record payment',
        });

        if (!okPayment) return;

        const { error } = await supabase.rpc('record_payment', {
          p_type: String(form.get('transaction_type') || 'income'),
          p_amount: amount,
          p_payment_date: dateValue || null,
          p_category: String(form.get('category') || 'general'),
          p_method:
            String(form.get('payment_method') || '').trim() || null,
          p_reference:
            String(form.get('reference') || '').trim() || null,
          p_notes: String(form.get('notes') || '').trim() || null,
        });

        if (error) throw error;
      }

      setOpen(false);
      await Promise.all([load(), loadSummary()]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="records-page">
      <header className="records-header">
        <div>
          <h1>Records</h1>

          <p>
            Record and review your sales, expenses and payments.
          </p>
        </div>

        <div className="records-header-actions">
          <button
            type="button"
            className="primary records-main-action"
            onClick={() => openCreate('sale')}
          >
            <Icon name="plus" size={17} />
            Add sale
          </button>

          <button
            type="button"
            className="records-header-secondary"
            onClick={() => openCreate('expense')}
          >
            Add expense
          </button>

          <button
            type="button"
            className="records-header-secondary"
            onClick={() => openCreate('payment')}
          >
            Record payment
          </button>
        </div>
      </header>

      {error && (
        <div className="alert error records-alert">
          {error}
        </div>
      )}

      <div className="records-period-row">
        <h2>Summary</h2>

        <select
          aria-label="Time period"
          value={period}
          onChange={(e) => setPeriod(e.target.value as Period)}
        >
          {(Object.keys(periodLabels) as Period[]).map((key) => (
            <option key={key} value={key}>
              {periodLabels[key]}
            </option>
          ))}
        </select>
      </div>

      {!summary ? (
        <StatCardsSkeleton count={3} />
      ) : (
        <section className="records-summary">
          <div>
            <span>Sales</span>

            {summary.can_see_sales ? (
              <>
                <strong>{formatMoney(Number(summary.sales_total))}</strong>

                <small>
                  {summary.sales_count} sale
                  {summary.sales_count === 1 ? '' : 's'}
                </small>
              </>
            ) : (
              <small>Not available for your role</small>
            )}
          </div>

          <div>
            <span>Expenses</span>

            {summary.can_see_finance ? (
              <>
                <strong>
                  {formatMoney(Number(summary.expenses_total))}
                </strong>

                <small>
                  {summary.expenses_count} expense
                  {summary.expenses_count === 1 ? '' : 's'}
                </small>
              </>
            ) : (
              <small>Not available for your role</small>
            )}
          </div>

          <div>
            <span>Payments</span>

            {summary.can_see_finance ? (
              <>
                <strong
                  className={
                    Number(summary.payments_in) -
                      Number(summary.payments_out) >=
                    0
                      ? 'positive'
                      : 'negative'
                  }
                >
                  {formatMoney(
                    Number(summary.payments_in) -
                      Number(summary.payments_out),
                  )}
                </strong>

                <small>
                  {formatMoney(Number(summary.payments_in))} received ·{' '}
                  {formatMoney(Number(summary.payments_out))} paid out
                </small>
              </>
            ) : (
              <small>Not available for your role</small>
            )}
          </div>
        </section>
      )}

      <section className="records-list-panel">
        <div className="records-list-head">
          <div>
            <h2>Recent records</h2>
          </div>

          <div className="records-search">
            <Icon name="search" size={16} />

            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search records..."
              aria-label="Search business records"
            />
          </div>
        </div>

        {loading ? (
          <ListRowsSkeleton rows={5} withPanel={false} />
        ) : !filtered.length ? (
          <div className="records-empty">
            <div className="records-empty-icon">
              <Icon name="sale" size={19} />
            </div>

            <h3>
              {timeline.length
                ? 'No matching records'
                : 'Your records will appear here'}
            </h3>

            <p>
              {timeline.length
                ? 'Try a different search term.'
                : 'Start with a sale, expense or payment. You can build the rest of your business intelligence from there.'}
            </p>

            {!timeline.length && (
              <button
                type="button"
                className="secondary"
                onClick={() => openCreate('sale')}
              >
                Add your first sale
              </button>
            )}
          </div>
        ) : (
          <div className="records-list">
            {filtered.map((item) => (
              <article
                key={item.id}
                className="records-row"
              >
                <RecordIcon kind={item.kind} />

                <div className="records-row-copy">
                  <strong>{item.title}</strong>

                  <span>{item.subtitle}</span>

                  <small>
                    {formatDate(item.date)}

                    {item.meta ? (
                      <em> · {item.meta}</em>
                    ) : null}
                  </small>
                </div>

                <strong
                  className={`records-amount ${item.direction} ${item.reversed ? 'reversed' : ''}`}
                >
                  {item.direction === 'in' ? '+' : '-'}
                  {formatMoney(item.amount)}
                </strong>

                {item.action && (
                  <button
                    type="button"
                    className="records-row-action"
                    onClick={() => setVoidItem(item)}
                  >
                    {item.action.kind === 'reverse_payment' ? 'Reverse' : 'Void'}
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      {dialog}

      {voidTarget && (
        <ReasonModal
          title={
            voidTarget.kind === 'void_sale'
              ? 'Void sale'
              : voidTarget.kind === 'void_expense'
                ? 'Void expense'
                : 'Reverse payment'
          }
          text={
            voidTarget.kind === 'void_sale'
              ? 'The sale stays on record, marked cancelled. Any stock goes back.'
              : voidTarget.kind === 'void_expense'
                ? 'The expense stays on record, marked void, and no longer counts in your totals.'
                : 'The payment stays on record, marked reversed, and no longer counts in your totals.'
          }
          confirmLabel={
            voidTarget.kind === 'reverse_payment' ? 'Reverse payment' : 'Void'
          }
          danger
          summary={[
            {
              label: 'Action',
              value:
                voidTarget.kind === 'void_sale'
                  ? 'Void a sale'
                  : voidTarget.kind === 'void_expense'
                    ? 'Void an expense'
                    : 'Reverse a payment',
            },
            { label: 'Record', value: voidItem?.title ?? '' },
            { label: 'Amount', value: formatMoney(voidItem?.amount ?? 0) },
            { label: 'Date', value: voidItem ? formatDay(voidItem.date.slice(0, 10)) : '' },
          ]}
          consequence={
            voidTarget.kind === 'void_sale'
              ? 'The sale stays on record, marked cancelled, and no longer counts in your sales. Any stock goes back.'
              : voidTarget.kind === 'void_expense'
                ? 'The expense stays on record, marked void, and no longer counts in your expense totals.'
                : 'The payment stays on record, marked reversed, and no longer counts in your payment totals.'
          }
          run={(reason) =>
            voidTarget.kind === 'void_sale'
              ? supabase.rpc('void_sale', { p_sale_id: voidTarget.id, p_reason: reason })
              : voidTarget.kind === 'void_expense'
                ? supabase.rpc('void_expense', { p_expense_id: voidTarget.id, p_reason: reason })
                : supabase.rpc('reverse_payment', { p_transaction_id: voidTarget.id, p_reason: reason })
          }
          onClose={() => setVoidItem(null)}
          onDone={() => {
            setVoidItem(null);
            Promise.all([load(), loadSummary()]);
          }}
        />
      )}

      {open && (
        <div
          className="modal-backdrop records-modal-backdrop"
          onMouseDown={(e) => {
            if (
              e.target === e.currentTarget &&
              !busy
            ) {
              setOpen(false);
            }
          }}
        >
          <form
            className="modal records-modal"
            onSubmit={save}
          >
            <div className="modal-head">
              <div>
                <h2>
                  {kind === 'sale'
                    ? 'Add a sale'
                    : kind === 'expense'
                    ? 'Add an expense'
                    : 'Record a payment'}
                </h2>

                <p>
                  Keep the entry simple now. Gideon can
                  build deeper analysis as your records
                  grow.
                </p>
              </div>

              <button
                type="button"
                className="icon-button"
                onClick={() => setOpen(false)}
                disabled={busy}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            {kind === 'sale' && (
              <>
                {customers.length > 0 && (
                  <label>
                    Saved customer
                    <select name="customer_id" defaultValue="">
                      <option value="">Not selected</option>

                      {customers.map((customer) => (
                        <option key={customer.id} value={customer.id}>
                          {customer.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <div className="records-form-grid">
                  <label>
                    Customer name
                    <input
                      name="customer_name"
                      placeholder={
                        customers.length > 0
                          ? 'Optional. Uses the saved customer if empty'
                          : 'Optional'
                      }
                      autoComplete="off"
                    />
                  </label>

                  <label>
                    Date
                    <input
                      name="date"
                      type="date"
                      defaultValue={today}
                      max={today}
                      required
                    />
                  </label>
                </div>

                {products.length > 0 && (
                  <label>
                    Product or service
                    <select
                      name="product_id"
                      defaultValue=""
                      onChange={(e) =>
                        pickProduct(
                          e.currentTarget.value,
                          e.currentTarget.form,
                        )
                      }
                    >
                      <option value="">Not selected</option>

                      {products.map((product) => {
                        const locked =
                          product.track_inventory &&
                          product.item_type === 'product' &&
                          !canSellStock;

                        return (
                          <option
                            key={product.id}
                            value={product.id}
                            disabled={locked}
                          >
                            {product.name} ·{' '}
                            {formatMoney(Number(product.selling_price))}
                            {locked ? ' (stock item, needs staff)' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </label>
                )}

                {pickedProduct &&
                  pickedProduct.track_inventory &&
                  pickedProduct.item_type === 'product' && (
                    <p className="records-stock-note">
                      Stock for this item goes down by the quantity sold.
                    </p>
                  )}

                <label>
                  What was sold
                  <input
                    name="description"
                    placeholder="e.g. 5 bags of cement"
                    autoComplete="off"
                    required
                  />
                </label>

                <div className="records-form-grid">
                  <label>
                    Quantity
                    <input
                      name="quantity"
                      type="number"
                      inputMode="decimal"
                      min="0.001"
                      step="any"
                      defaultValue="1"
                      required
                    />
                  </label>

                  <label>
                    Selling price (each)
                    <input
                      name="unit_price"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="0"
                      required
                    />
                  </label>
                </div>

                <label>
                  Notes
                  <textarea
                    name="notes"
                    rows={3}
                    placeholder="Optional"
                  />
                </label>
              </>
            )}

            {kind === 'expense' && (
              <>
                <label>
                  What was it for
                  <input
                    name="description"
                    placeholder="e.g. Transport to supplier"
                    autoComplete="off"
                    required
                  />
                </label>

                <div className="records-form-grid">
                  <label>
                    Amount
                    <input
                      name="amount"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="0"
                      required
                    />
                  </label>

                  <label>
                    Category
                    <select name="category" defaultValue="general">
                      <option value="general">General</option>
                      <option value="stock">Stock and supplies</option>
                      <option value="transport">Transport</option>
                      <option value="rent">Rent</option>
                      <option value="utilities">Utilities</option>
                      <option value="salaries">Salaries</option>
                      <option value="marketing">Marketing</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                </div>

                <div className="records-form-grid">
                  <label>
                    Payment status
                    <select name="payment_status" defaultValue="paid">
                      <option value="paid">Paid</option>
                      <option value="unpaid">Not paid yet</option>
                      <option value="partially_paid">Part paid</option>
                    </select>
                  </label>

                  <label>
                    Payment method
                    <input
                      name="payment_method"
                      placeholder="e.g. Cash, Transfer"
                      autoComplete="off"
                    />
                  </label>
                </div>

                <label>
                  Date
                  <input
                    name="date"
                    type="date"
                    defaultValue={today}
                    max={today}
                    required
                  />
                </label>

                <label>
                  Notes
                  <textarea
                    name="notes"
                    rows={3}
                    placeholder="Optional"
                  />
                </label>
              </>
            )}

            {kind === 'payment' && (
              <>
                <div className="records-form-grid">
                  <label>
                    Type
                    <select
                      name="transaction_type"
                      defaultValue="income"
                    >
                      <option value="income">Money received</option>
                      <option value="expense">Money paid out</option>
                    </select>
                  </label>

                  <label>
                    Amount
                    <input
                      name="amount"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      placeholder="0"
                      required
                    />
                  </label>
                </div>

                <div className="records-form-grid">
                  <label>
                    Category
                    <input
                      name="category"
                      defaultValue="general"
                      autoComplete="off"
                    />
                  </label>

                  <label>
                    Payment method
                    <input
                      name="payment_method"
                      placeholder="e.g. Cash, Transfer"
                      autoComplete="off"
                    />
                  </label>
                </div>

                <div className="records-form-grid">
                  <label>
                    Reference
                    <input
                      name="reference"
                      placeholder="Optional"
                      autoComplete="off"
                    />
                  </label>

                  <label>
                    Date
                    <input
                      name="date"
                      type="date"
                      defaultValue={today}
                      max={today}
                      required
                    />
                  </label>
                </div>

                <label>
                  Notes
                  <textarea
                    name="notes"
                    rows={3}
                    placeholder="Optional"
                  />
                </label>
              </>
            )}

            <div className="records-form-footer">
              <button
                type="button"
                className="secondary"
                onClick={() => setOpen(false)}
                disabled={busy}
              >
                Cancel
              </button>

              <button type="submit" className="primary" disabled={busy}>
                {busy ? 'Saving…' : 'Save record'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
