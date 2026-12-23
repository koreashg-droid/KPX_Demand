// 자료: 합성 표본 생성, 파일 읽기(CSV·TSV·XLSX), 열 역할 추정, 일별 집계
(function(G){
const DATA={};
const D=864e5,p2=v=>String(v).padStart(2,'0');
const ds=n=>new Date(n*D).toISOString().slice(0,10);
const dn=s=>Math.round(Date.UTC(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10))/D);
DATA.ds=ds;DATA.dn=dn;
DATA.CITIES=['서울','인천','수원','원주','대전','광주','대구','부산'];

// ---------- 합성 표본(실제 실적 아님) ----------
DATA.sample=function(endStr){
  const rnd=M.rng(20261222),gs=()=>Math.sqrt(-2*Math.log(rnd()+1e-12))*Math.cos(2*Math.PI*rnd());
  const end=dn(endStr),t0=dn('1991-01-01'),d0=dn('2016-01-01');
  const LV={2015:59.5,2016:60.5,2017:62,2018:64,2019:63.8,2020:62.6,2021:65,2022:66.5,2023:66,2024:67.1,2025:67.7,2026:68.6,2027:69.3};
  const CAP={2015:1,2016:1.3,2017:1.9,2018:2.9,2019:4,2020:5.3,2021:6.8,2022:8.2,2023:9.5,2024:10.8,2025:11.8,2026:12.8,2027:13.6};
  const hol=new Set(Object.keys(self.KR_HOL));
  // 8개 도시 평균에 가까운 월 기후값(월 중순 기준) 선형 보간
  const CL=[-.8,1.5,6.5,12.8,18.2,22.4,25.6,26.4,21.8,15.4,8.2,1.5],clim=(n,y)=>{const t=new Date(n*D),m=t.getUTCMonth(),d=t.getUTCDate(),f=(d-15)/30.4,j=f>=0?(m+1)%12:(m+11)%12,w=Math.abs(f);return CL[m]*(1-w)+CL[j]*w};
  const temps=[],days=[];let an=0,mAn={},noise=0;
  for(let n=t0;n<=end;n++){
    const s=ds(n),y=+s.slice(0,4),m=+s.slice(5,7),doy=(n-dn(y+'-01-01'))/365.25,cw=Math.cos(2*Math.PI*(doy-18/365.25));
    const mk=y*100+m;if(mAn[mk]===undefined)mAn[mk]=gs()*.8;
    const cl0=clim(n,y),wn=Math.max(0,Math.min(1,(16-cl0)/16));an=.75*an+gs()*(1.1+1.2*wn);
    const ta=cl0+.028*(y-2010)+mAn[mk]+an,tx=ta+5+gs()*1.2,ti=ta-4.6+gs()*1.2;
    const hu=Math.max(20,Math.min(100,62-14*cw+gs()*9)),wi=Math.max(.3,2.2+.6*cw+Math.abs(gs())*.8);
    temps.push([s,ta,tx,ti,hu,wi]);
    if(n<d0)continue;
    const w=((n+4)%7+7)%7,h=hol.has(s),nm=self.KR_HOL[s]||'',md=m*100+d(s);
    const T1=temps[temps.length-2][1],T2=temps[temps.length-3][1],te=.6*ta+.3*T1+.1*T2;
    const H=Math.max(16-te,0),C=Math.max(te-21,0),offd=w===0||w===6||h;
    const isOff=k=>{const q=ds(k),ww=((k+4)%7+7)%7;return ww===0||ww===6||hol.has(q)};
    let f=[.83,.975,1,1,1,1,.9][w];
    if(h)f=/설날|추석/.test(nm)?.72:.8;
    else if(!offd&&isOff(n-1)&&isOff(n+1))f=.92;
    else if(!offd&&md>=727&&md<=807)f=.95;
    else if(!offd&&(md>=1226||md===102))f=.965;
    const fy=y+(doy-.5),lv=LV[Math.floor(fy)]+(LV[Math.floor(fy)+1]-LV[Math.floor(fy)])*(fy-Math.floor(fy));
    const tf=1+(offd?.8:1)*(.0105*H+.024*C+.0012*C*C);
    noise=.6*noise+gs()*.011;
    const tA=lv*f*tf*(1+noise);
    const r=1.17+.0045*H+.009*C-(offd?.03:0)+gs()*.012,tX=tA*r;
    const cap=CAP[y]+(CAP[y+1]-CAP[y])*doy,sea=[0,.62,.72,.88,1,1,.9,.85,.88,.9,.82,.68,.6][m],cl=.3+.7*rnd();
    const btmMean=cap*sea*cl*.22,summer=m>=6&&m<=9,winter=m<=2||m===12;
    const ph=summer?(C>5&&rnd()<.5?16:15):winter?(rnd()<.75?10:17):11;
    const btmPk=cap*sea*cl*(ph===10?.72:ph===11?.9:ph===15?.68:ph===16?.5:.05);
    const ev=winter?.975:summer?.935:.91,evH=winter?17:19,mid=tX-btmPk,eve=tX*ev-cap*sea*cl*(summer?.04:0);
    const mX=Math.max(mid,eve),mPh=mid>=eve?ph:evH;
    days.push([s,tA-btmMean,mX,mPh,tA,tX,ph]);
  }
  function d(s){return+s.slice(8,10)}
  return finalize(days.map(r=>({d:r[0],mA:r[1],mX:r[2],mPh:r[3],tA:r[4],tX:r[5],tPh:r[6]})),temps.map(r=>({d:r[0],ta:r[1],tx:r[2],ti:r[3],hu:r[4],wi:r[5]})),{},'합성 표본');
};

function finalize(days,temps,hols,label){
  days.sort((a,b)=>a.d<b.d?-1:1);temps.sort((a,b)=>a.d<b.d?-1:1);
  const r=v=>isFinite(v)?Math.round(v*1000)/1000:NaN;
  days.forEach(o=>{for(const k of['mA','mX','tA','tX'])o[k]=r(o[k])});
  temps.forEach(o=>{for(const k of['ta','tx','ti','hu','wi'])o[k]=isFinite(o[k])?Math.round(o[k]*100)/100:NaN});
  return{days,temps,hols,label,hasTot:days.some(o=>isFinite(o.tA)),hasMkt:days.some(o=>isFinite(o.mA)),hasHum:temps.some(o=>isFinite(o.hu)),hasWind:temps.some(o=>isFinite(o.wi))};
}
DATA.finalize=finalize;

// ---------- 파일 읽기 ----------
function csvRows(text){
  const first=text.slice(0,4000).split(/\r?\n/)[0]||'',sep=(first.match(/\t/g)||[]).length>(first.match(/,/g)||[]).length?'\t':(first.match(/;/g)||[]).length>(first.match(/,/g)||[]).length?';':',';
  const rows=[];let row=[],cell='',q=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(q){if(ch==='"'){if(text[i+1]==='"'){cell+='"';i++}else q=false}else cell+=ch;continue}
    if(ch==='"')q=true;else if(ch===sep){row.push(cell);cell=''}
    else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell=''}
    else cell+=ch;
  }
  if(cell!==''||row.length){row.push(cell);rows.push(row)}
  return rows.filter(r=>r.some(c=>c.trim()!==''));
}
// ---------- 엑셀(xlsx) 읽기: 외부 라이브러리 없이 브라우저 내장 압축 해제로 직접 읽음 ----------
const MAXU=300e6;
async function unzip(buf){
  const u8=new Uint8Array(buf),dv=new DataView(buf);
  let e=u8.length-22;while(e>=0&&dv.getUint32(e,true)!==0x06054b50)e--;
  if(e<0)throw new Error('xlsx 파일 형식이 아닙니다. 엑셀에서 xlsx나 CSV로 다시 저장해 주세요.');
  const n=dv.getUint16(e+10,true),files={};let p=dv.getUint32(e+16,true);
  for(let i=0;i<n&&p+46<=u8.length;i++){
    if(dv.getUint32(p,true)!==0x02014b50)break;
    const meth=dv.getUint16(p+10,true),csz=dv.getUint32(p+20,true),usz=dv.getUint32(p+24,true),nl=dv.getUint16(p+28,true),xl=dv.getUint16(p+30,true),cl=dv.getUint16(p+32,true),off=dv.getUint32(p+42,true);
    if(usz>MAXU)throw new Error('파일 안의 시트가 너무 큽니다(300 MB 초과)');
    files[new TextDecoder().decode(u8.subarray(p+46,p+46+nl))]={meth,csz,off};p+=46+nl+xl+cl;
  }
  return async name=>{
    const f=files[name];if(!f)return null;
    const s=f.off+30+dv.getUint16(f.off+26,true)+dv.getUint16(f.off+28,true),data=u8.subarray(s,s+f.csz);
    if(f.meth===0)return new TextDecoder().decode(data);
    if(f.meth!==8)throw new Error('지원하지 않는 압축 방식입니다');
    return new TextDecoder().decode(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  };
}
const unx=s=>s.replace(/&(lt|gt|amp|quot|apos|#x[0-9a-f]+|#\d+);/gi,(m,k)=>k[0]==='#'?String.fromCodePoint(k[1]==='x'||k[1]==='X'?parseInt(k.slice(2),16):+k.slice(1)):{lt:'<',gt:'>',amp:'&',quot:'"',apos:"'"}[k.toLowerCase()]);
const attr=(s,k)=>{const m=s.match(new RegExp('(?:^|\\s)'+k+'="([^"]*)"'));return m?unx(m[1]):null};
const txt=x=>[...x.replace(/<rPh\b[\s\S]*?<\/rPh>/g,'').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m=>unx(m[1])).join('');
const colIx=r=>{let n=0;for(const ch of r.replace(/\d+$/,''))n=n*26+ch.charCodeAt(0)-64;return n-1};
function serial(v,time){const ms=Math.round((v-25569)*864e5/6e4)*6e4,t=new Date(ms).toISOString();return time?t.slice(0,10)+' '+t.slice(11,16):t.slice(0,10)}
async function readXLSX(buf,fname){
  const get=await unzip(buf),wb=await get('xl/workbook.xml');if(!wb)throw new Error('엑셀 통합문서를 찾지 못했습니다');
  const rels=await get('xl/_rels/workbook.xml.rels')||'',rmap={};
  for(const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g))rmap[attr(m[1],'Id')]=attr(m[1],'Target');
  const ss=[],sx=await get('xl/sharedStrings.xml');if(sx)for(const m of sx.matchAll(/<si>([\s\S]*?)<\/si>/g))ss.push(txt(m[1]));
  // 날짜 서식 찾기
  const st=await get('xl/styles.xml')||'',custom={},xf=[];
  for(const m of st.matchAll(/<numFmt\b([^>]*)\/?>/g))custom[attr(m[1],'numFmtId')]=attr(m[1],'formatCode')||'';
  const cx=st.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/);if(cx)for(const m of cx[1].matchAll(/<xf\b([^>]*?)\/?>/g))xf.push(+attr(m[1],'numFmtId')||0);
  const fmt=s=>{const id=xf[s];if(id===undefined)return 0;if((id>=14&&id<=17)||id===22)return id===22?2:1;if(id>=18&&id<=21||id>=45&&id<=47)return 3;const c=(custom[id]||'').replace(/"[^"]*"|\[[^\]]*\]|\\./g,'');return/[yd]/i.test(c)?(/h/i.test(c)?2:1):/h/i.test(c)?3:0};
  const out=[];
  for(const m of wb.matchAll(/<sheet\b([^>]*)\/?>/g)){
    const name=attr(m[1],'name'),t=rmap[attr(m[1],'r:id')];if(!t)continue;
    const x=await get(t.startsWith('/')?t.slice(1):'xl/'+t.replace(/^\.\//,''));if(!x)continue;
    const rows=[];
    for(const r of x.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)){
      const row=[];
      for(const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)){
        const a=c[1],body=c[2]||'',ty=attr(a,'t'),ref=attr(a,'r'),i=ref?colIx(ref):row.length,vm=body.match(/<v>([\s\S]*?)<\/v>/);let v='';
        if(ty==='s')v=vm?ss[+vm[1]]??'':'';else if(ty==='inlineStr')v=txt(body);else if(vm){v=unx(vm[1]);if(ty!=='str'&&ty!=='b'&&ty!=='e'){const f=fmt(+attr(a,'s')||0);if(f&&isFinite(+v))v=f===3?String(Math.round((+v%1)*24)):serial(+v,f===2||+v%1>1e-6)}}
        while(row.length<i)row.push('');row[i]=String(v);
      }
      rows.push(row);
    }
    if(rows.length>1)out.push({name:`${fname} · ${name}`,rows});
  }
  return out;
}
DATA.readFile=async function(file){
  const buf=await file.arrayBuffer();
  if(/\.xls$/i.test(file.name))throw new Error(`${file.name}: 예전 엑셀(xls) 형식은 읽지 않습니다. 엑셀에서 xlsx나 CSV로 다시 저장해 주세요.`);
  if(/\.(xlsx|xlsm)$/i.test(file.name))return readXLSX(buf,file.name);
  let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(buf)}catch{text=new TextDecoder('euc-kr').decode(buf)}
  return[{name:file.name,rows:csvRows(text.replace(/^\uFEFF/,''))}];
};

// ---------- 날짜 해석 ----------
function parseDT(v){
  let s=String(v).trim();if(!s)return null;
  let m;
  if(/^\d{5}(\.\d+)?$/.test(s)){const f=+s,n=Math.floor(f)-25569,h=Math.round((f-Math.floor(f))*24);return{d:ds(n),h:f%1?h%24:null}}
  s=s.replace(/년|월/g,'-').replace(/일/,' ').replace(/[./]/g,'-').replace(/\s+/g,' ').trim();
  if((m=s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})?$/)))return{d:`${m[1]}-${m[2]}-${m[3]}`,h:m[4]!==undefined?+m[4]:null};
  if((m=s.match(/^(\d{4})-\s*(\d{1,2})-\s*(\d{1,2})-?(?:[ T](\d{1,2})(?::(\d{2}))?(?::\d{2})?(?:\s*(시))?)?/))){
    const y=+m[1],mo=+m[2],dd=+m[3];if(mo<1||mo>12||dd<1||dd>31)return null;
    return{d:`${y}-${p2(mo)}-${p2(dd)}`,h:m[4]!==undefined?+m[4]:null};
  }
  return null;
}
DATA.parseDT=parseDT;
const num=v=>{const s=String(v).replace(/[,\s]/g,'').replace(/[^\d.eE+-]/g,'');return s===''||s==='-'?NaN:+s};

