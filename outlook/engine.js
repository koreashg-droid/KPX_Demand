// 전망 계산 워커: 모형 학습, 기온 시나리오, 월·주 집계, 사후 검증
importScripts('models.js','holidays.js');
const D=864e5;
const dn=s=>Math.round(Date.UTC(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10))/D);
const ds=n=>new Date(n*D).toISOString().slice(0,10);
const ymd=n=>{const t=new Date(n*D);return[t.getUTCFullYear(),t.getUTCMonth()+1,t.getUTCDate()]};
const dowOf=n=>((n+4)%7+7)%7;
const mkey=n=>ds(n).slice(0,7);
const PEAKM=[12,1,2,7,8];
let HOL=new Map(),CAL=new Map(),TM=new Map(),CLIM=new Map(),DM=new Map(),cfg={};

function prog(p,msg){postMessage({type:'prog',p,msg})}

// ---------- 달력 ----------
function setHolidays(add,del){
  HOL=new Map();CAL=new Map();
  for(const[k,v]of Object.entries(self.KR_HOL))HOL.set(dn(k),v);
  for(const a of add||[])HOL.set(dn(a.d),a.name||'추가 휴일');
  for(const d of del||[])HOL.delete(dn(d));
}
const off=k=>{const w=dowOf(k);return w===0||w===6||HOL.has(k)};
function cal(n){
  let c=CAL.get(n);if(c)return c;
  const[y,m,d]=ymd(n),w=dowOf(n),nm=HOL.get(n)||'',hol=nm?1:0,md=m*100+d,wk=w>0&&w<6&&!hol;
  const t=(n-Math.round(Date.UTC(y,0,1)/D))/365.25,a=2*Math.PI*t;
  c={y,m,d,w,hol,sc:/설날|추석/.test(nm)?1:0,bridge:(!off(n)&&off(n-1)&&off(n+1))?1:0,
     sl:wk&&md>=727&&md<=807?1:0,ye:wk&&(md>=1226||md===102)?1:0,offd:(w===0||w===6||hol)?1:0,
     doy:t,s1:Math.sin(a),c1:Math.cos(a),s2:Math.sin(2*a),c2:Math.cos(2*a),s3:Math.sin(3*a),c3:Math.cos(3*a)};
  CAL.set(n,c);return c;
}

// ---------- 기온 ----------
// 체감온도: 겨울은 기상청 바람냉각 공식, 여름(5~9월)은 기상청 습구온도 기반 공식
function apparent(T,h,w,m){
  if(!isFinite(T))return NaN;
  if(T<=10&&isFinite(w)&&w*3.6>=4.8){const v=Math.pow(w*3.6,.16);return 13.12+.6215*T-11.37*v+.3965*v*T}
  if(m>=5&&m<=9&&isFinite(h)){
    const Tw=T*Math.atan(.151977*Math.sqrt(h+8.313659))+Math.atan(T+h)-Math.atan(h-1.67633)+.00391838*Math.pow(h,1.5)*Math.atan(.023101*h)-4.686035;
    return -.2442+.55399*Tw+.45535*T-.0022*Tw*Tw+.00278*Tw*T+3.0;
  }
  return T;
}
function setTemps(t){
  TM=new Map();CLIM=new Map();const acc=new Map();
  for(let i=0;i<t.n.length;i++){
    const n=t.n[i],a=t.a[i];if(!isFinite(a))continue;
    const m=ymd(n)[1],x=isFinite(t.x[i])?t.x[i]:a+4.5,mi=isFinite(t.i[i])?t.i[i]:a-4.5;
    const p=apparent(a,t.h[i],t.w[i],m);
    TM.set(n,{a,x,i:mi,p});
    const k=ds(n).slice(5);let s=acc.get(k);if(!s)acc.set(k,s=[0,0,0,0,0]);s[0]+=a;s[1]+=x;s[2]+=mi;s[3]+=p;s[4]++;
  }
  for(const[k,s]of acc)CLIM.set(k,{a:s[0]/s[4],x:s[1]/s[4],i:s[2]/s[4],p:s[3]/s[4]});
}
function histT(s,n,warm){
  const[y,m,d]=ymd(n),q=TM.get(Math.round(Date.UTC(s,m-1,m===2&&d===29?28:d)/D))||CLIM.get(ds(n).slice(5).replace('02-29','02-28'));
  if(!q)return{a:13,x:17.5,i:8.5,p:13};
  const k=warm*(y-s);return{a:q.a+k,x:q.x+k,i:q.i+k,p:q.p+k};
}

