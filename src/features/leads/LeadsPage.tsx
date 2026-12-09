import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { errorMessage } from '../../lib/api';
import { useWorkspace } from '../../lib/useWorkspace';
import { useConfirm } from '../../components/useConfirm';
import { EmptyState, PageHeader } from '../../components/ui';
import {
  Bone,
  CardGridSkeleton,
  ToolbarSkeleton,
} from '../../components/skeletons';
import type { Lead, LeadStatus } from '../../types/database';

import './leads.css';

// Roles that may turn a lead into a customer. The database checks too.
const convertRoles = [
  'owner',
  'admin',
  'manager',
  'staff',
  'agent',
  'accountant',
];

const statuses: LeadStatus[] = [
  'new',
  'contacted',
  'qualified',
  'converted',
  'lost',
];

function StatusIcon({ status }: { status: LeadStatus }) {
  if (status === 'converted') {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path
          d="M5 12.5 9.5 17 19 7"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (status === 'lost') {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path
          d="m7 7 10 10M17 7 7 17"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (status === 'qualified') {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path
          d="M12 3v18M3 12h18"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (status === 'contacted') {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
        <path
          d="M21 11.5a8.4 8.4 0 0 1-9 8.5 9.5 9.5 0 0 1-4-.9L3 21l1.9-4.5A8.3 8.3 0 0 1 3 11.5 8.5 8.5 0 0 1 12 3a8.5 8.5 0 0 1 9 8.5Z"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
      <circle
        cx="12"
        cy="12"
        r="8.5"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M12 8v4l2.5 2"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function LeadCard({
  lead,
  onEdit,
  isCustomer,
  canConvert,
  converting,
  onConvert,
}: {
  lead: Lead;
  onEdit: (lead: Lead) => void;
  isCustomer: boolean;
  canConvert: boolean;
  converting: boolean;
  onConvert: (lead: Lead) => void;
}) {
  const status = lead.status as LeadStatus;

  return (
    <article className="lead-card lead-card-premium">
      <div className="lead-card-head">
        <div className={`lead-status ${status}`}>
          <StatusIcon status={status} />
          <span>{status}</span>
        </div>

        <span className="lead-date">
          {new Date(lead.created_at).toLocaleDateString(undefined, {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })}
        </span>
      </div>

      <div className="lead-identity">
        <div className="lead-avatar">
          {(lead.name || 'U').trim().charAt(0).toUpperCase()}
        </div>

        <div>
          <h3>{lead.name || 'Unnamed lead'}</h3>
          <span>Customer enquiry</span>
        </div>
      </div>

      {(lead.phone || lead.email) && (
        <div className="lead-contact-list">
          {lead.phone && (
            <div className="lead-contact">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                <path
                  d="M6.5 3.5h3l1.5 4-2 1.5a13 13 0 0 0 6 6l1.5-2 4 1.5v3c0 1-1 1.5-2 1.5C11 19 5 13 5 5.5c0-1 .5-2 1.5-2Z"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>{lead.phone}</span>
            </div>
          )}

          {lead.email && (
            <div className="lead-contact">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                <rect
                  x="3.5"
                  y="5"
                  width="17"
                  height="14"
                  rx="2"
                  stroke="currentColor"
                  strokeWidth="1.7"
                />
                <path
                  d="m5 7 7 5 7-5"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>{lead.email}</span>
            </div>
          )}
        </div>
      )}

      {lead.notes && (
        <div className="lead-notes">
          <span>Notes</span>
          <p>{lead.notes}</p>
        </div>
      )}

      <div className="lead-card-actions">
        {isCustomer ? (
          <Link to="/customers" className="lead-customer-link">
            <span>Already a customer</span>
            <span>View</span>
          </Link>
        ) : (
          canConvert && (
            <button
              type="button"
              className="lead-convert-button"
              onClick={() => onConvert(lead)}
              disabled={converting}
            >
              <span>
                {converting ? 'Converting…' : 'Convert to customer'}
              </span>
            </button>
          )
        )}

        <button
          type="button"
          className="lead-edit-button"
          onClick={() => onEdit(lead)}
        >
          <span>Edit lead</span>

          <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
            <path
              d="M5 12h13M13 7l5 5-5 5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>
    </article>
  );
}

export function LeadsPage() {
  const [items, setItems] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Lead | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | LeadStatus>('all');
  const [customerLeads, setCustomerLeads] = useState<Set<string>>(
    new Set(),
  );
  const [convertingId, setConvertingId] = useState<string | null>(null);

  const workspace = useWorkspace();
  const { confirm, dialog } = useConfirm();
  const canConvert =
    workspace.role !== null && convertRoles.includes(workspace.role);

  async function load() {
    const [leadsResult, customersResult] = await Promise.all([
      supabase
        .from('leads')
        .select('*')
        .order('created_at', { ascending: false }),
      supabase.from('customers').select('lead_id').not('lead_id', 'is', null),
    ]);

    if (leadsResult.error) throw leadsResult.error;

    setItems((leadsResult.data ?? []) as Lead[]);

    // If the customer list cannot be read, the cards simply show the
    // convert button. The database still refuses a second conversion.
    setCustomerLeads(
      new Set(
        (customersResult.data ?? []).map((row) => String(row.lead_id)),
      ),
    );
  }

  async function convert(lead: Lead) {
    const ok = await confirm({
      title: 'Convert this lead to a customer?',
      lines: [
        { label: 'Action', value: 'Convert a lead to a customer' },
        { label: 'Lead', value: lead.name || lead.phone || lead.email || 'Unnamed lead' },
        ...(lead.phone ? [{ label: 'Phone', value: lead.phone }] : []),
      ],
      note: 'A customer record is created from this lead, and the lead is marked converted.',
      confirmLabel: 'Convert',
    });

    if (!ok) return;

    setConvertingId(lead.id);
    setError('');

    try {
      const { error: convertError } = await supabase.rpc(
        'convert_lead_to_customer',
        { p_lead_id: lead.id },
      );

      if (convertError) throw convertError;

      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setConvertingId(null);
    }
  }

  useEffect(() => {
    load()
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setLoading(false));
  }, []);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    const form = new FormData(e.currentTarget);

    const payload = {
      name: String(form.get('name') || ''),
      phone: String(form.get('phone') || '') || null,
      email: String(form.get('email') || '') || null,
      status: String(form.get('status') || 'new'),
      notes: String(form.get('notes') || '') || null,
    };

    const shown = (value: string | null | undefined) => value || 'none';

    const lines = editing
      ? [
          { label: 'Action', value: 'Change a lead' },
          { label: 'Lead', value: editing.name || 'Unnamed lead' },
          ...(
            [
              ['Name', editing.name, payload.name],
              ['Phone', editing.phone, payload.phone],
              ['Email', editing.email, payload.email],
              ['Status', editing.status, payload.status],
              ['Notes', editing.notes, payload.notes],
            ] as [string, string | null, string | null][]
          )
            .filter(([, before, after]) => (before ?? null) !== (after ?? null))
            .map(([label, before, after]) => ({
              label,
              value: label === 'Notes' ? 'Changed' : `${shown(before)} → ${shown(after)}`,
            })),
        ]
      : [
          { label: 'Action', value: 'Add a new lead' },
          { label: 'Name', value: payload.name || 'Unnamed lead' },
          { label: 'Status', value: payload.status },
          ...(payload.phone ? [{ label: 'Phone', value: payload.phone }] : []),
        ];

    // Nothing to save: just close
    if (editing && lines.length <= 2) {
      setOpen(false);
      setEditing(null);
      return;
    }

    const ok = await confirm({
      title: editing ? 'Save changes to this lead?' : 'Add this lead?',
      lines,
      confirmLabel: editing ? 'Save changes' : 'Add lead',
    });

    if (!ok) return;

    setBusy(true);
    setError('');

    try {
      if (editing) {
        const { error } = await supabase
          .from('leads')
          .update(payload)
          .eq('id', editing.id);

        if (error) throw error;
      } else {
        const { data: user } = await supabase.auth.getUser();

        if (!user.user) {
          throw new Error('Session expired');
        }

        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('business_id')
          .eq('id', user.user.id)
          .single();

        if (profileError) throw profileError;

        const { error } = await supabase.from('leads').insert({
          ...payload,
          business_id: profile.business_id,
        });

        if (error) throw error;
      }

      setOpen(false);
      setEditing(null);

      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const counts = useMemo(() => {
    return {
      all: items.length,
      new: items.filter((x) => x.status === 'new').length,
      contacted: items.filter((x) => x.status === 'contacted').length,
      qualified: items.filter((x) => x.status === 'qualified').length,
      converted: items.filter((x) => x.status === 'converted').length,
      lost: items.filter((x) => x.status === 'lost').length,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();

    return items.filter((lead) => {
      const matchesStatus =
        filter === 'all' || lead.status === filter;

      const matchesSearch =
        !query ||
        (lead.name || '').toLowerCase().includes(query) ||
        (lead.phone || '').toLowerCase().includes(query) ||
        (lead.email || '').toLowerCase().includes(query) ||
        (lead.notes || '').toLowerCase().includes(query);

      return matchesStatus && matchesSearch;
    });
  }, [items, search, filter]);

  function openCreate() {
    setEditing(null);
    setError('');
    setOpen(true);
  }

  function openEdit(lead: Lead) {
    setEditing(lead);
    setError('');
    setOpen(true);
  }

  // Show the page's outline while the leads load, so the screen never
  // claims "No leads yet" before it knows.
  if (loading) {
    return (
      <>
        <PageHeader
          title="Leads"
          text="Track enquiries and follow them up until they become customers."
          action={<Bone width={132} height={42} radius={10} />}
        />

        <ToolbarSkeleton tabs={6} />
        <CardGridSkeleton count={6} columns={3} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Leads"
        text="Track enquiries and follow them up until they become customers."
        action={
          <button className="primary leads-add-button" onClick={openCreate}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
              <path
                d="M12 5v14M5 12h14"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            <span>Add lead</span>
          </button>
        }
      />

      {error && <div className="alert error leads-alert">{error}</div>}

      <section className="lead-summary">
        {(
          [
            ['all', 'All leads'],
            ['new', 'New'],
            ['contacted', 'Contacted'],
            ['qualified', 'Qualified'],
            ['converted', 'Converted'],
            ['lost', 'Lost'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`lead-summary-item ${
              filter === key ? 'active' : ''
            }`}
            onClick={() => setFilter(key)}
          >
            <span>{label}</span>
            <strong>{counts[key]}</strong>
          </button>
        ))}
      </section>

      {items.length > 0 && (
        <section className="lead-toolbar">
          <div className="lead-search">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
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

            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search leads..."
              aria-label="Search leads"
            />

            {search && (
              <button
                type="button"
                className="lead-search-clear"
                onClick={() => setSearch('')}
                aria-label="Clear search"
              >
                ×
              </button>
            )}
          </div>

          <div className="lead-results">
            {filteredItems.length}{' '}
            {filteredItems.length === 1 ? 'lead' : 'leads'}
          </div>
        </section>
      )}

      {!items.length ? (
        <EmptyState
          title="No leads yet"
          text="Add your first customer enquiry to start building the pipeline."
          action={
            <button className="secondary" onClick={openCreate}>
              Add your first lead
            </button>
          }
        />
      ) : !filteredItems.length ? (
        <div className="lead-no-results">
          <div className="empty-icon">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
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
          </div>

          <h3>No matching leads</h3>
          <p>
            Try a different search term or change the pipeline filter.
          </p>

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
        <div className="lead-grid lead-grid-premium">
          {filteredItems.map((lead) => (
            <LeadCard
              key={lead.id}
              lead={lead}
              onEdit={openEdit}
              isCustomer={customerLeads.has(lead.id)}
              canConvert={canConvert}
              converting={convertingId === lead.id}
              onConvert={convert}
            />
          ))}
        </div>
      )}

      {open && (
        <div
          className="modal-backdrop lead-modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !busy) {
              setOpen(false);
            }
          }}
        >
          <form className="modal lead-modal" onSubmit={save}>
            <div className="modal-head">
              <div>
                <h2>{editing ? 'Edit lead' : 'Add a new lead'}</h2>
                <p>
                  {editing
                    ? 'Update this customer opportunity.'
                    : 'Capture the customer details so nothing gets lost.'}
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

            <div className="lead-form-grid">
              <label>
                Customer name
                <input
                  name="name"
                  defaultValue={editing?.name ?? ''}
                  placeholder="e.g. John Ade"
                  required
                  autoFocus
                />
              </label>

              <label>
                Phone number
                <input
                  name="phone"
                  type="tel"
                  defaultValue={editing?.phone ?? ''}
                  placeholder="e.g. 080..."
                />
              </label>
            </div>

            <label>
              Email address
              <input
                name="email"
                type="email"
                defaultValue={editing?.email ?? ''}
                placeholder="customer@example.com"
              />
            </label>

            <label>
              Pipeline status
              <select
                name="status"
                defaultValue={editing?.status ?? 'new'}
              >
                {statuses.map((status) => (
                  <option key={status} value={status}>
                    {status.charAt(0).toUpperCase() + status.slice(1)}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Notes
              <textarea
                name="notes"
                rows={4}
                defaultValue={editing?.notes ?? ''}
                placeholder="What did the customer ask for? Add useful follow-up notes..."
              />
            </label>

            <div className="lead-form-footer">
              <button
                type="button"
                className="secondary"
                onClick={() => setOpen(false)}
                disabled={busy}
              >
                Cancel
              </button>

              <button className="primary" disabled={busy}>
                {busy ? 'Saving…' : editing ? 'Save changes' : 'Create lead'}
              </button>
            </div>
          </form>
        </div>
      )}

      {dialog}
    </>
  );
}
