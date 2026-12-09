import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { scanGearConflicts, ConflictScanResult, GearItem } from '../../lib/conflictScanner';
import { SessionType, CalendarEvent } from '../../types';
import { notifyNewBooking, notifyResourceConflict } from '../../lib/telegramNotifier';
import {
  X,
  PlusCircle,
  AlertTriangle,
  CheckCircle2,
  Copy,
  ExternalLink,
  MessageCircle,
  Sparkles,
  Camera,
  Calendar,
  Clock,
  MapPin,
  DollarSign,
  User,
  Phone,
  Mail,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { formatCurrencyVND, parseCurrencyVND } from '../../utils/currency';
import { generateNewShowCode } from '../../utils/showCode';
import { ClientAutocompleteInput, ClientSuggestionItem } from '../common/ClientAutocompleteInput';
import { resolveOrCreateClientId, normalizePhoneNumber, isValidRealPhone } from '../../utils/clientPhone';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  existingEvents: CalendarEvent[];
  onQuoteCreated: (newEvent: CalendarEvent) => void;
}

export interface DbPackage {
  id: string;
  name: string;
  category?: string;
  price: number;
  description?: string;
  features?: string[];
  is_active?: boolean;
}

export interface DbGear {
  id: string;
  name: string;
  type?: string;
  status?: string;
  serial_number?: string;
  rental_cost?: number;
  purchase_price?: number;
}

