// 예측 모형 수학 함수: 최소제곱(릿지), AR(1), 랜덤 포레스트, XGBoost(히스토그램), 신경망(NNAR용 MLP)
(function(G){
const M={};

// ---------- 난수(재현 가능) ----------
M.rng=function(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}};

// ---------- 선형대수 ----------
M.solve=function(A,b){
  const n=b.length;A=A.map(r=>r.slice());b=b.slice();
  for(let c=0;c<n;c++){
    let p=c;for(let r=c+1;r<n;r++)if(Math.abs(A[r][c])>Math.abs(A[p][c]))p=r;
    [A[c],A[p]]=[A[p],A[c]];[b[c],b[p]]=[b[p],b[c]];
    const v=A[c][c]||1e-12;
    for(let r=c+1;r<n;r++){const k=A[r][c]/v;if(!k)continue;for(let j=c;j<n;j++)A[r][j]-=k*A[c][j];b[r]-=k*b[c]}
  }
  const x=Array(n).fill(0);
  for(let c=n-1;c>=0;c--){let s=b[c];for(let j=c+1;j<n;j++)s-=A[c][j]*x[j];x[c]=s/(A[c][c]||1e-12)}
  return x;
};
// 릿지 최소제곱(첫 열 절편은 벌점 없음)
M.ols=function(X,y,lam=1e-4){
  const k=X[0].length,A=Array.from({length:k},()=>new Float64Array(k)),b=new Float64Array(k);
  for(let i=0;i<X.length;i++){const x=X[i],yi=y[i];for(let p=0;p<k;p++){const xp=x[p];if(!xp)continue;b[p]+=xp*yi;const Ap=A[p];for(let q=p;q<k;q++)Ap[q]+=xp*x[q]}}
  for(let p=0;p<k;p++)for(let q=0;q<p;q++)A[p][q]=A[q][p];
  for(let p=1;p<k;p++)A[p][p]+=lam*X.length;
  return M.solve(A.map(r=>Array.from(r)),Array.from(b));
};
M.dot=(x,b)=>{let s=0;for(let i=0;i<x.length;i++)s+=x[i]*b[i];return s};
// 잔차의 AR(1) 계수
M.ar1=function(e){let n=0,d=0;for(let i=1;i<e.length;i++){n+=e[i]*e[i-1];d+=e[i-1]*e[i-1]}return d?Math.max(-.99,Math.min(.99,n/d)):0};

// ---------- 히스토그램 구간화(트리 모형 공통) ----------
function binOf(c,x){let lo=0,hi=c.length;while(lo<hi){const m=(lo+hi)>>1;if(x<c[m])hi=m;else lo=m+1}return lo}
function makeBins(X,nb){
  const F=X[0].length,cuts=[],B=[];
  for(let f=0;f<F;f++){
    const v=Float64Array.from(X,r=>r[f]).sort(),c=[];
    for(let b=1;b<nb;b++){const q=v[Math.floor(b*v.length/nb)];if(!c.length||q>c[c.length-1])c.push(q)}
    cuts.push(c);B.push(Uint8Array.from(X,r=>binOf(c,r[f])));
  }
  return{cuts,B,F};
}
function walk(t,x){while(t.v===undefined)t=x[t.f]<t.t?t.l:t.r;return t.v}

// ---------- XGBoost(제곱오차, 2차 근사, L2 잎 정규화, 최소 잎 가중치) ----------
M.xgbFit=function(X,y,o){
  o=Object.assign({rounds:250,eta:.06,depth:4,lambda:1,gamma:0,minChild:5,bins:64},o);
  const n=X.length,{cuts,B,F}=makeBins(X,o.bins);
  const base=y.reduce((p,q)=>p+q,0)/n,pred=new Float64Array(n).fill(base),g=new Float64Array(n),trees=[];
  const leaf=(G,H)=>-G/(H+o.lambda)*o.eta;
  function build(rows,d){
    let Gs=0;for(const i of rows)Gs+=g[i];const H=rows.length;
    if(d>=o.depth||H<2*o.minChild)return{v:leaf(Gs,H)};
    const parent=Gs*Gs/(H+o.lambda);let best=null;
    for(let f=0;f<F;f++){
      const nb=cuts[f].length+1,hg=new Float64Array(nb),hh=new Float64Array(nb),bf=B[f];
      for(const i of rows){hg[bf[i]]+=g[i];hh[bf[i]]++}
      let GL=0,HL=0;
      for(let b=0;b<nb-1;b++){GL+=hg[b];HL+=hh[b];const HR=H-HL;if(HL<o.minChild)continue;if(HR<o.minChild)break;
        const GR=Gs-GL,gain=.5*(GL*GL/(HL+o.lambda)+GR*GR/(HR+o.lambda)-parent)-o.gamma;
        if(gain>0&&(!best||gain>best.gain))best={gain,f,b}}
    }
    if(!best)return{v:leaf(Gs,H)};
    const L=[],R=[];for(const i of rows)(B[best.f][i]<=best.b?L:R).push(i);
    return{f:best.f,t:cuts[best.f][best.b],l:build(L,d+1),r:build(R,d+1)};
  }
  const all=Array.from({length:n},(_,i)=>i);
  for(let k=0;k<o.rounds;k++){
    for(let i=0;i<n;i++)g[i]=pred[i]-y[i];
    const t=build(all,0);trees.push(t);
    for(let i=0;i<n;i++)pred[i]+=walk(t,X[i]);
  }
  return{base,trees};
};
M.xgbPredict=(m,x)=>{let s=m.base;for(const t of m.trees)s+=walk(t,x);return s};

// ---------- 랜덤 포레스트(부트스트랩, 분할마다 무작위 특징 부분집합) ----------
M.rfFit=function(X,y,o){
  const F0=X[0].length;
  o=Object.assign({trees:80,depth:10,minLeaf:5,mtry:Math.max(2,Math.ceil(F0/3)),bins:32,seed:1},o);
  const n=X.length,{cuts,B,F}=makeBins(X,o.bins),rnd=M.rng(o.seed),trees=[];
  function build(rows,d){
    let S=0;for(const i of rows)S+=y[i];const N=rows.length,mean=S/N;
    if(d>=o.depth||N<2*o.minLeaf)return{v:mean};
    const feats=[];const pool=Array.from({length:F},(_,i)=>i);
    for(let k=0;k<o.mtry&&pool.length;k++)feats.push(pool.splice(Math.floor(rnd()*pool.length),1)[0]);
    let best=null;const parent=S*S/N;
    for(const f of feats){
      const nb=cuts[f].length+1,hs=new Float64Array(nb),hn=new Float64Array(nb),bf=B[f];
      for(const i of rows){hs[bf[i]]+=y[i];hn[bf[i]]++}
      let SL=0,NL=0;
      for(let b=0;b<nb-1;b++){SL+=hs[b];NL+=hn[b];const NR=N-NL;if(NL<o.minLeaf)continue;if(NR<o.minLeaf)break;
        const SR=S-SL,gain=SL*SL/NL+SR*SR/NR-parent;if(gain>1e-12&&(!best||gain>best.gain))best={gain,f,b}}
    }
    if(!best)return{v:mean};
    const L=[],R=[];for(const i of rows)(B[best.f][i]<=best.b?L:R).push(i);
    return{f:best.f,t:cuts[best.f][best.b],l:build(L,d+1),r:build(R,d+1)};
  }
  for(let k=0;k<o.trees;k++){const rows=new Array(n);for(let i=0;i<n;i++)rows[i]=Math.floor(rnd()*n);trees.push(build(rows,0))}
  return{trees};
};
M.rfPredict=(m,x)=>{let s=0;for(const t of m.trees)s+=walk(t,x);return s/m.trees.length};

// ---------- 신경망(은닉층 1개, tanh, Adam) : NNAR 구성요소 ----------
M.mlpFit=function(X,y,o){
  o=Object.assign({hidden:10,epochs:120,lr:.005,batch:64,seed:1,l2:1e-4},o);
  const n=X.length,F=X[0].length,H=o.hidden,rnd=M.rng(o.seed),gs=()=>Math.sqrt(-2*Math.log(rnd()+1e-12))*Math.cos(2*Math.PI*rnd());
  const W1=new Float64Array(H*F).map(()=>gs()*Math.sqrt(1/F)),b1=new Float64Array(H),W2=new Float64Array(H).map(()=>gs()*Math.sqrt(1/H));let b2=0;
  const P=[W1,b1,W2],m=P.map(a=>new Float64Array(a.length)),v=P.map(a=>new Float64Array(a.length));let mb2=0,vb2=0,t=0;
  const gW1=new Float64Array(H*F),gb1=new Float64Array(H),gW2=new Float64Array(H),h=new Float64Array(H),idx=Array.from({length:n},(_,i)=>i);
  for(let ep=0;ep<o.epochs;ep++){
    for(let i=n-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[idx[i],idx[j]]=[idx[j],idx[i]]}
    for(let s=0;s<n;s+=o.batch){
      gW1.fill(0);gb1.fill(0);gW2.fill(0);let gb2=0;const e=Math.min(n,s+o.batch),bs=e-s;
      for(let q=s;q<e;q++){
        const x=X[idx[q]];let out=b2;
        for(let k=0;k<H;k++){let a=b1[k];const o2=k*F;for(let f=0;f<F;f++)a+=W1[o2+f]*x[f];h[k]=Math.tanh(a);out+=W2[k]*h[k]}
        const d=(out-y[idx[q]])/bs;gb2+=d;
        for(let k=0;k<H;k++){gW2[k]+=d*h[k];const dh=d*W2[k]*(1-h[k]*h[k]);gb1[k]+=dh;const o2=k*F;for(let f=0;f<F;f++)gW1[o2+f]+=dh*x[f]}
      }
      t++;const c1=1-.9**t,c2=1-.999**t;
      [[W1,gW1,0],[b1,gb1,1],[W2,gW2,2]].forEach(([w,g,k])=>{const mm=m[k],vv=v[k];for(let i=0;i<w.length;i++){const gi=g[i]+(k!==1?o.l2*w[i]:0);mm[i]=.9*mm[i]+.1*gi;vv[i]=.999*vv[i]+.001*gi*gi;w[i]-=o.lr*(mm[i]/c1)/(Math.sqrt(vv[i]/c2)+1e-8)}});
      mb2=.9*mb2+.1*gb2;vb2=.999*vb2+.001*gb2*gb2;b2-=o.lr*(mb2/c1)/(Math.sqrt(vb2/c2)+1e-8);
    }
  }
  return{W1,b1,W2,b2,F,H};
};
M.mlpPredict=(m,x)=>{let out=m.b2;for(let k=0;k<m.H;k++){let a=m.b1[k];const o=k*m.F;for(let f=0;f<m.F;f++)a+=m.W1[o+f]*x[f];out+=m.W2[k]*Math.tanh(a)}return out};

// ---------- 통계 ----------
M.quantile=(arr,q)=>{const a=Float64Array.from(arr).sort(),p=(a.length-1)*q,i=Math.floor(p);return i+1<a.length?a[i]+(a[i+1]-a[i])*(p-i):a[i]};
M.mean=a=>{let s=0;for(const v of a)s+=v;return s/a.length};
M.std=a=>{const m=M.mean(a);let s=0;for(const v of a)s+=(v-m)**2;return Math.sqrt(s/a.length)};

G.M=M;
})(self);
