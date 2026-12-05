import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { cacheProfile, readProfile, isOnline } from './offline';
import type { InvoiceSettings, Membership, Tenant, UserProfile } from './types';
import { browserInfo, deviceLabel } from './utils';

interface TenantBootstrapInput {
  name: string;
  slug: string;
  rif: string;
  address: string;
  phone: string;
  email: string;
  initialRate: number;
  seedCatalog: boolean;
}

interface AuthContextValue {
  loading: boolean;
  session: Session | null;
  profile: UserProfile | null;
  membership: Membership | null;
  tenant: Tenant | null;
  invoiceSettings: InvoiceSettings | null;
  isSuperadmin: boolean;
  blockedReason: 'suspended' | 'past_due' | 'device_limit' | null;
  deviceId: string | null;
  refresh: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
  createTenant: (input: TenantBootstrapInput) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readDeviceKey(tenantId: string) {
  return `thanpos-device:${tenantId}`;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [invoiceSettings, setInvoiceSettings] = useState<InvoiceSettings | null>(null);
  const [blockedReason, setBlockedReason] = useState<AuthContextValue['blockedReason']>(null);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const heartbeatRef = useRef<number | null>(null);

  const load = useCallback(async (activeSession: Session | null) => {
    if (!activeSession?.user) {
      setProfile(null);
      setMembership(null);
      setTenant(null);
      setInvoiceSettings(null);
      setBlockedReason(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    const userId = activeSession.user.id;
    const fallbackEmail = activeSession.user.email ?? '';
    let currentProfile: UserProfile | null = null;
    let member: (Membership & { tenants: Tenant | null }) | null = null;

    try {
      const [profileResult, membersResult] = await Promise.all([
        supabase.from('users').select('*').eq('id', userId).maybeSingle(),
        supabase
          .from('tenant_members')
          .select('tenant_id,user_id,role,active,tenants(*)')
          .eq('user_id', userId)
          .eq('active', true)
          .order('created_at', { ascending: true })
          .limit(1),
      ]);
      if (profileResult.error) throw profileResult.error;
      if (membersResult.error) throw membersResult.error;

      currentProfile = profileResult.data as UserProfile | null;
      member = (membersResult.data?.[0] as unknown as (Membership & { tenants: Tenant | null }) | undefined) ?? null;

      if (!currentProfile) {
        const { data: created } = await supabase
          .from('users')
          .insert({ id: userId, email: fallbackEmail, full_name: fallbackEmail.split('@')[0] ?? 'Usuario' })
          .select('*')
          .maybeSingle();
        currentProfile = (created as UserProfile | null) ?? {
          id: userId,
          email: fallbackEmail,
          full_name: fallbackEmail.split('@')[0] ?? 'Usuario',
          is_superadmin: false,
        };
      }
      if (currentProfile) await cacheProfile(`profile:${userId}`, currentProfile);
      if (member && member.tenants) {
        await cacheProfile(`membership:${userId}`, {
          tenant_id: member.tenant_id,
          user_id: member.user_id,
          role: member.role,
          active: member.active,
          tenant: member.tenants,
        } satisfies Membership);
      }
    } catch {
      // Sin internet: usar la última sesión guardada en el equipo.
      currentProfile = await readProfile<UserProfile>(`profile:${userId}`);
      const cachedMembership = await readProfile<Membership>(`membership:${userId}`);
      member = cachedMembership ? { ...cachedMembership, tenants: cachedMembership.tenant } : null;
    }

    setProfile(currentProfile);

    if (member && member.tenants) {
      const currentTenant = member.tenants as Tenant;
      const membershipData: Membership = {
        tenant_id: member.tenant_id,
        user_id: member.user_id,
        role: member.role,
        active: member.active,
        tenant: currentTenant,
      };
      setMembership(membershipData);
      setTenant(currentTenant);
      setBlockedReason(currentTenant.status === 'suspended' ? 'suspended' : currentTenant.status === 'past_due' ? 'past_due' : null);

      let settings: InvoiceSettings | null = null;
      try {
        const { data, error } = await supabase
          .from('invoice_settings')
          .select('*')
          .eq('tenant_id', currentTenant.id)
          .maybeSingle();
        if (error) throw error;
        settings = (data as InvoiceSettings | null) ?? null;
        if (settings) await cacheProfile(`invoice:${currentTenant.id}`, settings);
      } catch {
        settings = await readProfile<InvoiceSettings>(`invoice:${currentTenant.id}`);
      }
      setInvoiceSettings(settings);

      if (currentTenant.status === 'active') {
        const key = readDeviceKey(currentTenant.id);
        let storedDevice = localStorage.getItem(key);
        const info = browserInfo();
        if (isOnline() && !storedDevice) {
          const { data: registered, error: registerError } = await supabase.rpc('register_device', {
            p_device_name: deviceLabel(),
            p_platform: info.platform,
            p_browser: info.name,
            p_user_agent: navigator.userAgent.slice(0, 500),
          });
          if (registerError) {
            const message = registerError.message ?? '';
            if (/device_limit|limit/i.test(message)) setBlockedReason('device_limit');
          } else if (registered) {
            storedDevice = String(registered);
            localStorage.setItem(key, storedDevice);
          }
        }
        if (isOnline() && storedDevice) {
          await supabase
            .from('tenant_devices')
            .update({ last_seen: new Date().toISOString() })
            .eq('id', storedDevice);
          if (heartbeatRef.current) window.clearInterval(heartbeatRef.current);
          heartbeatRef.current = window.setInterval(() => {
            if (!navigator.onLine) return;
            const id = localStorage.getItem(key);
            if (id) {
              void supabase.from('tenant_devices').update({ last_seen: new Date().toISOString() }).eq('id', id);
            }
          }, 60_000);
        }
        setDeviceId(storedDevice ?? null);
      }
    } else {
      setMembership(null);
      setTenant(null);
      setInvoiceSettings(null);
      setBlockedReason(null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let mounted = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      void load(data.session);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      void load(nextSession);
    });
    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
      if (heartbeatRef.current) window.clearInterval(heartbeatRef.current);
    };
  }, [load]);

  useEffect(() => {
    setLoading(true);
  }, []);

  // Realtime del estado del negocio: suspensión y reactivación al instante.
  useEffect(() => {
    if (!tenant?.id) return;
    const channel = supabase
      .channel(`tenant-status-${tenant.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'tenants', filter: `id=eq.${tenant.id}` },
        (payload) => {
          const next = payload.new as Tenant;
          setTenant(next);
          setMembership((previous) => (previous ? { ...previous, tenant: next } : previous));
          setBlockedReason(next.status === 'suspended' ? 'suspended' : next.status === 'past_due' ? 'past_due' : null);
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [tenant?.id]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(translateAuthError(error.message));
  }, []);

  const signUp = useCallback(async (email: string, password: string, fullName: string) => {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { full_name: fullName.trim() } },
    });
    if (error) throw new Error(translateAuthError(error.message));
    return { needsConfirmation: !data.session };
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
    setMembership(null);
    setTenant(null);
    setInvoiceSettings(null);
  }, []);

  const createTenant = useCallback(async (input: TenantBootstrapInput) => {
    const { error } = await supabase.rpc('create_tenant', {
      p_name: input.name.trim(),
      p_slug: input.slug.trim(),
      p_rif: input.rif.trim(),
      p_address: input.address.trim(),
      p_phone: input.phone.trim(),
      p_email: input.email.trim(),
      p_initial_rate: input.initialRate,
      p_seed_catalog: input.seedCatalog,
    });
    if (error) throw new Error(translateRpcError(error.message));
    const { data } = await supabase.auth.getSession();
    await load(data.session);
  }, [load]);

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    await load(data.session);
  }, [load]);

  const value = useMemo<AuthContextValue>(
    () => ({
      loading,
      session,
      profile,
      membership,
      tenant,
      invoiceSettings,
      isSuperadmin: Boolean(profile?.is_superadmin),
      blockedReason,
      deviceId,
      refresh,
      signIn,
      signUp,
      signOut,
      createTenant,
    }),
    [loading, session, profile, membership, tenant, invoiceSettings, blockedReason, deviceId, refresh, signIn, signUp, signOut, createTenant],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return context;
}

function translateAuthError(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'Correo o contraseña incorrectos.';
  if (/email not confirmed/i.test(message)) return 'Debes confirmar tu correo antes de entrar. Revisa tu bandeja.';
  if (/user already registered/i.test(message)) return 'Ese correo ya tiene una cuenta. Inicia sesión.';
  if (/password should be at least/i.test(message)) return 'La contraseña debe tener al menos 6 caracteres.';
  if (/rate limit/i.test(message)) return 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.';
  return message;
}

function translateRpcError(message: string): string {
  if (/device_limit/i.test(message)) return 'Se alcanzó el límite de equipos del plan. Pide al administrador que libere un equipo.';
  if (/tenant_suspended|past_due/i.test(message)) return 'La cuenta del negocio está pausada. Contacta al administrador para reactivarla.';
  if (/slug_taken/i.test(message)) return 'Ese identificador de negocio ya está en uso. Elige otro.';
  if (/not_authenticated/i.test(message)) return 'Tu sesión expiró. Vuelve a iniciar sesión.';
  return message;
}
