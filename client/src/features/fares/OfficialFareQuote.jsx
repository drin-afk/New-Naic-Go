import { useState } from 'react';
import { useApi } from '@/shared/hooks/useApi';

export default function OfficialFareQuote({ routeId, stops = [], vehicleType = '' }) {
  const [passenger, setPassenger] = useState('regular');
  const [serviceType, setServiceType] = useState('standard');
  const [originStop, setOriginStop] = useState('');
  const [destinationStop, setDestinationStop] = useState('');

  const queryParams = {
    routes: routeId,
    passenger,
    ...(serviceType !== 'standard' ? { service_type: serviceType } : {}),
    ...(originStop ? { origin_stop: originStop } : {}),
    ...(destinationStop ? { destination_stop: destinationStop } : {}),
  };

  const result = useApi('/fare-quote', queryParams);
  const fare = result.data?.segments?.[0];
  const boardingStops = stops.filter((s) => s.is_boarding !== 0);
  const dropoffStops = stops.filter((s) => s.is_dropoff !== 0);

  return (
    <section className="card mb-5 p-4">
      <h2 className="text-lg">Fare information</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="label">
          Passenger category
          <select className="input" value={passenger} onChange={(e) => setPassenger(e.target.value)}>
            {[
              ['regular', 'Regular'],
              ['student', 'Student'],
              ['senior', 'Senior citizen'],
              ['pwd', 'Person with disability'],
            ].map(([v, l]) => <option value={v} key={v}>{l}</option>)}
          </select>
        </label>

        {vehicleType === 'tricycle' && (
          <label className="label">
            Service mode
            <select className="input" value={serviceType} onChange={(e) => setServiceType(e.target.value)}>
              <option value="standard">Regular / shared</option>
              <option value="shared">Shared ride</option>
              <option value="special">Special / private trip</option>
            </select>
          </label>
        )}

        {boardingStops.length > 1 && (
          <label className="label">
            Boarding stop (optional)
            <select className="input" value={originStop} onChange={(e) => setOriginStop(e.target.value)}>
              <option value="">Route origin</option>
              {boardingStops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        )}

        {dropoffStops.length > 1 && (
          <label className="label">
            Drop-off stop (optional)
            <select className="input" value={destinationStop} onChange={(e) => setDestinationStop(e.target.value)}>
              <option value="">Route destination</option>
              {dropoffStops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        )}
      </div>

      {result.error ? <div role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">
        <p>{result.error.status === 400 || result.error.status === 422 ? 'Invalid fare request. Review the selected stops and passenger category.'
          : !result.error.status ? 'Network failure. Check your connection and try again.'
          : result.error.status >= 500 ? 'The fare service could not respond. Please try again.' : result.error.message}</p>
        <button type="button" className="link mt-2" onClick={result.reload}>Retry fare calculation</button>
      </div> : <p className="mt-3 font-semibold" role="status">
        {result.loading
          ? 'Checking fare information…'
          : fare?.amount != null
            ? `${passenger === 'regular' ? 'Regular fare' : 'Discounted fare'}: PHP ${fare.amount}`
            : 'Fare information unavailable.'}
      </p>}

      {!result.loading && !result.error && fare?.amount != null && (
        <div className="text-sm text-muted">
          {passenger !== 'regular' && fare.regular_amount && <p>Regular fare: PHP {fare.regular_amount}</p>}
          <p>{fare.label}</p>
          {fare.source_url ? (
            <a href={fare.source_url} className="link" target="_blank" rel="noreferrer">{fare.source}</a>
          ) : (
            <p>{fare.source}</p>
          )}
          <p>Effective: {fare.effective_from || 'Not provided'}</p>
        </div>
      )}
      <p className="mt-2 text-xs text-muted">
        Discount eligibility is checked individually; discounts do not stack. Missing classification or fare distance prevents an official quote.
      </p>
    </section>
  );
}
