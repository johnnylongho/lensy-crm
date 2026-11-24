import React, { useState } from 'react';
import { CalendarEvent, BookingStatus } from '../../types';
import {
  Trash2,
  History,
  Pencil,
} from 'lucide-react';
import { BookingStatusSelect, STATUS_CONFIG } from './BookingStatusSelect';
import { ZaloNotificationModal } from './ZaloNotificationModal';
import { CompletedShootsHistoryModal } from './CompletedShootsHistoryModal';
import { getCategoryConfig } from '../../utils/categoryConfig';
import { formatShowCode } from '../../utils/showCode';
import { VerifiedBadge } from '../common/VerifiedBadge';
import {
  DndContext,
  DragOverlay,
  pointerWithin,
  rectIntersection,
  closestCenter,
  CollisionDetection,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragStartEvent,
  DragEndEvent,
  DragOverEvent,
  useDroppable,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

interface Props {
  events: CalendarEvent[];
  onStatusChange?: (eventId: string, newStatus: BookingStatus) => void;
  onSelectBooking?: (booking: CalendarEvent) => void;
  onOpenDebtReminder?: (booking: CalendarEvent) => void;
  onDeleteBooking?: (booking: CalendarEvent) => void;
  onEditFinancials?: (booking: CalendarEvent) => void;
  onEditCategory?: (booking: CalendarEvent) => void;
  studioName?: string;
}

interface ColumnDef {
  status: BookingStatus;
  stepNum: string;
  title: string;
  dotColor: string;
  matchStatuses: BookingStatus[];
}

const COLUMNS: ColumnDef[] = [
  {
    status: 'lead',
    stepNum: '1',
    title: 'Mới hỏi',
    dotColor: 'bg-amber-400',
    matchStatuses: ['lead', 'cho_coc', 'cho_xac_nhan_coc'],
  },
  {
    status: 'deposited',
    stepNum: '2',
    title: 'Đã cọc',
    dotColor: 'bg-emerald-400',
    matchStatuses: ['deposited', 'da_chot', 'confirmed'],
  },
  {
    status: 'shot',
    stepNum: '3',
    title: 'Đã chụp',
    dotColor: 'bg-blue-400',
    matchStatuses: ['shot'],
  },
  {
    status: 'editing',
    stepNum: '4',
    title: 'Đang sửa ảnh',
    dotColor: 'bg-indigo-400',
    matchStatuses: ['editing', 'da_tra_file'],
  },
  {
    status: 'done',
    stepNum: '5',
    title: 'Hoàn tất',
    dotColor: 'bg-emerald-400',
    matchStatuses: ['done', 'hoan_thanh'],
  },
];

// Thời gian 7 ngày (mili giây) dùng cho Auto-Archive cột Hoàn tất
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

// Hàm kiểm tra thẻ hoàn tất có trong vòng 7 ngày gần nhất hay không
export const isDoneRecently = (e: CalendarEvent): boolean => {
  const dateStr = e.updated_at || e.eventDate;
  if (!dateStr) return true;
  const itemTime = new Date(dateStr).getTime();
  if (isNaN(itemTime)) return true;
  return Date.now() - itemTime <= SEVEN_DAYS_MS;
};

// Tính toán số tiền nợ chưa thu
function calculateDebt(item: CalendarEvent) {
  const effectiveDeposit =
    (item.status === 'deposited' || item.status === 'da_chot') && (!item.depositAmount || item.depositAmount === 0)
      ? Math.round(item.packagePrice * 0.3)
      : item.depositAmount || 0;

  const effectivePaid =
    item.status === 'done' || item.status === 'hoan_thanh'
      ? item.packagePrice
      : item.paidAmount && item.paidAmount > 0
      ? item.paidAmount
      : effectiveDeposit;

  const remainingDebt = Math.max(0, item.packagePrice - effectivePaid);
  return { effectiveDeposit, effectivePaid, remainingDebt };
}

// Thuật toán nhận diện va chạm tối ưu cho Kanban
const kanbanCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  if (pointerCollisions.length > 0) {
    return pointerCollisions;
  }
  const rectCollisions = rectIntersection(args);
  if (rectCollisions.length > 0) {
    return rectCollisions;
  }
  return closestCenter(args);
};

