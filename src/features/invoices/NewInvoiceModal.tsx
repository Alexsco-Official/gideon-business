import { FormEvent, useEffect, useMemo, useState } from 'react';

import { supabase } from '../../lib/supabase';
import { errorMessage } from '../../lib/api';
import { useConfirm } from '../../components/useConfirm';

import {
  type InvoiceContext,
  addDays,
  formatDay,
  money,
  stockSellRoles,
  todayIn,
} from './invoiceUtils';

type Line = {
  key: number;
  productId: string;
  description: string;
  quantity: string;
  unitPrice: string;
};

type PickProduct = {
  id: string;
  name: string;
  item_type: 'product' | 'service';
  selling_price: number;
  track_inventory: boolean;
};

const maxLines = 20;

function emptyLine(key: number): Line {
  return { key, productId: '', description: '', quantity: '1', unitPrice: '' };
}

export function NewInvoiceModal({
  context,
  onClose,
  onCreated,
}: {
  context: InvoiceContext;
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const today = todayIn(context.timezone);

  const [customers, setCustomers] = useState<
    { id: string; name: string }[]
  >([]);
  const [products, setProducts] = useState<PickProduct[]>([]);

  const [customerId, setCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [issueDate, setIssueDate] = useState(today);
  const [dueDate, setDueDate] = useState('');
  const [discount, setDiscount] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<Line[]>([emptyLine(1)]);
  const [nextKey, setNextKey] = useState(2);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { confirm, dialog } = useConfirm();

  const canSellStock =
    context.role !== null && stockSellRoles.includes(context.role);

  useEffect(() => {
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
          setProducts(data as PickProduct[]);
        }
      });

    return () => {
      alive = false;
    };
  }, []);

  const totals = useMemo(() => {
    const subtotal = lines.reduce((sum, line) => {
      const q = Number(line.quantity);
      const p = Number(line.unitPrice);

      return q > 0 && p >= 0 ? sum + q * p : sum;
    }, 0);

    const off = Math.max(0, Number(discount) || 0);

    return { subtotal, off, total: subtotal - off };
  }, [lines, discount]);

  function setLine(key: number, patch: Partial<Line>) {
    setLines((previous) =>
      previous.map((line) =>
        line.key === key ? { ...line, ...patch } : line,
      ),
    );
  }

  function pickProduct(key: number, id: string) {
    const product = products.find((item) => item.id === id);

    if (!product) {
      setLine(key, { productId: '' });
      return;
    }

    setLine(key, {
      productId: product.id,
      description: product.name,
      unitPrice: String(Number(product.selling_price)),
    });
  }

  function addLine() {
    if (lines.length >= maxLines) return;

    setLines((previous) => [...previous, emptyLine(nextKey)]);
    setNextKey((k) => k + 1);
  }

  function removeLine(key: number) {
    setLines((previous) =>
      previous.length > 1
        ? previous.filter((line) => line.key !== key)
        : previous,
    );
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (busy) return;

    const items = [];

    for (const line of lines) {
      const description = line.description.trim();
      const quantity = Number(line.quantity);
      const unitPrice = Number(line.unitPrice);

      if (!description) {
        setError('Each line needs a description.');
        return;
      }
      if (!(quantity > 0)) {
        setError('Each quantity must be more than zero.');
        return;
      }
      if (line.unitPrice === '' || !(unitPrice >= 0)) {
        setError('Enter a price for every line.');
        return;
      }

      items.push({
        description,
        quantity,
        unit_price: unitPrice,
        ...(line.productId ? { product_id: line.productId } : {}),
      });
    }

    if (!customerId && !customerName.trim()) {
      setError('Choose a saved customer or type the customer name.');
      return;
    }

    if (totals.off > totals.subtotal) {
      setError('The discount cannot be larger than the invoice.');
      return;
    }

    if (!(totals.total > 0)) {
      setError('An invoice must be for more than zero.');
      return;
    }

    if (dueDate && dueDate < issueDate) {
      setError('The due date cannot be before the invoice date.');
      return;
    }

    const who =
      customers.find((c) => c.id === customerId)?.name ||
      customerName.trim();

    const tracked = lines.some((line) =>
      products.some(
        (p) =>
          p.id === line.productId &&
          p.track_inventory &&
          p.item_type === 'product',
      ),
    );

    const ok = await confirm({
      title: 'Create this invoice?',
      lines: [
        { label: 'Action', value: 'Create a new invoice' },
        { label: 'Customer', value: who },
        { label: 'Invoice date', value: formatDay(issueDate) },
        { label: 'Due date', value: dueDate ? formatDay(dueDate) : 'No due date' },
        ...items.map((item, index) => ({
          label: `Item ${index + 1}`,
          value: `${item.description} · ${item.quantity} × ${money(item.unit_price, context.currency)}`,
        })),
        ...(totals.off > 0 ? [{ label: 'Discount', value: `-${money(totals.off, context.currency)}` }] : []),
        { label: 'Total', value: money(totals.total, context.currency) },
      ],
      note: tracked
        ? 'It is saved as a sale and numbered for you. Stock goes down for the tracked items. The amounts cannot be changed afterwards.'
        : 'It is saved as a sale and numbered for you. The amounts cannot be changed afterwards.',
      confirmLabel: 'Create invoice',
    });

    if (!ok) return;

    setBusy(true);
    setError('');

    try {
      const { data, error: rpcError } = await supabase.rpc(
        'create_invoice',
        {
          p_items: items,
          p_customer_id: customerId || null,
          p_customer_name: customerName.trim() || null,
          p_issue_date: issueDate || null,
          p_due_date: dueDate || null,
          p_discount: totals.off,
          p_notes: notes.trim() || null,
        },
      );

      if (rpcError) throw rpcError;

      onCreated(String(data));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <form className="modal invoice-modal" onSubmit={submit}>
        <div className="modal-head">
          <div>
            <h2>New invoice</h2>
            <p>
              The invoice is numbered for you. Once saved, the amounts
              cannot be changed.
            </p>
          </div>

          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close"
          >
            ×
          </button>
        </div>

        {error && (
          <div className="alert error" role="alert">
            {error}
          </div>
        )}

        <div className="invoice-form-grid">
          {customers.length > 0 && (
            <label>
              Saved customer
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
              >
                <option value="">Not selected</option>

                {customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label>
            Customer name
            <input
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              maxLength={200}
              autoComplete="off"
              placeholder={
                customers.length > 0
                  ? 'Optional. Uses the saved customer if empty'
                  : 'Who is this invoice for?'
              }
            />
          </label>

          <label>
            Invoice date
            <input
              type="date"
              value={issueDate}
              max={today}
              onChange={(e) => setIssueDate(e.target.value)}
              required
            />
          </label>

          <label>
            Due date
            <input
              type="date"
              value={dueDate}
              min={issueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </label>
        </div>

        <div className="invoice-quick-due" role="group" aria-label="Due in">
          {[7, 14, 30].map((days) => (
            <button
              key={days}
              type="button"
              className="invoice-quick"
              onClick={() => setDueDate(addDays(issueDate || today, days))}
            >
              Due in {days} days
            </button>
          ))}
        </div>

        <div className="invoice-lines">
          <h3>Items</h3>

          {lines.map((line, index) => (
            <div className="invoice-line" key={line.key}>
              <div className="invoice-line-head">
                <strong>Item {index + 1}</strong>

                {lines.length > 1 && (
                  <button
                    type="button"
                    className="invoice-line-remove"
                    onClick={() => removeLine(line.key)}
                  >
                    Remove
                  </button>
                )}
              </div>

              {products.length > 0 && (
                <label>
                  Product or service
                  <select
                    value={line.productId}
                    onChange={(e) => pickProduct(line.key, e.target.value)}
                    aria-label={`Product for item ${index + 1}`}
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
                          {money(Number(product.selling_price), context.currency)}
                          {locked ? ' (stock item, needs staff)' : ''}
                        </option>
                      );
                    })}
                  </select>
                </label>
              )}

              <label>
                What is being billed
                <input
                  value={line.description}
                  onChange={(e) =>
                    setLine(line.key, { description: e.target.value })
                  }
                  maxLength={500}
                  placeholder="e.g. 50 bags of cement"
                  aria-label={`Description for item ${index + 1}`}
                />
              </label>

              <div className="invoice-line-grid">
                <label>
                  Quantity
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={line.quantity}
                    onChange={(e) =>
                      setLine(line.key, { quantity: e.target.value })
                    }
                    aria-label={`Quantity for item ${index + 1}`}
                  />
                </label>

                <label>
                  Price each
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={line.unitPrice}
                    onChange={(e) =>
                      setLine(line.key, { unitPrice: e.target.value })
                    }
                    aria-label={`Price for item ${index + 1}`}
                  />
                </label>
              </div>
            </div>
          ))}

          {lines.length < maxLines && (
            <button
              type="button"
              className="secondary invoice-add-line"
              onClick={addLine}
            >
              Add another item
            </button>
          )}
        </div>

        <div className="invoice-form-grid">
          <label>
            Discount
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
              placeholder="Optional"
            />
          </label>

          <label className="invoice-notes">
            Notes
            <textarea
              rows={2}
              value={notes}
              maxLength={2000}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Payment details or a thank-you line"
            />
          </label>
        </div>

        <div className="invoice-total-box" aria-live="polite">
          <div>
            <span>Subtotal</span>
            <strong>{money(totals.subtotal, context.currency)}</strong>
          </div>

          {totals.off > 0 && (
            <div>
              <span>Discount</span>
              <strong>-{money(totals.off, context.currency)}</strong>
            </div>
          )}

          <div className="grand">
            <span>Total</span>
            <strong>
              {money(Math.max(0, totals.total), context.currency)}
            </strong>
          </div>
        </div>

        <div className="invoice-footer">
          <button
            type="button"
            className="secondary"
            onClick={onClose}
            disabled={busy}
          >
            Cancel
          </button>

          <button className="primary" disabled={busy}>
            {busy ? 'Saving…' : 'Create invoice'}
          </button>
        </div>
      </form>

      {dialog}
    </div>
  );
}
