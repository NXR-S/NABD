/* =====================================================================
   NIELIT AHMEDABAD · TRAINING DASHBOARD — all page logic
   ---------------------------------------------------------------------
   Contents (search for the number, e.g. "7. RENDER"):
     1. CONFIG ............ data addresses, live refresh, sample-data switch
        TARGETS ........... yearly targets shown on the Home tab
     2. DATA LAYER ........ loading JSON / the real API later
     3. STATE & FILTERS
     4. CHART HELPERS
     5. MAPS (plain SVG)
     6. BUILD CHARTS
     7. RENDER ............ redraws everything when a filter changes
     8. UPCOMING BATCHES & LIVE ACTIVITY
     9. INSIGHTS, TARGETS, COMPARE
    10. EXPAND, SHARE, PRINT
    11. PRESENT (MEETING) MODE
    12. AUTH, RECORDS & DOWNLOADS
    13. UI WIRING & START
    14. LIVE REGISTRATION LINK (Firebase → this dashboard)
   ---------------------------------------------------------------------
   1. CONFIG — the only block to edit when connecting to the live portal.
   ===================================================================== */
const CONFIG = {
  // Where the data comes from. Today: JSON files in /data (dummy). Later: point these at the real API.
  dataUrl:     'data/students.json',          // { updatedAt, rows:[...] }  — anonymised rows
  batchesUrl:  'data/batches.json',           // { batches:[...] }
  coursesUrl:  'data/courses.json',           // { courses:[...] }
  geoUrl:      'data/gujarat-districts.geojson',
  staffUrl:    'data/student-contacts.json',  // names & phones — in production a STAFF-ONLY API, never a public file
  loginUrl:    null,                          // real login endpoint later (see README)
  livePollMs:  20000,                         // Live mode: re-check the data every 20 s
  presentSlideMs: 20000,                      // Present mode: time per slide
  demoEvents:  new URLSearchParams(location.search).has('demo'),   // ?demo=1 → also invent activity in the browser
  portal: 'https://nielitahmedabad.in',
  // Default: show ONLY real registrations (from the registration site). Sample data (828 made-up students) is opt-in:
  // header button "Sample data", or ?sample=1 in the address.
  sample: new URLSearchParams(location.search).has('sample') || (()=>{ try{ return localStorage.getItem('nabd-sample')==='1'; }catch(e){ return false; } })(),
};
/* Targets — replace with the sanctioned numbers for the year. */
const TARGETS = { fyLabel:'FY 2026-27', fyStart:'2026-04-01', fyEnd:'2027-03-31', students:480, scstShare:25, womenShare:40, pwdShare:3 };

/* Filled from data/*.json at start-up */
let CATALOGUE=[], COURSE={}, COURSE_NAMES=[], BATCHES=[], BATCH={}, GUJ_GEO=null, META={};
const courseUrl=c=>`${CONFIG.portal}/local/nielitregistration/details.php?course=${c.id}`;
const applyUrl=c=>`${CONFIG.portal}/local/nielitregistration/enroll.php?course=${c.id}`;
const HUB=[72.5866,23.1129];   // NIELIT Ahmedabad, Govt ITI Chandkheda campus (approx.)