// ---------- 열 역할 ----------
DATA.ROLES=[['ignore','사용 안 함'],['date','날짜·일시'],['hour','시간(시)'],['station','지점·도시(행 구분)'],
 ['mkt','시장수요(시간별)'],['mktMax','시장수요 일최대'],['mktAvg','시장수요 일평균'],['mktE','시장수요 일전력량(MWh)'],['mPh','시장수요 최대 발생시각'],
 ['tot','총수요(시간별)'],['totMax','총수요 일최대'],['totAvg','총수요 일평균'],['tPh','총수요 최대 발생시각'],
 ['temp','기온(평균·시간별)'],['tmax','최고기온'],['tmin','최저기온'],['hum','습도'],['wind','풍속'],['hol','공휴일·특수일 표시']];
function guess(h,samples){
  const s=h.replace(/\s/g,''),city=DATA.CITIES.find(c=>s.includes(c));
  if(/이슬점|지면|지중|해면|증기|초상|현지기압|일조|일사|강수|적설|운량|시정|QC|품질/.test(s))return'ignore';
  if(/시각|시간/.test(s)&&/기온|풍속|습도/.test(s))return'ignore';
  if(/발생시각|발생시간|피크시각|피크시간|최대.*시각|peakhour/i.test(s))return/총수요/.test(s)?'tPh':'mPh';
  if(/최고기온|tmax|max_?temp/i.test(s))return'tmax';
  if(/최저기온|tmin|min_?temp/i.test(s))return'tmin';
  if(/기온|온도|temp/i.test(s)&&!/체감/.test(s))return'temp';
  if(/습도|humid/i.test(s))return'hum';
  if(/풍속|wind/i.test(s))return/최대|순간/.test(s)?'ignore':'wind';
  if(/공휴|휴일|holiday|특수일/i.test(s))return'hol';
  if(/총수요|totalload|total/i.test(s))return/최대|max/i.test(s)?'totMax':/평균|avg|mean/i.test(s)?'totAvg':'tot';
  if(/전력량|mwh|사용량|발전량/i.test(s))return'mktE';
  if(/수요|부하|load|demand/i.test(s))return/최대|max|peak/i.test(s)?'mktMax':/평균|avg|mean/i.test(s)?'mktAvg':'mkt';
  if(/지점명|도시|지역|station/i.test(s))return'station';
  if(/^(지점|지점번호|stn)$/i.test(s))return'ignore';
  if(/일시|일자|날짜|date|시각|datetime|기준일|거래일|^time$/i.test(s))return'date';
  if(/^(시|시간|hour|hr|시간대)$/i.test(s))return'hour';
  if(city)return'temp';
  if(samples.length&&samples.every(v=>parseDT(v)))return'date';
  return'ignore';
}
const HR=/^(\d{1,2})\s*(시|h|hr|:00)?$/i;
// 머리글 줄 찾기
DATA.inspect=function(sheet){
  const R=sheet.rows;let hi=0;
  for(let i=0;i<Math.min(30,R.length-1);i++){const nxt=R[i+1];if(nxt&&nxt.some(c=>parseDT(c))&&R[i].filter(c=>c.trim()&&!isFinite(num(c))).length>=1){hi=i;break}}
  const head=R[hi].map((h,i)=>h.trim()||`열${i+1}`),body=R.slice(hi+1);
  const hrs=head.map(h=>{const m=h.replace(/\s/g,'').match(HR);return m&&+m[1]>=1&&+m[1]<=24?+m[1]:null});
  const wide=hrs.filter(v=>v!==null).length>=20;
  const cols=head.map((h,i)=>{const smp=body.slice(0,40).map(r=>r[i]??'').filter(v=>String(v).trim()!=='').slice(0,3);return{h,i,smp,role:wide&&hrs[i]!==null?'wide':guess(h,smp)}});
  if(!cols.some(c=>c.role==='date')){const c=cols.find(c=>c.smp.length&&c.smp.every(v=>parseDT(v)));if(c)c.role='date'}
  return{name:sheet.name,head,body,cols,wide,wideRole:'mkt'};
};

