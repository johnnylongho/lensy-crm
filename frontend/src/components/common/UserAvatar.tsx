import React, { useState, useEffect } from 'react';
import { User } from 'lucide-react';

interface UserAvatarProps {
  src?: string | null;
  name?: string | null;
  className?: string;
  iconClassName?: string;
  textClassName?: string;
  title?: string;
}

function getInitials(name?: string | null): string {
  const clean = (name || '').trim();
  if (!clean) return '';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Avatar tài khoản người dùng chuẩn:
 * - Hiển thị ảnh thật nếu có `src` hợp lệ.
 * - Tuyệt đối không chèn ảnh AI/stock giả khi chưa có ảnh: dùng nền xám trung tính với chữ cái đầu tên hoặc icon User xám.
 */
export const UserAvatar: React.FC<UserAvatarProps> = ({
  src,
  name,
  className = 'w-10 h-10',
  iconClassName = 'w-4 h-4',
  textClassName = 'text-xs font-bold',
  title,
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  const cleanSrc = (src || '').trim();
  const initials = getInitials(name);

  if (cleanSrc && !hasError) {
    return (
      <div
        className={`${className} rounded-full overflow-hidden bg-slate-100 dark:bg-zinc-800 border border-slate-200/80 dark:border-zinc-700 shrink-0`}
        title={title || name || undefined}
      >
        <img
          src={cleanSrc}
          alt={name || 'Avatar'}
          className="w-full h-full object-cover block"
          onError={() => setHasError(true)}
        />
      </div>
    );
  }

  return (
    <div
      className={`${className} rounded-full overflow-hidden bg-slate-100 dark:bg-zinc-800 border border-slate-200/90 dark:border-zinc-700 text-slate-500 dark:text-zinc-400 flex items-center justify-center shrink-0 select-none`}
      title={title || name || undefined}
    >
      {initials ? (
        <span className={`${textClassName} leading-none tracking-tight`}>
          {initials}
        </span>
      ) : (
        <User className={iconClassName} />
      )}
    </div>
  );
};