/* ---------- dates (local time, no UTC shift) ---------- */
const pad=n=>String(n).padStart(2,'0');
const fmt=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const D=s=>{ const [y,m,d]=s.split('-').map(Number); return new Date(y,m-1,d); };
const addDays=(d,n)=>{ const x=new Date(d); x.setDate(x.getDate()+n); return x; };
const TODAY=(()=>{ const d=new Date(); d.setHours(0,0,0,0); return d; })();
const daysAgo=n=>fmt(addDays(TODAY,-n));
const dayDiff=(a,b)=>Math.round((b-a)/864e5);
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const niceDate=s=>{ const d=D(s); return `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };

/* =====================================================================
   2. DATA LAYER — every read goes through these functions
   ===================================================================== */
const bust=u=>u+(u.includes('?')?'&':'?')+'t='+Date.now();     // skip browser / GitHub Pages cache
async function getJSON(url){ const r=await fetch(bust(url),{credentials:'same-origin',cache:'no-store'}); if(!r.ok) throw new Error(`${url} → HTTP ${r.status}`); return r.json(); }
async function loadAll(){
  const [cj,bj,sj,geo]=await Promise.all([getJSON(CONFIG.coursesUrl),getJSON(CONFIG.batchesUrl),getJSON(CONFIG.dataUrl),GUJ_GEO?Promise.resolve(GUJ_GEO):getJSON(CONFIG.geoUrl)]);
  setCatalogue(cj.courses); setBatches(bj.batches); GUJ_GEO=geo; META={updatedAt:sj.updatedAt||bj.updatedAt,note:sj.note};
  return CONFIG.sample?sj.rows:[];
}
function setCatalogue(list){ CATALOGUE=list; COURSE=Object.fromEntries(list.map(c=>[c.short,c])); COURSE_NAMES=list.map(c=>c.short); }
function setBatches(list){ BATCHES=list.slice().sort((a,b)=>a.start<b.start?-1:1); BATCH=Object.fromEntries(BATCHES.map(b=>[b.label,b])); }
async function loadStaffDetails(){ const j=await getJSON(CONFIG.staffUrl); return j.contacts||j; }     // {id:{name,mobile}}
async function authenticate(username,password){
  if(CONFIG.loginUrl){ const r=await fetch(CONFIG.loginUrl,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password}),credentials:'include'}); return r.ok?r.json():null; }
  return (username==='admin'&&password==='demo123')?{name:'Admin',role:'admin'}:null;    // prototype only
}
/* Live: re-read the data and return rows that are new or changed since lastTs */
async function fetchChanges(sinceTs){
  if(!CONFIG.sample) return [];   // real-only: new rows arrive through the registration link
  const [bj,sj]=await Promise.all([getJSON(CONFIG.batchesUrl),getJSON(CONFIG.dataUrl)]);
  setBatches(bj.batches); META.updatedAt=sj.updatedAt||META.updatedAt;
  const known=new Map(DATA.map(r=>[r.id,r.ts]));
  const changed=sj.rows.filter(r=>!known.has(r.id)||r.ts!==known.get(r.id));
  return changed.length?changed:(CONFIG.demoEvents?simulateInBrowser():[]);
}
/* ?demo=1 only — invents activity in the browser so a meeting demo never looks idle */
function simulateInBrowser(){
  const up=BATCHES.filter(b=>D(b.start)>TODAY&&D(b.applyBy)>=TODAY), pickOne=a=>a[Math.floor(Math.random()*a.length)], roll=Math.random(), now=Date.now();
  if(!up.length) return [];
  if(roll<.55){ const src=pickOne(DATA.filter(r=>r.status==='Pending'||r.status==='Registered')); if(!src) return []; const b=pickOne(up), c=COURSE[b.course];
    const st=Math.random()<.5?'Registered':'Pending', ex=c.freeSCST&&(src.category==='SC'||src.category==='ST');
    return [Object.assign({},src,{id:'DEMO'+now,course:c.short,courseId:c.id,batch:b.label,batchStart:b.start,mode:c.mode,status:st,regDate:fmt(TODAY),appliedDate:st==='Pending'?fmt(TODAY):null,applied:st==='Pending',
      pay:st==='Registered'?'Not applied':ex?'SC/ST free':'Payment pending',fee:c.fee,feePaid:0,waived:0,pendingAmt:st==='Pending'&&!ex?c.fee:0,exempt:ex?'Yes':'No',updated:fmt(TODAY),ts:now})]; }
  const p=DATA.filter(r=>r.status==='Pending'&&up.some(b=>b.label===r.batch)); const r=pickOne(p); if(!r) return [];
  return [Object.assign({},r,{status:'Admitted',admitted:true,pay:r.exempt==='Yes'?'SC/ST free':'Paid',feePaid:r.exempt==='Yes'?0:r.fee,waived:r.exempt==='Yes'?r.fee:0,pendingAmt:0,updated:fmt(TODAY),ts:now})];
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

/* =====================================================================
   3. STATE & FILTERS
   ===================================================================== */
let DATA=[];
const STATUS_ORDER=['Registered','Pending','Admitted','Ongoing','Completed','Certified','Dropped'];
const STAGE_SLOT={Registered:2,Pending:1,Admitted:4,Ongoing:3,Completed:7,Certified:6,Dropped:5};   // colour-blind-validated order
const STAGE_ICON={Registered:'📝',Pending:'⏳',Admitted:'✅',Ongoing:'📖',Completed:'🎓',Certified:'🏅',Dropped:'⚠️'};
const STAGE_TEXT={Registered:'Account created, not applied',Pending:'Applied · documents / payment pending',Admitted:'Seat confirmed · batch yet to start',Ongoing:'Currently in training',Completed:'Training done · result awaited or <50%',Certified:'Certificate issued (≥50%)',Dropped:'Left training or application cancelled'};
const CAT_ORDER=['GEN','OBC','SC','ST','EWS'],GEN_ORDER=['Male','Female','Transgender'];
const AGE_ORDER=['Below 18','18–22','23–27','28–35','Above 35'],QUAL_ORDER=['10th','12th','Diploma','Graduate','Post Graduate'];
const PAY_ORDER=['Paid','Payment pending','SC/ST free','Cancelled','Not applied'];
const ZONE_ORDER=['Central Gujarat','North Gujarat','South Gujarat','Saurashtra','Kutch','Outside Gujarat'];
const FILTERS={course:'course',batch:'batch',status:'status',category:'category',gender:'gender',zone:'zone',district:'district',pay:'pay',exempt:'exempt',pwd:'pwd',area:'area',mode:'mode',age:'ageGroup',qual:'qual'};
const LABELS={course:'Course',batch:'Batch',status:'Status',category:'Category',gender:'Gender',zone:'Zone',district:'District',pay:'Fee status',exempt:'SC/ST waiver',pwd:'PwD',area:'Area',mode:'Mode',age:'Age',qual:'Qualification',from:'From',to:'To'};
const state={q:'',from:'',to:''}; Object.keys(FILTERS).forEach(k=>state[k]='');
const $=id=>document.getElementById(id);
const nf=n=>Math.round(n).toLocaleString('en-IN');
const lakh=v=>'₹'+(v/1e5).toFixed(v>=1e6?1:2)+' L';

function buildSelects(){
  const ord={status:STATUS_ORDER,category:CAT_ORDER,gender:GEN_ORDER,age:AGE_ORDER,qual:QUAL_ORDER,pay:PAY_ORDER,zone:ZONE_ORDER,course:COURSE_NAMES,batch:BATCHES.map(b=>b.label).reverse()};
  for(const k in FILTERS){
    const present=new Set(DATA.filter(r=>(k!=='district'||!state.zone||r.zone===state.zone)&&(k!=='batch'||!state.course||r.course===state.course)).map(r=>r[FILTERS[k]]));
    const opts=ord[k]?ord[k].filter(o=>present.has(o)):[...present].sort();
    $('f_'+k).innerHTML='<option value="">All</option>'+opts.map(o=>`<option ${o===state[k]?'selected':''}>${o}</option>`).join('');
  }
}
function filtered(except){
  return DATA.filter(r=>{
    for(const k in FILTERS) if(k!==except&&state[k]&&r[FILTERS[k]]!==state[k]) return false;
    if(state.from&&r.regDate<state.from) return false;
    if(state.to&&r.regDate>state.to) return false;
    return true;
  });
}
function setFilter(k,v){ state[k]=state[k]===v?'':v;
  if(k==='zone') state.district='';
  if(k==='course'&&state.batch&&BATCH[state.batch]?.course!==state.course) state.batch='';
  if(k==='district'&&state[k]){ const r=DATA.find(x=>x.district===v); if(r) state.zone=r.zone; }
  page=0; buildSelects(); render(); }

/* =====================================================================
   4. CHART HELPERS
   ===================================================================== */
const css=v=>getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const S=()=>[1,2,3,4,5,6,7,8].map(i=>css('--s'+i));
const stageColor=s=>css('--s'+(STAGE_SLOT[s]||1));
function hex2rgb(h){ h=h.replace('#',''); return [0,2,4].map(i=>parseInt(h.substr(i,2),16)); }
function mix(a,b,t){ const A=hex2rgb(a),B=hex2rgb(b); return 'rgb('+A.map((x,i)=>Math.round(x+(B[i]-x)*t)).join(',')+')'; }
function seqColor(t){ t=clamp(t,0,1); return t<.5?mix(css('--seq-lo'),css('--seq'),t*2):mix(css('--seq'),css('--seq-hi'),(t-.5)*2); }
function counts(rows,field,order){ const m={}; rows.forEach(r=>{ const v=r[field]; if(v!=null) m[v]=(m[v]||0)+1; });
  const keys=order||Object.keys(m).sort((a,b)=>m[b]-m[a]); return {keys,vals:keys.map(k=>m[k]||0),map:m}; }
const pctS=(a,b)=>b?(a/b*100):0;
const charts={};
function tip(){ return {backgroundColor:css('--surface'),titleColor:css('--text'),bodyColor:css('--text'),borderColor:css('--border'),borderWidth:1,padding:10,boxPadding:4}; }
function legend(show,pos){ return {display:!!show,position:pos||'top',labels:{color:css('--text-2'),usePointStyle:true,boxWidth:8,boxHeight:8,padding:12}}; }
function axes(h,o={}){
  const val={grid:{color:css('--grid')},border:{display:false},ticks:{color:css('--text-2'),precision:0,callback:o.fmt},beginAtZero:true,stacked:o.stacked,max:o.max,title:o.vTitle?{display:true,text:o.vTitle,color:css('--text-2')}:undefined};
  const cat={grid:{display:false},border:{color:css('--axis')},ticks:{color:css('--text-2'),autoSkip:true,maxRotation:o.rot??0},stacked:o.stacked,title:o.cTitle?{display:true,text:o.cTitle,color:css('--text-2')}:undefined};
  return h?{x:val,y:cat}:{x:cat,y:val};
}
function clickTo(onPick){ return {onHover:(e,els)=>{ e.native.target.style.cursor=(onPick&&els.length)?'pointer':'default'; },
  onClick:(e,els,ch)=>{ if(onPick&&els.length) onPick(ch.data.labels[els[0].index],els[0]); }}; }
function make(id,cfg){ if(charts[id]) charts[id].destroy(); cfg.options=Object.assign({responsive:true,maintainAspectRatio:false,animation:{duration:250}},cfg.options); charts[id]=new Chart($(id),cfg); charts[id]._raw=cfg; return charts[id]; }
function barChart(id,{horizontal,pick,color,stacked,datasets,fmt,max,legendOn,rot,histogram,cTitle,vTitle,tipLabel}={}){
  const ds=datasets||[{data:[],backgroundColor:color||css('--seq')}];
  ds.forEach(d=>Object.assign(d,{borderRadius:histogram||stacked?0:4,borderSkipped:false,maxBarThickness:histogram?undefined:38,
     borderColor:css('--surface'),borderWidth:histogram||stacked?(horizontal?{right:2}:{top:2,left:1,right:1}):0,
     categoryPercentage:histogram?1:.8,barPercentage:histogram?1:.9}));
  return make(id,{type:'bar',data:{labels:[],datasets:ds},options:Object.assign({indexAxis:horizontal?'y':'x',
    interaction:stacked?{mode:'index',intersect:false,axis:horizontal?'y':'x'}:{mode:'nearest',intersect:true},
    plugins:{legend:legend(legendOn,'bottom'),tooltip:Object.assign(tip(),tipLabel?{callbacks:{label:tipLabel}}:{})},
    scales:axes(horizontal,{stacked,fmt,max,rot,cTitle,vTitle})},clickTo(pick))});
}
function pieChart(id,type,pick,colors,cutout,legPos){
  return make(id,{type,data:{labels:[],datasets:[{data:[],backgroundColor:colors,borderColor:css('--surface'),borderWidth:2,hoverOffset:6}]},
    options:Object.assign({cutout,plugins:{legend:Object.assign(legend(true,legPos||'bottom'),{labels:Object.assign(legend(true).labels,{
      generateLabels:ch=>{ const d=ch.data.datasets[0].data,t=d.reduce((a,b)=>a+b,0)||1;
        return ch.data.labels.map((l,i)=>({text:`${l}  ${nf(d[i])} (${(d[i]/t*100).toFixed(1)}%)`,fillStyle:ch.data.datasets[0].backgroundColor[i],strokeStyle:'transparent',fontColor:css('--text-2'),pointStyle:'circle',index:i})); }})}),
      tooltip:Object.assign(tip(),{callbacks:{label:c=>{ const v=c.parsed.r??c.parsed,t=c.dataset.data.reduce((a,b)=>a+b,0)||1; return ` ${nf(v)} (${(v/t*100).toFixed(1)}%)`; }}})},
      scales:type==='polarArea'?{r:{grid:{color:css('--grid')},ticks:{display:false},angleLines:{color:css('--grid')}}}:undefined},clickTo(pick))});
}
function gauge(id){ return make(id,{type:'doughnut',data:{labels:['v','rest'],datasets:[{data:[0,100],backgroundColor:[css('--s2'),css('--track')],borderWidth:0}]},
    options:{rotation:-90,circumference:180,cutout:'74%',plugins:{legend:{display:false},tooltip:{enabled:false}}}}); }
function matrix(id,xLabels,yLabels,tipFn){
  return make(id,{type:'matrix',data:{datasets:[{data:[],borderWidth:1,borderColor:css('--surface'),
      backgroundColor:c=>{ const v=c.raw?.v||0,m=c.dataset._max||1; return v===0?css('--surface-2'):seqColor(v/m); },
      width:({chart})=>((chart.chartArea||{}).width||0)/Math.max(1,chart.data.datasets[0]._nx)-1,
      height:({chart})=>((chart.chartArea||{}).height||0)/Math.max(1,chart.data.datasets[0]._ny)-1}]},
    options:{plugins:{legend:{display:false},tooltip:Object.assign(tip(),{callbacks:{title:()=>'',label:tipFn}})},
      scales:{x:{type:'category',labels:xLabels,offset:true,grid:{display:false},border:{display:false},ticks:{color:css('--text-2'),maxRotation:0,autoSkip:true}},
              y:{type:'category',labels:yLabels,offset:true,reverse:true,grid:{display:false},border:{display:false},ticks:{color:css('--text-2')}}}}});
}
function hist(values,start,width,bins){ const c=new Array(bins).fill(0); values.forEach(v=>{ const i=Math.floor((v-start)/width); if(i>=0) c[Math.min(i,bins-1)]++; });
  return {labels:c.map((_,i)=>`${start+i*width}–${start+(i+1)*width-1}`),vals:c}; }
Chart.register({id:'bubbleLabels',afterDatasetsDraw(ch){ if(ch.config.type!=='bubble') return; const ctx=ch.ctx; ctx.save();
  ctx.font='11px system-ui,sans-serif'; ctx.fillStyle=css('--text-2'); ctx.textAlign='center';
  const boxes=[]; ch.getDatasetMeta(0).data.map((pt,i)=>({pt,r:ch.data.datasets[0].data[i]})).filter(o=>o.r).sort((a,b)=>b.r.x-a.r.x).forEach(({pt,r})=>{
    const w=ctx.measureText(r.label).width,x=pt.x-w/2,y=pt.y-pt.options.radius-16;
    if(boxes.some(o=>x<o.x+o.w+4&&x+w+4>o.x&&y<o.y+13&&y+13>o.y)) return; boxes.push({x,y,w}); ctx.fillText(r.label,pt.x,pt.y-pt.options.radius-5); }); ctx.restore(); }});

/* =====================================================================
   5. MAPS (plain SVG)
   ===================================================================== */
const MAP={W:600,H:430,proj:null,centroid:{}};
function initMap(){ let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9; const k=Math.cos(23*Math.PI/180);
  const walk=c=>{ if(typeof c[0]==='number'){ x0=Math.min(x0,c[0]);x1=Math.max(x1,c[0]);y0=Math.min(y0,c[1]);y1=Math.max(y1,c[1]); } else c.forEach(walk); };
  GUJ_GEO.features.forEach(f=>walk(f.geometry.coordinates));
  const pad=12,sc=Math.min((MAP.W-2*pad)/((x1-x0)*k),(MAP.H-2*pad)/(y1-y0)),ox=(MAP.W-(x1-x0)*k*sc)/2,oy=(MAP.H-(y1-y0)*sc)/2;
  MAP.proj=([lon,lat])=>[ox+(lon-x0)*k*sc,oy+(y1-lat)*sc];
  GUJ_GEO.features.forEach(f=>{ let ring=f.geometry.type==='Polygon'?f.geometry.coordinates[0]:f.geometry.coordinates.reduce((a,p)=>p[0].length>a.length?p[0]:a,[]);
    let sx=0,sy=0; ring.forEach(p=>{ sx+=p[0]; sy+=p[1]; }); MAP.centroid[f.properties.district]=[sx/ring.length,sy/ring.length]; });
}
const km=(a,b)=>{ const R=6371,t=Math.PI/180,dl=(b[1]-a[1])*t,dn=(b[0]-a[0])*t; const h=Math.sin(dl/2)**2+Math.cos(a[1]*t)*Math.cos(b[1]*t)*Math.sin(dn/2)**2; return 2*R*Math.asin(Math.sqrt(h)); };
function geoPath(g){ const ring=r=>'M'+r.map(p=>MAP.proj(p).map(v=>v.toFixed(1)).join(',')).join('L')+'Z';
  return g.type==='Polygon'?g.coordinates.map(ring).join(''):g.coordinates.map(p=>p.map(ring).join('')).join(''); }
function showTip(e,html){ const t=$('maptip'); t.innerHTML=html; t.style.display='block'; t.style.left=(e.pageX+14)+'px'; t.style.top=(e.pageY+14)+'px'; }
function hideTip(){ $('maptip').style.display='none'; }
let MAPSTAT={};
function buildMaps(){
  const paths=GUJ_GEO.features.map(f=>`<path data-d="${f.properties.district}" d="${geoPath(f.geometry)}"></path>`).join('');
  $('mapDistrict').innerHTML=`<svg viewBox="0 0 ${MAP.W} ${MAP.H}" role="img" aria-label="Gujarat district map">${paths}</svg>`;
  $('mapCatch').innerHTML=`<svg viewBox="0 0 ${MAP.W} ${MAP.H}" role="img" aria-label="Catchment map"><g class="base">${paths}</g><g class="flows"></g><g class="dots"></g><g class="hub"></g></svg>`;
  $('mapDistrict').querySelectorAll('path').forEach(p=>{
    p.onmousemove=e=>{ const d=p.dataset.d,r=MAPSTAT[d]||{n:0}; showTip(e,`<b>${d}</b>${nf(r.n)} students<br>SC ${nf(r.sc||0)} · ST ${nf(r.st||0)} · Women ${nf(r.f||0)}<br>Seats confirmed ${nf(r.a||0)} · Certified ${nf(r.c||0)}`); };
    p.onmouseleave=hideTip; p.onclick=()=>setFilter('district',p.dataset.d); });
  $('mapCatch').querySelectorAll('.base path').forEach(p=>{ p.style.cursor='default'; });
}
function renderMaps(rows){
  MAPSTAT={}; rows.forEach(r=>{ const m=MAPSTAT[r.district]||(MAPSTAT[r.district]={n:0,sc:0,st:0,f:0,a:0,c:0}); m.n++; if(r.category==='SC')m.sc++; if(r.category==='ST')m.st++; if(r.gender==='Female')m.f++; if(r.admitted)m.a++; if(r.certified)m.c++; });
  const names=GUJ_GEO.features.map(f=>f.properties.district), mx=Math.max(1,...names.map(d=>(MAPSTAT[d]||{n:0}).n));
  $('mapDistrict').querySelectorAll('path').forEach(p=>{ const v=(MAPSTAT[p.dataset.d]||{n:0}).n; p.style.fill=v?seqColor(.12+.88*v/mx):css('--surface-2'); p.classList.toggle('sel',state.district===p.dataset.d); });
  $('mlMax').textContent=nf(mx);
  const out=Object.entries(counts(rows.filter(r=>r.state!=='Gujarat'),'state').map).sort((a,b)=>b[1]-a[1]);
  $('outside').innerHTML=out.length?'Outside Gujarat: '+out.map(([s,n])=>`<span>${s} · ${nf(n)}</span>`).join(''):'';
  // catchment
  const svg=$('mapCatch'); svg.querySelectorAll('.base path').forEach(p=>{ p.style.fill=css('--surface-2'); });
  const [hx,hy]=MAP.proj(HUB), c=S(), flows=$('showFlows').checked;
  const pts=names.map(d=>({d,n:(MAPSTAT[d]||{n:0}).n,ll:MAP.centroid[d]})).filter(o=>o.n).map(o=>{ const [x,y]=MAP.proj(o.ll); return Object.assign(o,{x,y,km:km(o.ll,HUB)}); }).sort((a,b)=>b.n-a.n);
  svg.querySelector('.flows').innerHTML=flows?pts.map(o=>{ const mx2=(o.x+hx)/2,my2=(o.y+hy)/2-Math.hypot(o.x-hx,o.y-hy)*.18;
    return `<path class="flow" d="M${o.x.toFixed(1)},${o.y.toFixed(1)} Q${mx2.toFixed(1)},${my2.toFixed(1)} ${hx.toFixed(1)},${hy.toFixed(1)}" stroke-width="${(0.6+5*Math.sqrt(o.n/mx)).toFixed(2)}"/>`; }).join(''):'';
  svg.querySelector('.dots').innerHTML=pts.map(o=>`<circle data-d="${o.d}" cx="${o.x.toFixed(1)}" cy="${o.y.toFixed(1)}" r="${(3+20*Math.sqrt(o.n/mx)).toFixed(1)}" fill="${c[0]}" fill-opacity=".7" stroke="${css('--surface')}" stroke-width="1.5"></circle>`).join('');
  svg.querySelector('.hub').innerHTML=`<text x="${hx}" y="${hy+7}" text-anchor="middle" font-size="22" fill="${c[1]}" stroke="${css('--surface')}" stroke-width="1.5" paint-order="stroke">★</text><text x="${hx+14}" y="${hy-10}" font-size="11" font-weight="700" fill="${css('--text')}" paint-order="stroke" stroke="${css('--surface')}" stroke-width="3">NIELIT Ahmedabad</text>`;
  svg.querySelectorAll('.dots circle').forEach(el=>{ const o=pts.find(p=>p.d===el.dataset.d);
    el.onmousemove=e=>showTip(e,`<b>${o.d}</b>${nf(o.n)} students<br>~${Math.round(o.km)} km from campus`); el.onmouseleave=hideTip; el.onclick=()=>setFilter('district',o.d); });
  const g=rows.filter(r=>MAP.centroid[r.district]), near=g.filter(r=>km(MAP.centroid[r.district],HUB)<=50).length, mid=g.filter(r=>{ const k=km(MAP.centroid[r.district],HUB); return k>50&&k<=150; }).length;
  $('catchLegend').innerHTML=`<span>Within 50 km <b>${pctS(near,g.length).toFixed(0)}%</b></span><span style="margin-left:14px">50–150 km <b>${pctS(mid,g.length).toFixed(0)}%</b></span><span style="margin-left:14px">Over 150 km <b>${pctS(g.length-near-mid,g.length).toFixed(0)}%</b></span><span style="margin-left:auto">${nf(rows.length-g.length)} from other states</span>`;
}

/* =====================================================================
   6. BUILD CHARTS
   ===================================================================== */
let gran='month',qDrill=null,podMode='district',cwBy='course',cwStatus='All';
const Q_SERIES=[['Registered',r=>true],['Admitted',r=>r.admitted],['Completed',r=>r.finished],['Certified',r=>r.certified]]; const qOn=new Set(Q_SERIES.map(x=>x[0]));
function createCharts(){
  const c=S();
  Chart.defaults.font.size=document.documentElement.classList.contains('big')||document.documentElement.classList.contains('presenting')?14:12;
  Chart.defaults.font.family='Inter,system-ui,sans-serif';
  barChart('chQuarter',{pick:v=>{ if(!qDrill){ qDrill=v; render(); } },datasets:Q_SERIES.map(([s])=>({label:s,data:[],backgroundColor:stageColor(s)}))});
  charts.chQuarter.options.interaction={mode:'index',intersect:false};
  pieChart('chGender','doughnut',v=>setFilter('gender',v),c.slice(0,3),'60%');
  pieChart('chCatDo','doughnut',v=>setFilter('category',v),c.slice(0,5),'60%');
  pieChart('chCourseDo','doughnut',v=>setFilter('course',v),c.slice(0,8),'60%');
  barChart('chCountWise',{horizontal:true,pick:v=>setFilter(cwBy,v),tipLabel:x=>` ${cwStatus==='All'?'Students':cwStatus}: ${nf(x.parsed.x)}`});
  ['gAdm','gCert','gFem','gScst'].forEach(gauge);
  make('chTrend',{type:'line',data:{labels:[],datasets:[
      {label:'Registered',data:[],borderColor:stageColor('Registered'),backgroundColor:stageColor('Registered')+'22',fill:true,borderWidth:2,tension:.3,pointRadius:0,pointHoverRadius:5},
      {label:'Now certified',data:[],borderColor:stageColor('Certified'),borderWidth:2,tension:.3,pointRadius:0,pointHoverRadius:5}]},
    options:{interaction:{mode:'index',intersect:false},plugins:{legend:legend(true),tooltip:tip()},scales:axes(false)}});
  barChart('chFunnel',{horizontal:true,tipLabel:x=>` ${nf(x.parsed.x)} students (${x.dataset._pct[x.dataIndex]}% of registered)`});
  make('chCumul',{type:'line',data:{labels:[],datasets:CAT_ORDER.map((k,i)=>({label:k,data:[],borderColor:c[i],backgroundColor:c[i]+'55',fill:i?'-1':'origin',borderWidth:1.5,pointRadius:0,pointHoverRadius:4,tension:.2}))},
    options:{interaction:{mode:'index',intersect:false},plugins:{legend:legend(true),tooltip:tip()},scales:axes(false,{stacked:true})}});
  const months=[]; for(let d=new Date(2025,1,1); d<=TODAY; d.setMonth(d.getMonth()+1)) months.push(fmt(d).slice(0,7)); charts._months=months;
  matrix('chCal',months.map(m=>{ const[y,mm]=m.split('-'); return MON[+mm-1]+' '+y.slice(2); }),['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],x=>` ${x.raw.y}, ${x.raw.x}: ${nf(x.raw.v)} registrations`);

  barChart('chCategory',{pick:v=>setFilter('category',v)});
  pieChart('chCatPie','pie',v=>setFilter('category',v),c.slice(0,5));
  pieChart('chMode','polarArea',v=>setFilter('mode',v),c.slice(0,3).map(x=>x+'cc'));
  barChart('chAgeHist',{histogram:true,cTitle:'Age (years)',vTitle:'Students'});
  barChart('chGenCat',{stacked:true,legendOn:true,max:100,fmt:v=>v+'%',pick:v=>setFilter('category',v),datasets:GEN_ORDER.map((g,i)=>({label:g,data:[],backgroundColor:c[i]})),tipLabel:x=>` ${x.dataset.label}: ${x.parsed.y.toFixed(1)}%`});
  barChart('chAge',{pick:v=>setFilter('age',v)});
  barChart('chQual',{pick:v=>setFilter('qual',v)});
  barChart('chArea',{horizontal:true,pick:v=>{ if(v==='Urban'||v==='Rural') setFilter('area',v); else setFilter('pwd',v==='PwD'?'Yes':'No'); }});

  barChart('chZone',{horizontal:true,pick:v=>setFilter('zone',v)});
  barChart('chZoneCat',{horizontal:true,stacked:true,legendOn:true,pick:v=>setFilter('zone',v),datasets:CAT_ORDER.map((g,i)=>({label:g,data:[],backgroundColor:c[i]}))});
  barChart('chZoneGen',{horizontal:true,stacked:true,legendOn:true,pick:v=>setFilter('zone',v),datasets:GEN_ORDER.map((g,i)=>({label:g,data:[],backgroundColor:c[i]}))});
  barChart('chDistrict',{horizontal:true,pick:v=>setFilter('district',v)});
  matrix('chDistCat',CAT_ORDER,[],x=>` ${x.raw.y} · ${x.raw.x}: ${nf(x.raw.v)} students`);

  barChart('chBatch',{horizontal:true,stacked:true,legendOn:true,pick:v=>setFilter('batch',v),datasets:STATUS_ORDER.map(s=>({label:s,data:[],backgroundColor:stageColor(s)}))});
  make('chTree',{type:'treemap',data:{datasets:[{tree:[],key:'n',groups:['course'],spacing:1,borderWidth:0,
      backgroundColor:x=>seqColor(.25+.75*(x.raw?.v||0)/(x.dataset._max||1)),
      labels:{display:true,align:'left',position:'top',color:x=>((x.raw?.v||0)/(x.dataset._max||1))>.35?'#fff':'#0b0b0b',font:{size:12},formatter:x=>[x.raw.g,nf(x.raw.v)+' students']}}]},
    options:{plugins:{legend:{display:false},tooltip:Object.assign(tip(),{callbacks:{title:x=>x[0].raw.g,label:x=>` ${nf(x.raw.v)} students`}})},
      onClick:(e,els)=>{ if(els.length) setFilter('course',els[0].element.$context.raw.g); },onHover:(e,els)=>{ e.native.target.style.cursor=els.length?'pointer':'default'; }}});
  barChart('chCourse',{horizontal:true,stacked:true,legendOn:true,pick:v=>setFilter('course',v),datasets:STATUS_ORDER.map(s=>({label:s,data:[],backgroundColor:stageColor(s)}))});
  make('chBubble',{type:'bubble',data:{datasets:[{data:[],backgroundColor:c[0]+'88',borderColor:c[0],borderWidth:1.5}]},
    options:{layout:{padding:{top:24,right:44,left:10}},plugins:{legend:{display:false},tooltip:Object.assign(tip(),{callbacks:{label:x=>` ${x.raw.label}: ${nf(x.raw.x)} students, ${x.raw.y.toFixed(1)}% certified, ${x.raw.hours} hours`}})},
      scales:{x:{beginAtZero:true,grid:{color:css('--grid')},border:{display:false},ticks:{color:css('--text-2')},title:{display:true,text:'Students registered',color:css('--text-2')}},
              y:{min:0,max:100,grid:{color:css('--grid')},border:{display:false},ticks:{color:css('--text-2'),callback:v=>v+'%'},title:{display:true,text:'Certification rate',color:css('--text-2')}}},
      onClick:(e,els,ch)=>{ if(els.length) setFilter('course',ch.data.datasets[0].data[els[0].index].label); },onHover:(e,els)=>{ e.native.target.style.cursor=els.length?'pointer':'default'; }}});
  make('chRadar',{type:'radar',data:{labels:[],datasets:[
      {label:'Certified %',data:[],borderColor:stageColor('Certified'),backgroundColor:stageColor('Certified')+'33',borderWidth:2,pointRadius:3},
      {label:'Dropped %',data:[],borderColor:stageColor('Dropped'),backgroundColor:stageColor('Dropped')+'33',borderWidth:2,pointRadius:3}]},
    options:{plugins:{legend:legend(true,'bottom'),tooltip:Object.assign(tip(),{callbacks:{label:x=>` ${x.dataset.label}: ${x.parsed.r.toFixed(1)}%`}})},
      scales:{r:{min:0,max:100,grid:{color:css('--grid')},angleLines:{color:css('--grid')},pointLabels:{color:css('--text-2'),font:{size:11}},ticks:{display:false,stepSize:25}}}}});
  barChart('chMarks',{histogram:true,cTitle:'Final score (%)',vTitle:'Students',datasets:[{data:[],backgroundColor:[]}]});
  barChart('chAtt',{histogram:true,cTitle:'Attendance %',vTitle:'Students'});
  matrix('chCourseCat',CAT_ORDER,COURSE_NAMES,x=>` ${x.raw.y} · ${x.raw.x}: ${nf(x.raw.v)} students`);

  pieChart('chPay','doughnut',v=>setFilter('pay',v),c.slice(0,5),'58%');
  barChart('chPendFee',{horizontal:true,color:c[1],pick:v=>setFilter('course',v),fmt:v=>'₹'+v+'k',tipLabel:x=>` ₹${nf(x.parsed.x*1000)} pending (${x.dataset._n[x.dataIndex]} applicants)`});
  barChart('chAgeing',{color:stageColor('Pending'),cTitle:'Days since applying',vTitle:'Applications'});
  barChart('chFeeCourse',{horizontal:true,stacked:true,legendOn:true,pick:v=>setFilter('course',v),datasets:[{label:'Collected',data:[],backgroundColor:c[0]},{label:'Waived (SC/ST free)',data:[],backgroundColor:c[2]},{label:'Pending',data:[],backgroundColor:c[1]}],tipLabel:x=>` ${x.dataset.label}: ₹${x.parsed.x.toFixed(2)} L`});
  make('chFeeTrend',{type:'line',data:{labels:[],datasets:[{label:'Collected',data:[],borderColor:c[0],backgroundColor:c[0]+'55',fill:'origin',borderWidth:1.5,pointRadius:2,tension:.25},{label:'Waived (SC/ST free)',data:[],borderColor:c[2],backgroundColor:c[2]+'55',fill:'-1',borderWidth:1.5,pointRadius:2,tension:.25}]},
    options:{interaction:{mode:'index',intersect:false},plugins:{legend:legend(true,'bottom'),tooltip:Object.assign(tip(),{callbacks:{label:x=>` ${x.dataset.label}: ₹${x.parsed.y.toFixed(2)} L`}})},scales:axes(false,{stacked:true,fmt:v=>'₹'+v+' L'})}});

  make('chTarget',{type:'doughnut',data:{labels:['Achieved','Remaining'],datasets:[{data:[0,1],backgroundColor:[c[5],css('--track')],borderWidth:0,borderRadius:8}]},
    options:{rotation:-135,circumference:270,cutout:'80%',plugins:{legend:{display:false},tooltip:Object.assign(tip(),{callbacks:{label:x=>` ${x.label}: ${nf(x.parsed)}`}})}}});
  make('chCmpRadar',{type:'radar',data:{labels:[],datasets:[
      {label:'A',data:[],borderColor:c[1],backgroundColor:c[1]+'33',borderWidth:2,pointRadius:3},
      {label:'B',data:[],borderColor:c[0],backgroundColor:c[0]+'33',borderWidth:2,pointRadius:3}]},
    options:{plugins:{legend:legend(true,'bottom'),tooltip:Object.assign(tip(),{callbacks:{label:x=>` ${x.dataset.label}: ${x.parsed.r.toFixed(1)}%`}})},
      scales:{r:{min:0,max:100,grid:{color:css('--grid')},angleLines:{color:css('--grid')},pointLabels:{color:css('--text-2'),font:{size:11}},ticks:{display:false,stepSize:25}}}}});
  make('chCmpTrend',{type:'line',data:{labels:[],datasets:[
      {label:'A',data:[],borderColor:c[1],backgroundColor:c[1]+'22',fill:true,borderWidth:2,tension:.3,pointRadius:2,pointHoverRadius:5},
      {label:'B',data:[],borderColor:c[0],backgroundColor:c[0]+'22',fill:true,borderWidth:2,tension:.3,pointRadius:2,pointHoverRadius:5}]},
    options:{interaction:{mode:'index',intersect:false},plugins:{legend:legend(true),tooltip:tip()},scales:axes(false)}});
  barChart('chCmpStatus',{horizontal:true,stacked:true,legendOn:true,max:100,fmt:v=>v+'%',datasets:STATUS_ORDER.map(st=>({label:st,data:[],backgroundColor:stageColor(st)})),tipLabel:x=>` ${x.dataset.label}: ${x.parsed.x.toFixed(1)}%`});
}

/* =====================================================================
   7. RENDER
   ===================================================================== */
const pk=(d,g)=>{ const y=d.slice(0,4),m=+d.slice(5,7); return g==='quarter'?`${y} Q${Math.ceil(m/3)}`:d.slice(0,7); };
const plabel=(k,g)=>{ if(g!=='month') return k; const[y,m]=k.split('-'); return MON[+m-1]+' '+y.slice(2); };
function set(id,labels,vals){ const ch=charts[id]; ch.data.labels=labels; ch.data.datasets[0].data=vals; ch.update(); }
function setGauge(id,val,col){ const ch=charts[id]; ch.data.datasets[0].data=[val,100-val]; if(col) ch.data.datasets[0].backgroundColor[0]=col; ch.update(); $(id+'V').textContent=val.toFixed(1)+'%'; }
const PREV={}; const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
function animateNums(root){
  root.querySelectorAll('[data-n]').forEach(el=>{ const k=el.dataset.k,to=+el.dataset.n,from=PREV[k]??0; PREV[k]=to;
    if(reduceMotion||from===to){ el.textContent=nf(to); return; }
    const t0=performance.now(),Dur=750; const step=t=>{ const p=Math.min(1,(t-t0)/Dur),e=1-Math.pow(1-p,3); el.textContent=nf(from+(to-from)*e); if(p<1) requestAnimationFrame(step); }; requestAnimationFrame(step); });
}
function spark(vals,col){ const w=120,h=24,m=Math.max(1,...vals); const pts=vals.map((v,i)=>[(i/(vals.length-1))*w,h-2-(v/m)*(h-4)]);
  const line=pts.map(p=>p.map(x=>x.toFixed(1)).join(',')).join(' ');
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-label="Monthly registrations, last 12 months"><polygon points="0,${h} ${line} ${w},${h}" fill="${col}" opacity=".15"/><polyline points="${line}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round"/><circle cx="${pts.at(-1)[0]}" cy="${pts.at(-1)[1]}" r="2.5" fill="${col}"/></svg>`; }

