const TONES = {
  success: 'bg-success-50 text-success ring-success/20',
  warning: 'bg-warning-50 text-warning-700 ring-warning/30',
  danger: 'bg-accent-50 text-brand-700 ring-accent/20',
  accent: 'bg-brand-50 text-brand ring-brand/20',
  info: 'bg-maroon-50 text-maroon ring-maroon/15',
  neutral: 'bg-black/5 text-ink/80 ring-black/10',
};

export function Badge({ tone = 'neutral', children, className = '', title }) {
  return (
    <span title={title} className={`inline-flex max-w-full items-center gap-1 whitespace-normal break-normal rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset [&>svg]:shrink-0 ${TONES[tone]} ${className}`}>
      {children}
    </span>
  );
}
