import { useState } from 'react';
import { Building2 } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { slugify } from '@/lib/utils';
import { formatRate } from '@/lib/money';
import { Button, Field, Input, Notice } from '@/components/ui';

export function SetupPage() {
  const { createTenant, signOut, profile } = useAuth();
  const [form, setForm] = useState({ name: '', rif: 'J-', address: '', phone: '', email: '', rate: 36.5 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await createTenant({
        name: form.name,
        slug: `${slugify(form.name)}-${Math.random().toString(36).slice(2, 6)}`,
        rif: form.rif,
        address: form.address,
        phone: form.phone,
        email: form.email,
        initialRate: form.rate,
        seedCatalog: true,
      });
      window.location.hash = '/inicio';
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo crear el negocio.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col justify-center px-4 py-10">
      <div className="mb-6 flex items-center gap-3">
        <img src="/brand/icon.svg" alt="" className="h-12 w-12 rounded-2xl" />
        <div>
          <p className="text-xl font-extrabold tracking-tight">Configura tu negocio</p>
          <p className="text-sm" style={{ color: 'var(--muted)' }}>{profile?.full_name || profile?.email} · estos datos salen en tus facturas</p>
        </div>
      </div>
      <form onSubmit={submit} className="card space-y-4 p-5">
        <Field label="Nombre del negocio" htmlFor="setup-name">
          <Input id="setup-name" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Bodega Doña María" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="RIF" htmlFor="setup-rif"><Input id="setup-rif" value={form.rif} onChange={(event) => setForm({ ...form, rif: event.target.value })} /></Field>
          <Field label="Teléfono" htmlFor="setup-phone"><Input id="setup-phone" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="0414-1234567" /></Field>
        </div>
        <Field label="Dirección" htmlFor="setup-address"><Input id="setup-address" value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Correo del negocio" htmlFor="setup-email"><Input id="setup-email" type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></Field>
          <Field label="Tasa BCV inicial (Bs/USD)" htmlFor="setup-rate" hint="Editable luego en Ajustes.">
            <Input id="setup-rate" type="number" step="0.01" min="0.01" value={form.rate} onChange={(event) => setForm({ ...form, rate: Number(event.target.value) })} />
          </Field>
        </div>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <Button type="submit" size="lg" loading={loading} icon={<Building2 className="h-5 w-5" />}>Crear negocio y entrar</Button>
        <div className="flex items-center justify-between text-[11.5px]" style={{ color: 'var(--muted)' }}>
          <span>Tasa de referencia: Bs {formatRate(form.rate)}</span>
          <button type="button" className="font-bold" style={{ color: 'var(--danger)' }} onClick={() => void signOut()}>Cerrar sesión</button>
        </div>
      </form>
    </div>
  );
}
