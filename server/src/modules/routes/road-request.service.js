const { ApiError }=require('../../shared/utils/http');
const cache=new Map(),demoRequests=[];
let queue=Promise.resolve(),lastRequest=0,pending=0;
async function requestRoadJson(url,{fetchRoute=fetch,signal,cacheResponse=true}={}) {
  signal?.throwIfAborted();
  const key=url.href,hit=cache.get(key);if(cacheResponse && hit && hit.expires>Date.now())return hit.value;
  if(pending>=8)throw new ApiError(503,'Road suggestions are busy. Your pins are retained.');pending++;
  const job=queue.then(async()=>{
    signal?.throwIfAborted();const previous=cache.get(key);if(cacheResponse && previous && previous.expires>Date.now())return previous.value;
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,1100-(Date.now()-lastRequest))));signal?.throwIfAborted();lastRequest=Date.now();
    if(['router.project-osrm.org','routing.openstreetmap.de','valhalla1.openstreetmap.de'].includes(url.hostname)) {
      while(demoRequests.length && demoRequests[0]<Date.now()-3600000)demoRequests.shift();
      if(demoRequests.length>=60)throw new ApiError(503,'The shared routing service has reached its hourly allowance. Your pins are retained; try later.');demoRequests.push(Date.now());
    }
    let response;
    try{response=await fetchRoute(url,{headers:{'User-Agent':'NaicGo municipal transportation guide/1.0','X-Client-Id':process.env.ROUTING_CLIENT_ID || 'naicgo-local-development',Accept:'application/json'},signal:signal?AbortSignal.any([signal,AbortSignal.timeout(15000)]):AbortSignal.timeout(15000)});}
    catch(error){if(signal?.aborted)throw error;throw new ApiError(503,'The road suggestion service could not respond. Your pins are retained; try Regenerate Route.');}
    let data;try{data=await response.json();}catch{throw new ApiError(502,'The road service returned an unreadable response.');}signal?.throwIfAborted();
    const value={ok:response.ok,status:response.status,data};
    if(cacheResponse && response.ok && (data.code==='Ok' || data.trip?.status===0)){if(cache.size>=200)cache.delete(cache.keys().next().value);cache.set(key,{expires:Date.now()+86400000,value});}
    return value;
  });
  queue=job.catch(()=>{});try{return await job;}finally{pending--;}
}
module.exports={requestRoadJson};
