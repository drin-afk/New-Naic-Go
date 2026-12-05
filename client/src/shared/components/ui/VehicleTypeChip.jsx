import { VehicleIcon } from './VehicleIcon';

export function VehicleTypeChip({ type }) {
  const name = { tricycle: 'Tricycle', jeepney: 'Jeepney', bus: 'Bus' }[type] || type;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-maroon-50 px-2 py-1 text-xs font-semibold text-maroon">
      <VehicleIcon type={type} className="h-3.5 w-3.5 shrink-0" /> {name}
    </span>
  );
}
