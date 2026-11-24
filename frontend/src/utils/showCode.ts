/**
 * LENSY CRM - SHOW CODE STANDARD UTILITY (OPTION 3)
 * Chuẩn hóa mã show theo Phương Án 3: [Viết Tắt Gói Chụp]-[NămTháng]-[SốThứTự]
 * Ví dụ: PT-2611-01, WD-2611-01, OD-2701-01, EV-2610-01
 */

// Regex kiểm tra mã show đã chuẩn Phương Án 3 (XX-YYMM-ZZ)
export const SHOW_CODE_REGEX = /^[A-Z]{2}-\d{4}-\d{2}$/;

/**
 * 1. Bảng ánh xạ viết tắt 2 chữ cái cho phân loại gói chụp
 */
export function getCategoryPrefix(
  category?: string | null,
  sessionType?: string | null,
  sessionTitle?: string | null
): string {
  const raw = `${category || ''} ${sessionType || ''} ${sessionTitle || ''}`.toLowerCase().trim();

  if (!raw) return 'ST';

  // Cưới / Wedding / Pre-wedding -> WD
  if (
    raw.includes('wedding') ||
    raw.includes('pre-wedding') ||
    raw.includes('prewedding') ||
    raw.includes('cưới') ||
    raw.includes('cuoi') ||
    raw.includes('phóng sự cưới')
  ) {
    return 'WD';
  }

  // Sự kiện / Hội nghị / Tiệc -> EV
  if (
    raw.includes('event') ||
    raw.includes('sự kiện') ||
    raw.includes('su kien') ||
    raw.includes('hội nghị') ||
    raw.includes('hoi nghi') ||
    raw.includes('tiệc') ||
    raw.includes('tiec') ||
    raw.includes('sinh nhật') ||
    raw.includes('party')
  ) {
    return 'EV';
  }

  // Ngoại cảnh / Outdoor -> OD
  if (
    raw.includes('outdoor') ||
    raw.includes('ngoại cảnh') ||
    raw.includes('ngoai canh') ||
    raw.includes('dã ngoại') ||
    raw.includes('ngoài trời')
  ) {
    return 'OD';
  }

  // Lookbook / Thời trang / Commercial / Brand -> LB
  if (
    raw.includes('lookbook') ||
    raw.includes('thời trang') ||
    raw.includes('thoi trang') ||
    raw.includes('fashion') ||
    raw.includes('commercial') ||
    raw.includes('quảng cáo') ||
    raw.includes('brand')
  ) {
    return 'LB';
  }

  // Gia đình / Baby / Mẹ và bé -> FM
  if (
    raw.includes('family') ||
    raw.includes('gia đình') ||
    raw.includes('gia dinh') ||
    raw.includes('baby') ||
    raw.includes('em bé') ||
    raw.includes('newborn') ||
    raw.includes('bầu') ||
    raw.includes('mẹ và bé')
  ) {
    return 'FM';
  }

  // Kỷ yếu / Tốt nghiệp -> GD
  if (
    raw.includes('grad') ||
    raw.includes('graduation') ||
    raw.includes('kỷ yếu') ||
    raw.includes('ky yeu') ||
    raw.includes('tốt nghiệp') ||
    raw.includes('tot nghiep')
  ) {
    return 'GD';
  }

  // Chân dung / Portrait / Cá nhân -> PT
  if (
    raw.includes('portrait') ||
    raw.includes('chân dung') ||
    raw.includes('chan dung') ||
    raw.includes('cá nhân') ||
    raw.includes('ca nhan') ||
    raw.includes('profile') ||
    raw.includes('beauty')
  ) {
    return 'PT';
  }

  // Mặc định Studio / Khác -> ST
  return 'ST';
}

/**
 * 2. Lấy mã Năm-Tháng YYMM (4 chữ số) từ ngày chụp hoặc ngày tạo
 * Ví dụ: 2026-11-28 -> 2611, 2027-01-10 -> 2701
 */
export function getYearMonthCode(dateInput?: string | null | Date): string {
  if (!dateInput) {
    const now = new Date();
    const yy = String(now.getFullYear()).slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    return `${yy}${mm}`;
  }

  try {
    const dateStr = typeof dateInput === 'string' ? dateInput : dateInput.toISOString();
    // Khớp YYYY-MM từ chuỗi ISO hoặc YYYY-MM-DD
    const match = dateStr.match(/^(\d{4})-(\d{2})/);
    if (match) {
      const yy = match[1].slice(-2);
      const mm = match[2];
      return `${yy}${mm}`;
    }

    const d = new Date(dateInput);
    if (!isNaN(d.getTime())) {
      const yy = String(d.getFullYear()).slice(-2);
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      return `${yy}${mm}`;
    }
  } catch {
    // ignore error and fallback
  }

  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  return `${yy}${mm}`;
}