// ---------- 수요 수준(추세) ----------
// 1) 365일 중심이동평균으로 임시 수준  2) 달력·기온 회귀로 기상·달력 효과를 빼서 정규화
// 3) 정규화 계열의 365일 평균을 1년 간격 매듭으로 보간. 마지막 매듭~cut은 최근 1년 증가율, cut 이후는 가정 증가율
function trailMean(get,e){let s=0,c=0;for(let j=e-364;j<=e;j++){const v=get(j);if(isFinite(v)){s+=v;c++}}return c>=330?s/c:NaN}
function level(cut,growthOf){
  const A=n=>{const v=DM.get(n);return v&&n<=cut?v.A:NaN};
  let first=Infinity;for(const n of DM.keys())if(n<first)first=n;
  // 임시 수준: 매듭 보간
  const knots=get=>{const kn=[];for(let k=0;k<40;k++){const e=cut-365*k,v=trailMean(get,e);if(!isFinite(v))break;kn.unshift([e-182,v])}return kn};
  const interp=(kn,n)=>{if(n<=kn[0][0])return kn[0][1];const L=kn[kn.length-1];if(n>=L[0])return L[1];let i=1;while(kn[i][0]<n)i++;const[a,b]=[kn[i-1],kn[i]];return a[1]+(b[1]-a[1])*(n-a[0])/(b[0]-a[0])};
  let kn=knots(A);if(!kn.length)return null;
  // 기상·달력 효과 추정(최근 8년)
  const X=[],y=[],ns=[];
  for(let n=Math.max(first,cut-2922);n<=cut;n++){const v=A(n),T0=TM.get(n);if(!isFinite(v)||!T0)continue;const T1=TM.get(n-1)||T0,T2=TM.get(n-2)||T1;
    X.push(regX(cal(n),{a0:T0.a,a1:T1.a,a2:T2.a,x:T0.x,i:T0.i},false));y.push(v/interp(kn,n));ns.push(n)}
  if(X.length>400){
    const b=M.ols(X,y,1e-5),fm=new Map();let mu=0;
    X.forEach((x,i)=>{const f=M.dot(x,b);fm.set(ns[i],f);mu+=f});mu/=X.length;
    const q=n=>{const f=fm.get(n);return f?A(n)/(f/mu):NaN};
    const k2=knots(q);if(k2.length)kn=k2;
  }
  const last=kn[kn.length-1],hist=kn.length>1?last[1]/kn[kn.length-2][1]-1:0;
  const Lc=last[1]*Math.pow(1+hist,(cut-last[0])/365),memo=new Map();
  const f=n=>{
    if(n<=last[0])return interp(kn,n);
    if(n<=cut)return last[1]*Math.pow(1+hist,(n-last[0])/365);
    let v=memo.get(n);if(v!==undefined)return v;
    const p=n-1>cut?f(n-1):Lc;v=p*Math.pow(1+growthOf(ymd(n)[0],hist),1/365);memo.set(n,v);return v;
  };
  f.hist=hist;f.last=[cut,Lc];
  return f;
}

