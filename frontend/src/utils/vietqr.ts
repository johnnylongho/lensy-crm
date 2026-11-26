export interface VietQRParams {
  bankId: string; // e.g. "MB", "VCB", "TCB", "ICB"
  accountNo: string;
  accountName: string;
  amount: number;
  description: string;
}

export const POPULAR_VIETNAMESE_BANKS = [
  { id: 'MB', name: 'MB Bank (Quân Đội)', code: '970422' },
  { id: 'VCB', name: 'Vietcombank', code: '970436' },
  { id: 'TCB', name: 'Techcombank', code: '970407' },
  { id: 'ICB', name: 'VietinBank', code: '970415' },
  { id: 'ACB', name: 'ACB (Á Châu)', code: '970416' },
  { id: 'BIDV', name: 'BIDV', code: '970418' },
  { id: 'TPB', name: 'TPBank (Tiên Phong)', code: '970423' },
  { id: 'VPB', name: 'VPBank', code: '970432' },
  { id: 'STB', name: 'Sacombank', code: '970403' },
  { id: 'VBA', name: 'Agribank', code: '970405' },
  { id: 'VIB', name: 'VIB (Quốc Tế)', code: '970441' },
  { id: 'HDB', name: 'HDBank', code: '970437' },
  { id: 'OCB', name: 'OCB (Phương Đông)', code: '970448' },
  { id: 'MSB', name: 'MSB (Hàng Hải)', code: '970426' },
  { id: 'SHB', name: 'SHB', code: '970443' },
  { id: 'SEAB', name: 'SeABank', code: '970440' },
  { id: 'EIB', name: 'Eximbank', code: '970431' },
  { id: 'CAKE', name: 'CAKE by VPBank', code: '546034' },
];

/**
 * Chuẩn hóa tên ngân hàng bất kỳ sang mã ngân hàng chuẩn của VietQR
 */
export function resolveBankId(bankNameOrId?: string): string {
  const raw = (bankNameOrId || '').trim();
  if (!raw) return 'MB';

  const upper = raw.toUpperCase();
  const exact = POPULAR_VIETNAMESE_BANKS.find(
    b => b.id === upper || b.name.toUpperCase() === upper || b.code === upper
  );
  if (exact) return exact.id;

  const lower = raw.toLowerCase();
  if (lower.includes('vietcombank') || lower.includes('vcb')) return 'VCB';
  if (lower.includes('techcom') || lower.includes('tcb')) return 'TCB';
  if (lower.includes('vietin') || lower.includes('icb')) return 'ICB';
  if (lower.includes('acb') || lower.includes('á châu')) return 'ACB';
  if (lower.includes('bidv')) return 'BIDV';
  if (lower.includes('tpbank') || lower.includes('tiên phong') || lower.includes('tpb')) return 'TPB';
  if (lower.includes('vpbank') || lower.includes('vpb')) return 'VPB';
  if (lower.includes('sacom') || lower.includes('stb')) return 'STB';
  if (lower.includes('agribank') || lower.includes('vba')) return 'VBA';
  if (lower.includes('vib')) return 'VIB';
  if (lower.includes('hdbank') || lower.includes('hdb')) return 'HDB';
  if (lower.includes('ocb')) return 'OCB';
  if (lower.includes('msb')) return 'MSB';
  if (lower.includes('shb')) return 'SHB';
  if (lower.includes('seabank') || lower.includes('seab')) return 'SEAB';
  if (lower.includes('exim') || lower.includes('eib')) return 'EIB';
  if (lower.includes('cake')) return 'CAKE';
  if (lower.includes('mb')) return 'MB';

  return upper.replace(/[^A-Z0-9]/g, '') || 'MB';
}

/**
 * Generate standard VietQR image link with dynamic deposit amount and transfer memo
 */
export function generateVietQRUrl(params: VietQRParams): string {
  const cleanBank = (params.bankId || 'MB').toUpperCase().trim();
  const cleanAcc = (params.accountNo || '').trim();
  const cleanAmount = Math.max(0, Math.round(params.amount || 0));
  const encodedDesc = encodeURIComponent((params.description || '').slice(0, 50));
  const encodedName = encodeURIComponent((params.accountName || '').toUpperCase().trim());

  return `https://img.vietqr.io/image/${cleanBank}-${cleanAcc}-compact2.png?amount=${cleanAmount}&addInfo=${encodedDesc}&accountName=${encodedName}`;
}

