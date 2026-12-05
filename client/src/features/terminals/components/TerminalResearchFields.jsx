import { Input } from '@/shared/components/ui/Input';
import { Select } from '@/shared/components/ui/Select';
import { Textarea } from '@/shared/components/ui/Textarea';
import { Alert } from '@/shared/components/ui/Alert';

const OPTIONS = {
  category: [['unknown','Needs classification'],['terminal_facility','Terminal facility'],['loading_point','Loading / boarding point']],
  jurisdiction_status: [['needs_review','Naic location needs review'],['documented_naic','Documented inside Naic'],['outside_naic','Outside Naic — do not publish']],
  road_access: [['needs_review','Main-road access needs review'],['direct_main_road','Directly on a main road'],['accessible_main_road','Accessible from a main road'],['out_of_scope','Outside permitted road scope']],
  coordinate_status: [['unconfirmed','Location not confirmed'],['map_supported','Source-supported map coordinates'],['approximate','Approximate Plus Code center'],['field_confirmed','Boarding pin confirmed by field evidence']],
  publication_status: [['draft','Draft — administrator review required'],['published','Published to commuter map'],['unpublished','Unpublished']],
  identity_status: [['distinct','Separate terminal / boarding point'],['needs_review','Possible duplicate — needs review']],
};
const LABELS = { category:'Location category', jurisdiction_status:'Municipality evidence', road_access:'Main-road scope', coordinate_status:'Coordinate evidence', publication_status:'Directory publication', identity_status:'Physical identity' };

export default function TerminalResearchFields({ research, links, operators, onResearch, onLinks, errors, entries = [], disabled }) {
  const field = (name) => ({ value: research[name] || '', onChange: (event) => onResearch(name, event.target.value), error: errors[`research.${name}`] || errors[name], disabled });
  return <>
    <fieldset disabled={disabled} className="grid gap-4 border-t border-gray-200 pt-5 sm:grid-cols-2">
      <legend className="text-base font-bold">Research, scope and publication</legend>
      <p className="text-sm text-muted sm:col-span-2">Publication and information verification are separate. Publish source-supported Naic locations with documented main-road access. Approximate and unverified locations remain clearly labeled. A map pin or a cooperative address alone does not verify a boarding service.</p>
      {Object.entries(OPTIONS).map(([name, options]) => <Select key={name} label={LABELS[name]} {...field(name)}>{options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>)}
      <Input label="Road name (documented)" maxLength={150} {...field('road_name')} />
      <Input label="Nearby landmark" maxLength={255} {...field('landmark')} />
      <Input label="Reported plus code" maxLength={30} hint="A plus code is a research reference, not a confirmed boarding pin." {...field('plus_code')} />
      <Input label="Source URL" type="url" maxLength={1000} {...field('source_url')} />
      <Textarea label="Naic jurisdiction and main-road evidence" className="sm:col-span-2" maxLength={5000} {...field('scope_evidence')} />
      <Textarea label="Reported routes / destinations (unverified research)" className="sm:col-span-2" hint="These notes do not create routes or fares. Publish documented routes through Route management." maxLength={5000} {...field('route_claim')} />
      <Textarea label="Administrator research notes" className="sm:col-span-2" maxLength={5000} {...field('admin_notes')} />
    </fieldset>
    {entries.length > 0 && <details className="rounded-xl border border-gray-200 p-4">
      <summary className="min-h-11 cursor-pointer font-semibold">Imported evidence and possible aliases ({entries.length})</summary>
      <div className="mt-3 space-y-4">{entries.map((entry) => <div key={entry.research_key} className="border-t border-gray-200 pt-3 text-sm">
        <p className="font-semibold">{entry.claimed_name} <span className="text-xs text-muted">{entry.resolution.replaceAll('_',' ')}</span></p>
        {entry.resolution === 'possible_alias' && <Alert tone="warning" className="my-2">Possible same complex; identity has not been conclusively merged. No additional physical pin was created.</Alert>}
        <p className="mt-1 text-muted">{entry.evidence_json?.notes}</p>
        <ul className="mt-2 space-y-2">{entry.evidence_json?.source_references?.map((source) => <li key={source.key}>
          {source.url ? <a href={source.url} target="_blank" rel="noreferrer" className="link">{source.title}</a> : <span className="font-semibold">{source.title}</span>}
          <p className="text-xs text-muted">{source.limitations}</p>
        </li>)}</ul>
      </div>)}</div>
    </details>}
    <fieldset disabled={disabled} className="space-y-3 border-t border-gray-200 pt-5">
      <legend className="text-base font-bold">Transport operators at this location</legend>
      <p className="text-sm text-muted">A documented registered address is separate from a confirmed operating service. Add or edit operator records in the Operators tab.</p>
      {operators.length === 0 && <p className="text-sm text-muted">No operator records available.</p>}
      {operators.map((operator) => {
        const link = links.find((item) => item.operator_id === operator.id);
        const patch = (values) => onLinks(links.map((item) => item.operator_id === operator.id ? { ...item, ...values } : item));
        return <div key={operator.id} className="rounded-xl border border-gray-200 p-3">
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={Boolean(link)} onChange={(event) => onLinks(event.target.checked ? [...links, { operator_id: operator.id, association_kind:'documented_address', verification_status:'unverified', evidence_reference:'' }] : links.filter((item) => item.operator_id !== operator.id))} />{operator.name}</label>
          {link && <div className="mt-2 grid gap-3 sm:grid-cols-2">
            <Select label="Association" value={link.association_kind} onChange={(e) => patch({ association_kind:e.target.value })}><option value="documented_address">Documented registered address only</option><option value="confirmed_service">Confirmed service at this terminal</option></Select>
            <Select label="Association verification" value={link.verification_status} onChange={(e) => patch({ verification_status:e.target.value })}><option value="unverified">Unverified</option><option value="verified">Verified with evidence</option></Select>
            <Textarea label="Association source / evidence" required className="sm:col-span-2" value={link.evidence_reference} onChange={(e) => patch({ evidence_reference:e.target.value })} maxLength={5000} />
          </div>}
        </div>;
      })}
      {errors.operator_links && <p role="alert" className="text-sm text-accent">{errors.operator_links}</p>}
    </fieldset>
  </>;
}