function render(){
  const rows=filtered(),n=rows.length,c=S();
  const cnt=f=>rows.filter(f).length,pct=x=>n?x/n*100:0;
  const by=s=>cnt(r=>r.status===s);
  const sc=cnt(r=>r.category==='SC'),st=cnt(r=>r.category==='ST'),fem=cnt(r=>r.gender==='Female'),pwd=cnt(r=>r.pwd==='Yes');
  const applied=cnt(r=>r.applied),admitted=cnt(r=>r.admitted),started=cnt(r=>r.started),finished=cnt(r=>r.finished),cert=by('Certified');
  const coll=rows.reduce((a,r)=>a+r.feePaid,0),waived=rows.reduce((a,r)=>a+r.waived,0),pend=rows.reduce((a,r)=>a+r.pendingAmt,0);
  const dists=new Set(rows.filter(r=>r.state==='Gujarat').map(r=>r.district)).size;
  const UP=BATCHES.filter(b=>D(b.start)>TODAY&&(!state.course||b.course===state.course));
  const seatsUp=UP.reduce((a,b)=>a+b.seats,0),confUp=rows.filter(r=>r.status==='Admitted').length;

  /* ticker */
  const TK=[['Registered',nf(n)],['Applications pending',nf(by('Pending'))],['Seats confirmed',nf(by('Admitted'))],['In training',nf(by('Ongoing'))],['Certified',nf(cert)],['SC / ST',`${nf(sc)} / ${nf(st)}`],['Women',nf(fem)],['Fees collected',lakh(coll)],['Districts reached',dists]];
  const tkh=TK.map(([l,v])=>`<span class="tk">${l} <b>${v}</b></span>`).join(''); $('ticker').innerHTML=tkh+tkh;

  /* hero + stage cards */
  const d90=daysAgo(90),d180=daysAgo(180),rec90=rows.filter(r=>r.regDate>d90).length,prev90=rows.filter(r=>r.regDate>d180&&r.regDate<=d90).length,chg=prev90?(rec90-prev90)/prev90*100:0;
  $('hero').innerHTML=[[n,'Students Registered',`+${nf(rec90)} in last 90 days`],[COURSE_NAMES.length,'Courses on Portal','semiconductor · AI · IoT · Python'],[BATCHES.filter(b=>D(b.start)<=TODAY&&(!state.course||b.course===state.course)).length,'Batches Started','since Apr 2025'],[dists,'Gujarat Districts','of 34 reached'],[confUp,'Seats Confirmed',`of ${nf(seatsUp)} in upcoming batches`]]
    .map(([v,l,d],i)=>`<div class="h"><div class="v" data-k="hero${i}" data-n="${v}">0</div><div class="l">${l}</div>${d?`<small>${d}</small>`:''}</div>`).join('');
  animateNums($('hero'));
  const mon=[]; for(let i=11;i>=0;i--){ const d=new Date(TODAY.getFullYear(),TODAY.getMonth()-i,1); mon.push(fmt(d).slice(0,7)); }
  const monV=mon.map(m=>rows.filter(r=>r.regDate.startsWith(m)).length);
  $('stats').innerHTML=STATUS_ORDER.map(s=>{ const v=by(s);
    const extra=s==='Registered'?`<div class="delta ${chg>=0?'up':'dn'}" title="New registrations, last 90 days vs previous 90 days">${chg>=0?'▲':'▼'} ${Math.abs(chg).toFixed(1)}% · 90d</div>${spark(monV,stageColor(s))}`:'';
    return `<article class="stat ${state.status===s?'on':''}" data-f="${s}" style="--c:${stageColor(s)}" title="${STAGE_TEXT[s]}"><div class="ic">${STAGE_ICON[s]}</div><div style="min-width:0"><div class="l">${s==='Dropped'?'Dropped / cancelled':s}</div><div class="v" data-k="st_${s}" data-n="${v}">0</div><div class="s">${STAGE_TEXT[s]} · ${pct(v).toFixed(1)}%</div>${extra}</div></article>`; }).join('');
  animateNums($('stats'));
  $('stats').querySelectorAll('.stat').forEach(el=>el.onclick=()=>setFilter('status',el.dataset.f));

  renderBatches(rows); renderFeed(rows);

  /* podium */
  const pm={}; rows.filter(r=>r.finished).forEach(r=>pm[r[podMode]]=(pm[r[podMode]]||0)+1);
  const pr=Object.entries(pm).sort((a,b)=>b[1]-a[1]),mx=pr[0]?.[1]||1;
  const subOf=k=>podMode==='district'?((DATA.find(r=>r.district===k)||{}).zone||''):podMode==='course'?`${COURSE[k].hours} hours · ${COURSE[k].cat}`:`${niceDate(BATCH[k].start)} start`;
  $('podium').innerHTML=[[1,'p2','🥈'],[0,'p1','🥇'],[2,'p3','🥉']].filter(([i])=>pr[i]).map(([i,cl,md])=>`<div class="pod ${cl}"><div class="md">${md}</div><div class="n">${nf(pr[i][1])}</div><div class="nm">${pr[i][0]}</div><div class="sub">${subOf(pr[i][0])}</div><div class="bar">#${i+1}</div></div>`).join('')||'<div class="hint">No students have completed training in this selection yet</div>';
  const rc=['#f59e0b','#94a3b8','#f97316',c[0],c[2]],medals=['🥇','🥈','🥉'];
  $('rankList').innerHTML=pr.slice(0,5).map(([k,v],i)=>`<li style="--c:${rc[i]}"><span class="m">${medals[i]||'#'+(i+1)}</span><span class="t"><b>${k}</b><span>📍 ${subOf(k)}</span></span><span class="pb"><i style="width:${v/mx*100}%"></i></span><span class="c">${nf(v)}</span></li>`).join('');
  $('champTitle').textContent='Top Performing '+{district:'Districts',course:'Courses',batch:'Batches'}[podMode];

  renderMaps(rows);

  /* quarterly progress */
  const qOf=r=>pk(r.regDate,'quarter'),keyFn=qDrill?(r=>r.regDate.slice(0,7)):qOf;
  const qRows=qDrill?rows.filter(r=>qOf(r)===qDrill):rows,qKeys=[...new Set(qRows.map(keyFn))].sort();
  const Q=charts.chQuarter; Q.data.labels=qDrill?qKeys.map(k=>plabel(k,'month')):qKeys;
  Q_SERIES.forEach(([s,f],i)=>{ Q.data.datasets[i].data=qKeys.map(k=>qRows.filter(r=>keyFn(r)===k&&f(r)).length); Q.data.datasets[i].hidden=!qOn.has(s); }); Q.update();
  $('qBack').style.display=qDrill?'':'none'; $('qTitle').textContent=qDrill?`Monthly breakdown · ${qDrill}`:'Candidate Progress by Registration Quarter';
  $('qPills').innerHTML=Q_SERIES.map(([s])=>`<button data-s="${s}" class="${qOn.has(s)?'on':''}">${s==='Admitted'?'Seat confirmed':s}</button>`).join('');
  $('qPills').querySelectorAll('button').forEach(b=>b.onclick=()=>{ const s=b.dataset.s; if(qOn.has(s)&&qOn.size>1) qOn.delete(s); else qOn.add(s); render(); });

  /* breakdown */
  let k=counts(rows,'gender',GEN_ORDER); set('chGender',k.keys,k.vals);
  k=counts(rows,'category',CAT_ORDER); set('chCatDo',k.keys,k.vals);
  k=counts(rows,'course'); set('chCourseDo',k.keys,k.vals);

  /* count-wise */
  const cwF={All:r=>true,Pending:r=>r.status==='Pending',Admitted:r=>r.status==='Admitted',Ongoing:r=>r.status==='Ongoing',Certified:r=>r.certified};
  $('cwPills').innerHTML=Object.keys(cwF).map(s=>`<button data-s="${s}" class="${cwStatus===s?'on':''}">${s==='Admitted'?'Seat confirmed':s}</button>`).join('');
  $('cwPills').querySelectorAll('button').forEach(b=>b.onclick=()=>{ cwStatus=b.dataset.s; render(); });
  const cw=counts(rows.filter(cwF[cwStatus]),cwBy);
  $('cwBox').style.height=Math.max(220,cw.keys.length*24+60)+'px';
  set('chCountWise',cw.keys,cw.vals); charts.chCountWise.data.datasets[0].backgroundColor=cwStatus==='All'?css('--seq'):stageColor(cwStatus); charts.chCountWise.update(); charts.chCountWise.resize();
  $('cwTitle').textContent=`Candidates per ${{course:'Course',batch:'Batch',district:'District / State'}[cwBy]} · ${cwStatus==='All'?'all stages':cwStatus==='Admitted'?'seat confirmed':cwStatus}`;

  /* gauges & trends */
  const droppedTraining=cnt(r=>r.dropStage==='Training');
  setGauge('gAdm',pctS(admitted,applied)); setGauge('gCert',pctS(cert,finished+droppedTraining)); setGauge('gFem',pct(fem)); setGauge('gScst',pct(sc+st));
  const tm={},tc={}; rows.forEach(r=>{ const kk=pk(r.regDate,gran); tm[kk]=(tm[kk]||0)+1; if(r.certified) tc[kk]=(tc[kk]||0)+1; });
  const tk=Object.keys(tm).sort(),T=charts.chTrend; T.data.labels=tk.map(x=>plabel(x,gran)); T.data.datasets[0].data=tk.map(x=>tm[x]); T.data.datasets[1].data=tk.map(x=>tc[x]||0); T.update();
  const stages=[['Registered on portal',n],['Applied for a course',applied],['Seat confirmed',admitted],['Started training',started],['Completed training',finished],['Certified',cert]];
  const F=charts.chFunnel; F.data.labels=stages.map(s=>s[0]); F.data.datasets[0].data=stages.map(s=>s[1]); F.data.datasets[0]._pct=stages.map(s=>n?(s[1]/n*100).toFixed(1):0); F.data.datasets[0].backgroundColor=stages.map((_,i)=>seqColor(.95-i*.13)); F.update();
  const qk=[...new Set(DATA.map(r=>pk(r.regDate,'quarter')))].sort(),Cu=charts.chCumul; Cu.data.labels=qk;
  CAT_ORDER.forEach((cat,i)=>{ let run=0; const per={}; rows.filter(r=>r.category===cat).forEach(r=>{const q=pk(r.regDate,'quarter'); per[q]=(per[q]||0)+1;}); Cu.data.datasets[i].data=qk.map(q=>run+=(per[q]||0)); }); Cu.update();
  const wd=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],calM={}; rows.forEach(r=>{ const kk=r.regDate.slice(0,7)+'|'+wd[(D(r.regDate).getDay()+6)%7]; calM[kk]=(calM[kk]||0)+1; });
  const Ca=charts.chCal,xl=Ca.options.scales.x.labels,cal=[]; charts._months.forEach((m,i)=>wd.forEach(w=>cal.push({x:xl[i],y:w,v:calM[m+'|'+w]||0})));
  Object.assign(Ca.data.datasets[0],{data:cal,_max:Math.max(1,...cal.map(d=>d.v)),_nx:xl.length,_ny:7}); Ca.update();

  /* demographics */
  k=counts(rows,'category',CAT_ORDER); set('chCategory',k.keys,k.vals); set('chCatPie',k.keys,k.vals);
  k=counts(rows,'mode',['Offline','Online','Blended']); set('chMode',k.keys,k.vals);
  const ah=hist(rows.map(r=>r.age),16,2,14); ah.labels[13]='42+'; set('chAgeHist',ah.labels,ah.vals);
  const GC=charts.chGenCat; GC.data.labels=CAT_ORDER; GEN_ORDER.forEach((g,i)=>{ GC.data.datasets[i].data=CAT_ORDER.map(cat=>{ const t=cnt(r=>r.category===cat); return t?cnt(r=>r.category===cat&&r.gender===g)/t*100:0; }); }); GC.update();
  k=counts(rows,'ageGroup',AGE_ORDER); set('chAge',k.keys,k.vals);
  k=counts(rows,'qual',QUAL_ORDER); set('chQual',k.keys,k.vals);
  set('chArea',['Urban','Rural','PwD','Non-PwD'],[cnt(r=>r.area==='Urban'),cnt(r=>r.area==='Rural'),pwd,n-pwd]); charts.chArea.data.datasets[0].backgroundColor=[c[0],c[0],c[1],c[1]]; charts.chArea.update();

  /* region */
  const zk=counts(rows,'zone'); set('chZone',zk.keys,zk.vals);
  const ZC=charts.chZoneCat; ZC.data.labels=zk.keys; CAT_ORDER.forEach((g,i)=>ZC.data.datasets[i].data=zk.keys.map(z=>cnt(r=>r.zone===z&&r.category===g))); ZC.update();
  const ZG=charts.chZoneGen; ZG.data.labels=zk.keys; GEN_ORDER.forEach((g,i)=>ZG.data.datasets[i].data=zk.keys.map(z=>cnt(r=>r.zone===z&&r.gender===g))); ZG.update();
  const dk=counts(rows,'district'); set('chDistrict',dk.keys.slice(0,15),dk.vals.slice(0,15));
  const top=dk.keys.slice(0,15),DC=charts.chDistCat,dcd=[]; top.forEach(d=>CAT_ORDER.forEach(cat=>dcd.push({x:cat,y:d,v:cnt(r=>r.district===d&&r.category===cat)})));
  DC.options.scales.y.labels=top; Object.assign(DC.data.datasets[0],{data:dcd,_max:Math.max(1,...dcd.map(d=>d.v)),_nx:5,_ny:Math.max(1,top.length)}); DC.update();

  /* courses & batches */
  const bs=l=>(BATCH[l]||{start:''}).start; const bl=[...new Set(rows.map(r=>r.batch))].sort((a,b)=>bs(a)<bs(b)?1:-1).slice(0,16);
  const BC=charts.chBatch; BC.data.labels=bl; STATUS_ORDER.forEach((s,i)=>BC.data.datasets[i].data=bl.map(b=>cnt(r=>r.batch===b&&r.status===s))); BC.update();
  const ck=counts(rows,'course'),TR=charts.chTree; TR.data.datasets[0].tree=ck.keys.map((co,i)=>({course:co,n:ck.vals[i]})); TR.data.datasets[0]._max=Math.max(1,...ck.vals); TR.update();
  const CS=charts.chCourse; CS.data.labels=ck.keys; STATUS_ORDER.forEach((s,i)=>CS.data.datasets[i].data=ck.keys.map(co=>cnt(r=>r.course===co&&r.status===s))); CS.update();
  const perf=ck.keys.map(co=>{ const all=rows.filter(r=>r.course===co),fin=all.filter(r=>r.finished||r.dropStage==='Training'),st2=all.filter(r=>r.started);
    return {label:co,x:all.length,y:pctS(fin.filter(r=>r.certified).length,fin.length),drop:pctS(st2.filter(r=>r.dropStage==='Training').length,st2.length),fin:fin.length,hours:COURSE[co].hours,r:5+Math.sqrt(COURSE[co].hours)/1.5}; });
  const pd=perf.filter(p=>p.fin>0); charts.chBubble.data.datasets[0].data=pd; charts.chBubble.update();
  const RA=charts.chRadar; RA.data.labels=pd.map(p=>p.label); RA.data.datasets[0].data=pd.map(p=>p.y); RA.data.datasets[1].data=pd.map(p=>p.drop); RA.update();
  const mh=hist(rows.filter(r=>r.marks!=null).map(r=>r.marks),20,5,16); set('chMarks',mh.labels,mh.vals); charts.chMarks.data.datasets[0].backgroundColor=mh.labels.map(l=>parseInt(l)<50?c[1]:c[0]); charts.chMarks.update();
  const at=hist(rows.filter(r=>r.attendance!=null).map(r=>r.attendance),10,5,19); at.labels[18]='100'; set('chAtt',at.labels,at.vals);
  const CC=charts.chCourseCat,ccd=[]; COURSE_NAMES.forEach(co=>CAT_ORDER.forEach(cat=>ccd.push({x:cat,y:co,v:cnt(r=>r.course===co&&r.category===cat)})));
  Object.assign(CC.data.datasets[0],{data:ccd,_max:Math.max(1,...ccd.map(d=>d.v)),_nx:5,_ny:COURSE_NAMES.length}); CC.update();

  /* fees */
  const payers=cnt(r=>r.pay==='Paid'),pendN=cnt(r=>r.pay==='Payment pending'),freeAdm=cnt(r=>r.waived>0);
  $('feeKpis').innerHTML=[['Fees collected',lakh(coll),`${nf(payers)} paying students`,'var(--s1)'],['Payments pending',lakh(pend),`${nf(pendN)} applications awaiting payment`,'var(--s2)'],
    ['Waived · SC/ST free seats',lakh(waived),`${nf(freeAdm)} students admitted free`,'var(--s3)'],['Avg fee per paying student','₹'+nf(payers?coll/payers:0),'across all courses','var(--s7)']]
    .map(([l,v,s,col])=>`<div class="stat" style="--c:${col};cursor:default"><div><div class="l">${l}</div><div class="v">${v}</div><div class="s">${s}</div></div></div>`).join('');
  k=counts(rows,'pay',PAY_ORDER); set('chPay',k.keys,k.vals);
  const pf=COURSE_NAMES.map(co=>{ const a=rows.filter(r=>r.course===co&&r.pendingAmt>0); return [co,a.reduce((x,r)=>x+r.pendingAmt,0)/1000,a.length]; }).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);
  set('chPendFee',pf.map(x=>x[0]),pf.map(x=>x[1])); charts.chPendFee.data.datasets[0]._n=pf.map(x=>x[2]);
  const bins=[['0–3',0,3],['4–7',4,7],['8–14',8,14],['15–30',15,30],['31+',31,1e9]], pendRows=rows.filter(r=>r.status==='Pending');
  set('chAgeing',bins.map(b=>b[0]+' days'),bins.map(([,a,b])=>pendRows.filter(r=>{ const d=dayDiff(D(r.appliedDate),TODAY); return d>=a&&d<=b; }).length));
  const FC=charts.chFeeCourse; FC.data.labels=ck.keys; FC.data.datasets[0].data=ck.keys.map(co=>rows.filter(r=>r.course===co).reduce((a,r)=>a+r.feePaid,0)/1e5);
  FC.data.datasets[1].data=ck.keys.map(co=>rows.filter(r=>r.course===co).reduce((a,r)=>a+r.waived,0)/1e5); FC.data.datasets[2].data=ck.keys.map(co=>rows.filter(r=>r.course===co).reduce((a,r)=>a+r.pendingAmt,0)/1e5); FC.update();
  const bq=[...new Set(DATA.map(r=>pk(r.batchStart,'quarter')))].sort(),FT=charts.chFeeTrend; FT.data.labels=bq;
  FT.data.datasets[0].data=bq.map(q=>rows.filter(r=>pk(r.batchStart,'quarter')===q).reduce((a,r)=>a+r.feePaid,0)/1e5); FT.data.datasets[1].data=bq.map(q=>rows.filter(r=>pk(r.batchStart,'quarter')===q).reduce((a,r)=>a+r.waived,0)/1e5); FT.update();

  renderInsights(rows); renderTargets(); renderCompare(); buildCourseMenu(); syncHash();
  renderChips(); if(user) renderTable();
  $('countInfo').textContent=`${nf(n)} of ${nf(DATA.length)} applications · ${CONFIG.sample?'incl. sample data':'real registrations only'} · updated ${META.updatedAt?new Date(META.updatedAt).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'}):'–'}`;
}
function renderChips(){
  const a=Object.keys(LABELS).filter(k=>state[k]);
  $('chips').innerHTML=a.map(k=>`<span class="chip">${LABELS[k]}: <b>${state[k]}</b><button data-k="${k}" aria-label="Remove">×</button></span>`).join('');
  $('chips').querySelectorAll('button').forEach(b=>b.onclick=()=>{ const k=b.dataset.k; state[k]=''; if(k==='from'||k==='to') $('f_'+k).value=''; if(k==='zone') state.district=''; page=0; buildSelects(); render(); });
}

