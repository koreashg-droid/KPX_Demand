// 머신러닝 모형: XGBoost 방식 그래디언트 부스팅(히스토그램), LSTM(TensorFlow.js), Chronos-Bolt(ONNX Runtime Web)
(function(){
const ML={};

// ---------- XGBoost (hist) : 제곱오차, 2차 근사, L2 잎 정규화(lambda), 분할 최소 이득(gamma), 최소 잎 가중치(min_child_weight) ----------
function cutsFor(col,nb){
  const v=Float64Array.from(col).sort(),c=[];
  for(let b=1;b<nb;b++){const q=v[Math.floor(b*v.length/nb)];if(!c.length||q>c[c.length-1])c.push(q)}
  return c;
}
function binOf(cuts,x){let lo=0,hi=cuts.length;while(lo<hi){const m=(lo+hi)>>1;if(x<cuts[m])hi=m;else lo=m+1}return lo}
ML.xgbFit=function(X,y,o){
  o=Object.assign({rounds:300,eta:.08,depth:5,lambda:1,gamma:0,minChild:5,bins:64},o);
  const n=X.length,F=X[0].length,cuts=[],B=[];
  for(let f=0;f<F;f++){const c=cutsFor(X.map(r=>r[f]),o.bins);cuts.push(c);B.push(Uint8Array.from(X,r=>binOf(c,r[f])))}
  const base=y.reduce((p,q)=>p+q,0)/n,pred=new Float64Array(n).fill(base),g=new Float64Array(n),trees=[];
  const leaf=(G,H)=>-G/(H+o.lambda)*o.eta;
  function build(rows,d){
    let G=0;for(const i of rows)G+=g[i];const H=rows.length;
    if(d>=o.depth||H<2*o.minChild)return{v:leaf(G,H)};
    const parent=G*G/(H+o.lambda);let best=null;
    for(let f=0;f<F;f++){
      const nb=cuts[f].length+1,hg=new Float64Array(nb),hh=new Float64Array(nb),bf=B[f];
      for(const i of rows){hg[bf[i]]+=g[i];hh[bf[i]]++}
      let GL=0,HL=0;
      for(let b=0;b<nb-1;b++){
        GL+=hg[b];HL+=hh[b];const HR=H-HL;
        if(HL<o.minChild)continue;if(HR<o.minChild)break;
        const GR=G-GL,gain=.5*(GL*GL/(HL+o.lambda)+GR*GR/(HR+o.lambda)-parent)-o.gamma;
        if(gain>0&&(!best||gain>best.gain))best={gain,f,b};
      }
    }
    if(!best)return{v:leaf(G,H)};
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
function walk(t,x){while(t.v===undefined)t=x[t.f]<t.t?t.l:t.r;return t.v}
ML.xgbPredict=(m,x)=>m.trees.reduce((p,t)=>p+walk(t,x),m.base);

// ---------- 라이브러리 지연 로딩 ----------
const loaded={};
function load(src){return loaded[src]||(loaded[src]=new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>{delete loaded[src];no(new Error(src+' 로딩 실패'))};document.head.appendChild(s)}))}

// ---------- LSTM ----------
ML.TFJS='vendor/tf.min.js';
ML.lstmFit=async function(seqs,ys,o){
  await load(ML.TFJS);const tf=window.tf;
  o=Object.assign({units:32,epochs:30,batch:64,lr:.01,onEpoch:null},o);
  const L=seqs[0].length,F=seqs[0][0].length;
  const m=tf.sequential();
  m.add(tf.layers.lstm({units:o.units,inputShape:[L,F],kernelInitializer:tf.initializers.glorotUniform({seed:7}),recurrentInitializer:tf.initializers.orthogonal({seed:11})}));
  m.add(tf.layers.dense({units:16,activation:'relu',kernelInitializer:tf.initializers.glorotUniform({seed:13})}));
  m.add(tf.layers.dense({units:1,kernelInitializer:tf.initializers.glorotUniform({seed:17})}));
  m.compile({optimizer:tf.train.adam(o.lr),loss:'meanSquaredError'});
  const xs=tf.tensor3d(seqs),yt=tf.tensor2d(ys,[ys.length,1]);
  await m.fit(xs,yt,{epochs:o.epochs,batchSize:o.batch,shuffle:false,verbose:0,callbacks:{onEpochEnd:async(e,l)=>{o.onEpoch&&o.onEpoch(e+1,o.epochs,l.loss);await tf.nextFrame()}}});
  xs.dispose();yt.dispose();
  return m;
};
ML.lstmPredict=function(m,seqs){const tf=window.tf;return tf.tidy(()=>Array.from(m.predict(tf.tensor3d(seqs)).dataSync()))};

// ---------- Chronos-Bolt (ONNX) ----------
ML.ORT='ort/ort.wasm.min.js';
ML.CHRONOS='chronos/chronos_bolt_mini_int8.onnx';
ML.QUANTILES=[.1,.2,.3,.4,.5,.6,.7,.8,.9];
let sess=null;
ML.chronosReady=()=>!!sess;
ML.chronosLoad=async function(onProgress){
  if(sess)return sess;
  await load(ML.ORT);const ort=window.ort;
  ort.env.wasm.wasmPaths=new URL('ort/',location.href).href;ort.env.wasm.numThreads=1;
  const r=await fetch(ML.CHRONOS);if(!r.ok)throw new Error('모형 파일 HTTP '+r.status);
  const total=+r.headers.get('content-length')||0,rd=r.body.getReader(),parts=[];let got=0;
  for(;;){const{done,value}=await rd.read();if(done)break;parts.push(value);got+=value.length;onProgress&&onProgress(got,total)}
  const buf=new Uint8Array(got);let p=0;for(const c of parts){buf.set(c,p);p+=c.length}
  sess=await ort.InferenceSession.create(buf,{executionProviders:['wasm']});
  return sess;
};
// context: 과거 부하 배열(최대 2048), H: 예측 시간 수 → {q:[9][H]} (64시간씩 반복, 중앙값을 문맥에 이어 붙임: chronos 파이프라인과 같은 방식)
ML.chronosPredict=async function(context,H){
  const ort=window.ort,q=ML.QUANTILES.map(()=>[]);let ctx=context.slice(-2048);
  while(q[4].length<H){
    const x=new Float32Array(2048).fill(NaN);x.set(ctx,2048-ctx.length);
    const t=new ort.Tensor('float32',x,[1,2048]);
    const out=await sess.run({context:t});
    const v=out.quantile_preds.data,P=out.quantile_preds.dims[2];
    for(let k=0;k<9;k++)for(let j=0;j<P;j++)q[k].push(v[k*P+j]);
    ctx=ctx.concat(Array.from(v.slice(4*P,5*P))).slice(-2048);
  }
  return q.map(a=>a.slice(0,H));
};

window.ML=ML;
})();
