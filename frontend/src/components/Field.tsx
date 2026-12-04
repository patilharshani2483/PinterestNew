import { useId, type InputHTMLAttributes, type TextareaHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/utils';

export const inputClass = (error?: string) =>
  cn(
    'w-full rounded-2xl border bg-white px-4 text-base transition-colors placeholder:text-[#62625b] focus:border-[#0084ff] disabled:bg-fill disabled:text-muted',
    error ? 'border-brand' : 'border-outline hover:border-muted',
  );

interface ShellProps {
  label: string;
  error?: string;
  hint?: string;
  children: (id: string, describedBy: string | undefined) => ReactNode;
}

export function FieldShell({ label, error, hint, children }: ShellProps) {
  const id = useId();
  const note = error || hint;
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm">{label}</label>
      {children(id, note ? `${id}-note` : undefined)}
      {note && <p id={`${id}-note`} className={cn('mt-1.5 text-xs', error ? 'text-brand' : 'text-muted')}>{note}</p>}
    </div>
  );
}

interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: string;
}
export function TextField({ label, error, hint, className, ...rest }: TextFieldProps) {
  return (
    <FieldShell label={label} error={error} hint={hint}>
      {(id, desc) => <input id={id} aria-describedby={desc} aria-invalid={!!error} className={cn(inputClass(error), 'h-12', className)} {...rest} />}
    </FieldShell>
  );
}

interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  error?: string;
  hint?: string;
}
export function TextArea({ label, error, hint, className, ...rest }: TextAreaProps) {
  return (
    <FieldShell label={label} error={error} hint={hint}>
      {(id, desc) => <textarea id={id} aria-describedby={desc} aria-invalid={!!error} className={cn(inputClass(error), 'block resize-none py-3', className)} {...rest} />}
    </FieldShell>
  );
}
