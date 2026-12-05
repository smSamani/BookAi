import React from 'react';
import type { StatusTone } from '../api/client';

/**
 * Shared UI primitives. Every component here consumes SEMANTIC design tokens
 * (see DESIGN.md) — never raw hex or Tailwind palette colors. New screens
 * should compose these rather than re-styling from scratch.
 */

// --------------------------------------------------------------------------
// Button
// --------------------------------------------------------------------------
type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost';
type ButtonSize = 'sm' | 'md' | 'lg';

const buttonBase =
  'inline-flex items-center justify-center gap-2 rounded-md font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed',
  secondary: 'bg-secondary text-on-secondary hover:bg-neutral-800',
  outline: 'border border-outline-variant text-on-surface hover:border-primary hover:text-primary-text bg-surface',
  ghost: 'text-on-surface-variant hover:bg-surface-container-high',
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-sm',
  md: 'h-11 px-5 text-sm',
  lg: 'h-14 px-6 text-base',
};

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }
> = ({ variant = 'primary', size = 'md', className = '', ...props }) => (
  <button className={`${buttonBase} ${buttonVariants[variant]} ${buttonSizes[size]} ${className}`} {...props} />
);

// --------------------------------------------------------------------------
// Card
// --------------------------------------------------------------------------
export const Card: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className = '', ...props }) => (
  <div
    className={`bg-surface border border-outline-variant rounded-lg shadow-xs ${className}`}
    {...props}
  />
);

// --------------------------------------------------------------------------
// Section label (technical accent — kept from the old identity)
// --------------------------------------------------------------------------
export const SectionLabel: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <span className={`text-xs font-mono uppercase tracking-widest text-on-surface-variant ${className}`}>{children}</span>
);

// --------------------------------------------------------------------------
// Status badge — canonical status colours for the repair lifecycle
// --------------------------------------------------------------------------
export const toneClasses: Record<StatusTone, string> = {
  neutral: 'bg-surface-container-high text-on-surface-variant',
  info: 'bg-info-container text-on-info-container',
  primary: 'bg-primary-container text-on-primary-container',
  warning: 'bg-warning-container text-on-warning-container',
  success: 'bg-success-container text-on-success-container',
  error: 'bg-error-container text-on-error-container',
};

export const StatusBadge: React.FC<{ tone: StatusTone; label: string; className?: string }> = ({
  tone,
  label,
  className = '',
}) => (
  <span
    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${toneClasses[tone]} ${className}`}
  >
    <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
    {label}
  </span>
);

// --------------------------------------------------------------------------
// Skeleton
// --------------------------------------------------------------------------
export const Skeleton: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div className={`skeleton rounded-md ${className}`} aria-hidden="true" />
);

// --------------------------------------------------------------------------
// EmptyState / ErrorState
// --------------------------------------------------------------------------
export const StateBlock: React.FC<{
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  tone?: 'neutral' | 'error';
}> = ({ icon, title, description, action, tone = 'neutral' }) => (
  <div className="flex flex-col items-center justify-center text-center py-14 px-6">
    <div
      className={`w-14 h-14 rounded-full flex items-center justify-center mb-4 ${
        tone === 'error' ? 'bg-error-container text-error' : 'bg-surface-container text-on-surface-variant'
      }`}
    >
      {icon}
    </div>
    <h3 className="text-lg font-display font-bold text-on-background">{title}</h3>
    {description && <p className="text-sm text-on-surface-variant mt-1.5 max-w-sm">{description}</p>}
    {action && <div className="mt-5">{action}</div>}
  </div>
);
