import { supabase, isSupabaseConfigured } from '../lib/supabase';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const KNOWN_JUNK_PHONES = new Set([
  '0',
  '00000000',
  '000000000',
  '0000000000',
  '0900000000',
  '0980000000',
  '0123456789',
  '0987654321',
  '1234567890',
]);

/**
 * Chuẩn hóa số điện thoại Việt Nam: bỏ khoảng trắng, dấu chấm, gạch ngang, ngoặc và đổi +84 -> 0
 */
export function normalizePhoneNumber(phone?: string | null): string {
  const raw = (phone || '').trim();
  if (!raw) return '';
  let digits = raw.replace(/[\s.\-()]/g, '');
  if (digits.startsWith('+84')) {
    digits = '0' + digits.slice(3);
  } else if (digits.startsWith('84') && digits.length >= 10) {
    digits = '0' + digits.slice(2);
  }
  return digits.replace(/[^0-9]/g, '');
}

/**
 * Kiểm tra SĐT rác / giữ chỗ (VD: "0", "00000000", "0900000000", chuỗi số lặp)
 */
export function isJunkPhoneNumber(phone?: string | null): boolean {
  const normalized = normalizePhoneNumber(phone);
  if (!normalized || normalized.length < 8) return true;
  if (KNOWN_JUNK_PHONES.has(normalized)) return true;
  if (/^(\d)\1+$/.test(normalized)) return true; // Toàn bộ chữ số giống nhau
  if (/^0\d?0{6,}$/.test(normalized)) return true; // 0x0000000...
  return false;
}

/**
 * SĐT hợp lệ có thể dùng làm khóa tra cứu & định danh khách hàng
 */
export function isValidRealPhone(phone?: string | null): boolean {
  const normalized = normalizePhoneNumber(phone);
  return !isJunkPhoneNumber(normalized) && normalized.length >= 9;
}

/**
 * Bỏ dấu tiếng Việt để tìm kiếm không dấu, không phân biệt hoa thường
 */
export function removeVietnameseTones(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

/**
 * Giải quyết hoặc tạo mới 1 bản ghi duy nhất trong bảng `clients` (chống tạo trùng & chặn gộp nhầm SĐT rác).
 */
export async function resolveOrCreateClientId(params: {
  selectedClientId?: string | null;
  studioId?: string | null;
  photographerId?: string | null;
  name: string;
  phone: string;
  email?: string | null;
}): Promise<string | null> {
  if (params.selectedClientId && UUID_REGEX.test(params.selectedClientId)) {
    return params.selectedClientId;
  }

  if (!isSupabaseConfigured) return null;

  const cleanName = params.name.trim();
  const normalizedPhone = normalizePhoneNumber(params.phone);
  const rawTrimmedPhone = params.phone.trim();
  const validPhone = isValidRealPhone(normalizedPhone);
  const phoneToSave = validPhone ? normalizedPhone : (rawTrimmedPhone || 'Chưa cập nhật');

  const validStudioId = params.studioId && UUID_REGEX.test(params.studioId) ? params.studioId : null;
  const validPhotogId = params.photographerId && UUID_REGEX.test(params.photographerId) ? params.photographerId : null;

  try {
    // 1. Chỉ tra cứu & gộp theo SĐT nếu SĐT thực sự hợp lệ (chặn tuyệt đối SĐT rác)
    if (validPhone) {
      let lookupQuery = supabase
        .from('clients')
        .select('id, phone');

      if (validStudioId && validPhotogId) {
        lookupQuery = lookupQuery.or(`studio_id.eq.${validStudioId},photographer_id.eq.${validPhotogId}`);
      } else if (validStudioId) {
        lookupQuery = lookupQuery.eq('studio_id', validStudioId);
      } else if (validPhotogId) {
        lookupQuery = lookupQuery.eq('photographer_id', validPhotogId);
      }

      const { data: candidates } = await lookupQuery.limit(200);
      const matched = (candidates || []).find(
        c => normalizePhoneNumber(c.phone) === normalizedPhone
      );

      if (matched?.id) {
        return matched.id;
      }
    }

    // 2. Nếu chưa có trong clients (hoặc là SĐT rác), tạo bản ghi mới
    if (!validPhotogId && !validStudioId) return null;

    const insertPayload: Record<string, any> = {
      name: cleanName,
      phone: phoneToSave,
      email: params.email?.trim() || null,
    };
    if (validPhotogId) insertPayload.photographer_id = validPhotogId;
    if (validStudioId) insertPayload.studio_id = validStudioId;

    const { data: inserted, error } = await supabase
      .from('clients')
      .insert([insertPayload])
      .select('id')
      .single();

    if (!error && inserted?.id) {
      return inserted.id;
    }

    // Nếu đụng unique constraint (photographer_id, phone): chỉ liên kết lại nếu SĐT hợp lệ
    if (error?.code === '23505' && validPhone && validPhotogId) {
      const { data: existing } = await supabase
        .from('clients')
        .select('id')
        .eq('photographer_id', validPhotogId)
        .eq('phone', phoneToSave)
        .maybeSingle();
      if (existing?.id) return existing.id;
    }
  } catch (err) {
    console.warn('[resolveOrCreateClientId] Lỗi xử lý client CRM:', err);
  }

  return null;
}
