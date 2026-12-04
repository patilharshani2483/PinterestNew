import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { useOwner } from '@/context/OwnerContext';
import { useToast } from '@/context/ToastContext';
import { useUI } from '@/context/UIContext';
import { api } from '@/services/api';
import { queryCache } from '@/services/queryCache';
import { Button } from './Button';

export type FollowStatus = 'none' | 'requested' | 'following';

export function FollowButton({
  username,
  initialStatus = 'none',
  size = 'md',
  idleVariant = 'red',
  onChange,
}: {
  username: string;
  initialStatus?: FollowStatus;
  size?: 'md' | 'lg';
  idleVariant?: 'red' | 'gray';
  onChange?: (next: { status: FollowStatus; followers: number }) => void;
}) {
  const { isAuthenticated } = useOwner();
  const ui = useUI();
  const toast = useToast();
  const [status, setStatus] = useState<FollowStatus>(initialStatus);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setStatus(initialStatus);
  }, [username, initialStatus]);

  const toggle = async () => {
    if (!isAuthenticated) {
      toast('Sign in to follow creators');
      ui.open({ type: 'auth', mode: 'login' });
      return;
    }
    setBusy(true);
    try {
      const res = status === 'none' ? await api.followUser(username) : await api.unfollowUser(username);
      setStatus(res.followStatus);
      onChange?.({ status: res.followStatus, followers: res.followers });
      queryCache.invalidate();
      if (res.followStatus === 'requested') {
        toast(`Follow request sent to @${username}`);
      } else if (res.followStatus === 'following') {
        toast(`Following @${username}`);
      } else if (status === 'requested') {
        toast('Follow request cancelled');
      }
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      size={size}
      variant={status === 'following' ? 'dark' : status === 'requested' ? 'gray' : idleVariant}
      disabled={busy}
      aria-pressed={status !== 'none'}
      onClick={() => void toggle()}
    >
      {status === 'requested' && <Clock size={15} />}
      {status === 'following' ? 'Following' : status === 'requested' ? 'Requested' : 'Follow'}
    </Button>
  );
}
