import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { AnimatePresence } from 'framer-motion';
import { Globe, Link as LinkIcon, Lock, UserCheck, X as Close } from 'lucide-react';
import { useOwner } from '@/context/OwnerContext';
import { useToast } from '@/context/ToastContext';
import { useUI } from '@/context/UIContext';
import { useQuery } from '@/hooks';
import { api, mediaUrl } from '@/services/api';
import { queryCache } from '@/services/queryCache';
import type { Profile, PublicUser } from '@/types';
import { compactNumber, domainOf, plural, timeAgo } from '@/utils';
import { Avatar } from './Avatar';
import { Button, IconButton } from './Button';
import { FollowButton, type FollowStatus } from './FollowButton';
import { GithubMark } from './Icons';
import { Modal } from './Modal';
import { ShareMenu } from './ShareMenu';
import { Spinner } from './States';

export function ProfileHeader({ profile, isSelf }: { profile: Profile | PublicUser; isSelf: boolean }) {
  const { isAuthenticated } = useOwner();
  const { open } = useUI();
  const [list, setList] = useState<'followers' | 'following' | 'requests' | null>(null);
  const [followers, setFollowers] = useState(profile.followers);
  const initialStatus: FollowStatus = profile.followStatus ?? (profile.isFollowing ? 'following' : 'none');

  const requestsQuery = useQuery(isSelf && isAuthenticated ? 'follow-requests' : null, api.followRequests);
  const incomingCount = requestsQuery.data?.incoming.length ?? 0;

  useEffect(() => {
    setFollowers(profile.followers);
  }, [profile.username, profile.followers]);

  return (
    <section className="mx-auto max-w-4xl px-4 pt-4">
      {profile.coverUrl && (
        <div className="mb-[-48px] h-36 overflow-hidden rounded-[28px] bg-fill sm:h-52">
          <img src={mediaUrl(profile.coverUrl)} alt="" className="size-full object-cover object-center" />
        </div>
      )}
      <div className="relative z-10 mx-auto flex max-w-xl flex-col items-center text-center">
        <div className={profile.coverUrl ? 'rounded-full bg-white ring-4 ring-white' : undefined}>
          <Avatar profile={profile} size={120} />
        </div>
        <h1 className="mt-4 text-3xl font-bold break-words sm:text-4xl">{profile.name}</h1>
        <p className="mt-2 flex items-center gap-1.5 text-sm text-muted">
          <span>@{profile.username}</span>
          {profile.requireFollowApproval && (
            <span className="inline-flex items-center gap-1 rounded-full bg-fill px-2 py-0.5 text-xs font-semibold text-ink" title="Follow requests require approval">
              <Lock size={11} /> Private
            </span>
          )}
        </p>
        {profile.bio && <p className="mt-3 break-words whitespace-pre-wrap text-pretty">{profile.bio}</p>}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          {profile.website && (
            <a href={profile.website} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 font-semibold hover:underline">
              <Globe size={16} />
              {domainOf(profile.website)}
            </a>
          )}
          {profile.socials.map((s) => (
            <a key={s.url + s.label} href={s.url} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-muted hover:text-ink hover:underline">
              {/github/i.test(s.label) ? <GithubMark size={16} /> : <LinkIcon size={15} />}
              {s.label}
            </a>
          ))}
        </div>
        <p className="mt-3 flex flex-wrap justify-center gap-x-1.5 gap-y-1 font-semibold">
          <button type="button" className="hover:underline" onClick={() => setList('followers')}>
            {plural(followers, 'follower')}
          </button>
          <span aria-hidden>·</span>
          <button type="button" className="hover:underline" onClick={() => setList('following')}>
            {compactNumber(profile.following)} following
          </button>
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          <ShareMenu
            path={`/user/${profile.username}`}
            title={profile.name}
            description={profile.bio}
            image={profile.avatarUrl ?? profile.coverUrl}
            subtitle={`@${profile.username}`}
            badge="Profile"
          />
          {isSelf ? (
            <>
              <Button size="lg" onClick={() => open({ type: 'edit-profile' })}>Edit profile</Button>
              <Button size="lg" variant={incomingCount > 0 ? 'red' : 'gray'} onClick={() => setList('requests')}>
                <UserCheck size={18} />
                Requests{incomingCount > 0 ? ` (${incomingCount})` : ''}
              </Button>
            </>
          ) : (
            <FollowButton
              username={profile.username}
              initialStatus={initialStatus}
              size="lg"
              idleVariant="red"
              onChange={(res) => setFollowers(res.followers)}
            />
          )}
        </div>
      </div>

      <AnimatePresence>
        {(list === 'followers' || list === 'following') && (
          <FollowListModal
            username={profile.username}
            kind={list}
            count={list === 'followers' ? followers : profile.following}
            onClose={() => setList(null)}
          />
        )}
        {list === 'requests' && (
          <FollowRequestsModal
            onAccepted={(nextFollowers) => setFollowers(nextFollowers)}
            onClose={() => {
              setList(null);
              requestsQuery.retry();
            }}
          />
        )}
      </AnimatePresence>
    </section>
  );
}