/* =====================================================================
   8. UPCOMING BATCHES & LIVE ACTIVITY
   ===================================================================== */
function batchStats(b,rows){ const r=rows.filter(x=>x.batch===b.label); return {adm:r.filter(x=>x.status==='Admitted').length,pend:r.filter(x=>x.status==='Pending').length,reg:r.filter(x=>x.status==='Registered').length,canc:r.filter(x=>x.status==='Dropped').length,
  scst:r.filter(x=>x.applied&&(x.category==='SC'||x.category==='ST')).length,fem:r.filter(x=>x.applied&&x.gender==='Female').length,app:r.filter(x=>x.applied).length}; }
function renderBatches(rows){
  if(!$('batches')) return;   // the course-by-course batch cards were removed from Home
  const up=BATCHES.filter(b=>D(b.start)>TODAY&&(!state.course||b.course===state.course)&&(!state.batch||b.label===state.batch));
  const ca=stageColor('Admitted'),cp=stageColor('Pending');
  $('seatLegend').innerHTML=`<span><i style="background:${ca}"></i>Seat confirmed</span><span><i style="background:${cp}"></i>Application pending</span><span><i style="background:var(--track)"></i>Seats still open</span>`;
  $('batches').innerHTML=up.map(b=>{ const c=COURSE[b.course],s=batchStats(b,rows),dl=dayDiff(TODAY,D(b.applyBy)),ds=dayDiff(TODAY,D(b.start)),demand=s.adm+s.pend,base=Math.max(b.seats,demand);
    let tag; if(s.adm>=b.seats) tag=['hot','Full · waitlist '+s.pend]; else if(demand>b.seats) tag=['hot',demand/b.seats>=1.15?`Oversubscribed ×${(demand/b.seats).toFixed(1)}`:`+${demand-b.seats} over seats`]; else if(demand>=b.seats*.8) tag=['fill','Filling fast']; else if(dl<=10&&demand<b.seats*.5) tag=['low','Low interest']; else tag=['ok','Seats available'];
    return `<article class="bc" style="--bcol:${ca}"><div class="top"><div><span class="code">${b.label} · ${c.mode}</span><a class="nm" href="${courseUrl(c)}" target="_blank" rel="noopener" title="Open on nielitahmedabad.in">${c.name}&nbsp;↗</a></div><span class="tag ${tag[0]}">${tag[1]}</span></div>
      <div class="meta"><span>🗓 Starts ${niceDate(b.start)}</span><span>⏱ ${c.hours} h</span><span>₹${nf(c.fee)}${c.freeSCST?' · free SC/ST':''}</span></div>
      <div class="seatbar" title="${s.adm} confirmed, ${s.pend} pending, ${b.seats} seats"><i style="width:${s.adm/base*100}%;background:${ca}"></i><i style="width:${s.pend/base*100}%;background:${cp}"></i></div>
      <div class="nums"><span><b>${s.adm}</b> / ${b.seats} seats confirmed</span><span><b>${s.pend}</b> pending</span><span><b>${s.reg}</b> interested</span></div>
      <div class="cd"><span>${dl>=0?`Apply by ${niceDate(b.applyBy)} · <b>${dl}</b> day${dl===1?'':'s'} left`:`Starts in <b>${ds}</b> day${ds===1?'':'s'}`}</span><a href="${applyUrl(c)}" target="_blank" rel="noopener">Apply page ↗</a></div></article>`; }).join('')
    ||'<div class="card"><div class="cb">No upcoming batches for this selection.</div></div>';
}
let LIVE_NEW=new Set();
const EVT={Registered:'New registration',Pending:'Application submitted',Admitted:'Seat confirmed',Ongoing:'Batch started',Completed:'Training completed',Certified:'Certificates issued',Dropped:'Dropped / cancelled'};
function relTime(ts){ const s=(Date.now()-ts)/1000; if(s>=0&&s<60) return 'just now'; if(s>=0&&s<3600) return Math.floor(s/60)+' min ago'; const d=dayDiff(new Date(new Date(ts).setHours(0,0,0,0)),TODAY); return d<=0?'today':d===1?'yesterday':d+' days ago'; }
function renderFeed(rows){
  const g={}; rows.forEach(r=>{ const key=['Ongoing','Completed','Certified'].includes(r.status)?`${r.status}|${r.batch}|${r.updated}`:r.id; const e=g[key]||(g[key]={r,n:0,ts:0}); e.n++; e.ts=Math.max(e.ts,r.ts); });
  const ev=Object.values(g).sort((a,b)=>b.ts-a.ts).slice(0,12);
  $('feed').innerHTML=ev.map(({r,n,ts})=>{ const many=n>1;
    const sub=many?`${n} students · ${r.batch}`:['Registered','Pending'].includes(r.status)?`${r.course} · ${r.district} · ${r.category}`:`${r.batch} · ${r.district}`;
    return `<li class="${LIVE_NEW.has(r.id)?'new':''}"><span class="dot" style="background:${stageColor(r.status)}">${STAGE_ICON[r.status]}</span><span class="tx"><b>${EVT[r.status]}</b>${many?'':' · '+r.course}${r.demo&&CONFIG.sample?' <em class="dtag">REAL</em>':''}<span>${sub}</span></span><span class="tm">${relTime(ts)}</span></li>`; }).join('');
}
let liveTimer=null,lastTs=0;
function applyChanges(list,quiet){ if(!list||!list.length) return; const idx=new Map(DATA.map((r,i)=>[r.id,i]));
  list=list.filter(r=>!idx.has(r.id)||DATA[idx.get(r.id)].ts<r.ts); if(!list.length) return;
  list.forEach(r=>{ if(idx.has(r.id)) DATA[idx.get(r.id)]=r; else DATA.push(r); lastTs=Math.max(lastTs,r.ts); });
  if(quiet){ buildSelects(); render(); return; }
  LIVE_NEW=new Set(list.map(r=>r.id)); const r=list.slice().sort((a,b)=>b.ts-a.ts)[0];
  toast(list.length>1?`🔄 ${list.length} updates · latest: ${EVT[r.status]} · ${r.course}`:`${STAGE_ICON[r.status]} ${EVT[r.status]} · ${r.course} · ${r.district}`); buildSelects(); render(); }
