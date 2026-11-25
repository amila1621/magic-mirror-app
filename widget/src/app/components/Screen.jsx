import { useEffect, useRef } from 'react';

/**
 * Screen wrapper: moves focus to the heading when a screen appears, so screen
 * reader and keyboard users land on the new step.
 */
export default function Screen({ title, subtitle, children, className = '', titleId = 'mm-screen-title' }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.focus({ preventScroll: false });
  }, []);
  return (
    <section className={`mm-screen ${className}`} aria-labelledby={titleId}>
      <h1 id={titleId} className="mm-title" tabIndex={-1} ref={ref}>
        {title}
      </h1>
      {subtitle && <p className="mm-subtitle">{subtitle}</p>}
      {children}
    </section>
  );
}
