import React, { useState, useEffect, useMemo } from 'react';
import {
  CalendarEvent,
  GearItem,
  ExpenseItem,
  StudioMember,
  StaffInfo,
  CrewAssignmentItem,
  CrewRole,
} from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import {
  checkAssignedGearConflicts,
  checkAssignedStaffConflicts,
  DynamicGearConflict,
  StaffConflictDetail,
} from '../../lib/conflictScanner';
import { STANDARD_CATEGORIES, getCategoryConfig, normalizeCategory } from '../../utils/categoryConfig';
import { formatCurrencyVND, parseCurrencyVND } from '../../utils/currency';
import { formatShowCode } from '../../utils/showCode';
import { notifyBookingRescheduled } from '../../lib/telegramNotifier';
import { ClientAutocompleteInput, ClientSuggestionItem } from '../common/ClientAutocompleteInput';
import { resolveOrCreateClientId, normalizePhoneNumber, isValidRealPhone } from '../../utils/clientPhone';
import {
  X,
  Calendar,
  Clock,
  MapPin,
  Camera,
  CheckCircle2,
  AlertTriangle,
  Save,
  Loader2,
  ShieldAlert,
  Phone,
  Info,
  Search,
  Receipt,
  Plus,
  Trash2,
  Tag,
  Calculator,
  User,
  UserCheck,
  Download,
  ExternalLink,
  Link as LinkIcon,
  Copy,
  Check,
  Send,
  QrCode,
  Users,
  FolderOpen,
  DollarSign,
  Wallet,
  FileText,
  Sparkles,
} from 'lucide-react';
import { openZaloChat, generatePhotoDeliveryMessage } from '../../lib/zaloMessenger';
import { generateGoogleCalendarUrl, downloadIcsFile } from '../../utils/googleCalendarSync';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CREW_ROLE_CONFIG: Record<CrewRole, { label: string; badgeClass: string; dotColor: string }> = {
  lead_photographer: {
    label: 'Thợ chụp chính',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
    dotColor: 'bg-amber-500',
  },
  videographer: {
    label: 'Quay phim / Video',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    dotColor: 'bg-indigo-500',
  },
  makeup_artist: {
    label: 'Makeup & Hair',
    badgeClass: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200',
    dotColor: 'bg-fuchsia-500',
  },
  assistant: {
    label: 'Trợ lý / Ánh sáng',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
    dotColor: 'bg-sky-500',
  },
  retoucher: {
    label: 'Retoucher / Hậu kỳ',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dotColor: 'bg-emerald-500',
  },
  other: {
    label: 'Khác / Hỗ trợ',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
    dotColor: 'bg-slate-400',
  },
};

const INPUT_LIGHT_CLASS =
  'w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-300 text-xs font-sans text-slate-900 placeholder-slate-400 focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 transition-all';

interface Props {
  isOpen: boolean;
  booking: CalendarEvent | null;
  allBookings: CalendarEvent[];
  onClose: () => void;
  onBookingUpdated?: (updatedBooking: CalendarEvent) => void;
  onOpenDebtReminder?: (booking: CalendarEvent) => void;
}