function setLive(on){
  $('liveBtn').classList.toggle('on',on); $('liveState').classList.toggle('on',on); $('liveState').querySelector('span').textContent=on?'Live · checking every '+Math.round(CONFIG.livePollMs/1000)+' s':'Paused';
  clearInterval(liveTimer); liveTimer=null;
  if(on){ lastTs=Math.max(...DATA.map(r=>r.ts)); const tick=async()=>{ try{ applyChanges(await fetchChanges(lastTs)); }catch(e){ console.warn('live update failed',e); } };
    liveTimer=setInterval(tick,CONFIG.demoEvents?Math.min(8000,CONFIG.livePollMs):CONFIG.livePollMs); }
}
$('liveBtn').onclick=()=>setLive(!liveTimer);

/* =====================================================================
   9. INSIGHTS, TARGETS, COMPARE
   ===================================================================== */
function toast(msg){ const t=$('toast'); t.textContent=msg; t.classList.add('on'); clearTimeout(t._h); t._h=setTimeout(()=>t.classList.remove('on'),2600); }
function renderInsights(rows){
  const n=rows.length,ins=[],att=[],c=S();
  const d90=daysAgo(90),d180=daysAgo(180),recent=rows.filter(r=>r.regDate>d90),prev=rows.filter(r=>r.regDate>d180&&r.regDate<=d90);
  if(n){
    const g=prev.length?(recent.length-prev.length)/prev.length*100:0;
    ins.push({ic:g>=0?'📈':'📉',col:g>=0?c[5]:c[1],html:`<b>${nf(recent.length)}</b> new registrations in the last 90 days — <b>${g>=0?'up':'down'} ${Math.abs(g).toFixed(1)}%</b> on the previous 90 days.`,act:()=>{ state.from=d90; $('f_from').value=d90; render(); }});
    const up=BATCHES.filter(b=>D(b.start)>TODAY&&(!state.course||b.course===state.course)).map(b=>Object.assign({b},batchStats(b,rows))).map(x=>Object.assign(x,{ratio:(x.adm+x.pend)/x.b.seats})).sort((a,b)=>b.ratio-a.ratio);
    if(up[0]&&up[0].ratio>1) ins.push({ic:'🔥',col:c[1],html:`<b>${up[0].b.label}</b> has <b>${up[0].adm+up[0].pend}</b> applications for <b>${up[0].b.seats}</b> seats (×${up[0].ratio.toFixed(1)}) — consider an extra batch.`,act:()=>setFilter('batch',up[0].b.label)});
    const dk=counts(rows,'district'),top3=dk.vals.slice(0,3).reduce((a,b)=>a+b,0);
    ins.push({ic:'📍',col:c[0],html:`<b>${dk.keys[0]}</b> sends <b>${pctS(dk.vals[0],n).toFixed(0)}%</b> of students; the top 3 districts make up <b>${pctS(top3,n).toFixed(0)}%</b>.`,act:()=>setFilter('district',dk.keys[0])});
    const gr=rows.filter(r=>MAP.centroid[r.district]),far=gr.filter(r=>km(MAP.centroid[r.district],HUB)>150).length;
    if(gr.length) ins.push({ic:'🧭',col:c[6],html:`<b>${pctS(gr.length-far,gr.length).toFixed(0)}%</b> of Gujarat students live within 150 km of the Chandkheda campus; <b>${nf(far)}</b> travel from further away.`,act:()=>document.querySelector('#mapCatch').scrollIntoView({behavior:'smooth',block:'center'})});
    const grow=COURSE_NAMES.map(co=>{ const a=recent.filter(r=>r.course===co).length,b=prev.filter(r=>r.course===co).length; return {co,a,b,g:b>=8?(a-b)/b*100:-1e9}; }).sort((x,y)=>y.g-x.g)[0];
    if(grow&&grow.g>-1e9) ins.push({ic:'🚀',col:c[2],html:`<b>${grow.co}</b> is growing fastest: <b>${grow.a}</b> registrations vs ${grow.b} in the prior 90 days (<b>${grow.g>=0?'+':''}${grow.g.toFixed(0)}%</b>).`,act:()=>setFilter('course',grow.co)});
    const stD=Object.entries(counts(rows,'district').map).filter(([,v])=>v>=15).map(([d,v])=>[d,pctS(rows.filter(r=>r.district===d&&r.category==='ST').length,v)]).sort((a,b)=>b[1]-a[1])[0];
    if(stD&&stD[1]>0) ins.push({ic:'🌿',col:c[3],html:`Tribal outreach: <b>${stD[0]}</b> has the highest ST share at <b>${stD[1].toFixed(0)}%</b> of its students.`,act:()=>setFilter('district',stD[0])});
    const wv=rows.reduce((a,r)=>a+r.waived,0),wn=rows.filter(r=>r.waived>0).length;
    if(wn) ins.push({ic:'💰',col:c[2],html:`<b>${lakh(wv)}</b> in fees waived for <b>${nf(wn)}</b> SC/ST students admitted to free-for-SC/ST courses.`,act:()=>setFilter('pay','SC/ST free')});
    const done=COURSE_NAMES.map(co=>{ const f=rows.filter(r=>r.course===co&&(r.finished||r.dropStage==='Training')),s2=rows.filter(r=>r.course===co&&r.started); return {co,n:f.length,cert:pctS(f.filter(r=>r.certified).length,f.length),drop:pctS(s2.filter(r=>r.dropStage==='Training').length,s2.length),ns:s2.length}; });
    const best=done.filter(x=>x.n>=20).sort((a,b)=>b.cert-a.cert)[0];
    if(best) ins.push({ic:'🏅',col:c[5],html:`Best outcome: <b>${best.co}</b> certifies <b>${best.cert.toFixed(0)}%</b> of students in finished batches.`,act:()=>setFilter('course',best.co)});
    /* attention */
    const oldPend=rows.filter(r=>r.status==='Pending'&&dayDiff(D(r.appliedDate),TODAY)>10);
    if(oldPend.length) att.push({ic:'⏳',col:'#dc3c3d',html:`<b>${nf(oldPend.length)}</b> applications have waited <b>over 10 days</b> for document / payment verification.`,act:()=>setFilter('status','Pending')});
    const pendAmt=rows.reduce((a,r)=>a+r.pendingAmt,0);
    if(pendAmt) att.push({ic:'💳',col:'#f2a600',html:`<b>${lakh(pendAmt)}</b> in fees not yet received from <b>${nf(rows.filter(r=>r.pendingAmt>0).length)}</b> applicants.`,act:()=>setFilter('pay','Payment pending')});
    const low=up.filter(x=>dayDiff(TODAY,D(x.b.applyBy))<=10&&x.ratio<.6);
    if(low.length) att.push({ic:'📉',col:'#f2a600',html:`Low demand close to deadline: <b>${low[0].b.label}</b> has only <b>${low[0].adm+low[0].pend}</b> applicants for ${low[0].b.seats} seats${low.length>1?` (+${low.length-1} more batch${low.length>2?'es':''})`:''}.`,act:()=>setFilter('batch',low[0].b.label)});
    const hi=done.filter(x=>x.ns>=20&&x.drop>=15).sort((a,b)=>b.drop-a.drop);
    if(hi.length) att.push({ic:'⚠️',col:'#dc3c3d',html:`High dropout: <b>${hi[0].co}</b> loses <b>${hi[0].drop.toFixed(0)}%</b> of students who start${hi.length>1?`; also ${hi.slice(1,3).map(x=>x.co).join(', ')}`:''}.`,act:()=>setFilter('course',hi[0].co)});
    const risk=rows.filter(r=>r.status==='Ongoing'&&r.attendance!=null&&r.attendance<65);
    if(risk.length) att.push({ic:'🕒',col:'#f2a600',html:`<b>${nf(risk.length)}</b> ${risk.length>1?'students in training have':'student in training has'} attendance below <b>65%</b>.`,act:()=>setFilter('status','Ongoing')});
    const reached=new Set(rows.filter(r=>r.regDate>d180).map(r=>r.district)),miss=GUJ_GEO.features.map(f=>f.properties.district).filter(d=>!reached.has(d));
    if(miss.length&&!state.district) att.push({ic:'🗺',col:'#f97316',html:`<b>${miss.length}</b> district${miss.length>1?'s':''} sent no students in 6 months: ${miss.slice(0,5).join(', ')}${miss.length>5?'…':''}.`,act:()=>document.querySelector('#mapDistrict').scrollIntoView({behavior:'smooth',block:'center'})});
  }
  const li=x=>`<li style="--c:${x.col}"><span class="i">${x.ic}</span><span>${x.html}</span><span class="go">›</span></li>`;
  $('insights').innerHTML=ins.length?ins.slice(0,7).map(li).join(''):'<li class="empty"><span class="i">ℹ️</span><span>No students match the current filters.</span></li>';
  $('attention').innerHTML=att.length?att.slice(0,6).map(li).join(''):'<li class="empty" style="--c:var(--s6)"><span class="i">✅</span><span>Nothing needs attention for this selection.</span></li>';
  $('attnCount').textContent=att.length?`${att.length} item${att.length>1?'s':''}`:'All clear';
  $('attnCount').style.cssText=att.length?'background:#fee2e2;color:#991b1b':'background:#dcfce7;color:#166534';
  [['insights',ins.slice(0,7)],['attention',att.slice(0,6)]].forEach(([id,list])=>$(id).querySelectorAll('li:not(.empty)').forEach((el,i)=>el.onclick=list[i].act));
}
function renderTargets(){
  const T=TARGETS,s0=D(T.fyStart),e0=D(T.fyEnd),elapsed=clamp((TODAY-s0)/(e0-s0),0,1),daysLeft=Math.max(0,dayDiff(TODAY,e0));
  const cap=co=>COURSE[co].seats*12/COURSE[co].every, capSum=COURSE_NAMES.reduce((a,co)=>a+cap(co),0);
  const tgtOf=co=>Math.round(T.students*cap(co)/capSum);
  const fy=DATA.filter(r=>r.admitted&&r.batchStart>=T.fyStart&&r.batchStart<=T.fyEnd);
  const courses=state.course?[state.course]:COURSE_NAMES;
  const total=state.course?tgtOf(state.course):T.students, got=fy.filter(r=>courses.includes(r.course)).length;
  const onTrack=got>=total*elapsed,c=S(),ok=c[5],bad=c[1];
  const ch=charts.chTarget; ch.data.datasets[0].data=[Math.min(got,total),Math.max(0,total-got)]; ch.data.datasets[0].backgroundColor=[onTrack?ok:bad,css('--track')]; ch.update();
  $('tgtTitle').textContent=`Target vs Achievement · ${T.fyLabel}`;
  $('tgtCenter').innerHTML=`<div class="v" style="color:${onTrack?ok:bad}">${pctS(got,total).toFixed(0)}%</div><div class="s">${nf(got)} of ${nf(total)} trained / in training</div><div class="s" style="font-weight:700;color:${onTrack?ok:bad}">${onTrack?'✔ On track':'⚠ Behind plan'}</div>`;
  const mE=Math.max(.5,elapsed*12),mL=Math.max(.5,daysLeft/30.4);
  $('tgtFacts').innerHTML=`<div>Expected by today<b>${nf(total*elapsed)}</b></div><div>Days left in FY<b>${daysLeft}</b></div><div>Current pace<b>${nf(got/mE)}/month</b></div><div>Needed pace<b>${nf(Math.max(0,total-got)/mL)}/month</b></div>`;
  $('tgtSub').textContent=`${(elapsed*100).toFixed(0)}% of the year gone · counts students admitted to batches starting this FY`;
  // (the per-course progress list was removed — choose a course from the 🎓 menu to see its target)
  const fyc=fy.filter(r=>courses.includes(r.course)),N=fyc.length;
  const inc=[['SC + ST share',pctS(fyc.filter(r=>r.category==='SC'||r.category==='ST').length,N),T.scstShare],['Women share',pctS(fyc.filter(r=>r.gender==='Female').length,N),T.womenShare],['PwD share',pctS(fyc.filter(r=>r.pwd==='Yes').length,N),T.pwdShare]];
  $('inclusion').innerHTML=inc.map(([l,v,t])=>{ const mx=Math.max(v,t)*1.25||1; return `<div class="it">${l}<br><b>${v.toFixed(1)}%</b> <span>· target ${t}%</span><div class="tr"><div class="fl" style="width:${v/mx*100}%;background:${v>=t?ok:bad}"></div><div class="mk" style="left:${t/mx*100}%"></div></div></div>`; }).join('');
}
const cmp={dim:'course',a:'',b:''};
function metrics(rs){ const n=rs.length,ap=rs.filter(r=>r.applied),fin=rs.filter(r=>r.finished||r.dropStage==='Training'),st=rs.filter(r=>r.started),att=rs.filter(r=>r.attendance!=null),mk=rs.filter(r=>r.marks!=null);
  return {Students:n,'Women %':pctS(rs.filter(r=>r.gender==='Female').length,n),'SC + ST %':pctS(rs.filter(r=>r.category==='SC'||r.category==='ST').length,n),'Seat confirmed %':pctS(ap.filter(r=>r.admitted).length,ap.length),
    'Certified %':pctS(fin.filter(r=>r.certified).length,fin.length),'Dropout %':pctS(st.filter(r=>r.dropStage==='Training').length,st.length),'Avg attendance':att.length?att.reduce((a,r)=>a+r.attendance,0)/att.length:0,'Avg score':mk.length?mk.reduce((a,r)=>a+r.marks,0)/mk.length:0}; }
