import { useEffect, useId, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react';
import { cn } from '@/lib/utils';

type ButtonVariant = 'primary' | 'outline' | 'ghost' | 'danger' | 'teal';
type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({ variant = 'primary', size = 'md', loading, icon, className, children, disabled, ...props }: ButtonProps) {
  return (
    <button
      className={cn('btn', `btn-${variant}`, size !== 'md' && `btn-${size}`, className)}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : icon}
      {children}
    </button>
  );
}

interface FieldProps {
  label?: string;
  hint?: string;
  error?: string;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}

export function Field({ label, hint, error, htmlFor, children, className }: FieldProps) {
  return (
    <div className={cn('field', className)}>
      {label ? <label className="label" htmlFor={htmlFor}>{label}</label> : null}
      {children}
      {error ? <p className="hint" style={{ color: 'var(--danger)' }}>{error}</p> : hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn('input tabular', className)} {...props} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn('select', className)} {...props}>{children}</select>;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn('textarea', className)} {...props} />;
}

export function Badge({ variant = 'default', children, className, title }: { variant?: 'default' | 'primary' | 'success' | 'warning' | 'danger' | 'teal'; children: ReactNode; className?: string; title?: string }) {
  return <span title={title} className={cn('badge', variant !== 'default' && `badge-${variant}`, className)}>{children}</span>;
}

export function Card({ children, className, onClick, style }: { children: ReactNode; className?: string; onClick?: () => void; style?: React.CSSProperties }) {
  return <div className={cn('card', className)} onClick={onClick} style={style}>{children}</div>;
}

export function PageHeader({ title, subtitle, actions, eyebrow }: { title: string; subtitle?: string; actions?: ReactNode; eyebrow?: string }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow ? <p className="mb-1 text-[11px] font-extrabold uppercase tracking-[0.16em]" style={{ color: 'var(--primary)' }}>{eyebrow}</p> : null}
        <h1 className="page-title">{title}</h1>
        {subtitle ? <p className="page-sub">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function StatCard({ label, value, hint, icon, tone = 'primary' }: { label: string; value: string; hint?: string; icon?: ReactNode; tone?: 'primary' | 'success' | 'warning' | 'danger' | 'teal' }) {
  const colors: Record<string, string> = {
    primary: 'var(--primary)',
    success: 'var(--success)',
    warning: 'var(--warning)',
    danger: 'var(--danger)',
    teal: 'var(--teal)',
  };
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[10.5px] font-extrabold uppercase tracking-[0.11em]" style={{ color: 'var(--muted)' }}>{label}</p>
        {icon ? <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: `color-mix(in srgb, ${colors[tone]} 12%, transparent)`, color: colors[tone] }}>{icon}</span> : null}
      </div>
      <p className="kpi-value tabular mt-2">{value}</p>
      {hint ? <p className="mt-1 text-[11.5px]" style={{ color: 'var(--muted)' }}>{hint}</p> : null}
    </Card>
  );
}

export function EmptyState({ icon, title, description, action }: { icon: ReactNode; title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl" style={{ background: 'var(--primary-soft)', color: 'var(--primary)' }}>{icon}</div>
      <div>
        <p className="text-base font-extrabold">{title}</p>
        {description ? <p className="mt-1 max-w-md text-sm" style={{ color: 'var(--muted)' }}>{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton', className)} />;
}

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  closeOnBackdrop?: boolean;
}

const modalSizes = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' };

export function Modal({ open, onClose, title, description, children, footer, size = 'md', closeOnBackdrop = true }: ModalProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.setTimeout(() => {
      const focusable = panelRef.current?.querySelector<HTMLElement>('input,select,textarea,button,[tabindex]:not([tabindex="-1"])');
      focusable?.focus();
    }, 40);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center p-0 sm:items-center sm:p-4"
      style={{ background: 'rgba(2, 7, 17, 0.72)', backdropFilter: 'blur(6px)' }}
      onMouseDown={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn(
          'animate-in flex max-h-[92dvh] w-full flex-col overflow-hidden border shadow-2xl',
          'rounded-t-3xl sm:rounded-3xl',
          modalSizes[size],
        )}
        style={{ background: 'var(--surface)', borderColor: 'var(--line-strong)' }}
      >
        <div className="flex items-start justify-between gap-3 border-b px-5 py-4" style={{ borderColor: 'var(--line)' }}>
          <div>
            <h2 id={titleId} className="text-lg font-extrabold tracking-tight">{title}</h2>
            {description ? <p className="mt-0.5 text-[13px]" style={{ color: 'var(--muted)' }}>{description}</p> : null}
          </div>
          <button type="button" className="btn btn-ghost btn-icon shrink-0" onClick={onClose} aria-label="Cerrar">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="flex flex-wrap justify-end gap-2 border-t px-5 py-4" style={{ borderColor: 'var(--line)', background: 'color-mix(in srgb, var(--panel) 50%, transparent)' }}>{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  tone = 'danger',
  loading,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={loading}>{cancelLabel}</Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ background: tone === 'danger' ? 'var(--danger-soft)' : 'var(--primary-soft)', color: tone === 'danger' ? 'var(--danger)' : 'var(--primary)' }}>
          <AlertTriangle className="h-5 w-5" />
        </span>
        <p className="pt-1.5 text-sm" style={{ color: 'var(--text-2)' }}>{message}</p>
      </div>
    </Modal>
  );
}

export function Notice({ tone = 'primary', title, children }: { tone?: 'primary' | 'warning' | 'danger' | 'success' | 'teal'; title?: string; children: ReactNode }) {
  const color = { primary: 'var(--primary)', warning: 'var(--warning)', danger: 'var(--danger)', success: 'var(--success)', teal: 'var(--teal)' }[tone];
  return (
    <div className="flex items-start gap-3 rounded-xl border px-4 py-3" style={{ borderColor: `color-mix(in srgb, ${color} 30%, transparent)`, background: `color-mix(in srgb, ${color} 8%, transparent)` }}>
      {tone === 'success' ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" style={{ color }} /> : <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" style={{ color }} />}
      <div className="min-w-0 text-[13px]">
        {title ? <p className="font-extrabold" style={{ color }}>{title}</p> : null}
        <div style={{ color: 'var(--text-2)' }}>{children}</div>
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (value: T) => void; items: Array<{ value: T; label: string; icon?: ReactNode }> }) {
  return (
    <div className="no-scrollbar flex gap-1 overflow-x-auto rounded-xl border p-1" style={{ borderColor: 'var(--line)', background: 'var(--panel)' }}>
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          onClick={() => onChange(item.value)}
          className={cn('flex min-h-9 items-center gap-2 rounded-lg px-3 text-[13px] font-bold transition-colors', value === item.value ? 'text-white' : '')}
          style={value === item.value ? { background: 'var(--primary)' } : { color: 'var(--muted)' }}
        >
          {item.icon}
          {item.label}
        </button>
      ))}
    </div>
  );
}