export const BookingDetailModal: React.FC<Props> = ({
  isOpen,
  booking,
  allBookings,
  onClose,
  onBookingUpdated,
  onOpenDebtReminder,
}) => {
  const { user } = useAuth();
  const { currentStudio } = useWorkspace();
  const [activeTab, setActiveTab] = useState<'crew' | 'gears' | 'expenses'>('crew');
  const [gears, setGears] = useState<GearItem[]>([]);
  const [isLoadingGears, setIsLoadingGears] = useState(false);
  const [selectedGearIds, setSelectedGearIds] = useState<string[]>([]);
  const [isOverrideConfirmed, setIsOverrideConfirmed] = useState(false);
  const [gearSearch, setGearSearch] = useState('');
  const [gearCategory, setGearCategory] = useState<string>('all');

  // Reschedule & Client Info States
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('12:00');
  const [shootLocation, setShootLocation] = useState('');
  const [showNotes, setShowNotes] = useState('');

  // Google Drive Delivery States
  const [deliveryLink, setDeliveryLink] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [markAsDelivered, setMarkAsDelivered] = useState(false);
  const [copiedDriveLink, setCopiedDriveLink] = useState(false);

  // Staff Assignment States
  const [assignedPhotographerId, setAssignedPhotographerId] = useState<string>('');
  const [assignedMakeupId, setAssignedMakeupId] = useState<string>('');
  const [studioMembers, setStudioMembers] = useState<StudioMember[]>([]);

  // Crew & Payroll States
  const [crewMembers, setCrewMembers] = useState<CrewAssignmentItem[]>([]);
  const [newCrewRole, setNewCrewRole] = useState<CrewRole>('assistant');
  const [newCrewName, setNewCrewName] = useState<string>('');
  const [newCrewFee, setNewCrewFee] = useState<number | string>('');
  const [newCrewFeeType, setNewCrewFeeType] = useState<'fixed' | 'percent'>('fixed');
  const [newCrewPhone, setNewCrewPhone] = useState<string>('');
  const [newCrewMemberUserId, setNewCrewMemberUserId] = useState<string>('');

  // Category & Package Type States
  const [selectedCategory, setSelectedCategory] = useState<string>('portrait');
  const [packageType, setPackageType] = useState<string>('');
  const [studioPackages, setStudioPackages] = useState<Array<{ id: string; name: string; price: number }>>([]);

  // Direct Financial & Package Pricing States
  const [packagePrice, setPackagePrice] = useState<number>(booking?.packagePrice || 0);
  const [paidAmount, setPaidAmount] = useState<number>(
    booking?.paidAmount && booking.paidAmount > 0
      ? booking.paidAmount
      : (booking?.depositAmount || 0)
  );

  // Job Costing States
  const [expenseItems, setExpenseItems] = useState<ExpenseItem[]>([]);
  const [newExpenseName, setNewExpenseName] = useState('');
  const [newExpenseAmount, setNewExpenseAmount] = useState<number | string>('');

  const [isSaving, setIsSaving] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  // Fetch danh sách gói chụp của studio từ bảng packages
  useEffect(() => {
    const fetchStudioPackages = async () => {
      if (!isSupabaseConfigured) return;
      try {
        let query = supabase.from('packages').select('id, name, price').eq('is_active', true);
        if (booking?.studio_id) {
          query = query.eq('studio_id', booking.studio_id);
        } else if (booking?.photographer_id) {
          query = query.eq('photographer_id', booking.photographer_id);
        }
        const { data, error } = await query;
        if (!error && Array.isArray(data) && data.length > 0) {
          setStudioPackages(data);
        }
      } catch (err) {
        console.warn('Lỗi khi fetch packages cho BookingDetailModal:', err);
      }
    };

    fetchStudioPackages();
  }, [booking?.studio_id, booking?.photographer_id]);

  // Sync states whenever booking changes
  useEffect(() => {
    if (booking) {
      setSelectedClientId(booking.client_id || null);
      setClientName(booking.clientName || '');
      setClientPhone(booking.clientPhone || '');
      setEventDate(booking.eventDate ? booking.eventDate.substring(0, 10) : '');
      setStartTime(booking.startTime ? booking.startTime.substring(0, 5) : '08:00');
      setEndTime(booking.endTime ? booking.endTime.substring(0, 5) : '12:00');
      setShootLocation(booking.location || '');
      setShowNotes(booking.notes || '');

      setSelectedGearIds(booking.assignedGears || []);
      setIsOverrideConfirmed(false);
      setExpenseItems(booking.expenseDetails || []);
      setNewExpenseName('');
      setNewExpenseAmount('');
      setAssignedPhotographerId(booking.photographer_id || booking.photographer?.id || '');
      setAssignedMakeupId(booking.makeup_artist_id || booking.makeup_artist?.id || '');
      setSelectedCategory(normalizeCategory(booking.category || booking.sessionType));
      setPackageType(booking.package_type || '');
      setPackagePrice(booking.packagePrice || 0);
      setPaidAmount(
        booking.paidAmount && booking.paidAmount > 0 ? booking.paidAmount : (booking.depositAmount || 0)
      );
      setDeliveryLink(booking.drive_delivery_link || '');
      setDeliveryNotes(booking.delivery_notes || '');
      setDeliveryDate(
        booking.delivery_date
          ? booking.delivery_date.substring(0, 10)
          : new Date().toISOString().substring(0, 10)
      );
      setMarkAsDelivered(
        booking.status === 'da_tra_file' ||
          booking.status === 'done' ||
          booking.status === 'hoan_thanh'
      );
      setCopiedDriveLink(false);

      if (booking.crew_assignments && booking.crew_assignments.length > 0) {
        setCrewMembers(booking.crew_assignments);
      } else {
        const initialCrew: CrewAssignmentItem[] = [];
        if (booking.photographer?.full_name || booking.photographer_id) {
          initialCrew.push({
            id: 'crew-photo-' + Date.now(),
            user_id: booking.photographer_id || booking.photographer?.id,
            role: 'lead_photographer',
            name: booking.photographer?.full_name || 'Thợ chụp chính',
            phone: booking.photographer?.phone || '',
            fee: 30,
            fee_type: 'percent',
            is_paid: false,
          });
        }
        if (booking.makeup_artist?.full_name || booking.makeup_artist_id) {
          initialCrew.push({
            id: 'crew-mua-' + Date.now(),
            user_id: booking.makeup_artist_id || booking.makeup_artist?.id,
            role: 'makeup_artist',
            name: booking.makeup_artist?.full_name || 'Thợ Makeup',
            phone: booking.makeup_artist?.phone || '',
            fee: 500000,
            fee_type: 'fixed',
            is_paid: false,
          });
        }
        setCrewMembers(initialCrew);
      }
    }
  }, [booking]);

  // Fetch studio members (Photographers & Makeup Artists)
  useEffect(() => {
    if (!isOpen) return;

    const fetchStudioStaff = async () => {
      try {
        if (isSupabaseConfigured && currentStudio && UUID_REGEX.test(currentStudio.id)) {
          const { data, error } = await supabase
            .from('studio_members')
            .select(`
              id,
              studio_id,
              user_id,
              role,
              status,
              facebook_url,
              is_verified,
              users:user_id (
                id,
                full_name,
                avatar_url,
                phone,
                email,
                facebook_url,
                is_verified
              )
            `)
            .eq('studio_id', currentStudio.id)
            .eq('status', 'approved');

          if (!error && data && data.length > 0) {
            setStudioMembers(
              data.map((r: any) => ({
                id: r.id,
                studio_id: r.studio_id,
                user_id: r.user_id,
                role: r.role,
                status: r.status,
                facebook_url: r.facebook_url || r.users?.facebook_url || null,
                is_verified: r.is_verified || r.users?.is_verified || false,
                user: r.users
                  ? {
                      ...r.users,
                      facebook_url: r.users.facebook_url || r.facebook_url || null,
                      is_verified: r.users.is_verified || r.is_verified || false,
                    }
                  : undefined,
              }))
            );
            return;
          }
        }

        // Demo / Fallback Staff (không chèn ảnh AI)
        if (!isSupabaseConfigured) {
          setStudioMembers([
            {
              id: 'sm-p1',
              studio_id: 'studio-1',
              user_id: 'u-photo-1',
              role: 'photographer',
              status: 'approved',
              is_verified: true,
              user: {
                id: 'u-photo-1',
                full_name: 'Thợ Chụp Chính',
                email: 'photo@lensy.io',
                phone: '0901234567',
                is_verified: true,
              },
            },
            {
              id: 'sm-m1',
              studio_id: 'studio-1',
              user_id: 'u-mua-1',
              role: 'makeup_artist',
              status: 'approved',
              user: {
                id: 'u-mua-1',
                full_name: 'Chuyên Viên Makeup',
                email: 'mua@lensy.io',
                phone: '0988776655',
              },
            },
          ]);
        } else {
          setStudioMembers([]);
        }
      } catch (err) {
        console.warn('Lỗi khi tải nhân sự Studio:', err);
      }
    };

    fetchStudioStaff();
  }, [isOpen, currentStudio]);

  // Fetch gears of Studio Workspace & Photographer
  useEffect(() => {
    if (!isOpen) return;

    const loadGears = async () => {
      setIsLoadingGears(true);
      try {
        if (isSupabaseConfigured) {
          let query = supabase.from('gears').select('*').order('created_at', { ascending: false });
          const validStudioId = currentStudio && UUID_REGEX.test(currentStudio.id) ? currentStudio.id : null;
          const validUserId = user && UUID_REGEX.test(user.id) ? user.id : null;

          if (validStudioId && validUserId) {
            query = query.or(`studio_id.eq.${validStudioId},photographer_id.eq.${validUserId}`);
          } else if (validStudioId) {
            query = query.eq('studio_id', validStudioId);
          } else if (validUserId) {
            query = query.eq('photographer_id', validUserId);
          }

          const { data, error } = await query;
          if (error) throw error;
          setGears(data || []);
        } else {
          setGears([]);
        }
      } catch (err: any) {
        console.error('Lỗi khi tải danh sách thiết bị:', err);
        setGears([]);
      } finally {
        setIsLoadingGears(false);
      }
    };

    loadGears();
  }, [isOpen, user, currentStudio]);

  // Đồng bộ 2 chiều khi Admin đổi Thợ Chụp trong Dropdown
  const handleSelectPhotographerDropdown = (newPhotoId: string) => {
    setAssignedPhotographerId(newPhotoId);
    if (!newPhotoId) return;

    const memberObj = studioMembers.find(m => m.user_id === newPhotoId || m.id === newPhotoId);
    const memberName = memberObj?.user?.full_name || 'Thợ chụp chính';
    const memberPhone = memberObj?.user?.phone || '';

    setCrewMembers(prev => {
      const existingIdx = prev.findIndex(m => m.role === 'lead_photographer');
      if (existingIdx >= 0) {
        const updated = [...prev];
        updated[existingIdx] = {
          ...updated[existingIdx],
          user_id: newPhotoId,
          name: memberName,
          phone: memberPhone,
        };
        return updated;
      }
      return [
        {
          id: 'crew-photo-' + Date.now(),
          user_id: newPhotoId,
          role: 'lead_photographer',
          name: memberName,
          phone: memberPhone,
          fee: 30,
          fee_type: 'percent',
          is_paid: false,
        },
        ...prev,
      ];
    });
  };

  // Đồng bộ 2 chiều khi Admin đổi Thợ Makeup trong Dropdown
  const handleSelectMakeupDropdown = (newMuaId: string) => {
    setAssignedMakeupId(newMuaId);
    if (!newMuaId) return;

    const memberObj = studioMembers.find(m => m.user_id === newMuaId || m.id === newMuaId);
    const memberName = memberObj?.user?.full_name || 'Thợ Makeup';
    const memberPhone = memberObj?.user?.phone || '';

    setCrewMembers(prev => {
      const existingIdx = prev.findIndex(m => m.role === 'makeup_artist');
      if (existingIdx >= 0) {
        const updated = [...prev];
        updated[existingIdx] = {
          ...updated[existingIdx],
          user_id: newMuaId,
          name: memberName,
          phone: memberPhone,
        };
        return updated;
      }
      return [
        ...prev,
        {
          id: 'crew-mua-' + Date.now(),
          user_id: newMuaId,
          role: 'makeup_artist',
          name: memberName,
          phone: memberPhone,
          fee: 500000,
          fee_type: 'fixed',
          is_paid: false,
        },
      ];
    });
  };

  // Quét xung đột lịch Nhân sự theo ngày + khung giờ ĐANG CHỈNH SỬA
  const activeStaffConflicts: StaffConflictDetail[] = useMemo(() => {
    if (!booking) return [];
    const staffToCheck: Array<{ userId?: string | null; name: string; roleLabel: string }> = [];

    if (assignedPhotographerId) {
      const m = studioMembers.find(s => s.user_id === assignedPhotographerId || s.id === assignedPhotographerId);
      staffToCheck.push({
        userId: assignedPhotographerId,
        name: m?.user?.full_name || booking.photographer?.full_name || 'Thợ chụp chính',
        roleLabel: 'Thợ chụp chính',
      });
    }

    if (assignedMakeupId) {
      const m = studioMembers.find(s => s.user_id === assignedMakeupId || s.id === assignedMakeupId);
      staffToCheck.push({
        userId: assignedMakeupId,
        name: m?.user?.full_name || booking.makeup_artist?.full_name || 'Thợ Makeup (MUA)',
        roleLabel: 'Thợ Makeup (MUA)',
      });
    }

    crewMembers.forEach(cm => {
      if (
        cm.user_id &&
        cm.user_id !== assignedPhotographerId &&
        cm.user_id !== assignedMakeupId
      ) {
        const conf = CREW_ROLE_CONFIG[cm.role] || CREW_ROLE_CONFIG.other;
        staffToCheck.push({
          userId: cm.user_id,
          name: cm.name,
          roleLabel: conf.label,
        });
      }
    });

    return checkAssignedStaffConflicts(
      eventDate || booking.eventDate,
      booking.id,
      staffToCheck,
      allBookings,
      startTime || booking.startTime,
      endTime || booking.endTime
    );
  }, [booking, eventDate, startTime, endTime, assignedPhotographerId, assignedMakeupId, crewMembers, studioMembers, allBookings]);

  if (!isOpen || !booking) return null;

  const effectiveEventDate = eventDate || booking.eventDate;
  const effectiveStartTime = startTime || booking.startTime || '08:00';
  const effectiveEndTime = endTime || booking.endTime || '12:00';
  const effectiveLocation = shootLocation.trim() || booking.location || 'Tại Studio';
  const effectiveClientName = clientName.trim() || booking.clientName;

  const isRescheduled =
    effectiveEventDate !== (booking.eventDate || '').substring(0, 10) ||
    effectiveStartTime !== (booking.startTime || '').substring(0, 5) ||
    effectiveEndTime !== (booking.endTime || '').substring(0, 5);

  const previewBooking: CalendarEvent = {
    ...booking,
    clientName: effectiveClientName,
    clientPhone: clientPhone.trim(),
    eventDate: effectiveEventDate,
    startTime: effectiveStartTime,
    endTime: effectiveEndTime,
    location: effectiveLocation,
  };

  // Kiểm tra nhanh 1 nhân sự trong dropdown có đang kẹt show khác không
  const getStaffBusyNote = (staffUserId: string): string => {
    const conflicts = checkAssignedStaffConflicts(
      effectiveEventDate,
      booking.id,
      [{ userId: staffUserId, name: '', roleLabel: '' }],
      allBookings,
      effectiveStartTime,
      effectiveEndTime
    );
    if (conflicts.length === 0) return '';
    const first = conflicts[0];
    return first.severity === 'hard'
      ? ` — ⚠️ Trùng giờ show "${first.conflictingClientName}" (${first.timeRange})`
      : ` — Có lịch ca ${first.timeRange}`;
  };

  // Quét xung đột thiết bị theo ngày + khung giờ ĐANG CHỈNH SỬA
  const activeConflicts: DynamicGearConflict[] = checkAssignedGearConflicts(
    effectiveEventDate,
    booking.id,
    selectedGearIds,
    allBookings,
    gears,
    effectiveStartTime,
    effectiveEndTime
  );

  const getSingleGearConflict = (gearId: string): DynamicGearConflict | null => {
    const res = checkAssignedGearConflicts(
      effectiveEventDate,
      booking.id,
      [gearId],
      allBookings,
      gears,
      effectiveStartTime,
      effectiveEndTime
    );
    return res.length > 0 ? res[0] : null;
  };

  const handleToggleGear = (gearId: string) => {
    setSelectedGearIds(prev =>
      prev.includes(gearId) ? prev.filter(id => id !== gearId) : [...prev, gearId]
    );
  };

  // Hạch toán chi phí
  const EXPENSE_PRESETS = [
    { name: 'Makeup Artist', amount: 1500000 },
    { name: 'Grab / Di chuyển', amount: 300000 },
    { name: 'Thuê phim trường / Studio', amount: 1200000 },
    { name: 'Trợ lý ánh sáng (Second)', amount: 600000 },
    { name: 'In album / Ép gỗ', amount: 800000 },
    { name: 'Ăn uống / Cơm đoàn', amount: 250000 },
  ];

  const handleAddExpense = (presetName?: string, presetAmount?: number) => {
    const title = (presetName !== undefined ? presetName : newExpenseName).trim();
    const cost = presetAmount !== undefined ? presetAmount : (Number(newExpenseAmount) || 0);

    if (!title) {
      setToastMessage({ type: 'error', text: 'Vui lòng nhập tên khoản chi (VD: Makeup, Taxi...)' });
      return;
    }
    if (cost <= 0) {
      setToastMessage({ type: 'error', text: 'Số tiền chi phí phải lớn hơn 0 đ.' });
      return;
    }

    const newItem: ExpenseItem = {
      id: 'exp-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
      name: title,
      amount: cost,
    };

    setExpenseItems(prev => [...prev, newItem]);
    setNewExpenseName('');
    setNewExpenseAmount('');
    setToastMessage({ type: 'success', text: `Đã thêm khoản chi: "${title}" (${cost.toLocaleString('vi-VN')} đ)` });
  };

  const handleRemoveExpense = (index: number) => {
    const item = expenseItems[index];
    setExpenseItems(prev => prev.filter((_, i) => i !== index));
    if (item) {
      setToastMessage({ type: 'success', text: `Đã xóa khoản chi "${item.name}"` });
    }
  };

  // Phân công Ê-kíp
  const handleAddCrewMember = () => {
    let name = newCrewName.trim();
    let phone = newCrewPhone.trim();
    const userId = newCrewMemberUserId || undefined;

    if (newCrewMemberUserId) {
      const found = studioMembers.find(m => m.user_id === newCrewMemberUserId || m.id === newCrewMemberUserId);
      if (found) {
        name = found.user?.full_name || name || 'Thành viên Studio';
        phone = found.user?.phone || phone;
      }
    }

    if (!name) {
      setToastMessage({ type: 'error', text: 'Vui lòng nhập tên nhân sự hoặc chọn từ danh sách Studio.' });
      return;
    }

    let parsedFeeType: 'fixed' | 'percent' = newCrewFeeType;
    let feeNum = 0;
    const rawFeeStr = String(newCrewFee || '').trim();

    if (rawFeeStr.includes('%')) {
      parsedFeeType = 'percent';
      feeNum = parseFloat(rawFeeStr.replace('%', '').trim()) || 0;
    } else if (parsedFeeType === 'percent') {
      feeNum = parseFloat(rawFeeStr) || 0;
    } else {
      feeNum = parseCurrencyVND(rawFeeStr) || parseFloat(rawFeeStr) || 0;
    }

    const newMember: CrewAssignmentItem = {
      id: 'crew-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
      user_id: userId,
      role: newCrewRole,
      name,
      phone,
      fee: feeNum,
      fee_type: parsedFeeType,
      is_paid: false,
    };

    setCrewMembers(prev => [...prev, newMember]);
    if (newCrewRole === 'lead_photographer' && userId) {
      setAssignedPhotographerId(userId);
    } else if (newCrewRole === 'makeup_artist' && userId) {
      setAssignedMakeupId(userId);
    }

    setNewCrewName('');
    setNewCrewPhone('');
    setNewCrewFee('');
    setNewCrewMemberUserId('');
    setToastMessage({ type: 'success', text: `Đã thêm ${name} vào ê-kíp show!` });
  };

  const handleRemoveCrewMember = (id?: string) => {
    setCrewMembers(prev => prev.filter(m => m.id !== id));
    setToastMessage({ type: 'success', text: 'Đã gỡ nhân sự khỏi ê-kíp.' });
  };

  const handleToggleCrewPaid = (id?: string) => {
    setCrewMembers(prev =>
      prev.map(m => (m.id === id ? { ...m, is_paid: !m.is_paid } : m))
    );
  };

  const handleCopyVietQrTransfer = (member: CrewAssignmentItem) => {
    const calculatedFee =
      member.fee_type === 'percent'
        ? Math.round((packagePrice * Number(member.fee || 0)) / 100)
        : Number(member.fee || 0);

    const transferContent = `Thu lao show ${effectiveClientName} ngay ${effectiveEventDate}`;
    const textToCopy = `Thù lao: ${calculatedFee.toLocaleString('vi-VN')} đ | Nội dung CK: ${transferContent}`;
    navigator.clipboard.writeText(textToCopy);
    setToastMessage({ type: 'success', text: `Đã sao chép cú pháp chuyển khoản thù lao cho ${member.name}!` });
  };

  const handleCopyDriveLink = () => {
    const cleanLink = deliveryLink.trim();
    if (!cleanLink) {
      setToastMessage({ type: 'error', text: 'Vui lòng dán đường dẫn Google Drive trước khi sao chép.' });
      return;
    }
    navigator.clipboard.writeText(cleanLink);
    setCopiedDriveLink(true);
    setTimeout(() => setCopiedDriveLink(false), 2500);
    setToastMessage({ type: 'success', text: 'Đã sao chép link Google Drive để gửi cho khách hàng!' });
  };

  // Tính toán tài chính
  const totalExpenses = expenseItems.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  const totalCrewCost = crewMembers.reduce((sum, member) => {
    if (member.fee_type === 'percent') {
      return sum + Math.round((packagePrice * Number(member.fee || 0)) / 100);
    }
    return sum + Number(member.fee || 0);
  }, 0);

  const paidCrewCost = crewMembers
    .filter(m => m.is_paid)
    .reduce((sum, member) => {
      if (member.fee_type === 'percent') {
        return sum + Math.round((packagePrice * Number(member.fee || 0)) / 100);
      }
      return sum + Number(member.fee || 0);
    }, 0);

  const unpaidCrewCost = Math.max(0, totalCrewCost - paidCrewCost);
  const combinedTotalCost = totalExpenses + totalCrewCost;

  const effectivePaid = Number(paidAmount || 0);
  const netProfit = effectivePaid - combinedTotalCost;
  const projectedNetProfit = packagePrice - combinedTotalCost;
  const profitMargin = packagePrice > 0 ? Math.round((projectedNetProfit / packagePrice) * 100) : 0;
  const remainingDebt = Math.max(0, packagePrice - effectivePaid);

  // Lưu toàn bộ thông tin lịch chụp, thời gian/địa điểm, gói dịch vụ, link Drive, thiết bị, chi phí & nhân sự
  const handleSaveAssignedGears = async () => {
    if (!clientName.trim()) {
      setToastMessage({ type: 'error', text: 'Vui lòng nhập Tên khách hàng trước khi lưu.' });
      return;
    }

    if (!eventDate) {
      setToastMessage({ type: 'error', text: 'Vui lòng chọn Ngày chụp (Event Date) trước khi lưu.' });
      return;
    }

    if (activeConflicts.length > 0 && !isOverrideConfirmed) {
      setToastMessage({
        type: 'error',
        text: `Lưu bị chặn! Thiết bị vừa chọn bị trùng với lịch khác cùng ngày (${effectiveEventDate}). Vui lòng gỡ thiết bị hoặc tích chọn xác nhận ghi đè để tiếp tục.`,
      });
      return;
    }

    setIsSaving(true);
    try {
      const canonicalCategory = normalizeCategory(selectedCategory);
      const cleanDriveLink = deliveryLink.trim();
      const shouldDeliverStatus = markAsDelivered;
      const nextStatus =
        shouldDeliverStatus && booking.status !== 'done' && booking.status !== 'hoan_thanh'
          ? 'da_tra_file'
          : booking.status;

      const leadPhoto = crewMembers.find(m => m.role === 'lead_photographer');
      const makeupArtist = crewMembers.find(m => m.role === 'makeup_artist');
      const finalPhotoId = assignedPhotographerId || leadPhoto?.user_id || null;
      const finalMakeupId = assignedMakeupId || makeupArtist?.user_id || null;

      const normalizedStartTime = effectiveStartTime.length === 5 ? `${effectiveStartTime}:00` : effectiveStartTime;
      const normalizedEndTime = effectiveEndTime.length === 5 ? `${effectiveEndTime}:00` : effectiveEndTime;
      const displayStartTime = normalizedStartTime.substring(0, 5);
      const displayEndTime = normalizedEndTime.substring(0, 5);
      const cleanedClientName = clientName.trim();
      const normalizedPhone = normalizePhoneNumber(clientPhone);
      const cleanedClientPhone = isValidRealPhone(normalizedPhone) ? normalizedPhone : clientPhone.trim();
      const cleanedLocation = shootLocation.trim() || 'Tại Studio';
      const cleanedNotes = showNotes.trim() || null;

      const resolvedClientId = await resolveOrCreateClientId({
        selectedClientId: selectedClientId || booking.client_id || null,
        studioId: currentStudio?.id || booking.studio_id || null,
        photographerId: finalPhotoId || user?.id || null,
        name: cleanedClientName,
        phone: cleanedClientPhone,
      });

      const prevDate = (booking.eventDate || '').substring(0, 10);
      const prevStart = (booking.startTime || '').substring(0, 5);
      const hasScheduleChanged = eventDate !== prevDate || displayStartTime !== prevStart;

      if (isSupabaseConfigured) {
        const updatePayload: any = {
          client_id: resolvedClientId || null,
          client_name: cleanedClientName,
          client_phone: cleanedClientPhone,
          event_date: eventDate,
          start_time: normalizedStartTime,
          end_time: normalizedEndTime,
          location: cleanedLocation,
          notes: cleanedNotes,
          package_price: packagePrice,
          deposit_amount: paidAmount,
          paid_amount: paidAmount,
          assigned_gears: selectedGearIds,
          expenses: combinedTotalCost,
          expense_details: expenseItems,
          crew_assignments: crewMembers,
          photographer_id: finalPhotoId,
          makeup_artist_id: finalMakeupId,
          category: canonicalCategory,
          session_type: canonicalCategory,
          package_type: packageType.trim() || null,
          drive_delivery_link: cleanDriveLink || null,
          delivery_notes: deliveryNotes.trim() || null,
          delivery_date: deliveryDate ? new Date(deliveryDate).toISOString() : null,
          status: nextStatus,
          updated_at: new Date().toISOString(),
        };

        let { error } = await supabase
          .from('bookings')
          .update(updatePayload)
          .eq('id', booking.id);

        if (error && (error.message.includes('crew_assignments') || error.message.includes('proofing_session'))) {
          console.warn('Cột mới chưa có trên DB, cập nhật bỏ qua cột này:', error.message);
          delete updatePayload.crew_assignments;
          const retry = await supabase.from('bookings').update(updatePayload).eq('id', booking.id);
          error = retry.error;
        }

        if (error) {
          console.warn('Lỗi lưu chi tiết booking, thử lại phương án dự phòng:', error);
          const { error: fallbackErr } = await supabase
            .from('bookings')
            .update({
              client_id: resolvedClientId || null,
              client_name: cleanedClientName,
              client_phone: cleanedClientPhone,
              event_date: eventDate,
              start_time: normalizedStartTime,
              end_time: normalizedEndTime,
              location: cleanedLocation,
              notes: cleanedNotes,
              package_price: packagePrice,
              deposit_amount: paidAmount,
              paid_amount: paidAmount,
              assigned_gears: selectedGearIds,
              expenses: combinedTotalCost,
              expense_details: expenseItems,
              photographer_id: finalPhotoId,
              makeup_artist_id: finalMakeupId,
              session_type: canonicalCategory,
              drive_delivery_link: cleanDriveLink || null,
              delivery_notes: deliveryNotes.trim() || null,
              delivery_date: deliveryDate ? new Date(deliveryDate).toISOString() : null,
              status: nextStatus,
              updated_at: new Date().toISOString(),
            })
            .eq('id', booking.id);
          if (fallbackErr) throw fallbackErr;
        }
      }

      const assignedPhotoMember = studioMembers.find(
        m => m.user_id === finalPhotoId || m.id === finalPhotoId
      );
      const assignedMuaMember = studioMembers.find(
        m => m.user_id === finalMakeupId || m.id === finalMakeupId
      );

      const updatedPhotoInfo: StaffInfo | null = assignedPhotoMember?.user
        ? {
            id: assignedPhotoMember.user_id,
            full_name: assignedPhotoMember.user.full_name,
            avatar_url: assignedPhotoMember.user.avatar_url,
            phone: assignedPhotoMember.user.phone,
            email: assignedPhotoMember.user.email,
            is_verified: assignedPhotoMember.user.is_verified || assignedPhotoMember.is_verified || false,
            facebook_url: assignedPhotoMember.user.facebook_url || assignedPhotoMember.facebook_url || null,
          }
        : finalPhotoId
        ? booking.photographer || null
        : null;

      const updatedMuaInfo: StaffInfo | null = assignedMuaMember?.user
        ? {
            id: assignedMuaMember.user_id,
            full_name: assignedMuaMember.user.full_name,
            avatar_url: assignedMuaMember.user.avatar_url,
            phone: assignedMuaMember.user.phone,
            email: assignedMuaMember.user.email,
            is_verified: assignedMuaMember.user.is_verified || assignedMuaMember.is_verified || false,
            facebook_url: assignedMuaMember.user.facebook_url || assignedMuaMember.facebook_url || null,
          }
        : finalMakeupId
        ? booking.makeup_artist || null
        : null;

      const updated: CalendarEvent = {
        ...booking,
        client_id: resolvedClientId || booking.client_id,
        clientName: cleanedClientName,
        clientPhone: cleanedClientPhone,
        eventDate: eventDate,
        startTime: displayStartTime,
        endTime: displayEndTime,
        location: cleanedLocation,
        notes: cleanedNotes || undefined,
        packagePrice: packagePrice,
        depositAmount: paidAmount,
        paidAmount: paidAmount,
        remainingAmount: Math.max(0, packagePrice - paidAmount),
        category: canonicalCategory,
        sessionType: canonicalCategory as any,
        package_type: packageType.trim() || undefined,
        assignedGears: selectedGearIds,
        expenses: combinedTotalCost,
        expenseDetails: expenseItems,
        crew_assignments: crewMembers,
        photographer_id: finalPhotoId || undefined,
        makeup_artist_id: finalMakeupId || undefined,
        photographer: updatedPhotoInfo,
        makeup_artist: updatedMuaInfo,
        drive_delivery_link: cleanDriveLink || undefined,
        delivery_notes: deliveryNotes.trim() || undefined,
        delivery_date: deliveryDate ? new Date(deliveryDate).toISOString() : undefined,
        status: nextStatus,
      };

      if (onBookingUpdated) {
        onBookingUpdated(updated);
      }

      // Gửi thông báo Telegram Bot cho ekip khi ngày chụp hoặc giờ bắt đầu thay đổi
      if (hasScheduleChanged) {
        notifyBookingRescheduled(
          {
            clientName: cleanedClientName,
            clientPhone: cleanedClientPhone,
            oldEventDate: prevDate,
            newEventDate: eventDate,
            oldStartTime: prevStart,
            oldEndTime: (booking.endTime || '').substring(0, 5),
            newStartTime: displayStartTime,
            newEndTime: displayEndTime,
            location: cleanedLocation,
            quoteToken: booking.quoteToken,
          },
          currentStudio?.id || booking.studio_id || null,
          currentStudio?.name || 'Lensy Studio'
        ).catch(err => console.warn('Không thể gửi Telegram cập nhật lịch:', err));
      }

      setToastMessage({
        type: 'success',
        text:
          activeConflicts.length > 0
            ? 'Đã ghi đè thiết bị và lưu cập nhật lịch chụp thành công!'
            : hasScheduleChanged
            ? 'Đã cập nhật lịch chụp, đồng bộ thông báo & lưu toàn bộ thay đổi!'
            : 'Đã lưu lịch chụp, gói dịch vụ, link Drive, thiết bị & chi phí thành công!',
      });
    } catch (err: any) {
      console.error('Lỗi khi lưu booking:', err);
      setToastMessage({
        type: 'error',
        text: `Lỗi: ${err.message || 'Không thể lưu'}`,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-sm overflow-hidden p-2 sm:p-4 font-sans"
      onClick={onClose}
    >
      <div
        className="relative z-10 w-full max-w-full sm:max-w-3xl bg-white text-slate-900 border border-slate-200 rounded-3xl shadow-2xl flex flex-col max-h-[92vh] overflow-y-auto overflow-x-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="p-5 sm:p-6 border-b border-slate-200 bg-white/95 backdrop-blur-md sticky top-0 z-20 flex items-start justify-between gap-3">
          <div className="space-y-1.5 flex-1 min-w-0 pr-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] uppercase font-bold px-2.5 py-0.5 rounded-full bg-orange-50 border border-orange-200 text-orange-700">
                Chỉnh Sửa Toàn Diện Lịch Chụp
              </span>
              {(() => {
                const catConfig = getCategoryConfig(selectedCategory);
                return (
                  <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border flex items-center gap-1.5 shadow-xs ${catConfig.color}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${catConfig.dotColor}`} />
                    <span>{catConfig.label}</span>
                  </span>
                );
              })()}
              {packageType && (
                <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 flex items-center gap-1">
                  <Tag className="w-2.5 h-2.5 text-slate-500" />
                  <span>{packageType}</span>
                </span>
              )}
              <span className="text-[11px] font-sans tabular-nums font-bold px-2.5 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200 flex items-center gap-1">
                <span>Mã Show:</span>
                <span>#{formatShowCode(booking)}</span>
              </span>
            </div>

            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight truncate">
              {effectiveClientName}
            </h2>

            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 font-sans tabular-nums">
              <span className="flex items-center gap-1.5 text-orange-600 font-semibold">
                <Calendar className="w-3.5 h-3.5" />
                <span>{effectiveEventDate}</span>
              </span>
              <span className="flex items-center gap-1.5 text-slate-700 font-semibold">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>
                  {effectiveStartTime} - {effectiveEndTime}
                </span>
              </span>
              <span className="flex items-center gap-1.5 truncate max-w-[240px] text-slate-600" title={effectiveLocation}>
                <MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                <span className="truncate font-medium">{effectiveLocation}</span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a
                href={generateGoogleCalendarUrl(previewBooking)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-orange-50 hover:bg-orange-100 border border-orange-200 text-orange-700 text-[11px] font-semibold transition-all"
                title="Mở Google Calendar và tự động điền lịch chụp"
              >
                <Calendar className="w-3 h-3 text-orange-600" />
                <span>Google Calendar</span>
                <ExternalLink className="w-2.5 h-2.5 opacity-70" />
              </a>

              <button
                type="button"
                onClick={() => downloadIcsFile(previewBooking)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-[11px] font-semibold transition-all cursor-pointer"
                title="Tải file .ics để đồng bộ Apple Calendar, Outlook"
              >
                <Download className="w-3 h-3 text-slate-500" />
                <span>Xuất file .ics</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-900 border border-slate-200 transition-colors flex-shrink-0 cursor-pointer"
            title="Đóng bảng chi tiết"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 p-5 sm:p-6 space-y-5">
          {toastMessage && (
            <div
              className={`p-3.5 rounded-2xl text-xs font-semibold flex items-center gap-3 border animate-fadeIn ${
                toastMessage.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {toastMessage.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-rose-600 flex-shrink-0" />
              )}
              <span>{toastMessage.text}</span>
            </div>
          )}

          {/* Financial Metrics Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80 text-xs">
            <div className="p-3 rounded-xl bg-white border border-orange-200/80 shadow-xs flex flex-col justify-between">
              <span className="text-slate-500 block text-[10px] uppercase font-bold tracking-wider">
                Tổng Gói (HĐ)
              </span>
              <span className="font-sans tabular-nums font-bold text-slate-900 text-xs sm:text-sm mt-1">
                {packagePrice.toLocaleString('vi-VN')} đ
              </span>
            </div>

            <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-xs flex flex-col justify-between">
              <span className="text-slate-500 block text-[10px] uppercase font-bold tracking-wider">
                Khách Đã Trả
              </span>
              <span className="font-sans tabular-nums font-bold text-emerald-600 text-xs sm:text-sm mt-1">
                {effectivePaid.toLocaleString('vi-VN')} đ
              </span>
            </div>

            <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-xs flex flex-col justify-between">
              <span className="text-slate-500 block text-[10px] uppercase font-bold tracking-wider">
                Chi Phí & Thù Lao
              </span>
              <div>
                <span className="font-sans tabular-nums font-bold text-orange-600 text-xs sm:text-sm mt-1 block">
                  {combinedTotalCost.toLocaleString('vi-VN')} đ
                </span>
                <span className="text-[10px] font-sans tabular-nums font-semibold text-slate-500 block">
                  Thù lao: {totalCrewCost.toLocaleString('vi-VN')} đ
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-white border border-slate-200 shadow-xs flex flex-col justify-between">
              <span className="text-slate-500 block text-[10px] uppercase font-bold tracking-wider">
                Lợi Nhuận Dự Kiến
              </span>
              <div>
                <span
                  className={`font-sans tabular-nums font-bold text-xs sm:text-sm mt-1 block ${
                    projectedNetProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {projectedNetProfit.toLocaleString('vi-VN')} đ
                </span>
                <span className="text-[10px] font-sans tabular-nums font-semibold text-slate-500 block">
                  Biên LN: {profitMargin}%
                </span>
              </div>
            </div>
          </div>

          {crewMembers.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 px-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80 text-xs">
              <div className="flex items-center gap-2 flex-wrap">
                <Users className="w-4 h-4 text-orange-500" />
                <span className="text-[11px] font-bold text-slate-700 font-sans tabular-nums">
                  Ê-kíp show ({crewMembers.length} người):
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {crewMembers.map((m, i) => {
                    const conf = CREW_ROLE_CONFIG[m.role] || CREW_ROLE_CONFIG.other;
                    return (
                      <span
                        key={m.id || i}
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-md border flex items-center gap-1.5 ${conf.badgeClass}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${conf.dotColor}`} />
                        <span>{m.name}</span>
                        {m.is_paid && <span className="text-[9px] text-emerald-600 font-bold">✓</span>}
                      </span>
                    );
                  })}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('crew')}
                className="text-[11px] text-orange-600 hover:text-orange-700 font-bold transition-colors cursor-pointer"
              >
                Quản lý thù lao →
              </button>
            </div>
          )}

          {/* ==================================================================== */}
          {/* 1. THỜI GIAN, ĐỊA ĐIỂM & THÔNG TIN KHÁCH HÀNG (RESCHEDULE BOOKING)   */}
          {/* ==================================================================== */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-orange-500" />
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                  Thời Gian & Địa Điểm Chụp
                </h4>
              </div>
              {isRescheduled ? (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-orange-500" />
                  <span>Đã chỉnh lịch — sẽ báo Telegram ekip khi lưu</span>
                </span>
              ) : (
                <span className="text-[11px] text-slate-500 font-medium">
                  Chỉnh sửa trực tiếp ngày giờ & thông tin liên hệ
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-orange-500" />
                  <span>Tên Khách Hàng / Cặp Đôi *</span>
                </label>
                <ClientAutocompleteInput
                  mode="name"
                  required
                  value={clientName}
                  onValueChange={val => {
                    setClientName(val);
                    if (selectedClientId) setSelectedClientId(null);
                  }}
                  onSelectClient={(c: ClientSuggestionItem) => {
                    setClientName(c.name);
                    setClientPhone(c.phone);
                    setSelectedClientId(c.id);
                  }}
                  selectedClientId={selectedClientId}
                  onClearSelectedClient={() => setSelectedClientId(null)}
                  studioId={currentStudio?.id || booking.studio_id || null}
                  photographerId={user?.id || booking.photographer_id || null}
                  placeholder="VD: Anh Nam & Chị Linh"
                  inputClassName={INPUT_LIGHT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-orange-500" />
                  <span>Số Điện Thoại (Zalo)</span>
                </label>
                <ClientAutocompleteInput
                  mode="phone"
                  value={clientPhone}
                  onValueChange={val => {
                    setClientPhone(val);
                    if (selectedClientId) setSelectedClientId(null);
                  }}
                  onSelectClient={(c: ClientSuggestionItem) => {
                    setClientName(c.name);
                    setClientPhone(c.phone);
                    setSelectedClientId(c.id);
                  }}
                  selectedClientId={selectedClientId}
                  onClearSelectedClient={() => setSelectedClientId(null)}
                  studioId={currentStudio?.id || booking.studio_id || null}
                  photographerId={user?.id || booking.photographer_id || null}
                  placeholder="VD: 09xx xxx xxx"
                  inputClassName={`${INPUT_LIGHT_CLASS} tabular-nums font-semibold`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
              <div className="sm:col-span-5 space-y-1.5">
                <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-orange-500" />
                  <span>Ngày Chụp (Event Date) *</span>
                </label>
                <input
                  type="date"
                  required
                  value={eventDate}
                  onChange={e => setEventDate(e.target.value)}
                  className={`${INPUT_LIGHT_CLASS} tabular-nums font-semibold [color-scheme:light] cursor-pointer`}
                />
              </div>

              <div className="sm:col-span-7 space-y-1.5">
                <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-orange-500" />
                  <span>Khung Giờ Thực Hiện (Bắt Đầu - Kết Thúc)</span>
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="time"
                    value={startTime}
                    onChange={e => setStartTime(e.target.value)}
                    className={`${INPUT_LIGHT_CLASS} text-center tabular-nums font-semibold [color-scheme:light] cursor-pointer`}
                  />
                  <input
                    type="time"
                    value={endTime}
                    onChange={e => setEndTime(e.target.value)}
                    className={`${INPUT_LIGHT_CLASS} text-center tabular-nums font-semibold [color-scheme:light] cursor-pointer`}
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-orange-500" />
                  <span>Địa Điểm Chụp</span>
                </label>
                <input
                  type="text"
                  value={shootLocation}
                  onChange={e => setShootLocation(e.target.value)}
                  placeholder="VD: Tại Studio hoặc phim trường / địa điểm ngoại cảnh"
                  className={INPUT_LIGHT_CLASS}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-slate-500" />
                  <span>Ghi Chú Lịch Chụp</span>
                </label>
                <input
                  type="text"
                  value={showNotes}
                  onChange={e => setShowNotes(e.target.value)}
                  placeholder="Yêu cầu concept, lưu ý đặc biệt..."
                  className={INPUT_LIGHT_CLASS}
                />
              </div>
            </div>
          </div>

          {/* ==================================================================== */}
          {/* 2. LOẠI HÌNH CHỤP & GÓI DỊCH VỤ                                      */}
          {/* ==================================================================== */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
              <div className="flex items-center gap-2">
                <Tag className="w-4 h-4 text-orange-500" />
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                  Loại Hình Chụp & Gói Dịch Vụ
                </h4>
              </div>
              {(() => {
                const currentCat = getCategoryConfig(selectedCategory);
                return (
                  <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border flex items-center gap-1 ${currentCat.color}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${currentCat.dotColor}`} />
                    <span>{currentCat.label}</span>
                  </span>
                );
              })()}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-700 block">
                  Loại Hình Chụp *
                </label>
                <select
                  value={selectedCategory}
                  onChange={e => setSelectedCategory(e.target.value)}
                  className={`${INPUT_LIGHT_CLASS} font-semibold cursor-pointer`}
                >
                  {STANDARD_CATEGORIES.map(cat => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-700 block">
                  Tên Gói Chụp Cụ Thể
                </label>
                <select
                  value={packageType}
                  onChange={e => {
                    const selectedVal = e.target.value;
                    setPackageType(selectedVal);
                    const matched = studioPackages.find(p => p.name === selectedVal);
                    if (matched && matched.price > 0) {
                      setPackagePrice(matched.price);
                      if (!paidAmount || paidAmount === 0) {
                        setPaidAmount(Math.round(matched.price * 0.3));
                      }
                    }
                  }}
                  className={`${INPUT_LIGHT_CLASS} font-semibold font-sans tabular-nums cursor-pointer`}
                >
                  <option value="" disabled>
                    -- Chọn gói dịch vụ Studio --
                  </option>
                  {studioPackages.map(pkg => (
                    <option key={pkg.id} value={pkg.name}>
                      {pkg.name} ({pkg.price.toLocaleString('vi-VN')} đ)
                    </option>
                  ))}
                  {packageType && !studioPackages.some(p => p.name === packageType) && (
                    <option value={packageType}>
                      {packageType} (Hiện tại)
                    </option>
                  )}
                </select>
              </div>
            </div>

            {/* Direct Package Price & Financial Adjustment */}
            <div className="pt-3 border-t border-slate-200/80 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-700 block">
                    Giá Gói Chụp (HĐ) *
                  </label>
                  <span className="text-[10px] text-slate-500 font-sans tabular-nums font-semibold">VNĐ</span>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    value={formatCurrencyVND(packagePrice)}
                    onChange={e => setPackagePrice(parseCurrencyVND(e.target.value))}
                    className={`${INPUT_LIGHT_CLASS} pl-8 font-sans tabular-nums font-bold text-orange-600`}
                    placeholder="0"
                  />
                  <DollarSign className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-700 block">
                    Khách Đã Cọc / Trả
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPaidAmount(Math.round(packagePrice * 0.3))}
                      className="text-[10px] px-1.5 py-0.5 rounded bg-orange-50 hover:bg-orange-100 text-orange-700 font-sans tabular-nums font-semibold border border-orange-200 transition-colors cursor-pointer"
                      title="Chốt nhanh cọc 30%"
                    >
                      30%
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaidAmount(packagePrice)}
                      className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-sans tabular-nums font-semibold border border-emerald-200 transition-colors cursor-pointer"
                      title="Đã thanh toán đủ 100%"
                    >
                      100%
                    </button>
                  </div>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    value={formatCurrencyVND(paidAmount)}
                    onChange={e => setPaidAmount(parseCurrencyVND(e.target.value))}
                    className={`${INPUT_LIGHT_CLASS} pl-8 font-sans tabular-nums font-bold text-emerald-700`}
                    placeholder="0"
                  />
                  <Wallet className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-bold text-slate-700 block">
                    Còn Lại Phải Thu
                  </label>
                  <span
                    className={`text-[10px] font-sans tabular-nums font-bold ${
                      remainingDebt > 0 ? 'text-amber-600' : 'text-emerald-600'
                    }`}
                  >
                    {remainingDebt > 0 ? 'Chưa tất toán' : 'Đã tất toán'}
                  </span>
                </div>
                <div className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between">
                  <span className="text-[11px] text-slate-500 font-medium">Nợ còn:</span>
                  <span
                    className={`text-xs font-sans tabular-nums font-bold ${
                      remainingDebt > 0 ? 'text-amber-600' : 'text-emerald-600'
                    }`}
                  >
                    {formatCurrencyVND(remainingDebt)} đ
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* ==================================================================== */}
          {/* 3. BÀN GIAO FILE (GOOGLE DRIVE)                                      */}
          {/* ==================================================================== */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-purple-600" />
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                  Bàn Giao File (Google Drive)
                </h4>
              </div>
              {deliveryLink.trim() ? (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  <span>Đã gắn link bàn giao</span>
                </span>
              ) : (
                <span className="text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                  Chưa có link Drive
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <LinkIcon className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="url"
                  value={deliveryLink}
                  onChange={e => {
                    const nextVal = e.target.value;
                    const wasEmpty = !deliveryLink.trim();
                    setDeliveryLink(nextVal);
                    // Khi dán/nhập link Google Drive mới, tự động gợi ý bật trạng thái Đã bàn giao
                    if (nextVal.trim() && wasEmpty && booking.status !== 'done' && booking.status !== 'hoan_thanh') {
                      setMarkAsDelivered(true);
                    } else if (!nextVal.trim()) {
                      setMarkAsDelivered(false);
                    }
                  }}
                  placeholder="https://drive.google.com/drive/folders/..."
                  className={`${INPUT_LIGHT_CLASS} pl-9`}
                />
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={handleCopyDriveLink}
                  className="px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 transition-all cursor-pointer shadow-xs"
                  title="Sao chép link Google Drive gửi qua Zalo cho khách"
                >
                  {copiedDriveLink ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="text-emerald-700">Đã Chép!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-slate-500" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>

                {deliveryLink.trim() && (
                  <>
                    <a
                      href={deliveryLink.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-600 hover:text-orange-600 transition-colors"
                      title="Mở link trong tab mới"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        const msg = generatePhotoDeliveryMessage({
                          clientName: effectiveClientName,
                          sessionType: selectedCategory || booking.sessionType,
                          portalUrl: deliveryLink.trim(),
                          deliveryNotes,
                          remainingAmount: remainingDebt,
                          studioName: currentStudio?.name || 'Lensy Studio',
                        });
                        openZaloChat(clientPhone || booking.clientPhone, msg);
                      }}
                      className="px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                      title="Mở Zalo và soạn sẵn tin nhắn kèm link bàn giao"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Gửi Zalo</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-0.5">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={markAsDelivered}
                  onChange={e => setMarkAsDelivered(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-orange-600 focus:ring-orange-500 cursor-pointer"
                />
                <span className="text-xs text-slate-700 font-semibold">
                  Cập nhật trạng thái show thành <strong className="text-emerald-700">Đã bàn giao (Đã trả file)</strong> khi lưu
                </span>
              </label>

              {deliveryLink.trim() && !markAsDelivered && booking.status !== 'done' && booking.status !== 'hoan_thanh' && (
                <button
                  type="button"
                  onClick={() => setMarkAsDelivered(true)}
                  className="self-start sm:self-auto text-[11px] font-bold text-orange-600 hover:text-orange-700 underline cursor-pointer"
                >
                  Gợi ý: Đánh dấu đã bàn giao
                </button>
              )}
            </div>
          </div>

          {/* ==================================================================== */}
          {/* TAB SWITCHER (3 TABS GỌN GÀNG)                                       */}
          {/* ==================================================================== */}
          <div className="flex items-center gap-2 border-b border-slate-200 pb-2 overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('crew')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'crew'
                  ? 'border-b-2 border-orange-500 text-orange-600 bg-orange-50'
                  : 'border-b-2 border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Phân Công Ê-Kíp & Thù Lao</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-sans tabular-nums font-semibold ${
                  activeTab === 'crew'
                    ? 'bg-orange-100 text-orange-700 border border-orange-200'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {crewMembers.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('expenses')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'expenses'
                  ? 'border-b-2 border-orange-500 text-orange-600 bg-orange-50'
                  : 'border-b-2 border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Hạch Toán Chi Phí</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-sans tabular-nums font-semibold ${
                  activeTab === 'expenses'
                    ? 'bg-orange-100 text-orange-700 border border-orange-200'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {expenseItems.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('gears')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'gears'
                  ? 'border-b-2 border-orange-500 text-orange-600 bg-orange-50'
                  : 'border-b-2 border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Phân Bổ Thiết Bị</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-sans tabular-nums font-semibold ${
                  activeTab === 'gears'
                    ? 'bg-orange-100 text-orange-700 border border-orange-200'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {selectedGearIds.length}
              </span>
            </button>
          </div>

          {/* ==================================================================== */}
          {/* TAB 1: PHÂN CÔNG Ê-KÍP & THÙ LAO                                     */}
          {/* ==================================================================== */}
          {activeTab === 'crew' && (
            <div className="space-y-4 animate-fadeIn">
              {activeStaffConflicts.length > 0 && (
                <div className="p-4 rounded-2xl bg-amber-50 border border-amber-300 space-y-2 animate-fadeIn">
                  <div className="flex items-center gap-2 text-amber-800 font-bold text-xs uppercase tracking-wider font-sans tabular-nums">
                    <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                    <span>Cảnh báo lịch trình Nhân sự trong ngày {effectiveEventDate}:</span>
                  </div>
                  <div className="space-y-1.5">
                    {activeStaffConflicts.map((sc, i) => (
                      <div key={i} className="text-xs text-slate-700 bg-white p-2.5 rounded-xl border border-amber-200 font-sans tabular-nums">
                        <strong className="text-slate-900">{sc.staffName}</strong> ({sc.roleLabel}){' '}
                        {sc.severity === 'hard' ? (
                          <span className="text-rose-600 font-bold">đang bị trùng khung giờ</span>
                        ) : (
                          <span className="text-amber-700 font-semibold">có ca chụp khác trong ngày</span>
                        )}{' '}
                        với khách <strong className="text-slate-900">"{sc.conflictingClientName}"</strong> ({sc.timeRange}).
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Metrics Bar */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80">
                <div className="p-3 rounded-xl bg-white border border-slate-200 text-center">
                  <span className="text-[10px] text-slate-500 font-bold block uppercase tracking-wider">Tổng Thù Lao Ê-Kíp</span>
                  <strong className="text-sm sm:text-base font-bold text-orange-600 font-sans tabular-nums mt-0.5 block">
                    {totalCrewCost.toLocaleString('vi-VN')} đ
                  </strong>
                  <span className="text-[10px] text-slate-500 font-sans tabular-nums block">({crewMembers.length} nhân sự)</span>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200 text-center">
                  <span className="text-[10px] text-slate-500 font-bold block uppercase tracking-wider">Đã Thanh Toán</span>
                  <strong className="text-sm sm:text-base font-bold text-emerald-600 font-sans tabular-nums mt-0.5 block">
                    {paidCrewCost.toLocaleString('vi-VN')} đ
                  </strong>
                  <span className="text-[10px] text-emerald-700 font-sans tabular-nums block">({crewMembers.filter(m => m.is_paid).length} đã chi)</span>
                </div>
                <div className="p-3 rounded-xl bg-white border border-rose-200 text-center">
                  <span className="text-[10px] text-slate-500 font-bold block uppercase tracking-wider">Cần Chi / Còn Nợ</span>
                  <strong className="text-sm sm:text-base font-bold text-rose-600 font-sans tabular-nums mt-0.5 block">
                    {unpaidCrewCost.toLocaleString('vi-VN')} đ
                  </strong>
                  <span className="text-[10px] text-rose-600 font-sans tabular-nums block">({crewMembers.filter(m => !m.is_paid).length} cần chuyển khoản)</span>
                </div>
              </div>

              {/* Phân Công Nhân Sự Cho Show */}
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-orange-500" />
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                      Phân Công Nhân Sự Cho Show
                    </h4>
                  </div>
                  <span className="text-[11px] text-slate-500">Chỉ định Thợ Chụp chính và Thợ Makeup (MUA)</span>
                </div>

                {booking.makeup_artist && (
                  <div className="p-3 rounded-xl bg-fuchsia-50 border border-fuchsia-200 flex items-center justify-between text-xs text-fuchsia-900">
                    <div className="flex items-center gap-2 font-sans tabular-nums">
                      <Users className="w-4 h-4 text-fuchsia-600" />
                      <span>
                        <strong>Thợ Makeup (MUA):</strong> {booking.makeup_artist?.full_name || 'Chưa cập nhật'}
                        {booking.makeup_artist?.phone && ` • SĐT: ${booking.makeup_artist.phone}`}
                      </span>
                    </div>
                    <span className="text-[10px] bg-white text-fuchsia-700 border border-fuchsia-200 px-2.5 py-0.5 rounded-full font-bold">
                      Đã chỉ định
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-700 block">
                      Chọn Thợ Chụp:
                    </label>
                    <select
                      value={assignedPhotographerId}
                      onChange={e => handleSelectPhotographerDropdown(e.target.value)}
                      className={`${INPUT_LIGHT_CLASS} font-medium cursor-pointer`}
                    >
                      <option value="">-- Chọn Thợ Chụp từ danh sách --</option>
                      {studioMembers
                        .filter(m => m.role === 'admin' || m.role === 'photographer')
                        .map(m => {
                          const staffUid = m.user_id || m.id;
                          return (
                            <option key={staffUid} value={staffUid}>
                              {m.user?.full_name || 'Thợ chụp'} ({m.role}){getStaffBusyNote(staffUid)}
                            </option>
                          );
                        })}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-700 block">
                      Chọn Thợ Makeup:
                    </label>
                    <select
                      value={assignedMakeupId}
                      onChange={e => handleSelectMakeupDropdown(e.target.value)}
                      className={`${INPUT_LIGHT_CLASS} font-medium cursor-pointer`}
                    >
                      <option value="">-- Chọn Thợ Makeup từ danh sách --</option>
                      {studioMembers
                        .filter(m => m.role === 'makeup_artist')
                        .map(m => {
                          const staffUid = m.user_id || m.id;
                          return (
                            <option key={staffUid} value={staffUid}>
                              {m.user?.full_name || 'Thợ Makeup'}{getStaffBusyNote(staffUid)}
                            </option>
                          );
                        })}
                    </select>
                  </div>
                </div>
              </div>

              {/* Form Thêm Nhân Sự Vào Ê-Kíp */}
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Plus className="w-4 h-4 text-orange-500" />
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                      Thêm Nhân Sự Vào Ê-Kíp Show
                    </h4>
                  </div>
                  <span className="text-[11px] text-slate-500">Chọn thành viên Studio hoặc nhập CTV tự do</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-3 space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-700">Vai trò / Nhiệm vụ *</label>
                    <select
                      value={newCrewRole}
                      onChange={e => setNewCrewRole(e.target.value as CrewRole)}
                      className={`${INPUT_LIGHT_CLASS} font-medium cursor-pointer`}
                    >
                      {Object.entries(CREW_ROLE_CONFIG).map(([roleKey, conf]) => (
                        <option key={roleKey} value={roleKey}>
                          {conf.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-4 space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-700">Nhân sự (Studio hoặc CTV) *</label>
                    <div className="space-y-1.5">
                      {studioMembers.length > 0 && (
                        <select
                          value={newCrewMemberUserId}
                          onChange={e => {
                            const val = e.target.value;
                            setNewCrewMemberUserId(val);
                            if (val) {
                              const found = studioMembers.find(m => m.user_id === val || m.id === val);
                              if (found) {
                                setNewCrewName(found.user?.full_name || '');
                                setNewCrewPhone(found.user?.phone || '');
                              }
                            }
                          }}
                          className={`${INPUT_LIGHT_CLASS} font-medium cursor-pointer`}
                        >
                          <option value="">-- Chọn thành viên Studio --</option>
                          {studioMembers.map(m => (
                            <option key={m.user_id || m.id} value={m.user_id || m.id}>
                              {m.user?.full_name || 'Thành viên'} ({m.role})
                            </option>
                          ))}
                        </select>
                      )}
                      <input
                        type="text"
                        value={newCrewName}
                        onChange={e => setNewCrewName(e.target.value)}
                        placeholder="Hoặc nhập tên Freelancer / CTV..."
                        className={INPUT_LIGHT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-slate-700">Thù lao / Chi phí</label>
                      <span className="text-[10px] text-orange-600 font-sans tabular-nums font-semibold">
                        {(() => {
                          const num = parseFloat(String(newCrewFee).replace(/[^0-9.]/g, '')) || 0;
                          const isPercent = newCrewFeeType === 'percent' || String(newCrewFee).includes('%');
                          const calc = isPercent ? Math.round((packagePrice * num) / 100) : num;
                          return calc > 0 ? `= ${calc.toLocaleString('vi-VN')} đ` : '';
                        })()}
                      </span>
                    </div>
                    <div className="flex gap-1.5">
                      <select
                        value={newCrewFeeType}
                        onChange={e => setNewCrewFeeType(e.target.value as 'fixed' | 'percent')}
                        className="w-20 px-2 py-2.5 rounded-xl bg-white border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 cursor-pointer font-semibold"
                      >
                        <option value="fixed">VNĐ</option>
                        <option value="percent">% Gói</option>
                      </select>
                      <input
                        type="text"
                        value={
                          newCrewFeeType === 'percent'
                            ? (newCrewFee ? (String(newCrewFee).includes('%') ? newCrewFee : `${newCrewFee}%`) : '')
                            : (newCrewFee ? formatCurrencyVND(newCrewFee) : '')
                        }
                        onChange={e => {
                          const val = e.target.value.trim();
                          if (val.includes('%')) {
                            setNewCrewFeeType('percent');
                            setNewCrewFee(val.replace('%', ''));
                          } else if (newCrewFeeType === 'percent' && !val.includes('.')) {
                            setNewCrewFee(val.replace(/[^0-9.]/g, ''));
                          } else {
                            setNewCrewFeeType('fixed');
                            setNewCrewFee(parseCurrencyVND(val).toString());
                          }
                        }}
                        placeholder="500.000 / 30%"
                        className={`${INPUT_LIGHT_CLASS} flex-1 font-sans tabular-nums font-semibold`}
                      />
                    </div>
                    <div className="flex items-center gap-1 pt-0.5">
                      {(['10', '20', '30'] as const).map(pct => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => { setNewCrewFeeType('percent'); setNewCrewFee(pct); }}
                          className="px-2 py-0.5 rounded bg-white hover:bg-orange-50 text-slate-700 hover:text-orange-700 border border-slate-200 text-[10px] font-sans tabular-nums font-semibold transition-colors cursor-pointer"
                        >
                          {pct}%
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => { setNewCrewFeeType('fixed'); setNewCrewFee('500000'); }}
                        className="px-2 py-0.5 rounded bg-white hover:bg-orange-50 text-slate-700 hover:text-orange-700 border border-slate-200 text-[10px] font-sans tabular-nums font-semibold transition-colors cursor-pointer"
                      >
                        500k
                      </button>
                    </div>
                  </div>

                  <div className="sm:col-span-2 flex items-end">
                    <button
                      type="button"
                      onClick={handleAddCrewMember}
                      disabled={!newCrewName.trim()}
                      className="w-full min-h-[42px] py-2.5 px-3 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-40 disabled:hover:bg-orange-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Thêm</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Danh Sách Nhân Sự Đã Phân Công */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-600 px-1 font-sans tabular-nums">
                  <span className="font-bold text-slate-800">
                    Danh sách nhân sự show ({crewMembers.length})
                  </span>
                  <span className="font-semibold text-orange-600">
                    Tổng thù lao: <strong>{totalCrewCost.toLocaleString('vi-VN')} đ</strong>
                  </span>
                </div>

                {crewMembers.length === 0 ? (
                  <div className="text-center py-8 rounded-2xl bg-slate-50/80 border border-slate-200 border-dashed space-y-2">
                    <Users className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-xs text-slate-500 font-medium">Chưa có nhân sự nào được phân công cho show này</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {crewMembers.map((member, idx) => {
                      const roleConfig = CREW_ROLE_CONFIG[member.role] || CREW_ROLE_CONFIG.other;
                      const calculatedFee =
                        member.fee_type === 'percent'
                          ? Math.round((packagePrice * Number(member.fee || 0)) / 100)
                          : Number(member.fee || 0);

                      return (
                        <div
                          key={member.id || idx}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/80 hover:border-slate-300 transition-all"
                        >
                          <div className="flex items-center gap-3">
                            <span className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border flex items-center gap-1.5 ${roleConfig.badgeClass}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${roleConfig.dotColor}`} />
                              <span>{roleConfig.label}</span>
                            </span>

                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-slate-900">{member.name}</span>
                                {member.phone && (
                                  <span className="text-[11px] text-slate-500 font-sans tabular-nums font-semibold flex items-center gap-1">
                                    <Phone className="w-2.5 h-2.5 text-slate-400" />
                                    {member.phone}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                                <span>Mức thù lao:</span>
                                <span className="font-sans tabular-nums font-semibold text-orange-600">
                                  {member.fee_type === 'percent'
                                    ? `${member.fee}% gói chụp (= ${calculatedFee.toLocaleString('vi-VN')} đ)`
                                    : `${Number(member.fee || 0).toLocaleString('vi-VN')} đ`}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 self-end sm:self-auto">
                            <button
                              type="button"
                              onClick={() => handleToggleCrewPaid(member.id)}
                              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-all cursor-pointer flex items-center gap-1 ${
                                member.is_paid
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 shadow-xs'
                                  : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900 hover:border-slate-300'
                              }`}
                            >
                              <CheckCircle2 className={`w-3.5 h-3.5 ${member.is_paid ? 'text-emerald-600' : 'text-slate-400'}`} />
                              <span>{member.is_paid ? 'Đã thanh toán' : 'Chưa trả'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleCopyVietQrTransfer(member)}
                              className="p-1.5 rounded-xl bg-white hover:bg-sky-50 text-slate-600 hover:text-sky-600 border border-slate-200 transition-colors cursor-pointer"
                              title="Sao chép cú pháp chuyển khoản nhanh"
                            >
                              <QrCode className="w-3.5 h-3.5 text-sky-600" />
                            </button>

                            <button
                              type="button"
                              onClick={() => handleRemoveCrewMember(member.id)}
                              className="p-1.5 rounded-xl bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 transition-colors cursor-pointer"
                              title="Gỡ nhân sự"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================================================================== */}
          {/* TAB 2: PHÂN BỔ THIẾT BỊ                                              */}
          {/* ==================================================================== */}
          {activeTab === 'gears' && (
            <div className="space-y-4 animate-fadeIn">
              {activeConflicts.length > 0 && (
                <div className="p-4 sm:p-5 rounded-2xl bg-rose-50 border-2 border-rose-300 shadow-sm space-y-3.5 animate-scaleUp">
                  <div className="flex items-center justify-between gap-2 border-b border-rose-200 pb-2">
                    <div className="flex items-center gap-2 text-rose-800 font-black text-xs sm:text-sm uppercase tracking-wider font-sans tabular-nums">
                      <ShieldAlert className="w-5 h-5 text-rose-600 flex-shrink-0" />
                      <span>CẢNH BÁO: XUNG ĐỘT THIẾT BỊ CÙNG NGÀY ({effectiveEventDate})!</span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-sans tabular-nums font-bold bg-rose-100 text-rose-700 border border-rose-300">
                      {activeConflicts.length} trùng lặp
                    </span>
                  </div>

                  <div className="space-y-2">
                    {activeConflicts.map((c, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl bg-white border border-rose-200 text-xs text-slate-700 flex items-start gap-2.5 shadow-xs font-sans tabular-nums"
                      >
                        <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
                        <div className="flex-1 leading-relaxed">
                          <span className="font-bold text-rose-700">Cảnh báo: </span>
                          <strong className="text-slate-900 underline font-bold">{c.gearName}</strong> đã được xếp lịch cho một khách khác (
                          <strong className="text-slate-900">"{c.conflictingClientName}"</strong> - {c.conflictingSessionType} lúc {c.timeRange}) vào ngày này.
                          {c.severity === 'soft' && (
                            <span className="block text-[11px] text-amber-700 mt-0.5 font-medium">
                              Khác khung giờ chụp (cách nhau {c.gapMinutes} phút) — Lưu ý sạc pin & chuẩn bị thẻ nhớ dự phòng nếu dùng chung.
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div
                    className={`p-3 rounded-xl border transition-all ${
                      isOverrideConfirmed
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : 'bg-white border-rose-300 text-rose-900'
                    } flex items-start gap-3`}
                  >
                    <input
                      type="checkbox"
                      id="override-conflict-checkbox"
                      checked={isOverrideConfirmed}
                      onChange={e => setIsOverrideConfirmed(e.target.checked)}
                      className="w-4 h-4 mt-0.5 rounded border-rose-400 text-orange-600 focus:ring-orange-500 cursor-pointer"
                    />
                    <label
                      htmlFor="override-conflict-checkbox"
                      className="text-xs cursor-pointer select-none font-semibold leading-relaxed"
                    >
                      <span>
                        <strong>Xác nhận ghi đè:</strong> Tôi đồng ý sử dụng thiết bị này dù có xung đột lịch trình (Studio đã có phương án máy dự phòng hoặc thuê ngoài).
                      </span>
                      {!isOverrideConfirmed && (
                        <span className="block text-[11px] text-rose-600 font-bold mt-0.5">
                          * Bắt buộc tích chọn để mở khóa nút Lưu.
                        </span>
                      )}
                    </label>
                  </div>
                </div>
              )}

              {/* Section: Phân Bổ Thiết Bị */}
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                  <div className="flex items-center gap-2">
                    <Camera className="w-4 h-4 text-orange-500" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Phân Bổ Thiết Bị Cho Show
                    </h3>
                  </div>
                  <span className="text-xs font-sans tabular-nums font-semibold text-slate-600">
                    Đã phân bổ: <strong className="text-orange-600">{selectedGearIds.length}</strong> thiết bị
                  </span>
                </div>

                {selectedGearIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 p-2.5 rounded-2xl bg-slate-50/80 border border-slate-200/80">
                    <span className="text-[10px] font-bold text-slate-500 uppercase mr-1">Đang chọn:</span>
                    {selectedGearIds.map(id => {
                      const g = gears.find(item => item.id === id);
                      const isClashed = activeConflicts.some(c => c.gearId === id);
                      return (
                        <span
                          key={id}
                          className={`px-2.5 py-1 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-all ${
                            isClashed
                              ? 'bg-rose-50 text-rose-700 border-rose-300'
                              : 'bg-orange-50 text-orange-700 border-orange-200'
                          }`}
                        >
                          {isClashed && <AlertTriangle className="w-3 h-3 text-rose-600" />}
                          <span>{g?.name || id}</span>
                          <button
                            type="button"
                            onClick={() => handleToggleGear(id)}
                            className="hover:text-slate-900 p-0.5 rounded-md hover:bg-white/80 transition-colors cursor-pointer"
                            title="Gỡ thiết bị"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/80 text-xs">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={gearSearch}
                      onChange={e => setGearSearch(e.target.value)}
                      placeholder="Tìm máy, lens, đèn..."
                      className="w-full pl-8 pr-3 py-2 rounded-lg bg-white border border-slate-300 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20 text-xs text-slate-900 placeholder-slate-400 outline-none"
                    />
                  </div>

                  <div className="flex items-center gap-1 overflow-x-auto">
                    {[
                      { id: 'all', label: 'Tất cả' },
                      { id: 'camera', label: 'Máy ảnh' },
                      { id: 'lens', label: 'Ống kính' },
                      { id: 'lighting', label: 'Đèn & Ánh sáng' },
                      { id: 'accessory', label: 'Phụ kiện' },
                    ].map(c => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setGearCategory(c.id)}
                        className={`px-2.5 py-1.5 rounded-lg font-bold whitespace-nowrap transition-all cursor-pointer ${
                          gearCategory === c.id
                            ? 'bg-orange-500 text-white shadow-xs'
                            : 'bg-white text-slate-600 hover:text-slate-900 border border-slate-200'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                {isLoadingGears ? (
                  <div className="py-8 flex flex-col items-center justify-center space-y-2">
                    <Loader2 className="w-6 h-6 text-orange-500 animate-spin" />
                    <span className="text-xs text-slate-500">Đang tải kho thiết bị...</span>
                  </div>
                ) : gears.length === 0 ? (
                  <div className="p-6 text-center rounded-2xl bg-slate-50/80 border border-dashed border-slate-300 space-y-2">
                    <Info className="w-6 h-6 text-slate-400 mx-auto" />
                    <p className="text-xs text-slate-500">
                      Kho thiết bị đang trống. Vui lòng thêm thiết bị trong mục Thiết Bị.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[280px] overflow-y-auto pr-1">
                    {gears
                      .filter(gear => {
                        const matchCategory = gearCategory === 'all' || gear.type === gearCategory;
                        const matchSearch = gear.name.toLowerCase().includes(gearSearch.toLowerCase());
                        return matchCategory && matchSearch;
                      })
                      .map(gear => {
                        const isSelected = selectedGearIds.includes(gear.id);
                        const conflict = getSingleGearConflict(gear.id);

                        return (
                          <button
                            key={gear.id}
                            type="button"
                            onClick={() => handleToggleGear(gear.id)}
                            className={`p-3 rounded-2xl border text-left transition-all flex items-start gap-3 cursor-pointer ${
                              isSelected
                                ? conflict
                                  ? 'bg-rose-50 border-rose-400 shadow-xs ring-1 ring-rose-300'
                                  : 'bg-orange-50 border-orange-400 shadow-xs'
                                : conflict
                                ? 'bg-slate-50 border-rose-200 hover:border-rose-400'
                                : 'bg-white border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <div
                              className={`w-5 h-5 rounded-lg flex items-center justify-center flex-shrink-0 mt-0.5 transition-all ${
                                isSelected
                                  ? conflict
                                    ? 'bg-rose-600 text-white'
                                    : 'bg-orange-500 text-white'
                                  : 'border border-slate-300 bg-white'
                              }`}
                            >
                              {isSelected && <CheckCircle2 className="w-3.5 h-3.5" />}
                            </div>

                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-bold text-slate-900 truncate">
                                  {gear.name}
                                </span>
                                <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600 font-semibold">
                                  {gear.type}
                                </span>
                              </div>

                              {conflict && (
                                <div className="text-[10px] text-rose-600 font-semibold flex items-center gap-1 font-sans tabular-nums">
                                  <AlertTriangle className="w-3 h-3 text-rose-500 flex-shrink-0" />
                                  <span className="truncate">
                                    Đã xếp lịch cho "{conflict.conflictingClientName}" ({conflict.timeRange})
                                  </span>
                                </div>
                              )}
                            </div>
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================================================================== */}
          {/* TAB 3: HẠCH TOÁN CHI PHÍ - JOB COSTING                              */}
          {/* ==================================================================== */}
          {activeTab === 'expenses' && (
            <div className="space-y-4 animate-fadeIn">
              <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700">
                      <Calculator className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-extrabold text-slate-900 uppercase tracking-wider">
                        Hạch Toán Hiệu Quả Show (Job Costing)
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Lợi nhuận ròng = [Số tiền khách trả] - [Tổng chi phí]
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white border border-slate-200 font-sans tabular-nums font-semibold text-xs">
                    <span className="text-slate-500">Tỷ suất lợi nhuận:</span>
                    <strong className={netProfit >= 0 ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>
                      {effectivePaid > 0 ? ((netProfit / effectivePaid) * 100).toFixed(1) : 0}%
                    </strong>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                  <div className="p-3 rounded-xl bg-white border border-slate-200 text-center">
                    <span className="text-[10px] text-slate-500 font-bold block uppercase">Số tiền khách trả</span>
                    <strong className="text-sm font-bold text-blue-600 font-sans tabular-nums">
                      {effectivePaid.toLocaleString('vi-VN')} đ
                    </strong>
                  </div>
                  <div className="p-3 rounded-xl bg-white border border-slate-200 text-center relative">
                    <div className="hidden sm:block absolute -left-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-base">
                      -
                    </div>
                    <span className="text-[10px] text-slate-500 font-bold block uppercase font-sans tabular-nums">
                      Chi phí & Thù lao ({expenseItems.length} khoản)
                    </span>
                    <strong className="text-sm font-bold text-rose-600 font-sans tabular-nums">
                      {combinedTotalCost.toLocaleString('vi-VN')} đ
                    </strong>
                  </div>
                  <div
                    className={`p-3 rounded-xl border text-center relative ${
                      netProfit >= 0
                        ? 'bg-emerald-50 border-emerald-200'
                        : 'bg-rose-50 border-rose-200'
                    }`}
                  >
                    <div className="hidden sm:block absolute -left-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-base">
                      =
                    </div>
                    <span className="text-[10px] text-slate-600 font-bold block uppercase">Lợi Nhuận Ròng (Net Profit)</span>
                    <strong
                      className={`text-sm sm:text-base font-extrabold font-sans tabular-nums ${
                        netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {netProfit.toLocaleString('vi-VN')} đ
                    </strong>
                  </div>
                </div>
              </div>

              {/* Form Thêm Khoản Chi Mới */}
              <div className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/80 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                    <Plus className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Thêm Khoản Chi Phí Cho Show</span>
                  </h4>
                  <span className="text-[10px] text-slate-500">Mẫu chọn nhanh bên dưới</span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {EXPENSE_PRESETS.map(preset => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => {
                        setNewExpenseName(preset.name);
                        setNewExpenseAmount(preset.amount.toString());
                      }}
                      className={`text-[11px] px-2.5 py-1 rounded-lg border transition-all font-sans tabular-nums cursor-pointer ${
                        newExpenseName === preset.name
                          ? 'bg-emerald-50 border-emerald-400 text-emerald-700 font-bold'
                          : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:border-slate-300 font-medium'
                      }`}
                    >
                      + {preset.name} ({preset.amount.toLocaleString('vi-VN')} đ)
                    </button>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  <input
                    type="text"
                    value={newExpenseName}
                    onChange={e => setNewExpenseName(e.target.value)}
                    placeholder="Tên khoản chi (VD: Makeup artist, Thuê Studio...)"
                    className={`${INPUT_LIGHT_CLASS} flex-1`}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddExpense();
                      }
                    }}
                  />
                  <div className="relative sm:w-44">
                    <input
                      type="text"
                      inputMode="numeric"
                      step="any"
                      value={newExpenseAmount ? formatCurrencyVND(newExpenseAmount) : ''}
                      onChange={e => setNewExpenseAmount(parseCurrencyVND(e.target.value).toString())}
                      placeholder="Số tiền (VNĐ)"
                      className={`${INPUT_LIGHT_CLASS} pr-9 font-sans tabular-nums font-semibold`}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddExpense();
                        }
                      }}
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500 font-sans font-semibold">
                      đ
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleAddExpense()}
                    disabled={!newExpenseName.trim() || !newExpenseAmount}
                    className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:hover:bg-emerald-600 text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Thêm Khoản Chi</span>
                  </button>
                </div>
              </div>

              {/* Danh Sách Các Khoản Chi Đã Thêm */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-600 px-1 font-sans tabular-nums">
                  <span className="font-bold text-slate-800">
                    Chi tiết các khoản chi phát sinh ({expenseItems.length})
                  </span>
                  <span className="text-rose-600 font-semibold">
                    Chi phí lẻ: <strong>{totalExpenses.toLocaleString('vi-VN')} đ</strong>
                  </span>
                </div>

                {expenseItems.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl bg-slate-50/80 border border-dashed border-slate-300 space-y-2">
                    <Receipt className="w-8 h-8 text-slate-400 mx-auto" />
                    <p className="text-xs text-slate-500">
                      Chưa có khoản chi phí phát sinh nào cho show này.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-[220px] overflow-y-auto pr-1">
                    {expenseItems.map((item, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50/80 border border-slate-200/80 hover:border-slate-300 transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-5 h-5 rounded-md bg-white border border-slate-200 text-[10px] text-slate-600 flex items-center justify-center font-sans tabular-nums font-bold flex-shrink-0">
                            {idx + 1}
                          </span>
                          <span className="text-xs font-semibold text-slate-800 truncate">
                            {item.name}
                          </span>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-xs font-bold text-rose-600 font-sans tabular-nums">
                            -{Number(item.amount).toLocaleString('vi-VN')} đ
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveExpense(idx)}
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            title="Xóa khoản chi này"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Modal Sticky Footer */}
        <div className="p-4 sm:p-5 border-t border-slate-200 bg-white/95 backdrop-blur-md sticky bottom-0 z-20 flex flex-col sm:flex-row items-center justify-between gap-3 flex-shrink-0">
          <div>
            {remainingDebt > 0 && onOpenDebtReminder && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDebtReminder(previewBooking);
                }}
                className="text-xs text-orange-600 hover:text-orange-700 font-bold underline transition-colors flex items-center gap-1 font-sans tabular-nums cursor-pointer"
              >
                <span>Mở Trợ Lý Nhắc Nợ ({remainingDebt.toLocaleString('vi-VN')} đ)</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold transition-colors cursor-pointer"
            >
              Đóng
            </button>

            {activeConflicts.length > 0 && !isOverrideConfirmed ? (
              <button
                type="button"
                onClick={handleSaveAssignedGears}
                className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5 hover:bg-rose-100 transition-all shadow-xs cursor-pointer"
                title="Bị chặn do xung đột thiết bị - Cần tích chọn Xác nhận ghi đè"
              >
                <ShieldAlert className="w-4 h-4 text-rose-600 animate-pulse" />
                <span>Chặn Lưu Xung Đột (Cần Xác Nhận)</span>
              </button>
            ) : activeConflicts.length > 0 && isOverrideConfirmed ? (
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveAssignedGears}
                className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-500 to-orange-500 hover:from-rose-600 hover:to-orange-600 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-lg shadow-rose-500/25 transition-all hover:scale-[1.02] disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang Lưu...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Xác Nhận Ghi Đè & Lưu Lịch</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSaveAssignedGears}
                className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-purple-600 hover:from-orange-600 hover:to-purple-700 text-white border-none text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-lg shadow-orange-500/25 transition-all hover:scale-[1.02] disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang Lưu...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Lưu Thay Đổi</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