function renderCompare(){
  const base=filtered(cmp.dim),field=FILTERS[cmp.dim]||cmp.dim,opts=counts(base,field).keys;
  if(!opts.includes(cmp.a)) cmp.a=opts[0]||''; if(!opts.includes(cmp.b)||cmp.b===cmp.a) cmp.b=opts.find(o=>o!==cmp.a)||cmp.a;
  const optH=v=>opts.map(o=>`<option ${o===v?'selected':''}>${o}</option>`).join('');
  $('cmpA').innerHTML=optH(cmp.a); $('cmpB').innerHTML=optH(cmp.b); $('cmpDim').value=cmp.dim;
  const A=base.filter(r=>r[field]===cmp.a),B=base.filter(r=>r[field]===cmp.b),mA=metrics(A),mB=metrics(B),c=S();
  const lower=new Set(['Dropout %']),fmtv=(k,v)=>k==='Students'?nf(v):k.startsWith('Avg')?v.toFixed(1):v.toFixed(1)+'%';
  $('fly').innerHTML=`<div class="flyhead"><span></span><span style="text-align:right;color:${c[1]}">${cmp.a}</span><span></span><span style="color:${c[0]}">${cmp.b}</span><span></span></div>`+Object.keys(mA).map(k=>{ const a=mA[k],b=mB[k],mx=k==='Students'?(Math.max(a,b)||1):100;
    const aw=lower.has(k)?a<b:a>b,bw=lower.has(k)?b<a:b>a;
    return `<div class="fr"><span class="va l ${aw?'win':''}">${fmtv(k,a)}</span><span class="bar l"><i style="width:${a/mx*100}%;background:${c[1]}"></i></span><span class="lab">${k}${lower.has(k)?' ↓':''}</span><span class="bar"><i style="width:${b/mx*100}%;background:${c[0]}"></i></span><span class="va ${bw?'win':''}">${fmtv(k,b)}</span></div>`; }).join('');
  const rk=Object.keys(mA).filter(k=>k!=='Students');
  const R=charts.chCmpRadar; R.data.labels=rk; [[mA,cmp.a],[mB,cmp.b]].forEach(([m,l],i)=>{ R.data.datasets[i].label=l; R.data.datasets[i].data=rk.map(k=>m[k]); }); R.update();
  const qk=[...new Set(DATA.map(r=>pk(r.regDate,'quarter')))].sort(),Tr=charts.chCmpTrend; Tr.data.labels=qk;
  [[A,cmp.a],[B,cmp.b]].forEach(([rs,l],i)=>{ Tr.data.datasets[i].label=l; Tr.data.datasets[i].data=qk.map(q=>rs.filter(r=>pk(r.regDate,'quarter')===q).length); }); Tr.update();
  const St=charts.chCmpStatus; St.data.labels=[cmp.a,cmp.b]; STATUS_ORDER.forEach((s,i)=>St.data.datasets[i].data=[A,B].map(rs=>pctS(rs.filter(r=>r.status===s).length,rs.length))); St.update();
}
$('cmpDim').onchange=e=>{ cmp.dim=e.target.value; cmp.a=cmp.b=''; renderCompare(); syncHash(); };
$('cmpA').onchange=e=>{ cmp.a=e.target.value; renderCompare(); syncHash(); };
$('cmpB').onchange=e=>{ cmp.b=e.target.value; renderCompare(); syncHash(); };
$('cmpSwap').onclick=()=>{ [cmp.a,cmp.b]=[cmp.b,cmp.a]; renderCompare(); syncHash(); };

