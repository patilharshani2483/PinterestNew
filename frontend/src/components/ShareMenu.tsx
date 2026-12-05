import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  Lock,
  Mail,
  MessageCircle,
  Search,
  Share,
  Smartphone,
  UserPlus,
  X,
} from 'lucide-react';
import { useToast } from '@/context/ToastContext';
import { useEscape, useIsMobile, useScrollLock } from '@/hooks';
import { api, mediaUrl } from '@/services/api';
import type { Project, PublicUser } from '@/types';
import { cn, domainOf, plural } from '@/utils';
import { Avatar } from './Avatar';
import { IconButton } from './Button';
import { Spinner } from './States';

export interface CopyLinkPreview {
  title?: string;
  description?: string;
  image?: string | null;
}

interface SlideItem {
  id: string;
  path: string;
  title: string;
  description: string;
  image: string | null;
  price: string | null;
  category?: string;
  productUrl: string | null;
  subtitle?: string;
  sharesCount: number;
  isPrivate: boolean;
}

interface Props {
  projectId?: string;
  path: string;
  title: string;
  description?: string;
  image?: string | null;
  price?: string | null;
  category?: string;
  productUrl?: string | null;
  subtitle?: string;
  badge?: string;
  sharesCount?: number;
  isPrivate?: boolean;
  gallery?: Project[];
  tone?: 'plain' | 'white';
  size?: 'sm' | 'md';
  className?: string;
  onOpenChange?: (open: boolean) => void;
  onShared?: (sharesCount: number) => void;
}

