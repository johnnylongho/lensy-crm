import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { GearItem, GearType, GearStatus } from '../../types';
import { ToastPopup } from '../common/ToastPopup';
import { formatCurrencyVND, parseCurrencyVND } from '../../utils/currency';
import {
  Camera,
  Layers,
  Lightbulb,
  Mic,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  Loader2,
  Sparkles,
  Search,
  Filter,
  X,
  SlidersHorizontal,
  Wrench,
  ShieldCheck,
  LayoutGrid,
  List,
  Sparkle,
  Coins,
  DollarSign,
} from 'lucide-react';

const GEAR_TYPE_LABELS: Record<GearType, { label: string; icon: React.ReactNode; color: string }> = {
  camera: {
    label: 'Máy Ảnh (Camera)',
    icon: <Camera className="w-4 h-4 text-sky-500 dark:text-sky-400" />,
    color: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30',
  },
  lens: {
    label: 'Ống Kính (Lens)',
    icon: <Layers className="w-4 h-4 text-purple-500 dark:text-purple-400" />,
    color: 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30',
  },
  lighting: {
    label: 'Đèn Chiếu Sáng (Lighting)',
    icon: <Lightbulb className="w-4 h-4 text-amber-600 dark:text-amber-400" />,
    color: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  audio: {
    label: 'Âm Thanh / Mic',
    icon: <Mic className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
    color: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
  accessory: {
    label: 'Phụ Kiện / Gimbal',
    icon: <SlidersHorizontal className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />,
    color: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
  },
  other: {
    label: 'Khác',
    icon: <Wrench className="w-4 h-4 text-slate-500 dark:text-slate-400" />,
    color: 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/30',
  },
};

const GEAR_STATUS_LABELS: Record<GearStatus, { label: string; color: string }> = {
  active: {
    label: 'Hoạt động tốt',
    color: 'bg-emerald-500/15 dark:bg-emerald-950/70 border-emerald-500/40 text-emerald-700 dark:text-emerald-300',
  },
  maintenance: {
    label: 'Đang bảo dưỡng',
    color: 'bg-amber-500/15 dark:bg-amber-950/70 border-amber-500/40 text-amber-700 dark:text-amber-300',
  },
  retired: {
    label: 'Ngừng sử dụng',
    color: 'bg-slate-200 dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-400',
  },
};

export const GearsManagementPage: React.FC = () => {
  const { user } = useAuth();
  const { currentStudio, isStudioMember, isFreelancer } = useWorkspace();
  const [gears, setGears] = useState<GearItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('table');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingGear, setEditingGear] = useState<GearItem | null>(null);
  const [gearName, setGearName] = useState('');
  const [gearType, setGearType] = useState<GearType>('camera');
  const [gearStatus, setGearStatus] = useState<GearStatus>('active');
  const [purchasePrice, setPurchasePrice] = useState<number | string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Quick Preset Templates for Freelancers & Studio (Kèm giá tham khảo thị trường)
  const STUDIO_PRESETS: Array<{ name: string; type: GearType; price: number }> = [
    { name: 'Canon EOS R', type: 'camera', price: 28000000 },
    { name: 'Canon EOS R6 Mark II', type: 'camera', price: 52000000 },
    { name: 'Canon RF 85mm f/2 Macro IS STM', type: 'lens', price: 14500000 },
    { name: 'Canon RF 24-70mm f/2.8L IS USM', type: 'lens', price: 49000000 },
    { name: 'Đèn Flash Godox V860iii + Trigger X2T', type: 'lighting', price: 4800000 },
    { name: 'Đèn Studio Godox AD600 Pro', type: 'lighting', price: 16500000 },
    { name: 'Micro Gochek Ultra s24', type: 'audio', price: 1800000 },
    { name: 'Filter Black Mist 1/4', type: 'accessory', price: 1200000 },
    { name: 'Gimbal DJI RS3 Pro', type: 'accessory', price: 18000000 },
  ];

  // Toast
  const [toast, setToast] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  // Fetch gears from Supabase
  const fetchGears = async () => {
    setIsLoading(true);
    try {
      if (isSupabaseConfigured) {
        let query = supabase
          .from('gears')
          .select('*')
          .order('created_at', { ascending: false });

        if (isStudioMember && currentStudio?.id) {
          query = query.eq('studio_id', currentStudio.id);
        } else if (currentStudio?.id) {
          query = query.or(`studio_id.eq.${currentStudio.id},photographer_id.eq.${user?.id}`);
        } else if (user) {
          query = query.eq('photographer_id', user.id);
        }

        const { data, error } = await query;
        if (error) throw error;
        setGears(data || []);
      } else {
        setGears([]);
      }
    } catch (err: any) {
      console.error('Lỗi khi fetch danh sách thiết bị:', err);
      setToast({ type: 'error', message: 'Không thể tải thiết bị: ' + err.message });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setIsLoading(true);
    setGears([]);
    fetchGears();
    return () => {
      setGears([]);
    };
  }, [user, currentStudio]);

  // Open Modal for Add
  const handleOpenAddModal = () => {
    setEditingGear(null);
    setGearName('');
    setGearType('camera');
    setGearStatus('active');
    setPurchasePrice('');
    setIsModalOpen(true);
  };

  // Open Modal for Edit
  const handleOpenEditModal = (gear: GearItem) => {
    setEditingGear(gear);
    setGearName(gear.name);
    setGearType(gear.type);
    setGearStatus(gear.status);
    setPurchasePrice(gear.purchase_price !== undefined ? gear.purchase_price : '');
    setIsModalOpen(true);
  };

  // Handle Form Submit (Add or Edit)
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gearName.trim()) {
      setToast({ type: 'error', message: 'Vui lòng nhập tên thiết bị.' });
      return;
    }

    const numericPrice = parseCurrencyVND(purchasePrice);

    setIsSubmitting(true);
    try {
      if (isSupabaseConfigured) {
        if (editingGear) {
          // Update
          const { error } = await supabase
            .from('gears')
            .update({
              name: gearName.trim(),
              type: gearType,
              status: gearStatus,
              purchase_price: numericPrice,
            })
            .eq('id', editingGear.id);

          if (error) throw error;
          setToast({ type: 'success', message: `Đã cập nhật thiết bị "${gearName}"!` });
        } else {
          // Insert
          const newGearPayload = {
            name: gearName.trim(),
            type: gearType,
            status: gearStatus,
            purchase_price: numericPrice,
            photographer_id: user?.id || '87239d64-5964-47b1-a146-f12f3d41de9e',
            studio_id: currentStudio?.id || null,
          };
          const { error } = await supabase.from('gears').insert([newGearPayload]);
          if (error) throw error;
          setToast({ type: 'success', message: `Đã thêm thiết bị mới "${gearName}"!` });
        }
      } else {
        // Mock fallback
        if (editingGear) {
          setGears(prev =>
            prev.map(g =>
              g.id === editingGear.id
                ? { ...g, name: gearName.trim(), type: gearType, status: gearStatus, purchase_price: numericPrice }
                : g
            )
          );
        } else {
          const newG: GearItem = {
            id: 'mock-' + Date.now(),
            name: gearName.trim(),
            type: gearType,
            status: gearStatus,
            purchase_price: numericPrice,
          };
          setGears(prev => [newG, ...prev]);
        }
        setToast({ type: 'success', message: 'Thao tác thành công (Demo)!' });
      }

      setIsModalOpen(false);
      fetchGears();
    } catch (err: any) {
      console.error('Lỗi lưu thiết bị:', err);
      setToast({ type: 'error', message: 'Lỗi: ' + (err.message || 'Không thể lưu') });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete Gear
  const handleDeleteGear = async (gear: GearItem) => {
    if (!window.confirm(`Bạn có chắc muốn xóa thiết bị "${gear.name}" khỏi danh sách?`)) {
      return;
    }

    try {
      if (isSupabaseConfigured) {
        const { error } = await supabase.from('gears').delete().eq('id', gear.id);
        if (error) throw error;
      }
      setGears(prev => prev.filter(g => g.id !== gear.id));
      setToast({ type: 'success', message: `Đã xóa thiết bị "${gear.name}"!` });
    } catch (err: any) {
      console.error('Lỗi khi xóa thiết bị:', err);
      setToast({ type: 'error', message: 'Không thể xóa: ' + err.message });
    }
  };

  // Filtered Gears
  const filteredGears = gears.filter(g => {
    const matchCategory = selectedCategory === 'all' || g.type === selectedCategory;
    const matchSearch = g.name.toLowerCase().includes(searchTerm.toLowerCase());
    return matchCategory && matchSearch;
  });

  // Metrics
  const totalCount = gears.length;
  const cameraCount = gears.filter(g => g.type === 'camera').length;
  const lensCount = gears.filter(g => g.type === 'lens').length;
  const lightingCount = gears.filter(g => g.type === 'lighting').length;
  const activeCount = gears.filter(g => g.status === 'active').length;
  const totalInvestment = gears.reduce((sum, g) => sum + (Number(g.purchase_price) || 0), 0);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.2 }}
      className="w-full h-full flex flex-col gap-6 text-slate-100"
    >
      {/* Toast Alert */}
      {toast && (
        <ToastPopup
          type={toast.type}
          message={toast.message}
          onClose={() => setToast(null)}
        />
      )}

      {/* Header & Action (Single row aligned, no duplicate h1 or back button) */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          {isStudioMember
            ? `Kho thiết bị chung của ${currentStudio?.name || 'Studio'} (Chế độ chỉ xem tình trạng khả dụng).`
            : isFreelancer
            ? 'Kho thiết bị cá nhân phục vụ gán vào lịch chụp và cảnh báo trùng lịch.'
            : 'Kho thiết bị Camera, Lens, Đèn chụp phục vụ gán thiết bị vào từng show và chống trùng lịch.'}
        </p>

        {isStudioMember ? (
          <span className="px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/50 text-emerald-700 dark:text-emerald-300 text-xs font-bold shrink-0">
            Kho Chung Studio (Chỉ Xem)
          </span>
        ) : (
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold flex items-center gap-2 shadow-xs transition-all active:scale-95 shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Thêm Thiết Bị Mới</span>
          </button>
        )}
      </div>

      {/* Metrics Row - Phong Cách Dashboard Đồng Bộ */}
      <div className={`grid grid-cols-2 sm:grid-cols-3 ${isStudioMember ? 'lg:grid-cols-4' : 'lg:grid-cols-5'} gap-4 mb-6`}>
        <div className="rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-xs hover:shadow-md transition-all space-y-2">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            <span className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <Camera className="w-4 h-4" />
              </span>
              <span>Tổng Thiết Bị</span>
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold">
              {activeCount}/{totalCount} OK
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold font-sans text-slate-900 dark:text-white tabular-nums tracking-tight">
            {totalCount} <span className="text-xs font-semibold text-slate-400">món</span>
          </div>
          <p className="text-[11px] text-slate-400 dark:text-zinc-500">Toàn bộ thiết bị trong danh mục</p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-xs hover:shadow-md transition-all space-y-2">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            <span className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <Camera className="w-4 h-4" />
              </span>
              <span>Máy Ảnh</span>
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-bold">
              Body
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold font-sans text-indigo-600 dark:text-indigo-400 tabular-nums tracking-tight">
            {cameraCount} <span className="text-xs font-semibold text-slate-400">máy</span>
          </div>
          <p className="text-[11px] text-slate-400 dark:text-zinc-500">Máy ảnh chuyên dụng chính & backup</p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-xs hover:shadow-md transition-all space-y-2">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            <span className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                <Layers className="w-4 h-4" />
              </span>
              <span>Ống Kính</span>
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/10 text-purple-600 dark:text-purple-400 font-bold">
              Lens
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold font-sans text-purple-600 dark:text-purple-400 tabular-nums tracking-tight">
            {lensCount} <span className="text-xs font-semibold text-slate-400">chiếc</span>
          </div>
          <p className="text-[11px] text-slate-400 dark:text-zinc-500">Ống kính tiêu cự cố định & zoom</p>
        </div>

        <div className="rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-xs hover:shadow-md transition-all space-y-2">
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
            <span className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Lightbulb className="w-4 h-4" />
              </span>
              <span>Đèn & Ánh Sáng</span>
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold">
              Light
            </span>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold font-sans text-amber-600 dark:text-amber-400 tabular-nums tracking-tight">
            {lightingCount} <span className="text-xs font-semibold text-slate-400">đèn</span>
          </div>
          <p className="text-[11px] text-slate-400 dark:text-zinc-500">Đèn studio, speedlite & trigger</p>
        </div>

        {!isStudioMember && (
          <div className="rounded-2xl border border-slate-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-xs hover:shadow-md transition-all space-y-2 col-span-2 sm:col-span-1">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              <span className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Coins className="w-4 h-4" />
                </span>
                <span>Tổng Tài Sản Kho</span>
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold">
                Vốn Kho
              </span>
            </div>
            <div className="text-xl sm:text-2xl font-extrabold font-sans text-emerald-600 dark:text-emerald-400 tabular-nums tracking-tight truncate" title={`${totalInvestment.toLocaleString('vi-VN')} đ`}>
              {totalInvestment.toLocaleString('vi-VN')} đ
            </div>
            <p className="text-[11px] text-slate-400 dark:text-zinc-500">Tổng giá gốc đầu tư trang thiết bị</p>
          </div>
        )}
      </div>

      {/* Filter, Search, and View Mode Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200/80 dark:border-zinc-800 shadow-xs">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="Tìm theo tên máy, lens, đèn, gimbal..."
            className="w-full h-10 pl-9 pr-4 rounded-xl bg-slate-50/60 dark:bg-zinc-950/50 border border-slate-200/80 dark:border-zinc-800 focus:border-orange-500 focus:ring-1 focus:ring-orange-500 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 outline-none transition-all"
          />
        </div>

        {/* Category Pills & View Switcher */}
        <div className="flex items-center justify-between sm:justify-end gap-2 overflow-x-auto pb-1 sm:pb-0 text-xs">
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-zinc-800 p-1 rounded-xl text-xs font-semibold overflow-x-auto">
            {[
              { id: 'all', label: 'Tất cả' },
              { id: 'camera', label: '📷 Máy ảnh' },
              { id: 'lens', label: '🔍 Ống kính' },
              { id: 'lighting', label: '💡 Đèn' },
              { id: 'accessory', label: '🎬 Phụ kiện' },
            ].map(c => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCategory(c.id)}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all whitespace-nowrap cursor-pointer ${
                  selectedCategory === c.id
                    ? 'bg-orange-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          {/* View Mode Toggle: Grid vs Table */}
          <div className="flex items-center bg-slate-100 dark:bg-zinc-800 p-1 rounded-xl flex-shrink-0 ml-1">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-white dark:bg-zinc-700 text-orange-600 dark:text-orange-400 font-bold shadow-xs'
                  : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Xem dạng lưới (Grid)"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-lg transition-all cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-zinc-700 text-orange-600 dark:text-orange-400 font-bold shadow-xs'
                  : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Xem dạng bảng (Table)"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Gears List Grid or Table */}
      {isLoading ? (
        <div className="min-h-[300px] flex flex-col items-center justify-center space-y-3">
          <Loader2 className="w-7 h-7 text-amber-500 dark:text-amber-400 animate-spin" />
          <p className="text-xs text-slate-500 dark:text-slate-400">Đang tải kho thiết bị của bạn...</p>
        </div>
      ) : filteredGears.length === 0 ? (
        <div className="p-12 text-center rounded-3xl bg-white/60 dark:bg-white/5 backdrop-blur-xl border border-dashed border-slate-300 dark:border-white/10 space-y-3">
          <Camera className="w-10 h-10 text-slate-400 dark:text-slate-600 mx-auto" />
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-300">Chưa có thiết bị nào</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Hãy bấm nút "Thêm Thiết Bị Mới" để khai báo các Body máy, Ống kính, Đèn Studio bạn đang sở hữu.
          </p>
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="px-4 py-2 rounded-xl bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 text-amber-600 dark:text-amber-400 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm Thiết Bị Đầu Tiên</span>
          </button>
        </div>
      ) : viewMode === 'table' ? (
        /* DẠNG BẢNG (TABLE VIEW TRÊN DESKTOP & AUTO-WRAP THÀNH CARDS TRÊN MOBILE) */
        <div className="space-y-4">
          {/* 1. Màn hình Desktop: Table đầy đủ các cột */}
          <div className="hidden md:block rounded-3xl border border-slate-200 dark:border-white/10 bg-white/60 dark:bg-white/5 backdrop-blur-xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-700 dark:text-slate-300 border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-950/80 text-[11px] uppercase tracking-wider text-slate-600 dark:text-slate-400 font-bold">
                    <th className="py-3.5 px-4">Thiết Bị</th>
                    <th className="py-3.5 px-4">Phân Loại</th>
                    <th className="py-3.5 px-4">Trạng Thái Khả Dụng</th>
                    {!isStudioMember && <th className="py-3.5 px-4 text-right">Giá Mua (VNĐ)</th>}
                    <th className="py-3.5 px-4 hidden md:table-cell">Mã Thiết Bị</th>
                    {!isStudioMember && <th className="py-3.5 px-4 text-right">Thao Tác</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/60">
                  {filteredGears.map(gear => {
                    const typeConfig = GEAR_TYPE_LABELS[gear.type] || GEAR_TYPE_LABELS.other;
                    const statusConfig = GEAR_STATUS_LABELS[gear.status] || GEAR_STATUS_LABELS.active;
                    const price = Number(gear.purchase_price) || 0;

                    return (
                      <tr
                        key={gear.id}
                        className="hover:bg-slate-100/70 dark:hover:bg-slate-800/40 transition-colors group"
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="p-2 rounded-xl bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 text-slate-600 dark:text-slate-300 group-hover:text-orange-600 dark:group-hover:text-orange-400 group-hover:border-orange-500/30 transition-colors">
                              {typeConfig.icon}
                            </div>
                            <div>
                              <span className="text-gray-900 dark:text-white font-semibold text-xs block group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">
                                {gear.name}
                              </span>
                              <span className="text-[10px] text-slate-400 md:hidden font-mono">
                                #{gear.id.substring(0, 8)}
                              </span>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4">
                          <span className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold border inline-flex items-center gap-1 ${typeConfig.color}`}>
                            {typeConfig.label.split(' ')[0]}
                          </span>
                        </td>

                        <td className="py-3 px-4">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border inline-flex items-center gap-1.5 ${statusConfig.color}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${gear.status === 'active' ? 'bg-emerald-500' : gear.status === 'maintenance' ? 'bg-amber-500' : 'bg-slate-400'}`} />
                            {statusConfig.label}
                          </span>
                        </td>

                        {!isStudioMember && (
                          <td className="py-3 px-4 text-right">
                            <span className="font-sans font-bold text-slate-900 dark:text-white text-xs tabular-nums">
                              {price > 0 ? `${price.toLocaleString('vi-VN')} đ` : <span className="text-slate-400 dark:text-slate-600 font-normal">Chưa nhập</span>}
                            </span>
                          </td>
                        )}

                        <td className="py-3 px-4 hidden md:table-cell">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-slate-100 dark:bg-zinc-800 text-slate-500 dark:text-zinc-400 border border-slate-200/60 dark:border-white/5">
                            #{gear.id.substring(0, 8)}
                          </span>
                        </td>

                        {!isStudioMember && (
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenEditModal(gear)}
                                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
                                title="Sửa thiết bị"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteGear(gear)}
                                className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-rose-100 dark:hover:bg-rose-950 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 transition-colors"
                                title="Xóa thiết bị"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* 2. Màn hình Mobile: Danh sách thẻ tự động wrap gọn gàng */}
          <div className="md:hidden space-y-3">
            {filteredGears.map(gear => {
              const typeConfig = GEAR_TYPE_LABELS[gear.type] || GEAR_TYPE_LABELS.other;
              const statusConfig = GEAR_STATUS_LABELS[gear.status] || GEAR_STATUS_LABELS.active;
              const price = Number(gear.purchase_price) || 0;

              return (
                <div
                  key={gear.id}
                  className="p-4 rounded-2xl bg-white/70 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 shadow-md space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="p-2 rounded-xl bg-slate-950 border border-slate-800 text-slate-300 flex-shrink-0">
                        {typeConfig.icon}
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-gray-900 dark:text-white font-medium text-sm truncate">
                          {gear.name}
                        </h4>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border inline-block mt-0.5 ${typeConfig.color}`}>
                          {typeConfig.label}
                        </span>
                      </div>
                    </div>

                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border flex-shrink-0 ${statusConfig.color}`}>
                      {statusConfig.label}
                    </span>
                  </div>

                  {!isStudioMember && (
                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800/60 text-xs">
                      <div>
                        <span className="text-[10px] text-slate-400 block font-medium">Giá Trị Mua:</span>
                        <span className="font-mono font-bold text-amber-500 dark:text-amber-300">
                          {price > 0 ? `${price.toLocaleString('vi-VN')} đ` : 'Chưa nhập'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(gear)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-200 dark:hover:bg-slate-700"
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteGear(gear)}
                          className="p-1.5 rounded-lg bg-rose-500/10 text-rose-500 hover:bg-rose-500/20"
                          title="Xóa thiết bị"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* DẠNG LƯỚI (GRID VIEW) */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredGears.map(gear => {
            const typeConfig = GEAR_TYPE_LABELS[gear.type] || GEAR_TYPE_LABELS.other;
            const statusConfig = GEAR_STATUS_LABELS[gear.status] || GEAR_STATUS_LABELS.active;
            const price = Number(gear.purchase_price) || 0;

            return (
              <div
                key={gear.id}
                className="p-5 rounded-3xl bg-white/60 dark:bg-white/5 backdrop-blur-xl border border-white/60 dark:border-white/10 hover:border-amber-500/40 transition-all shadow-sm space-y-3 flex flex-col justify-between group hover:-translate-y-0.5"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border flex items-center gap-1 ${typeConfig.color}`}>
                      {typeConfig.icon}
                      <span>{typeConfig.label.split(' ')[0]}</span>
                    </span>

                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusConfig.color}`}>
                      {statusConfig.label}
                    </span>
                  </div>

                  <h3 className="text-sm font-medium text-gray-900 dark:text-white group-hover:text-amber-500 dark:group-hover:text-amber-300 transition-colors">
                    {gear.name}
                  </h3>

                  <div className="pt-2 flex items-center justify-between text-xs border-t border-slate-200/60 dark:border-white/10">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <Coins className="w-3 h-3 text-amber-500 dark:text-amber-400" />
                      <span>Giá mua:</span>
                    </span>
                    <span className="font-mono font-bold text-amber-600 dark:text-amber-300 text-xs">
                      {price > 0 ? `${price.toLocaleString('vi-VN')} đ` : <span className="text-slate-400 dark:text-slate-600 font-normal">Chưa nhập</span>}
                    </span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200/60 dark:border-white/10 flex items-center justify-between text-xs">
                  <span className="text-[11px] text-slate-400 dark:text-slate-500 font-mono">
                    ID: {gear.id.substring(0, 8)}...
                  </span>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleOpenEditModal(gear)}
                      className="p-1.5 rounded-lg bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
                      title="Sửa thiết bị"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteGear(gear)}
                      className="p-1.5 rounded-lg bg-white/80 dark:bg-white/10 hover:bg-rose-100 dark:hover:bg-rose-950/80 hover:text-rose-600 dark:hover:text-rose-300 text-slate-400 transition-colors"
                      title="Xóa thiết bị"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}


      {/* Add / Edit Gear Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 overflow-hidden"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="relative z-10 w-full max-w-md rounded-3xl bg-zinc-950 border border-zinc-800 shadow-2xl p-6 space-y-5 text-zinc-100 max-h-[90vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="absolute top-5 right-5 p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-400 flex items-center justify-center">
                <Camera className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">
                  {editingGear ? 'Chỉnh Sửa Thiết Bị' : 'Thêm Thiết Bị Mới'}
                </h3>
                <p className="text-xs text-zinc-400">
                  {editingGear ? 'Cập nhật thông tin thiết bị trong kho' : 'Khai báo thiết bị bạn đang sở hữu'}
                </p>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Quick Presets for New Gear */}
              {!editingGear && (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-amber-400 flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Chọn Nhanh Thiết Bị Phổ Biến (Mirmia Presets):</span>
                  </label>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-1.5 rounded-xl bg-zinc-900/80 border border-zinc-800">
                    {STUDIO_PRESETS.map((preset, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => {
                          setGearName(preset.name);
                          setGearType(preset.type);
                          setPurchasePrice(preset.price);
                        }}
                        className="px-2 py-1 rounded-lg text-[10px] font-medium bg-zinc-950 hover:bg-amber-500/20 hover:text-amber-300 border border-zinc-800 text-zinc-300 transition-colors"
                      >
                        + {preset.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Tên Thiết Bị */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-zinc-300">
                  Tên Thiết Bị (Model / Hãng) *
                </label>
                <input
                  type="text"
                  required
                  value={gearName}
                  onChange={e => setGearName(e.target.value)}
                  placeholder="VD: Canon EOS R hoặc Lens RF 85mm f/2"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 focus:border-amber-400 text-xs text-white placeholder-zinc-500 transition-all outline-none"
                />
              </div>

              {/* Phân Loại */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-zinc-300">
                  Phân Loại Thiết Bị *
                </label>
                <select
                  value={gearType}
                  onChange={e => setGearType(e.target.value as GearType)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 focus:border-amber-400 text-xs text-white transition-all outline-none"
                >
                  <option value="camera">📷 Máy ảnh (Body Camera)</option>
                  <option value="lens">🔍 Ống kính (Lens)</option>
                  <option value="lighting">💡 Đèn Studio / Flash</option>
                  <option value="audio">🎙️ Âm thanh / Micro thu âm</option>
                  <option value="accessory">🎬 Phụ kiện / Gimbal / Chân máy</option>
                  <option value="other">🔧 Khác</option>
                </select>
              </div>

              {/* Giá Mua Thiết Bị (VNĐ) - Dành cho tính ROI */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
                    <Coins className="w-3.5 h-3.5 text-amber-400" />
                    <span>Giá Mua Thiết Bị (VNĐ)</span>
                  </label>
                  {parseCurrencyVND(purchasePrice) > 0 && (
                    <span className="text-[11px] font-mono text-amber-300 font-bold bg-amber-500/10 px-2 py-0.5 rounded-lg border border-amber-500/20">
                      {parseCurrencyVND(purchasePrice).toLocaleString('vi-VN')} đ
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={formatCurrencyVND(purchasePrice)}
                    onChange={e => {
                      const raw = e.target.value;
                      if (!raw.trim()) {
                        setPurchasePrice('');
                      } else {
                        setPurchasePrice(parseCurrencyVND(raw));
                      }
                    }}
                    placeholder="VD: 13.250.000 (13 triệu 250 nghìn VNĐ)"
                    className="w-full pl-3.5 pr-14 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 focus:border-amber-400 text-xs text-white placeholder-zinc-500 transition-all outline-none font-mono"
                  />
                  <span className="absolute right-3.5 top-2.5 text-xs text-zinc-500 font-bold">
                    VNĐ
                  </span>
                </div>
                <p className="text-[11px] text-zinc-500">
                  Dùng để tính toán Tiến độ Hoàn Vốn (ROI Progress Bar) trên Dashboard.
                </p>
              </div>

              {/* Trạng Thái */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-zinc-300">
                  Trạng Thái Khả Dụng *
                </label>
                <select
                  value={gearStatus}
                  onChange={e => setGearStatus(e.target.value as GearStatus)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 focus:border-amber-400 text-xs text-white transition-all outline-none"
                >
                  <option value="active">🟢 Đang hoạt động tốt (Sẵn sàng đi show)</option>
                  <option value="maintenance">🟡 Đang bảo dưỡng / vệ sinh</option>
                  <option value="retired">⚪ Ngừng sử dụng / Đã bán</option>
                </select>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs font-bold transition-colors"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Đang lưu...</span>
                    </>
                  ) : (
                    <span>{editingGear ? 'Cập Nhật' : 'Thêm Vào Kho'}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </motion.div>
  );
};