// ---------- 특징 ----------
const te=(a,b,c)=>.6*a+.3*b+.1*c;
function regX(c,T,ap){
  const e=ap?te(T.p0,T.p1,T.p2):te(T.a0,T.a1,T.a2),h=Math.max(16-e,0)/10,k=Math.max(e-21,0)/5,kx=Math.max(T.x-31,0)/3,w=c.w;
  return[1,+(w===1),+(w===2),+(w===3),+(w===4),+(w===5),+(w===6),c.hol,c.sc,c.bridge,c.sl,c.ye,c.s1,c.c1,c.s2,c.c2,h,h*h,k,k*k,kx,h*c.offd,k*c.offd];
}
function linX(c){const w=c.w;return[1,+(w===1),+(w===2),+(w===3),+(w===4),+(w===5),+(w===6),c.hol,c.sc,c.bridge,c.sl,c.ye,c.s1,c.c1,c.s2,c.c2,c.s3,c.c3]}
function treeX(c,T){return[c.doy,c.w,c.hol,c.sc,c.bridge,c.sl,c.ye,te(T.a0,T.a1,T.a2),T.a0,T.x,T.i,T.a1]}
function hybX(c,T){return[c.doy,c.w,c.offd,c.sc,te(T.a0,T.a1,T.a2),T.x,T.i,T.a1]}
function nnX(c,T,z1,z2,z7,z364){const e=te(T.a0,T.a1,T.a2),w=c.w;return[z1,z2,z7,z364,+(w===1),+(w===2),+(w===3),+(w===4),+(w===5),+(w===6),c.hol,c.sc,c.bridge,c.sl,c.ye,c.s1,c.c1,Math.max(16-e,0)/10,Math.max(e-21,0)/5]}

// ---------- 모형 ----------
const NAMES=['기온 고려 Reg-ARIMA','체감온도 고려 Reg-ARIMA','NNAR','Random Forest','XGBoost','시계열+RF Hybrid'];
function fitReg(rows,ap){
  const X=rows.map(r=>regX(r.c,r.T,ap)),y=rows.map(r=>r.r),b=M.ols(X,y,1e-5);
  const e=rows.map((r,i)=>y[i]-M.dot(X[i],b));
  // AR(2) 오차: 연속한 날짜끼리만
  const Z=[],t=[];for(let i=2;i<rows.length;i++)if(rows[i].n-rows[i-2].n===2){Z.push([e[i-1],e[i-2]]);t.push(e[i])}
  let ph=[0,0];
  if(Z.length>30){const A=[[0,0],[0,0]],v=[0,0];Z.forEach((z,i)=>{A[0][0]+=z[0]*z[0];A[0][1]+=z[0]*z[1];A[1][1]+=z[1]*z[1];v[0]+=z[0]*t[i];v[1]+=z[1]*t[i]});A[1][0]=A[0][1];ph=M.solve(A,v);
    if(Math.abs(ph[0])+Math.abs(ph[1])>=.98){const s=.97/(Math.abs(ph[0])+Math.abs(ph[1]));ph=ph.map(p=>p*s)}}
  const L=rows.length,e1=e[L-1],e2=e[L-2];
  return{sim(seq){let p1=e1,p2=e2;return seq.map(q=>{const r=ph[0]*p1+ph[1]*p2;p2=p1;p1=r;return M.dot(regX(q.c,q.T,ap),b)+r})},info:`AR 계수 ${ph.map(v=>v.toFixed(2)).join(', ')}`};
}
function fitNNAR(rows,R,cut){
  const ys=rows.map(r=>r.r),mu=M.mean(ys),sd=M.std(ys)||1,z=k=>{const v=R.get(k);return v===undefined?0:(v-mu)/sd};
  const X=rows.map(r=>nnX(r.c,r.T,z(r.n-1),z(r.n-2),z(r.n-7),z(r.n-364))),y=ys.map(v=>(v-mu)/sd);
  const nets=[1,2,3].map(s=>M.mlpFit(X,y,{hidden:12,epochs:70,lr:.006,batch:32,seed:s*97}));
  return{sim(seq){
    const pr=[],zz=k=>k<=cut?z(k):(pr[k-cut-1]??0);
    return seq.map(q=>{const x=nnX(q.c,q.T,zz(q.n-1),zz(q.n-2),zz(q.n-7),zz(q.n-364));let s=0;for(const m of nets)s+=M.mlpPredict(m,x);s/=nets.length;pr.push(s);return mu+sd*s})
  },info:'은닉 12, 신경망 3개 평균'};
}
function fitRF(rows){const m=M.rfFit(rows.map(r=>treeX(r.c,r.T)),rows.map(r=>r.r),{trees:60,depth:10,minLeaf:5,seed:7});return{sim:seq=>seq.map(q=>M.rfPredict(m,treeX(q.c,q.T))),info:'나무 60, 깊이 10'}}
function fitXGB(rows){const m=M.xgbFit(rows.map(r=>treeX(r.c,r.T)),rows.map(r=>r.r),{rounds:220,eta:.06,depth:4,minChild:8,lambda:1});return{sim:seq=>seq.map(q=>M.xgbPredict(m,treeX(q.c,q.T))),info:'220회, 깊이 4, η 0.06'}}
function fitHyb(rows){
  const X=rows.map(r=>linX(r.c)),y=rows.map(r=>r.r),b=M.ols(X,y,1e-5),res=y.map((v,i)=>v-M.dot(X[i],b));
  const m=M.rfFit(rows.map(r=>hybX(r.c,r.T)),res,{trees:50,depth:9,minLeaf:6,seed:11});
  return{sim:seq=>seq.map(q=>M.dot(linX(q.c),b)+M.rfPredict(m,hybX(q.c,q.T))),info:'조화회귀 + 잔차 RF 50'};
}
function fitModel(k,rows,R,cut){return k===0?fitReg(rows,false):k===1?fitReg(rows,true):k===2?fitNNAR(rows,R,cut):k===3?fitRF(rows):k===4?fitXGB(rows):fitHyb(rows)}

