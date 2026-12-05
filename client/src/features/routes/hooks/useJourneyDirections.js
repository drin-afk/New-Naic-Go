import { useCallback, useEffect, useState } from 'react';
import api, { parseError } from '@/shared/services/api';

export function useJourneyDirections(search, journeyId, enabled, revision) {
  const [attempt,setAttempt]=useState(0), [state,setState]=useState({data:null,loading:false,error:null});
  const key=JSON.stringify(search);
  const retry=useCallback(()=>setAttempt(v=>v+1),[]);
  useEffect(()=>{
    setState({data:null,loading:Boolean(enabled),error:null});
    if(!enabled)return;
    let alive=true;
    const controller=new AbortController();
    api.post('/journeys/directions',{search:JSON.parse(key),journey_id:journeyId || undefined},{signal:controller.signal,timeout:90000})
      .then(r=>{if(alive)setState({data:r.data.data,loading:false,error:null});})
      .catch(e=>{if(alive && !controller.signal.aborted)setState({data:null,loading:false,error:parseError(e)});});
    return ()=>{alive=false;controller.abort();};
  },[key,journeyId,enabled,attempt,revision]);
  return {...state,retry};
}
