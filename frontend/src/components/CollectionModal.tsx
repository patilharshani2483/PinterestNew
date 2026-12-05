import { useRef, useState } from 'react';
import { Lock, Globe, X } from 'lucide-react';
import { useLibrary } from '@/context/LibraryContext';
import { useToast } from '@/context/ToastContext';
import { api, mediaUrl } from '@/services/api';
import type { Collection, Project } from '@/types';
import { cn } from '@/utils';
import { Button, IconButton } from './Button';
import { TextArea, TextField } from './Field';
import { Img } from './Img';
import { Modal } from './Modal';

interface Props {
  /** Board to edit/rename; omit to create one. */
  board?: Collection;
  /** Pin to put in the new board straight away. */
  project?: Project;
  onClose: () => void;
}

export function CollectionModal({ board, project, onClose }: Props) {
  const { createBoard, updateBoard } = useLibrary();
  const toast = useToast();
  const [name, setName] = useState(board?.name ?? '');
  const [description, setDescription] = useState(board?.description ?? '');
  const [isPrivate, setIsPrivate] = useState(Boolean(board?.isPrivate));
  const [coverUrl, setCoverUrl] = useState<string | null>(board?.coverUrl ?? null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const title = board ? 'Edit board' : 'Create board';

  const pickCover = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      const up = await api.upload(file);
      setCoverUrl(up.url);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    setBusy(true);
    try {
      if (board) {
        await updateBoard(board.id, { name: clean, description: description.trim(), isPrivate, coverUrl });
        toast(`Saved ${clean}`);
      } else {
        await createBoard({
          name: clean,
          description: description.trim(),
          isPrivate,
          projectIds: project ? [project.id] : [],
        });
        toast(project ? `Saved to ${clean}` : `${clean} created`, { image: project?.image.url });
      }
      onClose();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal label={title} onClose={onClose} className="max-h-[90dvh] overflow-y-auto">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-semibold">{title}</h2>
          <IconButton label="Close" onClick={onClose}><X /></IconButton>
        </div>

        <div className="flex items-start gap-4">
          {project && (
            <span className="relative size-20 shrink-0 overflow-hidden rounded-2xl">
              <Img image={project.image} alt="" cover sizes="80px" />
            </span>
          )}
          <div className="min-w-0 flex-1 space-y-3">
            <TextField
              label="Name"
              autoFocus
              placeholder='Like "Autumn Fashion" or "Wedding Ideas"'
              value={name}
              maxLength={50}
              error={error}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
            />
          </div>
        </div>

        <TextArea
          label="Description"
          rows={2}
          placeholder="What's this board about?"
          value={description}
          maxLength={300}
          onChange={(e) => setDescription(e.target.value)}
        />

        {board && (
          <div className="flex items-center gap-3">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="sr-only"
              onChange={(e) => {
                void pickCover(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            {coverUrl && (
              <img src={mediaUrl(coverUrl)} alt="Board cover" className="size-14 rounded-xl object-cover" />
            )}
            <Button onClick={() => fileRef.current?.click()} disabled={busy}>
              {coverUrl ? 'Change cover' : 'Add board cover'}
            </Button>
            {coverUrl && (
              <Button variant="ghost" onClick={() => setCoverUrl(null)}>
                Remove
              </Button>
            )}
          </div>
        )}

        <button
          type="button"
          role="switch"
          aria-checked={isPrivate}
          onClick={() => setIsPrivate((v) => !v)}
          className="flex items-center justify-between gap-4 rounded-2xl bg-wash px-4 py-3 text-left"
        >
          <span className="flex items-center gap-3">
            {isPrivate ? <Lock size={18} /> : <Globe size={18} />}
            <span>
              <span className="block font-semibold">Keep this board secret</span>
              <span className="text-xs text-muted">Only you can see private boards</span>
            </span>
          </span>
          <span className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors', isPrivate ? 'bg-ink' : 'bg-[#919191]')}>
            <span className={cn('absolute top-0.5 left-0.5 size-6 rounded-full bg-white transition-transform', isPrivate && 'translate-x-5')} />
          </span>
        </button>

        <div className="mt-2 flex justify-end gap-2">
          <Button size="lg" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="red" size="lg" disabled={!name.trim() || busy}>
            {board ? 'Save' : 'Create'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
