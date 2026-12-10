import {Link} from 'react-router-dom';
import {useApi} from '@/shared/hooks/useApi';
import {PageHeader} from '@/shared/components/ui/PageHeader';
import {Loading} from '@/shared/components/ui/Loading';
import {ErrorState} from '@/shared/components/ui/ErrorState';
import {EmptyState} from '@/shared/components/ui/EmptyState';
import {titleCase} from '@/shared/utils/format';
import {TerminalAvailability} from '../components/TerminalAvailability';
export default function AdminAvailability(){
  const monitor=useApi('/admin/operations'),data=monitor.data;
  if(!data)return monitor.error?<ErrorState error={monitor.error} onRetry={monitor.reload}/>:<Loading/>;
  return <div><PageHeader title="Terminal monitoring" subtitle="Live availability from assigned drivers." actions={<Link className="btn-secondary" to="/admin/terminals">Manage terminals</Link>}/>
    {monitor.error && <ErrorState error={monitor.error} onRetry={monitor.reload}/>}
    {!data.terminals.length?<EmptyState title="No terminals to monitor"/>:<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{data.terminals.map(terminal=><article key={terminal.id} className="card p-4"><h2 className="text-base">{terminal.name}</h2><p className="mt-1 text-xs text-muted">{(terminal.vehicle_types || []).map(titleCase).join(' · ')}</p><p className="mt-2 text-xs"><span className="font-semibold">On trip:</span> {terminal.availability?.on_trip ?? 0}</p><TerminalAvailability terminal={terminal} compact/></article>)}</div>}
  </div>;
}
