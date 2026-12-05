import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { HandCoins, Pencil, Plus, Search, Trash2, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useCustomers } from '@/lib/queries';
import { supabase } from '@/lib/supabase';
import type { Customer } from '@/lib/types';
import { formatUsd, parseNumber } from '@/lib/money';
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, Notice, PageHeader } from '@/components/ui';
import { normalizeText, uuid } from '@/lib/utils';

const EMPTY = { name: '', rif: '', phone: '', address: '', credit_limit_usd: '', balance_usd: '0' };

export function ClientesPage() {
  const { tenant } = useAuth();
  const queryClient = useQueryClient();
  const { data: customers = [], isLoading } = useCustomers(tenant?.id);
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);
  const [abonoTarget, setAbonoTarget] = useState<Customer | null>(null);
  const [abono, setAbono] = useState('');

  const filtered = useMemo(() => {
    const term = normalizeText(search.trim());
    if (!term) return customers;
    return customers.filter((customer) => normalizeText(customer.name).includes(term) || normalizeText(customer.rif ?? '').includes(term) || normalizeText(customer.phone ?? '').includes(term));
  }, [customers, search]);

  const totalBalance = customers.reduce((sum, customer) => sum + Number(customer.balance_usd), 0);

  function openNew() {
    setEditing(null);
    setForm(EMPTY);
    setError(null);
    setFormOpen(true);
  }

  function openEdit(customer: Customer) {
    setEditing(customer);
    setForm({
      name: customer.name,
      rif: customer.rif ?? '',
      phone: customer.phone ?? '',
      address: customer.address ?? '',
      credit_limit_usd: String(customer.credit_limit_usd),
      balance_usd: String(customer.balance_usd),
    });
    setError(null);
    setFormOpen(true);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!tenant) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        tenant_id: tenant.id,
        name: form.name.trim(),
        rif: form.rif.trim() || null,
        phone: form.phone.trim() || null,
        address: form.address.trim() || null,
        credit_limit_usd: parseNumber(form.credit_limit_usd),
        balance_usd: parseNumber(form.balance_usd),
      };
      if (editing) {
        const { error: updateError } = await supabase.from('customers').update(payload).eq('id', editing.id);
        if (updateError) throw updateError;
      } else {
        const { error: insertError } = await supabase.from('customers').insert({ id: uuid(), ...payload });
        if (insertError) throw insertError;
      }
      await queryClient.invalidateQueries({ queryKey: ['customers', tenant.id] });
      setFormOpen(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo guardar el cliente.');
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const { error: deleteError } = await supabase.from('customers').update({ active: false }).eq('id', deleteTarget.id);
      if (deleteError) throw deleteError;
      await queryClient.invalidateQueries({ queryKey: ['customers', tenant?.id] });
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  }

  async function applyAbono() {
    if (!abonoTarget || !tenant) return;
    const amount = parseNumber(abono);
    if (amount <= 0) { setError('Indica un monto mayor a cero.'); return; }
    setSaving(true);
    setError(null);
    try {
      const nextBalance = Math.max(0, Number(abonoTarget.balance_usd) - amount);
      const { error: updateError } = await supabase.from('customers').update({ balance_usd: nextBalance }).eq('id', abonoTarget.id);
      if (updateError) throw updateError;
      await supabase.from('audit_logs').insert({
        tenant_id: tenant.id,
        user_id: (await supabase.auth.getUser()).data.user?.id ?? null,
        user_name: 'Caja',
        action: 'abono_cliente',
        entity: 'customers',
        entity_id: abonoTarget.id,
        detail: `Abono ${formatUsd(amount)} · saldo ${formatUsd(nextBalance)}`,
      });
      await queryClient.invalidateQueries({ queryKey: ['customers', tenant.id] });
      setAbonoTarget(null);
      setAbono('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo registrar el abono.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Fiados y crédito"
        title="Clientes"
        subtitle={`${customers.length} clientes · ${formatUsd(totalBalance)} por cobrar`}
        actions={<Button onClick={openNew} icon={<Plus className="h-4 w-4" />}>Nuevo cliente</Button>}
      />

      <Card className="mb-3 p-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: 'var(--muted)' }} />
          <Input className="!pl-9" placeholder="Buscar por nombre, RIF o teléfono…" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
      </Card>

      {error && !formOpen && !abonoTarget ? <div className="mb-3"><Notice tone="danger">{error}</Notice></div> : null}

      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="space-y-2 p-4">{Array.from({ length: 5 }).map((_, index) => <div key={index} className="skeleton h-12" />)}</div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={<Users className="h-6 w-6" />} title="Sin clientes" description="Registra clientes para vender a crédito y llevar sus abonos." action={<Button onClick={openNew}>Nuevo cliente</Button>} />
        ) : (
          <div className="thin-scroll overflow-x-auto">
            <table className="table">
              <thead><tr><th>Cliente</th><th>RIF</th><th>Teléfono</th><th className="text-right">Límite</th><th className="text-right">Saldo</th><th /></tr></thead>
              <tbody>
                {filtered.map((customer) => {
                  const balance = Number(customer.balance_usd);
                  const limit = Number(customer.credit_limit_usd);
                  return (
                    <tr key={customer.id}>
                      <td>
                        <p className="font-bold">{customer.name}</p>
                        {customer.address ? <p className="max-w-[240px] truncate text-[11px]" style={{ color: 'var(--muted)' }}>{customer.address}</p> : null}
                      </td>
                      <td style={{ color: 'var(--muted)' }}>{customer.rif || '—'}</td>
                      <td style={{ color: 'var(--muted)' }}>{customer.phone || '—'}</td>
                      <td className="text-right tabular">{limit > 0 ? formatUsd(limit) : '—'}</td>
                      <td className="text-right">
                        <span className="tabular font-extrabold" style={{ color: balance > 0 ? 'var(--warning)' : 'var(--success)' }}>{formatUsd(balance)}</span>
                        {limit > 0 && balance > limit ? <Badge variant="danger" className="ml-2">sobre límite</Badge> : null}
                      </td>
                      <td className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="sm" onClick={() => { setAbonoTarget(customer); setAbono(String(customer.balance_usd)); }} aria-label="Abonar"><HandCoins className="h-3.5 w-3.5" style={{ color: 'var(--teal)' }} /></Button>
                          <Button variant="ghost" size="sm" onClick={() => openEdit(customer)} aria-label="Editar"><Pencil className="h-3.5 w-3.5" /></Button>
                          <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(customer)} aria-label="Desactivar"><Trash2 className="h-3.5 w-3.5" style={{ color: 'var(--danger)' }} /></Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Editar cliente' : 'Nuevo cliente'}
        size="md"
        footer={<><Button variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>Cancelar</Button><Button onClick={(event) => void save(event as unknown as React.FormEvent)} loading={saving}>Guardar</Button></>}
      >
        <form onSubmit={save} className="space-y-3">
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Field label="Nombre o razón social" htmlFor="c-name"><Input id="c-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="María Pérez" /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="RIF / cédula" htmlFor="c-rif"><Input id="c-rif" value={form.rif} onChange={(e) => setForm({ ...form, rif: e.target.value })} placeholder="V-12345678" /></Field>
            <Field label="Teléfono" htmlFor="c-phone"><Input id="c-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="0414-1234567" /></Field>
          </div>
          <Field label="Dirección" htmlFor="c-address"><Input id="c-address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Límite de crédito ($)" htmlFor="c-limit"><Input id="c-limit" inputMode="decimal" value={form.credit_limit_usd} onChange={(e) => setForm({ ...form, credit_limit_usd: e.target.value })} placeholder="50,00" /></Field>
            <Field label="Saldo actual ($)" htmlFor="c-balance"><Input id="c-balance" inputMode="decimal" value={form.balance_usd} onChange={(e) => setForm({ ...form, balance_usd: e.target.value })} /></Field>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(abonoTarget)}
        onClose={() => setAbonoTarget(null)}
        title="Registrar abono"
        description={abonoTarget ? `${abonoTarget.name} · saldo actual ${formatUsd(abonoTarget.balance_usd)}` : undefined}
        size="sm"
        footer={<><Button variant="outline" onClick={() => setAbonoTarget(null)} disabled={saving}>Cancelar</Button><Button variant="teal" onClick={() => void applyAbono()} loading={saving}>Registrar abono</Button></>}
      >
        <div className="space-y-3">
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Field label="Monto del abono ($)" htmlFor="abono"><Input id="abono" inputMode="decimal" value={abono} onChange={(event) => setAbono(event.target.value)} autoFocus /></Field>
          <p className="text-[12px]" style={{ color: 'var(--muted)' }}>El abono reduce el saldo pendiente del cliente. No genera factura fiscal.</p>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void remove()}
        loading={saving}
        title="Desactivar cliente"
        message={`¿Deseas desactivar a "${deleteTarget?.name}"? Sus ventas y saldo se conservan.`}
        confirmLabel="Desactivar"
      />
    </>
  );
}
