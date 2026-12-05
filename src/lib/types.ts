export type TenantStatus = 'active' | 'past_due' | 'suspended';
export type MemberRole = 'owner' | 'admin' | 'cashier';
export type TaxType = 'G' | 'E';
export type PaperWidth = '58' | '80' | 'letter';
export type PaymentMethod =
  | 'efectivo_usd'
  | 'efectivo_bs'
  | 'pago_movil'
  | 'transferencia'
  | 'tarjeta'
  | 'zelle'
  | 'binance'
  | 'credito';

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  is_superadmin: boolean;
  created_at?: string;
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  rif: string;
  address: string;
  phone: string;
  email: string;
  status: TenantStatus;
  plan: string;
  device_limit: number;
  theme_color: string;
  tax_rate: number;
  logo_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface Membership {
  tenant_id: string;
  user_id: string;
  role: MemberRole;
  active: boolean;
  tenant: Tenant;
}

export interface InvoiceSettings {
  tenant_id: string;
  business_name: string;
  rif: string;
  address: string;
  phone: string;
  email: string;
  invoice_title: string;
  invoice_prefix: string;
  header_note: string;
  footer: string;
  cashier_label: string;
  show_logo: boolean;
  show_rif: boolean;
  show_address: boolean;
  show_phone: boolean;
  show_customer: boolean;
  show_cashier: boolean;
  show_rate: boolean;
  show_tax_breakdown: boolean;
  show_payments: boolean;
  show_change: boolean;
  show_footer: boolean;
  paper_width: PaperWidth;
  accent_color: string;
  logo_url: string | null;
  updated_at: string;
}

export interface Product {
  id: string;
  tenant_id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  category: string;
  price_usd: number;
  cost_usd: number;
  tax_type: TaxType;
  unit: string;
  stock: number;
  min_stock: number;
  image_url: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Customer {
  id: string;
  tenant_id: string;
  name: string;
  rif: string | null;
  phone: string | null;
  address: string | null;
  credit_limit_usd: number;
  balance_usd: number;
  active: boolean;
  created_at: string;
}

export interface SaleItem {
  id: string;
  sale_id: string;
  tenant_id: string;
  product_id: string | null;
  name: string;
  sku: string | null;
  qty: number;
  unit: string;
  unit_price_usd: number;
  unit_price_bs: number;
  tax_type: TaxType;
  discount_usd: number;
  discount_bs: number;
  subtotal_bs: number;
  tax_bs: number;
  total_bs: number;
  cost_usd: number;
  total_usd: number;
}

export interface SalePayment {
  id: string;
  sale_id: string;
  tenant_id: string;
  method: PaymentMethod;
  currency: 'USD' | 'VES';
  amount: number;
  amount_usd: number;
  amount_bs: number;
  reference: string | null;
  created_at: string;
}

export interface Sale {
  id: string;
  tenant_id: string;
  invoice_number: number;
  invoice_code: string;
  customer_id: string | null;
  customer_name: string;
  customer_rif: string | null;
  rate: number;
  subtotal_bs: number;
  exempt_bs: number;
  taxable_bs: number;
  tax_bs: number;
  discount_bs: number;
  total_bs: number;
  total_usd: number;
  paid_usd: number;
  change_bs: number;
  status: 'completada' | 'anulada';
  cashier_name: string;
  note: string | null;
  created_by: string;
  created_at: string;
  sale_items?: SaleItem[];
  sale_payments?: SalePayment[];
}

export interface CashSession {
  id: string;
  tenant_id: string;
  opened_by: string;
  opened_at: string;
  closed_at: string | null;
  opening_usd: number;
  opening_bs: number;
  declared_usd: number | null;
  declared_bs: number | null;
  closing_usd: number | null;
  closing_bs: number | null;
  status: 'abierta' | 'cerrada';
  notes: string | null;
}

export interface CashMovement {
  id: string;
  tenant_id: string;
  session_id: string;
  type: 'gasto' | 'retiro' | 'entrada';
  currency: 'USD' | 'VES';
  amount: number;
  description: string;
  created_by: string;
  created_at: string;
}

export interface ExchangeRate {
  id: string;
  tenant_id: string;
  rate: number;
  source: string;
  effective_date: string;
  is_active: boolean;
  created_at: string;
}

export interface TenantDevice {
  id: string;
  tenant_id: string;
  user_id: string;
  device_name: string;
  platform: string;
  browser: string;
  user_agent: string;
  last_seen: string;
  created_at: string;
  revoked: boolean;
  email?: string;
  full_name?: string;
}

export interface AuditLog {
  id: string;
  tenant_id: string | null;
  user_id: string | null;
  user_name: string;
  action: string;
  entity: string;
  entity_id: string | null;
  detail: string | null;
  created_at: string;
}

export interface CartLine {
  key: string;
  productId: string;
  name: string;
  sku: string | null;
  priceUsd: number;
  taxType: TaxType;
  qty: number;
  unit: string;
  discountUsd: number;
  imageUrl: string | null;
  stock: number;
}

export interface CartLineTotal {
  line: CartLine;
  unitBs: number;
  grossBs: number;
  discountBs: number;
  globalDiscountBs: number;
  netBs: number;
  totalBs: number;
  totalUsd: number;
}

export interface CartTotals {
  rate: number;
  subtotalBs: number;
  exemptBs: number;
  taxableBs: number;
  taxBs: number;
  discountBs: number;
  totalBs: number;
  totalUsd: number;
  lines: CartLineTotal[];
}

export interface DashboardSummary {
  salesToday: number;
  ticketsToday: number;
  avgTicket: number;
  lowStock: number;
  receivables: number;
  totalProducts: number;
}

export interface TenantOverview extends Tenant {
  members_count: number;
  devices_online: number;
  devices_total: number;
  sales_30d: number;
  revenue_30d_bs: number;
  last_activity: string | null;
}
