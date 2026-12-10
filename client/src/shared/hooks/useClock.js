import {useEffect,useState} from 'react';
const listeners=new Set();
let timer;
export function useClock() {
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    listeners.add(setNow);
    if(!timer)timer=setInterval(()=>{const time=Date.now();for(const listener of listeners)listener(time);},1000);
    return ()=>{listeners.delete(setNow);if(!listeners.size){clearInterval(timer);timer=null;}};
  },[]);
  return now;
}
