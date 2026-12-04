import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, CircleArrowUp, Film, Lock, Trash2, X } from 'lucide-react';
import { useLibrary } from '@/context/LibraryContext';
import { useOwner } from '@/context/OwnerContext';
import { useQuery } from '@/hooks';
import { api, ApiRequestError, mediaUrl } from '@/services/api';
import { queryCache } from '@/services/queryCache';
import type { Project, ProjectInput } from '@/types';
import { cn, readImageFile, shrinkImage } from '@/utils';
import { readLocal, removeLocal, writeLocal } from '@/utils/storage';
import { IconButton } from './Button';
import { FieldShell, TextArea, TextField, inputClass } from './Field';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const VIDEO_TYPES = ['video/mp4', 'video/webm'];
const ALL_TYPES = [...IMAGE_TYPES, ...VIDEO_TYPES];
const MAX_IMAGE_MB = 10;
const MAX_VIDEO_MB = 25;

type PickedImage = { kind: 'image'; file: File; previewUrl: string; color: string };
type PickedVideo = {
  kind: 'video';
  file: File;
  previewUrl: string;
  posterFile: File;
  posterPreviewUrl: string;
  color: string;
  width: number;
  height: number;
  duration: number;
};
type Picked = PickedImage | PickedVideo;

const DRAFT_KEY = 'create-draft';
interface Draft {
  values: {
    title: string;
    description: string;
    price: string;
    websiteUrl: string;
    demoUrl: string;
    githubUrl: string;
    category: string;
    featured: boolean;
    isPrivate: boolean;
    boardId: string;
  };
  tags: string[];
}

type Errors = Partial<Record<keyof ProjectInput, string>> & { form?: string };

const withScheme = (v: string) => {
  const t = v.trim();
  return !t ? null : /^[a-z][a-z\d+.-]*:/i.test(t) ? t : `https://${t}`;
};

