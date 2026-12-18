/** Shared class names, kept out of component files so React Fast Refresh keeps working. */

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md';

const base =
  'inline-flex items-center justify-center gap-1.5 rounded-full font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-teal disabled:cursor-not-allowed disabled:opacity-50';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-brand-navy text-white hover:bg-brand-navy-light',
  secondary: 'border border-[#c9dbe4] bg-white text-brand-navy hover:bg-brand-light-blue',
  danger: 'border border-red-200 bg-white text-red-700 hover:bg-red-50',
  ghost: 'text-brand-navy hover:bg-brand-light-blue',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-4 py-2 text-sm',
};

export function buttonClasses(variant: ButtonVariant = 'primary', size: ButtonSize = 'md'): string {
  return `${base} ${variants[variant]} ${sizes[size]}`;
}

export const cardClasses = 'rounded-2xl border border-[#dce8ee] bg-white';

export const eyebrowClasses = 'text-xs font-extrabold tracking-[0.12em] text-brand-teal uppercase';

export const inputClasses =
  'block w-full rounded-lg border border-[#c9dbe4] bg-white px-3 py-2 text-sm text-brand-navy placeholder:text-slate-400 focus:border-brand-teal focus:outline-2 focus:outline-brand-teal/30 aria-invalid:border-red-400';
