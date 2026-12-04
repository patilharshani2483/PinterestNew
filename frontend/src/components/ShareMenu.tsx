import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'framer-motion';
import { Check, Copy, ExternalLink, FileText, Image as ImageIcon, Link2, Lock, Mail, MessageCircle, Share, Smartphone, X } from 'lucide-react';
import { useToast } from '@/context/ToastContext';
import { api, mediaUrl } from '@/services/api';
import { cn, domainOf, plural } from '@/utils';
import { IconButton } from './Button';
import { Modal } from './Modal';
import { Spinner } from './States';

export interface CopyLinkPreview {
  title?: string;
  description?: string;
  image?: string | null;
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

function toAbsoluteUrl(raw?: string | null): string | null {
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${location.origin}${raw.startsWith('/') ? '' : '/'}${raw}`;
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
  tone = 'plain',
  size = 'md',
  className,
  onOpenChange,
  onShared,
}: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpenState] = useState(false);
  const [copied, setCopied] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [loadingFresh, setLoadingFresh] = useState(false);
  const [liveData, setLiveData] = useState<{
    title: string;
    description: string;
    image: string | null;
    price: string | null;
    category?: string;
    productUrl: string | null;
    subtitle?: string;
    sharesCount: number;
    isPrivate: boolean;
  } | null>(null);
  const copy = useCopyLink();
  const toast = useToast();

  useEffect(() => {
    setImgFailed(false);
  }, [image, liveData?.image]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(t);
  }, [copied]);

  useEffect(() => {
    if (!open || !projectId) return;
    let active = true;
    setLoadingFresh(true);
    void api
      .project(projectId)
      .then((fresh) => {
        if (!active) return;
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
      })
      .catch(() => {
        // Keep initial props if background refresh fails.
      })
      .finally(() => {
        if (active) setLoadingFresh(false);
      });
    return () => {
      active = false;
    };
  }, [open, projectId, category, productUrl, subtitle, initialShares]);

  const setOpen = (next: boolean) => {
    setOpenState(next);
    if (!next) setCopied(false);
    onOpenChange?.(next);
  };
  const close = () => setOpen(false);

  const activeTitle = liveData?.title ?? title;
  const activeDescription = liveData?.description ?? description ?? '';
  const activeImage = liveData?.image !== undefined ? liveData.image : (image ?? null);
  const activePrice = liveData?.price !== undefined ? liveData.price : (price ?? null);
  const activeCategory = liveData?.category ?? category;
  const activeProductUrl = liveData?.productUrl !== undefined ? liveData.productUrl : (productUrl ?? null);
  const activeSubtitle = liveData?.subtitle ?? subtitle;
  const activeSharesCount = liveData?.sharesCount ?? initialShares;
  const activePrivate = liveData?.isPrivate ?? initialPrivate;

  const fullUrl = location.origin + path;
  const absoluteImageUrl = toAbsoluteUrl(activeImage ? mediaUrl(activeImage) : null);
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
  if (snippet) whatsappLines.push(`📝 Description: ${snippet}`);
  if (absoluteImageUrl) whatsappLines.push(`🖼️ Image: ${absoluteImageUrl}`);
  if (activeProductUrl) whatsappLines.push(`🌐 Product Link: ${activeProductUrl}`);
  whatsappLines.push('', `🔗 View Post: ${fullUrl}`);
  const whatsappMessage = whatsappLines.join('\n');

  const encodedUrl = encodeURIComponent(fullUrl);
  const encodedTitle = encodeURIComponent(activeTitle);
  const encodedWhatsapp = encodeURIComponent(whatsappMessage);
  const encodedTelegramText = encodeURIComponent([activeTitle, activePrice, snippet].filter(Boolean).join(' · '));
  const isMobileDevice = typeof navigator !== 'undefined' && /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  const whatsappHref = isMobileDevice
    ? `https://wa.me/?text=${encodedWhatsapp}`
    : `https://web.whatsapp.com/send?text=${encodedWhatsapp}`;

  const trackShare = (channel: 'whatsapp' | 'copy' | 'facebook' | 'telegram' | 'x' | 'linkedin' | 'email' | 'native') => {
    if (!projectId) return;
    void api
      .sharePin(projectId, channel)
      .then((res) => {
        setLiveData((prev) =>
          prev
            ? { ...prev, sharesCount: res.sharesCount }
            : {
                title: activeTitle,
                description: activeDescription,
                image: activeImage,
                price: activePrice,
                category: activeCategory,
                productUrl: activeProductUrl,
                subtitle: activeSubtitle,
                sharesCount: res.sharesCount,
                isPrivate: activePrivate,
              },
        );
        onShared?.(res.sharesCount);
      })
      .catch(() => {
        // Non-blocking analytics call.
      });
  };

  const handleCopyLink = async (closeAfter = false) => {
    if (await copy(path, { title: activeTitle, description: activeDescription, image: activeImage })) {
      setCopied(true);
      trackShare('copy');
      if (closeAfter) close();
    }
  };

  const handleCopyWithDetails = async () => {
    try {
      await navigator.clipboard.writeText(whatsappMessage);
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
            <Modal label={`Share ${activeTitle}`} onClose={close} className="max-w-[540px] p-4 sm:p-6">
              <div className="flex items-center justify-between gap-3 pb-4">
                <div>
                  <h2 className="text-xl font-bold text-ink">Share {badge ?? 'Pin'}</h2>
                  <p className="text-xs text-muted">
                    {activeSharesCount > 0 ? `${plural(activeSharesCount, 'share')} · ` : ''}
                    Preview how this post appears when shared
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {loadingFresh && <Spinner />}
                  <IconButton label="Close share modal" size="sm" onClick={close}>
                    <X size={20} />
                  </IconButton>
                </div>
              </div>

              {activePrivate && (
                <div className="mb-4 flex items-start gap-2 rounded-2xl border border-brand/25 bg-brand/5 px-3.5 py-2.5 text-xs text-brand-dark">
                  <Lock size={15} className="mt-0.5 shrink-0" />
                  <span>This Pin is private. Only you can view it, and social link preview cards are disabled for private posts.</span>
                </div>
              )}

              {/* Rich Product / Link Preview Card */}
              <div className="overflow-hidden rounded-3xl border border-line bg-wash/50">
                <div className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-start">
                  {activeImage && !imgFailed ? (
                    <div className="flex w-full shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-fill/50 sm:w-28">
                      <img
                        src={mediaUrl(activeImage)}
                        alt={activeTitle}
                        onError={() => setImgFailed(true)}
                        className="max-h-56 w-full object-contain sm:h-32 sm:w-28 sm:object-cover sm:object-top"
                      />
                    </div>
                  ) : (
                    <div className="grid h-36 w-full shrink-0 place-items-center rounded-2xl bg-fill text-muted sm:size-28">
                      <ImageIcon size={28} />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                      {activeCategory && (
                        <span className="rounded-full bg-fill px-2.5 py-0.5 text-[11px] font-semibold text-ink">{activeCategory}</span>
                      )}
                      {activePrice && (
                        <span className="rounded-full bg-brand/10 px-2.5 py-0.5 text-[11px] font-bold text-brand-dark">{activePrice}</span>
                      )}
                      {!activeCategory && badge && (
                        <span className="rounded-full bg-fill px-2.5 py-0.5 text-[11px] font-semibold text-ink">{badge}</span>
                      )}
                    </div>
                    <h3 className="line-clamp-2 text-base leading-snug font-bold text-ink">{activeTitle}</h3>
                    {activeSubtitle && <p className="mt-0.5 truncate text-xs font-medium text-muted">{activeSubtitle}</p>}
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted">
                      {snippet || 'No description provided for this post.'}
                    </p>
                    {activeProductUrl && (
                      <a
                        href={activeProductUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1.5 inline-flex max-w-full items-center gap-1 text-xs font-semibold text-ink hover:underline"
                      >
                        <ExternalLink size={12} className="shrink-0" />
                        <span className="truncate">{domainOf(activeProductUrl)}</span>
                      </a>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 border-t border-line bg-white px-3.5 py-2.5">
                  <Link2 size={15} className="shrink-0 text-muted" />
                  <span className="min-w-0 flex-1 truncate text-xs font-medium text-muted">{fullUrl}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyLink(false)}
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
                      copied ? 'bg-ink text-white' : 'bg-fill text-ink hover:bg-fill-hover',
                    )}
                  >
                    {copied ? <Check size={14} strokeWidth={2.6} /> : <Copy size={14} />}
                    {copied ? 'Copied' : 'Copy Link'}
                  </button>
                </div>
              </div>

              {/* WhatsApp Message & Open Graph Link Preview */}
              <div className="mt-3 rounded-2xl border border-[#cde8d5] bg-[#e9fbe9] p-3">
                <p className="mb-2 text-[11px] font-bold tracking-wide text-[#128c7e] uppercase">WhatsApp Preview</p>
                <div className="overflow-hidden rounded-xl border border-black/10 bg-white">
                  <div className="flex items-center gap-2.5 p-2">
                    <img
                      src={activeImage && !imgFailed ? mediaUrl(activeImage) : '/og-fallback.png'}
                      alt={activeTitle}
                      onError={() => setImgFailed(true)}
                      className="size-16 shrink-0 rounded-lg bg-fill object-cover object-top"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-1 text-xs font-bold text-ink">
                        {activePrice ? `${activeTitle} · ${activePrice}` : activeTitle}
                      </p>
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted">
                        {snippet || 'Discover and save ideas on Pinterest.'}
                      </p>
                      <p className="mt-0.5 truncate text-[10px] font-medium text-[#128c7e]">{location.host}</p>
                    </div>
                  </div>
                </div>
                <p className="mt-2 max-h-24 overflow-y-auto text-xs leading-relaxed break-words whitespace-pre-wrap text-ink">{whatsappMessage}</p>
              </div>

              {isLocalhost && (
                <p className="mt-2 text-[11px] leading-snug text-muted">
                  Local mode (<code className="rounded bg-fill px-1">localhost</code>): WhatsApp image link previews load automatically when accessed via a public HTTPS URL or tunnel. Use <strong>Copy photo</strong> below to paste the image directly into chat.
                </p>
              )}

              {/* Primary CTA Row */}
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    trackShare('whatsapp');
                    close();
                  }}
                  className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-[#25D366] px-4 text-[15px] font-bold text-white shadow-xs transition-transform hover:bg-[#1ebe5d] active:scale-[0.98]"
                >
                  <MessageCircle size={20} strokeWidth={2.4} />
                  Share on WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyLink(false)}
                  className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-ink px-4 text-[15px] font-bold text-white transition-transform hover:bg-black/85 active:scale-[0.98]"
                >
                  {copied ? <Check size={18} strokeWidth={2.6} /> : <Link2 size={18} />}
                  {copied ? 'Link Copied' : 'Copy Share Link'}
                </button>
              </div>

              {/* Secondary Utilities + Social Channels */}
              <div className="mt-4 border-t border-line pt-4">
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {'share' in navigator && (
                    <ShareTile label="More" onClick={() => void handleNativeShare()}>
                      <Smartphone size={20} />
                    </ShareTile>
                  )}
                  <ShareTile
                    label="Telegram"
                    href={`https://t.me/share/url?url=${encodedUrl}&text=${encodedTelegramText}`}
                    onClick={() => {
                      trackShare('telegram');
                      close();
                    }}
                  >
                    <Dot color="#229ED9" letter="TG" />
                  </ShareTile>
                  <ShareTile
                    label="Facebook"
                    href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
                    onClick={() => {
                      trackShare('facebook');
                      close();
                    }}
                  >
                    <Dot color="#1877f2" letter="f" />
                  </ShareTile>
                  <ShareTile
                    label="X"
                    href={`https://x.com/intent/post?text=${encodedTitle}&url=${encodedUrl}`}
                    onClick={() => {
                      trackShare('x');
                      close();
                    }}
                  >
                    <Dot color="#000" letter="X" />
                  </ShareTile>
                  <ShareTile
                    label="LinkedIn"
                    href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`}
                    onClick={() => {
                      trackShare('linkedin');
                      close();
                    }}
                  >
                    <Dot color="#0a66c2" letter="in" />
                  </ShareTile>
                  <ShareTile
                    label="Email"
                    href={`mailto:?subject=${encodedTitle}&body=${encodedWhatsapp}`}
                    onClick={() => {
                      trackShare('email');
                      close();
                    }}
                  >
                    <Mail size={20} />
                  </ShareTile>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyWithDetails()}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-fill px-3 py-2 text-xs font-semibold text-ink hover:bg-fill-hover"
                  >
                    <FileText size={15} /> Copy details &amp; link
                  </button>
                  {activeImage && !imgFailed && (
                    <button
                      type="button"
                      onClick={() => void handleCopyPhoto()}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-fill px-3 py-2 text-xs font-semibold text-ink hover:bg-fill-hover"
                    >
                      <ImageIcon size={15} /> Copy photo
                    </button>
                  )}
                </div>
              </div>
            </Modal>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}

function ShareTile({
  label,
  children,
  href,
  onClick,
}: {
  label: string;
  children: React.ReactNode;
  href?: string;
  onClick?: () => void;
}) {
  const cls =
    'flex flex-col items-center justify-center gap-1.5 rounded-2xl p-2 text-center text-xs font-semibold text-ink transition-colors hover:bg-wash';
  if (href) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={cls} onClick={onClick}>
        <span className="grid size-10 place-items-center rounded-full bg-fill">{children}</span>
        <span className="truncate">{label}</span>
      </a>
    );
  }
  return (
    <button type="button" className={cls} onClick={onClick}>
      <span className="grid size-10 place-items-center rounded-full bg-fill">{children}</span>
      <span className="truncate">{label}</span>
    </button>
  );
}

const Dot = ({ color, letter }: { color: string; letter: string }) => (
  <span className="grid size-6 place-items-center rounded-full text-[11px] font-bold text-white" style={{ background: color }} aria-hidden>
    {letter}
  </span>
);
