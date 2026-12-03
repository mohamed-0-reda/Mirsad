export type Role = 'admin' | 'employee';

/** Every guarded action in the app. Admins pass all; employees follow the permission matrix. */
export type Permission =
  | 'product.add'
  | 'product.edit'
  | 'product.delete'
  | 'expiry.view'
  | 'review.record'
  | 'waste.record'
  | 'returns.record'
  | 'company.manage'
  | 'reports.view'
  | 'employees.manage'
  | 'backup.manage'
  | 'settings.manage'
  | 'activity.view';

export interface UserPermissions {
  canEditProducts: boolean;
  canViewReports: boolean;
}

export interface User {
  id: string;
  username: string;
  name: string;
  role: Role;
  permissions: UserPermissions;
  active: boolean;
  createdAt: string;
}

/** Stored shape of a user. The password hash never leaves AuthService. */
export type UserRecord = User & { passwordHash: string };

export interface Product {
  id: string;
  name: string;
  barcode: string;
  category: string;
  companyId: string;
  unit: string;
  minQuantity: number;
  notes: string;
  /** Purchase/cost price (سعر التكلفة) from the returns sheet; undefined when unknown. */
  costPrice?: number;
  /** Public URL of the product photo in Supabase Storage (optional). */
  imageUrl?: string;
  createdAt: string;
  updatedAt: string;
}

/** A received lot of a product. Stock and expiry are tracked per batch. */
export interface Batch {
  id: string;
  productId: string;
  lot: string;
  /** Expiry date as YYYY-MM-DD (local, date only). */
  expiry: string;
  quantity: number;
  costPrice: number;
  /** Receipt date as YYYY-MM-DD. */
  receivedDate: string;
  createdAt: string;
}

export interface Company {
  id: string;
  name: string;
  phone: string;
  contact: string;
  address: string;
  /** Companies flagged here cannot receive returns (Return Policy). */
  acceptsReturns: boolean;
  notes: string;
  createdAt: string;
}

export type Severity = 'expired' | 'critical' | 'warning' | 'ok';

export type WasteReason = 'expired' | 'damaged' | 'broken' | 'recalled' | 'other';

export const WASTE_REASONS: ReadonlyArray<{ value: WasteReason; label: string }> = [
  { value: 'expired', label: 'منتهي الصلاحية' },
  { value: 'damaged', label: 'تالف' },
  { value: 'broken', label: 'مكسور' },
  { value: 'recalled', label: 'مسحوب من السوق' },
  { value: 'other', label: 'سبب آخر' },
];

export const wasteReasonLabel = (reason: string): string =>
  WASTE_REASONS.find((r) => r.value === reason)?.label ?? reason;

export interface WasteRecord {
  id: string;
  productId: string;
  productName: string;
  batchId: string;
  lot: string;
  companyId: string;
  quantity: number;
  reason: WasteReason;
  /** Date as YYYY-MM-DD. */
  date: string;
  notes: string;
  recordedById: string;
  recordedByName: string;
  createdAt: string;
}

export type ReturnStatus =
  | 'pending'
  | 'completed'
  | 'cancelled'
  | 'returned_to_supplier'
  | 'recorded_as_waste';

export const RETURN_STATUS_LABEL: Record<ReturnStatus, string> = {
  pending: 'معلق',
  completed: 'تم القيد',
  cancelled: 'ملغي',
  returned_to_supplier: 'تم الإرجاع للمورد',
  recorded_as_waste: 'تم تسجيله هالك',
};

/**
 * Source of a return, derived from the notes prefix written when the return
 * was recorded ("مرتجع مباشر ..." / "مرتجع مخزن ..." / "مرتجع مباشر + مرتجع مخزن ...").
 * Returns '—' when the notes carry no source prefix (e.g. manually recorded returns).
 */
export const returnSourceLabel = (notes: string): string => {
  const text = (notes ?? '').trim();
  if (text.startsWith('مرتجع مباشر + مرتجع مخزن')) return 'مباشر + مخزن';
  if (text.startsWith('مرتجع مباشر')) return 'مباشر';
  if (text.startsWith('مرتجع مخزن')) return 'مخزن';
  return '—';
};

export interface ReturnRecord {
  id: string;
  productId: string;
  productName: string;
  batchId: string;
  lot: string;
  companyId: string;
  quantity: number;
  reason: string;
  status: ReturnStatus;
  /** Date as YYYY-MM-DD. */
  date: string;
  notes: string;
  recordedById: string;
  recordedByName: string;
  createdAt: string;
  updatedAt: string;
  /** Public URL of the return evidence photo in Supabase Storage (optional). */
  photoUrl?: string;
}

export interface StockReviewItem {
  productId: string;
  productName: string;
  batchId: string;
  lot: string;
  systemQty: number;
  countedQty: number;
}

export interface StockReview {
  id: string;
  /** Date as YYYY-MM-DD. */
  date: string;
  notes: string;
  recordedById: string;
  recordedByName: string;
  items: StockReviewItem[];
  createdAt: string;
}

export interface Activity {
  id: string;
  time: string;
  userId: string;
  userName: string;
  action: string;
  details: string;
}

/** One row of the admin audit log (table `activity_log`). */
export interface ActivityLog {
  id: string;
  userId: string | null;
  username: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  details: string;
  createdAt: string;
}

export interface AppSettings {
  pharmacyName: string;
  /** Batches expiring within this many days are flagged "warning". */
  warningDays: number;
  /** Batches expiring within this many days are flagged "critical". */
  criticalDays: number;
  currency: string;
}

export const PRODUCT_CATEGORIES: ReadonlyArray<string> = [
  'مواد غذائية أساسية',
  'معلبات ومحفوظات',
  'ألبان وأجبان',
  'عصائر ومشروبات',
  'مياه ومشروبات غازية',
  'حلويات وشوكولاتة',
  'بسكويت ومخبوزات',
  'سناكس ومقرمشات',
  'منظفات ومساحيق',
  'ورقيات ومناديل',
  'عناية شخصية',
  'زيوت وصلصات وتوابل',
  'مجمدات',
  'أدوات منزلية',
  'أخرى',
];

export const PRODUCT_UNITS: ReadonlyArray<string> = [
  'قطعة',
  'عبوة',
  'كرتونة',
  'كيس',
  'زجاجة',
  'علبة',
  'كيلو',
  'جرام',
  'لتر',
  'ربطة',
];
