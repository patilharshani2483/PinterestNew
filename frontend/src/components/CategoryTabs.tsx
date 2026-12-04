import { motion } from 'framer-motion';
import { useId } from 'react';
import { cn } from '@/utils';

interface Props {
  tabs: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  label: string;
  className?: string;
}

/** Underlined, horizontally scrolling tabs. */
export function CategoryTabs({ tabs, value, onChange, label, className }: Props) {
  const id = useId();
  return (
    <div role="group" aria-label={label} className={cn('no-scrollbar flex gap-1 overflow-x-auto', className)}>
      {tabs.map((t) => {
        const active = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(t.value)}
            className="relative shrink-0 rounded-lg px-3 py-2.5 font-semibold whitespace-nowrap outline-offset-[-4px] hover:bg-wash"
          >
            {t.label}
            {active && <motion.span layoutId={`tab-${id}`} className="absolute inset-x-3 bottom-0.5 h-[3px] rounded-full bg-ink" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
          </button>
        );
      })}
    </div>
  );
}
