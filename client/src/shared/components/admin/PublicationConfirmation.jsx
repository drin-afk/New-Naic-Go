export default function PublicationConfirmation({ checked, onChange, disabled, label = 'I reviewed this information and confirm it is accurate for publication.', error }) {
  return <div className="rounded-xl border border-maroon/15 bg-warm p-4">
    <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1 rounded text-brand" checked={Boolean(checked)} onChange={event => onChange(event.target.checked)} disabled={disabled} />
      <span>{label}<span className="mt-1 block text-xs text-muted">Required only to publish. Your name and the publication date are recorded automatically.</span></span></label>
    {error && <p role="alert" className="mt-2 text-sm text-accent">{error}</p>}
  </div>;
}
