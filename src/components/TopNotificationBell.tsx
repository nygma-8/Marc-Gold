import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, Check, ExternalLink } from 'lucide-react';
import type { NotificationRecord } from '../types/macro.ts';

interface UnreadNotificationsResponse {
  unread_count: number;
  badge_display: string;
  notifications: NotificationRecord[];
}

interface TopNotificationBellProps {
  refreshKey?: string | null;
  onSelectNotification?: (item: NotificationRecord) => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  automated_monitor: 'Macro Alert',
  monthly_cycle: 'Monthly Catalyst',
  minibot_digest: 'Minibot Digest',
  daily_articles: 'Daily Articles',
  macro_update: 'Macro Update',
};

function formatNotifTimestamp(iso: string): string {
  try {
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return iso;
    return parsed.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function TopNotificationBell({
  refreshKey,
  onSelectNotification,
}: TopNotificationBellProps) {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [badgeDisplay, setBadgeDisplay] = useState('0');
  const [isUpdating, setIsUpdating] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications/unread');
      if (!res.ok) return;
      const data = (await res.json()) as UnreadNotificationsResponse;
      const list = Array.isArray(data.notifications) ? data.notifications : [];
      const count = typeof data.unread_count === 'number'
        ? data.unread_count
        : list.filter((n) => !n.read).length;
      setNotifications(list);
      setUnreadCount(count);
      setBadgeDisplay(data.badge_display || (count > 99 ? '99+' : String(count)));
    } catch {
      // Non-fatal: next poll or open will retry
    }
  }, []);

  useEffect(() => {
    void fetchNotifications();
    const timer = setInterval(() => {
      void fetchNotifications();
    }, 15000);
    return () => clearInterval(timer);
  }, [fetchNotifications]);

  useEffect(() => {
    if (refreshKey) {
      void fetchNotifications();
    }
  }, [refreshKey, fetchNotifications]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleToggleOpen = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      void fetchNotifications();
    }
  };

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || isUpdating) return;
    setIsUpdating(true);
    try {
      const res = await fetch('/api/notifications/mark-read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ all: true }),
      });
      if (res.ok) {
        setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
        setUnreadCount(0);
        setBadgeDisplay('0');
        await fetchNotifications();
      }
    } finally {
      setIsUpdating(false);
    }
  };

  const handleSelectItem = async (item: NotificationRecord) => {
    if (!item.read) {
      try {
        const res = await fetch('/api/notifications/mark-read', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.id }),
        });
        if (res.ok) {
          const data = (await res.json()) as { unread_count?: number };
          setNotifications((prev) =>
            prev.map((n) => (n.id === item.id ? { ...n, read: true } : n))
          );
          if (typeof data.unread_count === 'number') {
            setUnreadCount(data.unread_count);
            setBadgeDisplay(data.unread_count > 99 ? '99+' : String(data.unread_count));
          } else {
            await fetchNotifications();
          }
        }
      } catch {
        // Non-fatal
      }
    }

    setOpen(false);
    onSelectNotification?.(item);
  };

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={open}
        aria-haspopup="menu"
        className="relative min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 focus-visible:ring-offset-2"
      >
        <Bell className="w-5 h-5" aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white tabular-nums shadow-sm"
          >
            {badgeDisplay}
          </span>
        )}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Notification center"
          className="fixed inset-x-3 top-[4.25rem] sm:inset-x-auto sm:top-auto sm:absolute sm:right-0 sm:mt-2 w-auto sm:w-96 origin-top-right rounded-lg border border-slate-200 bg-white shadow-xl z-50 overflow-hidden"
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 bg-slate-50">
            <div className="flex items-center gap-2" aria-live="polite">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                Updates
              </span>
              {unreadCount > 0 && (
                <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white tabular-nums">
                  {badgeDisplay}
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                disabled={isUpdating}
                className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50 hover:text-amber-800 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
              >
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
            {notifications.length === 0 ? (
              <li className="px-4 py-8 text-center text-xs text-slate-500">
                No macro updates or alerts logged yet.
              </li>
            ) : (
              notifications.map((item) => (
                <li
                  key={item.id}
                  className={`transition-colors ${
                    item.read ? 'bg-white' : 'bg-amber-50/40'
                  }`}
                >
                  <div className="flex items-start gap-2.5 px-4 py-3 hover:bg-slate-50">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleSelectItem(item)}
                      className="flex-1 text-left min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          {CATEGORY_LABELS[item.category] || item.category}
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono tabular-nums shrink-0">
                          {formatNotifTimestamp(item.created_at_utc)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-start gap-2">
                        {!item.read && (
                          <span
                            aria-label="Unread"
                            className="mt-1.5 inline-block h-2 w-2 shrink-0 rounded-full bg-red-500"
                          />
                        )}
                        <p
                          className={`text-sm leading-snug ${
                            item.read ? 'font-normal text-slate-600' : 'font-semibold text-slate-900'
                          }`}
                        >
                          {item.title}
                        </p>
                      </div>
                      {item.details && (
                        <p className="mt-1 text-xs text-slate-500 line-clamp-2">
                          {item.details}
                        </p>
                      )}
                    </button>

                    {item.url && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open source link for ${item.title}`}
                        className="mt-0.5 p-1 text-slate-400 hover:text-amber-700 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 shrink-0"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </li>
              ))
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
