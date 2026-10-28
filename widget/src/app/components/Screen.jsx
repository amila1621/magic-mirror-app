import { useEffect, useRef } from 'react';

/**
 * Screen wrapper: moves focus to the heading when a screen appears, so screen
 * reader and keyboard users land on the new step.
 */
export default function Screen({ title, subtitle, children, className = '' }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.focus({ preventScroll: false });
  }, []);
  return (
    <section className={`mm-screen ${className}`} aria-labelledby="mm-screen-title">
      <h1 id="mm-screen-title" className="mm-title" tabIndex={-1} ref={ref}>
        {title}
      </h1>
      {subtitle && <p className="mm-subtitle">{subtitle}</p>}
      {children}
    </section>
  );
}
