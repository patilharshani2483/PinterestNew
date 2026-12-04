import { useState } from 'react';
import { X } from 'lucide-react';
import { useToast } from '@/context/ToastContext';
import { api } from '@/services/api';
import { cn } from '@/utils';
import { Button, IconButton } from './Button';
import { TextArea } from './Field';
import { Modal } from './Modal';

const REASONS = [
  'Spam or misleading',
  'Inappropriate or explicit content',
  'Harassment or hate speech',
  'Intellectual property / copyright',
  'Self-harm or dangerous activity',
  'Other',
];

export function ReportModal({
  projectId,
  commentId,
  title,
  onClose,
}: {
  projectId?: string;
  commentId?: string;
  title?: string;
  onClose: () => void;
}) {
  const toast = useToast();
  const [reason, setReason] = useState(REASONS[0]);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.reportContent({ projectId, commentId, reason, details: details.trim() });
      toast('Report submitted. Thank you for helping keep the community safe.');
      onClose();
    } catch (err) {
      toast((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal label="Report content" onClose={onClose} className="max-w-[460px]">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-semibold">Report Pin</h2>
          <IconButton label="Close" onClick={onClose}><X /></IconButton>
        </div>
        {title && <p className="text-sm text-muted">Reporting “{title}”</p>}
        <div className="space-y-2">
          {REASONS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setReason(r)}
              className={cn(
                'flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left text-sm font-semibold transition-colors',
                reason === r ? 'border-ink bg-wash' : 'border-line hover:bg-wash',
              )}
            >
              {r}
              <span className={cn('size-4 rounded-full border-2', reason === r ? 'border-brand bg-brand' : 'border-outline')} />
            </button>
          ))}
        </div>
        <TextArea
          label="Additional details (optional)"
          rows={3}
          placeholder="Tell us more..."
          value={details}
          maxLength={1000}
          onChange={(e) => setDetails(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button size="lg" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="red" size="lg" disabled={busy}>
            {busy ? 'Submitting…' : 'Submit report'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
