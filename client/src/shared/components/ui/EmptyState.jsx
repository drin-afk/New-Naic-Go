import { Inbox } from 'lucide-react';

export function EmptyState({ icon: Icon = Inbox, title, children, action }) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      <div className="mb-4 rounded-2xl bg-maroon-50 p-3 text-maroon"><Icon className="h-7 w-7" aria-hidden /></div>
      <h3 className="text-lg">{title}</h3>
      {children && <div className="mt-2 max-w-md text-sm text-muted">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
