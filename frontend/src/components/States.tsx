import type { ReactNode } from 'react';
import { Button } from './Button';

export function Spinner() {
  return (
    <div role="status" aria-label="Loading" className="mx-auto my-8 grid size-10 animate-spin grid-cols-2 place-items-center gap-1 rounded-full bg-muted p-2.5">
      {[0, 1, 2, 3].map((i) => <span key={i} className="size-1.5 rounded-full bg-white" />)}
    </div>
  );
}

export function EmptyState({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-6 py-20 text-center">
      <h2 className="text-xl font-semibold text-balance">{title}</h2>
      {text && <p className="mt-2 text-muted text-pretty">{text}</p>}
      {children && <div className="mt-6 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: Error; onRetry: () => void }) {
  return (
    <EmptyState title="We couldn't load this" text={error.message}>
      <Button variant="red" onClick={onRetry}>Try again</Button>
    </EmptyState>
  );
}
