import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  BarChart3,
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  CloudOff,
  FileText,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Moon,
  Package,
  ReceiptText,
  RefreshCw,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sun,
  TrendingUp,
  Users,
  Wallet,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useActiveRate } from '@/lib/queries';
import { navigate, useRoute, type RoutePath } from '@/lib/router';
import { useSyncStatus } from '@/lib/sync';
import { applyBrandColor, useTheme } from '@/lib/theme';
import { cn, elapsed, initials } from '@/lib/utils';
import { formatRate } from '@/lib/money';
import { Badge, Button } from '@/components/ui';
import { usePwaUpdate } from '@/lib/pwa';

interface NavItem {
  path: RoutePath;
  label: string;
  icon: typeof LayoutDashboard;
  group: 'Operación' | 'Negocio' | 'Sistema';
}

const NAV: NavItem[] = [
  { path: '/inicio', label: 'Inicio', icon: LayoutDashboard, group: 'Operación' },
  { path: '/pos', label: 'Vender', icon: ShoppingCart, group: 'Operación' },
  { path: '/productos', label: 'Productos', icon: Package, group: 'Operación' },
  { path: '/clientes', label: 'Clientes', icon: Users, group: 'Operación' },
  { path: '/facturas', label: 'Facturas', icon: ReceiptText, group: 'Operación' },
  { path: '/caja', label: 'Caja', icon: Wallet, group: 'Operación' },
  { path: '/reportes', label: 'Reportes', icon: BarChart3, group: 'Negocio' },
  { path: '/ajustes', label: 'Ajustes', icon: Settings, group: 'Negocio' },
  { path: '/superadmin', label: 'Super Admin', icon: ShieldCheck, group: 'Sistema' },
];

const GROUP_ORDER: Array<NavItem['group']> = ['Operación', 'Negocio', 'Sistema'];

function Brand({ tenantName, compact = false }: { tenantName?: string; compact?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl shadow-lg" style={{ background: 'linear-gradient(135deg, var(--primary), var(--teal))' }} aria-hidden="true">
        <img src="/brand/mark.svg" alt="" className="h-7 w-7" />
      </span>
      {!compact ? (
        <div className="min-w-0">
          <p className="truncate text-[15px] font-extrabold leading-tight tracking-tight">ThanPos <span style={{ color: 'var(--teal)' }}>Cloud</span></p>
          <p className="truncate text-[11px] font-semibold" style={{ color: 'var(--muted)' }}>{tenantName || 'Ventas claras'}</p>
        </div>
      ) : null}
    </div>
  );
}

