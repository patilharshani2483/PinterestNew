import { memo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ArrowUpRight } from 'lucide-react';
import { usePinLink } from '@/hooks';
import type { Project } from '@/types';
import { cn, domainOf, primaryLink } from '@/utils';
import { Avatar } from './Avatar';
import { BoardSelect } from './BoardSelect';
import { Img } from './Img';
import { MoreMenu } from './MoreMenu';
import { SaveButton } from './SaveButton';
import { ShareMenu } from './ShareMenu';
import { VideoCardMedia } from './VideoPlayer';

interface Props {
  project: Project;
  width: number;
  eager?: boolean;
  boardId?: string;
}

const LONG_PRESS_MS = 450;

/** Opens the pin menu on a touch long press and swallows the tap that ends it. */
function useLongPress(onLongPress: () => void) {
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const fired = useRef(false);
  const cancel = () => {
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
  };
  return {
    onPointerDown: (e: React.PointerEvent) => {
      fired.current = false;
      if (e.pointerType !== 'touch') return;
      cancel();
      const timer = setTimeout(() => {
        fired.current = true;
        press.current = null;
        onLongPress();
      }, LONG_PRESS_MS);
      press.current = { timer, x: e.clientX, y: e.clientY };
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (press.current && Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onContextMenu: (e: React.MouseEvent) => {
      if ((e.nativeEvent as PointerEvent).pointerType === 'touch') e.preventDefault();
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (!fired.current) return;
      fired.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}

export const ProjectCard = memo(function ProjectCard({ project, width, eager, boardId }: Props) {
  const pinLink = usePinLink();
  const [armed, setArmed] = useState(false);
  const [held, setHeld] = useState(0);
  const longPress = useLongPress(() => setHeld((n) => n + 1));
  const isVideo = project.mediaType === 'video' && Boolean(project.video);
  const link = primaryLink(project);
  const hasFooterLink = Boolean(link && width >= 200);

  return (
    <article className="group/card" onPointerOver={(e) => e.pointerType !== 'touch' && setArmed(true)} onFocus={() => setArmed(true)}>
      <div className="relative isolate overflow-hidden rounded-2xl transition-shadow duration-300 group-hover/card:shadow-[0_12px_28px_rgba(0,0,0,0.14)]">
        <Link {...pinLink(project.id)} {...longPress} aria-label={`${project.title} pin page`} className="block cursor-zoom-in rounded-2xl select-none [-webkit-touch-callout:none]">
          {isVideo && project.video ? (
            <VideoCardMedia
              video={project.video}
              poster={project.image}
              alt={project.title}
              eager={eager}
              sizes={`${Math.round(width)}px`}
              hasFooterLink={hasFooterLink}
            />
          ) : (
            <Img
              image={project.image}
              alt={project.title}
              eager={eager}
              sizes={`${Math.round(width)}px`}
              className="rounded-2xl"
              imgClassName="will-change-transform group-hover/card:scale-[1.05]"
            />
          )}
        </Link>
        {armed && <CardOverlay project={project} width={width} boardId={boardId} isVideo={isVideo} />}
      </div>
      <div className="flex items-start gap-1 px-1.5 pt-2">
        <div className="min-w-0 flex-1">
          <Link {...pinLink(project.id)} tabIndex={-1} className="block">
            <h3 className="line-clamp-2 text-sm leading-[1.35] font-semibold break-words">{project.title}</h3>
          </Link>
          {project.creator && (
            <Link to={`/user/${project.creator.username}`} className="mt-1 inline-flex max-w-full items-center gap-1.5 text-xs text-muted hover:text-ink">
              <Avatar profile={project.creator} size={18} />
              <span className="truncate">{project.creator.name}</span>
            </Link>
          )}
        </div>
        <MoreMenu
          project={project}
          size="sm"
          boardId={boardId}
          openSignal={held}
          className="relative -mt-1 -mr-1.5 before:absolute before:-inset-1.5 hover-hover:hidden"
        />
      </div>
    </article>
  );
});

function CardOverlay({ project, width, boardId, isVideo }: Omit<Props, 'eager'> & { isVideo?: boolean }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const link = primaryLink(project);
  return (
    <div
      className={cn(
        'pointer-events-none absolute inset-0 flex flex-col justify-between rounded-2xl p-3 opacity-0 transition-opacity duration-200 starting:opacity-0',
        isVideo ? 'bg-linear-to-b from-black/45 via-transparent to-black/45' : 'bg-black/35',
        'group-hover/card:opacity-100 has-[:focus-visible]:opacity-100',
        '[&_a]:pointer-events-none [&_button]:pointer-events-none group-hover/card:[&_a]:pointer-events-auto group-hover/card:[&_button]:pointer-events-auto',
        menuOpen && 'opacity-100 [&_a]:pointer-events-auto [&_button]:pointer-events-auto',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        {width >= 180 ? <BoardSelect project={project} onOpenChange={setMenuOpen} className="rounded-lg px-2 py-2 text-white" /> : <span />}
        <SaveButton project={project} />
      </div>
      <div className="flex items-center justify-between gap-2">
        {link && width >= 200 ? (
          <a href={link} target="_blank" rel="noreferrer" title={`Visit ${domainOf(link)}`} className="flex h-8 min-w-0 items-center gap-1 rounded-xl bg-white/90 px-3 text-sm font-semibold hover:bg-white">
            <ArrowUpRight size={16} strokeWidth={2.6} className="shrink-0" />
            <span className="truncate">{domainOf(link)}</span>
          </a>
        ) : <span />}
        <span className="flex gap-2">
          <ShareMenu
            projectId={project.id}
            path={`/pin/${project.id}`}
            title={project.title}
            description={project.description}
            image={project.image.url}
            price={project.price}
            category={project.category}
            productUrl={link}
            subtitle={project.creator ? `${project.creator.name} (@${project.creator.username})` : undefined}
            badge={isVideo ? 'Video Pin' : 'Pin'}
            sharesCount={project.sharesCount}
            isPrivate={project.isPrivate}
            tone="white"
            size="sm"
            onOpenChange={setMenuOpen}
          />
          <MoreMenu project={project} tone="white" size="sm" boardId={boardId} onOpenChange={setMenuOpen} />
        </span>
      </div>
    </div>
  );
}
