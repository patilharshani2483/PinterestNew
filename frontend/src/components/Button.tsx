import type { ButtonHTMLAttributes, Ref } from 'react';
import { cn } from '@/utils';

type Variant = 'red' | 'gray' | 'dark' | 'white' | 'ghost';
const variants: Record<Variant, string> = {
  red: 'bg-brand text-white hover:bg-brand-dark',
  gray: 'bg-fill text-ink hover:bg-fill-hover',
  dark: 'bg-ink text-white hover:bg-black/80',
  white: 'bg-white text-ink hover:bg-wash',
  ghost: 'text-ink hover:bg-wash',
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'md' | 'lg';
  ref?: Ref<HTMLButtonElement>;
}

export const buttonClass = (variant: Variant = 'gray', size: 'md' | 'lg' = 'md') =>
  cn(
    'inline-flex items-center justify-center gap-2 rounded-2xl font-semibold whitespace-nowrap transition-[background-color,transform] active:scale-[0.97] disabled:bg-fill disabled:text-outline',
    size === 'md' ? 'h-10 px-4 text-[15px]' : 'h-12 px-5 text-base',
    variants[variant],
  );

export function Button({ variant = 'gray', size = 'md', className, type = 'button', ...rest }: Props) {
  return <button type={type} className={cn(buttonClass(variant, size), className)} {...rest} />;
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  size?: 'sm' | 'md';
  tone?: 'plain' | 'white' | 'dark';
  ref?: Ref<HTMLButtonElement>;
}

export function IconButton({ label, size = 'md', tone = 'plain', className, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'grid shrink-0 place-items-center transition-[background-color,transform] active:scale-90',
        size === 'sm' ? 'size-8 rounded-xl' : 'size-12 rounded-2xl',
        tone === 'plain' && 'hover:bg-wash aria-expanded:bg-ink aria-expanded:text-white',
        tone === 'white' && 'bg-white/90 text-ink hover:bg-white',
        tone === 'dark' && 'bg-ink text-white hover:bg-black/80',
        className,
      )}
      {...rest}
    />
  );
}
