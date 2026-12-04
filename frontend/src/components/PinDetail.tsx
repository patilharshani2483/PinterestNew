import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowUpRight, ExternalLink, Heart, Maximize2, MessageCircle, Pencil, Reply, Send, Trash2, X } from 'lucide-react';
import { useLibrary } from '@/context/LibraryContext';
import { useOwner } from '@/context/OwnerContext';
import { useToast } from '@/context/ToastContext';
import { useUI } from '@/context/UIContext';
import { useEscape, useQuery } from '@/hooks';
import { api, mediaUrl } from '@/services/api';
import type { CommentItem, Project } from '@/types';
import { cn, domainOf, plural, primaryLink, timeAgo } from '@/utils';
import { Avatar } from './Avatar';
import { BoardSelect } from './BoardSelect';
import { Button, IconButton, buttonClass } from './Button';
import { FollowButton, type FollowStatus } from './FollowButton';
import { GithubMark } from './Icons';
import { Img } from './Img';
import { MasonryGrid } from './MasonryGrid';
import { MoreMenu } from './MoreMenu';
import { SaveButton } from './SaveButton';
import { ShareMenu } from './ShareMenu';
import { Spinner } from './States';
import { VideoDetailPlayer } from './VideoPlayer';

export function PinDetail({ project, onBack }: { project: Project; onBack: () => void }) {
  const { user, isAuthenticated, isOwner } = useOwner();
  const ui = useUI();
  const toast = useToast();
  const categories = useQuery('categories', api.categories);
  const related = useQuery(`related:${project.id}`, () => api.related(project.id));
  const creatorUsername = project.creator?.username;
  const creatorProfile = useQuery(creatorUsername ? `user:${creatorUsername}` : null, () => api.userProfile(creatorUsername!));

  const { hidden } = useLibrary();
  const navigate = useNavigate();
  const [zoomed, setZoomed] = useState(false);

  const [liked, setLiked] = useState(Boolean(project.likedByMe));
  const [likesCount, setLikesCount] = useState(project.likesCount ?? 0);
  const [sharesCount, setSharesCount] = useState(project.sharesCount ?? 0);
  const [followersCount, setFollowersCount] = useState<number | null>(null);

  useEffect(() => {
    setLiked(Boolean(project.likedByMe));
    setLikesCount(project.likesCount ?? 0);
    setSharesCount(project.sharesCount ?? 0);
  }, [project.id, project.likedByMe, project.likesCount, project.sharesCount]);

  useEffect(() => {
    if (creatorProfile.data) {
      setFollowersCount(creatorProfile.data.followers);
    }
  }, [creatorProfile.data]);

  const link = primaryLink(project);
  const category = categories.data?.find((c) => c.slug === project.category);
  const relatedItems = related.data?.filter((p) => !hidden.includes(p.id));
  const isVideo = project.mediaType === 'video' && Boolean(project.video);
  const isSelf = Boolean(user && project.creator && user.id === project.creator.id);
  const creatorFollowStatus: FollowStatus =
    creatorProfile.data?.followStatus ?? (creatorProfile.data?.isFollowing ? 'following' : 'none');

  const toggleLike = async () => {
    if (!isAuthenticated) {
      toast('Sign in to like Pins');
      ui.open({ type: 'auth', mode: 'login' });
      return;
    }
    const prevLiked = liked;
    const prevCount = likesCount;
    setLiked(!prevLiked);
    setLikesCount(Math.max(0, prevCount + (prevLiked ? -1 : 1)));
    try {
      const res = prevLiked ? await api.unlikePin(project.id) : await api.likePin(project.id);
      setLiked(res.liked);
      setLikesCount(res.likesCount);
    } catch (e) {
      setLiked(prevLiked);
      setLikesCount(prevCount);
      toast((e as Error).message);
    }
  };

  return (
    <>
      <div className="px-2 pb-24 md:px-5 md:pt-1">
        <MasonryGrid
          projects={relatedItems ?? []}
          leadTitle="More like this"
          lead={
            <article className="min-w-0 border-line bg-white max-md:-mx-2 md:rounded-[32px] md:border lg:grid lg:grid-cols-2">
              <div className="relative w-full self-start md:max-lg:mx-auto md:max-lg:mt-6 md:max-lg:max-w-[560px]">
                {isVideo && project.video ? (
                  <VideoDetailPlayer video={project.video} poster={project.image} title={project.title} />
                ) : (
                  <button type="button" onClick={() => setZoomed(true)} aria-label="Zoom image" className="group/zoom block w-full cursor-zoom-in overflow-hidden rounded-b-[32px] md:rounded-[32px]">
                    <Img
                      key={project.id}
                      image={project.image}
                      alt={project.title}
                      eager
                      className="rounded-b-[32px] md:rounded-[31px]"
                      imgClassName="will-change-transform group-hover/zoom:scale-[1.025]"
                    />
                  </button>
                )}
                <IconButton label="Go back" tone="white" onClick={onBack} className="absolute top-3 left-3 z-10 md:top-4 md:left-4">
                  <ArrowLeft size={24} strokeWidth={2.4} />
                </IconButton>
                {!isVideo && link && (
                  <a href={link} target="_blank" rel="noreferrer" className="absolute bottom-4 left-4 hidden h-10 max-w-[60%] items-center gap-2 rounded-2xl bg-white/90 px-4 font-semibold hover:bg-white md:flex">
                    <ArrowUpRight size={18} strokeWidth={2.6} className="shrink-0" />
                    <span className="truncate">{domainOf(link)}</span>
                  </a>
                )}
                {!isVideo && (
                  <IconButton label="View full size" tone="white" onClick={() => setZoomed(true)} className="absolute right-4 bottom-4 size-10">
                    <Maximize2 size={18} strokeWidth={2.6} />
                  </IconButton>
                )}
              </div>

              <div className="flex min-w-0 flex-col px-4 pb-6 md:px-7 md:pb-8 lg:min-h-[520px] lg:px-5 xl:px-8">
                <div className="sticky top-[var(--pin-top,0px)] z-10 flex items-center justify-between gap-2 bg-white py-3 md:rounded-tr-[32px] md:pt-5">
                  <div className="-ml-2 flex items-center">
                    <button
                      type="button"
                      onClick={() => void toggleLike()}
                      aria-pressed={liked}
                      aria-label={liked ? 'Unlike Pin' : 'Like Pin'}
                      className="flex h-10 items-center gap-1.5 rounded-2xl px-2.5 text-sm font-semibold hover:bg-wash"
                    >
                      <Heart size={22} className={cn(liked ? 'fill-brand text-brand' : 'text-ink')} />
                      {likesCount > 0 && <span>{likesCount}</span>}
                    </button>
                    <div className="flex items-center">
                      <ShareMenu
                        projectId={project.id}
                        path={`/pin/${project.id}`}
                        title={project.title}
                        description={project.description}
                        image={project.image.url}
                        price={project.price}
                        category={category?.name ?? project.category}
                        productUrl={link}
                        subtitle={project.creator ? `${project.creator.name} (@${project.creator.username})` : undefined}
                        badge={isVideo ? 'Video Pin' : 'Pin'}
                        sharesCount={sharesCount}
                        isPrivate={project.isPrivate}
                        onShared={(count) => setSharesCount(count)}
                        className="size-10"
                      />
                      {sharesCount > 0 && <span className="mr-1 text-sm font-semibold text-muted">{sharesCount}</span>}
                    </div>
                    <MoreMenu project={project} className="size-10" />
                  </div>
                  <div className="flex min-w-0 items-center gap-1">
                    <BoardSelect project={project} className="h-11 rounded-2xl px-2 hover:bg-wash sm:h-12 sm:px-2.5" />
                    <SaveButton project={project} className="h-11 shrink-0 px-4 sm:h-12 sm:px-5" />
                  </div>
                </div>

                {project.websiteUrl && (
                  <a href={project.websiteUrl} target="_blank" rel="noreferrer" className="self-start underline underline-offset-2 hover:text-muted">
                    {domainOf(project.websiteUrl)}
                  </a>
                )}
                {project.price && (
                  <span className="mt-2 inline-flex self-start rounded-full bg-brand/10 px-3 py-1 text-sm font-bold text-brand-dark">
                    {project.price}
                  </span>
                )}
                <h1 className="mt-3 text-[28px] leading-tight font-bold break-words text-balance">{project.title}</h1>
                {project.description && <p className="mt-4 break-words whitespace-pre-wrap text-pretty">{project.description}</p>}

                <div className="mt-5 flex flex-wrap gap-2">
                  {project.demoUrl && (
                    <a href={project.demoUrl} target="_blank" rel="noreferrer" className={buttonClass('red', 'lg')}>
                      <ExternalLink size={18} /> Live Demo
                    </a>
                  )}
                  {project.githubUrl && (
                    <a href={project.githubUrl} target="_blank" rel="noreferrer" className={buttonClass('dark', 'lg')}>
                      <GithubMark /> GitHub
                    </a>
                  )}
                  {project.websiteUrl && (
                    <a href={project.websiteUrl} target="_blank" rel="noreferrer" className={buttonClass('gray', 'lg')}>
                      Visit website
                    </a>
                  )}
                </div>

                {project.tags.length > 0 && (
                  <section className="mt-6">
                    <h2 className="mb-2.5 text-sm font-semibold text-muted">Tags</h2>
                    <div className="flex flex-wrap gap-2">
                      {project.tags.map((t) => (
                        <Link key={t} to={`/search?q=${encodeURIComponent(t)}`} className="rounded-2xl bg-fill px-3.5 py-1.5 text-sm font-semibold hover:bg-fill-hover">
                          {t}
                        </Link>
                      ))}
                    </div>
                  </section>
                )}

                <p className="mt-5 text-sm text-muted">
                  {category && (
                    <>
                      <Link to={`/explore/${category.slug}`} className="font-semibold text-ink hover:underline">
                        {category.name}
                      </Link>
                      {' · '}
                    </>
                  )}
                  {new Date(project.createdAt).toLocaleDateString('en', { year: 'numeric', month: 'long', day: 'numeric' })}
                </p>

                {project.creator && (
                  <div className="mt-6 flex items-center gap-3 border-t border-line pt-5">
                    <Link to={`/user/${project.creator.username}`} className="flex min-w-0 flex-1 items-center gap-3">
                      <Avatar profile={project.creator} size={48} />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold hover:underline">{project.creator.name}</span>
                        <span className="block text-sm text-muted">
                          @{project.creator.username}
                          {followersCount !== null && ` · ${plural(followersCount, 'follower')}`}
                        </span>
                      </span>
                    </Link>
                    {!isSelf && (
                      <FollowButton
                        username={project.creator.username}
                        initialStatus={creatorFollowStatus}
                        size="lg"
                        idleVariant="gray"
                        onChange={(res) => setFollowersCount(res.followers)}
                      />
                    )}
                  </div>
                )}

                <CommentsSection projectId={project.id} isAdmin={isOwner} />
              </div>
            </article>
          }
        />
        {related.loading && <Spinner />}
        {relatedItems?.length === 0 && (
          <div className="mt-8 flex justify-center">
            <Button size="lg" onClick={() => navigate('/explore')}>
              Explore Pins
            </Button>
          </div>
        )}
      </div>

      {createPortal(
        <AnimatePresence>{zoomed && <Lightbox project={project} onClose={() => setZoomed(false)} />}</AnimatePresence>,
        document.body,
      )}
    </>
  );
}