// 학습 행 만들기
function trainRows(cut,L,key,years){
  const rows=[],R=new Map();
  for(const[n,v]of DM)if(n<=cut&&isFinite(v[key]))R.set(n,v[key]/L(n));
  const t=k=>TM.get(k);
  for(let n=cut-Math.round(years*365.25)+1;n<=cut;n++){
    const v=DM.get(n),T0=t(n);if(!v||!isFinite(v[key])||!T0)continue;
    const T1=t(n-1)||T0,T2=t(n-2)||T1;
    rows.push({n,c:cal(n),T:{a0:T0.a,a1:T1.a,a2:T2.a,x:T0.x,i:T0.i,p0:T0.p,p1:T1.p,p2:T2.p},r:R.get(n)});
  }
  return{rows,R};
}
// 시나리오 기온 열
function scenSeq(cut,end,s,warm,useFut){
  const g=n=>{if(n<=cut||(useFut&&TM.has(n)))return TM.get(n)||histT(s,n,warm);return s===null?(TM.get(n)||histT(ymd(n)[0]-1,n,0)):histT(s,n,warm)};
  const seq=[];let p2=g(cut-1),p1=g(cut);
  for(let n=cut+1;n<=end;n++){const q=g(n);seq.push({n,c:cal(n),T:{a0:q.a,a1:p1.a,a2:p2.a,x:q.x,i:q.i,p0:q.p,p1:p1.p,p2:p2.p},ta:q.a});p2=p1;p1=q}
  return seq;
}

// ---------- 집계 ----------
function wq(vals,w,q){const ix=vals.map((_,i)=>i).sort((a,b)=>vals[a]-vals[b]);let c=0;for(const i of ix){c+=w[i];if(c>=q-1e-9)return vals[i]}return vals[ix[ix.length-1]]}
function weeksOf(months){
  const out=[];
  for(const mk of months){
    const y=+mk.slice(0,4),m=+mk.slice(5,7),first=Math.round(Date.UTC(y,m-1,1)/D),last=Math.round(Date.UTC(y,m,0)/D);
    // 목요일이 그 달에 있는 일~토 주
    let thu=first;while(dowOf(thu)!==4)thu++;
    let i=1;for(;thu<=last;thu+=7,i++)out.push({mk,i,s:thu-4,e:thu+2});
  }
  return out;
}
function sumw(v,w){let s=0;for(let i=0;i<v.length;i++)s+=v[i]*w[i];return s}

