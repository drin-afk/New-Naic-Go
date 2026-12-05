export function geometryDistance(geometry) {
  const points=geometry?.type==='LineString'?geometry.coordinates:[];let km=0;
  for(let i=1;i<points.length;i++) {
    const [x,y]=points[i-1],[a,b]=points[i],rad=Math.PI/180;
    const h=Math.sin((b-y)*rad/2)**2+Math.cos(y*rad)*Math.cos(b*rad)*Math.sin((a-x)*rad/2)**2;
    km+=6371*2*Math.asin(Math.sqrt(Math.min(1,h)));
  }
  return km;
}