/**
 * COMPACT KANBAN CARD:
 * Thiết kế lại thẻ riêng cho bảng Kanban theo yêu cầu UI/UX:
 * - Rút gọn tối đa: Tên Khách Hàng (In đậm), Ngày chụp, Trạng thái thanh toán ngắn gọn ("Nợ: 5.000.000đ" nhỏ màu đỏ).
 * - Ẩn toàn bộ thông tin thứ cấp: Địa chỉ chi tiết, Giờ giấc, Tổng gói, Số máy/lens (chỉ hiện khi click mở Drawer/Modal chi tiết).
 * - Giảm padding & gap (p-3, space-y-2) giúp thẻ dẹt, gọn gàng và không chiếm diện tích.
 * - Icon Thùng rác (Trash Icon, màu đỏ nhạt khi hover) trong cụm thao tác.
 */
const CompactKanbanCardContent: React.FC<{
  item: CalendarEvent;
  allEvents?: CalendarEvent[];
  isOverlay?: boolean;
  onSelectBooking?: (booking: CalendarEvent) => void;
  onOpenDebtReminder?: (booking: CalendarEvent) => void;
  onStatusChange?: (eventId: string, newStatus: BookingStatus) => void;
  onDeleteBooking?: (booking: CalendarEvent) => void;
  onEditFinancials?: (booking: CalendarEvent) => void;
  onEditCategory?: (booking: CalendarEvent) => void;
}> = ({
  item,
  allEvents,
  isOverlay = false,
  onSelectBooking,
  onOpenDebtReminder,
  onStatusChange,
  onDeleteBooking,
  onEditFinancials,
  onEditCategory,
}) => {
  const { remainingDebt } = calculateDebt(item);
  const catCfg = getCategoryConfig(item.category || item.sessionType);
  const statusTheme = STATUS_CONFIG[item.status] || STATUS_CONFIG.lead;

  return (
    <div
      onClick={() => onSelectBooking && onSelectBooking(item)}
      className={`w-full p-2.5 rounded-xl border border-slate-200/90 dark:border-white/10 ${
        statusTheme.accentBorder || 'border-l-3 border-l-blue-500'
      } bg-white dark:bg-zinc-900/90 backdrop-blur-md select-none transition-all duration-150 shadow-2xs hover:shadow-xs flex flex-col gap-2 text-xs overflow-hidden ${
        isOverlay
          ? 'rotate-2 scale-105 shadow-xl ring-2 ring-orange-500 cursor-grabbing'
          : 'hover:border-slate-300 dark:hover:border-white/20 cursor-grab active:cursor-grabbing'
      }`}
    >
      {/* Hàng 1: Tên Khách Hàng (In đậm) & Cụm thao tác nhanh (Đổi status xs, Nút xóa) */}
      <div className="flex items-center justify-between gap-1.5 w-full min-w-0">
        <span
          className="font-bold text-slate-900 dark:text-zinc-100 text-xs leading-snug hover:text-orange-600 dark:hover:text-orange-400 transition-colors truncate"
          title={item.clientName}
        >
          {item.clientName}
        </span>

        {/* Cụm thao tác nhanh: Đổi status + Xóa */}
        <div
          className="flex items-center gap-1 flex-shrink-0"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {onStatusChange && (
            <BookingStatusSelect
              status={item.status}
              onChange={newStatus => {
                onStatusChange(item.id, newStatus);
              }}
              size="xs"
            />
          )}

          {onDeleteBooking && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDeleteBooking(item);
              }}
              className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
              title="Xóa lịch chụp"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Hàng 2: Mã Show & Nhãn phân loại loại hình chụp (Category Badge) */}
      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
        <span className="text-[10px] font-mono font-bold text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-500/10 px-1.5 py-0.5 rounded border border-orange-200/60 dark:border-orange-500/20 shrink-0">
          #{formatShowCode(item, allEvents)}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (onEditCategory) onEditCategory(item);
          }}
          className={`text-[10px] px-1.5 py-0.5 rounded-md font-semibold border flex items-center gap-1 transition-all hover:opacity-85 cursor-pointer max-w-full truncate shadow-2xs ${catCfg.color}`}
          title={catCfg.label}
        >
          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${catCfg.dotColor}`} />
          <span className="truncate">{catCfg.label}</span>
        </button>
      </div>

      {/* Hàng 3: Ngày chụp + Staff Avatars (Trái) & Trạng thái thanh toán (Phải) */}
      <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-100 dark:border-white/5 w-full text-[10px]">
        {/* Ngày chụp + Staff Avatars */}
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-mono text-slate-500 dark:text-zinc-400 truncate">
            {item.eventDate}
          </span>

          {/* Avatar nhỏ của Thợ chụp và MUA */}
          {(item.photographer || item.makeup_artist) && (
            <div className="flex items-center -space-x-1.5 flex-shrink-0">
              {item.photographer && (
                <div className="relative shrink-0">
                  <div
                    className="w-[18px] h-[18px] min-w-[18px] min-h-[18px] max-w-[18px] max-h-[18px] rounded-full overflow-hidden border border-orange-400/80 bg-orange-100 shadow-2xs shrink-0"
                    title={`Thợ chụp: ${item.photographer?.full_name || 'Thợ ảnh'}${item.photographer?.is_verified ? ' (Đã xác thực)' : ''}`}
                  >
                    <img
                      src={item.photographer.avatar_url || '/mirmia-logo.png'}
                      alt={item.photographer?.full_name || 'Thợ ảnh'}
                      className="w-full h-full object-cover block"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = '/mirmia-logo.png';
                      }}
                    />
                  </div>
                  {item.photographer.is_verified && (
                    <span className="absolute -bottom-0.5 -right-0.5 bg-white dark:bg-zinc-900 rounded-full flex items-center justify-center pointer-events-none">
                      <VerifiedBadge className="w-2 h-2" />
                    </span>
                  )}
                </div>
              )}
              {item.makeup_artist && (
                <div className="relative shrink-0">
                  <div
                    className="w-[18px] h-[18px] min-w-[18px] min-h-[18px] max-w-[18px] max-h-[18px] rounded-full overflow-hidden border border-fuchsia-400/80 bg-fuchsia-100 shadow-2xs shrink-0"
                    title={`Thợ Makeup (MUA): ${item.makeup_artist?.full_name || 'MUA'}${item.makeup_artist?.is_verified ? ' (Đã xác thực)' : ''}`}
                  >
                    <img
                      src={item.makeup_artist.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'}
                      alt={item.makeup_artist?.full_name || 'MUA'}
                      className="w-full h-full object-cover block"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = '/mirmia-logo.png';
                      }}
                    />
                  </div>
                  {item.makeup_artist.is_verified && (
                    <span className="absolute -bottom-0.5 -right-0.5 bg-white dark:bg-zinc-900 rounded-full flex items-center justify-center pointer-events-none">
                      <VerifiedBadge className="w-2 h-2" />
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Trạng thái thanh toán ngắn gọn: "Nợ: 550k" hoặc "Đủ 100%" + Nút Sửa tài chính */}
        <div className="flex items-center gap-1 shrink-0" onPointerDown={(e) => e.stopPropagation()}>
          {remainingDebt > 0 ? (
            <span
              onClick={(e) => {
                if (
                  onOpenDebtReminder &&
                  (item.status === 'editing' || item.status === 'da_tra_file' || item.status === 'done')
                ) {
                  e.stopPropagation();
                  onOpenDebtReminder(item);
                }
              }}
              className={`font-mono font-bold px-1.5 py-0.5 rounded-md border flex items-center gap-1 shrink-0 text-[10px] ${
                onOpenDebtReminder && (item.status === 'editing' || item.status === 'da_tra_file' || item.status === 'done')
                  ? 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-200/80 dark:border-rose-900/50 hover:bg-rose-100 cursor-pointer'
                  : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border-amber-200/80 dark:border-amber-900/50'
              }`}
              title={`Còn nợ: ${remainingDebt.toLocaleString('vi-VN')} đ`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />
              <span>
                Nợ: {remainingDebt >= 1000000 ? `${(remainingDebt / 1000000).toFixed(1).replace('.0', '')}tr` : `${Math.round(remainingDebt / 1000)}k`}
              </span>
            </span>
          ) : (
            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200/80 dark:border-emerald-900/50 flex items-center gap-1 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
              <span>Đủ 100%</span>
            </span>
          )}

          {onEditFinancials && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEditFinancials(item);
              }}
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:text-zinc-500 dark:hover:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              title="Cập nhật tài chính"
            >
              <Pencil className="w-2.5 h-2.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

// Sortable Card Wrapper
const SortableCard: React.FC<{
  item: CalendarEvent;
  allEvents?: CalendarEvent[];
  columnStatus: BookingStatus;
  onSelectBooking?: (booking: CalendarEvent) => void;
  onOpenDebtReminder?: (booking: CalendarEvent) => void;
  onStatusChange?: (eventId: string, newStatus: BookingStatus) => void;
  onDeleteBooking?: (booking: CalendarEvent) => void;
  onEditFinancials?: (booking: CalendarEvent) => void;
  onEditCategory?: (booking: CalendarEvent) => void;
}> = ({ item, allEvents, columnStatus, onSelectBooking, onOpenDebtReminder, onStatusChange, onDeleteBooking, onEditFinancials, onEditCategory }) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: item.id,
    data: {
      type: 'Card',
      item,
      columnStatus,
    },
  });

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition: isDragging ? undefined : transition,
    touchAction: 'none',
  };

  if (isDragging) {
    return (
      <div
        ref={setNodeRef}
        style={style}
        className="w-full rounded-xl border-2 border-dashed border-amber-500/40 bg-amber-500/5 min-h-[75px] opacity-40 transition-none"
      />
    );
  }

  return (
    <div ref={setNodeRef} style={style} {...attributes} {...listeners} className="w-full">
      <CompactKanbanCardContent
        item={item}
        allEvents={allEvents}
        onSelectBooking={onSelectBooking}
        onOpenDebtReminder={onOpenDebtReminder}
        onStatusChange={onStatusChange}
        onDeleteBooking={onDeleteBooking}
        onEditFinancials={onEditFinancials}
        onEditCategory={onEditCategory}
      />
    </div>
  );
};

// Droppable Column Component
const KanbanColumn: React.FC<{
  column: ColumnDef;
  events: CalendarEvent[];
  allEvents?: CalendarEvent[];
  totalColEventsCount: number;
  archivedCount: number;
  isHighlighted?: boolean;
  onSelectBooking?: (booking: CalendarEvent) => void;
  onOpenDebtReminder?: (booking: CalendarEvent) => void;
  onStatusChange?: (eventId: string, newStatus: BookingStatus) => void;
  onDeleteBooking?: (booking: CalendarEvent) => void;
  onEditFinancials?: (booking: CalendarEvent) => void;
  onEditCategory?: (booking: CalendarEvent) => void;
  onOpenDoneHistory?: () => void;
}> = ({
  column,
  events,
  allEvents,
  totalColEventsCount,
  archivedCount,
  isHighlighted = false,
  onSelectBooking,
  onOpenDebtReminder,
  onStatusChange,
  onDeleteBooking,
  onEditFinancials,
  onEditCategory,
  onOpenDoneHistory,
}) => {
  const { setNodeRef, isOver } = useDroppable({
    id: column.status,
    data: {
      type: 'Column',
      status: column.status,
    },
  });

  const totalRevenue = events.reduce((acc, e) => acc + e.packagePrice, 0);
  const activeHover = isOver || isHighlighted;
  const isDoneColumn = column.status === 'done';

  return (
    <div
      ref={setNodeRef}
      className={`w-full min-w-0 flex flex-col rounded-2xl p-2.5 sm:p-3 transition-all duration-150 ${
        activeHover
          ? 'border border-orange-400 bg-orange-500/10 dark:bg-orange-500/10 shadow-md ring-2 ring-orange-400/40 backdrop-blur-2xl'
          : 'bg-slate-50/70 dark:bg-zinc-900/50 border border-slate-200/80 dark:border-white/5 backdrop-blur-2xl shadow-2xs'
      }`}
    >
      {/* Column Header */}
      <div className="pb-2 mb-2 border-b border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`w-2 h-2 rounded-full ${column.dotColor} shrink-0`} />
          <span className="text-xs font-bold text-slate-800 dark:text-zinc-100 truncate">
            {column.title}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {isDoneColumn && archivedCount > 0 && (
            <span
              className="text-[9px] px-1 py-0.2 rounded font-mono font-bold bg-slate-200/60 dark:bg-white/10 text-slate-600 dark:text-zinc-400"
              title={`Đã lưu trữ ${archivedCount} lịch hoàn tất > 7 ngày`}
            >
              +{archivedCount}
            </span>
          )}
          <span className="px-1.5 py-0.2 text-[10px] font-mono font-bold rounded-full bg-white dark:bg-zinc-800 text-slate-700 dark:text-zinc-200 border border-slate-200/60 dark:border-white/10 shadow-2xs">
            {events.length}
          </span>
        </div>
      </div>

      {/* Subtotal of column */}
      <div className="mb-2 px-0.5 text-[10px] text-slate-500 dark:text-zinc-400 font-mono flex items-center justify-between">
        <span>Tổng giá trị:</span>
        <span className="font-bold text-slate-900 dark:text-white">
          {totalRevenue >= 1000000
            ? `${(totalRevenue / 1000000).toFixed(1).replace('.0', '')}tr`
            : `${totalRevenue.toLocaleString('vi-VN')} đ`}
        </span>
      </div>

      {/* Cards list with SortableContext */}
      <SortableContext items={events.map(e => e.id)} strategy={verticalListSortingStrategy}>
        <div className="space-y-2 flex-1 min-h-[90px]">
          {events.length === 0 ? (
            <div
              className={`text-center py-6 px-1 text-[11px] border border-dashed rounded-xl transition-colors ${
                activeHover
                  ? 'border-orange-400 bg-orange-500/10 text-orange-600 dark:text-orange-300 font-bold'
                  : 'border-slate-200 dark:border-white/10 text-slate-400 dark:text-zinc-500'
              }`}
            >
              {activeHover ? 'Thả vào đây' : 'Trống lịch'}
            </div>
          ) : (
            events.map(item => (
              <SortableCard
                key={item.id}
                item={item}
                allEvents={allEvents}
                columnStatus={column.status}
                onSelectBooking={onSelectBooking}
                onOpenDebtReminder={onOpenDebtReminder}
                onStatusChange={onStatusChange}
                onDeleteBooking={onDeleteBooking}
                onEditFinancials={onEditFinancials}
                onEditCategory={onEditCategory}
              />
            ))
          )}
        </div>
      </SortableContext>

      {/* Cơ chế Auto-Archive: Nút "Xem lịch sử hoàn tất" ở cuối cột Hoàn tất */}
      {isDoneColumn && onOpenDoneHistory && (
        <div className="pt-2 mt-auto border-t border-slate-200/60 dark:border-white/10">
          <button
            type="button"
            onClick={onOpenDoneHistory}
            className="w-full py-1.5 px-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/20 dark:hover:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold flex items-center justify-center gap-1 transition-all shadow-2xs cursor-pointer"
          >
            <History className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            <span className="truncate">Lịch sử ({totalColEventsCount})</span>
          </button>
        </div>
      )}
    </div>
  );
};

export const KanbanView: React.FC<Props> = ({
  events,
  onStatusChange,
  onSelectBooking,
  onOpenDebtReminder,
  onDeleteBooking,
  onEditFinancials,
  onEditCategory,
  studioName,
}) => {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const [isDoneHistoryOpen, setIsDoneHistoryOpen] = useState(false);
  const [zaloNotification, setZaloNotification] = useState<{
    isOpen: boolean;
    booking: CalendarEvent | null;
    targetStatus: BookingStatus | null;
  }>({
    isOpen: false,
    booking: null,
    targetStatus: null,
  });

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
  };

  const handleDragOver = (event: DragOverEvent) => {
    setOverId(event.over?.id ? String(event.over.id) : null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    setOverId(null);

    if (!over) return;

    const activeEventId = String(active.id);
    const activeBooking = events.find(e => e.id === activeEventId);
    if (!activeBooking) return;

    let targetStatus: BookingStatus | null = null;

    const overData = over.data?.current;
    if (overData?.columnStatus) {
      targetStatus = overData.columnStatus;
    } else if (overData?.status) {
      targetStatus = overData.status;
    }

    if (!targetStatus) {
      const directCol = COLUMNS.find(c => c.status === over.id);
      if (directCol) {
        targetStatus = directCol.status;
      }
    }

    if (!targetStatus) {
      const overBooking = events.find(e => e.id === over.id);
      if (overBooking) {
        const parentCol = COLUMNS.find(c =>
          c.status === overBooking.status || c.matchStatuses.includes(overBooking.status)
        );
        if (parentCol) {
          targetStatus = parentCol.status;
        }
      }
    }

    if (targetStatus && targetStatus !== activeBooking.status) {
      if (onStatusChange) {
        onStatusChange(activeBooking.id, targetStatus);
      }

      if (
        targetStatus === 'deposited' ||
        targetStatus === 'da_chot' ||
        targetStatus === 'done' ||
        targetStatus === 'hoan_thanh'
      ) {
        setZaloNotification({
          isOpen: true,
          booking: { ...activeBooking, status: targetStatus },
          targetStatus: targetStatus,
        });
      }
    }
  };

  const activeBooking = activeId ? events.find(e => e.id === activeId) : null;

  // Danh sách toàn bộ các buổi chụp đã hoàn tất để hiển thị trong Modal Lịch sử
  const allCompletedBookings = events.filter(
    e => e.status === 'done' || e.status === 'hoan_thanh'
  );

  return (
    <div className="space-y-4">
      {/* Title & Pipeline View Header */}
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base sm:text-lg font-bold text-gray-900 dark:text-white">
          Tiến Độ Lịch Chụp
        </h3>
      </div>

      {/* 5 Kanban Columns: Tối ưu Grid 5 cột nằm gọn 1 màn hình, hoàn toàn không cuộn ngang */}
      <DndContext
        sensors={sensors}
        collisionDetection={kanbanCollisionDetection}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2 lg:gap-2.5 w-full">
          {COLUMNS.map(col => {
            const allColEvents = events.filter(
              e => col.matchStatuses.includes(e.status) || e.status === col.status
            );

            // Auto-Archive cho cột 'done': Chỉ hiển thị các thẻ được cập nhật trong 7 ngày gần nhất
            const isDoneColumn = col.status === 'done';
            const displayedEvents = isDoneColumn
              ? allColEvents.filter(isDoneRecently)
              : allColEvents;

            const archivedCount = isDoneColumn
              ? allColEvents.length - displayedEvents.length
              : 0;

            const isColHighlighted = Boolean(
              overId &&
                (col.status === overId ||
                  displayedEvents.some(e => e.id === overId))
            );

            return (
              <KanbanColumn
                key={col.status}
                column={col}
                events={displayedEvents}
                allEvents={events}
                totalColEventsCount={allColEvents.length}
                archivedCount={archivedCount}
                isHighlighted={isColHighlighted}
                onSelectBooking={onSelectBooking}
                onOpenDebtReminder={onOpenDebtReminder}
                onStatusChange={onStatusChange}
                onDeleteBooking={onDeleteBooking}
                onEditFinancials={onEditFinancials}
                onEditCategory={onEditCategory}
                onOpenDoneHistory={() => setIsDoneHistoryOpen(true)}
              />
            );
          })}
        </div>

        {/* Drag Overlay: Hiển thị Compact Card nổi khi đang kéo thả */}
        <DragOverlay
          dropAnimation={{
            duration: 150,
            easing: 'cubic-bezier(0.18, 0.67, 0.6, 1.22)',
          }}
        >
          {activeBooking ? (
            <div className="w-[260px] max-w-full cursor-grabbing pointer-events-none">
              <CompactKanbanCardContent item={activeBooking} allEvents={events} isOverlay={true} />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {/* Modal Lịch Sử Lịch Chụp Hoàn Tất (Auto-Archive Viewer) */}
      <CompletedShootsHistoryModal
        isOpen={isDoneHistoryOpen}
        onClose={() => setIsDoneHistoryOpen(false)}
        completedBookings={allCompletedBookings}
        onSelectBooking={onSelectBooking}
        onDeleteBooking={onDeleteBooking}
      />

      {/* Modal Gửi thông báo Zalo tự động chăm sóc khách hàng */}
      <ZaloNotificationModal
        isOpen={zaloNotification.isOpen}
        booking={zaloNotification.booking}
        targetStatus={zaloNotification.targetStatus}
        studioName={studioName}
        onClose={() =>
          setZaloNotification({ isOpen: false, booking: null, targetStatus: null })
        }
      />
    </div>
  );
};
