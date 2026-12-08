import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Banknote,
  Calculator,
  CreditCard,
  Landmark,
  Minus,
  Plus,
  Printer,
  Search,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useActiveRate, useCustomers, useProducts } from '@/lib/queries';
import { supabase } from '@/lib/supabase';
import { buildLocalSale, decrementLocalStock, isOnline, payloadFromSale, queueSale, takeInvoiceNumber } from '@/lib/offline';
import { buildInvoiceHTML, invoiceWhatsAppText, printInvoice } from '@/lib/invoice';
import { PAYMENT_METHODS, computeCart, formatBs, formatQty, formatRate, formatUsd, parseNumber, paymentCurrency, taxTag } from '@/lib/money';
import type { CartLine, InvoiceSettings, PaymentMethod, Product, Sale } from '@/lib/types';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Notice, PageHeader, Select } from '@/components/ui';
import { cn, normalizeText, uuid } from '@/lib/utils';

interface PaymentRow {
  key: string;
  method: PaymentMethod;
  currency: 'USD' | 'VES';
  amount: string;
  reference: string;
}

function newPayment(method: PaymentMethod = 'efectivo_bs'): PaymentRow {
  return { key: uuid(), method, currency: paymentCurrency(method), amount: '', reference: '' };
}

export function POSPage() {
  const { tenant, profile, invoiceSettings } = useAuth();
  const queryClient = useQueryClient();
  const { data: products = [], isLoading } = useProducts(tenant?.id);
  const { data: customers = [] } = useCustomers(tenant?.id);
  const { data: activeRate } = useActiveRate(tenant?.id);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Todos');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [globalDiscount, setGlobalDiscount] = useState('');
  const [rateInput, setRateInput] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [note, setNote] = useState('');

  const [payOpen, setPayOpen] = useState(false);
  const [payments, setPayments] = useState<PaymentRow[]>([newPayment()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [completed, setCompleted] = useState<Sale | null>(null);
  const [showReceipt, setShowReceipt] = useState(false);

  useEffect(() => {
    if (activeRate && !rateInput) setRateInput(String(activeRate.rate));
  }, [activeRate, rateInput]);

  const rate = parseNumber(rateInput);

  const categories = useMemo(() => {
    const set = new Set(products.map((product) => product.category).filter(Boolean));
    return ['Todos', ...Array.from(set).sort()];
  }, [products]);

  const filtered = useMemo(() => {
    const term = normalizeText(search.trim());
    return products.filter((product) => {
      if (category !== 'Todos' && product.category !== category) return false;
      if (!term) return true;
      return (
        normalizeText(product.name).includes(term) ||
        normalizeText(product.sku ?? '').includes(term) ||
        normalizeText(product.barcode ?? '').includes(term)
      );
    });
  }, [products, search, category]);

  const totals = useMemo(
    () => computeCart(cart, rate, { globalDiscountUsd: parseNumber(globalDiscount), taxRate: tenant?.tax_rate ?? 16 }),
    [cart, rate, globalDiscount, tenant?.tax_rate],
  );

  useEffect(() => {
    if (!payOpen) return;
    setPayments((current) => {
      if (current.length !== 1) return current;
      const only = current[0];
      const amount = only.currency === 'USD' ? totals.totalUsd.toFixed(2) : totals.totalBs.toFixed(2);
      if (only.amount === amount) return current;
      return [{ ...only, amount }];
    });
  }, [payOpen, totals.totalBs, totals.totalUsd]);

  const paidUsd = useMemo(
    () =>
      payments.reduce((sum, payment) => {
        const amount = parseNumber(payment.amount);
        if (amount <= 0) return sum;
        return sum + (payment.currency === 'VES' && rate > 0 ? amount / rate : amount);
      }, 0),
    [payments, rate],
  );

  const change = Math.max(0, paidUsd - totals.totalUsd);

  function addProduct(product: Product) {
    if (product.stock <= 0) return;
    setCart((current) => {
      const existing = current.find((line) => line.productId === product.id);
      if (existing) {
        return current.map((line) =>
          line.productId === product.id ? { ...line, qty: Number((line.qty + 1).toFixed(3)) } : line,
        );
      }
      return [
        ...current,
        {
          key: uuid(),
          productId: product.id,
          name: product.name,
          sku: product.sku,
          priceUsd: Number(product.price_usd),
          taxType: product.tax_type,
          qty: 1,
          unit: product.unit,
          discountUsd: 0,
          imageUrl: product.image_url,
          stock: Number(product.stock),
        },
      ];
    });
  }

  function handleSearchKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') return;
    const term = search.trim();
    if (!term) return;
    const normalized = normalizeText(term);
    const exact = products.find((product) => {
      if (product.stock <= 0) return false;
      return [product.barcode, product.sku].some((value) => normalizeText(value ?? '') === normalized);
    });
    const match = exact ?? (filtered.length === 1 ? filtered[0] : null);
    if (!match) return;
    event.preventDefault();
    addProduct(match);
    setSearch('');
  }

  function updateQty(key: string, delta: number) {
    setCart((current) =>
      current
        .map((line) => (line.key === key ? { ...line, qty: Math.max(0, Number((line.qty + delta).toFixed(3))) } : line))
        .filter((line) => line.qty > 0),
    );
  }

  function setQty(key: string, value: string) {
    const parsed = Math.max(0, parseNumber(value));
    setCart((current) => current.map((line) => (line.key === key ? { ...line, qty: parsed } : line)));
  }

  function removeLine(key: string) {
    setCart((current) => current.filter((line) => line.key !== key));
  }

  function openPayments() {
    setError(null);
    if (cart.length === 0) return;
    if (rate <= 0) {
      setError('Debes indicar una tasa de cambio válida antes de cobrar.');
      return;
    }
    const first = newPayment();
    first.amount = totals.totalBs.toFixed(2);
    first.currency = 'VES';
    first.method = 'efectivo_bs';
    setPayments([first]);
    setPayOpen(true);
  }

  function updatePayment(key: string, patch: Partial<PaymentRow>) {
    setPayments((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  function remainingAmount(currency: 'USD' | 'VES', rows: PaymentRow[], excludeKey?: string) {
    const paid = rows.reduce((sum, payment) => {
      if (excludeKey && payment.key === excludeKey) return sum;
      const amount = parseNumber(payment.amount);
      if (amount <= 0) return sum;
      return sum + (payment.currency === 'VES' && rate > 0 ? amount / rate : amount);
    }, 0);
    const remUsd = Math.max(0, totals.totalUsd - paid);
    return currency === 'VES' ? (remUsd * rate).toFixed(2) : remUsd.toFixed(2);
  }

  function setMethod(key: string, method: PaymentMethod) {
    setPayments((current) => {
      const currency = paymentCurrency(method);
      return current.map((row) => {
        if (row.key !== key) return row;
        const amount = parseNumber(row.amount) <= 0 ? remainingAmount(currency, current, key) : row.amount;
        return { ...row, method, currency, reference: '', amount };
      });
    });
  }

  async function confirmSale() {
    if (!tenant) return;
    setError(null);
    if (payments.every((payment) => parseNumber(payment.amount) <= 0)) {
      setError('Agrega al menos un pago.');
      return;
    }

    const payloadPayments = payments
      .filter((payment) => parseNumber(payment.amount) > 0)
      .map((payment) => ({
        method: payment.method,
        currency: payment.currency,
        amount: parseNumber(payment.amount),
        reference: payment.reference || null,
      }));

    setSaving(true);
    const clientUuid = uuid();
    try {
      if (!isOnline()) {
        await persistOffline(payloadPayments);
        return;
      }

      const items = totals.lines.map((line) => ({
        product_id: line.line.productId,
        qty: line.line.qty,
        discount_bs: Number((line.discountBs + line.globalDiscountBs).toFixed(2)),
      }));

      const { data, error: rpcError } = await supabase.rpc('create_sale', {
        p_items: items,
        p_payments: payloadPayments,
        p_rate: rate,
        p_customer_id: customerId || null,
        p_note: note || null,
        p_cashier_name: profile?.full_name ?? '',
        p_client_uuid: clientUuid,
      });
      if (rpcError) throw new Error(translateSaleError(rpcError.message));
      const summary = data as { id: string };
      const { data: fullSale, error: saleError } = await supabase
        .from('sales')
        .select('*, sale_items(*), sale_payments(*)')
        .eq('id', summary.id)
        .single();
      if (saleError) throw saleError;

      setCompleted(fullSale as Sale);
      setPayOpen(false);
      setShowReceipt(true);
      resetSale();
      void queryClient.invalidateQueries({ queryKey: ['products', tenant.id] });
      void queryClient.invalidateQueries({ queryKey: ['sales'] });
      void queryClient.invalidateQueries({ queryKey: ['sales-recent'] });
      void queryClient.invalidateQueries({ queryKey: ['customers', tenant.id] });
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      if (isNetworkError(message)) {
        try {
          await persistOffline(payloadPayments, clientUuid);
          return;
        } catch (offlineError) {
          setError(offlineError instanceof Error ? offlineError.message : 'No se pudo guardar la venta sin internet.');
          return;
        }
      }
      setError(message || 'No se pudo registrar la venta.');
    } finally {
      setSaving(false);
    }
  }

  function resetSale() {
    setCart([]);
    setGlobalDiscount('');
    setCustomerId('');
    setNote('');
    setPayments([newPayment()]);
  }

  async function persistOffline(payloadPayments: Array<{ method: string; currency: 'USD' | 'VES'; amount: number; reference: string | null }>, existingUuid?: string) {
    if (!tenant) throw new Error('Negocio no cargado.');
    if (!invoiceSettings) throw new Error('Falta la configuración de factura en este equipo.');
    const customer = customers.find((item) => item.id === customerId) ?? null;
    const clientUuid = existingUuid ?? uuid();
    const invoiceNumber = existingUuid ? null : await takeInvoiceNumber();
    const localSale = buildLocalSale({
      tenant,
      settings: invoiceSettings,
      lines: cart,
      rate,
      taxRate: tenant.tax_rate ?? 16,
      globalDiscountUsd: parseNumber(globalDiscount),
      customer,
      cashierName: profile?.full_name ?? '',
      note,
      payments: payloadPayments,
      invoiceNumber,
      clientUuid,
    });
    const payload = payloadFromSale(localSale, rate, customerId || null, note || null, profile?.full_name ?? '');
    await queueSale({
      client_uuid: clientUuid,
      payload,
      sale: localSale,
      created_at: localSale.created_at,
      attempts: 0,
      last_error: null,
    });
    await decrementLocalStock(tenant.id, cart);
    setCompleted(localSale);
    setPayOpen(false);
    setShowReceipt(true);
    resetSale();
    void queryClient.invalidateQueries({ queryKey: ['products', tenant.id] });
  }

  const selectedCustomer = customers.find((customer) => customer.id === customerId) ?? null;

  return (
    <>
      <PageHeader
        eyebrow="Punto de venta"
        title="Vender"
        subtitle={tenant ? `${tenant.name} · Tasa ${rate > 0 ? `Bs ${formatRate(rate)}` : 'pendiente'}` : undefined}
        actions={
          <div className="flex items-center gap-2 rounded-xl border px-3 py-1.5" style={{ borderColor: 'var(--line)' }}>
            <span className="text-[10.5px] font-extrabold uppercase tracking-wide" style={{ color: 'var(--muted)' }}>Tasa</span>
            <input
              className="w-24 bg-transparent text-right text-sm font-extrabold tabular outline-none"
              value={rateInput}
              onChange={(event) => setRateInput(event.target.value)}
              inputMode="decimal"
              aria-label="Tasa de cambio"
            />
            <span className="text-[11px]" style={{ color: 'var(--muted)' }}>Bs/$</span>
          </div>
        }
      />

      <div className="pos-grid">
        <div className="min-w-0">
          <Card className="mb-3 p-2.5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: 'var(--muted)' }} />
                <Input className="!pl-9" placeholder="Buscar producto, código o código de barras (Enter para agregar)" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={handleSearchKeyDown} autoFocus />
              </div>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
                {categories.slice(0, 8).map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setCategory(item)}
                    className={cn('shrink-0 rounded-lg border px-3 py-2 text-[12px] font-bold transition-colors')}
                    style={category === item ? { background: 'var(--primary)', borderColor: 'var(--primary)', color: '#fff' } : { borderColor: 'var(--line)', color: 'var(--muted)' }}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          </Card>

          {isLoading ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {Array.from({ length: 12 }).map((_, index) => <div key={index} className="skeleton h-40" />)}
            </div>
          ) : filtered.length === 0 ? (
            <Card>
              <EmptyState icon={<ShoppingBag className="h-6 w-6" />} title="Sin productos" description="Crea productos en la sección Productos para empezar a vender." />
            </Card>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {filtered.map((product) => (
                <button key={product.id} type="button" className="product-tile" onClick={() => addProduct(product)} disabled={product.stock <= 0}>
                  <div className="product-tile__img">
                    {product.image_url ? (
                      <img src={product.image_url} alt="" loading="lazy" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center" style={{ color: 'var(--muted)' }}><PackageIcon /></div>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col p-2.5">
                    <p className="line-clamp-2 text-[12.5px] font-bold leading-snug">{product.name}</p>
                    <div className="mt-auto flex items-end justify-between gap-1 pt-1.5">
                      <div>
                        <p className="text-[13.5px] font-extrabold tabular" style={{ color: 'var(--primary)' }}>{formatBs(Number(product.price_usd) * (rate || 1))}</p>
                        <p className="text-[10.5px] tabular" style={{ color: 'var(--muted)' }}>{formatUsd(product.price_usd)}</p>
                      </div>
                      <span className="badge" style={{ fontSize: 9 }}>{taxTag(product.tax_type)}</span>
                    </div>
                    <p className="mt-1 text-[10px] font-bold" style={{ color: product.stock <= 0 ? 'var(--danger)' : product.stock <= Number(product.min_stock) ? 'var(--warning)' : 'var(--muted)' }}>
                      {product.stock <= 0 ? 'Agotado' : `Stock ${formatQty(product.stock)} ${product.unit}`}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <Card className="pos-cart flex flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b px-3.5 py-2.5" style={{ borderColor: 'var(--line)' }}>
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4" style={{ color: 'var(--primary)' }} />
              <span className="text-[13px] font-extrabold">Carrito</span>
              <Badge variant="primary">{cart.length}</Badge>
            </div>
            {cart.length > 0 ? (
              <button type="button" className="text-[11px] font-bold" style={{ color: 'var(--danger)' }} onClick={() => setCart([])}>Vaciar</button>
            ) : null}
          </div>

          <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-3.5">
            {cart.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-10 text-center">
                <ShoppingCart className="h-8 w-8" style={{ color: 'var(--muted)' }} />
                <p className="text-[12.5px]" style={{ color: 'var(--muted)' }}>Toca un producto para agregarlo.</p>
              </div>
            ) : (
              totals.lines.map(({ line, unitBs, totalBs, discountBs, globalDiscountBs }) => (
                <div key={line.key} className="cart-line">
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-bold">{line.name} <span className="font-extrabold" style={{ color: line.taxType === 'E' ? 'var(--teal)' : 'var(--primary)' }}>{taxTag(line.taxType)}</span></p>
                    <p className="text-[10.5px] tabular" style={{ color: 'var(--muted)' }}>{formatBs(unitBs)} c/u · {formatUsd(line.priceUsd)}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="qty-control">
                      <button type="button" onClick={() => updateQty(line.key, -1)} aria-label="Restar"><Minus className="h-3.5 w-3.5" /></button>
                      <input value={line.qty} onChange={(event) => setQty(line.key, event.target.value)} inputMode="decimal" aria-label={`Cantidad de ${line.name}`} />
                      <button type="button" onClick={() => updateQty(line.key, 1)} aria-label="Sumar"><Plus className="h-3.5 w-3.5" /></button>
                    </div>
                    <button type="button" className="rounded-md p-1" style={{ color: 'var(--danger)' }} onClick={() => removeLine(line.key)} aria-label="Quitar"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                  <div className="col-span-2 flex items-center justify-between">
                    <span className="text-[10.5px]" style={{ color: 'var(--muted)' }}>{formatQty(line.qty)} {line.unit}</span>
                    <span className="text-[13px] font-extrabold tabular">{formatBs(totalBs)}</span>
                  </div>
                  {discountBs + globalDiscountBs > 0 ? (
                    <span className="col-span-2 text-[10.5px]" style={{ color: 'var(--warning)' }}>Descuento aplicado: -{formatBs(discountBs + globalDiscountBs)}</span>
                  ) : null}
                </div>
              ))
            )}
          </div>

          <div className="border-t px-3.5 py-3" style={{ borderColor: 'var(--line)' }}>
            <div className="mb-2 grid grid-cols-2 gap-2">
              <Field label="Cliente">
                <Select value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
                  <option value="">Consumidor final</option>
                  {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}
                </Select>
              </Field>
              <Field label="Descuento global ($)">
                <Input value={globalDiscount} onChange={(event) => setGlobalDiscount(event.target.value)} inputMode="decimal" placeholder="0,00" />
              </Field>
            </div>
            <div className="space-y-0.5">
              <div className="total-row"><span>Subtotal</span><strong>{formatBs(totals.subtotalBs)}</strong></div>
              <div className="total-row"><span>Exento (E)</span><strong>{formatBs(totals.exemptBs)}</strong></div>
              <div className="total-row"><span>Base G {tenant?.tax_rate ?? 16}%</span><strong>{formatBs(totals.taxableBs)}</strong></div>
              <div className="total-row"><span>IVA G {tenant?.tax_rate ?? 16}%</span><strong>{formatBs(totals.taxBs)}</strong></div>
              {totals.discountBs > 0 ? <div className="total-row" style={{ color: 'var(--warning)' }}><span>Descuentos</span><strong>-{formatBs(totals.discountBs)}</strong></div> : null}
              <div className="total-row total-row--grand"><span>Total</span><strong>{formatBs(totals.totalBs)}</strong></div>
              <div className="total-row"><span>Referencia USD</span><strong>{formatUsd(totals.totalUsd)}</strong></div>
            </div>
            <Button className="mt-3 w-full" size="lg" disabled={cart.length === 0} onClick={openPayments} icon={<Calculator className="h-5 w-5" />}>
              Cobrar {cart.length > 0 ? formatBs(totals.totalBs) : ''}
            </Button>
          </div>
        </Card>
      </div>

      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title="Cobrar venta"
        description={`Total a cobrar: ${formatBs(totals.totalBs)} · ${formatUsd(totals.totalUsd)}`}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setPayOpen(false)} disabled={saving}>Cancelar</Button>
            <Button variant="teal" size="lg" loading={saving} onClick={() => void confirmSale()} icon={<Banknote className="h-5 w-5" />}>
              Confirmar y facturar
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {error ? <Notice tone="danger">{error}</Notice> : null}
          {selectedCustomer && Number(selectedCustomer.balance_usd) > 0 ? (
            <Notice tone="warning">Este cliente tiene saldo pendiente de {formatUsd(selectedCustomer.balance_usd)}.</Notice>
          ) : null}

          <div className="rounded-xl border p-3" style={{ borderColor: 'var(--line)', background: 'var(--panel)' }}>
            <div className="flex items-center justify-between text-[13px]">
              <span style={{ color: 'var(--muted)' }}>Total en Bs</span>
              <strong className="text-lg tabular">{formatBs(totals.totalBs)}</strong>
            </div>
            <div className="mt-1 flex items-center justify-between text-[12px]">
              <span style={{ color: 'var(--muted)' }}>Pagado</span>
              <span className="tabular" style={{ color: paidUsd + 0.0001 >= totals.totalUsd ? 'var(--success)' : 'var(--warning)' }}>{formatUsd(paidUsd)}</span>
            </div>
            <div className="flex items-center justify-between text-[12px]">
              <span style={{ color: 'var(--muted)' }}>Cambio</span>
              <span className="tabular" style={{ color: 'var(--teal)' }}>{formatBs(change * rate)}</span>
            </div>
          </div>

          {payments.map((payment, index) => (
            <div key={payment.key} className="rounded-xl border p-3" style={{ borderColor: 'var(--line)' }}>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wide" style={{ color: 'var(--muted)' }}>Pago {index + 1}</span>
                {payments.length > 1 ? (
                  <button type="button" onClick={() => setPayments((current) => current.filter((row) => row.key !== payment.key))} aria-label="Quitar pago"><X className="h-4 w-4" style={{ color: 'var(--danger)' }} /></button>
                ) : null}
              </div>
              <div className="mb-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {PAYMENT_METHODS.map((method) => {
                  const Icon = methodIcon(method.id);
                  return (
                    <button
                      key={method.id}
                      type="button"
                      onClick={() => setMethod(payment.key, method.id)}
                      className="flex items-center gap-1.5 rounded-lg border px-2 py-2 text-left text-[11px] font-bold"
                      style={payment.method === method.id ? { borderColor: 'var(--primary)', background: 'var(--primary-soft)', color: 'var(--primary)' } : { borderColor: 'var(--line)', color: 'var(--muted)' }}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{method.short}</span>
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-[1fr_auto] gap-2">
                <Input
                  value={payment.amount}
                  inputMode="decimal"
                  placeholder={payment.currency === 'USD' ? 'Monto en $' : 'Monto en Bs'}
                  onChange={(event) => updatePayment(payment.key, { amount: event.target.value })}
                />
                <div className="flex items-center rounded-xl border px-2 text-[11px] font-extrabold" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
                  {payment.currency === 'USD' ? 'USD' : 'Bs'}
                </div>
              </div>
              {['pago_movil', 'transferencia', 'tarjeta', 'zelle', 'binance'].includes(payment.method) ? (
                <Input className="mt-2" value={payment.reference} onChange={(event) => updatePayment(payment.key, { reference: event.target.value })} placeholder="Referencia / comprobante (opcional)" />
              ) : null}
              <div className="mt-1.5 flex gap-1.5">
                <button type="button" className="text-[11px] font-bold" style={{ color: 'var(--primary)' }} onClick={() => updatePayment(payment.key, { amount: totals.totalBs.toFixed(2), currency: 'VES' })}>Total Bs</button>
                <span style={{ color: 'var(--line-strong)' }}>·</span>
                <button type="button" className="text-[11px] font-bold" style={{ color: 'var(--primary)' }} onClick={() => updatePayment(payment.key, { amount: totals.totalUsd.toFixed(2), currency: 'USD' })}>Total USD</button>
              </div>
            </div>
          ))}

          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              setPayments((current) => {
                const next = newPayment();
                next.amount = remainingAmount(next.currency, current);
                return [...current, next];
              })
            }
            icon={<Plus className="h-4 w-4" />}
          >
            Agregar otro método de pago
          </Button>

          <Field label="Nota de la venta (opcional)">
            <Input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Ej.: pedido por WhatsApp, entrega a domicilio" />
          </Field>
        </div>
      </Modal>

      {completed && invoiceSettings ? (
        <Modal
          open={showReceipt}
          onClose={() => setShowReceipt(false)}
          title={`Factura ${completed.invoice_code}`}
          description={completed.invoice_code.startsWith('OFF-')
            ? 'Guardada sin internet. Se sincronizará automáticamente al reconectar.'
            : 'Venta registrada correctamente.'}
          size="lg"
          footer={
            <>
              <Button variant="outline" onClick={() => setShowReceipt(false)}>Cerrar</Button>
              <Button variant="outline" onClick={() => shareWhatsApp(completed, tenant!, invoiceSettings)} icon={<Smartphone className="h-4 w-4" />}>WhatsApp</Button>
              <Button onClick={() => printInvoice(completed, invoiceSettings, tenant!)} icon={<Printer className="h-4 w-4" />}>Imprimir</Button>
            </>
          }
        >
          <ReceiptPreview sale={completed} settings={invoiceSettings} tenantId={tenant!} />
        </Modal>
      ) : null}
    </>
  );
}

function ReceiptPreview({ sale, settings, tenantId }: { sale: Sale; settings: InvoiceSettings; tenantId: NonNullable<ReturnType<typeof useAuth>['tenant']> }) {
  const html = useMemo(() => buildInvoiceHTML(sale, settings, tenantId), [sale, settings, tenantId]);
  return <div dangerouslySetInnerHTML={{ __html: html }} />;
}

function shareWhatsApp(sale: Sale, tenant: NonNullable<ReturnType<typeof useAuth>['tenant']>, settings: InvoiceSettings) {
  const text = invoiceWhatsAppText(sale, tenant, settings);
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}

function methodIcon(method: PaymentMethod) {
  switch (method) {
    case 'efectivo_usd':
    case 'efectivo_bs': return Banknote;
    case 'pago_movil': return Smartphone;
    case 'transferencia': return Landmark;
    case 'tarjeta': return CreditCard;
    case 'credito': return Wallet;
    default: return Wallet;
  }
}

function PackageIcon() {
  return <ShoppingBag className="h-8 w-8" />;
}

function translateSaleError(message: string): string {
  if (/tenant_suspended/i.test(message)) return 'El negocio está pausado. No se pueden registrar ventas.';
  if (/rate_required/i.test(message)) return 'Falta la tasa de cambio.';
  if (/empty_cart/i.test(message)) return 'El carrito está vacío.';
  if (/product_not_found/i.test(message)) return 'Un producto del carrito ya no está disponible.';
  if (/not_member/i.test(message)) return 'Tu usuario no pertenece a este negocio.';
  if (/invoice_not_reserved/i.test(message)) return 'El correlativo offline no está reservado. Se reintentará con numeración nueva.';
  return message;
}

function isNetworkError(message: string): boolean {
  return /failed to fetch|networkerror|network error|load failed|fetch failed|offline|timeout|timed out|ERR_NETWORK/i.test(message);
}
