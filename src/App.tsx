import { useEffect } from 'react';
import { useAuth } from '@/lib/auth';
import { useRoute } from '@/lib/router';
import { AppShell } from '@/components/AppShell';
import { LoginPage } from '@/pages/Login';
import { SetupPage } from '@/pages/Setup';
import { InicioPage } from '@/pages/Inicio';
import { POSPage } from '@/pages/POS';
import { ProductosPage } from '@/pages/Productos';
import { ClientesPage } from '@/pages/Clientes';
import { FacturasPage } from '@/pages/Facturas';
import { CajaPage } from '@/pages/Caja';
import { ReportesPage } from '@/pages/Reportes';
import { AjustesPage } from '@/pages/Ajustes';
import { SuperAdminPage } from '@/pages/SuperAdmin';

function Splash() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4">
      <img src="/brand/icon.svg" alt="ThanPos" className="h-16 w-16 animate-pulse rounded-2xl" />
      <div className="text-center">
        <p className="text-lg font-extrabold tracking-tight">ThanPos <span style={{ color: 'var(--teal)' }}>Cloud</span></p>
        <p className="text-[12px]" style={{ color: 'var(--muted)' }}>Preparando tu punto de venta…</p>
      </div>
    </div>
  );
}

function CurrentPage() {
  const route = useRoute();
  switch (route) {
    case '/pos': return <POSPage />;
    case '/productos': return <ProductosPage />;
    case '/clientes': return <ClientesPage />;
    case '/facturas': return <FacturasPage />;
    case '/caja': return <CajaPage />;
    case '/reportes': return <ReportesPage />;
    case '/ajustes': return <AjustesPage />;
    case '/superadmin': return <SuperAdminPage />;
    case '/inicio':
    default: return <InicioPage />;
  }
}

export function App() {
  const { loading, session, tenant, isSuperadmin } = useAuth();

  useEffect(() => {
    if (!window.location.hash) window.location.hash = '/inicio';
  }, []);

  if (loading) return <Splash />;
  if (!session) return <LoginPage />;
  if (!tenant) {
    if (isSuperadmin) {
      return <AppShell><SuperAdminPage /></AppShell>;
    }
    return <SetupPage />;
  }
  return <AppShell><CurrentPage /></AppShell>;
}
