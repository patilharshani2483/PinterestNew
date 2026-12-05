import { useRef, useState } from 'react';
import { ImagePlus, Lock, Plus, Trash2, X } from 'lucide-react';
import { useOwner } from '@/context/OwnerContext';
import { useToast } from '@/context/ToastContext';
import { useProfile } from '@/hooks/useProfile';
import { api, ApiRequestError, mediaUrl } from '@/services/api';
import { queryCache } from '@/services/queryCache';
import type { Profile } from '@/types';
import { cn, shrinkImage } from '@/utils';
import { Avatar } from './Avatar';
import { Button, IconButton } from './Button';
import { TextArea, TextField } from './Field';
import { Modal } from './Modal';

export function EditProfileModal({ onClose }: { onClose: () => void }) {
  const { data } = useProfile();
  return (
    <Modal label="Edit profile" onClose={onClose} className="max-w-[600px] overflow-hidden p-0 sm:p-0">
      {data && <Form profile={data} onClose={onClose} />}
    </Modal>
  );
}

const withScheme = (v: string) => {
  const t = v.trim();
  return !t ? '' : /^[a-z][a-z\d+.-]*:/i.test(t) ? t : `https://${t}`;
};

function Form({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const toast = useToast();
  const { refreshAuth } = useOwner();
  const [values, setValues] = useState({
    ...profile,
    website: profile.website ?? '',
    coverUrl: profile.coverUrl ?? null,
    requireFollowApproval: Boolean(profile.requireFollowApproval),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const avatarInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const set = (key: 'name' | 'username' | 'bio' | 'website') => (e: { target: { value: string } }) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));
  const setSocial = (i: number, key: 'label' | 'url', value: string) =>
    setValues((v) => ({ ...v, socials: v.socials.map((s, n) => (n === i ? { ...s, [key]: value } : s)) }));

  const uploadPic = async (f: File | undefined, field: 'avatarUrl' | 'coverUrl') => {
    if (!f) return;
    setBusy(true);
    try {
      const prepared = field === 'avatarUrl' ? await shrinkImage(f, 240, 0.78) : await shrinkImage(f, 1000, 0.8);
      const { url } = await api.upload(prepared);
      setValues((v) => ({ ...v, [field]: url }));
      setErrors({});
    } catch (e) {
      setErrors({ [field]: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { name, username, bio, avatarUrl, coverUrl, website, requireFollowApproval } = values;
      const socials = values.socials
        .map((s) => ({ label: s.label.trim(), url: withScheme(s.url) }))
        .filter((s) => s.label || s.url);
      await api.updateProfile({
        name: name.trim(),
        username: username.trim(),
        bio: bio.trim(),
        avatarUrl,
        coverUrl,
        website: withScheme(website) || null,
        socials,
        requireFollowApproval,
      });
      queryCache.invalidate();
      await refreshAuth();
      toast('Profile saved');
      onClose();
    } catch (err) {
      const fields = err instanceof ApiRequestError ? err.fields : {};
      setErrors(Object.keys(fields).length ? fields : { form: (err as Error).message });
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex max-h-[88vh] flex-col">
      <div className="flex items-center justify-between border-b border-line px-6 py-4 sm:px-8">
        <div>
          <h2 className="text-xl font-bold sm:text-2xl">Edit profile</h2>
          <p className="text-xs text-muted">Customize your public profile and social links</p>
        </div>
        <IconButton label="Close" onClick={onClose}><X /></IconButton>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 sm:px-8">
        {errors.form && (
          <p role="alert" className="rounded-2xl bg-brand/10 px-4 py-3 text-sm font-medium text-brand-dark">
            {errors.form}
          </p>
        )}

        <section className="space-y-3">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">Banner image</p>
          <div className="relative aspect-[16/5] min-h-[120px] w-full overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-[#f3f3ef] via-[#e9e8e3] to-[#dedcd6]">
            {values.coverUrl ? (
              <img src={mediaUrl(values.coverUrl)} alt="Profile banner" className="size-full object-cover object-center" />
            ) : (
              <div className="grid size-full place-items-center text-xs font-medium text-muted">
                Recommended: wide landscape banner
              </div>
            )}
            <input
              ref={coverInput}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              aria-label="Banner image"
              className="sr-only"
              onChange={(e) => {
                void uploadPic(e.target.files?.[0], 'coverUrl');
                e.target.value = '';
              }}
            />
            <div className="absolute right-3 bottom-3 z-10 flex flex-wrap gap-2">
              <Button size="md" variant="white" onClick={() => coverInput.current?.click()} disabled={busy}>
                <ImagePlus size={16} /> {values.coverUrl ? 'Change banner' : 'Add banner'}
              </Button>
              {values.coverUrl && (
                <Button size="md" variant="white" onClick={() => setValues((v) => ({ ...v, coverUrl: null }))} disabled={busy}>
                  Remove
                </Button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-wash/60 p-3.5">
            <div className="flex min-w-0 items-center gap-3.5">
              <Avatar profile={values} size={72} />
              <div className="min-w-0">
                <p className="font-semibold text-ink">Profile photo</p>
                <p className="text-xs text-muted">Shown on your profile, Pins, and comments</p>
              </div>
            </div>
            <input
              ref={avatarInput}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              aria-label="Profile photo"
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                void uploadPic(e.target.files?.[0], 'avatarUrl');
                e.target.value = '';
              }}
            />
            <div className="flex shrink-0 items-center gap-2">
              <Button size="md" variant="dark" onClick={() => avatarInput.current?.click()} disabled={busy}>
                Change photo
              </Button>
              {values.avatarUrl && (
                <Button size="md" variant="gray" onClick={() => setValues((v) => ({ ...v, avatarUrl: null }))} disabled={busy}>
                  Remove
                </Button>
              )}
            </div>
          </div>
          {(errors.coverUrl || errors.avatarUrl) && (
            <p className="text-sm text-brand">{errors.coverUrl || errors.avatarUrl}</p>
          )}
        </section>

        <section className="space-y-4">
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">Basic info</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Name" value={values.name} onChange={set('name')} error={errors.name} maxLength={60} />
            <TextField label="Username" value={values.username} onChange={set('username')} error={errors.username} maxLength={30} />
          </div>
          <TextArea label="Bio" placeholder="Tell people a bit about yourself" rows={3} value={values.bio} onChange={set('bio')} error={errors.bio} maxLength={500} />
          <TextField label="Website" placeholder="https://your-site.com" inputMode="url" value={values.website} onChange={set('website')} error={errors.website} />
        </section>

        <section>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-semibold tracking-wide text-muted uppercase">Social links (GitHub, LinkedIn, etc.)</p>
            {values.socials.length < 8 && (
              <Button size="md" variant="ghost" onClick={() => setValues((v) => ({ ...v, socials: [...v.socials, { label: '', url: '' }] }))}>
                <Plus size={16} /> Add link
              </Button>
            )}
          </div>
          <div className="space-y-2.5">
            {values.socials.length === 0 && (
              <p className="rounded-2xl bg-wash px-4 py-3 text-sm text-muted">
                No social links yet. Add your GitHub, portfolio, or social profile links here.
              </p>
            )}
            {values.socials.map((s, i) => (
              <div key={i} className="grid grid-cols-1 items-center gap-2 rounded-2xl bg-wash/80 p-2.5 sm:grid-cols-[140px_1fr_auto] [&>div]:min-w-0 [&_label]:sr-only">
                <div><TextField label={`Social ${i + 1} name`} placeholder="GitHub" value={s.label} maxLength={30} onChange={(e) => setSocial(i, 'label', e.target.value)} /></div>
                <div><TextField label={`Social ${i + 1} link`} placeholder="https://github.com/..." value={s.url} onChange={(e) => setSocial(i, 'url', e.target.value)} /></div>
                <div className="flex justify-end">
                  <IconButton label={`Remove social ${i + 1}`} size="sm" onClick={() => setValues((v) => ({ ...v, socials: v.socials.filter((_, n) => n !== i) }))}><Trash2 size={18} /></IconButton>
                </div>
              </div>
            ))}
          </div>
          {errors.socials && <p className="mt-2 text-sm text-brand">{errors.socials}</p>}
        </section>

        <section>
          <button
            type="button"
            role="switch"
            aria-checked={values.requireFollowApproval}
            onClick={() => setValues((v) => ({ ...v, requireFollowApproval: !v.requireFollowApproval }))}
            className="flex w-full items-center justify-between gap-4 rounded-2xl border border-line bg-wash/70 px-4 py-3.5 text-left transition-colors hover:bg-wash"
          >
            <span className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white text-ink shadow-xs">
                <Lock size={17} />
              </span>
              <span>
                <span className="block text-sm font-semibold">Require follow approval</span>
                <span className="block text-xs text-muted">Review and accept or decline new follow requests</span>
              </span>
            </span>
            <span className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors', values.requireFollowApproval ? 'bg-ink' : 'bg-[#919191]')}>
              <span className={cn('absolute top-0.5 left-0.5 size-6 rounded-full bg-white transition-transform', values.requireFollowApproval && 'translate-x-5')} />
            </span>
          </button>
        </section>
      </div>

      <div className="flex justify-end gap-2 border-t border-line bg-white px-6 py-4 sm:px-8">
        <Button size="lg" onClick={onClose}>Cancel</Button>
        <Button type="submit" size="lg" variant="red" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
      </div>
    </form>
  );
}