function stats(A,X,S,H,cut,actA,actX,weights,qOf,months,weeks){
  const mon={},wk=[];
  const get=(arr,act,s,n)=>{const h=n-cut-1;return h>=0&&h<H?arr[s*H+h]:act(n)};
  for(const mk of months){
    const y=+mk.slice(0,4),m=+mk.slice(5,7),a=Math.round(Date.UTC(y,m-1,1)/D),b=Math.round(Date.UTC(y,m,0)/D);
    const av=new Float64Array(S),mx=new Float64Array(S);
    for(let s=0;s<S;s++){let sum=0,c=0,top=-Infinity;for(let n=a;n<=b;n++){const p=get(A,actA,s,n),q=get(X,actX,s,n);if(isFinite(p)){sum+=p;c++}if(isFinite(q)&&q>top)top=q}av[s]=sum/c;mx[s]=top}
    const w=weights(mk),q=qOf(m),days=b-a+1;
    mon[mk]={avg:sumw(av,w),avgLo:wq(av,w,.1),avgHi:wq(av,w,.9),max:wq(mx,w,q),maxMed:wq(mx,w,.5),maxLo:wq(mx,w,.1),maxHi:wq(mx,w,.9),gwh:sumw(av,w)*days*24,days,act:a<=cut?Math.min(b,cut)-a+1:0};
  }
  for(const k of weeks){
    const mx=new Float64Array(S);
    for(let s=0;s<S;s++){let top=-Infinity;for(let n=k.s;n<=k.e;n++){const q=get(X,actX,s,n);if(isFinite(q)&&q>top)top=q}mx[s]=top}
    const w=weights(k.mk),q=qOf(+k.mk.slice(5,7));
    wk.push({mk:k.mk,i:k.i,s:ds(k.s),e:ds(k.e),max:wq(mx,w,q),med:wq(mx,w,.5),lo:wq(mx,w,.1),hi:wq(mx,w,.9),act:k.s<=cut});
  }
  for(const mk of months){const w=wk.filter(x=>x.mk===mk);mon[mk].maxW=w.length?Math.max(...w.map(x=>x.max)):mon[mk].max}
  return{mon,wk};
}