function summarize(text?: string, max = 260): string {
  const clean = text?.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= max) return clean;
  const sliced = clean.slice(0, max - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > max * 0.6 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.trimEnd()}…`;
}

async function fetchPngBlob(src: string): Promise<Blob> {
  const res = await fetch(src);
  if (!res.ok) throw new Error('Image fetch failed');
  const blob = await res.blob();
  if (blob.type === 'image/png') return blob;
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((out) => (out ? resolve(out) : reject(new Error('PNG encode failed'))), 'image/png');
  });
}

async function fetchImageFile(src: string, name: string): Promise<File | null> {
  try {
    const res = await fetch(src);
    if (!res.ok) return null;
    const blob = await res.blob();
    const ext = blob.type.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
    return new File([blob], `${name.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'pin'}.${ext}`, { type: blob.type || 'image/jpeg' });
  } catch {
    return null;
  }
}

export function useCopyLink() {
  const toast = useToast();
  return async (path: string, preview?: CopyLinkPreview) => {
    const fullUrl = location.origin + path;
    try {
      await navigator.clipboard.writeText(fullUrl);
      toast('Link copied', {
        image: preview?.image ?? undefined,
        subtitle: preview?.title || fullUrl,
      });
      return true;
    } catch {
      toast('Copying was blocked by the browser');
      return false;
    }
  };
}

export function ShareMenu({
  projectId,
  path,
  title,
  description,
  image,
  price,
  category,
  productUrl,
  subtitle,
  badge,
  sharesCount: initialShares = 0,
  isPrivate: initialPrivate = false,
  gallery,
  tone = 'plain',
  size = 'md',
  className,
  onOpenChange,
  onShared,
}: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  const sliderRef = useRef<HTMLDivElement>(null);
  const mobile = useIsMobile();
  const [open, setOpenState] = useState(false);
  const [copied, setCopied] = useState(false);
  const [failedSlides, setFailedSlides] = useState<Record<string, boolean>>({});
  const [loadingFresh, setLoadingFresh] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [extraSlides, setExtraSlides] = useState<SlideItem[]>([]);
  const [creators, setCreators] = useState<PublicUser[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [creatorQuery, setCreatorQuery] = useState('');
  const [liveData, setLiveData] = useState<Omit<SlideItem, 'id' | 'path'> | null>(null);
  const copy = useCopyLink();
  const toast = useToast();

  useEscape(open, () => setOpen(false));
  useScrollLock(open);

  useEffect(() => {
    setFailedSlides({});
  }, [image, liveData?.image]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  useEffect(() => {
    if (!open) return;
    setActiveIdx(0);
    setSearchOpen(false);
    setCreatorQuery('');
    let active = true;

    const toSlide = (p: Project): SlideItem => ({
      id: p.id,
      path: `/pin/${p.id}`,
      title: p.title,
      description: p.description ?? '',
      image: p.image?.url ?? null,
      price: p.price ?? null,
      category: p.category,
      productUrl: p.websiteUrl ?? p.demoUrl ?? null,
      subtitle: p.creator ? `${p.creator.name} (@${p.creator.username})` : undefined,
      sharesCount: p.sharesCount ?? 0,
      isPrivate: Boolean(p.isPrivate),
    });

    if (projectId) {
      setLoadingFresh(true);
      void Promise.all([
        api.project(projectId).catch(() => null),
        api.related(projectId).catch(() => []),
      ])
        .then(([fresh, rel]) => {
          if (!active) return;
          if (fresh) {
            setLiveData({
              title: fresh.title,
              description: fresh.description,
              image: fresh.image?.url ?? null,
              price: fresh.price ?? null,
              category: category || fresh.category,
              productUrl: fresh.websiteUrl ?? fresh.demoUrl ?? productUrl ?? null,
              subtitle: fresh.creator ? `${fresh.creator.name} (@${fresh.creator.username})` : subtitle,
              sharesCount: fresh.sharesCount ?? initialShares,
              isPrivate: Boolean(fresh.isPrivate),
            });
          }
          const relatedList = (rel ?? []).filter((p) => p.id !== projectId && !p.isPrivate).slice(0, 7).map(toSlide);
          setExtraSlides(relatedList);
        })
        .finally(() => {
          if (active) setLoadingFresh(false);
        });
    } else if (gallery && gallery.length > 0) {
      setExtraSlides(gallery.filter((p) => !p.isPrivate).slice(0, 7).map(toSlide));
    } else {
      void api
        .projects({ limit: 7, sort: 'trending' })
        .then((res) => {
          if (active) setExtraSlides(res.items.filter((p) => !p.isPrivate).slice(0, 6).map(toSlide));
        })
        .catch(() => undefined);
    }

    void api
      .recommendedCreators()
      .then((list) => {
        if (active) setCreators(list);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [open, projectId, gallery, category, productUrl, subtitle, initialShares]);

  const setOpen = (next: boolean) => {
    setOpenState(next);
    if (!next) setCopied(false);
    onOpenChange?.(next);
  };
  const close = () => setOpen(false);

  const primarySlide: SlideItem = {
    id: projectId ?? path,
    path,
    title: liveData?.title ?? title,
    description: liveData?.description ?? description ?? '',
    image: liveData?.image !== undefined ? liveData.image : (image ?? null),
    price: liveData?.price !== undefined ? liveData.price : (price ?? null),
    category: liveData?.category ?? category,
    productUrl: liveData?.productUrl !== undefined ? liveData.productUrl : (productUrl ?? null),
    subtitle: liveData?.subtitle ?? subtitle,
    sharesCount: liveData?.sharesCount ?? initialShares,
    isPrivate: liveData?.isPrivate ?? initialPrivate,
  };

  const slides: SlideItem[] = [
    primarySlide,
    ...extraSlides.filter((s) => s.id !== primarySlide.id && s.image !== primarySlide.image),
  ];
  const current = slides[activeIdx] ?? primarySlide;

  const activeTitle = current.title;
  const activeDescription = current.description;
  const activeImage = current.image;
  const activePrice = current.price;
  const activeCategory = current.category;
  const activeProductUrl = current.productUrl;
  const activeSubtitle = current.subtitle;
  const activeSharesCount = current.sharesCount;
  const activePrivate = current.isPrivate;
  const activePath = current.path;
  const activeProjectId = current === primarySlide ? projectId : current.id;

  const fullUrl = location.origin + activePath;
  const snippet = summarize(activeDescription);
  const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(location.origin);

  const whatsappLines = [
    activePrice ? '✨ Check out this amazing product!' : '✨ Check this out on Pinterest!',
    '',
    `📌 ${activePrice ? 'Product' : 'Pin'}: *${activeTitle}*`,
  ];
  if (activePrice) whatsappLines.push(`💰 Price: *${activePrice}*`);
  if (activeCategory) whatsappLines.push(`🏷️ Category: ${activeCategory}`);
  if (activeSubtitle) whatsappLines.push(`👤 Creator: ${activeSubtitle}`);
  if (snippet) whatsappLines.push(`📝 ${snippet}`);
  whatsappLines.push('', `🔗 ${fullUrl}`);
  const whatsappMessage = whatsappLines.join('\n');

  const detailsMessage = [
    ...whatsappLines.slice(0, -1),
    ...(activeProductUrl ? [`🌐 Product Link: ${activeProductUrl}`] : []),
    `🔗 ${fullUrl}`,
  ].join('\n');

  const encodedUrl = encodeURIComponent(fullUrl);
  const encodedTitle = encodeURIComponent(activeTitle);
  const encodedWhatsapp = encodeURIComponent(whatsappMessage);
  const encodedTelegramText = encodeURIComponent([activeTitle, activePrice, snippet].filter(Boolean).join(' · '));
  const isMobileDevice = typeof navigator !== 'undefined' && /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  const whatsappHref = isMobileDevice
    ? `https://wa.me/?text=${encodedWhatsapp}`
    : `https://web.whatsapp.com/send?text=${encodedWhatsapp}`;

  const selectSlide = (idx: number) => {
    const clamped = Math.max(0, Math.min(slides.length - 1, idx));
    setActiveIdx(clamped);
    const el = sliderRef.current?.children[clamped] as HTMLElement | undefined;
    el?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  };

  const trackShare = (channel: 'whatsapp' | 'copy' | 'facebook' | 'telegram' | 'x' | 'linkedin' | 'email' | 'native') => {
    if (!activeProjectId || !activePath.startsWith('/pin/')) return;
    void api
      .sharePin(activeProjectId, channel)
      .then((res) => {
        if (activeIdx === 0) {
          setLiveData((prev) =>
            prev
              ? { ...prev, sharesCount: res.sharesCount }
              : {
                  title: primarySlide.title,
                  description: primarySlide.description,
                  image: primarySlide.image,
                  price: primarySlide.price,
                  category: primarySlide.category,
                  productUrl: primarySlide.productUrl,
                  subtitle: primarySlide.subtitle,
                  sharesCount: res.sharesCount,
                  isPrivate: primarySlide.isPrivate,
                },
          );
          onShared?.(res.sharesCount);
        }
      })
      .catch(() => {
        // Non-blocking analytics call.
      });
  };

  const handleCopyLink = async (closeAfter = false) => {
    if (await copy(activePath, { title: activeTitle, description: activeDescription, image: activeImage })) {
      setCopied(true);
      trackShare('copy');
      if (closeAfter) close();
    }
  };

  const handleCopyWithDetails = async () => {
    try {
      await navigator.clipboard.writeText(detailsMessage);
      trackShare('copy');
      toast('Link & details copied', {
        image: activeImage ?? undefined,
        subtitle: activeTitle,
      });
      setCopied(true);
    } catch {
      toast('Copying was blocked by the browser');
    }
  };

  const handleCopyPhoto = async () => {
    if (!activeImage || typeof ClipboardItem === 'undefined') {
      toast('Photo copy is not supported in this browser');
      return;
    }
    try {
      const pngBlob = await fetchPngBlob(mediaUrl(activeImage));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      toast('Photo copied — paste (Ctrl+V) in WhatsApp', {
        image: activeImage,
        subtitle: activeTitle,
      });
    } catch {
      toast('Could not copy photo');
    }
  };

  const handleNativeShare = async () => {
    if (!('share' in navigator)) {
      toast('Native sharing is not supported in this browser');
      return;
    }
    const payload: ShareData = {
      title: activeTitle,
      text: [activeTitle, activePrice, snippet].filter(Boolean).join('\n'),
      url: fullUrl,
    };
    if (activeImage && 'canShare' in navigator) {
      const file = await fetchImageFile(mediaUrl(activeImage), activeTitle);
      if (file && navigator.canShare({ files: [file] })) {
        payload.files = [file];
      }
    }
    try {
      await navigator.share(payload);
      trackShare('native');
      close();
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        toast('Could not open device share menu');
      }
    }
  };

  const filteredCreators = creatorQuery.trim()
    ? creators.filter((c) => `${c.name} ${c.username}`.toLowerCase().includes(creatorQuery.trim().toLowerCase()))
    : creators;

  const sheetContent = (
    <div className="flex flex-col">
      {/* Subtle title & close bar */}
      <div className="flex items-center justify-between px-4 pt-2.5 pb-1 sm:px-5 sm:pt-4">
        <div className="flex items-center gap-2">
          <span className="text-sm font-bold text-ink sm:text-base">
            Share {activePath.startsWith('/pin/') ? 'Pin' : badge ?? 'Pin'}
          </span>
          {activeSharesCount > 0 && (
            <span className="rounded-full bg-fill px-2 py-0.5 text-[11px] font-semibold text-muted">
              {plural(activeSharesCount, 'share')}
            </span>
          )}
          {loadingFresh && <Spinner />}
        </div>
        <IconButton label="Close share modal" size="sm" onClick={close}>
          <X size={18} />
        </IconButton>
      </div>

      {/* Horizontal Pinterest-style Image Slider with peeking adjacent Pins */}
      <div className="group/slider relative">
        <div
          ref={sliderRef}
          className="no-scrollbar flex snap-x snap-mandatory gap-2.5 overflow-x-auto scroll-smooth px-4 py-1.5 sm:px-5"
        >
          {slides.map((slide, idx) => {
            const selected = idx === activeIdx;
            const broken = failedSlides[slide.id];
            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => selectSlide(idx)}
                aria-label={`Select ${slide.title} to share`}
                aria-pressed={selected}
                className={cn(
                  'relative h-[205px] w-[58%] max-w-[180px] shrink-0 snap-center overflow-hidden rounded-[20px] bg-fill text-left transition-all sm:h-[205px] sm:w-[164px]',
                  selected
                    ? 'ring-2 ring-ink ring-offset-2 ring-offset-white shadow-md'
                    : 'opacity-85 hover:opacity-100',
                )}
              >
                {slide.image && !broken ? (
                  <img
                    src={mediaUrl(slide.image)}
                    alt={slide.title}
                    onError={() => setFailedSlides((m) => ({ ...m, [slide.id]: true }))}
                    className="size-full object-cover object-center"
                  />
                ) : (
                  <span className="grid size-full place-items-center bg-fill text-muted">
                    <ImageIcon size={28} />
                  </span>
                )}
                <span className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-linear-to-t from-black/75 via-black/25 to-transparent" />
                <span className="absolute right-10 bottom-2 left-2.5 truncate text-[11px] font-semibold text-white">
                  {slide.title}
                </span>
                {slide.price && (
                  <span className="absolute top-2 left-2 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-bold text-ink shadow-xs">
                    {slide.price}
                  </span>
                )}
                <span
                  className={cn(
                    'absolute right-2 bottom-2 grid size-6 place-items-center rounded-md border transition-colors',
                    selected
                      ? 'border-white bg-[#7c8cff] text-white shadow-sm'
                      : 'border-white/70 bg-black/40 text-transparent',
                  )}
                >
                  <Check size={14} strokeWidth={3} />
                </span>
              </button>
            );
          })}
        </div>

        {slides.length > 1 && activeIdx > 0 && (
          <button
            type="button"
            aria-label="Previous slide"
            onClick={() => selectSlide(activeIdx - 1)}
            className="absolute top-1/2 left-2 hidden size-8 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink shadow-md transition-opacity hover:bg-white sm:grid"
          >
            <ChevronLeft size={18} />
          </button>
        )}
        {slides.length > 1 && activeIdx < slides.length - 1 && (
          <button
            type="button"
            aria-label="Next slide"
            onClick={() => selectSlide(activeIdx + 1)}
            className="absolute top-1/2 right-2 hidden size-8 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink shadow-md transition-opacity hover:bg-white sm:grid"
          >
            <ChevronRight size={18} />
          </button>
        )}
      </div>

      {/* Pagination dots */}
      {slides.length > 1 && (
        <div className="mt-0.5 flex items-center justify-center gap-1.5" role="tablist" aria-label="Preview slides">
          {slides.slice(0, 8).map((s, i) => (
            <button
              key={s.id}
              type="button"
              aria-label={`Slide ${i + 1}`}
              aria-selected={i === activeIdx}
              onClick={() => selectSlide(i)}
              className={cn(
                'h-1.5 rounded-full transition-all',
                i === activeIdx ? 'w-3.5 bg-ink' : 'w-1.5 bg-line hover:bg-outline',
              )}
            />
          ))}
        </div>
      )}

      <div className="space-y-3 px-4 pt-2.5 pb-4 sm:px-5 sm:pb-5">
        {activePrivate && (
          <div className="flex items-start gap-2 rounded-2xl border border-brand/25 bg-brand/5 px-3 py-2 text-xs text-brand-dark">
            <Lock size={14} className="mt-0.5 shrink-0" />
            <span>This Pin is private. Only you can view it, and social link preview cards are disabled for private posts.</span>
          </div>
        )}

        {/* Quick Creators / People Share Row ("Share Pin link") */}
        <div>
          <p className="mb-2 text-xs font-bold text-ink sm:text-sm">Share {activePath.startsWith('/pin/') ? 'Pin' : badge ?? ''} link</p>
          <div className="no-scrollbar flex items-start gap-3 overflow-x-auto pb-0.5">
            {filteredCreators.slice(0, 6).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={async () => {
                  await copy(activePath, { title: activeTitle, description: activeDescription, image: activeImage });
                  toast(`Link copied to share with ${c.name}`, { image: activeImage ?? undefined });
                  trackShare('copy');
                }}
                className="flex w-14 shrink-0 flex-col items-center gap-1 text-center"
              >
                <span className="rounded-full ring-2 ring-transparent transition-all hover:ring-ink/20">
                  <Avatar profile={c} size={44} />
                </span>
                <span className="w-full truncate text-[11px] font-medium text-ink">{c.name}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => setSearchOpen((v) => !v)}
              className="flex w-14 shrink-0 flex-col items-center gap-1 text-center"
            >
              <span className={cn('grid size-11 place-items-center rounded-full transition-colors', searchOpen ? 'bg-ink text-white' : 'bg-fill text-ink hover:bg-fill-hover')}>
                <UserPlus size={19} />
              </span>
              <span className="text-[11px] font-medium text-ink">Search</span>
            </button>
          </div>

          {searchOpen && (
            <label className="mt-2 flex h-9 items-center gap-2 rounded-full border border-line bg-wash px-3 focus-within:border-[#0084ff] focus-within:bg-white">
              <Search size={15} className="shrink-0 text-muted" />
              <input
                value={creatorQuery}
                onChange={(e) => setCreatorQuery(e.target.value)}
                placeholder="Search creators..."
                className="min-w-0 flex-1 bg-transparent text-sm"
                autoFocus
              />
              {creatorQuery && (
                <button type="button" onClick={() => setCreatorQuery('')} className="text-xs font-semibold text-muted hover:text-ink">
                  Clear
                </button>
              )}
            </label>
          )}
        </div>

        {/* Share App Icons Strip (WhatsApp, Copy Link, Copy Photo, Telegram, Facebook, X, Email, More) */}
        <div className="border-t border-line pt-3">
          <div className="no-scrollbar flex gap-3 overflow-x-auto pb-0.5 sm:justify-between">
            <AppIcon
              label="WhatsApp"
              bg="#25D366"
              href={whatsappHref}
              onClick={() => {
                trackShare('whatsapp');
                close();
              }}
            >
              <MessageCircle size={22} strokeWidth={2.2} className="text-white" />
            </AppIcon>

            <AppIcon
              label={copied ? 'Copied!' : 'Copy link'}
              bg={copied ? '#211922' : '#e5e5e0'}
              onClick={() => void handleCopyLink(false)}
            >
              {copied ? <Check size={20} className="text-white" /> : <Link2 size={20} className="text-ink" />}
            </AppIcon>

            {activeImage && !failedSlides[current.id] && (
              <AppIcon
                label="Copy photo"
                bg="#f1f1ec"
                onClick={() => void handleCopyPhoto()}
              >
                <ImageIcon size={20} className="text-ink" />
              </AppIcon>
            )}

            <AppIcon
              label="Telegram"
              bg="#229ED9"
              href={`https://t.me/share/url?url=${encodedUrl}&text=${encodedTelegramText}`}
              onClick={() => {
                trackShare('telegram');
                close();
              }}
            >
              <span className="text-xs font-extrabold text-white">TG</span>
            </AppIcon>

            <AppIcon
              label="Facebook"
              bg="#1877f2"
              href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
              onClick={() => {
                trackShare('facebook');
                close();
              }}
            >
              <span className="text-lg font-extrabold text-white">f</span>
            </AppIcon>

            <AppIcon
              label="X"
              bg="#111111"
              href={`https://x.com/intent/post?text=${encodedTitle}&url=${encodedUrl}`}
              onClick={() => {
                trackShare('x');
                close();
              }}
            >
              <span className="text-base font-extrabold text-white">X</span>
            </AppIcon>

            <AppIcon
              label="Email"
              bg="#f1f1ec"
              href={`mailto:?subject=${encodedTitle}&body=${encodedWhatsapp}`}
              onClick={() => {
                trackShare('email');
                close();
              }}
            >
              <Mail size={20} className="text-ink" />
            </AppIcon>

            {'share' in navigator && (
              <AppIcon
                label="More"
                bg="#e5e5e0"
                onClick={() => void handleNativeShare()}
              >
                <Smartphone size={20} className="text-ink" />
              </AppIcon>
            )}
          </div>
        </div>

        {/* Compact WhatsApp / Link Preview Summary */}
        <div className="rounded-2xl border border-[#cde8d5] bg-[#eefcf0] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold tracking-wide text-[#128c7e] uppercase">WhatsApp &amp; Link Preview</span>
            <button
              type="button"
              onClick={() => void handleCopyWithDetails()}
              className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-ink shadow-2xs hover:bg-wash"
            >
              <FileText size={11} /> Copy details
            </button>
          </div>
          <div className="mt-1.5 flex items-center gap-2.5 overflow-hidden rounded-xl border border-black/10 bg-white p-1.5">
            <img
              src={activeImage && !failedSlides[current.id] ? mediaUrl(activeImage) : '/og-fallback.png'}
              alt={activeTitle}
              onError={() => setFailedSlides((m) => ({ ...m, [current.id]: true }))}
              className="size-11 shrink-0 rounded-lg bg-fill object-cover object-center"
            />
            <div className="min-w-0 flex-1">
              <p className="line-clamp-1 text-xs font-bold text-ink">
                {activePrice ? `${activeTitle} · ${activePrice}` : activeTitle}
              </p>
              <p className="line-clamp-1 text-[11px] text-muted">
                {snippet || 'Discover and save ideas on Pinterest.'}
              </p>
              <div className="flex items-center gap-2 text-[10px] font-medium text-[#128c7e]">
                <span className="truncate">{location.host}</span>
                {activeProductUrl && (
                  <a href={activeProductUrl} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-0.5 text-ink hover:underline">
                    <ExternalLink size={10} /> {domainOf(activeProductUrl)}
                  </a>
                )}
              </div>
            </div>
          </div>
          {isLocalhost && (
            <p className="mt-1 text-[10px] leading-snug text-muted">
              On <code className="rounded bg-white px-1">localhost</code>, use <strong>Copy photo</strong> or test on your Vercel URL for WhatsApp OG card images.
            </p>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <IconButton
        ref={ref}
        label="Share"
        tone={tone}
        size={size}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={className}
        onClick={() => setOpen(!open)}
      >
        <Share size={size === 'sm' ? 16 : 22} strokeWidth={2.4} />
      </IconButton>

      {createPortal(
        <AnimatePresence>
          {open && (
            mobile ? (
              <div className="fixed inset-0 z-[70] flex flex-col justify-end">
                <motion.div
                  className="fixed inset-0 bg-black/55"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={close}
                />
                <motion.div
                  role="dialog"
                  aria-modal="true"
                  aria-label={`Share ${activeTitle}`}
                  className="relative z-10 flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[32px] bg-white shadow-2xl outline-none"
                  initial={{ y: '100%' }}
                  animate={{ y: 0 }}
                  exit={{ y: '100%' }}
                  transition={{ type: 'spring', stiffness: 420, damping: 40 }}
                >
                  <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-line" />
                  <div className="no-scrollbar flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
                    {sheetContent}
                  </div>
                </motion.div>
              </div>
            ) : (
              <motion.div
                className="fixed inset-0 z-[70] flex overflow-y-auto overscroll-contain bg-black/60 p-4"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                onPointerDown={(e) => e.target === e.currentTarget && close()}
              >
                <motion.div
                  role="dialog"
                  aria-modal="true"
                  aria-label={`Share ${activeTitle}`}
                  className="m-auto flex max-h-[92dvh] w-full max-w-[500px] flex-col overflow-hidden rounded-[32px] bg-white shadow-2xl outline-none"
                  initial={{ scale: 0.95, y: 12 }}
                  animate={{ scale: 1, y: 0 }}
                  exit={{ scale: 0.97 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                >
                  <div className="no-scrollbar flex-1 overflow-y-auto overscroll-contain">
                    {sheetContent}
                  </div>
                </motion.div>
              </motion.div>
            )
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}

function AppIcon({
  label,
  bg,
  children,
  href,
  onClick,
}: {
  label: string;
  bg: string;
  children: React.ReactNode;
  href?: string;
  onClick?: () => void;
}) {
  const inner = (
    <>
      <span
        className="grid size-11 shrink-0 place-items-center rounded-2xl shadow-2xs transition-transform active:scale-95 sm:size-12"
        style={{ background: bg }}
      >
        {children}
      </span>
      <span className="max-w-16 truncate text-[11px] font-semibold text-ink">{label}</span>
    </>
  );
  const cls = 'flex shrink-0 flex-col items-center gap-1.5 text-center transition-opacity hover:opacity-85';
  if (href) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={cls} onClick={onClick}>
        {inner}
      </a>
    );
  }
  return (
    <button type="button" className={cls} onClick={onClick}>
      {inner}
    </button>
  );
}
