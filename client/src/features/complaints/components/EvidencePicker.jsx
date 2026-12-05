import { FileText, Paperclip, Trash2 } from 'lucide-react';

import { useToast } from '@/shared/context/ToastContext';

const MAX_FILES = 3;
const MAX_MB = 5;
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export function EvidencePicker({ files, setFiles }) {
  const toast = useToast();
  const add = (e) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    const next = [...files];
    for (const f of picked) {
      if (!ALLOWED.includes(f.type)) { toast.error(`${f.name}: only JPG, PNG, WEBP or PDF files are allowed.`); continue; }
      if (f.size > MAX_MB * 1024 * 1024) { toast.error(`${f.name} is larger than ${MAX_MB} MB.`); continue; }
      if (next.length >= MAX_FILES) { toast.error(`You can attach up to ${MAX_FILES} files.`); break; }
      next.push(f);
    }
    setFiles(next);
  };
  return (
    <div>
      <p className="label">Supporting evidence (optional)</p>
      <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-black/15 bg-warm px-4 py-6 text-center text-sm text-muted hover:border-brand/50">
        <Paperclip className="h-5 w-5 text-brand" aria-hidden />
        <span><span className="font-semibold text-brand">Choose files</span> — photos or a PDF receipt</span>
        <span className="text-xs">Up to {MAX_FILES} files, {MAX_MB} MB each. Files are private and only visible to administrators.</span>
        <input type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf" className="sr-only" onChange={add} />
      </label>
      {files.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-sm ring-1 ring-black/10">
              <span className="flex min-w-0 items-center gap-2"><FileText className="h-4 w-4 shrink-0 text-muted" /><span className="truncate">{f.name}</span><span className="text-xs text-muted">{(f.size / 1024).toFixed(0)} KB</span></span>
              <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="rounded p-1 text-muted hover:text-accent" aria-label={`Remove ${f.name}`}><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
