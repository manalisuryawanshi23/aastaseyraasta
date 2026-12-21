import React from 'react';

interface PageTransitionProps {
  children: React.ReactNode;
  routeKey: string;
  className?: string;
}

/**
 * Lightweight CSS-driven PageTransition on route changes.
 * Provides subtle fade-in and upward slide without runtime animation bundle overhead.
 */
export const PageTransition: React.FC<PageTransitionProps> = ({
  children,
  routeKey,
  className = '',
}) => {
  return (
    <div key={routeKey} className={`animate-page-enter ${className}`}>
      {children}
    </div>
  );
};

interface ContentFadeProps {
  children: React.ReactNode;
  contentKey?: string | number;
  className?: string;
  delay?: number;
}

/**
 * ContentFade for subtle content updates (e.g. category filter changes, tab switching, search updates)
 */
export const ContentFade: React.FC<ContentFadeProps> = ({
  children,
  contentKey,
  className = '',
  delay = 0,
}) => {
  return (
    <div
      key={contentKey}
      className={`animate-content-enter ${className}`}
      style={delay ? { animationDelay: `${delay}s` } : undefined}
    >
      {children}
    </div>
  );
};