// ---------- 여러 파일 합치기 ----------
// specs: inspect 결과(사용자가 역할 수정), weights: 도시→가중치
DATA.merge=function(specs,weights){
  const hourly=new Map(),daily=new Map(),hols={},cities=new Set(),log=[];
  const H=k=>{let o=hourly.get(k);if(!o)hourly.set(k,o={});return o},Dy=k=>{let o=daily.get(k);if(!o)daily.set(k,o={});return o};
  for(const sp of specs){
    const by=r=>sp.cols.filter(c=>c.role===r),dc=by('date')[0];if(!dc){log.push(`${sp.name}: 날짜 열이 없어 건너뜀`);continue}
    const hc=by('hour')[0],st=by('station')[0],wideCols=sp.cols.filter(c=>c.role==='wide');
    const temps=by('temp'),multiT=!st&&temps.length>1;
    // 시간 열이 1~24이면 종료시각 표기로 보고 1시간 당김
    let hourShift=0;
    if(hc){const v=sp.body.slice(0,800).map(r=>num(r[hc.i])).filter(isFinite);if(v.length&&Math.min(...v)>=1&&Math.max(...v)===24)hourShift=-1}
    // 단위: MW면 GW로
    const scale={};
    for(const c of sp.cols.concat(wideCols.length?[{role:'wide',i:wideCols[0].i}]:[])){
      if(!/^(mkt|mktMax|mktAvg|tot|totMax|totAvg|mktE|wide)$/.test(c.role))continue;
      const v=sp.body.slice(0,500).map(r=>num(r[c.i])).filter(isFinite).sort((a,b)=>a-b),med=v[v.length>>1]||0;
      scale[c.i]=c.role==='mktE'?(med>100000?1/24000:med>3000?1/24:1/24):med>1000?1/1000:1;
    }
    let n=0;
    for(const r of sp.body){
      const dt=parseDT(r[dc.i]);if(!dt)continue;
      let h=dt.h;if(hc){const v=num(r[hc.i]);if(isFinite(v))h=v+hourShift}
      if(h===24)h=23;
      const city=st?String(r[st.i]).trim():'단일';
      n++;
      if(wideCols.length){
        for(const c of wideCols){const v=num(r[c.i]);if(!isFinite(v))continue;const hh=+c.h.replace(/\s/g,'').match(HR)[1]-1;H(dt.d+'|'+hh)[sp.wideRole]=v*scale[wideCols[0].i]}
      }
      const tgt=h!==null&&h!==undefined?H(dt.d+'|'+h):Dy(dt.d);
      for(const c of sp.cols){
        const v=r[c.i];
        switch(c.role){
          case'mkt':case'tot':case'mktMax':case'mktAvg':case'totMax':case'totAvg':case'mktE':{const x=num(v);if(isFinite(x))tgt[c.role]=x*scale[c.i];break}
          case'mPh':case'tPh':{const x=String(v).match(/(\d{1,2})/);if(x)tgt[c.role]=(+x[1]+23)%24;break}
          case'temp':{const x=num(v);if(isFinite(x)){const ck=multiT?c.h.replace(/\(.*\)|기온|온도|\s/g,'')||c.h:city;cities.add(ck);(tgt.T||(tgt.T={}))[ck]=x}break}
          case'tmax':case'tmin':case'hum':case'wind':{const x=num(v);if(isFinite(x)){(tgt[c.role+'C']||(tgt[c.role+'C']={}))[city]=x;if(c.role!=='hum'&&c.role!=='wind')cities.add(city)}break}
          case'hol':{const s=String(v).trim();if(s&&!/^(0|n|no|false|평일|x|-)$/i.test(s))hols[dt.d]=/^(1|y|yes|true|o|휴일|공휴일)$/i.test(s)?'공휴일(자료)':s;break}
        }
      }
    }
    log.push(`${sp.name}: ${n.toLocaleString()}행 읽음${hourShift?' (1~24시 → 0~23시로 변환)':''}`);
  }
  const wOf=c=>weights&&weights[c]!==undefined&&weights[c]!==''?+weights[c]:1;
  const wavg=o=>{if(!o)return NaN;let s=0,w=0;for(const[c,v]of Object.entries(o)){const k=wOf(c);if(k>0&&isFinite(v)){s+=v*k;w+=k}}return w?s/w:NaN};
  const mean=o=>{if(!o)return NaN;const v=Object.values(o).filter(isFinite);return v.length?v.reduce((a,b)=>a+b,0)/v.length:NaN};
  // 시간별 → 일별
  const byDay=new Map();
  for(const[k,o]of hourly){const[d,h]=k.split('|');let g=byDay.get(d);if(!g)byDay.set(d,g=[]);g.push([+h,o])}
  const days=new Map(),temps=new Map(),Dd=d=>{let o=days.get(d);if(!o)days.set(d,o={d});return o},Td=d=>{let o=temps.get(d);if(!o)temps.set(d,o={d});return o};
  for(const[d,g]of byDay){
    const agg=(key)=>{let s=0,c=0,mx=-Infinity,ph=-1;for(const[h,o]of g){const v=o[key];if(isFinite(v)){s+=v;c++;if(v>mx){mx=v;ph=h}}}return c>=20?{a:s/c,x:mx,ph}:null};
    const m=agg('mkt'),t=agg('tot');
    if(m){const o=Dd(d);o.mA=m.a;o.mX=m.x;o.mPh=m.ph}
    if(t){const o=Dd(d);o.tA=t.a;o.tX=t.x;o.tPh=t.ph}
    const ts=g.map(([h,o])=>wavg(o.T)).filter(isFinite);
    if(ts.length>=12){const o=Td(d);o.ta=ts.reduce((a,b)=>a+b,0)/ts.length;o.tx=Math.max(...ts);o.ti=Math.min(...ts)}
    const hu=g.map(([h,o])=>mean(o.humC)).filter(isFinite),wi=g.map(([h,o])=>mean(o.windC)).filter(isFinite);
    if(hu.length>=12)Td(d).hu=hu.reduce((a,b)=>a+b,0)/hu.length;
    if(wi.length>=12)Td(d).wi=wi.reduce((a,b)=>a+b,0)/wi.length;
  }
  for(const[d,o]of daily){
    const x=o.mktMax,a=isFinite(o.mktAvg)?o.mktAvg:isFinite(o.mktE)?o.mktE:o.mkt;
    if(isFinite(x)||isFinite(a)){const q=Dd(d);if(isFinite(x))q.mX=x;if(isFinite(a))q.mA=a;if(isFinite(o.mPh))q.mPh=o.mPh}
    if(isFinite(o.totMax)||isFinite(o.totAvg)||isFinite(o.tot)){const q=Dd(d);if(isFinite(o.totMax))q.tX=o.totMax;const ta=isFinite(o.totAvg)?o.totAvg:o.tot;if(isFinite(ta))q.tA=ta;if(isFinite(o.tPh))q.tPh=o.tPh}
    const ta=wavg(o.T),tx=wavg(o.tmaxC),ti=wavg(o.tminC);
    if(isFinite(ta)||isFinite(tx)){const q=Td(d);q.ta=isFinite(ta)?ta:(tx+ti)/2;if(isFinite(tx))q.tx=tx;if(isFinite(ti))q.ti=ti}
    const hu=mean(o.humC),wi=mean(o.windC);if(isFinite(hu))Td(d).hu=hu;if(isFinite(wi))Td(d).wi=wi;
  }
  const dd=[...days.values()].filter(o=>isFinite(o.mA)||isFinite(o.tA));
  // 일최대만 있고 일평균이 없으면 평균 비율로 보완하지 않고 그대로 둠(모형은 있는 쪽만 학습)
  const out=finalize(dd.map(o=>({d:o.d,mA:o.mA??NaN,mX:o.mX??NaN,mPh:o.mPh??-1,tA:o.tA??NaN,tX:o.tX??NaN,tPh:o.tPh??-1})),[...temps.values()].map(o=>({d:o.d,ta:o.ta??NaN,tx:o.tx??NaN,ti:o.ti??NaN,hu:o.hu??NaN,wi:o.wi??NaN})),hols,'업로드 자료');
  out.cities=[...cities];out.log=log;
  return out;
};
G.DATA=DATA;
})(self);
