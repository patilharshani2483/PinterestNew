import { useNavigate } from 'react-router';
import { X } from 'lucide-react';
import { useToast } from '@/context/ToastContext';
import type { Project } from '@/types';
import { Button, IconButton } from './Button';
import { Modal } from './Modal';
import { ProjectForm } from './ProjectForm';

/** Creates a pin, or edits one when `project` is given. */
export function CreateProjectModal({ project, boardId, onClose }: { project?: Project; boardId?: string; onClose: () => void }) {
  const toast = useToast();
  const navigate = useNavigate();
  const title = project ? 'Edit Pin' : 'Create Pin';
  return (
    <Modal label={title} onClose={onClose} className="max-h-[90dvh] max-w-[640px] overflow-y-auto">
      <ProjectForm
        project={project}
        defaultBoardId={boardId}
        stacked
        onSaved={(saved) => {
          onClose();
          toast(project ? 'Changes saved' : 'Your Pin was published', {
            image: saved.image.url,
            action: project ? undefined : { label: 'View', run: () => navigate(`/pin/${saved.id}`) },
          });
        }}
        renderActions={({ busy }) => (
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-2xl font-semibold">{title}</h2>
            <span className="flex gap-2">
              <Button type="submit" variant="red" size="lg" disabled={busy}>{busy ? 'Saving…' : project ? 'Save' : 'Publish'}</Button>
              <IconButton label="Close" onClick={onClose}><X /></IconButton>
            </span>
          </div>
        )}
      />
    </Modal>
  );
}
