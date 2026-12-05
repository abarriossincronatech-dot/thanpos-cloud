import { useEffect, useState } from 'react';

export type RoutePath =
  | '/inicio'
  | '/pos'
  | '/productos'
  | '/clientes'
  | '/facturas'
  | '/caja'
  | '/reportes'
  | '/ajustes'
  | '/superadmin';

const ROUTES: RoutePath[] = ['/inicio', '/pos', '/productos', '/clientes', '/facturas', '/caja', '/reportes', '/ajustes', '/superadmin'];

function currentRoute(): RoutePath {
  const hash = window.location.hash.replace(/^#/, '');
  return (ROUTES.includes(hash as RoutePath) ? hash : '/inicio') as RoutePath;
}

export function navigate(path: RoutePath) {
  if (window.location.hash !== `#${path}`) window.location.hash = path;
  else window.dispatchEvent(new HashChangeEvent('hashchange'));
}

export function useRoute(): RoutePath {
  const [route, setRoute] = useState<RoutePath>(currentRoute);
  useEffect(() => {
    const onChange = () => setRoute(currentRoute());
    window.addEventListener('hashchange', onChange);
    if (!window.location.hash) window.location.hash = '/inicio';
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