/* =====================================================================
   10. EXPAND, SHARE, PRINT
   ===================================================================== */
let zChart=null,zId=null;
function cloneDeep(o,seen=new WeakMap()){ if(o===null||typeof o!=='object') return o; if(seen.has(o)) return seen.get(o);
  const out=Array.isArray(o)?[]:{}; seen.set(o,out); for(const k of Object.keys(o)){ if(k.startsWith('$')) continue; out[k]=cloneDeep(o[k],seen); } return out; }
function chartTable(id){
  const ch=charts[id],t=ch.config.type,d=ch.data;
  if(t==='matrix'){ const pts=d.datasets[0].data,xs=[...new Set(pts.map(p=>p.x))],ys=[...new Set(pts.map(p=>p.y))]; return {head:['',...xs],rows:ys.map(y=>[y,...xs.map(x=>(pts.find(p=>p.x===x&&p.y===y)||{v:0}).v)])}; }
  if(t==='treemap') return {head:['Course','Students'],rows:d.datasets[0].tree.map(r=>[r.course,r.n])};
  if(t==='bubble') return {head:['Course','Students','Certification %','Hours'],rows:d.datasets[0].data.map(p=>[p.label,p.x,p.y.toFixed(1),p.hours])};
  const ds=d.datasets.filter(x=>!x.hidden),r2=v=>typeof v==='number'&&!Number.isInteger(v)?+v.toFixed(2):v;
  return {head:['',...ds.map(x=>x.label||'Value')],rows:d.labels.map((l,i)=>[l,...ds.map(x=>r2(x.data[i]))])};
}
function openZoom(id){
  zId=id; const card=$(id).closest('.card'),h=card.querySelector('h3');
  $('zTitle').textContent=(h?h.childNodes[0].textContent:id).trim(); $('zSub').textContent=(card.querySelector('.hint')||{}).textContent||'Expanded view';
  $('zoomModal').classList.add('on'); setZView('chart');
  if(zChart) zChart.destroy(); const raw=charts[id]._raw;
  zChart=new Chart($('zCanvas'),{type:raw.type,data:cloneDeep(charts[id].data),options:raw.options,plugins:raw.plugins});
  const tb=chartTable(id);
  $('zTable').innerHTML=`<table><thead><tr>${tb.head.map((x,i)=>`<th class="${i?'num':''}">${x}</th>`).join('')}</tr></thead><tbody>${tb.rows.map(r=>`<tr>${r.map((x,i)=>`<td class="${i?'num':''}">${typeof x==='number'?x.toLocaleString('en-IN'):x}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
function setZView(v){ $('zView').querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.v===v)); $('zChartBox').style.display=v==='chart'?'':'none'; $('zTable').style.display=v==='table'?'':'none'; }
function closeZoom(){ $('zoomModal').classList.remove('on'); if(zChart){ zChart.destroy(); zChart=null; } }
$('zView').querySelectorAll('button').forEach(b=>b.onclick=()=>setZView(b.dataset.v));
$('zCsv').onclick=()=>{ const t=chartTable(zId); downloadCSV(`${zId}_${stamp()}.csv`,t.head.map(h=>h||'Label'),t.rows); };
$('zPng').onclick=()=>{ if(!user) return openLogin(); const cv=document.createElement('canvas'),src=$('zCanvas'); cv.width=src.width; cv.height=src.height; const x=cv.getContext('2d'); x.fillStyle=css('--surface'); x.fillRect(0,0,cv.width,cv.height); x.drawImage(src,0,0); const a=document.createElement('a'); a.href=cv.toDataURL('image/png'); a.download=`${zId}_${stamp()}.png`; a.click(); };
function addExpandButtons(){
  document.querySelectorAll('.card canvas').forEach(cv=>{ if(['gAdm','gCert','gFem','gScst','chTarget'].includes(cv.id)) return;
    const ch=cv.closest('.card').querySelector('.ch'); if(!ch||ch.querySelector('.xbtn')) return;
    const b=document.createElement('button'); b.className='xbtn'; b.title='Expand · view as table'; b.setAttribute('aria-label','Expand chart'); b.textContent='⤢'; b.onclick=()=>openZoom(cv.id);
    const host=ch.querySelector('.right'); if(host) host.prepend(b); else { const wrap=document.createElement('span'); wrap.className='right'; const dl=ch.querySelector('.dl'); if(dl){ dl.replaceWith(wrap); wrap.append(b,dl); } else { ch.append(wrap); wrap.append(b); } } });
}
let curTab='home';
function syncHash(){ try{ const p=new URLSearchParams(); Object.keys(LABELS).forEach(k=>{ if(state[k]) p.set(k,state[k]); }); if(curTab!=='home') p.set('tab',curTab);
  if(curTab==='compare'){ p.set('cdim',cmp.dim); p.set('ca',cmp.a); p.set('cb',cmp.b); } const h=p.toString(); history.replaceState(null,'',h?'#'+h:location.pathname+location.search); }catch(e){} }
function applyHash(){ try{ const p=new URLSearchParams(location.hash.slice(1)); Object.keys(LABELS).forEach(k=>{ if(p.get(k)) state[k]=p.get(k); });
  ['from','to'].forEach(k=>{ if(state[k]) $('f_'+k).value=state[k]; }); if(p.get('cdim')){ cmp.dim=p.get('cdim'); cmp.a=p.get('ca')||''; cmp.b=p.get('cb')||''; }
  if(p.get('tab')) showTab(p.get('tab')); }catch(e){} }
$('shareBtn').onclick=async()=>{ syncHash(); try{ await navigator.clipboard.writeText(location.href); toast('🔗 Link to this view copied'); }catch(e){ prompt('Copy this link:',location.href); } };
$('printBtn').onclick=()=>{ if(!user){ openLogin(); toast('Login to print or save reports'); return; }
  const f=Object.keys(LABELS).filter(k=>state[k]).map(k=>`${LABELS[k]}: ${state[k]}`).join(' · ')||'No filters (all students)';
  $('printMeta').textContent=`Generated ${new Date().toLocaleString('en-IN')} by ${user.name} · ${f} · ${CONFIG.sample?'Includes sample (dummy) data':'Real registrations only'}`;
  document.body.classList.add('printing'); Object.values(charts).forEach(ch=>ch&&ch.resize&&ch.resize());
  setTimeout(()=>{ window.print(); document.body.classList.remove('printing'); Object.values(charts).forEach(ch=>ch&&ch.resize&&ch.resize()); },500); };
addEventListener('scroll',()=>$('toTop').classList.toggle('on',scrollY>700),{passive:true});
$('toTop').onclick=()=>scrollTo({top:0,behavior:reduceMotion?'auto':'smooth'});

/* =====================================================================
   11. PRESENT (MEETING) MODE — each Home section becomes a full slide
   ===================================================================== */
const PRES={on:false,i:0,timer:null,playing:true,t0:0};
const slides=()=>[...document.querySelectorAll('#p_home .slide')];
function presShow(i){ const sl=slides(); PRES.i=(i+sl.length)%sl.length; sl.forEach((s,j)=>s.classList.toggle('cur',j===PRES.i));
  $('pTitle').textContent=`${PRES.i+1} / ${sl.length} · ${sl[PRES.i].dataset.title}`;
  $('pDots').innerHTML=sl.map((_,j)=>`<i class="${j===PRES.i?'on':''}" data-j="${j}"></i>`).join(''); $('pDots').querySelectorAll('i').forEach(d=>d.onclick=()=>{ presShow(+d.dataset.j); presArm(); });
  scrollTo(0,0); requestAnimationFrame(()=>Object.values(charts).forEach(ch=>ch&&ch.resize&&ch.resize())); }
function presArm(){ clearTimeout(PRES.timer); const bar=$('pProg'); bar.style.transition='none'; bar.style.width='0';
  if(!PRES.playing) return; requestAnimationFrame(()=>{ bar.style.transition=`width ${CONFIG.presentSlideMs}ms linear`; bar.style.width='100%'; });
  PRES.timer=setTimeout(()=>{ presShow(PRES.i+1); presArm(); },CONFIG.presentSlideMs); }
function startPresent(){ PRES.on=true; showTab('home'); document.body.classList.add('present'); document.documentElement.classList.add('presenting');
  try{ document.documentElement.requestFullscreen?.().catch(()=>{}); }catch(e){}
  createCharts(); render(); presShow(0); presArm(); }
function stopPresent(){ if(!PRES.on) return; PRES.on=false; clearTimeout(PRES.timer); document.body.classList.remove('present'); document.documentElement.classList.remove('presenting');
  slides().forEach(s=>s.classList.remove('cur')); try{ if(document.fullscreenElement) document.exitFullscreen(); }catch(e){} createCharts(); render(); }
$('presentBtn').onclick=startPresent; $('exitPresent').onclick=stopPresent; $('pExit').onclick=stopPresent;
$('pNext').onclick=()=>{ presShow(PRES.i+1); presArm(); }; $('pPrev').onclick=()=>{ presShow(PRES.i-1); presArm(); };
$('pPlay').onclick=()=>{ PRES.playing=!PRES.playing; $('pPlay').textContent=PRES.playing?'⏸':'▶'; presArm(); };
document.addEventListener('fullscreenchange',()=>{ if(!document.fullscreenElement&&PRES.on) stopPresent(); });

/* =====================================================================
   12. AUTH, RECORDS & DOWNLOADS (login only — no registration)
   ===================================================================== */
let user=null,DETAILS={}; try{ user=JSON.parse(sessionStorage.getItem('nielit_user')||'null'); }catch(e){}
function openLogin(){ $('loginModal').classList.add('on'); $('lerr').textContent=''; setTimeout(()=>$('lu').focus(),50); }
function closeLogin(){ $('loginModal').classList.remove('on'); }
$('loginForm').onsubmit=async e=>{ e.preventDefault(); const u=await authenticate($('lu').value.trim(),$('lp').value);
  if(!u){ $('lerr').textContent='Invalid username or password.'; return; }
  user=u; try{ sessionStorage.setItem('nielit_user',JSON.stringify(u)); }catch(e){} $('lp').value=''; closeLogin(); await applyAuth(); };
function logout(){ user=null; DETAILS={}; try{ sessionStorage.removeItem('nielit_user'); }catch(e){} applyAuth(); }
async function applyAuth(){
  document.body.classList.toggle('authed',!!user);
  $('authArea').innerHTML=user?`<span class="user"><span class="av">${user.name[0]}</span>${user.name}<button class="tbtn" onclick="logout()">Logout</button></span>`:`<button class="loginbtn" onclick="openLogin()">➜ Login</button>`;
  $('lockIco').style.display=user?'none':''; $('lockedCard').style.display=user?'none':''; $('recordsArea').style.display=user?'':'none';
  if(user){ try{ DETAILS=await loadStaffDetails(); }catch(e){ DETAILS={}; } renderTable(); }
}
const COLS=[['id','Student ID'],['name','Name'],['mobile','Mobile'],['gender','Gender'],['category','Category'],['district','District'],['course','Course'],['batch','Batch'],['regDate','Registered'],['status','Status'],['pay','Fee status'],['attendance','Attend. %',1],['marks','Score',1],['feePaid','Fee paid (₹)',1]];
let sortKey='regDate',sortDir=-1,page=0; const PAGE=25;
const DEMO_CONTACTS={};
const withDetails=r=>Object.assign({},r,DETAILS[r.id]||{},DEMO_CONTACTS[r.id]?{name:DEMO_CONTACTS[r.id].name,mobile:DEMO_CONTACTS[r.id].mobile}:{});
function tableRows(){ const q=state.q.trim().toLowerCase(); return filtered().map(withDetails).filter(r=>!q||(r.name||'').toLowerCase().includes(q)||r.id.toLowerCase().includes(q)||(r.mobile||'').includes(q)); }
function renderTable(){
  const rows=tableRows().sort((a,b)=>{ const x=a[sortKey]??-1,y=b[sortKey]??-1; return (x>y?1:x<y?-1:0)*sortDir; });
  const pages=Math.max(1,Math.ceil(rows.length/PAGE)); page=Math.min(page,pages-1);
  $('tbl').tHead.innerHTML='<tr>'+COLS.map(([k,l,num])=>`<th class="${num?'num':''}" data-k="${k}">${l}${sortKey===k?(sortDir>0?' ▲':' ▼'):''}</th>`).join('')+'</tr>';
  $('tbl').tBodies[0].innerHTML=rows.slice(page*PAGE,(page+1)*PAGE).map(r=>'<tr>'+COLS.map(([k,,num])=>{ let v=r[k]??'–';
    if(k==='status') v=`<span class="pill" style="background:${stageColor(v)}">${v}</span>`; else if(k==='course') v=`<a href="${courseUrl(COURSE[v])}" target="_blank" rel="noopener">${v}</a>`; else if(num&&v!=='–') v=nf(v);
    return `<td class="${num?'num':''}">${v}</td>`; }).join('')+'</tr>').join('');
  $('tbl').tHead.querySelectorAll('th').forEach(th=>th.onclick=()=>{ const k=th.dataset.k; sortDir=sortKey===k?-sortDir:1; sortKey=k; renderTable(); });
  $('pageInfo').textContent=`Page ${page+1} of ${pages}`; $('tableHint').textContent=`${nf(rows.length)} students match the current filters · click a column to sort`;
}
$('prevBtn').onclick=()=>{ if(page>0){page--;renderTable();} }; $('nextBtn').onclick=()=>{ page++; renderTable(); };
$('f_q').oninput=e=>{ state.q=e.target.value; page=0; renderTable(); };
function saveCSV(name,header,rows){ const esc=v=>`"${String(v??'').replace(/"/g,'""')}"`;
  const csv=[header.map(esc).join(',')].concat(rows.map(r=>r.map(esc).join(','))).join('\n');
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv'})); a.download=name; a.click(); }
function downloadCSV(name,header,rows){ if(!user) return openLogin(); saveCSV(name,header,rows); }
const stamp=()=>fmt(new Date());
$('dlCsv').onclick=()=>{ const rs=tableRows(),keys=['id','name','mobile',...Object.keys(DATA[0]).filter(k=>!['id','ts'].includes(k))]; downloadCSV(`nielit_ahmedabad_students_${stamp()}.csv`,keys,rs.map(r=>keys.map(k=>r[k]))); };
$('dlPending').onclick=()=>downloadCSV(`pending_applications_${stamp()}.csv`,['Student ID','Name','Mobile','Course','Batch','Applied on','Days waiting','Category','Fee status','Amount due'],
  tableRows().filter(r=>r.status==='Pending').sort((a,b)=>a.appliedDate<b.appliedDate?-1:1).map(r=>[r.id,r.name,r.mobile,r.course,r.batch,r.appliedDate,dayDiff(D(r.appliedDate),TODAY),r.category,r.pay,r.pendingAmt]));
$('dlBatch').onclick=()=>{ const rows=filtered(); downloadCSV(`batch_summary_${stamp()}.csv`,['Batch','Course','Start','End','Seats',...STATUS_ORDER,'Seat fill %','Fees collected','Fees waived'],BATCHES.filter(b=>rows.some(r=>r.batch===b.label)).map(b=>{ const a=rows.filter(r=>r.batch===b.label);
  return [b.label,b.course,b.start,b.end,b.seats,...STATUS_ORDER.map(s=>a.filter(r=>r.status===s).length),pctS(a.filter(r=>r.admitted).length,b.seats).toFixed(0),a.reduce((x,r)=>x+r.feePaid,0),a.reduce((x,r)=>x+r.waived,0)]; })); };
$('dlSummary').onclick=()=>{ const rows=filtered(); downloadCSV(`summary_category_zone_${stamp()}.csv`,['Zone',...CAT_ORDER,'Total'],ZONE_ORDER.map(z=>[z,...CAT_ORDER.map(c=>rows.filter(r=>r.zone===z&&r.category===c).length),rows.filter(r=>r.zone===z).length])); };
$('dlSchedule').onclick=()=>downloadCSV(`upcoming_batches_${stamp()}.csv`,['Batch','Course','Start','Apply by','Hours','Mode','Fee','Free for SC/ST','Seats','Confirmed','Pending','Portal link'],
  BATCHES.filter(b=>D(b.start)>TODAY).map(b=>{ const c=COURSE[b.course],s=batchStats(b,DATA); return [b.label,c.name,b.start,b.applyBy,c.hours,c.mode,c.fee,c.freeSCST?'Yes':'No',b.seats,s.adm,s.pend,courseUrl(c)]; }));
document.querySelectorAll('.dl').forEach(b=>b.onclick=()=>{ if(!user) return openLogin();
  const save=cv=>{ const a=document.createElement('a'); a.href=cv.toDataURL('image/png'); a.download=`${b.dataset.c||b.dataset.svg}_${stamp()}.png`; a.click(); };
  if(b.dataset.c){ const ch=charts[b.dataset.c],cv=document.createElement('canvas'); cv.width=ch.canvas.width; cv.height=ch.canvas.height; const x=cv.getContext('2d'); x.fillStyle=css('--surface'); x.fillRect(0,0,cv.width,cv.height); x.drawImage(ch.canvas,0,0); save(cv); }
  else { const svg=$(b.dataset.svg).querySelector('svg').cloneNode(true); svg.querySelectorAll('path').forEach(p=>p.setAttribute('style',`fill:${p.style.fill};stroke:#fff;stroke-width:.6`));
    svg.setAttribute('width',1200); svg.setAttribute('height',860); const img=new Image(); img.onload=()=>{ const cv=document.createElement('canvas'); cv.width=1200; cv.height=860; const x=cv.getContext('2d'); x.fillStyle=css('--surface'); x.fillRect(0,0,1200,860); x.drawImage(img,0,0); save(cv); };
    img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg)); } });

