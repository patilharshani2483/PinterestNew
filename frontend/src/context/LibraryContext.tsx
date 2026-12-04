import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocalState } from '@/hooks';
import { api } from '@/services/api';
import { queryCache } from '@/services/queryCache';
import type { Collection, Project } from '@/types';
import { useOwner } from './OwnerContext';
import { useToast } from './ToastContext';
import { useUI } from './UIContext';

interface Library {
  boards: Collection[];
  savedIds: string[];
  isSaved: (id: string) => boolean;
  boardsWith: (id: string) => Collection[];
  /** Board the Save button targets; null means saved without a board. */
  targetBoard: Collection | null;
  setTargetBoard: (id: string | null) => void;
  save: (project: Project, boardId?: string | null) => void;
  unsave: (project: Project) => void;
  removeFromBoard: (project: Project, boardId: string) => void;
  /** Drops a deleted project from local state. */
  forget: (id: string) => void;
  createBoard: (input: { name: string; description?: string; isPrivate?: boolean; projectIds?: string[] }) => Promise<Collection>;
  updateBoard: (id: string, patch: { name?: string; description?: string; isPrivate?: boolean; coverUrl?: string | null }) => Promise<Collection>;
  renameBoard: (id: string, name: string) => Promise<void>;
  deleteBoard: (id: string) => Promise<void>;
  hidden: string[];
  hide: (project: Project) => void;
  reload: () => Promise<void>;
}

const LibraryContext = createContext<Library>(null!);
export const useLibrary = () => useContext(LibraryContext);

const without = (ids: string[], id: string) => ids.filter((x) => x !== id);
const withFirst = (ids: string[], id: string) => [id, ...without(ids, id)];

