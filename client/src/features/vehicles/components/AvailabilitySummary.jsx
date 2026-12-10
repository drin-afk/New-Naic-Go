import {useOnline} from '@/shared/hooks/useOnline';
import {Badge} from '@/shared/components/ui/Badge';
import {useClock} from '@/shared/hooks/useClock';
import {formatDate} from '@/shared/utils/format';
import {availabilityView} from '../utils/monitoring';
export function AvailabilitySummary({availability,compactSpacing=false}) {
  const now=useClock(),online=useOnline(),view=availabilityView(online?availability:{...availability,monitoring_enabled:false},now);
  return <div className="text-xs" aria-label="Driver availability">
    {!online && <p className="mb-1 text-muted" role="status">You are offline. Live availability is unavailable.</p>}
    <div className={`flex flex-wrap items-center gap-x-2 ${compactSpacing?'gap-y-1':'gap-y-2'}`}><Badge tone={{green:'success',orange:'warning',red:'danger',gray:'neutral'}[view.indicator]}><span aria-hidden className="h-2 w-2 rounded-full" style={{background:({green:'#166534',orange:'#9a3412',red:'#b91c1c',gray:'#64748b'})[view.indicator]}}/>{view.label}</Badge><span className="font-semibold">{view.indicator==='gray'?'Available drivers: Unknown':view.drivers+' available driver'+(view.drivers===1?'':'s')}</span></div>
    <p className={`${compactSpacing?'mt-0.5':'mt-1'} text-muted`}>Last updated: {availability?.latest_report_at?formatDate(availability.latest_report_at,true)+' PHT':'Not yet reported'}</p>
  </div>;
}