function FollowListModal({
  username,
  kind,
  count,
  onClose,
}: {
  username: string;
  kind: 'followers' | 'following';
  count: number;
  onClose: () => void;
}) {
  const { user } = useOwner();
  const query = useQuery(`follow-list:${username}:${kind}`, () =>
    kind === 'followers' ? api.userFollowers(username) : api.userFollowing(username),
  );

  return (
    <Modal label={kind === 'followers' ? 'Followers' : 'Following'} onClose={onClose} className="max-w-sm">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-2xl font-semibold">
          {kind === 'followers' ? plural(count, 'follower') : `${compactNumber(count)} following`}
        </h2>
        <IconButton label="Close" onClick={onClose}><Close /></IconButton>
      </div>
      {query.loading ? (
        <Spinner />
      ) : !query.data?.length ? (
        <p className="py-6 text-center text-sm text-muted">
          {kind === 'followers' ? 'No followers listed yet.' : 'Not following anyone yet.'}
        </p>
      ) : (
        <ul className="max-h-72 space-y-2 overflow-y-auto">
          {query.data.map((u) => {
            const isSelf = user?.id === u.id;
            const status: FollowStatus = u.followStatus ?? (u.isFollowing ? 'following' : 'none');
            return (
              <li key={u.id} className="flex items-center gap-3 rounded-xl p-1.5 hover:bg-wash">
                <Link to={`/user/${u.username}`} onClick={onClose} className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar profile={u} size={40} />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{u.name}</span>
                    <span className="block truncate text-xs text-muted">@{u.username}</span>
                  </span>
                </Link>
                {!isSelf && <FollowButton username={u.username} initialStatus={status} size="md" />}
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}

function FollowRequestsModal({
  onAccepted,
  onClose,
}: {
  onAccepted: (followers: number) => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const query = useQuery('follow-requests', api.followRequests);
  const [busyId, setBusyId] = useState<string | null>(null);

  const accept = async (id: string, name: string) => {
    setBusyId(id);
    try {
      const res = await api.acceptFollowRequest(id);
      onAccepted(res.followers);
      queryCache.invalidate();
      query.retry();
      toast(`Accepted ${name}'s follow request`);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const decline = async (id: string) => {
    setBusyId(id);
    try {
      await api.declineFollowRequest(id);
      queryCache.invalidate();
      query.retry();
      toast('Follow request declined');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const incoming = query.data?.incoming ?? [];
  const outgoing = query.data?.outgoing ?? [];

  return (
    <Modal label="Follow requests" onClose={onClose} className="max-w-md">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-2xl font-semibold">Follow requests</h2>
        <IconButton label="Close" onClick={onClose}><Close /></IconButton>
      </div>

      {query.loading && !query.data ? (
        <Spinner />
      ) : (
        <div className="max-h-96 space-y-5 overflow-y-auto">
          <div>
            <h3 className="mb-2 text-sm font-semibold text-muted">Incoming ({incoming.length})</h3>
            {incoming.length === 0 ? (
              <p className="rounded-2xl bg-wash px-4 py-4 text-center text-sm text-muted">
                No pending follow requests. Enable “Require follow approval” in Edit profile to review new followers.
              </p>
            ) : (
              <ul className="space-y-2">
                {incoming.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 rounded-2xl border border-line p-2.5">
                    <Link to={`/user/${r.requester.username}`} onClick={onClose} className="flex min-w-0 flex-1 items-center gap-2.5">
                      <Avatar profile={r.requester} size={40} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{r.requester.name}</span>
                        <span className="block truncate text-xs text-muted">@{r.requester.username} · {timeAgo(r.createdAt)}</span>
                      </span>
                    </Link>
                    <div className="flex shrink-0 gap-1.5">
                      <Button size="md" variant="red" disabled={busyId === r.id} onClick={() => void accept(r.id, r.requester.name)}>
                        Accept
                      </Button>
                      <Button size="md" variant="gray" disabled={busyId === r.id} onClick={() => void decline(r.id)}>
                        Decline
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {outgoing.length > 0 && (
            <div>
              <h3 className="mb-2 text-sm font-semibold text-muted">Sent requests ({outgoing.length})</h3>
              <ul className="space-y-2">
                {outgoing.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 rounded-2xl bg-wash p-2.5">
                    <Link to={`/user/${r.target.username}`} onClick={onClose} className="flex min-w-0 flex-1 items-center gap-2.5">
                      <Avatar profile={r.target} size={36} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{r.target.name}</span>
                        <span className="block truncate text-xs text-muted">@{r.target.username}</span>
                      </span>
                    </Link>
                    <FollowButton username={r.target.username} initialStatus="requested" size="md" />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
