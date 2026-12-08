// Driving tests, in the page: drv.trip(key,[x,z],[x,z]) follows a slope-aware route with the game's own bot driver; drv.ram(N) drives straight at the edges
window.drv=(()=>{const S=1.5,X0=-56,Z0=-5,NX=73,NZ=73,H=new Float32Array(NX*NZ);
const gy=(x,z)=>{const t=tgRay(x,75,z,0,-1,0,90);return t<90?75-t:-99};
for(let j=0;j<NZ;j++)for(let i=0;i<NX;i++)H[j*NX+i]=gy(X0+i*S,Z0+j*S);
const idx=(x,z)=>Math.round((z-Z0)/S)*NX+Math.round((x-X0)/S);
function route(a,b,maxDeg){const s=idx(...a),g=idx(...b),D=new Float64Array(NX*NZ).fill(1e9),P=new Int32Array(NX*NZ).fill(-1),open=new Set([s]);D[s]=0;
 while(open.size){let c=-1,bd=1e9;for(const k of open)if(D[k]<bd){bd=D[k];c=k}open.delete(c);if(c===g)break;const ci=c%NX,cj=c/NX|0;
  for(let dj=-1;dj<2;dj++)for(let di=-1;di<2;di++){if(!di&&!dj)continue;const i=ci+di,j=cj+dj;if(i<2||j<2||i>=NX-2||j>=NZ-2)continue;const k=j*NX+i;if(H[k]<-.5)continue;const d=S*Math.hypot(di,dj);
   let worst=Math.abs(H[k]-H[c])/d;for(const m of[k-1,k+1,k-NX,k+NX])worst=Math.max(worst,Math.abs(H[m]-H[k])/S);const deg=Math.atan(worst)*57.3;if(deg>maxDeg)continue;const n=D[c]+d*(1+(deg/18)**2);if(n<D[k]){D[k]=n;P[k]=c;open.add(k)}}}
 if(D[g]>1e8)return null;const w=[];for(let k=g;k>=0;k=P[k])w.push([X0+(k%NX)*S,Z0+(k/NX|0)*S]);w.reverse();for(let r=0;r<3;r++)for(let k=1;k<w.length-1;k++)w[k]=[(w[k-1][0]+2*w[k][0]+w[k+1][0])/4,(w[k-1][1]+2*w[k][1]+w[k+1][1])/4];return w}
function put(v,x,z,yaw){v.pos.set(x,gy(x,z)+.05,z);v.vel.set(0,0,0);v.vy=0;v.yaw=yaw;v.pitch=v.roll=0;v.onGround=true;v.dead=false;v.hp=v.p.hp;v.gcPrev=v.pos.y;v.steer=0}
function trip(key,a,b,extra=[],max=70){const v=VEH.list.find(q=>q.key===key);let w=null,lim=0;for(lim of[25,30,35,40,45,50,55]){w=route(a,b,lim);if(w)break}if(!w)return{key,a,b,none:true};
 const path=[...w,...extra];put(v,a[0],a[1],Math.atan2(w[2][0]-w[0][0],w[2][1]-w[0][1]));v.owner='zz';v.botDrv={path,pi:0,kind:'fort',laps:0,rest:1e9};let t=0,top=0,slow=0,worst=0,stuckAt=null;const D=v.botDrv,hp0=v.hp;
 while(t<max&&!D.done){VEH.update(1/60);t+=1/60;const s=Math.hypot(v.vel.x,v.vel.z);top=Math.max(top,s);worst=Math.max(worst,Math.abs(v.pitch)*57.3);if(s<.8&&t>2){slow+=1/60;if(!stuckAt&&slow>2)stuckAt=[v.pos.x,v.pos.y,v.pos.z].map(q=>+q.toFixed(1))}if(!D.path){break}}
 const r={key,from:a,to:b,arrived:!!D.done,secs:+t.toFixed(1),metres:Math.round(w.length*S*1.15),routeMaxSlope:lim,topMph:Math.round(top*2.237),steepestPitch:Math.round(worst),stuckSecs:+slow.toFixed(1),stuckAt,hpLost:Math.round(hp0-v.hp),end:[v.pos.x,v.pos.y,v.pos.z].map(q=>+q.toFixed(1))};v.owner=null;v.botDrv=null;return r}
function ram(N,key,seed=5){const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;const v=VEH.list.find(q=>q.key===key);const out=[],fell=[];let warn=0;const cw=console.warn;let last='';console.warn=(...a)=>{if(String(a[0]).startsWith('Vehicle fell')){warn++;fell.push(a[1])}};
 for(let n=0;n<N;n++){const x=-45+rnd()*90,z=8+rnd()*88;if(gy(x,z)<1)continue;const a=rnd()*6.283;put(v,x,z,a);v.owner='zz';v.botDrv={path:[[x,z],[x+Math.sin(a)*80,z+Math.cos(a)*80],[x+Math.sin(a)*160,z+Math.cos(a)*160],[x+Math.sin(a)*240,z+Math.cos(a)*240]],pi:0,kind:'fort',laps:0,rest:1e9};
  const w0=warn;for(let i=0;i<600;i++){VEH.update(1/60);if(warn>w0)break;if(v.pos.x<-57.5||v.pos.x>54.8||v.pos.z>105||v.pos.z<-9){out.push([x,z,a,v.pos.x,v.pos.y,v.pos.z].map(q=>+q.toFixed(1)));break}}}
 console.warn=cw;v.owner=null;v.botDrv=null;return{key,N,outOfBounds:out.length,out:out.slice(0,8),fell:fell.length,fellAt:fell.slice(0,12)}}
return{trip,ram,route,gy,H}})();