export const CreateQuoteModal: React.FC<Props> = ({
  isOpen,
  onClose,
  existingEvents,
  onQuoteCreated,
}) => {
  // Workspace & Auth state
  const { currentStudio, isStudioMember } = useWorkspace();
  const { user } = useAuth();

  // Real Database state
  const [packagesList, setPackagesList] = useState<DbPackage[]>([]);
  const [gearsList, setGearsList] = useState<DbGear[]>([]);
  const [isLoadingPackages, setIsLoadingPackages] = useState(false);
  const [isLoadingGears, setIsLoadingGears] = useState(false);
  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(null);

  // Form states
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [sessionType, setSessionType] = useState<SessionType>('portrait');
  const [sessionTitle, setSessionTitle] = useState('');
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('12:00');
  const [location, setLocation] = useState('');
  const [packagePrice, setPackagePrice] = useState(0);
  const [depositPercentage, setDepositPercentage] = useState(30);
  const [selectedGears, setSelectedGears] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  // Status & Success state
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [createdQuoteData, setCreatedQuoteData] = useState<{
    token: string;
    clientName: string;
    sessionTitle: string;
    price: number;
    deposit: number;
  } | null>(null);
  const [isCopied, setIsCopied] = useState(false);

  // Tự động nhận diện sessionType từ tên gói
  const detectSessionType = (name: string) => {
    const norm = name.toLowerCase();
    if (norm.includes('cưới') || norm.includes('wedding')) setSessionType('wedding');
    else if (norm.includes('prewedding') || norm.includes('ngoại cảnh')) setSessionType('prewedding');
    else if (norm.includes('lookbook') || norm.includes('thời trang')) setSessionType('lookbook');
    else if (norm.includes('chân dung') || norm.includes('portrait')) setSessionType('portrait');
    else if (norm.includes('sự kiện') || norm.includes('event')) setSessionType('event');
    else if (norm.includes('thương mại') || norm.includes('commercial')) setSessionType('commercial');
    else setSessionType('portrait');
  };

  // 2. Kéo Dữ liệu Thật từ Database (Fetch Real Data) với AbortController
  useEffect(() => {
    if (!isOpen) return;

    const controller = new AbortController();
    let isMounted = true;

    const fetchRealData = async () => {
      setIsLoadingPackages(true);
      setIsLoadingGears(true);

      try {
        if (!isSupabaseConfigured) {
          setIsLoadingPackages(false);
          setIsLoadingGears(false);
          return;
        }

        // a) Fetch danh sách Packages thực tế thuộc đúng Studio hoặc đúng user hiện tại (Cô lập hoàn toàn dữ liệu giữa các tài khoản)
        let parsedPackages: DbPackage[] = [];
        if (currentStudio?.id || user?.id) {
          let pkgQuery = supabase
            .from('packages')
            .select('id, name, price, description, features, is_active')
            .eq('is_active', true)
            .abortSignal(controller.signal);

          if (currentStudio?.id) {
            pkgQuery = pkgQuery.eq('studio_id', currentStudio.id);
          } else if (user?.id) {
            pkgQuery = pkgQuery.eq('photographer_id', user.id);
          }

          const { data: pkgData, error: pkgError } = await pkgQuery.order('price', { ascending: true });
          if (!pkgError && pkgData) {
            parsedPackages = pkgData.map((p: any) => ({
              id: p.id,
              name: p.name,
              price: Number(p.price || 0),
              description: p.description,
              category: p.category || 'studio',
              features: Array.isArray(p.features) ? p.features : (p.features ? JSON.parse(p.features) : []),
              is_active: p.is_active,
            }));
          }
        }

        if (isMounted) {
          setPackagesList(parsedPackages);
          if (parsedPackages.length > 0 && !selectedPackageId) {
            const first = parsedPackages[0];
            setSelectedPackageId(first.id);
            setSessionTitle(`Gói ${first.name}`);
            setPackagePrice(first.price);
            detectSessionType(first.name);
          } else if (parsedPackages.length === 0) {
            setSelectedPackageId(null);
          }
        }

        // b) Fetch danh sách Gear thực tế thuộc đúng Studio hoặc đúng user hiện tại (Không hiển thị thiết bị ảo hay của tài khoản khác)
        let parsedGears: DbGear[] = [];
        if (currentStudio?.id || user?.id) {
          let gearQuery = supabase
            .from('gears')
            .select('*')
            .neq('status', 'maintenance')
            .neq('status', 'broken')
            .neq('status', 'retired')
            .abortSignal(controller.signal);

          if (currentStudio?.id && user?.id) {
            gearQuery = gearQuery.or(`studio_id.eq.${currentStudio.id},photographer_id.eq.${user.id}`);
          } else if (currentStudio?.id) {
            gearQuery = gearQuery.eq('studio_id', currentStudio.id);
          } else if (user?.id) {
            gearQuery = gearQuery.eq('photographer_id', user.id);
          }

          const { data: gearData, error: gearError } = await gearQuery.order('name', { ascending: true });
          if (!gearError && gearData) {
            parsedGears = gearData.map((g: any) => ({
              id: g.id,
              name: g.name,
              type: g.type || g.category || 'camera',
              status: g.status || 'active',
              serial_number: g.serial_number || g.model || '',
              rental_cost: Number(g.rental_cost || g.estimated_rental_cost || (g.purchase_price ? Math.round(g.purchase_price * 0.05) : 500000)),
              purchase_price: Number(g.purchase_price || 0),
            }));
          }
        }

        if (isMounted) {
          setGearsList(parsedGears);
        }
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          console.warn('[CreateQuoteModal] Lỗi khi tải dữ liệu từ Supabase:', err);
        }
      } finally {
        if (isMounted) {
          setIsLoadingPackages(false);
          setIsLoadingGears(false);
        }
      }
    };

    fetchRealData();

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [isOpen, currentStudio?.id, user?.id]);

  // Khi chọn một gói chụp thực tế từ Database
  const handleSelectPackage = (pkg: DbPackage) => {
    setSelectedPackageId(pkg.id);
    setSessionTitle(`Gói ${pkg.name}`);
    setPackagePrice(pkg.price);
    detectSessionType(pkg.name);
  };

  // Toggle thiết bị
  const handleToggleGear = (gearId: string) => {
    setSelectedGears(prev =>
      prev.includes(gearId) ? prev.filter(id => id !== gearId) : [...prev, gearId]
    );
  };

  // Tính số tiền cọc (30% hoặc theo % chọn)
  const depositAmount = Math.round((packagePrice * depositPercentage) / 100);

  // Mảng thiết bị hỗ trợ quét xung đột
  const customGearsList: GearItem[] = gearsList.map(g => ({
    id: g.id,
    name: g.name,
    category: (g.type === 'lens' ? 'lens' : g.type === 'lighting' ? 'lighting' : 'body') as any,
    rentalCost: g.rental_cost || (g.purchase_price ? Math.round(g.purchase_price * 0.05) : 500000),
  }));

  // Quét xung đột thiết bị theo thời gian thực (USP 1)
  const conflictResult: ConflictScanResult = scanGearConflicts(
    eventDate,
    selectedGears,
    existingEvents,
    undefined,
    customGearsList
  );

  // Xử lý tự động cộng phí thuê ngoài khi bị đụng thiết bị
  const handleApplyRentalCost = () => {
    if (conflictResult.totalAdditionalRentalCost > 0) {
      setPackagePrice(prev => prev + conflictResult.totalAdditionalRentalCost);
      const conflictNames = conflictResult.conflicts.map(c => c.gear.name).join(', ');
      setNotes(prev =>
        prev
          ? `${prev}\n[Phụ phí thuê thiết bị ngoài thay thế: ${conflictNames}]`
          : `[Phụ phí thuê thiết bị ngoài thay thế: ${conflictNames}]`
      );
    }
  };

  // Gửi tạo báo giá mới
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim() || !clientPhone.trim()) {
      setErrorMessage('Vui lòng điền đầy đủ Tên và Số điện thoại khách hàng.');
      return;
    }

    setIsLoading(true);
    setErrorMessage('');

    // Sinh mã show chuẩn hóa theo Phương Án 3: [Viết Tắt Gói Chụp]-[YYMM]-[SốThứTự] (VD: PT-2611-01)
    const quoteToken = generateNewShowCode({
      category: sessionType,
      sessionType: sessionType,
      sessionTitle: sessionTitle,
      eventDate: eventDate,
      existingBookings: existingEvents || [],
    });

    // Tạo chuỗi ghi chú kèm danh sách thiết bị để hỗ trợ Conflict Scanner
    const gearNames = selectedGears
      .map(id => gearsList.find(g => g.id === id)?.name || id)
      .join('; ');
    const combinedNotes = `[Gears: ${gearNames}] [GearIDs: ${selectedGears.join(',')}] ${notes ? notes : ''}`.trim();

    const normalizedPhone = normalizePhoneNumber(clientPhone);
    const cleanPhoneToSave = isValidRealPhone(normalizedPhone) ? normalizedPhone : clientPhone.trim();

    const newBookingRecord: any = {
      client_name: clientName.trim(),
      client_phone: cleanPhoneToSave,
      client_email: clientEmail.trim() || null,
      session_type: sessionType,
      session_title: sessionTitle.trim(),
      event_date: eventDate,
      start_time: startTime,
      end_time: endTime,
      location: location.trim() || 'Tại Studio / Địa điểm theo yêu cầu',
      package_price: packagePrice,
      deposit_amount: depositAmount,
      paid_amount: 0,
      status: 'lead',
      quote_token: quoteToken,
      notes: combinedNotes,
      assigned_gears: selectedGears,
      package_type: packagesList.find(p => p.id === selectedPackageId)?.name || sessionTitle.trim(),
      studio_id: isStudioMember ? null : (currentStudio?.id || null),
    };

    try {
      let createdId = `ev-${Date.now()}`;

      if (isSupabaseConfigured) {
        // Tự động gán photographer_id & upsert client_id vào Client CRM
        try {
          const { data: authData } = await supabase.auth.getUser();
          const photographerId = authData?.user?.id;

          if (photographerId && authData.user) {
            newBookingRecord.photographer_id = photographerId;

            // Đảm bảo user hiện tại đã có bản ghi trong public.users để không bị lỗi khóa ngoại bookings_photographer_id_fkey
            const emailSlug = (authData.user.email ? authData.user.email.split('@')[0] : 'user')
              .toLowerCase()
              .replace(/[^a-z0-9-]/g, '');
            await supabase
              .from('users')
              .upsert(
                {
                  id: photographerId,
                  email: authData.user.email || null,
                  full_name: (authData.user.user_metadata?.full_name as string) || emailSlug || 'Thợ ảnh Lensy',
                  username: (authData.user.user_metadata?.username as string) || emailSlug || `user-${photographerId.slice(0, 6)}`,
                  role: isStudioMember ? 'member' : currentStudio?.id ? 'manager' : 'freelancer',
                  updated_at: new Date().toISOString(),
                },
                { onConflict: 'id', ignoreDuplicates: true }
              );

            const resolvedClientId = await resolveOrCreateClientId({
              selectedClientId,
              studioId: currentStudio?.id || null,
              photographerId,
              name: newBookingRecord.client_name,
              phone: newBookingRecord.client_phone,
              email: newBookingRecord.client_email,
            });
            if (resolvedClientId) {
              newBookingRecord.client_id = resolvedClientId;
            }
          }
        } catch (crmErr) {
          console.warn('[CreateQuoteModal]: Bỏ qua bước Client CRM do lỗi:', crmErr);
        }

        // Thực hiện Insert với cơ chế Fallback an toàn cho bookings_status_check
        let insertRes = await supabase
          .from('bookings')
          .insert([newBookingRecord])
          .select()
          .single();

        // Nếu database Supabase có constraint cũ chưa cập nhật, thử fallback status
        if (insertRes.error && (insertRes.error.message?.includes('bookings_status_check') || insertRes.error.code === '23514')) {
          console.warn('[CreateQuoteModal] Phát hiện constraint status, kích hoạt retry fallback...');
          const fallbackStatus = newBookingRecord.status === 'lead' ? 'cho_coc' : 'lead';
          newBookingRecord.status = fallbackStatus;
          insertRes = await supabase
            .from('bookings')
            .insert([newBookingRecord])
            .select()
            .single();
        }

        if (insertRes.error) throw insertRes.error;
        if (insertRes.data) createdId = insertRes.data.id;
      }

      const newCalendarEvent: CalendarEvent = {
        id: createdId,
        clientName: newBookingRecord.client_name,
        clientPhone: newBookingRecord.client_phone,
        sessionType: newBookingRecord.session_type,
        eventDate: newBookingRecord.event_date,
        startTime: newBookingRecord.start_time.substring(0, 5),
        endTime: newBookingRecord.end_time.substring(0, 5),
        location: newBookingRecord.location,
        status: 'cho_coc',
        packagePrice: newBookingRecord.package_price,
        depositAmount: newBookingRecord.deposit_amount,
        paidAmount: 0,
        remainingAmount: newBookingRecord.package_price,
        studio_id: currentStudio?.id,
      };

      onQuoteCreated(newCalendarEvent);

      // Gửi thông báo Telegram tức thì về show mới
      notifyNewBooking(
        {
          clientName: newBookingRecord.client_name,
          clientPhone: newBookingRecord.client_phone,
          eventDate: newBookingRecord.event_date,
          sessionType: newBookingRecord.package_type || newBookingRecord.session_type,
          packagePrice: newBookingRecord.package_price,
          quoteToken: quoteToken,
        },
        currentStudio?.id,
        currentStudio?.name
      );

      setCreatedQuoteData({
        token: quoteToken,
        clientName: clientName.trim(),
        sessionTitle: sessionTitle.trim(),
        price: packagePrice,
        deposit: depositAmount,
      });
    } catch (err: any) {
      console.error('Lỗi khi tạo báo giá trên Supabase:', err);
      setErrorMessage(err.message || 'Không thể tạo báo giá. Vui lòng thử lại.');
    } finally {
      setIsLoading(false);
    }
  };

  const quoteUrl = createdQuoteData
    ? `${window.location.origin}/quote/${createdQuoteData.token}`
    : '';

  const handleCopyLink = () => {
    if (!quoteUrl) return;
    navigator.clipboard.writeText(quoteUrl);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 3000);
  };

  const getZaloShareText = () => {
    if (!createdQuoteData) return '';
    return `Chào ${createdQuoteData.clientName}! Mirmia Studio & Academy gửi bạn Thư Báo Giá & Chi Tiết Lịch Chụp "${createdQuoteData.sessionTitle}":\n🔗 Link xem chi tiết & xác nhận giữ lịch: ${quoteUrl}\nTổng chi phí: ${createdQuoteData.price.toLocaleString('vi-VN')} đ (Cọc giữ lịch 30%: ${createdQuoteData.deposit.toLocaleString('vi-VN')} đ).\nBạn kiểm tra link trên và phản hồi sớm giúp Studio nhé!`;
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 dark:bg-black/70 backdrop-blur-sm overflow-hidden p-3 sm:p-4 font-sans"
      onClick={onClose}
    >
      <div
        className="relative z-10 w-full max-w-2xl bg-white dark:bg-zinc-900 border border-slate-200/90 dark:border-zinc-800 rounded-3xl shadow-[0_20px_60px_-15px_rgba(15,23,42,0.2)] dark:shadow-2xl max-h-[90vh] overflow-y-auto flex flex-col text-slate-800 dark:text-zinc-100"
        onClick={e => e.stopPropagation()}
      >
        {/* Header Modal */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-zinc-800 flex items-center justify-between bg-white/95 dark:bg-zinc-900/95 sticky top-0 z-10 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-orange-50 dark:bg-orange-500/10 border border-orange-200/80 dark:border-orange-500/20 text-orange-600 dark:text-orange-400 flex items-center justify-center shrink-0">
              <PlusCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
                Tạo Lịch Chụp & Thư Báo Giá Mới
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                Tự động kiểm tra xung đột thiết bị & xuất link gửi khách
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-6 flex-1 text-xs">
          {/* Màn hình thành công khi đã tạo xong */}
          {createdQuoteData ? (
            <div className="py-6 space-y-6 text-center animate-fadeIn">
              <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto shadow-sm">
                <CheckCircle2 className="w-8 h-8" />
              </div>

              <div className="space-y-1">
                <h4 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Tạo Thư Báo Giá Thành Công!
                </h4>
                <p className="text-slate-500 dark:text-zinc-400">
                  Link báo giá riêng tư đã được tạo cho khách hàng{' '}
                  <strong className="text-orange-600 dark:text-amber-400">{createdQuoteData.clientName}</strong>
                </p>
              </div>

              {/* Link Box */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-800/90 border border-slate-200 dark:border-zinc-700 flex items-center justify-between gap-2 max-w-lg mx-auto">
                <span className="font-mono text-[11px] text-orange-600 dark:text-amber-300 truncate text-left flex-1">
                  {quoteUrl}
                </span>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className={`px-3 py-1.5 rounded-xl font-bold flex items-center gap-1.5 transition-all text-xs flex-shrink-0 cursor-pointer ${
                    isCopied
                      ? 'bg-emerald-500 text-white'
                      : 'bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white shadow-sm shadow-orange-500/20'
                  }`}
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{isCopied ? 'Đã Copy!' : 'Copy Link'}</span>
                </button>
              </div>

              {/* Actions Button */}
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <a
                  href={`/quote/${createdQuoteData.token}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-800 dark:text-white font-bold flex items-center gap-1.5 border border-slate-200 dark:border-zinc-700 cursor-pointer transition-colors"
                >
                  <ExternalLink className="w-4 h-4 text-orange-500" />
                  <span>Mở Xem Thử Ngay</span>
                </a>

                <a
                  href={`https://zalo.me/${clientPhone.replace(/^0/, '84')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    navigator.clipboard.writeText(getZaloShareText());
                  }}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold flex items-center gap-1.5 shadow-md shadow-orange-500/20 cursor-pointer transition-all"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Gửi Zalo (Tự copy tin nhắn)</span>
                </a>

                <button
                  type="button"
                  onClick={() => {
                    setCreatedQuoteData(null);
                    onClose();
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-600 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700 cursor-pointer font-semibold transition-colors"
                >
                  Đóng & Xem Lịch
                </button>
              </div>
            </div>
          ) : (
            /* Form nhập thông tin */
            <form onSubmit={handleSubmit} className="space-y-5">
              {errorMessage && (
                <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/70 border border-rose-200 dark:border-rose-500/40 border-l-4 border-l-rose-500 text-rose-700 dark:text-rose-200 flex items-center gap-2.5 text-xs font-medium">
                  <AlertTriangle className="w-4 h-4 text-rose-500 dark:text-rose-400 flex-shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* 1. Chọn loại gói chụp thực tế từ Database */}
              <div className="space-y-2">
                <label className="text-xs text-slate-700 dark:text-zinc-300 font-bold block">
                  1. Chọn Gói Chụp Phù Hợp:
                </label>
                {isLoadingPackages ? (
                  <div className="text-xs text-slate-500 dark:text-zinc-400 py-3 italic flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-500" />
                    <span>Đang tải danh sách gói chụp...</span>
                  </div>
                ) : packagesList.length > 0 ? (
                  <>
                    {/* Mobile: Select gọn gàng */}
                    <div className="sm:hidden">
                      <select
                        value={selectedPackageId || ''}
                        onChange={e => {
                          const pkg = packagesList.find(p => p.id === e.target.value);
                          if (pkg) handleSelectPackage(pkg);
                        }}
                        className="w-full bg-slate-50/90 dark:bg-zinc-800/90 border border-slate-200 dark:border-zinc-700 rounded-xl px-3 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20"
                      >
                        <option value="">-- Bấm để chọn gói chụp mẫu --</option>
                        {packagesList.map(pkg => (
                          <option key={pkg.id} value={pkg.id}>
                            {pkg.name} ({pkg.price.toLocaleString('vi-VN')} đ)
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Desktop & Tablet: Thanh cuộn ngang snap gọn gàng */}
                    <div className="hidden sm:flex overflow-x-auto snap-x gap-2 pb-1">
                      {packagesList.map(pkg => (
                        <button
                          key={pkg.id}
                          type="button"
                          onClick={() => handleSelectPackage(pkg)}
                          className={`p-3 rounded-2xl border text-left transition-all snap-start min-w-[170px] shrink-0 cursor-pointer ${
                            selectedPackageId === pkg.id
                              ? 'border-orange-500 bg-orange-50 dark:bg-orange-500/10 ring-2 ring-orange-500/25 text-orange-700 dark:text-orange-400 shadow-xs'
                              : 'bg-slate-50/80 dark:bg-zinc-800/60 border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-zinc-400 hover:border-orange-300 dark:hover:border-zinc-600 hover:text-slate-900 dark:hover:text-zinc-200'
                          }`}
                        >
                          <div className="font-bold text-[11px] truncate text-slate-900 dark:text-white" title={pkg.name}>
                            {pkg.name}
                          </div>
                          <div className={`text-[10px] font-mono mt-0.5 tabular-nums ${selectedPackageId === pkg.id ? 'text-orange-600 dark:text-amber-300 font-bold' : 'text-slate-500 dark:text-zinc-400'}`}>
                            Từ {pkg.price.toLocaleString('vi-VN')} đ
                          </div>
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="p-3 rounded-2xl bg-slate-50 dark:bg-zinc-800/60 border border-slate-200/80 dark:border-zinc-700 text-slate-500 dark:text-zinc-400 text-xs">
                    Chưa có gói dịch vụ nào được tạo. Bạn có thể tự nhập tiêu đề và giá gói ở mục bên dưới.
                  </div>
                )}
              </div>

              {/* 2. Thông tin khách hàng & Buổi chụp */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs text-slate-700 dark:text-zinc-300 font-bold flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-orange-500" /> Tên Khách Hàng / Cặp Đôi *
                  </label>
                  <ClientAutocompleteInput
                    mode="name"
                    required
                    value={clientName}
                    onValueChange={val => {
                      setClientName(val);
                      if (selectedClientId) setSelectedClientId(null);
                    }}
                    onSelectClient={(client: ClientSuggestionItem) => {
                      setClientName(client.name);
                      setClientPhone(client.phone);
                      if (client.email) setClientEmail(client.email);
                      setSelectedClientId(client.id);
                    }}
                    selectedClientId={selectedClientId}
                    onClearSelectedClient={() => setSelectedClientId(null)}
                    studioId={currentStudio?.id || null}
                    photographerId={user?.id || null}
                    placeholder="VD: Anh Nam & Chị Linh"
                    inputClassName="w-full bg-slate-50/90 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 text-xs transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-slate-700 dark:text-zinc-300 font-bold flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-orange-500" /> Số Điện Thoại (Zalo) *
                  </label>
                  <ClientAutocompleteInput
                    mode="phone"
                    required
                    value={clientPhone}
                    onValueChange={val => {
                      setClientPhone(val);
                      if (selectedClientId) setSelectedClientId(null);
                    }}
                    onSelectClient={(client: ClientSuggestionItem) => {
                      setClientName(client.name);
                      setClientPhone(client.phone);
                      if (client.email) setClientEmail(client.email);
                      setSelectedClientId(client.id);
                    }}
                    selectedClientId={selectedClientId}
                    onClearSelectedClient={() => setSelectedClientId(null)}
                    studioId={currentStudio?.id || null}
                    photographerId={user?.id || null}
                    placeholder="VD: 09xx xxx xxx"
                    inputClassName="w-full bg-slate-50/90 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 text-xs font-sans tabular-nums transition-all"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs text-slate-700 dark:text-zinc-300 font-bold flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-orange-500" /> Tiêu Đề Báo Giá (Hiển thị đầu thư)
                  </label>
                  <input
                    type="text"
                    value={sessionTitle}
                    onChange={e => setSessionTitle(e.target.value)}
                    placeholder="VD: Gói Chụp Chân Dung / Phóng Sự Cưới"
                    className="w-full bg-slate-50/90 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 text-xs transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-slate-700 dark:text-zinc-300 font-bold flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-orange-500" /> Ngày Chụp (Event Date) *
                  </label>
                  <input
                    type="date"
                    required
                    value={eventDate}
                    onChange={e => setEventDate(e.target.value)}
                    className="w-full bg-slate-50/90 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700 hover:border-slate-300 dark:hover:border-zinc-600 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-white font-mono [color-scheme:light] dark:[color-scheme:dark] focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 text-xs transition-all"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs text-slate-700 dark:text-zinc-300 font-bold flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-orange-500" /> Khung Giờ (Start - End)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="time"
                      value={startTime}
                      onChange={e => setStartTime(e.target.value)}
                      className="bg-slate-50/90 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700 hover:border-slate-300 dark:hover:border-zinc-600 rounded-xl px-2.5 py-2.5 text-slate-900 dark:text-white font-mono text-center [color-scheme:light] dark:[color-scheme:dark] focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 text-xs transition-all"
                    />
                    <input
                      type="time"
                      value={endTime}
                      onChange={e => setEndTime(e.target.value)}
                      className="bg-slate-50/90 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700 hover:border-slate-300 dark:hover:border-zinc-600 rounded-xl px-2.5 py-2.5 text-slate-900 dark:text-white font-mono text-center [color-scheme:light] dark:[color-scheme:dark] focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 text-xs transition-all"
                    />
                  </div>
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs text-slate-700 dark:text-zinc-300 font-bold flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-orange-500" /> Địa Điểm Chụp
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={e => setLocation(e.target.value)}
                    placeholder="VD: Tại Studio hoặc địa điểm khách yêu cầu"
                    className="w-full bg-slate-50/90 dark:bg-zinc-800/80 border border-slate-200 dark:border-zinc-700 rounded-xl px-3.5 py-2.5 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 text-xs transition-all"
                  />
                </div>
              </div>

              {/* 3. Phân bổ Thiết Bị & Quét Xung Đột (USP 1) */}
              <div className="space-y-3 p-4 rounded-2xl bg-slate-50/70 dark:bg-zinc-800/40 border border-slate-200/80 dark:border-zinc-700/80">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-slate-800 dark:text-zinc-200 font-bold flex items-center gap-2">
                    <Camera className="w-4 h-4 text-orange-500" />
                    <span>3. Thiết Bị & Nhân Sự Sử Dụng:</span>
                  </label>
                  <span className="text-[11px] text-slate-500 dark:text-zinc-400 font-medium">
                    Đã chọn {selectedGears.length} mục
                  </span>
                </div>

                {isLoadingGears ? (
                  <p className="text-xs text-slate-500 dark:text-zinc-400 py-2 italic flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-orange-500" />
                    <span>Đang tải danh sách thiết bị...</span>
                  </p>
                ) : gearsList.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-zinc-400 italic py-1">
                    Chưa có thiết bị nào được khai báo cho tài khoản này. Bạn vẫn có thể tạo lịch chụp bình thường.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {gearsList.map(gear => {
                      const isChecked = selectedGears.includes(gear.id);
                      return (
                        <label
                          key={gear.id}
                          className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer select-none transition-all ${
                            isChecked
                              ? 'border-orange-500/70 bg-orange-50 dark:bg-orange-500/15 text-orange-700 dark:text-orange-200 ring-1 ring-orange-500/25'
                              : 'bg-white dark:bg-zinc-800/80 border-slate-200 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 hover:border-orange-300 dark:hover:border-zinc-600'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleGear(gear.id)}
                            className="rounded border-slate-300 dark:border-zinc-600 text-orange-600 focus:ring-0 focus:ring-offset-0 bg-white dark:bg-zinc-900"
                          />
                          <span className="truncate text-[11px] font-medium" title={gear.name}>
                            {gear.name}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}

                {/* CẢNH BÁO XUNG ĐỘT (RED FLAG BANNER - USP 1) */}
                {conflictResult.hasConflict && (
                  <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/80 border border-rose-200 dark:border-rose-500/50 text-rose-700 dark:text-rose-200 space-y-2 animate-fadeIn">
                    <div className="flex items-center gap-2 font-bold text-xs text-rose-600 dark:text-rose-300">
                      <ShieldAlert className="w-4 h-4 text-rose-500 dark:text-rose-400 flex-shrink-0 animate-pulse" />
                      <span>CẢNH BÁO ĐỤNG THIẾT BỊ / NHÂN SỰ CÙNG NGÀY {eventDate}:</span>
                    </div>

                    <ul className="space-y-1 text-[11px] pl-6 list-disc">
                      {conflictResult.conflicts.map((c, i) => (
                        <li key={i}>
                          <strong className="text-rose-800 dark:text-rose-100">{c.gear.name}</strong> đã được xếp cho
                          show{' '}
                          <span className="font-bold text-orange-600 dark:text-amber-300">
                            "{c.conflictingBooking.clientName}"
                          </span>{' '}
                          (Chi phí thuê ngoài ước tính: {c.gear.rentalCost.toLocaleString('vi-VN')} đ)
                        </li>
                      ))}
                    </ul>

                    <div className="pt-1 flex items-center justify-between gap-2">
                      <span className="text-[10px] text-rose-600 dark:text-rose-300">
                        Tổng phụ phí phát sinh: +
                        {conflictResult.totalAdditionalRentalCost.toLocaleString('vi-VN')} đ
                      </span>
                      <button
                        type="button"
                        onClick={handleApplyRentalCost}
                        className="px-3 py-1.5 rounded-xl bg-orange-600 hover:bg-orange-500 text-white font-bold text-[11px] transition-all shadow-xs cursor-pointer"
                      >
                        + Tự động cộng vào báo giá
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* 4. Giá Gói & Tiền Cọc */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-slate-50/70 dark:bg-zinc-800/40 border border-slate-200/80 dark:border-zinc-700/80">
                <div className="space-y-1">
                  <label className="text-xs text-slate-600 dark:text-zinc-400 font-bold block">
                    Giá Trọn Gói (VNĐ)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    step="any"
                    value={packagePrice ? formatCurrencyVND(packagePrice) : ''}
                    onChange={e => setPackagePrice(parseCurrencyVND(e.target.value))}
                    placeholder="VD: 5.000.000"
                    className="w-full bg-white dark:bg-zinc-800/90 border border-slate-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-orange-600 dark:text-orange-400 font-mono font-bold tabular-nums focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-slate-600 dark:text-zinc-400 font-bold block">
                    Tỷ Lệ Cọc (%)
                  </label>
                  <select
                    value={depositPercentage}
                    onChange={e => setDepositPercentage(Number(e.target.value))}
                    className="w-full bg-white dark:bg-zinc-800/90 border border-slate-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-slate-900 dark:text-white font-mono focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 text-xs cursor-pointer"
                  >
                    <option value={20}>20%</option>
                    <option value={30}>30% (Khuyên dùng)</option>
                    <option value={40}>40%</option>
                    <option value={50}>50% (Tiêu chuẩn)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-slate-600 dark:text-zinc-400 font-bold block">
                    Tiền Cọc Cần Chuyển ({depositPercentage}%)
                  </label>
                  <div className="bg-white dark:bg-zinc-800/90 border border-slate-200 dark:border-zinc-700 rounded-xl px-3 py-2 text-emerald-600 dark:text-emerald-400 font-mono font-bold tabular-nums text-xs flex items-center h-[34px]">
                    {depositAmount.toLocaleString('vi-VN')} đ
                  </div>
                </div>
              </div>

              {/* Footer buttons */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700 font-semibold cursor-pointer transition-colors"
                >
                  Hủy Bỏ
                </button>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-600 hover:to-amber-600 text-white font-bold flex items-center gap-2 shadow-md shadow-orange-500/20 transition-all hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50 cursor-pointer"
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Đang lưu...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Tạo & Xuất Link Báo Giá</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