// ---------- 실행 ----------
function prep(msg){
  cfg=msg.cfg;setHolidays(cfg.holAdd,cfg.holDel);setTemps(msg.temps);
  DM=new Map();const d=msg.days;
  for(let i=0;i<d.n.length;i++)DM.set(d.n[i],{A:d.A[i],X:d.X[i],tA:d.tA[i],tX:d.tX[i],mA:d.mA[i],mX:d.mX[i]});
}
// 기준 계열(A,X)은 메인 스레드가 시장/총수요 중 고른 값
function scenarios(cut,end){
  const yrs=new Map();for(const n of TM.keys()){const y=ymd(n)[0];yrs.set(y,(yrs.get(y)||0)+1)}
  let cand=[...yrs].filter(([y,c])=>c>=350).map(([y])=>y).sort((a,b)=>a-b);
  cand=cand.slice(-cfg.nScen);
  let warm=0;
  if(cfg.warmAdj&&cand.length>=8){const xs=[],ys=[];for(const y of cand){let s=0,c=0;for(const[n,v]of TM)if(ymd(n)[0]===y){s+=v.a;c++}xs.push(y);ys.push(s/c)}
    const mx=M.mean(xs),my=M.mean(ys);let a=0,b=0;xs.forEach((x,i)=>{a+=(x-mx)*(ys[i]-my);b+=(x-mx)**2});warm=Math.max(0,Math.min(.08,a/b))}
  return{years:cand.length?cand:[null],warm};
}
function run(msg){
  prep(msg);
  const cut=dn(cfg.cut),end=dn(cfg.end),H=end-cut,{years,warm}=scenarios(cut,end),S=years.length;
  const growthOf=(y,h)=>cfg.growth[y]!==undefined?cfg.growth[y]/100:(cfg.growthDefault!==undefined?cfg.growthDefault/100:h);
  const L=level(cut,growthOf);if(!L)throw new Error('수준 추정에 필요한 1년치 일평균 수요가 없습니다');
  const seqs=years.map(s=>scenSeq(cut,end,s,warm,cfg.useFut));
  const Lf=new Float64Array(H);for(let h=0;h<H;h++)Lf[h]=L(cut+1+h);
  // 시나리오 가중치
  const months=[];for(let n=cut+1;n<=end;n++){const k=mkey(n);if(months[months.length-1]!==k)months.push(k)}
  const weeks=weeksOf(months).filter(w=>w.e>cut);
  const scenInfo={},W=new Map();
  for(const mk of cfg.outMonths){
    const tm=seqs.map(sq=>{let s=0,c=0;for(const q of sq)if(mkey(q.n)===mk){s+=q.ta;c++}return c?s/c:NaN});
    const ix=tm.map((_,i)=>i).sort((a,b)=>tm[a]-tm[b]),ter=new Array(S);ix.forEach((i,r)=>ter[i]=r<S/3?0:r<2*S/3?1:2);
    const p=(cfg.kma[mk]||[33.3,33.4,33.3]).map(Number),cnt=[0,0,0];ter.forEach(t=>cnt[t]++);const tot=p.reduce((a,b)=>a+b,0)||1;
    const w=ter.map(t=>cnt[t]?p[t]/tot/cnt[t]:0);W.set(mk,w);
    const cl=tm.slice().sort((a,b)=>a-b);
    scenInfo[mk]={list:years.map((y,i)=>({y,t:tm[i],ter:ter[i],w:w[i]})),cut1:cl[Math.floor(S/3)],cut2:cl[Math.floor(2*S/3)]};
  }
  const eq=new Array(S).fill(1/S),weights=mk=>W.get(mk)||eq,qOf=m=>PEAKM.includes(m)?cfg.qPeak/100:cfg.qBase/100;
  const out={models:[],S,years,warm,H,months,level:{last:L.last[1],at:ds(L.last[0]),hist:L.hist},scenInfo};
  const keys=[['A','avg'],['X','max']],sims={A:[],X:[]};
  const total=cfg.models.length*2;let done=0;
  for(const k of cfg.models){
    const info=[];
    for(const[key]of keys){
      prog(done/total,`${NAMES[k]} 학습 (${key==='A'?'일평균':'일최대'})`);
      const{rows,R}=trainRows(cut,L,key,cfg.trainYears);
      if(rows.length<200)throw new Error('학습 자료가 너무 적습니다(기온·수요가 모두 있는 날 200일 이상 필요)');
      const m=fitModel(k,rows,R,cut);info.push(m.info);
      const arr=new Float32Array(S*H);
      seqs.forEach((sq,s)=>{const r=m.sim(sq);for(let h=0;h<H;h++)arr[s*H+h]=r[h]*Lf[h]});
      sims[key].push(arr);done++;
    }
    out.models.push({k,name:NAMES[k],info:info[0]});
  }
  prog(.98,'집계');
  // 앙상블: 모형별 일별 값 평균
  const ens=key=>{const a=new Float32Array(S*H);for(const s of sims[key])for(let i=0;i<a.length;i++)a[i]+=s[i]/sims[key].length;return a};
  const EA=ens('A'),EX=ens('X');
  // 시장/총수요 변환: 최근 1년 월별 (총수요-시장수요) 차이에 BTM 증가율을 곱함
  const gap={A:new Float64Array(13),X:new Float64Array(13)},gc=new Float64Array(13);let hasT=false;
  for(let n=cut-364;n<=cut;n++){const v=DM.get(n);if(v&&isFinite(v.tA)&&isFinite(v.mA)){const m=ymd(n)[1];gap.A[m]+=v.tA-v.mA;gap.X[m]+=v.tX-v.mX;gc[m]++;hasT=true}}
  for(let m=1;m<=12;m++)if(gc[m]){gap.A[m]/=gc[m];gap.X[m]/=gc[m]}
  const conv=(arr,key,sign)=>{const a=new Float32Array(arr.length);for(let h=0;h<H;h++){const n=cut+1+h,g=gap[key][ymd(n)[1]]*Math.pow(1+cfg.btmG/100,(h+1)/365);for(let s=0;s<S;s++)a[s*H+h]=arr[s*H+h]+sign*g}return a};
  const act=f=>n=>{const v=DM.get(n);return v?v[f]:NaN};
  const base=cfg.base,other=base==='tot'?'mkt':'tot',sign=base==='tot'?-1:1;
  const fA=base==='tot'?'tA':'mA',fX=base==='tot'?'tX':'mX',oA=base==='tot'?'mA':'tA',oX=base==='tot'?'mX':'tX';
  const pack=(A,X)=>{const r={};r[base]=stats(A,X,S,H,cut,act(fA),act(fX),weights,qOf,months,weeks);if(hasT)r[other]=stats(conv(A,'A',sign),conv(X,'X',sign),S,H,cut,act(oA),act(oX),weights,qOf,months,weeks);return r};
  out.models.forEach((m,i)=>m.res=pack(sims.A[i],sims.X[i]));
  out.ens=pack(EA,EX);
  out.hasT=hasT;
  // 대상월 일별 경로(앙상블, 가중 평균·분위) : 그림용
  const path=[];for(let h=0;h<H&&h<75;h++){const n=cut+1+h,w=weights(mkey(n)),vx=[],va=[];for(let s=0;s<S;s++){vx.push(EX[s*H+h]);va.push(EA[s*H+h])}path.push({d:ds(n),x:sumw(vx,w),xl:wq(vx,w,.1),xh:wq(vx,w,.9),a:sumw(va,w)})}
  out.path=path;
  prog(1,'완료');
  return out;
}

