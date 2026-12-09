import { FormEvent, useEffect, useMemo, useState } from 'react';

import { supabase } from '../../lib/supabase';
import { errorMessage } from '../../lib/api';
import { useWorkspace } from '../../lib/useWorkspace';
import { useConfirm } from '../../components/useConfirm';
import { EmptyState, PageHeader } from '../../components/ui';
import {
  Bone,
  ListRowsSkeleton,
  StatCardsSkeleton,
  ToolbarSkeleton,
} from '../../components/skeletons';
import type { Party } from '../../types/database';

import './parties.css';

// One page design for both lists of people: customers and suppliers.
// The only differences are the table, the wording and who may edit.

export type PartyKind = 'customers' | 'suppliers';

type Config = {
  table: PartyKind;
  title: string;
  singular: string;
  text: string;
  addLabel: string;
  emptyTitle: string;
  emptyText: string;
  searchLabel: string;
  writeRoles: string[];
};

const configs: Record<PartyKind, Config> = {
  customers: {
    table: 'customers',
    title: 'Customers',
    singular: 'customer',
    text: 'Everyone you sell to, kept in one place.',
    addLabel: 'Add customer',
    emptyTitle: 'No customers yet',
    emptyText:
      'Add the people you sell to, or turn a lead into a customer from the Leads page.',
    searchLabel: 'Search customers',
    writeRoles: [
      'owner',
      'admin',
      'manager',
      'staff',
      'agent',
      'accountant',
    ],
  },
  suppliers: {
    table: 'suppliers',
    title: 'Suppliers',
    singular: 'supplier',
    text: 'Everyone you buy from, kept in one place.',
    addLabel: 'Add supplier',
    emptyTitle: 'No suppliers yet',
    emptyText:
      'Add the people and companies you buy stock and services from.',
    searchLabel: 'Search suppliers',
    writeRoles: ['owner', 'admin', 'manager', 'staff', 'accountant'],
  },
};

const deleteRoles = ['owner', 'admin'];

type Filter = 'all' | 'active' | 'archived';

function startOfMonth() {
  const now = new Date();

  return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
}

function contactLine(party: Party) {
  return [party.phone, party.email].filter(Boolean).join(' · ');
}

