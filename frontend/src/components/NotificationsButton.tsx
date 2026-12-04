import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Bell, CheckCheck } from 'lucide-react';
import { useOwner } from '@/context/OwnerContext';
import { useToast } from '@/context/ToastContext';
import { usePinLink, useQuery } from '@/hooks';
import { api } from '@/services/api';
import { queryCache } from '@/services/queryCache';
import { cn, timeAgo } from '@/utils';
import { Avatar } from './Avatar';
import { Button, IconButton } from './Button';
import { Img } from './Img';
import { Popover } from './Popover';

/** Real notification center dropdown + inline follow request accept/decline. */
export function NotificationsButton() {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [busyReq, setBusyReq] = useState<string | null>(null);
  const { isAuthenticated } = useOwner();
  const toast = useToast();
  const navigate = useNavigate();
  const pinLink = usePinLink();

  const { data, retry } = useQuery(isAuthenticated ? 'notifications' : null, api.notifications);
  const reqQuery = useQuery(isAuthenticated ? 'follow-requests' : null, api.followRequests);
  const items = data?.items ?? [];
  const incoming = reqQuery.data?.incoming ?? [];
  const unreadNotifs = data?.unread ?? items.filter((n) => !n.read).length;
  const unread = unreadNotifs + incoming.length;

  const markRead = async (id: string) => {
    try {
      await api.markNotificationRead(id);
      retry();
    } catch {
      // ignore
    }
  };

  const markAll = async () => {
    try {
      await api.markAllNotificationsRead();
      retry();
      toast('All notifications marked as read');
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const handleRequest = async (id: string, action: 'accept' | 'decline', name: string) => {
    setBusyReq(id);
    try {
      if (action === 'accept') {
        await api.acceptFollowRequest(id);
        toast(`Accepted ${name}'s follow request`);
      } else {
        await api.declineFollowRequest(id);
        toast('Follow request declined');
      }
      queryCache.invalidate();
      reqQuery.retry();
      retry();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusyReq(null);
    }
  };

  if (!isAuthenticated) return null;

  return (
    <>
      <span className="relative">
        <IconButton
          ref={ref}
          label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            if (!open) {
              retry();
              reqQuery.retry();
            }
          }}
          className="max-md:size-10"
        >
          <Bell size={24} strokeWidth={2.2} className="fill-current" />
        </IconButton>
        {unread > 0 && (
          <span className="pointer-events-none absolute top-1 right-0.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-white bg-brand px-1 text-[11px] font-bold text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </span>

      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} label="Notifications" width={380}>
        <div className="p-4">
          <div className="flex items-center justify-between pb-3">
            <h2 className="font-semibold">Updates</h2>
            <div className="flex items-center gap-2">
              {unreadNotifs > 0 && (
                <button
                  type="button"
                  onClick={() => void markAll()}
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold text-muted hover:bg-wash hover:text-ink"
                >
                  <CheckCheck size={14} /> Mark all read
                </button>
              )}
              <Link to="/notifications" onClick={() => setOpen(false)} className="text-xs font-semibold text-brand hover:underline">
                See all
              </Link>
            </div>
          </div>

          {incoming.length > 0 && (
            <div className="mb-3 border-b border-line pb-3">
              <p className="mb-2 text-xs font-semibold text-muted">Follow requests ({incoming.length})</p>
              <ul className="space-y-2">
                {incoming.map((r) => (
                  <li key={r.id} className="flex items-center gap-2.5 rounded-2xl bg-wash p-2">
                    <Link to={`/user/${r.requester.username}`} onClick={() => setOpen(false)} className="flex min-w-0 flex-1 items-center gap-2.5">
                      <Avatar profile={r.requester} size={36} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{r.requester.name}</span>
                        <span className="block truncate text-xs text-muted">@{r.requester.username}</span>
                      </span>
                    </Link>
                    <div className="flex shrink-0 gap-1">
                      <Button size="md" variant="red" disabled={busyReq === r.id} onClick={() => void handleRequest(r.id, 'accept', r.requester.name)}>
                        Accept
                      </Button>
                      <Button size="md" variant="gray" disabled={busyReq === r.id} onClick={() => void handleRequest(r.id, 'decline', r.requester.name)}>
                        Decline
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {items.length === 0 && incoming.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted">
              No notifications yet. Activity on your Pins and followers appears here.
            </p>
          ) : (
            <ul className="max-h-80 space-y-1 overflow-y-auto">
              {items.slice(0, 12).map((n) => {
                const target = n.projectId
                  ? pinLink(n.projectId)
                  : n.actor
                    ? { to: `/user/${n.actor.username}`, state: undefined }
                    : { to: '/notifications', state: undefined };
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (!n.read) void markRead(n.id);
                        setOpen(false);
                        navigate(target.to, { state: target.state });
                      }}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-2xl p-2 text-left hover:bg-wash',
                        !n.read && 'bg-wash/70',
                      )}
                    >
                      {n.actor ? (
                        <Avatar profile={n.actor} size={40} />
                      ) : (
                        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-fill">
                          <Bell size={18} />
                        </span>
                      )}
                      <span className="min-w-0 flex-1 text-sm">
                        <span className={cn('block break-words', !n.read && 'font-semibold')}>{n.message}</span>
                        <span className="text-xs text-muted">{timeAgo(n.createdAt)}</span>
                      </span>
                      {n.project && (
                        <span className="relative size-12 shrink-0 overflow-hidden rounded-xl">
                          <Img image={n.project.image} alt="" cover sizes="48px" />
                        </span>
                      )}
                      {!n.read && <span className="size-2 shrink-0 rounded-full bg-brand" aria-label="Unread" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Popover>
    </>
  );
}