function readVideoFile(file: File): Promise<{
  previewUrl: string;
  posterFile: File;
  posterPreviewUrl: string;
  color: string;
  width: number;
  height: number;
  duration: number;
}> {
  return new Promise((resolve, reject) => {
    const previewUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    let settled = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    const cleanup = () => {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      video.onloadeddata = null;
      video.onseeked = null;
      video.onerror = null;
    };

    const captureFrame = () => {
      if (settled) return;
      settled = true;
      const w = video.videoWidth || 720;
      const h = video.videoHeight || 960;
      const duration = Number.isFinite(video.duration) ? Math.max(1, Math.round(video.duration)) : 1;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      let color = '#211922';
      if (ctx) {
        ctx.drawImage(video, 0, 0, w, h);
        const [r, g, b] = ctx.getImageData(Math.floor(w / 2), Math.floor(h / 2), 1, 1).data;
        color = `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      }
      canvas.toBlob(
        (blob) => {
          cleanup();
          if (!blob) {
            URL.revokeObjectURL(previewUrl);
            reject(new Error('Could not extract video thumbnail'));
            return;
          }
          const posterFile = new File([blob], 'poster.jpg', { type: 'image/jpeg' });
          const posterPreviewUrl = URL.createObjectURL(posterFile);
          resolve({ previewUrl, posterFile, posterPreviewUrl, color, width: w, height: h, duration });
        },
        'image/jpeg',
        0.88,
      );
    };

    video.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      URL.revokeObjectURL(previewUrl);
      reject(new Error('That file is not a playable MP4 or WebM video'));
    };

    video.onloadeddata = () => {
      if (video.duration > 0.15 && Number.isFinite(video.duration)) {
        video.onseeked = captureFrame;
        fallbackTimer = setTimeout(captureFrame, 1200);
        try {
          video.currentTime = Math.min(0.4, video.duration * 0.15);
        } catch {
          captureFrame();
        }
      } else {
        captureFrame();
      }
    };
    video.src = previewUrl;
  });
}

interface Props {
  project?: Project;
  onSaved: (project: Project) => void;
  renderActions: (state: { busy: boolean }) => ReactNode;
  stacked?: boolean;
}

export function ProjectForm({ project, onSaved, renderActions, stacked }: Props) {
  const categories = useQuery('categories', api.categories);
  const { boards } = useLibrary();
  const { isOwner } = useOwner();
  const [draft] = useState(() => (project ? null : readLocal<Draft | null>(DRAFT_KEY, null)));
  const [values, setValues] = useState<Draft['values']>(
    draft?.values ?? {
      title: project?.title ?? '',
      description: project?.description ?? '',
      price: project?.price ?? '',
      websiteUrl: project?.websiteUrl ?? '',
      demoUrl: project?.demoUrl ?? '',
      githubUrl: project?.githubUrl ?? '',
      category: project?.category ?? '',
      featured: project?.featured ?? false,
      isPrivate: project?.isPrivate ?? false,
      boardId: '',
    },
  );
  const [tags, setTags] = useState(draft?.tags ?? project?.tags ?? []);
  const [tagText, setTagText] = useState('');
  const [picked, setPicked] = useState<Picked | null>(null);
  const [existingImage, setExistingImage] = useState(project?.image ?? null);
  const [existingVideo, setExistingVideo] = useState(project?.video ?? null);
  const [mediaType, setMediaType] = useState<'image' | 'video'>(project?.mediaType ?? 'image');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      if (picked) {
        URL.revokeObjectURL(picked.previewUrl);
        if (picked.kind === 'video') URL.revokeObjectURL(picked.posterPreviewUrl);
      }
    },
    [picked],
  );

  useEffect(() => {
    if (project) return;
    const { featured, isPrivate, ...text } = values;
    const blank = !featured && !isPrivate && !tags.length && Object.values(text).every((v) => !v);
    if (blank) removeLocal(DRAFT_KEY);
    else writeLocal(DRAFT_KEY, { values, tags } satisfies Draft);
  }, [project, values, tags]);

  const set = (key: keyof typeof values) => (e: { target: { value: string } }) => {
    setValues((v) => ({ ...v, [key]: e.target.value }));
    setErrors((x) => ({ ...x, [key]: undefined }));
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    if (IMAGE_TYPES.includes(file.type)) {
      if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
        return setErrors((x) => ({ ...x, image: `Images can be at most ${MAX_IMAGE_MB} MB` }));
      }
      try {
        const { previewUrl, color } = await readImageFile(file);
        setPicked({ kind: 'image', file: await shrinkImage(file), previewUrl, color });
        setMediaType('image');
        setExistingVideo(null);
        setErrors((x) => ({ ...x, image: undefined, video: undefined }));
      } catch (e) {
        setErrors((x) => ({ ...x, image: (e as Error).message }));
      }
      return;
    }

    if (VIDEO_TYPES.includes(file.type)) {
      if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
        return setErrors((x) => ({ ...x, image: `Videos can be at most ${MAX_VIDEO_MB} MB` }));
      }
      try {
        const meta = await readVideoFile(file);
        setPicked({ kind: 'video', file, ...meta });
        setMediaType('video');
        setErrors((x) => ({ ...x, image: undefined, video: undefined }));
      } catch (e) {
        setErrors((x) => ({ ...x, image: (e as Error).message }));
      }
      return;
    }

    setErrors((x) => ({ ...x, image: 'Use JPEG, PNG, WebP, GIF, MP4, or WebM files' }));
  };

  const addTags = (raw: string) => {
    const fresh = raw.split(',').map((t) => t.trim()).filter(Boolean);
    const merged = [...tags];
    for (const t of fresh) if (!merged.some((m) => m.toLowerCase() === t.toLowerCase())) merged.push(t.slice(0, 30));
    setTags(merged.slice(0, 12));
    setTagText('');
    return merged.slice(0, 12);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const allTags = addTags(tagText);
    const problems: Errors = {};
    if (!picked && !existingImage) problems.image = 'Add an image or video';
    if (!values.title.trim()) problems.title = 'Title is required';
    if (!values.category) problems.category = 'Choose a category';
    if (Object.values(problems).some(Boolean)) return setErrors(problems);

    setBusy(true);
    setErrors({});
    setUploadProgress(picked ? 0 : null);

    try {
      let image = existingImage;
      let video = existingVideo ? { url: existingVideo.url, width: existingVideo.width, height: existingVideo.height, duration: existingVideo.duration } : null;

      if (picked?.kind === 'image') {
        const up = await api.upload(picked.file, (p) => setUploadProgress(p));
        image = { url: up.url, width: up.width, height: up.height, color: picked.color };
        video = null;
        setExistingImage(image);
        setExistingVideo(null);
        setPicked(null);
      } else if (picked?.kind === 'video') {
        const [posterUp, vidUp] = await Promise.all([
          api.upload(picked.posterFile),
          api.uploadVideo(picked.file, { duration: picked.duration, width: picked.width, height: picked.height }, (p) => setUploadProgress(p)),
        ]);
        image = { url: posterUp.url, width: posterUp.width, height: posterUp.height, color: picked.color };
        video = { url: vidUp.url, width: vidUp.width, height: vidUp.height, duration: vidUp.duration };
        setExistingImage(image);
        setExistingVideo({ ...vidUp, contentType: vidUp.contentType, sizeBytes: vidUp.size });
        setPicked(null);
      }

      const body: ProjectInput = {
        title: values.title.trim(),
        description: values.description.trim(),
        mediaType,
        image: image!,
        video: mediaType === 'video' ? video : null,
        category: values.category,
        tags: allTags,
        price: values.price.trim() || null,
        websiteUrl: withScheme(values.websiteUrl),
        demoUrl: withScheme(values.demoUrl),
        githubUrl: withScheme(values.githubUrl),
        featured: values.featured,
        isPrivate: values.isPrivate,
        boardId: !project && values.boardId ? values.boardId : undefined,
      };
      const saved = project ? await api.updateProject(project.id, body) : await api.createProject(body);
      if (!project) removeLocal(DRAFT_KEY);
      queryCache.invalidate();
      onSaved(saved);
    } catch (error) {
      const fields = error instanceof ApiRequestError ? (error.fields as Errors) : {};
      setErrors(Object.keys(fields).length ? fields : { form: (error as Error).message });
      setBusy(false);
    } finally {
      setUploadProgress(null);
    }
  };

  const previewImg = picked?.kind === 'image' ? picked.previewUrl : existingImage && mediaUrl(existingImage.url);
  const previewVid = picked?.kind === 'video' ? picked.previewUrl : existingVideo && mediaUrl(existingVideo.url);

  return (
    <form onSubmit={submit} noValidate>
      {renderActions({ busy })}
      <fieldset disabled={busy} className={cn('mx-auto flex w-full max-w-[900px] flex-col gap-8', stacked ? 'pt-6' : 'px-4 py-8 md:flex-row md:gap-14')}>
        <div className={cn('w-full shrink-0', stacked ? 'mx-auto max-w-72' : 'md:w-[375px]')}>
          <input
            ref={fileInput}
            type="file"
            accept={ALL_TYPES.join(',')}
            aria-label="Pin media (image or video)"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {previewVid ? (
            <div className="relative overflow-hidden rounded-[32px] bg-black">
              <video src={previewVid} controls playsInline muted className="block max-h-[520px] w-full object-contain" />
              <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold text-white">
                <Film size={12} /> Video
              </span>
              <div className="absolute top-3 right-3 flex gap-2">
                <button type="button" className="h-10 rounded-2xl bg-white/90 px-4 font-semibold hover:bg-white" onClick={() => fileInput.current?.click()}>
                  Change
                </button>
                <IconButton
                  label="Remove video"
                  tone="white"
                  className="size-10"
                  onClick={() => {
                    setPicked(null);
                    setExistingImage(null);
                    setExistingVideo(null);
                    setMediaType('image');
                  }}
                >
                  <Trash2 size={18} />
                </IconButton>
              </div>
            </div>
          ) : previewImg ? (
            <div className="relative overflow-hidden rounded-[32px] bg-fill">
              <img src={previewImg} alt="Pin preview" className="block w-full" />
              <div className="absolute top-3 right-3 flex gap-2">
                <button type="button" className="h-10 rounded-2xl bg-white/90 px-4 font-semibold hover:bg-white" onClick={() => fileInput.current?.click()}>
                  Change
                </button>
                <IconButton
                  label="Remove image"
                  tone="white"
                  className="size-10"
                  onClick={() => {
                    setPicked(null);
                    setExistingImage(null);
                  }}
                >
                  <Trash2 size={18} />
                </IconButton>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                void pick(e.dataTransfer.files[0]);
              }}
              className={cn(
                'flex w-full flex-col items-center rounded-[32px] border-2 border-dashed bg-fill p-6 text-center transition-colors hover:bg-fill-hover',
                stacked ? 'h-64' : 'h-[300px] md:h-[453px]',
                errors.image ? 'border-brand' : dragging ? 'border-[#0084ff] bg-fill-hover' : 'border-line',
              )}
            >
              <span className="my-auto flex flex-col items-center gap-3">
                <CircleArrowUp size={32} />
                <span>Choose an image or video,<br />or drag and drop it here</span>
              </span>
              <span className="text-sm text-muted text-pretty">
                Images (JPEG, PNG, WebP, GIF up to {MAX_IMAGE_MB} MB) or Videos (MP4, WebM up to {MAX_VIDEO_MB} MB)
              </span>
            </button>
          )}
          {uploadProgress !== null && (
            <div className="mt-3">
              <div className="mb-1 flex justify-between text-xs font-semibold text-muted">
                <span>Uploading media…</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-fill">
                <div className="h-full bg-brand transition-all" style={{ width: `${uploadProgress}%` }} />
              </div>
            </div>
          )}
          {errors.image && <p role="alert" className="mt-2 text-sm text-brand">{errors.image}</p>}
          {errors.video && <p role="alert" className="mt-2 text-sm text-brand">{errors.video}</p>}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-5">
          {errors.form && <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-3 text-brand-dark">{errors.form}</p>}
          <TextField label="Title" placeholder="Add a title" value={values.title} onChange={set('title')} error={errors.title} maxLength={100} />
          <TextArea label="Description" placeholder="Add a detailed description" rows={4} value={values.description} onChange={set('description')} error={errors.description} maxLength={2000} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Price (optional)" placeholder="e.g. ₹1,499 or $49" value={values.price} onChange={set('price')} error={errors.price} maxLength={40} />
            <TextField label="Link" placeholder="Add a destination link (optional)" inputMode="url" value={values.websiteUrl} onChange={set('websiteUrl')} error={errors.websiteUrl} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Live demo" placeholder="Optional demo URL" inputMode="url" value={values.demoUrl} onChange={set('demoUrl')} error={errors.demoUrl} />
            <TextField label="GitHub" placeholder="Optional repository URL" inputMode="url" value={values.githubUrl} onChange={set('githubUrl')} error={errors.githubUrl} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FieldShell label="Category" error={errors.category}>
              {(id, desc) => (
                <span className="relative block">
                  <select id={id} aria-describedby={desc} value={values.category} onChange={set('category')} className={cn(inputClass(errors.category), 'h-12 appearance-none pr-10', !values.category && 'text-[#62625b]')}>
                    <option value="" disabled>Choose a category</option>
                    {categories.data?.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
                  </select>
                  <ChevronDown size={20} className="pointer-events-none absolute top-3.5 right-3.5" />
                </span>
              )}
            </FieldShell>

            {!project && (
              <FieldShell label="Board (optional)">
                {(id) => (
                  <span className="relative block">
                    <select id={id} value={values.boardId} onChange={set('boardId')} className={cn(inputClass(), 'h-12 appearance-none pr-10')}>
                      <option value="">Profile (no board)</option>
                      {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                    <ChevronDown size={20} className="pointer-events-none absolute top-3.5 right-3.5" />
                  </span>
                )}
              </FieldShell>
            )}
          </div>

          <FieldShell label={`Tags (${tags.length}/12)`} error={errors.tags} hint="Press Enter or comma to add each tag">
            {(id, desc) => (
              <div className={cn(inputClass(errors.tags), 'flex min-h-12 flex-wrap items-center gap-2 px-3 py-2 focus-within:border-[#0084ff]')}>
                {tags.map((t) => (
                  <span key={t} className="flex items-center gap-1 rounded-full bg-fill py-1 pr-1 pl-3 text-sm font-semibold">
                    {t}
                    <button type="button" aria-label={`Remove ${t}`} className="grid size-6 place-items-center rounded-full hover:bg-line" onClick={() => setTags(tags.filter((x) => x !== t))}>
                      <X size={14} />
                    </button>
                  </span>
                ))}
                <input
                  id={id}
                  aria-describedby={desc}
                  value={tagText}
                  placeholder={tags.length ? '' : 'Fashion, Minimalist, Inspo'}
                  onChange={(e) => (e.target.value.includes(',') ? addTags(e.target.value) : setTagText(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (tagText.trim()) addTags(tagText);
                    }
                    if (e.key === 'Backspace' && !tagText) setTags(tags.slice(0, -1));
                  }}
                  onBlur={() => tagText.trim() && addTags(tagText)}
                  className="min-w-24 flex-1 bg-transparent py-1"
                />
              </div>
            )}
          </FieldShell>

          <button
            type="button"
            role="switch"
            aria-checked={values.isPrivate}
            onClick={() => setValues((v) => ({ ...v, isPrivate: !v.isPrivate }))}
            className="flex items-center justify-between gap-4 rounded-lg py-1 text-left"
          >
            <span className="flex items-center gap-2.5">
              <Lock size={18} className="text-muted" />
              <span>
                <span className="block font-semibold">Private Pin</span>
                <span className="text-sm text-muted">Only visible to you on your profile</span>
              </span>
            </span>
            <span className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors', values.isPrivate ? 'bg-ink' : 'bg-[#919191]')}>
              <span className={cn('absolute top-0.5 left-0.5 size-6 rounded-full bg-white transition-transform', values.isPrivate && 'translate-x-5')} />
            </span>
          </button>

          {isOwner && (
            <button
              type="button"
              role="switch"
              aria-checked={values.featured}
              onClick={() => setValues((v) => ({ ...v, featured: !v.featured }))}
              className="flex items-center justify-between gap-4 rounded-lg py-1 text-left"
            >
              <span>
                <span className="block font-semibold">Feature on Explore</span>
                <span className="text-sm text-muted">Show this pin in the featured row</span>
              </span>
              <span className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors', values.featured ? 'bg-ink' : 'bg-[#919191]')}>
                <span className={cn('absolute top-0.5 left-0.5 size-6 rounded-full bg-white transition-transform', values.featured && 'translate-x-5')} />
              </span>
            </button>
          )}
        </div>
      </fieldset>
    </form>
  );
}