export function LibraryProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated } = useOwner();
  const toast = useToast();
  const ui = useUI();
  const [boards, setBoardsState] = useState<Collection[]>([]);
  const boardsRef = useRef(boards);
  const [savedPinIds, setSavedPinIds] = useState<string[]>([]);
  const [hidden, setHidden] = useLocalState<string[]>('hidden', []);
  const [targetId, setTargetBoard] = useLocalState<string | null>('target-board', null);

  const setBoards = useCallback((next: Collection[]) => {
    boardsRef.current = next;
    setBoardsState(next);
  }, []);

  const reload = useCallback(async () => {
    if (!isAuthenticated || !user?.id) {
      setBoards([]);
      setSavedPinIds([]);
      return;
    }
    try {
      const [userBoards, userSaved] = await Promise.all([api.collections(user.id), api.savedPinIds()]);
      setBoards(userBoards);
      setSavedPinIds(userSaved);
    } catch {
      // ignore transient error
    }
  }, [isAuthenticated, user?.id, setBoards]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const requireAuth = useCallback(() => {
    if (isAuthenticated) return true;
    toast('Sign in to save Pins and create boards');
    ui.open({ type: 'auth', mode: 'login' });
    return false;
  }, [isAuthenticated, toast, ui]);

  /** Applies board edits at once, then persists them; a failed write rolls back to stored state. */
  const patchBoards = useCallback(
    async (edits: { id: string; projectIds: string[] }[]) => {
      if (!edits.length) return;
      const byId = new Map(edits.map((e) => [e.id, e.projectIds]));
      setBoards(boardsRef.current.map((b) => (byId.has(b.id) ? { ...b, projectIds: byId.get(b.id)! } : b)));
      try {
        for (const e of edits) await api.updateCollection(e.id, { projectIds: e.projectIds });
        queryCache.invalidate();
      } catch (error) {
        toast((error as Error).message);
        void reload();
      }
    },
    [reload, setBoards, toast],
  );

  const savedIds = useMemo(
    () => [...new Set([...savedPinIds, ...boards.flatMap((b) => b.projectIds)])],
    [savedPinIds, boards],
  );
  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);
  const isSaved = useCallback((id: string) => savedSet.has(id), [savedSet]);
  const boardsWith = useCallback((id: string) => boards.filter((b) => b.projectIds.includes(id)), [boards]);
  const targetBoard = boards.find((b) => b.id === targetId) ?? null;

  const save = useCallback(
    (project: Project, boardId: string | null = targetBoard?.id ?? null) => {
      if (!requireAuth()) return;
      const board = boardsRef.current.find((b) => b.id === boardId);
      setSavedPinIds((ids) => withFirst(ids, project.id));
      setTargetBoard(board?.id ?? null);
      if (board && !board.projectIds.includes(project.id)) {
        setBoards(boardsRef.current.map((b) => (b.id === board.id ? { ...b, projectIds: withFirst(b.projectIds, project.id) } : b)));
      }
      void api
        .savePin(project.id, board?.id ?? null)
        .then(() => queryCache.invalidate())
        .catch((error: Error) => {
          toast(error.message);
          void reload();
        });
      toast(`Saved to ${board?.name ?? 'your profile'}`, { image: project.image.url });
    },
    [requireAuth, targetBoard, setTargetBoard, setBoards, reload, toast],
  );

  const unsave = useCallback(
    (project: Project) => {
      if (!requireAuth()) return;
      const inBoards = boardsRef.current.filter((b) => b.projectIds.includes(project.id));
      setSavedPinIds((ids) => without(ids, project.id));
      if (inBoards.length) {
        const ids = new Set(inBoards.map((b) => b.id));
        setBoards(boardsRef.current.map((b) => (ids.has(b.id) ? { ...b, projectIds: without(b.projectIds, project.id) } : b)));
      }
      void api
        .unsavePin(project.id)
        .then(() => queryCache.invalidate())
        .catch((error: Error) => {
          toast(error.message);
          void reload();
        });
      toast('Removed from your saves', {
        image: project.image.url,
        action: {
          label: 'Undo',
          run: () => {
            save(project, inBoards[0]?.id ?? null);
          },
        },
      });
    },
    [requireAuth, setBoards, reload, toast, save],
  );

  const removeFromBoard = useCallback(
    (project: Project, boardId: string) => {
      if (!requireAuth()) return;
      const board = boardsRef.current.find((b) => b.id === boardId);
      if (!board) return;
      void patchBoards([{ id: boardId, projectIds: without(board.projectIds, project.id) }]);
      toast(`Removed from ${board.name}`, { image: project.image.url });
    },
    [requireAuth, patchBoards, toast],
  );

  const forget = useCallback(
    (id: string) => {
      setSavedPinIds((ids) => without(ids, id));
      void reload();
    },
    [reload],
  );

  const createBoard = useCallback(
    async (input: { name: string; description?: string; isPrivate?: boolean; projectIds?: string[] }) => {
      if (!isAuthenticated) throw new Error('Please sign in first');
      if (boardsRef.current.some((b) => b.name.toLowerCase() === input.name.toLowerCase())) {
        throw new Error('You already have a board with that name');
      }
      const board = await api.createCollection(input);
      setBoards([board, ...boardsRef.current]);
      if (input.projectIds?.length) {
        setSavedPinIds((ids) => [...new Set([...input.projectIds!, ...ids])]);
      }
      setTargetBoard(board.id);
      queryCache.invalidate();
      return board;
    },
    [isAuthenticated, setBoards, setTargetBoard],
  );

  const updateBoard = useCallback(
    async (id: string, patch: { name?: string; description?: string; isPrivate?: boolean; coverUrl?: string | null }) => {
      if (!isAuthenticated) throw new Error('Please sign in first');
      if (patch.name && boardsRef.current.some((b) => b.id !== id && b.name.toLowerCase() === patch.name!.toLowerCase())) {
        throw new Error('You already have a board with that name');
      }
      const updated = await api.updateCollection(id, patch);
      setBoards(boardsRef.current.map((b) => (b.id === id ? updated : b)));
      queryCache.invalidate();
      return updated;
    },
    [isAuthenticated, setBoards],
  );

  const renameBoard = useCallback(
    async (id: string, name: string) => {
      await updateBoard(id, { name });
    },
    [updateBoard],
  );

  /** The board goes away; pins stay in the saved list. */
  const deleteBoard = useCallback(
    async (id: string) => {
      if (!isAuthenticated) throw new Error('Please sign in first');
      await api.deleteCollection(id);
      setBoards(boardsRef.current.filter((b) => b.id !== id));
      queryCache.invalidate();
    },
    [isAuthenticated, setBoards],
  );

  const hide = useCallback(
    (project: Project) => {
      setHidden((ids) => [...without(ids, project.id), project.id]);
      toast("Pin hidden. You won't see it in feeds.", {
        action: { label: 'Undo', run: () => setHidden((ids) => without(ids, project.id)) },
      });
    },
    [setHidden, toast],
  );

  const value = useMemo<Library>(
    () => ({
      boards,
      savedIds,
      isSaved,
      boardsWith,
      targetBoard,
      setTargetBoard,
      save,
      unsave,
      removeFromBoard,
      forget,
      createBoard,
      updateBoard,
      renameBoard,
      deleteBoard,
      hidden,
      hide,
      reload,
    }),
    [
      boards,
      savedIds,
      isSaved,
      boardsWith,
      targetBoard,
      setTargetBoard,
      save,
      unsave,
      removeFromBoard,
      forget,
      createBoard,
      updateBoard,
      renameBoard,
      deleteBoard,
      hidden,
      hide,
      reload,
    ],
  );
  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}
