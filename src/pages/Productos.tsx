import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Barcode, ImagePlus, Package, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useProducts, useActiveRate } from '@/lib/queries';
import { supabase } from '@/lib/supabase';
import type { Product } from '@/lib/types';
import { formatBs, formatQty, formatUsd, parseNumber, taxTag } from '@/lib/money';
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, Notice, PageHeader, Select } from '@/components/ui';
import { cn, normalizeText, uuid } from '@/lib/utils';

interface CatalogItem {
  file: string;
  name: string;
  category: string;
  image_url: string;
}

interface ProductForm {
  name: string;
  sku: string;
  barcode: string;
  category: string;
  price_usd: string;
  cost_usd: string;
  tax_type: 'G' | 'E';
  unit: string;
  stock: string;
  min_stock: string;
  image_url: string;
  active: boolean;
}

const EMPTY: ProductForm = {
  name: '', sku: '', barcode: '', category: 'Abarrotes', price_usd: '', cost_usd: '',
  tax_type: 'G', unit: 'un', stock: '0', min_stock: '0', image_url: '', active: true,
};

export function ProductosPage() {
  const { tenant } = useAuth();
  const queryClient = useQueryClient();
  const { data: products = [], isLoading } = useProducts(tenant?.id, true);
  const { data: activeRate } = useActiveRate(tenant?.id);
  const rate = Number(activeRate?.rate ?? 0);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Todas');
  const [editing, setEditing] = useState<Product | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<ProductForm>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const categories = useMemo(() => ['Todas', ...Array.from(new Set(products.map((p) => p.category))).sort()], [products]);
  const filtered = useMemo(() => {
    const term = normalizeText(search.trim());
    return products.filter((product) => {
      if (category !== 'Todas' && product.category !== category) return false;
      if (!term) return true;
      return normalizeText(product.name).includes(term) || normalizeText(product.sku ?? '').includes(term) || normalizeText(product.barcode ?? '').includes(term);
    });
  }, [products, search, category]);

  function openNew() {
    setEditing(null);
    setForm(EMPTY);
    setError(null);
    setFormOpen(true);
  }

  function openEdit(product: Product) {
    setEditing(product);
    setForm({
      name: product.name,
      sku: product.sku ?? '',
      barcode: product.barcode ?? '',
      category: product.category,
      price_usd: String(product.price_usd),
      cost_usd: String(product.cost_usd),
      tax_type: product.tax_type,
      unit: product.unit,
      stock: String(product.stock),
      min_stock: String(product.min_stock),
      image_url: product.image_url ?? '',
      active: product.active,
    });
    setError(null);
    setFormOpen(true);
  }

  async function saveProduct(event: React.FormEvent) {
    event.preventDefault();
    if (!tenant) return;
    if (!form.name.trim()) { setError('El nombre es obligatorio.'); return; }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        tenant_id: tenant.id,
        name: form.name.trim(),
        sku: form.sku.trim() || null,
        barcode: form.barcode.trim() || null,
        category: form.category.trim() || 'Abarrotes',
        price_usd: parseNumber(form.price_usd),
        cost_usd: parseNumber(form.cost_usd),
        tax_type: form.tax_type,
        unit: form.unit.trim() || 'un',
        stock: parseNumber(form.stock),
        min_stock: parseNumber(form.min_stock),
        image_url: form.image_url.trim() || null,
        active: form.active,
        updated_at: new Date().toISOString(),
      };
      if (editing) {
        const { error: updateError } = await supabase.from('products').update(payload).eq('id', editing.id);
        if (updateError) throw updateError;
      } else {
        const { error: insertError } = await supabase.from('products').insert({ id: uuid(), ...payload });
        if (insertError) throw insertError;
      }
      await queryClient.invalidateQueries({ queryKey: ['products', tenant.id] });
      setFormOpen(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo guardar el producto.');
    } finally {
      setSaving(false);
    }
  }

  async function deleteProduct() {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const { error: deleteError } = await supabase.from('products').delete().eq('id', deleteTarget.id);
      if (deleteError) throw deleteError;
      await queryClient.invalidateQueries({ queryKey: ['products', tenant?.id] });
      setDeleteTarget(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo eliminar.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Inventario"
        title="Productos"
        subtitle={`${products.length} productos · ${products.filter((p) => p.active).length} activos`}
        actions={<Button onClick={openNew} icon={<Plus className="h-4 w-4" />}>Nuevo producto</Button>}
      />

      <Card className="mb-3 p-2.5">
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: 'var(--muted)' }} />
            <Input className="!pl-9" placeholder="Buscar por nombre, SKU o código de barras…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select className="sm:!w-52" value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((item) => <option key={item} value={item}>{item}</option>)}
          </Select>
        </div>
      </Card>

      {error && !formOpen ? <div className="mb-3"><Notice tone="danger">{error}</Notice></div> : null}

      <Card className="overflow-hidden">
        {isLoading ? (
          <div className="space-y-2 p-4">{Array.from({ length: 6 }).map((_, index) => <div key={index} className="skeleton h-12" />)}</div>
        ) : filtered.length === 0 ? (
          <EmptyState icon={<Package className="h-6 w-6" />} title="Sin productos" description="Agrega tu primer producto o importa tu catálogo." action={<Button onClick={openNew}>Nuevo producto</Button>} />
        ) : (
          <div className="thin-scroll overflow-x-auto">
            <table className="table">
              <thead>
                <tr><th>Producto</th><th>Categoría</th><th>Tipo</th><th className="text-right">Precio Bs</th><th className="text-right">Precio $</th><th className="text-right">Stock</th><th>Estado</th><th /></tr>
              </thead>
              <tbody>
                {filtered.map((product) => (
                  <tr key={product.id}>
                    <td>
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg" style={{ background: 'var(--panel)' }}>
                          {product.image_url ? <img src={product.image_url} alt="" className="h-full w-full object-contain p-0.5" loading="lazy" /> : <Package className="h-4 w-4" style={{ color: 'var(--muted)' }} />}
                        </span>
                        <div className="min-w-0">
                          <p className="max-w-[240px] truncate font-bold">{product.name}</p>
                          <p className="text-[11px]" style={{ color: 'var(--muted)' }}>{product.sku || product.barcode || 'sin código'}</p>
                        </div>
                      </div>
                    </td>
                    <td style={{ color: 'var(--muted)' }}>{product.category}</td>
                    <td><Badge variant={product.tax_type === 'E' ? 'teal' : 'primary'}>{taxTag(product.tax_type)}</Badge></td>
                    <td className="text-right tabular font-bold">{rate > 0 ? formatBs(Number(product.price_usd) * rate) : '—'}</td>
                    <td className="text-right tabular">{formatUsd(product.price_usd)}</td>
                    <td className="text-right tabular" style={{ color: Number(product.stock) <= Number(product.min_stock) ? 'var(--warning)' : undefined }}>{formatQty(product.stock)} {product.unit}</td>
                    <td><Badge variant={product.active ? 'success' : 'default'}>{product.active ? 'Activo' : 'Inactivo'}</Badge></td>
                    <td className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(product)} aria-label="Editar"><Pencil className="h-3.5 w-3.5" /></Button>
                        <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(product)} aria-label="Eliminar"><Trash2 className="h-3.5 w-3.5" style={{ color: 'var(--danger)' }} /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Editar producto' : 'Nuevo producto'}
        description="Los precios se guardan en dólares y se convierten con la tasa del día."
        size="lg"
        footer={<><Button variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>Cancelar</Button><Button onClick={(event) => void saveProduct(event as unknown as React.FormEvent)} loading={saving}>{editing ? 'Guardar cambios' : 'Crear producto'}</Button></>}
      >
        <form onSubmit={saveProduct} className="space-y-3">
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <div className="flex items-center gap-3 rounded-xl border p-3" style={{ borderColor: 'var(--line)' }}>
            <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl" style={{ background: 'var(--panel)' }}>
              {form.image_url ? <img src={form.image_url} alt="" className="h-full w-full object-contain p-1" /> : <ImagePlus className="h-6 w-6" style={{ color: 'var(--muted)' }} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-bold">Imagen del producto</p>
              <p className="text-[11px]" style={{ color: 'var(--muted)' }}>Usa una imagen del catálogo o pega una URL.</p>
              <div className="mt-1.5 flex gap-1.5">
                <Button type="button" variant="outline" size="sm" onClick={() => setPickerOpen(true)}>Elegir del catálogo</Button>
                {form.image_url ? <Button type="button" variant="ghost" size="sm" onClick={() => setForm({ ...form, image_url: '' })}>Quitar</Button> : null}
              </div>
            </div>
          </div>

          <Field label="Nombre" htmlFor="p-name">
            <Input id="p-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Harina P.A.N. 1 kg" />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="SKU / código interno" htmlFor="p-sku"><Input id="p-sku" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="PAN-1KG" /></Field>
            <Field label="Código de barras" htmlFor="p-barcode"><Input id="p-barcode" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} placeholder="7591234567890" /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Categoría" htmlFor="p-category"><Input id="p-category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></Field>
            <Field label="Unidad" htmlFor="p-unit"><Input id="p-unit" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} placeholder="un, kg, paq" /></Field>
            <Field label="Impuesto" htmlFor="p-tax">
              <Select id="p-tax" value={form.tax_type} onChange={(e) => setForm({ ...form, tax_type: e.target.value as 'G' | 'E' })}>
                <option value="G">Gravado (G) · 16%</option>
                <option value="E">Exento (E) · 0%</option>
              </Select>
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Precio de venta ($)" htmlFor="p-price"><Input id="p-price" inputMode="decimal" value={form.price_usd} onChange={(e) => setForm({ ...form, price_usd: e.target.value })} placeholder="1,20" /></Field>
            <Field label="Costo ($)" htmlFor="p-cost"><Input id="p-cost" inputMode="decimal" value={form.cost_usd} onChange={(e) => setForm({ ...form, cost_usd: e.target.value })} placeholder="0,95" /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Stock actual" htmlFor="p-stock"><Input id="p-stock" inputMode="decimal" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} /></Field>
            <Field label="Stock mínimo" htmlFor="p-min"><Input id="p-min" inputMode="decimal" value={form.min_stock} onChange={(e) => setForm({ ...form, min_stock: e.target.value })} /></Field>
          </div>
          <label className="flex items-center gap-2 text-[13px] font-bold">
            <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} className="h-4 w-4 accent-blue-500" />
            Producto activo (visible en el POS)
          </label>
          <Field label="URL de imagen" htmlFor="p-image"><Input id="p-image" value={form.image_url} onChange={(e) => setForm({ ...form, image_url: e.target.value })} placeholder="/catalogo/archivo.webp o https://…" /></Field>
        </form>
      </Modal>

      <ImagePicker open={pickerOpen} onClose={() => setPickerOpen(false)} onPick={(url) => { setForm((current) => ({ ...current, image_url: url })); setPickerOpen(false); }} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void deleteProduct()}
        loading={saving}
        title="Eliminar producto"
        message={`¿Seguro que deseas eliminar "${deleteTarget?.name}"? Las ventas anteriores conservan su nombre y precio.`}
        confirmLabel="Eliminar"
      />
    </>
  );
}

function ImagePicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (url: string) => void }) {
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || catalog.length) return;
    setLoading(true);
    fetch('/catalogo/catalog.json')
      .then((response) => response.json())
      .then((data: CatalogItem[]) => setCatalog(data))
      .catch(() => setCatalog([]))
      .finally(() => setLoading(false));
  }, [open, catalog.length]);

  const filtered = useMemo(() => {
    const term = normalizeText(search.trim());
    if (!term) return catalog.slice(0, 120);
    return catalog.filter((item) => normalizeText(item.name).includes(term)).slice(0, 120);
  }, [catalog, search]);

  return (
    <Modal open={open} onClose={onClose} title="Catálogo de imágenes" description={`${catalog.length} imágenes disponibles. Toca una para asignarla.`} size="xl">
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: 'var(--muted)' }} />
        <Input className="!pl-9" placeholder="Buscar imagen por nombre…" value={search} onChange={(event) => setSearch(event.target.value)} />
      </div>
      {loading ? (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{Array.from({ length: 15 }).map((_, index) => <div key={index} className="skeleton aspect-square" />)}</div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={<Barcode className="h-6 w-6" />} title="Catálogo no disponible" description="Coloca las imágenes en /public/catalogo o usa una URL manual." />
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {filtered.map((item) => (
            <button key={item.file} type="button" onClick={() => onPick(item.image_url)} className={cn('overflow-hidden rounded-xl border p-1.5 text-left transition-colors hover:bg-white/5')} style={{ borderColor: 'var(--line)' }}>
              <img src={item.image_url} alt={item.name} className="aspect-square w-full rounded-lg object-contain" loading="lazy" />
              <p className="mt-1 line-clamp-2 text-[10px] font-semibold leading-tight">{item.name}</p>
            </button>
          ))}
        </div>
      )}
    </Modal>
  );
}
