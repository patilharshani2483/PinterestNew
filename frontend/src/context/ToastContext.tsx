import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { mediaUrl } from '@/services/api';

interface Toast {
  id: number;
  text: string;
  subtitle?: string;
  image?: string;
  action?: { label: string; run: () => void };
}
type ShowToast = (text: string, options?: Omit<Toast, 'id' | 'text'>) => void;

const ToastContext = createContext<ShowToast>(() => undefined);
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  const show = useCallback<ShowToast>(
    (text, options) => {
      const id = nextId.current++;
      setToasts((all) => [...all.slice(-1), { id, text, ...options }]);
      setTimeout(() => dismiss(id), options?.action ? 5000 : 3200);
    },
    [dismiss],
  );
  return (
    <ToastContext.Provider value={useMemo(() => show, [show])}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-24 z-[80] flex flex-col items-center gap-2 md:bottom-8">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              className="pointer-events-auto flex min-h-14 max-w-sm items-center gap-3 rounded-2xl bg-ink py-2 pr-3 pl-4 text-white shadow-lg"
            >
              {t.image && <img src={mediaUrl(t.image)} alt="" className="-ml-1 size-10 rounded-lg object-cover" />}
              <div className="min-w-0 flex-1 pr-2">
                <span className="block text-[15px] leading-snug font-medium break-words">{t.text}</span>
                {t.subtitle && <span className="block truncate text-xs text-white/75">{t.subtitle}</span>}
              </div>
              {t.action && (
                <button
                  type="button"
                  className="rounded-full bg-white/20 px-4 py-2 text-sm font-semibold hover:bg-white/30"
                  onClick={() => {
                    t.action!.run();
                    dismiss(t.id);
                  }}
                >
                  {t.action.label}
                </button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}
