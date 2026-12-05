import DeleteTransport from '@/shared/components/admin/DeleteTransport';
import { StatusChanger } from '@/shared/components/admin/StatusChanger';

import { Link } from 'react-router-dom';
import { useState } from 'react';

import { useApi } from '@/shared/hooks/useApi';

import ResourceManager from '@/shared/components/admin/ResourceManager';
import TerminalEditor from '../components/TerminalEditor';
import OperatorManager from '../components/OperatorManager';
import TerminalImportPanel from '../components/TerminalImportPanel';
import { terminalForm, terminalPayload } from '../utils/terminalForm';
import { Alert } from '@/shared/components/ui/Alert';
import { VehicleTypeChip } from '@/shared/components/ui/VehicleTypeChip';
import { Badge } from '@/shared/components/ui/Badge';

export default function AdminTerminals() {
  const opts = useApi('/admin/options');
  const [tab, setTab] = useState('terminals');
  return (
    <div>
    <details className="card mb-4 p-4"><summary className="cursor-pointer font-semibold">Advanced Research and Imports</summary><TerminalImportPanel vehicleTypes={opts.data?.vehicleTypes || []} /></details>
    <nav className="mb-5 flex flex-wrap gap-2" aria-label="Terminal management sections">
      {['terminals','operators'].map((name) => <button key={name} className={tab===name ? 'btn-primary' : 'btn-secondary'} aria-pressed={tab===name} onClick={() => { setTab(name); opts.reload(); }}>{name === 'terminals' ? 'Terminal locations' : 'Operators and TODAs'}</button>)}
    </nav>
    {tab === 'operators' ? <OperatorManager vehicleTypes={opts.data?.vehicleTypes || []} /> :
    <ResourceManager
      title="Terminals" subtitle="Enter the terminal details, select its map location, then save."
      key="terminals" endpoint="/admin/terminals" entityName="terminal" createLabel="Add terminal" searchPlaceholder="Search terminal, TODA, operator, landmark, destination or barangay"
      notice={<Alert tone="info" className="mb-4">Enter a name, choose transportation and pin its location. Active terminals appear immediately for commuters.</Alert>}
      filters={[
        { name:'type',label:'Vehicle',options:[{ value:'bus',label:'Bus' },{ value:'jeepney',label:'Jeepney' },{ value:'tricycle',label:'Tricycle' }] },
        { name:'location',label:'Location',options:[{ value:'missing',label:'Location not confirmed' }] },
        { name:'publication',label:'Publication',options:['draft','published','inactive'].map((s) => ({ value:s,label:s })) },
      ]}
      columns={[
        { key: 'name', label: 'Terminal', className: 'min-w-[240px]', render: (t) => <div>{(t.publication_state || t.research?.publication_status) === 'published' && ['active','unknown'].includes(t.status) && !t.publication_issues?.length ? <Link to={`/terminals/${t.id}`} className="font-semibold hover:text-brand">{t.name}</Link> : <p className="font-semibold">{t.name}</p>}<p className="mt-0.5 text-xs text-muted">{t.address}</p><p className="text-xs text-muted">{t.barangay || 'Barangay can be added later'}</p>{t.research_entries?.some((e) => e.resolution === 'possible_alias') && <Badge tone="warning">Possible alias held for review</Badge>}</div> },
        { key:'vehicle_type_ids',label:'Vehicles',className:'whitespace-nowrap',render:(t) => <div className="flex flex-wrap gap-1">{t.vehicle_type_ids.map((id) => <VehicleTypeChip key={id} type={opts.data?.vehicleTypes?.find((v) => v.id===id)?.code} />)}</div> },
        { key: 'coords', label: 'Map pin', className: 'whitespace-nowrap', render: (t) => <Badge tone={t.latitude != null && t.longitude != null ? 'success':'warning'}>{t.latitude != null && t.longitude != null ? 'Pin selected':'Select location'}</Badge> },
        { key: 'route_count', label: 'Routes', className: 'text-center whitespace-nowrap' },
        { key:'publication',label:'Status',className:'whitespace-nowrap',render:(t) => <div><Badge tone={t.status==='inactive'?'neutral':(t.publication_state || t.research?.publication_status)==='published'?'success':'warning'}>{t.publication_state==='draft'?'Draft':t.status==='inactive'?'Inactive':(t.publication_state || t.research?.publication_status)==='published'?'Published':'Draft'}</Badge>{t.research?.publication_status === 'published' && t.publication_issues?.length > 0 && <p className="mt-1 text-xs text-warning-700">Hidden publicly: {t.publication_issues.join('; ')}</p>}</div> },
      ]}
      rowActions={(row, reload) => <><Link className="btn-secondary btn-sm" to={`/terminals/${row.id}#terminal-directions`}>Map</Link><StatusChanger row={row} endpoint="/admin/terminals" options={['active','inactive']} onDone={reload} /><DeleteTransport kind="terminals" row={row} onDone={reload}/></>}
      emptyForm={terminalForm()}
      toForm={terminalForm}
      toPayload={terminalPayload}
      renderEditor={(editor) => <TerminalEditor {...editor} vehicleTypes={opts.data?.vehicleTypes || []} barangays={opts.data?.barangays || []} operators={opts.data?.operators || []} geocodingAvailable={opts.data?.geocoding_available} />}
    />
    }
    </div>
  );
}
