import { useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import { useLibrary } from '@/context/LibraryContext';
import { useToast } from '@/context/ToastContext';
import { useUI, type Dialog } from '@/context/UIContext';
import type { PinState } from '@/hooks';
import { api } from '@/services/api';
import { queryCache } from '@/services/queryCache';
import { ForgotPasswordForm, LoginForm, RegisterForm } from './AuthForms';
import { IconButton } from './Button';
import { CollectionModal } from './CollectionModal';
import { ConfirmModal } from './ConfirmModal';
import { CreateProjectModal } from './CreateProjectModal';
import { EditProfileModal } from './EditProfileModal';
import { Modal } from './Modal';
import { ReportModal } from './ReportModal';
import { SignInForm } from './SignInForm';

export function Dialogs() {
  const { dialog, close } = useUI();
  return <AnimatePresence>{dialog && <Active key={dialog.type} dialog={dialog} close={close} />}</AnimatePresence>;
}

function AuthModal({ initialMode = 'login', redirectTo, close }: { initialMode?: 'login' | 'register' | 'forgot'; redirectTo?: string; close: () => void }) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);
  const navigate = useNavigate();
  const done = () => {
    close();
    if (redirectTo) navigate(redirectTo);
  };
  return (
    <Modal label={mode === 'register' ? 'Sign up' : mode === 'forgot' ? 'Reset password' : 'Log in'} onClose={close} className="max-h-[90dvh] max-w-[440px] overflow-y-auto">
      <div className="flex justify-end">
        <IconButton label="Close" size="sm" onClick={close}><X size={20} /></IconButton>
      </div>
      {mode === 'login' && <LoginForm onSuccess={done} onSwitchMode={(m) => setMode(m)} />}
      {mode === 'register' && <RegisterForm onSuccess={done} onSwitchMode={() => setMode('login')} />}
      {mode === 'forgot' && <ForgotPasswordForm onSwitchLogin={() => setMode('login')} />}
    </Modal>
  );
}

function Active({ dialog, close }: { dialog: Dialog; close: () => void }) {
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const { deleteBoard, forget } = useLibrary();

  switch (dialog.type) {
    case 'owner':
      return (
        <Modal label="Log in as owner" onClose={close}>
          <h2 className="mb-2 text-2xl font-semibold">Log in as owner</h2>
          <p className="mb-5 text-muted">Sign in to manage Pins, profile, and messages.</p>
          <SignInForm onDone={close} />
        </Modal>
      );
    case 'auth':
      return <AuthModal initialMode={dialog.mode} redirectTo={dialog.redirectTo} close={close} />;
    case 'create-project':
      return <CreateProjectModal boardId={dialog.boardId} onClose={close} />;
    case 'edit-project':
      return <CreateProjectModal project={dialog.project} onClose={close} />;
    case 'delete-project':
      return (
        <ConfirmModal
          title="Delete this Pin?"
          text={`"${dialog.project.title}" will be removed from your profile and every board. This can't be undone.`}
          confirmLabel="Delete"
          onClose={close}
          onConfirm={async () => {
            await api.deleteProject(dialog.project.id);
            close();
            if (location.pathname === `/pin/${dialog.project.id}`) {
              const depth = (location.state as PinState | null)?.depth;
              if (depth) navigate(-depth);
              else navigate('/', { replace: true });
            }
            forget(dialog.project.id);
            queryCache.invalidate();
            toast('Pin deleted');
          }}
        />
      );
    case 'edit-profile':
      return <EditProfileModal onClose={close} />;
    case 'create-board':
      return <CollectionModal project={dialog.project} onClose={close} />;
    case 'rename-board':
    case 'edit-board':
      return <CollectionModal board={dialog.board} onClose={close} />;
    case 'delete-board':
      return (
        <ConfirmModal
          title={`Delete ${dialog.board.name}?`}
          text="The board goes away. Pins inside it stay in your saves."
          confirmLabel="Delete"
          onClose={close}
          onConfirm={async () => {
            await deleteBoard(dialog.board.id);
            close();
            if (location.pathname === `/board/${dialog.board.id}`) navigate('/saved', { replace: true });
            toast('Board deleted');
          }}
        />
      );
    case 'report':
      return <ReportModal projectId={dialog.projectId} commentId={dialog.commentId} title={dialog.title} onClose={close} />;
  }
}
