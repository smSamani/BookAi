import React, { useId, useMemo } from 'react';
import { motion, AnimatePresence, type TargetAndTransition } from 'framer-motion';

/**
 * Small motion primitives used by the voice-intake AI experience (Step 1).
 * Colors are wired to our semantic design tokens (see DESIGN.md / src/index.css
 * @theme) via CSS var() — never hardcoded hex — so they stay in sync with the
 * rest of the app if the green ramp ever changes. Typography follows the same
 * rule: font-sans (Inter) for prose, font-mono (JetBrains Mono) for data/notes.
 */

function cn(...classes: Array<string | false | undefined>) {
  return classes.filter(Boolean).join(' ');
}

// ----------------------------------------------------------------------------
// GlowEffect — animated conic-gradient glow, used behind the voice card while
// the AI is actively processing a recording.
// ----------------------------------------------------------------------------
type GlowMode = 'rotate' | 'pulse' | 'breathe' | 'colorShift' | 'flowHorizontal' | 'static';

const DEFAULT_GLOW_COLORS = [
  'var(--color-green-700)',
  'var(--color-primary)',
  'var(--color-green-400)',
  'var(--color-primary-hover)',
  'var(--color-green-300)',
];

export const GlowEffect: React.FC<{
  className?: string;
  colors?: string[];
  mode?: GlowMode;
  blur?: 'softest' | 'soft' | 'medium' | 'strong' | 'stronger' | 'strongest' | 'none';
  duration?: number;
  scale?: number;
}> = ({ className, colors = DEFAULT_GLOW_COLORS, mode = 'colorShift', blur = 'strong', duration = 3.5, scale = 1 }) => {
  const BASE_TRANSITION = { repeat: Infinity, duration, ease: 'linear' as const };

  const animations: Record<GlowMode, TargetAndTransition> = {
    rotate: {
      background: [
        `conic-gradient(from 0deg at 50% 50%, ${colors.join(', ')})`,
        `conic-gradient(from 360deg at 50% 50%, ${colors.join(', ')})`,
      ],
      transition: BASE_TRANSITION,
    },
    pulse: {
      background: colors.map((color) => `radial-gradient(circle at 50% 50%, ${color} 0%, transparent 100%)`),
      scale: [1 * scale, 1.08 * scale, 1 * scale],
      opacity: [0.6, 0.9, 0.6],
      transition: { ...BASE_TRANSITION, repeatType: 'mirror' as const },
    },
    breathe: {
      background: colors.map((color) => `radial-gradient(circle at 50% 50%, ${color} 0%, transparent 100%)`),
      scale: [1 * scale, 1.04 * scale, 1 * scale],
      transition: { ...BASE_TRANSITION, repeatType: 'mirror' as const },
    },
    colorShift: {
      background: colors.map((color, index) => {
        const nextColor = colors[(index + 1) % colors.length];
        return `conic-gradient(from 0deg at 50% 50%, ${color} 0%, ${nextColor} 50%, ${color} 100%)`;
      }),
      transition: { ...BASE_TRANSITION, repeatType: 'mirror' as const },
    },
    flowHorizontal: {
      background: colors.map((color, i) => `linear-gradient(to right, ${color}, ${colors[(i + 1) % colors.length]})`),
      transition: { ...BASE_TRANSITION, repeatType: 'mirror' as const },
    },
    static: { background: `linear-gradient(to right, ${colors.join(', ')})` },
  };

  const blurClass: Record<string, string> = {
    softest: 'blur-sm',
    soft: 'blur',
    medium: 'blur-md',
    strong: 'blur-lg',
    stronger: 'blur-xl',
    strongest: 'blur-2xl',
    none: 'blur-none',
  };

  return (
    <motion.div
      style={{ willChange: 'transform', backfaceVisibility: 'hidden' }}
      animate={animations[mode]}
      className={cn('pointer-events-none absolute -inset-1 opacity-30 transform-gpu', blurClass[blur], className)}
    />
  );
};

// ----------------------------------------------------------------------------
// TextShimmer — a shimmering status line (e.g. "Understanding...").
// ----------------------------------------------------------------------------
export const TextShimmer: React.FC<{
  children: string;
  className?: string;
  duration?: number;
  spread?: number;
}> = ({ children, className = '', duration = 2, spread = 2 }) => {
  const dynamicSpread = useMemo(() => (children?.length || 10) * spread, [children, spread]);

  return (
    <motion.p
      animate={{ backgroundPosition: '0% center' }}
      initial={{ backgroundPosition: '100% center' }}
      transition={{ repeat: Infinity, duration, ease: 'linear' }}
      className={cn('relative inline-block bg-[length:250%_100%,auto] bg-clip-text font-sans text-transparent', className)}
      style={
        {
          '--spread': `${dynamicSpread}px`,
          backgroundImage:
            'linear-gradient(90deg,#0000_calc(50%-var(--spread)),var(--color-primary),#0000_calc(50%+var(--spread))), linear-gradient(var(--color-on-surface-variant), var(--color-on-surface-variant))',
          backgroundRepeat: 'no-repeat, padding-box',
        } as React.CSSProperties
      }
    >
      {children}
    </motion.p>
  );
};

// ----------------------------------------------------------------------------
// TextMorph — reveals text with a per-character cascade (used when the AI's
// written summary first appears), rather than an instant text swap.
// ----------------------------------------------------------------------------
export const TextMorph: React.FC<{ children: string; className?: string; style?: React.CSSProperties }> = ({
  children,
  className,
  style,
}) => {
  const uniqueId = useId();

  const characters = useMemo(() => {
    if (typeof children !== 'string') return [];
    const counts: Record<string, number> = {};
    return children.split('').map((char, index) => {
      const key = char.toLowerCase();
      counts[key] = (counts[key] || 0) + 1;
      return { id: `${uniqueId}-${key}${counts[key]}`, label: char, index };
    });
  }, [children, uniqueId]);

  return (
    <span className={cn('inline-flex flex-wrap', className)} style={style}>
      <AnimatePresence mode="popLayout" initial={true}>
        {characters.map((character) => (
          <motion.span
            key={character.id}
            layout
            className="inline-block"
            aria-hidden="true"
            initial={{ opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -3 }}
            transition={{ type: 'spring', stiffness: 300, damping: 22, mass: 0.3, delay: character.index * 0.012 }}
          >
            {character.label === ' ' ? ' ' : character.label}
          </motion.span>
        ))}
      </AnimatePresence>
      <span className="sr-only">{children}</span>
    </span>
  );
};
