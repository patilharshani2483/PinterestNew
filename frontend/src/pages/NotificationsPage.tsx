import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import { Bell, CheckCheck, UserCheck } from 'lucide-react';
import { Avatar } from '@/components/Avatar';
import { Button } from '@/components/Button';
import { Img } from '@/components/Img';
import { EmptyState, ErrorState, Spinner } from '@/components/States';
import { useOwner } from '@/context/OwnerContext';
import { useToast } from '@/context/ToastContext';
import { useDocumentTitle, usePinLink, useQuery } from '@/hooks';
import { api } from '@/services/api';
import { queryCache } from '@/services/queryCache';
import { cn, timeAgo } from '@/utils';

export function NotificationsPage() {
  useDocumentTitle('Notifications');
  const { isAuthenticated, ready } = useOwner();
  const toast = useToast();
  const pinLink = usePinLink();
  const [busyReq, setBusyReq] = useState<string | null>(null);
  const { data, loading, error, retry } = useQuery(isAuthenticated ? 'notifications' : null, api.notifications);
  const reqQuery = useQuery(isAuthenticated ? 'follow-requests' : null, api.followRequests);

  if (!ready) return <Spinner />;
  if (!isAuthenticated) return <Navigate to="/login" state={{ from: '/notifications' }} replace />;
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorState error={error} onRetry={retry} />;

  const items = data?.items ?? [];
  const incoming = reqQuery.data?.incoming ?? [];
  const unread = (data?.unread ?? 0) + incoming.length;

  const markAll = async () => {
    try {
      await api.markAllNotificationsRead();
      retry();
      toast('All notifications marked as read');
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const markOne = async (id: string) => {
    try {
      await api.markNotificationRead(id);
      retry();
    } catch {
      // ignore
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

  return (
    <div className="mx-auto max-w-2xl px-4 py-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Notifications</h1>
          <p className="text-sm text-muted">{unread > 0 ? `${unread} pending` : 'You are all caught up'}</p>
        </div>
        {(data?.unread ?? 0) > 0 && (
          <Button onClick={() => void markAll()}>
            <CheckCheck size={16} /> Mark all as read
          </Button>
        )}
      </div>

      {incoming.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold">
            <UserCheck size={18} className="text-brand" /> Follow requests ({incoming.length})
          </h2>
          <ul className="space-y-2">
            {incoming.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-wash/60 p-3">
                <Link to={`/user/${r.requester.username}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar profile={r.requester} size={46} />
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{r.requester.name}</p>
                    <p className="truncate text-xs text-muted">@{r.requester.username} · requested {timeAgo(r.createdAt)}</p>
                  </div>
                </Link>
                <div className="flex shrink-0 gap-2">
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
        </section>
      )}

      {items.length === 0 && incoming.length === 0 ? (
        <EmptyState title="No notifications yet" text="When someone follows you, sends a follow request, likes, saves, or comments on your Pins, it will appear here." />
      ) : (
        <ul className="space-y-2">
          {items.map((n) => {
            const link = n.projectId
              ? pinLink(n.projectId)
              : n.actor
                ? { to: `/user/${n.actor.username}`, state: undefined }
                : { to: '/', state: undefined };
            return (
              <li key={n.id}>
                <Link
                  to={link.to}
                  state={link.state}
                  onClick={() => !n.read && void markOne(n.id)}
                  className={cn(
                    'flex items-center gap-3 rounded-2xl border border-line p-3 transition-colors hover:bg-wash',
                    !n.read ? 'bg-wash/80' : 'bg-white',
                  )}
                >
                  {n.actor ? (
                    <Avatar profile={n.actor} size={48} />
                  ) : (
                    <span className="grid size-12 shrink-0 place-items-center rounded-full bg-fill">
                      <Bell size={20} />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className={cn('text-sm break-words', !n.read && 'font-semibold')}>{n.message}</p>
                    <p className="mt-0.5 text-xs text-muted">{timeAgo(n.createdAt)}</p>
                  </div>
                  {n.project && (
                    <span className="relative size-14 shrink-0 overflow-hidden rounded-xl">
                      <Img image={n.project.image} alt="" cover sizes="56px" />
                    </span>
                  )}
                  {!n.read && <span className="size-2.5 shrink-0 rounded-full bg-brand" aria-label="Unread" />}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