function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate?: () => void }) {
  const route = useRoute();
  return (
    <nav aria-label="Navegación principal" className="flex flex-col gap-1">
      {GROUP_ORDER.map((group) => {
        const groupItems = items.filter((item) => item.group === group);
        if (!groupItems.length) return null;
        return (
          <div key={group} className="mb-2">
            <p className="px-3 pb-1 pt-3 text-[9.5px] font-extrabold uppercase tracking-[0.18em]" style={{ color: 'var(--muted)' }}>{group}</p>
            {groupItems.map(({ path, label, icon: Icon }) => {
              const active = route === path;
              return (
                <button
                  key={path}
                  type="button"
                  onClick={() => { navigate(path); onNavigate?.(); }}
                  aria-current={active ? 'page' : undefined}
                  className="nav-item"
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                  <span className="truncate">{label}</span>
                  {active ? <ChevronRight className="ml-auto h-4 w-4" aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}

function RatePill() {
  const { tenant } = useAuth();
  const { data: rate, isLoading } = useActiveRate(tenant?.id);
  if (isLoading) return <div className="skeleton h-8 w-40 rounded-full" />;
  if (!rate) {
    return (
      <span className="flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12px] font-bold" style={{ borderColor: 'var(--warning)', color: 'var(--warning)' }}>
        <TrendingUp className="h-3.5 w-3.5" /> Tasa pendiente
      </span>
    );
  }
  return (
    <span className="flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12px] font-bold" style={{ borderColor: 'var(--line-strong)', background: 'var(--panel)' }} title={`${rate.source} · ${elapsed(rate.created_at)}`}>
      <TrendingUp className="h-3.5 w-3.5" style={{ color: 'var(--teal)' }} />
      <span className="hidden sm:inline" style={{ color: 'var(--muted)' }}>BCV</span>
      <span className="tabular">Bs {formatRate(rate.rate)} / $</span>
    </span>
  );
}

export function BlockedScreen({ reason }: { reason: 'suspended' | 'past_due' | 'device_limit' }) {
  const { tenant, signOut, isSuperadmin } = useAuth();
  const title = reason === 'device_limit' ? 'Límite de equipos alcanzado' : reason === 'past_due' ? 'Pago pendiente' : 'Cuenta pausada';
  const message = reason === 'device_limit'
    ? `Este negocio alcanzó el límite de ${tenant?.device_limit ?? 3} equipos conectados. El administrador puede liberar un equipo desde el panel de dispositivos.`
    : reason === 'past_due'
      ? 'La suscripción de este negocio tiene un pago pendiente. Puedes consultar la información, pero las ventas y escrituras están bloqueadas hasta regularizar el pago.'
      : 'La operación de este negocio está suspendida por falta de pago. Las ventas y escrituras en la base de datos están bloqueadas en tiempo real.';
  return (
    <div className="flex min-h-dvh items-center justify-center p-5">
      <div className="glass w-full max-w-lg rounded-3xl p-8 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }}>
          {reason === 'device_limit' ? <ShieldCheck className="h-8 w-8" /> : <Lock className="h-8 w-8" />}
        </div>
        <p className="text-[11px] font-extrabold uppercase tracking-[0.18em]" style={{ color: 'var(--danger)' }}>{tenant?.name || 'ThanPos'}</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">{title}</h1>
        <p className="mt-3 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>{message}</p>
        {tenant?.status === 'past_due' ? null : (
          <div className="mt-4 rounded-xl border px-3 py-2 text-[12px]" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
            Estado del negocio: <strong style={{ color: 'var(--danger)' }}>{tenant?.status === 'suspended' ? 'Suspendido' : 'Bloqueado'}</strong>
          </div>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button variant="outline" onClick={() => void signOut()} icon={<LogOut className="h-4 w-4" />}>Cerrar sesión</Button>
          {isSuperadmin ? <Button onClick={() => navigate('/superadmin')}>Ir a Super Admin</Button> : null}
          {reason === 'device_limit' ? <Button variant="outline" onClick={() => window.location.reload()}>Reintentar</Button> : null}
        </div>
        <p className="mt-6 text-[11px]" style={{ color: 'var(--muted)' }}>ThanPos Cloud · Control de acceso en tiempo real</p>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { session, profile, tenant, isSuperadmin, signOut, blockedReason } = useAuth();
  const { theme, toggle } = useTheme();
  const { online, pending, syncing, sync } = useSyncStatus();
  const { hasUpdate, applyUpdate } = usePwaUpdate();
  const [mobileNav, setMobileNav] = useState(false);
  const route = useRoute();

  useEffect(() => {
    applyBrandColor(tenant?.theme_color);
  }, [tenant?.theme_color]);

  useEffect(() => {
    setMobileNav(false);
  }, [route]);

  const items = useMemo(
    () => NAV.filter((item) => item.path !== '/superadmin' || isSuperadmin),
    [isSuperadmin],
  );

  if (blockedReason && blockedReason !== 'past_due') return <BlockedScreen reason={blockedReason} />;

  const activeLabel = items.find((item) => item.path === route)?.label ?? 'Inicio';

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[252px_minmax(0,1fr)]">
      <aside className="no-print sticky top-0 hidden h-dvh flex-col border-r px-3 py-4 lg:flex" style={{ borderColor: 'var(--line)', background: 'color-mix(in srgb, var(--surface) 88%, transparent)', backdropFilter: 'blur(18px)' }}>
        <div className="px-2 pb-4 pt-1"><Brand tenantName={tenant?.name} /></div>
        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto"><NavList items={items} /></div>
        <div className="mt-3 border-t pt-3" style={{ borderColor: 'var(--line)' }}>
          {tenant ? (
            <div className="mb-2 flex items-center gap-2 rounded-xl px-2 py-1.5" title={tenant.status}>
              <span className={cn('h-2 w-2 rounded-full', tenant.status === 'active' ? 'bg-emerald-400' : 'bg-amber-400')} />
              <span className="truncate text-[11px] font-bold" style={{ color: 'var(--muted)' }}>{tenant.plan} · {tenant.status === 'active' ? 'Activo' : tenant.status === 'past_due' ? 'Pago pendiente' : 'Suspendido'}</span>
            </div>
          ) : null}
          <div className="flex items-center gap-2 rounded-xl p-2" style={{ background: 'var(--panel)' }}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-extrabold" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>{initials(profile?.full_name || session?.user.email || 'U')}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] font-bold">{profile?.full_name || session?.user.email}</p>
              <p className="truncate text-[10.5px]" style={{ color: 'var(--muted)' }}>{isSuperadmin ? 'Super Administrador' : profile?.email}</p>
            </div>
            <button type="button" className="btn btn-ghost btn-icon !h-8 !w-8 !min-h-0" onClick={() => void signOut()} aria-label="Cerrar sesión"><LogOut className="h-4 w-4" /></button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="no-print sticky top-0 z-30 border-b" style={{ borderColor: 'var(--line)', background: 'color-mix(in srgb, var(--surface) 86%, transparent)', backdropFilter: 'blur(20px)' }}>
          <div className="mx-auto flex w-full max-w-[1680px] items-center gap-2 px-3 py-2.5 sm:px-5">
            <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setMobileNav(true)} aria-label="Abrir menú"><Menu className="h-5 w-5" /></Button>
            <div className="lg:hidden"><Brand compact /></div>
            <div className="hidden min-w-0 flex-1 items-center gap-3 lg:flex">
              <span className="text-[13px] font-bold" style={{ color: 'var(--muted)' }}>ThanPos</span>
              <ChevronRight className="h-3.5 w-3.5" style={{ color: 'var(--muted)' }} />
              <span className="text-[13px] font-extrabold">{activeLabel}</span>
            </div>
            <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
              <RatePill />
              {hasUpdate ? (
                <button
                  type="button"
                  onClick={applyUpdate}
                  className="flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-bold"
                  style={{ borderColor: 'color-mix(in srgb, var(--primary) 40%, transparent)', background: 'var(--primary-soft)', color: 'var(--primary)' }}
                  title="Hay una nueva versión disponible"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Actualizar
                </button>
              ) : null}
              {pending > 0 ? (
                <button
                  type="button"
                  onClick={() => void sync()}
                  className="flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-bold"
                  style={{ borderColor: 'color-mix(in srgb, var(--warning) 40%, transparent)', background: 'var(--warning-soft)', color: 'var(--warning)' }}
                  title="Sincronizar ventas pendientes"
                >
                  <RefreshCw className={syncing ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} />
                  {pending} pendiente{pending === 1 ? '' : 's'}
                </button>
              ) : null}
              <span className="hidden items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-bold sm:flex" style={{ borderColor: online ? 'color-mix(in srgb, var(--success) 30%, transparent)' : 'color-mix(in srgb, var(--danger) 35%, transparent)', color: online ? 'var(--success)' : 'var(--danger)' }}>
                {online ? <CheckCircle2 className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                {online ? 'En línea' : 'Sin conexión'}
              </span>
              <Button variant="ghost" size="icon" onClick={toggle} aria-label={theme === 'light' ? 'Activar tema oscuro' : 'Activar tema claro'}>
                {theme === 'light' ? <Moon className="h-5 w-5" /> : <Sun className="h-5 w-5" />}
              </Button>
              <button type="button" className="hidden items-center gap-2 rounded-full border px-2 py-1 text-left sm:flex" style={{ borderColor: 'var(--line)' }} onClick={() => navigate('/ajustes')}>
                <span className="flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-extrabold" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>{initials(profile?.full_name || 'U')}</span>
                <span className="max-w-[120px] truncate text-[11.5px] font-bold">{profile?.full_name || 'Mi cuenta'}</span>
              </button>
            </div>
          </div>
        </header>

        {!online ? (
          <div className="no-print flex items-center justify-center gap-2 border-b px-4 py-2 text-center text-[12px] font-bold" style={{ borderColor: 'color-mix(in srgb, var(--danger) 30%, transparent)', background: 'var(--danger-soft)', color: 'var(--danger)' }}>
            <CloudOff className="h-4 w-4 shrink-0" />
            Modo sin conexión: puedes seguir vendiendo. Las ventas se guardan en este equipo
            {pending > 0 ? ` y se enviarán al reconectar (${pending} pendiente${pending === 1 ? '' : 's'}).` : ' y se enviarán al reconectar.'}
          </div>
        ) : null}

        {tenant?.status === 'past_due' ? (
          <div className="no-print border-b px-4 py-2 text-center text-[12px] font-bold" style={{ borderColor: 'color-mix(in srgb, var(--warning) 35%, transparent)', background: 'var(--warning-soft)', color: 'var(--warning)' }}>
            Pago pendiente: las ventas y escrituras están bloqueadas hasta reactivar la cuenta. Tus reportes siguen disponibles.
          </div>
        ) : null}

        <main id="contenido" className="mx-auto w-full max-w-[1680px] min-w-0 flex-1 px-3 pb-24 pt-4 sm:px-5 sm:pt-6 lg:pb-8">
          {children}
        </main>

        <nav className="no-print fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 border-t px-1 pb-[max(6px,env(safe-area-inset-bottom))] pt-1.5 lg:hidden" style={{ borderColor: 'var(--line)', background: 'color-mix(in srgb, var(--surface) 94%, transparent)', backdropFilter: 'blur(20px)' }}>
          {[
            { path: '/inicio' as RoutePath, label: 'Inicio', icon: LayoutDashboard },
            { path: '/pos' as RoutePath, label: 'Vender', icon: ShoppingCart },
            { path: '/productos' as RoutePath, label: 'Productos', icon: Package },
            { path: '/facturas' as RoutePath, label: 'Facturas', icon: FileText },
          ].map(({ path, label, icon: Icon }) => (
            <button key={path} type="button" onClick={() => navigate(path)} className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-bold" style={{ color: route === path ? 'var(--primary)' : 'var(--muted)' }}>
              <Icon className="h-[19px] w-[19px]" />
              {label}
            </button>
          ))}
          <button type="button" onClick={() => setMobileNav(true)} className="flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-bold" style={{ color: 'var(--muted)' }}>
            <Menu className="h-[19px] w-[19px]" />
            Más
          </button>
        </nav>
      </div>

      {mobileNav ? (
        <div className="fixed inset-0 z-[70] lg:hidden">
          <button type="button" className="absolute inset-0" style={{ background: 'rgba(2,7,17,.72)' }} aria-label="Cerrar menú" onClick={() => setMobileNav(false)} />
          <div className="animate-in absolute bottom-0 left-0 right-0 max-h-[92dvh] overflow-y-auto rounded-t-3xl border p-4" style={{ background: 'var(--surface)', borderColor: 'var(--line-strong)' }}>
            <div className="mb-3 flex items-center justify-between">
              <Brand tenantName={tenant?.name} />
              <Button variant="ghost" size="icon" onClick={() => setMobileNav(false)} aria-label="Cerrar"><X className="h-5 w-5" /></Button>
            </div>
            <NavList items={items} onNavigate={() => setMobileNav(false)} />
            <div className="mt-4 flex items-center justify-between border-t pt-3" style={{ borderColor: 'var(--line)' }}>
              <div className="flex items-center gap-2">
                <CircleDollarSign className="h-4 w-4" style={{ color: 'var(--teal)' }} />
                <span className="text-[11px]" style={{ color: 'var(--muted)' }}>{tenant?.name || 'ThanPos Cloud'}</span>
              </div>
              <Button variant="outline" size="sm" onClick={() => void signOut()} icon={<LogOut className="h-4 w-4" />}>Salir</Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
