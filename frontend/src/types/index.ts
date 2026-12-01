export type BookingStatus =
  | 'lead'             // 1. Mới hỏi (Lead)
  | 'deposited'        // 2. Đã cọc (Deposited)
  | 'shot'             // 3. Đã chụp (Shot)
  | 'editing'          // 4. Đang hậu kỳ (Editing)
  | 'done'             // 5. Hoàn tất (Done)
  | 'cho_coc'
  | 'cho_xac_nhan_coc'
  | 'confirmed'
  | 'da_chot'
  | 'da_tra_file'
  | 'hoan_thanh'
  | 'da_huy'
  | 'cancelled';

export type SessionType = 'wedding' | 'prewedding' | 'portrait' | 'lookbook' | 'event' | 'commercial' | 'studio' | 'outdoor' | 'family' | 'other' | string;

export interface PackageInclusion {
  id: string;
  title: string;
  description: string;
}

export interface QuoteData {
  id: string;
  quoteToken: string;
  studioName: string;
  studioLogoText: string;
  studioAvatarUrl?: string;
  studioCoverUrl?: string;
  studioAddress?: string;
  studioTaxCode?: string;
  studioPhone?: string;
  studioEmail?: string;
  photographerName: string;
  photographerPhone: string;
  photographerEmail: string;
  clientName: string;
  clientPhone: string;
  clientEmail?: string;
  sessionType: SessionType;
  sessionTitle: string;
  eventDate: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  location: string;
  packagePrice: number;
  basePrice?: number;
  vatRate?: number;
  vatAmount?: number;
  vatCompanyName?: string;
  vatTaxCode?: string;
  vatAddress?: string;
  depositPercentage: number; // e.g., 30 or 50%
  depositAmount: number;
  remainingAmount: number;
  status: BookingStatus;
  inclusions: PackageInclusion[];
  equipmentList: string[];
  deliverables: string[];
  features?: string[];
  specialNotes?: string;
  validUntil: string;
  bankInfo: {
    bankName: string;
    accountNumber: string;
    accountName: string;
  };
  receiptUrl?: string;
  depositTransferredAt?: string;
  studio_id?: string;
  drive_delivery_link?: string;
  delivery_date?: string;
  delivery_notes?: string;
  proofing_session?: ProofingSession;
}

export interface ProofingItem {
  id: string;
  filename: string;
  preview_url?: string;
  thumbnail_url?: string;
  notes?: string;
  is_selected: boolean;
}

export interface ProofingSession {
  drive_preview_link?: string;
  max_selections?: number;
  selected_filenames?: string[];
  items?: ProofingItem[];
  is_locked?: boolean;
  locked_at?: string;
  client_notes?: string;
}

export interface ExpenseItem {
  id?: string;
  name: string;
  amount: number;
}

export type CrewRole =
  | 'lead_photographer'
  | 'assistant'
  | 'makeup_artist'
  | 'retoucher'
  | 'videographer'
  | 'other';

export interface CrewAssignmentItem {
  id?: string;
  user_id?: string;
  role: CrewRole;
  name: string;
  phone?: string;
  fee: number;
  fee_type: 'fixed' | 'percent';
  is_paid: boolean;
  notes?: string;
  bank_account?: string;
  bank_name?: string;
}

export interface CalendarEvent {
  id: string;
  clientName: string;
  clientPhone?: string;
  sessionType: SessionType;
  sessionTitle?: string;
  eventDate: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  location: string;
  status: BookingStatus;
  packagePrice: number;
  depositAmount: number;
  paidAmount?: number;
  remainingAmount?: number;
  quoteToken?: string;
  notes?: string;
  receiptUrl?: string;
  depositTransferredAt?: string;
  assignedGears?: string[]; // Danh sách UUID thiết bị đã gắn
  expenses?: number; // Tổng chi phí phát sinh (Job Costing)
  expenseDetails?: ExpenseItem[]; // Chi tiết các khoản chi
  crew_assignments?: CrewAssignmentItem[]; // Phân công ê-kíp & thù lao chi tiết
  proofing_session?: ProofingSession; // Phiên chọn ảnh của khách hàng (Client Proofing)
  client_id?: string; // UUID khách hàng trong bảng clients
  studio_id?: string | null; // UUID Studio Workspace
  photographer_id?: string;
  staff_id?: string;
  makeup_artist_id?: string | null; // UUID Thợ Makeup (MUA)
  photographer?: StaffInfo | null; // Thông tin thợ chụp kèm tên, avatar
  makeup_artist?: StaffInfo | null; // Thông tin thợ makeup kèm tên, avatar
  category?: string; // Loại hình chụp (Studio, Outdoor, Event, Wedding, Lookbook, Portrait, Pre-wedding...)
  package_type?: string; // Gói chụp
  drive_delivery_link?: string; // Đường dẫn Google Drive / Pixieset để khách tải file
  delivery_date?: string; // Ngày bàn giao ảnh
  delivery_notes?: string; // Ghi chú bàn giao (mật khẩu, hạn lưu trữ...)
  created_at?: string;
  updated_at?: string;
  is_deleted?: boolean;
}

export interface StaffInfo {
  id: string;
  full_name: string;
  avatar_url?: string | null;
  phone?: string;
  email?: string;
  is_verified?: boolean;
  facebook_url?: string | null;
}

export interface Client {
  id: string;
  photographer_id?: string;
  studio_id?: string | null;
  name: string;
  phone: string;
  email?: string;
  created_at?: string;
  updated_at?: string;
}

export type GearType = 'camera' | 'lens' | 'lighting' | 'audio' | 'accessory' | 'other';
export type GearStatus = 'active' | 'maintenance' | 'retired';

export interface GearItem {
  id: string;
  photographer_id?: string;
  studio_id?: string | null;
  name: string;
  type: GearType;
  status: GearStatus;
  purchase_price?: number;
  created_at?: string;
}

export type PackageCategory = 'studio' | 'outdoor' | 'event' | 'wedding' | 'makeup' | 'rental';

export interface PackageItem {
  category?: PackageCategory | string;
  id: string;
  photographer_id?: string;
  studio_id?: string | null;
  name: string;
  price: number;
  description?: string | null;
  features: string[];
  image_urls: string[];
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

// ==========================================
// MULTI-TENANT, RBAC & WORKSPACE TYPES
// ==========================================
export type UserRole = 'freelancer' | 'manager' | 'member';
export type AccountType = 'freelancer' | 'studio_member' | 'manager' | 'member' | 'studio_admin';
export type StudioRole = 'admin' | 'photographer' | 'makeup_artist';
export type MemberStatus = 'pending' | 'approved' | 'rejected';

export interface Studio {
  id: string;
  name: string;
  slug?: string;
  logo_url?: string | null;
  cover_url?: string | null;
  cover_image?: string | null;
  address?: string | null;
  tax_code?: string | null;
  email?: string | null;
  facebook_url?: string | null;
  phone?: string | null;
  invite_code?: string;
  verified_status: boolean;
  owner_id: string;
  bank_name?: string | null;
  bank_account?: string | null;
  bank_account_name?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface StudioMember {
  id: string;
  studio_id: string;
  user_id: string;
  role: StudioRole;
  status: MemberStatus;
  is_verified?: boolean;
  facebook_url?: string | null;
  created_at?: string;
  updated_at?: string;
  studio?: Studio;
  user?: {
    id: string;
    full_name: string;
    email: string;
    avatar_url?: string;
    phone?: string;
    is_verified?: boolean;
    facebook_url?: string | null;
  };
}




