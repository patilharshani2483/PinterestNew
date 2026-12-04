import { Navigate, useNavigate, useParams } from 'react-router';
import { BoardCard } from '@/components/BoardCard';
import { Button } from '@/components/Button';
import { CategoryTabs } from '@/components/CategoryTabs';
import { ProfileHeader } from '@/components/ProfileHeader';
import { ProjectFeed } from '@/components/ProjectFeed';
import { SavedLibrary } from '@/components/SavedLibrary';
import { EmptyState, ErrorState, Spinner } from '@/components/States';
import { useLibrary } from '@/context/LibraryContext';
import { useOwner } from '@/context/OwnerContext';
import { useUI } from '@/context/UIContext';
import { useDocumentTitle, useQuery } from '@/hooks';
import { useProfile } from '@/hooks/useProfile';
import { api } from '@/services/api';
import { NotFoundPage } from './NotFoundPage';

export function ProfilePage() {
  const { username, tab = 'created' } = useParams();
  const navigate = useNavigate();
  const { user, isAuthenticated, ready } = useOwner();
  const { open } = useUI();
  const { boards } = useLibrary();

  const viewingSelf = !username || (user && user.username.toLowerCase() === username.toLowerCase());
  const selfProfile = useProfile();
  const publicProfile = useQuery(username ? `user-profile:${username}` : null, () => api.userProfile(username!));

  const profile = username ? publicProfile.data : selfProfile.data;
  const error = username ? publicProfile.error : selfProfile.error;
  const retry = username ? publicProfile.retry : selfProfile.retry;

  useDocumentTitle(profile?.name);

  const userBoardsQuery = useQuery(
    tab === 'boards' && username && profile ? `user-boards:${profile.id}` : null,
    () => api.collections(profile!.id),
  );
  const shownBoards = username && !viewingSelf ? (userBoardsQuery.data ?? []) : boards;
  const boardIds = [...new Set(shownBoards.flatMap((b) => b.projectIds))];
  const boardPins = useQuery(
    tab === 'boards' && profile && boardIds.length ? `ids:${[...boardIds].sort().join(',')}` : null,
    () => api.projectsByIds(boardIds),
  );

  if (!username && ready && !isAuthenticated) {
    return <Navigate to="/login" state={{ from: '/profile' }} replace />;
  }

  const allowedTabs = viewingSelf ? ['created', 'saved', 'boards'] : ['created', 'boards'];
  if (!allowedTabs.includes(tab)) return <NotFoundPage />;
  if (error && !profile) return <ErrorState error={error} onRetry={retry} />;
  if (!profile) return <Spinner />;

  const tabOptions = viewingSelf
    ? [
        { value: 'created', label: 'Created' },
        { value: 'saved', label: 'Saved' },
        { value: 'boards', label: 'Boards' },
      ]
    : [
        { value: 'created', label: 'Created' },
        { value: 'boards', label: 'Boards' },
      ];

  const onTabChange = (next: string) => {
    if (username) {
      navigate(next === 'created' ? `/user/${username}` : `/user/${username}/${next}`);
    } else {
      navigate(next === 'created' ? '/profile' : `/profile/${next}`);
    }
  };

  return (
    <>
      <ProfileHeader profile={profile} isSelf={Boolean(viewingSelf && isAuthenticated)} />
      <CategoryTabs
        label="Profile sections"
        tabs={tabOptions}
        value={tab}
        onChange={onTabChange}
        className="mt-8 mb-6 justify-center"
      />
      {tab === 'created' && (
        <div className="px-2 md:px-5">
          <ProjectFeed
            feedKey={`profile-created:${profile.username}`}
            fetchPage={(page, limit) => api.projects({ page, limit, username: profile.username })}
            empty={
              <EmptyState title="No Pins created yet" text="Published images and videos show up here.">
                {viewingSelf && isAuthenticated && (
                  <Button variant="red" size="lg" onClick={() => open({ type: 'create-project' })}>
                    Create Pin
                  </Button>
                )}
              </EmptyState>
            }
          />
        </div>
      )}
      {tab === 'saved' && viewingSelf && <SavedLibrary />}
      {tab === 'boards' && (
        <div className="px-2 md:px-5">
          <div className="mb-4 flex items-center justify-between px-2">
            <h2 className="text-xl font-semibold">Boards</h2>
            {viewingSelf && isAuthenticated && (
              <Button onClick={() => open({ type: 'create-board' })}>Create board</Button>
            )}
          </div>
          {shownBoards.length > 0 ? (
            <div className="grid grid-cols-2 gap-x-3 gap-y-8 px-2 sm:grid-cols-[repeat(auto-fill,minmax(236px,1fr))] sm:gap-x-4">
              {shownBoards.map((b) => (
                <BoardCard key={b.id} board={b} projects={boardPins.data} editable={Boolean(viewingSelf && isAuthenticated)} />
              ))}
            </div>
          ) : (
            <EmptyState
              title="No boards yet"
              text={viewingSelf ? 'Organize your favorite Pins into boards.' : 'This creator has no public boards yet.'}
            >
              {viewingSelf && isAuthenticated && (
                <Button variant="red" size="lg" onClick={() => open({ type: 'create-board' })}>
                  Create board
                </Button>
              )}
            </EmptyState>
          )}
        </div>
      )}
    </>
  );
}
