// Parse only explicit coordinates. Short links need manual expansion; no URL is fetched.
export function parseLocationInput(input) {
 const value=String(input || '').trim();let pair;
 const number='(-?\\d{1,3}(?:\\.\\d+)?)';
 const read=text=>text?.match(new RegExp('^'+number+'\\s*,\\s*'+number+'$'));
 let match=read(value);
 if(match)pair=[match[1],match[2]];
 else {
  let url;try{url=new URL(value);}catch{return null;}
  const google=/(^|\.)google\.(com(?:\.[a-z]{2})?|[a-z]{2}|co\.[a-z]{2})$/.test(url.hostname) || url.hostname==='maps.google.com';
  const osm=/(^|\.)openstreetmap\.org$/.test(url.hostname);
  if(!google && !osm)return null;
  let decoded;try{decoded=decodeURIComponent(url.pathname+url.search);}catch{return null;}
  // Google's actual place !3d/!4d (or !2d/!3d) takes precedence over @camera.
  const place=decoded.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  const xy=decoded.match(/!2d(-?\d+(?:\.\d+)?)!3d(-?\d+(?:\.\d+)?)/);
  if(place)pair=[place[1],place[2]];else if(xy)pair=[xy[2],xy[1]];
  else if(osm && url.searchParams.has('mlat') && url.searchParams.has('mlon'))pair=[url.searchParams.get('mlat'),url.searchParams.get('mlon')];
  else {
   match=read(url.searchParams.get('query')) || read(url.searchParams.get('q')) || read(url.searchParams.get('destination')) || read(url.searchParams.get('ll'));
   if(match)pair=[match[1],match[2]];
   else {const camera=decoded.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/),hash=url.hash.match(/map=\d+\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/);if(google && camera)pair=[camera[1],camera[2]];else if(osm && hash)pair=[hash[1],hash[2]];}
  }
 }
 if(!pair || pair.some(v=>v==null || v==='') || !pair.every(v=>Number.isFinite(Number(v))) || Math.abs(Number(pair[0]))>90 || Math.abs(Number(pair[1]))>180)return null;
 return {latitude:Number(pair[0]),longitude:Number(pair[1])};
}
