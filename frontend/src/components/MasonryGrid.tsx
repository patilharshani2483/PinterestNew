import { useMemo, type ReactNode } from 'react';
import { useElementHeight, useElementWidth } from '@/hooks';
import type { Project } from '@/types';
import { ProjectCard } from './ProjectCard';

/** Title + creator row under each image. */
const FOOTER = 58;

function layoutFor(width: number) {
  const gap = width < 640 ? 8 : 16;
  const columns = width < 520 ? 2 : Math.max(3, Math.min(8, Math.floor((width + gap) / ((width < 1000 ? 208 : 236) + gap))));
  return { gap, columns, columnWidth: (width - gap * (columns - 1)) / columns };
}

/** Greedy shortest-column placement from known aspect ratios. Order is stable, so appending a page never reshuffles. */
function distribute(projects: Project[], columns: number, columnWidth: number, footer: number, leadSpan: number, leadHeight: number) {
  const buckets: Project[][] = Array.from({ length: columns }, () => []);
  const heights = Array.from({ length: columns }, (_, i) => (i < leadSpan ? leadHeight : 0));
  for (const p of projects) {
    const i = heights.indexOf(Math.min(...heights));
    buckets[i].push(p);
    heights[i] += columnWidth * (p.image.height / p.image.width) + footer;
  }
  return buckets;
}

interface Props {
  projects: Project[];
  boardId?: string;
  /** Large block placed top-left; pins flow beside it when there is room, and below it. */
  lead?: ReactNode;
  /** Heading shown under the lead when nothing fits beside it. */
  leadTitle?: string;
}

const LEAD_MAX = 1120;

export function MasonryGrid({ projects, boardId, lead, leadTitle }: Props) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [leadRef, leadHeight] = useElementHeight<HTMLDivElement>();
  const { gap, columns, columnWidth } = layoutFor(width);
  let span = 0;
  if (lead) {
    span = columns < 4 ? columns : columns - 1;
    while (span < columns && span > 2 && span * (columnWidth + gap) - gap > LEAD_MAX) span -= 1;
  }
  const buckets = useMemo(
    () => distribute(projects, columns, columnWidth, FOOTER + gap, span < columns ? span : 0, leadHeight),
    [projects, columns, columnWidth, gap, span, leadHeight],
  );
  const eager = useMemo(() => new Set(projects.slice(0, columns * 2).map((p) => p.id)), [projects, columns]);
  const column = (bucket: Project[], i: number) => (
    <div key={i} className="flex shrink-0 flex-col" style={{ width: columnWidth, gap }}>
      {bucket.map((p) => <ProjectCard key={p.id} project={p} width={columnWidth} eager={!lead && eager.has(p.id)} boardId={boardId} />)}
    </div>
  );
  return (
    <div ref={ref} className="flex w-full items-start" style={{ gap }} data-testid="masonry" data-columns={columns}>
      {width > 0 && lead && (
        <div className="min-w-0 shrink-0" style={{ width: span * (columnWidth + gap) - gap }}>
          <div ref={leadRef}>{lead}</div>
          {span === columns && leadTitle && projects.length > 0 && <h2 className="pt-8 pb-5 text-center text-xl font-semibold">{leadTitle}</h2>}
          <div className="flex items-start" style={{ gap, marginTop: span < columns ? gap : 0 }}>{buckets.slice(0, span).map(column)}</div>
        </div>
      )}
      {width > 0 && buckets.slice(span).map((b, i) => column(b, i + span))}
    </div>
  );
}

const SKELETON = [1.5, 1.2, 0.8, 1.33, 1, 1.5, 0.75, 1.4, 1.1, 1.5, 0.9, 1.3, 1.45, 0.8, 1.2, 1];

export function MasonrySkeleton() {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const { gap, columns, columnWidth } = layoutFor(width);
  return (
    <div ref={ref} className="flex w-full animate-pulse" style={{ gap }} role="status" aria-label="Loading pins">
      {width > 0 &&
        Array.from({ length: columns }, (_, c) => (
          <div key={c} className="flex flex-col" style={{ width: columnWidth, gap }}>
            {[0, 1, 2].map((r) => (
              <div key={r} className="rounded-2xl bg-fill" style={{ height: columnWidth * SKELETON[(c * 3 + r * 5) % SKELETON.length] }} />
            ))}
          </div>
        ))}
    </div>
  );
}
