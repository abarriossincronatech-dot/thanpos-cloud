import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDownCircle, ArrowUpCircle, Banknote, Calculator, Lock, Unlock, Wallet } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useCashMovements, useCashSessions, useOpenCashSession, useSales } from '@/lib/queries';
import { supabase } from '@/lib/supabase';
import { formatBs, formatUsd, parseNumber, paymentLabel } from '@/lib/money';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Notice, PageHeader, Select, StatCard } from '@/components/ui';
import { todayISO } from '@/lib/utils';

export function CajaPage() {
  const { tenant, profile } = useAuth();
  const queryClient = useQueryClient();
  const { data: openSession, isLoading } = useOpenCashSession(tenant?.id);
  const { data: sessions = [] } = useCashSessions(tenant?.id);
  const { data: movements = [] } = useCashMovements(openSession?.id);
  const { data: sales = [] } = useSales(tenant?.id, openSession ? openSession.opened_at.slice(0, 10) : todayISO(), todayISO());

  const [openForm, setOpenForm] = useState({ usd: '', bs: '' });
  const [closeOpen, setCloseOpen] = useState(false);
  const [declared, setDeclared] = useState({ usd: '', bs: '' });
  const [movementOpen, setMovementOpen] = useState(false);
  const [movement, setMovement] = useState<{ type: 'gasto' | 'retiro' | 'entrada'; currency: 'USD' | 'VES'; amount: string; description: string }>({ type: 'gasto', currency: 'VES', amount: '', description: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeSales = useMemo(
    () => sales.filter((sale) => sale.status === 'completada' && (!openSession || new Date(sale.created_at) >= new Date(openSession.opened_at))),
    [sales, openSession],
  );

  const summary = useMemo(() => {
    const byMethod = new Map<string, { bs: number; usd: number; count: number }>();
    let cashBs = 0;
    let cashUsd = 0;
    activeSales.forEach((sale) => {
      (sale.sale_payments ?? []).forEach((payment) => {
        const current = byMethod.get(payment.method) ?? { bs: 0, usd: 0, count: 0 };
        current.bs += Number(payment.amount_bs);
        current.usd += Number(payment.amount_usd);
        current.count += 1;
        byMethod.set(payment.method, current);
        if (payment.method === 'efectivo_bs') cashBs += Number(payment.amount_bs);
        if (payment.method === 'efectivo_usd') cashUsd += Number(payment.amount_usd);
      });
    });

    const movementsBs = movements.filter((m) => m.currency === 'VES');
    const movementsUsd = movements.filter((m) => m.currency === 'USD');
    const inBs = movementsBs.filter((m) => m.type === 'entrada').reduce((sum, m) => sum + Number(m.amount), 0);
    const outBs = movementsBs.filter((m) => m.type !== 'entrada').reduce((sum, m) => sum + Number(m.amount), 0);
    const inUsd = movementsUsd.filter((m) => m.type === 'entrada').reduce((sum, m) => sum + Number(m.amount), 0);
    const outUsd = movementsUsd.filter((m) => m.type !== 'entrada').reduce((sum, m) => sum + Number(m.amount), 0);

    const expectedBs = Number(openSession?.opening_bs ?? 0) + cashBs + inBs - outBs;
    const expectedUsd = Number(openSession?.opening_usd ?? 0) + cashUsd + inUsd - outUsd;

    return { byMethod: Array.from(byMethod.entries()).sort(([, a], [, b]) => b.bs - a.bs), cashBs, cashUsd, expectedBs, expectedUsd, inBs, outBs, inUsd, outUsd };
  }, [activeSales, movements, openSession]);

  const totalSales = activeSales.reduce((sum, sale) => sum + Number(sale.total_bs), 0);

  async function openCash(event: React.FormEvent) {
    event.preventDefault();
    if (!tenant) return;
    setSaving(true);
    setError(null);
    try {
      const { error: insertError } = await supabase.from('cash_sessions').insert({
        tenant_id: tenant.id,
        opened_by: (await supabase.auth.getUser()).data.user?.id ?? null,
        opening_usd: parseNumber(openForm.usd),
        opening_bs: parseNumber(openForm.bs),
        status: 'abierta',
      });
      if (insertError) throw insertError;
      await queryClient.invalidateQueries({ queryKey: ['cash-session', tenant.id] });
      await queryClient.invalidateQueries({ queryKey: ['cash-sessions', tenant.id] });
      setOpenForm({ usd: '', bs: '' });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo abrir la caja.');
    } finally {
      setSaving(false);
    }
  }

  async function closeCash() {
    if (!openSession) return;
    setSaving(true);
    setError(null);
    try {
      const { error: updateError } = await supabase.from('cash_sessions').update({
        status: 'cerrada',
        closed_at: new Date().toISOString(),
        declared_usd: parseNumber(declared.usd),
        declared_bs: parseNumber(declared.bs),
        closing_usd: summary.expectedUsd,
        closing_bs: summary.expectedBs,
        notes: `Diferencia Bs ${(parseNumber(declared.bs) - summary.expectedBs).toFixed(2)} · USD ${(parseNumber(declared.usd) - summary.expectedUsd).toFixed(2)}`,
      }).eq('id', openSession.id);
      if (updateError) throw updateError;
      await queryClient.invalidateQueries({ queryKey: ['cash-session', tenant?.id] });
      await queryClient.invalidateQueries({ queryKey: ['cash-sessions', tenant?.id] });
      setCloseOpen(false);
      setDeclared({ usd: '', bs: '' });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo cerrar la caja.');
    } finally {
      setSaving(false);
    }
  }

  async function addMovement(event: React.FormEvent) {
    event.preventDefault();
    if (!tenant || !openSession) return;
    setSaving(true);
    setError(null);
    try {
      const { error: insertError } = await supabase.from('cash_movements').insert({
        tenant_id: tenant.id,
        session_id: openSession.id,
        type: movement.type,
        currency: movement.currency,
        amount: parseNumber(movement.amount),
        description: movement.description || movement.type,
        created_by: (await supabase.auth.getUser()).data.user?.id ?? null,
      });
      if (insertError) throw insertError;
      await queryClient.invalidateQueries({ queryKey: ['cash-movements', openSession.id] });
      setMovementOpen(false);
      setMovement({ type: 'gasto', currency: 'VES', amount: '', description: '' });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo registrar el movimiento.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Tesorería"
        title="Caja"
        subtitle={openSession ? `Caja abierta ${new Date(openSession.opened_at).toLocaleString('es-VE')}` : 'Abre la caja para comenzar el turno'}
        actions={
          openSession ? (
            <>
              <Button variant="outline" onClick={() => setMovementOpen(true)} icon={<ArrowUpCircle className="h-4 w-4" />}>Movimiento</Button>
              <Button variant="danger" onClick={() => { setDeclared({ usd: String(summary.expectedUsd.toFixed(2)), bs: String(summary.expectedBs.toFixed(2)) }); setCloseOpen(true); }} icon={<Lock className="h-4 w-4" />}>Cerrar caja</Button>
            </>
          ) : null
        }
      />

      {error ? <div className="mb-3"><Notice tone="danger">{error}</Notice></div> : null}

      {isLoading ? (
        <div className="skeleton h-40" />
      ) : !openSession ? (
        <Card className="mx-auto max-w-xl p-6">
          <div className="mb-4 flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}><Unlock className="h-6 w-6" /></span>
            <div>
              <p className="text-lg font-extrabold">Abrir caja</p>
              <p className="text-[12.5px]" style={{ color: 'var(--muted)' }}>Registra el fondo inicial del turno.</p>
            </div>
          </div>
          <form onSubmit={openCash} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Fondo inicial en Bs" htmlFor="open-bs"><Input id="open-bs" inputMode="decimal" value={openForm.bs} onChange={(e) => setOpenForm({ ...openForm, bs: e.target.value })} placeholder="0,00" /></Field>
              <Field label="Fondo inicial en USD" htmlFor="open-usd"><Input id="open-usd" inputMode="decimal" value={openForm.usd} onChange={(e) => setOpenForm({ ...openForm, usd: e.target.value })} placeholder="0,00" /></Field>
            </div>
            <Button type="submit" size="lg" className="w-full" loading={saving} icon={<Unlock className="h-5 w-5" />}>Abrir caja</Button>
          </form>
          {sessions.length > 0 ? (
            <div className="mt-5">
              <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wide" style={{ color: 'var(--muted)' }}>Últimos cierres</p>
              <div className="space-y-1.5">
                {sessions.slice(0, 4).map((session) => (
                  <div key={session.id} className="flex items-center justify-between rounded-lg border px-2.5 py-2 text-[11.5px]" style={{ borderColor: 'var(--line)' }}>
                    <span>{new Date(session.opened_at).toLocaleString('es-VE')}</span>
                    <Badge variant={session.status === 'abierta' ? 'warning' : 'default'}>{session.status}</Badge>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Ventas del turno" value={formatBs(totalSales)} hint={`${activeSales.length} tickets`} icon={<Banknote className="h-4 w-4" />} />
            <StatCard label="Efectivo Bs esperado" value={formatBs(summary.expectedBs)} hint={`Apertura ${formatBs(openSession.opening_bs)}`} icon={<Wallet className="h-4 w-4" />} tone="teal" />
            <StatCard label="Efectivo USD esperado" value={formatUsd(summary.expectedUsd)} hint={`Apertura ${formatUsd(openSession.opening_usd)}`} icon={<Wallet className="h-4 w-4" />} tone="primary" />
            <StatCard label="Movimientos" value={String(movements.length)} hint="gastos, retiros y entradas" icon={<Calculator className="h-4 w-4" />} tone="warning" />
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <Card className="overflow-hidden">
              <div className="border-b px-4 py-3" style={{ borderColor: 'var(--line)' }}><p className="text-[13.5px] font-extrabold">Cobros del turno por método</p></div>
              {summary.byMethod.length === 0 ? (
                <EmptyState icon={<Wallet className="h-6 w-6" />} title="Sin cobros aún" description="Las ventas del turno aparecerán aquí." />
              ) : (
                <div className="thin-scroll overflow-x-auto">
                  <table className="table">
                    <thead><tr><th>Método</th><th className="text-right">Operaciones</th><th className="text-right">Total Bs</th><th className="text-right">Equiv. USD</th></tr></thead>
                    <tbody>
                      {summary.byMethod.map(([method, value]) => (
                        <tr key={method}><td className="font-bold">{paymentLabel(method)}</td><td className="text-right">{value.count}</td><td className="text-right tabular font-bold">{formatBs(value.bs)}</td><td className="text-right tabular" style={{ color: 'var(--muted)' }}>{formatUsd(value.usd)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <div className="space-y-3">
              <Card className="p-4">
                <p className="text-[13.5px] font-extrabold">Arqueo de efectivo</p>
                <div className="mt-2 space-y-1 text-[12.5px]">
                  <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>Apertura Bs</span><strong className="tabular">{formatBs(openSession.opening_bs)}</strong></div>
                  <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>+ Ventas efectivo Bs</span><strong className="tabular">{formatBs(summary.cashBs)}</strong></div>
                  <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>+ Entradas Bs</span><strong className="tabular">{formatBs(summary.inBs)}</strong></div>
                  <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>ˆ’ Gastos / retiros Bs</span><strong className="tabular">{formatBs(summary.outBs)}</strong></div>
                  <div className="mt-1 flex justify-between border-t pt-1.5" style={{ borderColor: 'var(--line)' }}><span className="font-bold">Esperado en Bs</span><strong className="tabular text-base">{formatBs(summary.expectedBs)}</strong></div>
                  <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>Esperado en USD</span><strong className="tabular">{formatUsd(summary.expectedUsd)}</strong></div>
                </div>
              </Card>

              <Card className="overflow-hidden">
                <div className="flex items-center justify-between border-b px-4 py-2.5" style={{ borderColor: 'var(--line)' }}>
                  <p className="text-[13px] font-extrabold">Movimientos</p>
                  <Button variant="ghost" size="sm" onClick={() => setMovementOpen(true)}>Agregar</Button>
                </div>
                {movements.length === 0 ? (
                  <p className="px-4 py-6 text-center text-[12px]" style={{ color: 'var(--muted)' }}>Sin movimientos en este turno.</p>
                ) : (
                  <div className="max-h-[260px] overflow-y-auto">
                    {movements.map((item) => (
                      <div key={item.id} className="flex items-start justify-between gap-2 border-b px-4 py-2 last:border-0" style={{ borderColor: 'var(--line)' }}>
                        <div className="flex items-start gap-2">
                          {item.type === 'entrada' ? <ArrowDownCircle className="mt-0.5 h-4 w-4" style={{ color: 'var(--success)' }} /> : <ArrowUpCircle className="mt-0.5 h-4 w-4" style={{ color: 'var(--danger)' }} />}
                          <div>
                            <p className="text-[12px] font-bold capitalize">{item.type} · {item.description}</p>
                            <p className="text-[10.5px]" style={{ color: 'var(--muted)' }}>{new Date(item.created_at).toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' })}</p>
                          </div>
                        </div>
                        <span className="tabular text-[12px] font-bold" style={{ color: item.type === 'entrada' ? 'var(--success)' : 'var(--danger)' }}>
                          {item.currency === 'VES' ? formatBs(item.amount) : formatUsd(item.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </div>
        </>
      )}

      <Modal
        open={movementOpen}
        onClose={() => setMovementOpen(false)}
        title="Movimiento de caja"
        description="Registra un gasto, retiro o entrada de efectivo."
        size="sm"
        footer={<><Button variant="outline" onClick={() => setMovementOpen(false)} disabled={saving}>Cancelar</Button><Button onClick={(event) => void addMovement(event as unknown as React.FormEvent)} loading={saving}>Registrar</Button></>}
      >
        <form onSubmit={addMovement} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tipo" htmlFor="m-type">
              <Select id="m-type" value={movement.type} onChange={(e) => setMovement({ ...movement, type: e.target.value as 'gasto' | 'retiro' | 'entrada' })}>
                <option value="gasto">Gasto</option>
                <option value="retiro">Retiro</option>
                <option value="entrada">Entrada</option>
              </Select>
            </Field>
            <Field label="Moneda" htmlFor="m-currency">
              <Select id="m-currency" value={movement.currency} onChange={(e) => setMovement({ ...movement, currency: e.target.value as 'USD' | 'VES' })}>
                <option value="VES">Bolívares</option>
                <option value="USD">Dólares</option>
              </Select>
            </Field>
          </div>
          <Field label="Monto" htmlFor="m-amount"><Input id="m-amount" inputMode="decimal" required value={movement.amount} onChange={(e) => setMovement({ ...movement, amount: e.target.value })} /></Field>
          <Field label="Descripción" htmlFor="m-desc"><Input id="m-desc" value={movement.description} onChange={(e) => setMovement({ ...movement, description: e.target.value })} placeholder="Ej.: compra de bolsas" /></Field>
        </form>
      </Modal>

      <Modal
        open={closeOpen}
        onClose={() => setCloseOpen(false)}
        title="Cerrar caja"
        description="Cuenta el efectivo real y compara con lo esperado."
        size="md"
        footer={<><Button variant="outline" onClick={() => setCloseOpen(false)} disabled={saving}>Cancelar</Button><Button variant="danger" onClick={() => void closeCash()} loading={saving}>Cerrar turno</Button></>}
      >
        <div className="space-y-3">
          <div className="rounded-xl border p-3 text-[12.5px]" style={{ borderColor: 'var(--line)' }}>
            <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>Esperado Bs</span><strong className="tabular">{formatBs(summary.expectedBs)}</strong></div>
            <div className="flex justify-between"><span style={{ color: 'var(--muted)' }}>Esperado USD</span><strong className="tabular">{formatUsd(summary.expectedUsd)}</strong></div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Contado en Bs" htmlFor="close-bs"><Input id="close-bs" inputMode="decimal" value={declared.bs} onChange={(e) => setDeclared({ ...declared, bs: e.target.value })} /></Field>
            <Field label="Contado en USD" htmlFor="close-usd"><Input id="close-usd" inputMode="decimal" value={declared.usd} onChange={(e) => setDeclared({ ...declared, usd: e.target.value })} /></Field>
          </div>
          <Notice tone="primary">La diferencia se guarda como nota del cierre para auditoría.</Notice>
        </div>
      </Modal>
    </>
  );
}
