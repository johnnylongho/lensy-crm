import React, { useState, useEffect, useRef, useMemo } from 'react';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import {
  normalizePhoneNumber,
  removeVietnameseTones,
  isValidRealPhone,
} from '../../utils/clientPhone';
import { Crown, HeartHandshake, UserCheck, X, Phone, Sparkles } from 'lucide-react';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ClientSuggestionItem {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  showCount: number;
  totalSpent: number;
  tier: 'vip' | 'regular' | 'new';
}

interface Props {
  mode: 'name' | 'phone';
  value: string;
  onValueChange: (val: string) => void;
  onSelectClient: (client: ClientSuggestionItem) => void;
  selectedClientId?: string | null;
  onClearSelectedClient?: () => void;
  studioId?: string | null;
  photographerId?: string | null;
  placeholder?: string;
  required?: boolean;
  inputClassName?: string;
  leftIcon?: React.ReactNode;
}

export const ClientAutocompleteInput: React.FC<Props> = ({
  mode,
  value,
  onValueChange,
  onSelectClient,
  selectedClientId,
  onClearSelectedClient,
  studioId,
  photographerId,
  placeholder,
  required = false,
  inputClassName = '',
  leftIcon,
}) => {
  const [clients, setClients] = useState<ClientSuggestionItem[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Đóng dropdown khi click ra ngoài
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Tải danh sách khách hàng từ bảng `clients` + đếm số show từ `bookings`
  useEffect(() => {
    let isMounted = true;
    const loadClients = async () => {
      if (!isSupabaseConfigured) return;

      const validStudioId = studioId && UUID_REGEX.test(studioId) ? studioId : null;
      const validPhotogId = photographerId && UUID_REGEX.test(photographerId) ? photographerId : null;
      if (!validStudioId && !validPhotogId) return;

      setIsLoading(true);
      try {
        let clientQuery = supabase
          .from('clients')
          .select('id, photographer_id, studio_id, name, phone, email')
          .order('updated_at', { ascending: false })
          .limit(300);

        let bookingQuery = supabase
          .from('bookings')
          .select('id, client_id, client_phone, package_price, paid_amount, status')
          .limit(500);

        if (validStudioId && validPhotogId) {
          clientQuery = clientQuery.or(`studio_id.eq.${validStudioId},photographer_id.eq.${validPhotogId}`);
          bookingQuery = bookingQuery.or(`studio_id.eq.${validStudioId},photographer_id.eq.${validPhotogId}`);
        } else if (validStudioId) {
          clientQuery = clientQuery.eq('studio_id', validStudioId);
          bookingQuery = bookingQuery.eq('studio_id', validStudioId);
        } else if (validPhotogId) {
          clientQuery = clientQuery.eq('photographer_id', validPhotogId);
          bookingQuery = bookingQuery.eq('photographer_id', validPhotogId);
        }

        const [{ data: clientRows }, { data: bookingRows }] = await Promise.all([
          clientQuery,
          bookingQuery,
        ]);

        if (!isMounted || !clientRows) return;

        // Gom số show và chi tiêu thực tế theo client_id hoặc SĐT hợp lệ
        const statsById = new Map<string, { count: number; spent: number }>();
        const statsByPhone = new Map<string, { count: number; spent: number }>();

        (bookingRows || []).forEach((b: any) => {
          if (b.status === 'cancelled' || b.status === 'da_huy') return;
          const paid = Number(b.paid_amount || 0);
          const price = Number(b.package_price || 0);
          const spent = paid > 0 ? paid : (b.status === 'done' || b.status === 'hoan_thanh' ? price : 0);

          if (b.client_id) {
            const cur = statsById.get(b.client_id) || { count: 0, spent: 0 };
            statsById.set(b.client_id, { count: cur.count + 1, spent: cur.spent + spent });
          } else if (isValidRealPhone(b.client_phone)) {
            const normPhone = normalizePhoneNumber(b.client_phone);
            const cur = statsByPhone.get(normPhone) || { count: 0, spent: 0 };
            statsByPhone.set(normPhone, { count: cur.count + 1, spent: cur.spent + spent });
          }
        });

        const mapped: ClientSuggestionItem[] = clientRows.map((c: any) => {
          const normPhone = normalizePhoneNumber(c.phone);
          const byId = statsById.get(c.id) || { count: 0, spent: 0 };
          const byPhone = isValidRealPhone(normPhone) ? (statsByPhone.get(normPhone) || { count: 0, spent: 0 }) : { count: 0, spent: 0 };
          const showCount = byId.count + byPhone.count;
          const totalSpent = byId.spent + byPhone.spent;
          const tier: ClientSuggestionItem['tier'] =
            showCount >= 3 || totalSpent >= 20000000
              ? 'vip'
              : showCount >= 1
              ? 'regular'
              : 'new';

          return {
            id: c.id,
            name: c.name || 'Khách hàng',
            phone: c.phone || '',
            email: c.email || null,
            showCount,
            totalSpent,
            tier,
          };
        });

        setClients(mapped);
      } catch (err) {
        console.warn('[ClientAutocompleteInput] Lỗi tải danh sách khách hàng:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    loadClients();
    return () => {
      isMounted = false;
    };
  }, [studioId, photographerId]);

  const filteredSuggestions = useMemo(() => {
    const rawQuery = value.trim();
    if (!rawQuery) {
      return clients.slice(0, 8);
    }

    const cleanNameQuery = removeVietnameseTones(rawQuery);
    const cleanPhoneQuery = normalizePhoneNumber(rawQuery);

    return clients
      .filter(c => {
        const nameMatch = removeVietnameseTones(c.name).includes(cleanNameQuery);
        const phoneMatch =
          cleanPhoneQuery.length > 0 &&
          normalizePhoneNumber(c.phone).includes(cleanPhoneQuery);
        return nameMatch || phoneMatch;
      })
      .slice(0, 8);
  }, [clients, value]);

  const showDropdown = isOpen && (filteredSuggestions.length > 0 || isLoading) && value.trim().length > 0;

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative">
        {leftIcon && (
          <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
            {leftIcon}
          </div>
        )}
        <input
          type={mode === 'phone' ? 'tel' : 'text'}
          required={required}
          value={value}
          onFocus={() => setIsOpen(true)}
          onChange={e => {
            onValueChange(e.target.value);
            setIsOpen(true);
          }}
          onKeyDown={e => {
            if (e.key === 'Escape') setIsOpen(false);
          }}
          placeholder={placeholder}
          autoComplete="off"
          className={`${inputClassName} ${leftIcon ? 'pl-9' : ''} ${
            selectedClientId ? 'pr-24' : ''
          }`}
        />

        {selectedClientId && (
          <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-700/60 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
              <UserCheck className="w-2.5 h-2.5" />
              <span>CRM</span>
            </span>
            {onClearSelectedClient && (
              <button
                type="button"
                onClick={onClearSelectedClient}
                className="p-0.5 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                title="Bỏ liên kết hồ sơ đang chọn"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {showDropdown && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 shadow-2xl overflow-hidden animate-fadeIn">
          <div className="px-3 py-1.5 bg-slate-50 dark:bg-zinc-800/80 border-b border-slate-100 dark:border-zinc-800 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            <span className="flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-orange-500" />
              <span>Gợi ý hồ sơ CRM</span>
            </span>
            <span className="font-sans tabular-nums">{filteredSuggestions.length} kết quả</span>
          </div>

          {isLoading ? (
            <div className="p-3 text-center text-xs text-slate-500 dark:text-zinc-400">
              Đang tìm hồ sơ khách hàng...
            </div>
          ) : (
            <ul className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-zinc-800">
              {filteredSuggestions.map(client => (
                <li key={client.id}>
                  <button
                    type="button"
                    onMouseDown={e => {
                      e.preventDefault();
                      onSelectClient(client);
                      setIsOpen(false);
                    }}
                    className="w-full px-3.5 py-2.5 text-left hover:bg-orange-50/80 dark:hover:bg-zinc-800/90 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {client.name}
                        </span>
                        {client.tier === 'vip' && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-700/60 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                            <Crown className="w-2.5 h-2.5" />
                            <span>VIP</span>
                          </span>
                        )}
                        {client.tier === 'regular' && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-700/60 text-sky-700 dark:text-sky-300 text-[10px] font-bold">
                            <HeartHandshake className="w-2.5 h-2.5" />
                            <span>Thân thiết</span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-zinc-400 mt-0.5 font-sans tabular-nums font-semibold">
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3 h-3 text-slate-400" />
                          <span>{client.phone || 'Chưa có SĐT'}</span>
                        </span>
                      </div>
                    </div>

                    <div className="flex-shrink-0 text-right">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 text-[10px] font-sans tabular-nums font-bold">
                        {client.showCount} show
                      </span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