/* =====================================================================
   13. UI WIRING & START
   ===================================================================== */
for(const k in FILTERS) $('f_'+k).onchange=e=>{ state[k]=e.target.value; if(k==='zone') state.district=''; if(k==='course') state.batch=''; page=0; buildSelects(); render(); };
$('f_from').onchange=e=>{ state.from=e.target.value; render(); }; $('f_to').onchange=e=>{ state.to=e.target.value; render(); };
$('resetBtn').onclick=()=>{ Object.keys(state).forEach(k=>state[k]=''); ['from','to','q'].forEach(k=>$('f_'+k).value=''); qDrill=null; page=0; buildSelects(); render(); };
$('moreBtn').onclick=()=>{ const o=$('filterbar').classList.toggle('open'); $('moreBtn').textContent=o?'Fewer filters ▴':'More filters ▾'; };
const segWire=(id,attr,fn)=>$(id).querySelectorAll('button').forEach(b=>b.onclick=()=>{ $(id).querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b)); fn(b.dataset[attr]); render(); });
segWire('granSeg','g',v=>gran=v); segWire('podSeg','m',v=>podMode=v); segWire('cwBy','b',v=>cwBy=v);
$('qBack').onclick=()=>{ qDrill=null; render(); };
$('showFlows').onchange=()=>render();
function showTab(t){ if(!$('p_'+t)) return; curTab=t; $('tabs').querySelectorAll('button[data-p]').forEach(x=>x.classList.toggle('on',x.dataset.p===t));
  document.querySelectorAll('.panel').forEach(p=>p.classList.toggle('on',p.id==='p_'+t)); Object.values(charts).forEach(ch=>ch&&ch.resize&&ch.resize()); syncHash(); }
$('tabs').querySelectorAll('button[data-p]').forEach(b=>b.onclick=()=>showTab(b.dataset.p));
/* Courses menu in the nav bar — built from data/courses.json, so new courses appear by themselves */
function buildCourseMenu(){
  const m=$('courseMenu'), cur=state.course, cnt=co=>DATA.filter(r=>r.course===co).length;
  $('courseNavLbl').textContent=cur?(COURSE[cur]?.code||cur):'All courses';
  $('courseNavBtn').classList.toggle('active',!!cur);
  m.innerHTML=`<div class="cmh">Show the dashboard for</div><button class="cmi ${cur?'':'on'}" role="menuitemradio" aria-checked="${!cur}" data-co=""><b>All courses</b><span>${nf(DATA.length)}</span></button>`
    +CATALOGUE.map(c=>`<button class="cmi ${cur===c.short?'on':''}" role="menuitemradio" aria-checked="${cur===c.short}" data-co="${c.short}"><span class="cc">${c.code||''}</span><b>${c.name}</b><span>${nf(cnt(c.short))}</span></button>`).join('');
  m.querySelectorAll('.cmi').forEach(b=>b.onclick=()=>{ const v=b.dataset.co; closeCourseMenu(); if(v!==state.course) setFilter('course',v||state.course); });
}
function openCourseMenu(){ buildCourseMenu(); const r=$('courseNavBtn').getBoundingClientRect(), m=$('courseMenu'); m.hidden=false;
  m.style.top=(r.bottom+6)+'px'; m.style.left=Math.max(8,Math.min(r.right-m.offsetWidth,innerWidth-m.offsetWidth-8))+'px'; $('courseNavBtn').setAttribute('aria-expanded','true'); }
function closeCourseMenu(){ $('courseMenu').hidden=true; $('courseNavBtn').setAttribute('aria-expanded','false'); }
$('courseNavBtn').onclick=e=>{ e.stopPropagation(); $('courseMenu').hidden?openCourseMenu():closeCourseMenu(); };
document.addEventListener('click',e=>{ if(!$('courseMenu').hidden&&!$('courseMenu').contains(e.target)) closeCourseMenu(); });
addEventListener('keydown',e=>{ if(e.key==='Escape'&&!$('courseMenu').hidden) closeCourseMenu(); });
addEventListener('resize',()=>{ if(!$('courseMenu').hidden) closeCourseMenu(); });
$('tabs').addEventListener('scroll',()=>{ if(!$('courseMenu').hidden) closeCourseMenu(); });
const rebuild=()=>{ createCharts(); render(); };
document.addEventListener('click',e=>{ const m=$('moreMenu'); if(m&&m.open&&(!m.contains(e.target)||e.target.closest('.mi'))) setTimeout(()=>m.open=false,0); });
$('contrastBtn').onclick=()=>{ const d=document.documentElement.dataset.theme!=='dark'; document.documentElement.dataset.theme=d?'dark':'light'; $('contrastBtn').classList.toggle('on',d); rebuild(); };
$('bigBtn').onclick=()=>{ const b=document.documentElement.classList.toggle('big'); $('bigBtn').classList.toggle('on',b); rebuild(); };
['loginModal'].forEach(id=>$(id).onclick=e=>{ if(e.target.id===id) $(id).classList.remove('on'); });
$('zoomModal').onclick=e=>{ if(e.target.id==='zoomModal') closeZoom(); };
addEventListener('keydown',e=>{
  if(PRES.on&&!$('zoomModal').classList.contains('on')){ if(['ArrowRight','PageDown',' '].includes(e.key)){ e.preventDefault(); presShow(PRES.i+1); presArm(); return; }
    if(['ArrowLeft','PageUp'].includes(e.key)){ e.preventDefault(); presShow(PRES.i-1); presArm(); return; } }
  if(e.key==='Escape'){ if($('zoomModal').classList.contains('on')) closeZoom(); else if($('loginModal').classList.contains('on')) closeLogin(); else stopPresent(); } });

(async()=>{
  try{ DATA=await loadAll(); }
  catch(e){ console.error(e); const local=location.protocol==='file:';
    $('main').innerHTML=`<div class="card" style="margin-top:30px"><div class="locked"><h3>⚠️ Couldn't load the data</h3>${local
      ?'This page was opened straight from your computer (file://), and browsers block it from reading the <code>data/</code> folder that way.<br><br>Open it from GitHub Pages, or run <code>npx serve .</code> (or <code>python -m http.server</code>) in this folder and visit the address it prints.'
      :`The data files could not be read: <code>${String(e.message).replace(/</g,'&lt;')}</code>`}</div></div>`; return; }
  initMap(); applyHash(); buildSelects(); buildMaps(); createCharts(); addExpandButtons(); await applyAuth(); render();
  startDemoLink();
  const sb=$('srcBtn'); if(sb){ sb.textContent=CONFIG.sample?'🧪 Sample data: ON':'✅ Real data only'; sb.classList.toggle('on',CONFIG.sample);
    sb.onclick=()=>{ try{ localStorage.setItem('nabd-sample',CONFIG.sample?'0':'1'); }catch(e){} const u=new URL(location.href); u.searchParams.delete('sample'); location.href=u.toString(); }; }
})();

/* =====================================================================
   14. LIVE REGISTRATION LINK (registration site → Firebase → this dashboard)
   ===================================================================== */
function startDemoLink(){
  if(typeof DEMO==='undefined') return;
  const ensureBatch=r=>{ if(BATCH[r.batch]||!COURSE[r.course]) return !!COURSE[r.course]; const c=COURSE[r.course],st=D(r.batchStart),e=new Date(st); e.setDate(e.getDate()+Math.ceil(c.hours/3*7/5)); const ab=new Date(st); ab.setDate(ab.getDate()-2);
    setBatches(BATCHES.concat([{id:r.batch,label:r.batch,course:r.course,courseId:c.id,start:r.batchStart,end:fmt(e),applyBy:fmt(ab),seats:c.seats}])); return true; };
  const take=items=>items.filter(x=>x&&x.row&&ensureBatch(x.row)).map(x=>{ DEMO_CONTACTS[x.row.id]=x.contact||{}; return x.row; });
  const tl=$('tryStudent'); if(tl&&DEMO.registerUrl&&!DEMO.registerUrl.includes('YOUR-SECOND-ACCOUNT')) tl.href=DEMO.registerUrl;
  demoReplay().then(items=>{ const rows=take(items); if(rows.length){ applyChanges(rows,true); updateDemoInfo(); } });
  // Read everything saved in Firebase straight away (one quick request), so the page doesn't sit at 0 while the live stream connects
  if(demoMode()==='firebase'){ const ci=$('countInfo'); if(ci&&!DATA.length) ci.textContent='Loading registrations from Firebase…';
    fetch(`${demoFb()}/${DEMO.topic}.json?t=${Date.now()}`).then(r=>r.ok?r.json():null).then(j=>{ const rows=take(Object.values(j||{}).filter(m=>m&&m.kind==='nabd-demo'));
      if(rows.length){ applyChanges(rows,true); updateDemoInfo(); } else render(); }).catch(e=>{ console.warn('Firebase read failed',e); render(); }); }
  let quietBuf=[],quietT=null;
  demoSubscribe((m,quiet)=>{ const rows=take([m]); if(!rows.length) return;
      if(quiet){ quietBuf.push(...rows); clearTimeout(quietT); quietT=setTimeout(()=>{ applyChanges(quietBuf,true); quietBuf=[]; updateDemoInfo(); },150); }
      else { applyChanges(rows); updateDemoInfo(); } },
    st=>{ const el=$('demoLink'),mode=demoMode(); el.classList.toggle('on',st==='relay');
      el.querySelector('span').textContent=st==='relay'?`Registration site linked (${mode})`:st==='denied'?'Firebase rules block reading':mode==='local'?'Registration link not set up':'Registration link: reconnecting…'; });
}
function updateDemoInfo(){ const n=DATA.filter(r=>r.demo).length;
  $('demoInfo').innerHTML=n?`${n} application${n>1?'s':''} from the registration site (Firebase) · <a href="#" id="demoClear">hide here</a>${demoMode()==='firebase'?' · <a href="#" id="demoClearAll">delete all (staff)</a>':''}`:'';
  const drop=()=>{ DATA=DATA.filter(r=>!r.demo); buildSelects(); render(); updateDemoInfo(); };
  const a=$('demoClear'); if(a) a.onclick=e=>{ e.preventDefault(); demoClearLocal(); drop(); toast('Demo registrations hidden in this browser'); };
  const b=$('demoClearAll'); if(b) b.onclick=async e=>{ e.preventDefault(); if(!user){ openLogin(); return; } if(!confirm('Delete ALL demo registrations for everyone?')) return;
    const ok=await demoClearAll(); demoClearLocal(); drop(); toast(ok?'All demo registrations deleted':'Could not delete — check Firebase rules'); }; }
