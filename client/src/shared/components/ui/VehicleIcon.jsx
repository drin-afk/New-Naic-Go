import { VEHICLE_SHAPES } from '@/features/terminals/utils/vehicleIcons';
export function VehicleIcon({ type, className='h-5 w-5' }) {
 return <svg className={className} viewBox="0 0 32 30" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden dangerouslySetInnerHTML={{__html:VEHICLE_SHAPES[type] || ''}}/>;
}
