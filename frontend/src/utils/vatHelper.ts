export interface VatInfo {
  vatRate: number; // 0, 8, or 10
  basePrice?: number;
  vatAmount?: number;
  companyName?: string;
  taxCode?: string;
  address?: string;
}

const VAT_TAG_REGEX = /\[VAT:([^\]]+)\]\s*/i;

/**
 * Mã hóa thông tin xuất hóa đơn VAT vào chuỗi notes để tương thích 100% với schema Supabase hiện tại.
 */
export function encodeVatNotesTag(info: VatInfo): string {
  if (!info.vatRate || info.vatRate <= 0) return '';
  const parts: string[] = [`rate=${info.vatRate}`];
  if (info.basePrice !== undefined) parts.push(`base=${Math.round(info.basePrice)}`);
  if (info.vatAmount !== undefined) parts.push(`amount=${Math.round(info.vatAmount)}`);
  if (info.companyName?.trim()) parts.push(`company=${encodeURIComponent(info.companyName.trim())}`);
  if (info.taxCode?.trim()) parts.push(`tax=${encodeURIComponent(info.taxCode.trim())}`);
  if (info.address?.trim()) parts.push(`addr=${encodeURIComponent(info.address.trim())}`);
  return `[VAT:${parts.join(';')}]`;
}

/**
 * Tách thông tin VAT (nếu có) từ trường notes của booking và trả về notes đã làm sạch để hiển thị.
 */
export function parseVatFromNotes(
  notes?: string | null,
  totalPackagePrice?: number
): { vatInfo: VatInfo; cleanNotes: string } {
  const raw = notes || '';
  const match = raw.match(VAT_TAG_REGEX);
  const cleanNotes = raw.replace(VAT_TAG_REGEX, '').trim();

  if (!match || !match[1]) {
    return {
      vatInfo: { vatRate: 0 },
      cleanNotes,
    };
  }

  const kv: Record<string, string> = {};
  match[1].split(';').forEach(pair => {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1).trim();
      kv[k] = v;
    }
  });

  const vatRate = Number(kv.rate || 0);
  if (!vatRate || vatRate <= 0) {
    return { vatInfo: { vatRate: 0 }, cleanNotes };
  }

  let basePrice = kv.base ? Number(kv.base) : undefined;
  let vatAmount = kv.amount ? Number(kv.amount) : undefined;

  if ((basePrice === undefined || isNaN(basePrice)) && totalPackagePrice && totalPackagePrice > 0) {
    basePrice = Math.round(totalPackagePrice / (1 + vatRate / 100));
    vatAmount = totalPackagePrice - basePrice;
  } else if (basePrice !== undefined && (vatAmount === undefined || isNaN(vatAmount))) {
    vatAmount = Math.round(basePrice * (vatRate / 100));
  }

  const safeDecode = (val?: string) => {
    if (!val) return undefined;
    try {
      return decodeURIComponent(val);
    } catch {
      return val;
    }
  };

  return {
    vatInfo: {
      vatRate,
      basePrice,
      vatAmount,
      companyName: safeDecode(kv.company),
      taxCode: safeDecode(kv.tax),
      address: safeDecode(kv.addr),
    },
    cleanNotes,
  };
}
