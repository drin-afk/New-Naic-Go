import {useEffect} from 'react';
import api from '@/shared/services/api';
export function useDriverPresence() {
  useEffect(()=>{
    const beat=()=>{if(document.visibilityState==='visible' && navigator.onLine!==false)api.post('/driver/availability/heartbeat').catch(()=>{});};
    const timer=setInterval(beat,60000);
    document.addEventListener('visibilitychange',beat);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',beat);};
  },[]);
}