export function PartiesPage({ kind }: { kind: PartyKind }) {
  const config = configs[kind];
  const workspace = useWorkspace();

  const [items, setItems] = useState<Party[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Party | null>(null);
  const [phoneDraft, setPhoneDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const { confirm, dialog } = useConfirm();

  const canWrite =
    workspace.role !== null &&
    config.writeRoles.includes(workspace.role);

  const canDelete =
    workspace.role !== null && deleteRoles.includes(workspace.role);

  async function load() {
    const { data, error: loadError } = await supabase
      .from(config.table)
      .select('*')
      .order('name', { ascending: true });

    if (loadError) throw loadError;

    setItems((data ?? []) as Party[]);
  }

  useEffect(() => {
    let alive = true;

    supabase
      .from(config.table)
      .select('*')
      .order('name', { ascending: true })
      .then(({ data, error: loadError }) => {
        if (!alive) return;

        if (loadError) {
          setError(errorMessage(loadError));
        } else {
          setItems((data ?? []) as Party[]);
        }

        setLoaded(true);
      });

    return () => {
      alive = false;
    };
  }, [config.table]);

  const stats = useMemo(() => {
    const since = startOfMonth();

    return {
      all: items.length,
      active: items.filter((x) => x.is_active).length,
      added: items.filter(
        (x) => new Date(x.created_at).getTime() >= since,
      ).length,
    };
  }, [items]);

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();

    return items.filter((party) => {
      if (filter === 'active' && !party.is_active) return false;
      if (filter === 'archived' && party.is_active) return false;

      if (!query) return true;

      return [
        party.name,
        party.phone,
        party.email,
        party.address,
        party.notes,
      ].some((value) => (value || '').toLowerCase().includes(query));
    });
  }, [items, search, filter]);

  // A gentle warning when a new entry has the same phone number as one
  // that is already saved. It does not block saving.
  const duplicate = useMemo(() => {
    const digits = phoneDraft.replace(/\D/g, '');

    if (editing || digits.length < 7) return null;

    return (
      items.find(
        (x) => (x.phone || '').replace(/\D/g, '') === digits,
      ) ?? null
    );
  }, [items, phoneDraft, editing]);

  function openCreate() {
    setEditing(null);
    setPhoneDraft('');
    setFormError('');
    setOpen(true);
  }

  function openParty(party: Party) {
    setEditing(party);
    setPhoneDraft(party.phone ?? '');
    setFormError('');
    setOpen(true);
  }

  function closeModal() {
    if (!busy) setOpen(false);
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!canWrite || !workspace.businessId) return;

    const form = new FormData(e.currentTarget);

    const text = (name: string) =>
      String(form.get(name) || '').trim() || null;

    const name = String(form.get('name') || '').trim();

    if (!name) {
      setFormError(`Enter the ${config.singular}'s name.`);
      return;
    }

    const payload = {
      name,
      phone: text('phone'),
      email: text('email'),
      address: text('address'),
      notes: text('notes'),
    };

    const shown = (value: string | null | undefined) => value || 'none';

    const lines = editing
      ? [
          { label: 'Action', value: `Change a ${config.singular}` },
          { label: 'Record', value: editing.name },
          ...(
            [
              ['Name', editing.name, payload.name],
              ['Phone', editing.phone, payload.phone],
              ['Email', editing.email, payload.email],
              ['Address', editing.address, payload.address],
              ['Notes', editing.notes, payload.notes],
            ] as [string, string | null, string | null][]
          )
            .filter(([, before, after]) => (before ?? null) !== (after ?? null))
            .map(([label, before, after]) => ({
              label,
              value:
                label === 'Notes'
                  ? 'Changed'
                  : `${shown(before)} → ${shown(after)}`,
            })),
        ]
      : [
          { label: 'Action', value: `Add a new ${config.singular}` },
          { label: 'Name', value: payload.name },
          ...(payload.phone ? [{ label: 'Phone', value: payload.phone }] : []),
          ...(payload.email ? [{ label: 'Email', value: payload.email }] : []),
        ];

    // Nothing to save: just close
    if (editing && lines.length <= 2) {
      setOpen(false);
      return;
    }

    const ok = await confirm({
      title: editing ? `Save changes to this ${config.singular}?` : `Add this ${config.singular}?`,
      lines,
      confirmLabel: editing ? 'Save changes' : `Add ${config.singular}`,
    });

    if (!ok) return;

    setBusy(true);
    setFormError('');

    try {
      if (editing) {
        const { error: saveError } = await supabase
          .from(config.table)
          .update(payload)
          .eq('id', editing.id);

        if (saveError) throw saveError;
      } else {
        const { error: saveError } = await supabase
          .from(config.table)
          .insert({
            ...payload,
            business_id: workspace.businessId,
          });

        if (saveError) throw saveError;
      }

      await load();
      setOpen(false);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive() {
    if (!editing || !canWrite) return;

    const archiving = editing.is_active;

    const ok = await confirm({
      title: archiving ? `Archive this ${config.singular}?` : `Restore this ${config.singular}?`,
      lines: [
        { label: 'Action', value: archiving ? `Archive a ${config.singular}` : `Restore a ${config.singular}` },
        { label: 'Record', value: editing.name },
      ],
      note: archiving
        ? 'It stays on old records but is hidden when you pick one. You can restore it any time.'
        : 'It will appear again when you pick one.',
      confirmLabel: archiving ? 'Archive' : 'Restore',
    });

    if (!ok) return;

    setBusy(true);
    setFormError('');

    try {
      const { error: saveError } = await supabase
        .from(config.table)
        .update({ is_active: !editing.is_active })
        .eq('id', editing.id);

      if (saveError) throw saveError;

      await load();
      setOpen(false);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!editing || !canDelete) return;

    const ok = await confirm({
      title: `Delete this ${config.singular} for good?`,
      lines: [
        { label: 'Action', value: `Delete a ${config.singular}` },
        { label: 'Record', value: editing.name },
        ...(editing.phone ? [{ label: 'Phone', value: editing.phone }] : []),
      ],
      note: `Past sales stay, but they lose the link to this ${config.singular}. Archive it instead if you may need it later. This cannot be undone.`,
      confirmLabel: 'Delete for good',
      danger: true,
    });

    if (!ok) return;

    setBusy(true);
    setFormError('');

    try {
      const { data, error: deleteError } = await supabase
        .from(config.table)
        .delete()
        .eq('id', editing.id)
        .select('id');

      if (deleteError) throw deleteError;

      if (!data || data.length === 0) {
        throw new Error('This could not be deleted.');
      }

      await load();
      setOpen(false);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!loaded || workspace.loading) {
    return (
      <>
        <PageHeader
          title={config.title}
          text={config.text}
          action={<Bone width={142} height={42} radius={10} />}
        />

        <StatCardsSkeleton count={3} />
        <ToolbarSkeleton tabs={0} />
        <ListRowsSkeleton rows={6} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={config.title}
        text={config.text}
        action={
          canWrite ? (
            <button
              type="button"
              className="primary party-add"
              onClick={openCreate}
            >
              {config.addLabel}
            </button>
          ) : undefined
        }
      />

      {error && <div className="alert error party-alert">{error}</div>}

      <section className="party-stats" aria-label="Summary">
        <div className="party-stat">
          <span>Total</span>
          <strong>{stats.all}</strong>
        </div>

        <div className="party-stat">
          <span>Active</span>
          <strong>{stats.active}</strong>
        </div>

        <div className="party-stat">
          <span>Added this month</span>
          <strong>{stats.added}</strong>
        </div>
      </section>

      {items.length > 0 && (
        <section className="party-toolbar">
          <div className="party-search">
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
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
              placeholder={`${config.searchLabel}...`}
              aria-label={config.searchLabel}
            />

            {search && (
              <button
                type="button"
                className="party-clear"
                onClick={() => setSearch('')}
                aria-label="Clear search"
              >
                ×
              </button>
            )}
          </div>

          <div className="party-tabs" role="group" aria-label="Show">
            {(
              [
                ['all', 'All'],
                ['active', 'Active'],
                ['archived', 'Archived'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`party-tab ${filter === key ? 'active' : ''}`}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </section>
      )}

      {!items.length ? (
        <EmptyState
          title={config.emptyTitle}
          text={config.emptyText}
          action={
            canWrite ? (
              <button
                type="button"
                className="secondary"
                onClick={openCreate}
              >
                {config.addLabel}
              </button>
            ) : undefined
          }
        />
      ) : !shown.length ? (
        <div className="party-none">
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
        <div className="party-list">
          {shown.map((party) => (
            <button
              key={party.id}
              type="button"
              className="party-row"
              onClick={() => openParty(party)}
            >
              <span className="party-avatar" aria-hidden="true">
                {party.name.trim().charAt(0).toUpperCase() || '?'}
              </span>

              <span className="party-main">
                <span className="party-name">{party.name}</span>

                <span className="party-sub">
                  {contactLine(party) || 'No contact details'}
                </span>
              </span>

              {!party.is_active && (
                <span className="party-tag">Archived</span>
              )}

              <svg
                className="party-chevron"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="m9 6 6 6-6 6"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          ))}
        </div>
      )}

      {open && (
        <div
          className="modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeModal();
          }}
        >
          <form className="modal party-modal" onSubmit={save}>
            <div className="modal-head">
              <div>
                <h2>
                  {editing
                    ? canWrite
                      ? `Edit ${config.singular}`
                      : `View ${config.singular}`
                    : config.addLabel}
                </h2>

                <p>
                  {editing && !editing.is_active
                    ? 'This one is archived. It stays on old records but is hidden from pickers.'
                    : `Keep the details simple. You can change them any time.`}
                </p>
              </div>

              <button
                type="button"
                className="icon-button"
                onClick={closeModal}
                disabled={busy}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            {formError && (
              <div className="alert error" role="alert">
                {formError}
              </div>
            )}

            <fieldset className="party-fields" disabled={!canWrite || busy}>
              <label>
                Name
                <input
                  name="name"
                  defaultValue={editing?.name ?? ''}
                  maxLength={200}
                  placeholder={
                    kind === 'customers'
                      ? 'e.g. Ada Stores'
                      : 'e.g. Bola Wholesale'
                  }
                  autoComplete="off"
                  required
                  autoFocus
                />
              </label>

              <div className="party-form-grid">
                <label>
                  Phone number
                  <input
                    name="phone"
                    type="tel"
                    defaultValue={editing?.phone ?? ''}
                    maxLength={40}
                    placeholder="e.g. 080..."
                    onChange={(e) => setPhoneDraft(e.target.value)}
                  />
                </label>

                <label>
                  Email address
                  <input
                    name="email"
                    type="email"
                    defaultValue={editing?.email ?? ''}
                    maxLength={254}
                    placeholder="name@example.com"
                  />
                </label>
              </div>

              {duplicate && (
                <div className="party-warning" role="status">
                  {duplicate.name} already has this phone number. You can
                  still save.
                </div>
              )}

              <label>
                Address
                <input
                  name="address"
                  defaultValue={editing?.address ?? ''}
                  maxLength={500}
                  placeholder="Optional"
                />
              </label>

              <label>
                Notes
                <textarea
                  name="notes"
                  rows={3}
                  defaultValue={editing?.notes ?? ''}
                  maxLength={2000}
                  placeholder="Anything useful to remember"
                />
              </label>
            </fieldset>

            <div className="party-footer">
              {editing && canWrite && (
                <button
                  type="button"
                  className="secondary"
                  onClick={toggleActive}
                  disabled={busy}
                >
                  {editing.is_active ? 'Archive' : 'Restore'}
                </button>
              )}

              {editing && canDelete && (
                <button
                  type="button"
                  className="party-danger"
                  onClick={remove}
                  disabled={busy}
                >
                  Delete
                </button>
              )}

              <span className="party-footer-space" />

              <button
                type="button"
                className="secondary"
                onClick={closeModal}
                disabled={busy}
              >
                {canWrite ? 'Cancel' : 'Close'}
              </button>

              {canWrite && (
                <button className="primary" disabled={busy}>
                  {busy
                    ? 'Saving…'
                    : editing
                      ? 'Save changes'
                      : `Add ${config.singular}`}
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {dialog}
    </>
  );
}
