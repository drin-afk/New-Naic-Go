import { useEffect } from 'react';

export function usePublicationReview(values,setValues) {
  const revision=JSON.stringify({ ...values,accuracy_confirmed:undefined });
  useEffect(()=> { setValues(v=>v.accuracy_confirmed?{ ...v,accuracy_confirmed:false }:v); },[revision,setValues]);
}
