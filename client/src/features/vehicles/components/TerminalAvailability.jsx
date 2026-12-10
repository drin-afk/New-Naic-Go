import {AvailabilitySummary} from './AvailabilitySummary';
import {BusMonitor} from './BusMonitor';
export function TerminalAvailability({terminal,compact=false,transportType}) {
  const busOnly=transportType==='bus' || (!transportType && terminal.vehicle_types?.length>0 && terminal.vehicle_types.every(type=>(typeof type==='string'?type:type.code)==='bus'));
  return <div className="mt-3" aria-label={`Transportation availability at ${terminal.name}`}>{!busOnly && <AvailabilitySummary availability={transportType?terminal.availability?.by_type?.[transportType] || terminal.availability:terminal.availability} compact={compact}/>}<BusMonitor monitor={!transportType || transportType==='bus'?terminal.bus_monitor:null} compact={compact}/></div>;
}
