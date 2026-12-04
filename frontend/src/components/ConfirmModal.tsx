import { useState } from 'react';
import { Button } from './Button';
import { Modal } from './Modal';

interface Props {
  title: string;
  text: string;
  confirmLabel: string;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}

export function ConfirmModal({ title, text, confirmLabel, onConfirm, onClose }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Modal label={title} onClose={onClose} className="max-w-[420px] text-center">
      <h2 className="text-2xl font-semibold text-balance">{title}</h2>
      <p className="mt-3 text-muted text-pretty">{text}</p>
      {error && <p role="alert" className="mt-3 text-sm text-brand">{error}</p>}
      <div className="mt-6 flex justify-center gap-2">
        <Button size="lg" onClick={onClose}>Cancel</Button>
        <Button size="lg" variant="red" disabled={busy} onClick={() => void confirm()}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}
