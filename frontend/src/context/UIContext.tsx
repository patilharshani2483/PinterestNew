import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Collection, Project } from '@/types';

/** Dialogs that can be opened from anywhere in the app. */
export type Dialog =
  | { type: 'owner' }
  | { type: 'auth'; mode?: 'login' | 'register' | 'forgot'; redirectTo?: string }
  | { type: 'create-project'; boardId?: string }
  | { type: 'edit-project'; project: Project }
  | { type: 'delete-project'; project: Project }
  | { type: 'edit-profile' }
  | { type: 'create-board'; project?: Project }
  | { type: 'rename-board'; board: Collection }
  | { type: 'edit-board'; board: Collection }
  | { type: 'delete-board'; board: Collection }
  | { type: 'report'; projectId?: string; commentId?: string; title?: string };

interface UI {
  dialog: Dialog | null;
  open: (dialog: Dialog) => void;
  close: () => void;
}
const UIContext = createContext<UI>(null!);
export const useUI = () => useContext(UIContext);

export function UIProvider({ children }: { children: ReactNode }) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const close = useCallback(() => setDialog(null), []);
  return <UIContext.Provider value={useMemo(() => ({ dialog, open: setDialog, close }), [dialog, close])}>{children}</UIContext.Provider>;
}