/**
 * Hàm băm chuỗi thành số nguyên dương ổn định (deterministic hash)
 */
function getDeterministicHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

/**
 * 3. Chuẩn hóa và định dạng mã show cho bất kỳ booking nào theo Phương Án 3
 * Input: booking object, optional allBookings array (để đánh số thứ tự tuần tự chuẩn xác 01, 02,...)
 * Output: PT-2611-01, WD-2611-01, v.v.
 */
export function formatShowCode(booking: any, allBookings?: any[]): string {
  if (!booking) return 'ST-0000-00';

  const rawToken = (booking.quoteToken || booking.quote_token || booking.code || '').trim();

  // Nếu đã là mã chuẩn Phương Án 3 thì dùng ngay
  if (SHOW_CODE_REGEX.test(rawToken)) {
    return rawToken;
  }

  // Xác định tiền tố loại gói (PT, WD, OD, EV,...)
  const prefix = getCategoryPrefix(
    booking.category || booking.sessionType || booking.session_type,
    booking.packageType || booking.package_type,
    booking.sessionTitle || booking.session_title
  );

  // Xác định NămTháng YYMM (2611, 2701,...)
  const yymm = getYearMonthCode(
    booking.eventDate || booking.event_date || booking.created_at
  );

  let seqNum = 1;

  if (Array.isArray(allBookings) && allBookings.length > 0) {
    // Lọc tất cả booking cùng tiền tố và cùng YYMM
    const sameGroup = allBookings.filter(b => {
      const bPrefix = getCategoryPrefix(
        b.category || b.sessionType || b.session_type,
        b.packageType || b.package_type,
        b.sessionTitle || b.session_title
      );
      const bYymm = getYearMonthCode(b.eventDate || b.event_date || b.created_at);
      return bPrefix === prefix && bYymm === yymm;
    });

    // Sắp xếp tăng dần theo ngày chụp, ngày tạo hoặc id
    sameGroup.sort((a, b) => {
      const dateA = a.eventDate || a.event_date || a.created_at || '';
      const dateB = b.eventDate || b.event_date || b.created_at || '';
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      return (a.id || '').localeCompare(b.id || '');
    });

    // Tìm vị trí của booking hiện tại trong nhóm
    const foundIdx = sameGroup.findIndex(
      b => (b.id && b.id === booking.id) || (b.quoteToken && b.quoteToken === rawToken)
    );

    if (foundIdx >= 0) {
      seqNum = foundIdx + 1;
    } else {
      const hashSeed = `${booking.id || ''}_${rawToken || ''}`;
      seqNum = (getDeterministicHash(hashSeed) % 50) + 1;
    }
  } else {
    // Nếu không có allBookings, trích xuất số có sẵn hoặc băm ổn định
    const digitsMatch = rawToken.match(/\d{2,}/);
    if (digitsMatch) {
      seqNum = (parseInt(digitsMatch[0].slice(-2), 10) % 50) + 1;
    } else {
      const hashSeed = `${booking.id || ''}_${rawToken || ''}`;
      seqNum = (getDeterministicHash(hashSeed) % 50) + 1;
    }
  }

  const seqStr = String(seqNum).padStart(2, '0');
  return `${prefix}-${yymm}-${seqStr}`;
}

/**
 * 4. Hàm sinh mã show mới khi tạo lịch chụp / báo giá mới
 * Tự động tìm số thứ tự tiếp theo trong tháng cho loại gói chụp đó.
 */
export function generateNewShowCode(params: {
  category?: string | null;
  sessionType?: string | null;
  sessionTitle?: string | null;
  eventDate?: string | null;
  existingBookings?: any[];
}): string {
  const prefix = getCategoryPrefix(params.category, params.sessionType, params.sessionTitle);
  const yymm = getYearMonthCode(params.eventDate);

  let nextSeq = 1;

  if (Array.isArray(params.existingBookings) && params.existingBookings.length > 0) {
    const existingSeqs: number[] = [];

    params.existingBookings.forEach(b => {
      const bToken = (b.quoteToken || b.quote_token || '').trim();
      if (bToken.startsWith(`${prefix}-${yymm}-`)) {
        const parts = bToken.split('-');
        if (parts.length === 3) {
          const num = parseInt(parts[2], 10);
          if (!isNaN(num)) existingSeqs.push(num);
        }
      }
    });

    if (existingSeqs.length > 0) {
      nextSeq = Math.max(...existingSeqs) + 1;
    }
  }

  const seqStr = String(nextSeq).padStart(2, '0');
  return `${prefix}-${yymm}-${seqStr}`;
}
