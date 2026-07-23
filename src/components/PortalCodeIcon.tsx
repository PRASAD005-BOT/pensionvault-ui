import React from 'react';

interface PortalCodeIconProps {
  /** Rendered width/height in px (viewBox is scalable, so any size stays crisp). */
  size?: number;
  /**
   * Icon design:
   *  - 'key' (default): a digital access-key — best represents a Portal Code,
   *    which is an access credential (Option B).
   *  - 'building': a cleaned-up corporate building glyph (Option A).
   */
  variant?: 'key' | 'building';
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Portal Code indicator icon.
 *
 * Uses `stroke="currentColor"` and NO hardcoded background, so it inherits the
 * surrounding text color and works automatically in both LIGHT and DARK mode —
 * set the color via CSS/inline `color` (e.g. `style={{ color: 'var(--accent)' }}`).
 *
 * Scalable 24x24 viewBox, line-icon style matching the rest of the app's SVGs.
 */
export default function PortalCodeIcon({
  size = 24,
  variant = 'key',
  className,
  style,
}: PortalCodeIconProps): JSX.Element {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    className,
    style,
    'aria-hidden': true,
    focusable: false as const,
  };

  if (variant === 'building') {
    // Option A — corporate building
    return (
      <svg {...common}>
        <path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" />
        <path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" />
        <path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" />
        <path d="M10 6h4" />
        <path d="M10 10h4" />
        <path d="M10 14h4" />
        <path d="M10 18h4" />
      </svg>
    );
  }

  // Option B (default) — digital access key (represents a portal access credential)
  return (
    <svg {...common}>
      <path d="M2.6 17.4A2 2 0 0 0 2 18.8V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.2a2 2 0 0 0 1.4-.6l.8-.8a6.5 6.5 0 1 0-4-4z" />
      <circle cx="16.5" cy="7.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}