function CommentsSection({ projectId, isAdmin }: { projectId: string; isAdmin: boolean }) {
  const { user, isAuthenticated } = useOwner();
  const ui = useUI();
  const toast = useToast();
  const commentsQuery = useQuery(`comments:${projectId}`, () => api.comments(projectId));
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<CommentItem | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');
  const [busy, setBusy] = useState(false);

  const items = commentsQuery.data ?? [];
  const roots = items.filter((c) => !c.parentId);
  const repliesOf = (id: string) => items.filter((c) => c.parentId === id);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      toast('Sign in to comment');
      ui.open({ type: 'auth', mode: 'login' });
      return;
    }
    const clean = text.trim();
    if (!clean) return;
    setBusy(true);
    try {
      await api.addComment(projectId, clean, replyTo?.id ?? null);
      setText('');
      setReplyTo(null);
      commentsQuery.retry();
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async (id: string) => {
    const clean = editBody.trim();
    if (!clean) return;
    try {
      await api.updateComment(id, clean);
      setEditingId(null);
      commentsQuery.retry();
      toast('Comment updated');
    } catch (err) {
      toast((err as Error).message);
    }
  };

  const remove = async (id: string) => {
    try {
      await api.deleteComment(id);
      commentsQuery.retry();
      toast('Comment deleted');
    } catch (err) {
      toast((err as Error).message);
    }
  };

  const renderComment = (c: CommentItem, isReply = false) => {
    const canModify = Boolean(user && (user.id === c.userId || isAdmin));
    return (
      <div key={c.id} className={cn('flex gap-2.5', isReply && 'mt-2.5 ml-8')}>
        <Link to={`/user/${c.author.username}`} className="shrink-0">
          <Avatar profile={c.author} size={isReply ? 28 : 34} />
        </Link>
        <div className="min-w-0 flex-1">
          {editingId === c.id ? (
            <div className="flex gap-2">
              <input
                value={editBody}
                onChange={(e) => setEditBody(e.target.value)}
                className="h-9 flex-1 rounded-xl border border-outline px-3 text-sm"
                maxLength={1000}
              />
              <Button size="md" variant="red" onClick={() => void saveEdit(c.id)}>Save</Button>
              <Button size="md" onClick={() => setEditingId(null)}>Cancel</Button>
            </div>
          ) : (
            <p className="text-sm break-words">
              <Link to={`/user/${c.author.username}`} className="mr-1.5 font-semibold hover:underline">
                {c.author.name}
              </Link>
              <span>{c.body}</span>
            </p>
          )}
          <div className="mt-1 flex items-center gap-3 text-xs text-muted">
            <span>{timeAgo(c.createdAt)}</span>
            {!isReply && (
              <button
                type="button"
                onClick={() => {
                  if (!isAuthenticated) {
                    toast('Sign in to reply');
                    ui.open({ type: 'auth', mode: 'login' });
                    return;
                  }
                  setReplyTo(c);
                }}
                className="inline-flex items-center gap-1 font-semibold hover:text-ink"
              >
                <Reply size={12} /> Reply
              </button>
            )}
            {canModify && editingId !== c.id && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(c.id);
                    setEditBody(c.body);
                  }}
                  className="inline-flex items-center gap-1 font-semibold hover:text-ink"
                >
                  <Pencil size={12} /> Edit
                </button>
                <button type="button" onClick={() => void remove(c.id)} className="inline-flex items-center gap-1 font-semibold text-brand hover:underline">
                  <Trash2 size={12} /> Delete
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <section className="mt-6 border-t border-line pt-5">
      <div className="mb-3 flex items-center gap-2">
        <MessageCircle size={18} />
        <h2 className="font-semibold">{plural(items.length, 'Comment')}</h2>
      </div>

      <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
        {items.length === 0 && <p className="text-sm text-muted">No comments yet. Add one to start the conversation!</p>}
        {roots.map((c) => (
          <div key={c.id}>
            {renderComment(c)}
            {repliesOf(c.id).map((r) => renderComment(r, true))}
          </div>
        ))}
      </div>

      {replyTo && (
        <div className="mt-3 flex items-center justify-between rounded-xl bg-wash px-3 py-1.5 text-xs">
          <span>Replying to <strong>{replyTo.author.name}</strong></span>
          <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply"><X size={14} /></button>
        </div>
      )}

      <form onSubmit={submit} className="mt-3 flex items-center gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={isAuthenticated ? (replyTo ? `Reply to ${replyTo.author.name}...` : 'Add a comment') : 'Log in to add a comment'}
          maxLength={1000}
          className="h-11 min-w-0 flex-1 rounded-3xl border border-outline bg-fill/40 px-4 text-sm focus:border-[#0084ff] focus:bg-white"
        />
        <IconButton type="submit" tone="dark" size="md" label="Post comment" disabled={!text.trim() || busy} className="size-11 shrink-0 rounded-full">
          <Send size={18} />
        </IconButton>
      </form>
    </section>
  );
}

function Lightbox({ project, onClose }: { project: Project; onClose: () => void }) {
  useEscape(true, onClose);
  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={`${project.title}, full size`}
      className={cn('fixed inset-0 z-[60] grid cursor-zoom-out place-items-center bg-black/90 p-4')}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.img src={mediaUrl(project.image.url)} alt={project.title} className="max-h-full max-w-full rounded-2xl object-contain" initial={{ scale: 0.94 }} animate={{ scale: 1 }} exit={{ scale: 0.96 }} />
      <IconButton autoFocus label="Close full size" tone="white" onClick={onClose} className="absolute top-4 right-4"><X /></IconButton>
    </motion.div>
  );
}