// 사후 검증: 지난 K개월을 각 달 시작 gap일 전 시점에서 실측 기온으로 예측
function backtest(msg){
  prep(msg);
  const last=Math.max(...DM.keys());let[y,m]=ymd(last);
  if(ymd(last+1)[2]!==1){m--;if(!m){m=12;y--}}
  const res=[],K=cfg.btK,gap=cfg.btGap,tot=K*cfg.models.length*2;let done=0;
  for(let k=K-1;k>=0;k--){
    let yy=y,mm=m-k;while(mm<1){mm+=12;yy--}
    const mk=`${yy}-${String(mm).padStart(2,'0')}`,a=Math.round(Date.UTC(yy,mm-1,1)/D),b=Math.round(Date.UTC(yy,mm,0)/D),cut=a-gap,H=b-cut;
    const L=level(cut,(yr,h)=>h);if(!L)continue;
    const seq=scenSeq(cut,b,null,0,true),Lf=seq.map(q=>L(q.n)),weeks=weeksOf([mk]);
    const actA=n=>DM.get(n)?.A,actX=n=>DM.get(n)?.X;
    let aA=0,c=0,aX=-Infinity;for(let n=a;n<=b;n++){const v=DM.get(n);if(v&&isFinite(v.A)){aA+=v.A;c++;if(v.X>aX)aX=v.X}}
    if(c<b-a+1)continue;aA/=c;
    const row={mk,actA:aA,actX:aX,cut:ds(cut),m:[]},PA=[],PX=[];
    for(const mi of cfg.models){
      const p={};
      for(const key of['A','X']){
        prog(done/tot,`${mk} 검증: ${NAMES[mi]}`);
        const{rows,R}=trainRows(cut,L,key,cfg.trainYears);const md=fitModel(mi,rows,R,cut);
        p[key]=Float32Array.from(md.sim(seq),(r,h)=>r*Lf[h]);done++;
      }
      PA.push(p.A);PX.push(p.X);
    }
    const one=(A,X)=>{const st=stats(A,X,1,H,cut,actA,actX,()=>[1],()=>.5,[mk],weeks);const mo=st.mon[mk];
      let e=0,cw=0;st.wk.forEach(w=>{let t=-Infinity;for(let n=dn(w.s);n<=dn(w.e);n++){const v=DM.get(n);if(v&&v.X>t)t=v.X}if(isFinite(t)){e+=Math.abs(w.max-t)/t;cw++}});
      return{eA:(mo.avg-aA)/aA*100,eX:(mo.max-aX)/aX*100,wk:cw?e/cw*100:NaN}};
    cfg.models.forEach((mi,i)=>row.m.push(Object.assign({k:mi},one(PA[i],PX[i]))));
    const avg=list=>{const o=new Float32Array(H);for(const l of list)for(let i=0;i<H;i++)o[i]+=l[i]/list.length;return o};
    row.ens=one(avg(PA),avg(PX));
    res.push(row);
  }
  prog(1,'완료');
  return{rows:res,names:NAMES};
}

onmessage=e=>{
  try{postMessage({type:'res',cmd:e.data.cmd,id:e.data.id,out:e.data.cmd==='bt'?backtest(e.data):run(e.data)})}
  catch(err){postMessage({type:'err',id:e.data.id,msg:String(err&&err.message||err)})}
};
