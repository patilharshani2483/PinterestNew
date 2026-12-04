import { useRef, useState } from 'react';
import { ImagePlus, Lock, Plus, Trash2, X } from 'lucide-react';
import { useOwner } from '@/context/OwnerContext';
import { useToast } from '@/context/ToastContext';
import { useProfile } from '@/hooks/useProfile';
import { api, ApiRequestError, mediaUrl } from '@/services/api';
import { queryCache } from '@/services/queryCache';
import type { Profile } from '@/types';
import { cn } from '@/utils';
import { Avatar } from './Avatar';
import { Button, IconButton } from './Button';
import { TextArea, TextField } from './Field';
import { Modal } from './Modal';

export function EditProfileModal({ onClose }: { onClose: () => void }) {
  const { data } = useProfile();
  return (
    <Modal label="Edit profile" onClose={onClose} className="max-w-[560px]">
      {data && <Form profile={data} onClose={onClose} />}
    </Modal>
  );
}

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
      const { url } = await api.upload(f);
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
      const socials = values.socials.filter((s) => s.label.trim() || s.url.trim());
      await api.updateProfile({ name, username, bio, avatarUrl, coverUrl, website: website || null, socials, requireFollowApproval });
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
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-semibold">Edit profile</h2>
        <IconButton label="Close" onClick={onClose}><X /></IconButton>
      </div>
      {errors.form && <p role="alert" className="text-brand">{errors.form}</p>}

      <div>
        <p className="mb-2 text-sm">Cover image</p>
        <div className="relative h-28 overflow-hidden rounded-2xl bg-fill">
          {values.coverUrl && <img src={mediaUrl(values.coverUrl)} alt="Profile cover" className="size-full object-cover" />}
          <input
            ref={coverInput}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            aria-label="Cover image"
            className="sr-only"
            onChange={(e) => {
              void uploadPic(e.target.files?.[0], 'coverUrl');
              e.target.value = '';
            }}
          />
          <div className="absolute right-2 bottom-2 flex gap-2">
            <Button size="md" variant="white" onClick={() => coverInput.current?.click()} disabled={busy}>
              <ImagePlus size={16} /> {values.coverUrl ? 'Change cover' : 'Add cover'}
            </Button>
            {values.coverUrl && (
              <Button size="md" variant="white" onClick={() => setValues((v) => ({ ...v, coverUrl: null }))}>
                Remove
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-4">
        <Avatar profile={values} size={80} />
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
        <Button onClick={() => avatarInput.current?.click()} disabled={busy}>Change photo</Button>
        {values.avatarUrl && <Button variant="ghost" onClick={() => setValues((v) => ({ ...v, avatarUrl: null }))}>Remove</Button>}
      </div>
      {errors.avatarUrl && <p className="text-sm text-brand">{errors.avatarUrl}</p>}

      <TextField label="Name" value={values.name} onChange={set('name')} error={errors.name} maxLength={60} />
      <TextField label="Username" value={values.username} onChange={set('username')} error={errors.username} maxLength={30} />
      <TextArea label="Bio" rows={3} value={values.bio} onChange={set('bio')} error={errors.bio} maxLength={500} />
      <TextField label="Website" placeholder="https://" value={values.website} onChange={set('website')} error={errors.website} />
      <div>
        <p className="mb-2 text-sm">Social links</p>
        {values.socials.map((s, i) => (
          <div key={i} className="mb-2 flex items-center gap-2 [&>div]:min-w-0 [&_label]:sr-only">
            <div className="w-1/3"><TextField label={`Social ${i + 1} name`} placeholder="GitHub" value={s.label} maxLength={30} onChange={(e) => setSocial(i, 'label', e.target.value)} /></div>
            <div className="flex-1"><TextField label={`Social ${i + 1} link`} placeholder="https://" value={s.url} onChange={(e) => setSocial(i, 'url', e.target.value)} /></div>
            <IconButton label={`Remove social ${i + 1}`} size="sm" onClick={() => setValues((v) => ({ ...v, socials: v.socials.filter((_, n) => n !== i) }))}><Trash2 size={18} /></IconButton>
          </div>
        ))}
        {errors.socials && <p className="mb-2 text-sm text-brand">{errors.socials}</p>}
        {values.socials.length < 8 && (
          <Button variant="ghost" onClick={() => setValues((v) => ({ ...v, socials: [...v.socials, { label: '', url: '' }] }))}><Plus size={18} /> Add link</Button>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={values.requireFollowApproval}
        onClick={() => setValues((v) => ({ ...v, requireFollowApproval: !v.requireFollowApproval }))}
        className="flex items-center justify-between gap-4 rounded-2xl bg-wash px-4 py-3 text-left"
      >
        <span className="flex items-center gap-2.5">
          <Lock size={18} className="text-muted" />
          <span>
            <span className="block font-semibold">Require follow approval</span>
            <span className="text-xs text-muted">Review and accept or decline new follow requests</span>
          </span>
        </span>
        <span className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors', values.requireFollowApproval ? 'bg-ink' : 'bg-[#919191]')}>
          <span className={cn('absolute top-0.5 left-0.5 size-6 rounded-full bg-white transition-transform', values.requireFollowApproval && 'translate-x-5')} />
        </span>
      </button>
      <div className="flex justify-end gap-2">
        <Button size="lg" onClick={onClose}>Cancel</Button>
        <Button type="submit" size="lg" variant="red" disabled={busy}>Save</Button>
      </div>
    </form>
  );
}
