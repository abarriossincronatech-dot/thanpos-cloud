import { useState } from 'react';
import { ArrowRight, Building2, CheckCircle2, KeyRound, LogIn, Mail, ShieldCheck, Store, UserPlus } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { Button, Field, Input, Notice } from '@/components/ui';
import { slugify } from '@/lib/utils';
import { formatRate } from '@/lib/money';

type Mode = 'login' | 'register';

export function LoginPage() {
  const { signIn, signUp, createTenant } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [needsTenant, setNeedsTenant] = useState(false);

  const [business, setBusiness] = useState({
    name: '',
    rif: 'J-',
    address: '',
    phone: '',
    email: '',
    rate: 36.5,
  });

  async function handleAuth(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        await signIn(email, password);
      } else {
        const result = await signUp(email, password, fullName || email.split('@')[0]);
        if (result.needsConfirmation) {
          setNotice('Cuenta creada. Revisa tu correo para confirmar y luego inicia sesión.');
          setMode('login');
        } else {
          setNeedsTenant(true);
        }
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo completar la operación.');
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateTenant(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await createTenant({
        name: business.name,
        slug: `${slugify(business.name)}-${Math.random().toString(36).slice(2, 6)}`,
        rif: business.rif,
        address: business.address,
        phone: business.phone,
        email: business.email || email,
        initialRate: business.rate,
        seedCatalog: true,
      });
      window.location.hash = '/inicio';
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo crear el negocio.');
    } finally {
      setLoading(false);
    }
  }

  if (needsTenant) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col justify-center px-4 py-10">
        <div className="mb-6 flex items-center gap-3">
          <img src="/brand/icon.svg" alt="" className="h-12 w-12 rounded-2xl" />
          <div>
            <p className="text-xl font-extrabold tracking-tight">Crea tu negocio</p>
            <p className="text-sm" style={{ color: 'var(--muted)' }}>Estos datos salen impresos en tus facturas.</p>
          </div>
        </div>
        <form onSubmit={handleCreateTenant} className="card space-y-4 p-5">
          <Field label="Nombre del negocio" htmlFor="biz-name">
            <Input id="biz-name" required value={business.name} onChange={(e) => setBusiness({ ...business, name: e.target.value })} placeholder="Bodega Doña María" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="RIF" htmlFor="biz-rif">
              <Input id="biz-rif" value={business.rif} onChange={(e) => setBusiness({ ...business, rif: e.target.value })} placeholder="J-12345678-9" />
            </Field>
            <Field label="Teléfono" htmlFor="biz-phone">
              <Input id="biz-phone" value={business.phone} onChange={(e) => setBusiness({ ...business, phone: e.target.value })} placeholder="0414-1234567" />
            </Field>
          </div>
          <Field label="Dirección" htmlFor="biz-address">
            <Input id="biz-address" value={business.address} onChange={(e) => setBusiness({ ...business, address: e.target.value })} placeholder="Av. Principal, local 4, Caracas" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Correo del negocio" htmlFor="biz-email">
              <Input id="biz-email" type="email" value={business.email} onChange={(e) => setBusiness({ ...business, email: e.target.value })} placeholder="negocio@correo.com" />
            </Field>
            <Field label="Tasa BCV inicial (Bs/USD)" htmlFor="biz-rate" hint="Puedes cambiarla luego en Ajustes.">
              <Input id="biz-rate" type="number" step="0.01" min="0.01" value={business.rate} onChange={(e) => setBusiness({ ...business, rate: Number(e.target.value) })} />
            </Field>
          </div>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Button type="submit" size="lg" loading={loading} icon={<Building2 className="h-5 w-5" />}>Crear negocio y entrar</Button>
          <p className="text-center text-[12px]" style={{ color: 'var(--muted)' }}>
            Se crearán 12 productos de ejemplo. Podrás editarlos o importar tu catálogo.
          </p>
        </form>
      </div>
    );
  }

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_minmax(0,1fr)]">
      <section className="relative hidden flex-col justify-between overflow-hidden p-10 lg:flex" style={{ background: 'linear-gradient(150deg, #071022 0%, #0b1c38 55%, #0c2a38 100%)' }}>
        <div className="relative z-10 flex items-center gap-3">
          <img src="/brand/icon.svg" alt="ThanPos" className="h-12 w-12 rounded-2xl" />
          <div>
            <p className="text-xl font-extrabold tracking-tight text-white">ThanPos <span style={{ color: 'var(--teal)' }}>Cloud</span></p>
            <p className="text-[12px]" style={{ color: 'var(--muted)' }}>Punto de venta en la nube</p>
          </div>
        </div>
        <div className="relative z-10 max-w-md">
          <h1 className="text-[2.6rem] font-extrabold leading-[1.04] tracking-tight text-white">
            Ventas claras,<br />negocio tranquilo.
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed" style={{ color: 'var(--muted)' }}>
            Cobra en bolívares y divisas, imprime tu factura fiscal con IVA y exento, y lleva el control desde tu PC o teléfono.
          </p>
          <ul className="mt-7 space-y-3">
            {[
              'Multimoneda con tasa BCV y redondeo exacto',
              'Factura en Bs con (G) e (E), 58 mm, 80 mm o carta',
              'Pagos mixtos, cambio, fiado y caja diaria',
              'Reportes contables y Excel con tu marca',
              'Sincronización en tiempo real entre equipos',
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-[13.5px] text-white/85">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--teal)' }} />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative z-10 text-[11.5px]" style={{ color: 'var(--muted)' }}>
          Hecho para bodegas y comercios de Venezuela · ThanPos Cloud
        </p>
      </section>

      <section className="flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <img src="/brand/icon.svg" alt="" className="h-11 w-11 rounded-xl" />
            <p className="text-lg font-extrabold">ThanPos <span style={{ color: 'var(--teal)' }}>Cloud</span></p>
          </div>
          <h2 className="text-2xl font-extrabold tracking-tight">{mode === 'login' ? 'Entra a tu negocio' : 'Crea tu cuenta'}</h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--muted)' }}>
            {mode === 'login' ? 'Usa el correo y la contraseña de tu negocio.' : 'Primero creas el acceso; luego configuras tu bodega.'}
          </p>

          <div className="mt-5 flex rounded-xl border p-1" style={{ borderColor: 'var(--line)', background: 'var(--panel)' }}>
            {(['login', 'register'] as Mode[]).map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => { setMode(value); setError(null); setNotice(null); }}
                className="flex min-h-9 flex-1 items-center justify-center gap-2 rounded-lg text-[13px] font-bold"
                style={mode === value ? { background: 'var(--primary)', color: '#fff' } : { color: 'var(--muted)' }}
              >
                {value === 'login' ? <LogIn className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
                {value === 'login' ? 'Iniciar sesión' : 'Registrarme'}
              </button>
            ))}
          </div>

          <form onSubmit={handleAuth} className="mt-5 space-y-4">
            {mode === 'register' ? (
              <Field label="Nombre completo" htmlFor="full-name">
                <Input id="full-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="María Pérez" autoComplete="name" />
              </Field>
            ) : null}
            <Field label="Correo electrónico" htmlFor="auth-email">
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: 'var(--muted)' }} />
                <Input id="auth-email" type="email" required autoComplete="email" className="!pl-9" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="tucorreo@negocio.com" />
              </div>
            </Field>
            <Field label="Contraseña" htmlFor="auth-password" hint={mode === 'register' ? 'Mínimo 6 caracteres.' : undefined}>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" style={{ color: 'var(--muted)' }} />
                <Input id="auth-password" type="password" required minLength={6} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} className="!pl-9" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
              </div>
            </Field>
            {error ? <Notice tone="danger">{error}</Notice> : null}
            {notice ? <Notice tone="success">{notice}</Notice> : null}
            <Button type="submit" size="lg" loading={loading} className="w-full" icon={mode === 'login' ? <ArrowRight className="h-5 w-5" /> : <UserPlus className="h-5 w-5" />}>
              {mode === 'login' ? 'Entrar' : 'Crear cuenta'}
            </Button>
          </form>

          <div className="mt-6 grid gap-2 text-[12px]" style={{ color: 'var(--muted)' }}>
            <p className="flex items-center gap-2"><Store className="h-3.5 w-3.5" /> Cada negocio tiene sus propios productos, ventas y equipos.</p>
            <p className="flex items-center gap-2"><ShieldCheck className="h-3.5 w-3.5" /> Tus datos están protegidos y separados por negocio.</p>
          </div>
          <p className="mt-6 text-center text-[11px]" style={{ color: 'var(--muted)' }}>
            Tasa de referencia: Bs {formatRate(36.5)} · Confirma la tasa oficial en Ajustes
          </p>
        </div>
      </section>
    </div>
  );
}
