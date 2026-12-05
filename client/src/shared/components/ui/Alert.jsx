export function Alert({ tone = 'info', title, children, className = '' }) {
  const tones = {
    info: 'border-maroon/15 bg-maroon-50 text-maroon',
    warning: 'border-warning/30 bg-warning-50 text-warning-700',
    danger: 'border-accent/30 bg-accent-50 text-brand-700',
    success: 'border-success/30 bg-success-50 text-success',
  };
  return (
    <div className={`rounded-xl border px-4 py-3 text-sm ${tones[tone]} ${className}`} role={tone === 'danger' ? 'alert' : undefined}>
      {title && <p className="font-semibold">{title}</p>}
      <div className={title ? 'mt-0.5 text-ink/80' : 'text-ink/80'}>{children}</div>
    </div>
  );
}
