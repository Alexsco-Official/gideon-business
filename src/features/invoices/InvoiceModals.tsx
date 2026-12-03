import { FormEvent, ReactNode, useState } from 'react';

import { supabase } from '../../lib/supabase';
import { errorMessage } from '../../lib/api';

import { type Invoice, money } from './invoiceUtils';

function Shell({
  title,
  text,
  error,
  busy,
  onClose,
  onSubmit,
  children,
}: {
  title: string;
  text: string;
  error: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
}) {
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <form className="modal invoice-modal small" onSubmit={onSubmit}>
        <div className="modal-head">
          <div>
            <h2>{title}</h2>
            <p>{text}</p>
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

        {children}
      </form>
    </div>
  );
}

// ---- Record a payment ----

const methods = ['Cash', 'Bank transfer', 'POS', 'Cheque', 'Other'];

export function PaymentModal({
  invoice,
  today,
  onClose,
  onDone,
}: {
  invoice: Invoice;
  today: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const balance = Number(invoice.balance);

  const [amount, setAmount] = useState(String(balance));
  const [date, setDate] = useState(today);
  const [method, setMethod] = useState('Bank transfer');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (busy) return;

    const value = Number(amount);

    if (!(value > 0)) {
      setError('Enter an amount greater than zero.');
      return;
    }

    if (value > balance + 0.004) {
      setError(
        `That is more than the balance still owed (${money(balance, invoice.currency)}).`,
      );
      return;
    }

    setBusy(true);
    setError('');

    try {
      const { error: rpcError } = await supabase.rpc(
        'record_invoice_payment',
        {
          p_invoice_id: invoice.id,
          p_amount: value,
          p_payment_date: date || null,
          p_method: method || null,
          p_reference: reference.trim() || null,
          p_notes: notes.trim() || null,
        },
      );

      if (rpcError) throw rpcError;

      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Shell
      title="Record payment"
      text={`Balance still owed: ${money(balance, invoice.currency)}. Part payments are fine.`}
      error={error}
      busy={busy}
      onClose={onClose}
      onSubmit={submit}
    >
      <div className="invoice-form-grid">
        <label>
          Amount received
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            autoFocus
          />
        </label>

        <label>
          Date received
          <input
            type="date"
            value={date}
            min={invoice.issue_date}
            max={today}
            onChange={(e) => setDate(e.target.value)}
            required
          />
        </label>

        <label>
          How was it paid
          <select value={method} onChange={(e) => setMethod(e.target.value)}>
            {methods.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        <label>
          Reference
          <input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            maxLength={200}
            placeholder="Optional"
          />
        </label>
      </div>

      <label>
        Notes
        <textarea
          rows={2}
          value={notes}
          maxLength={2000}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional"
        />
      </label>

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
          {busy ? 'Saving…' : 'Record payment'}
        </button>
      </div>
    </Shell>
  );
}

// ---- Reverse a payment, or void the invoice (both need a reason) ----

export function ReasonModal({
  title,
  text,
  confirmLabel,
  danger,
  run,
  onClose,
  onDone,
}: {
  title: string;
  text: string;
  confirmLabel: string;
  danger?: boolean;
  run: (reason: string) => PromiseLike<{ error: unknown }>;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (busy) return;

    const clean = reason.trim();

    if (clean.length < 3) {
      setError('Give a reason of at least 3 characters.');
      return;
    }

    setBusy(true);
    setError('');

    try {
      const { error: rpcError } = await run(clean);

      if (rpcError) throw rpcError;

      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Shell
      title={title}
      text={text}
      error={error}
      busy={busy}
      onClose={onClose}
      onSubmit={submit}
    >
      <label>
        Reason
        <textarea
          rows={3}
          value={reason}
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
          placeholder="This is kept in the invoice history"
          autoFocus
        />
      </label>

      <div className="invoice-footer">
        <button
          type="button"
          className="secondary"
          onClick={onClose}
          disabled={busy}
        >
          Cancel
        </button>

        <button
          className={danger ? 'invoice-danger-solid' : 'primary'}
          disabled={busy}
        >
          {busy ? 'Saving…' : confirmLabel}
        </button>
      </div>
    </Shell>
  );
}

// ---- Correct the customer, due date or notes ----

export function CorrectModal({
  invoice,
  customers,
  canChangeCustomer,
  onClose,
  onDone,
}: {
  invoice: Invoice;
  customers: { id: string; name: string }[];
  canChangeCustomer: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [customerId, setCustomerId] = useState(invoice.customer_id ?? '');
  const [customerName, setCustomerName] = useState(invoice.customer_name);
  const [dueDate, setDueDate] = useState(invoice.due_date ?? '');
  const [notes, setNotes] = useState(invoice.notes ?? '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (busy) return;

    const changes: Record<string, string | null> = {};

    if (canChangeCustomer) {
      if (customerId !== (invoice.customer_id ?? '')) {
        changes.customer_id = customerId || null;
      }

      // Picking a saved customer sets the name on the server
      const typed = customerName.trim();

      if (typed !== invoice.customer_name && !changes.customer_id) {
        changes.customer_name = typed;
      }
    }

    if (dueDate !== (invoice.due_date ?? '')) {
      changes.due_date = dueDate || null;
    }

    if (notes.trim() !== (invoice.notes ?? '')) {
      changes.notes = notes.trim() || null;
    }

    if (Object.keys(changes).length === 0) {
      setError('Nothing was changed.');
      return;
    }

    if (reason.trim().length < 3) {
      setError('Give a reason of at least 3 characters.');
      return;
    }

    setBusy(true);
    setError('');

    try {
      const { error: rpcError } = await supabase.rpc(
        'update_invoice_details',
        {
          p_invoice_id: invoice.id,
          p_changes: changes,
          p_reason: reason.trim(),
        },
      );

      if (rpcError) throw rpcError;

      onDone();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Shell
      title="Correct details"
      text="You can fix the customer, due date and notes. Amounts, number and invoice date cannot change. Void the invoice and create a new one for that."
      error={error}
      busy={busy}
      onClose={onClose}
      onSubmit={submit}
    >
      {canChangeCustomer && (
        <div className="invoice-form-grid">
          {customers.length > 0 && (
            <label>
              Saved customer
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
              >
                <option value="">Not linked</option>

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
            />
          </label>
        </div>
      )}

      <label>
        Due date
        <input
          type="date"
          value={dueDate}
          min={invoice.issue_date}
          onChange={(e) => setDueDate(e.target.value)}
        />
      </label>

      <label>
        Notes
        <textarea
          rows={3}
          value={notes}
          maxLength={2000}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>

      <label>
        Reason for the correction
        <input
          value={reason}
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
          placeholder="This is kept in the invoice history"
        />
      </label>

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
          {busy ? 'Saving…' : 'Save correction'}
        </button>
      </div>
    </Shell>
  );
}
