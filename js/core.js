/* ShipDrop CRM · core: state, helpers, Supabase API, sign-in / sign-up, shell and routing */
'use strict';
var S={leads:[],acts:[],lists:{},settings:{},today:'',route:'overview',
 f:{q:'',stage:'',call:'',state:'',city:'',type:'',source:'',has:'',prio:'',asg:''},sort:{k:'date',d:-1},limit:100,
 period:'month',chart:'leads',mapM:'leads',me:null,org:null,orgs:[],role:'',perms:{},team:[],people:{},sel:{},viewOrg:null,earn:null,loadedAt:0};
var SHIPDROP_WA='Hi {contact}, this is {me} from ShipDrop. We give sellers a free e-commerce website, free ad management, best shipping rates and a 0.2% payment gateway, and we charge only on delivered orders. Can I show you how it works for {business}?';
var DEF={brand:'My CRM',name:'',greeting:'',theme:'dark',accent:'#0F766E',mapColor:'#0F766E',target:40,sales:'',defaultPct:0,
 wa:'Hi {contact}, this is {me} from {company}. Can I share how we can help {business}?'};
var ACCENTS=['#0F766E','#4F46E5','#2563EB','#0891B2','#16A34A','#EA580C','#DB2777','#7C3AED','#52525B'];
var STAGE_DOT={'New':'d-gry','Contacted':'d-blu','Demo booked':'d-vio','Demo done':'d-amb','Store setup':'d-cya','Won':'d-grn','Lost':'d-red'};
var POSITIVE=['Replied','Interested','Demo booked','Demo done','Store setup started','Onboarded'];
var CFG=window.SHIPDROP_CONFIG||{};
var RECOVERY=/type=recovery/.test(location.hash);

/* ---------- helpers ---------- */
function $(s,el){return (el||document).querySelector(s)}
function $$(s,el){return Array.prototype.slice.call((el||document).querySelectorAll(s))}
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function set(){var s=Object.assign({},DEF,S.settings||{});if(S.org&&S.org.is_main){if(!S.settings||!S.settings.wa)s.wa=SHIPDROP_WA;if(!S.settings||!S.settings.brand)s.brand='ShipDrop'}if(!s.name)s.name=(S.me&&S.me.name)||'';return s}
function ls(k,v){try{if(v===undefined)return localStorage.getItem('sd_'+k);if(v===null)localStorage.removeItem('sd_'+k);else localStorage.setItem('sd_'+k,v)}catch(e){return null}}
function toast(m){var t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(t._t);t._t=setTimeout(function(){t.classList.remove('on')},2600)}
function num(v){var n=Number(String(v==null?'':v).replace(/[^0-9.\-]/g,''));return isNaN(n)?0:n}
function money(v){v=num(v);var neg=v<0;v=Math.abs(v);var s;if(v>=1e7)s='₹'+(v/1e7).toFixed(2).replace(/\.?0+$/,'')+'Cr';else if(v>=1e5)s='₹'+(v/1e5).toFixed(2).replace(/\.?0+$/,'')+'L';else s='₹'+(Math.round(v*100)/100).toLocaleString('en-IN');return (neg?'-':'')+s}
function ini(s){s=String(s||'').replace(/[^A-Za-z0-9 ]/g,' ').trim().split(/\s+/);return ((s[0]||'')[0]||'?').toUpperCase()+(((s[1]||'')[0])||'').toUpperCase()}
function dt(s){return new Date(s+'T00:00:00')}
function iso(d){return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2)}
function addD(s,n){var d=dt(s);d.setDate(d.getDate()+n);return iso(d)}
function diff(a,b){return Math.round((dt(a)-dt(b))/864e5)}
var MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],DAY=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function fd(s){if(!s||!/^\d{4}-\d{2}-\d{2}/.test(s))return s||'';var d=dt(String(s).slice(0,10));return d.getDate()+' '+MON[d.getMonth()]}
function fdy(s){if(!s)return '';var d=dt(String(s).slice(0,10));return d.getDate()+' '+MON[d.getMonth()]+' '+d.getFullYear()}
function fdl(s){var d=dt(s);return DAY[d.getDay()]+', '+d.getDate()+' '+MON[d.getMonth()]}
function ago(ts){if(!ts)return '—';var m=Math.round((Date.now()-new Date(ts))/6e4);if(m<2)return 'just now';if(m<60)return m+' min ago';var h=Math.round(m/60);if(h<24)return h+' h ago';var d=Math.round(h/24);if(d<31)return d+' days ago';return fdy(String(ts).slice(0,10))}
function fu(l){if(l.stage==='Won'||l.stage==='Lost')return 'closed';if(!l.next)return 'none';var x=diff(l.next,S.today);return x<0?'overdue':x===0?'today':'upcoming'}
function fuHtml(l){var s=fu(l);if(s==='overdue')return '<span class="late red"><i class="dot d-red"></i>'+(-diff(l.next,S.today))+'d late</span>';if(s==='today')return '<span class="late amb"><i class="dot d-amb"></i>Today</span>';if(s==='upcoming')return '<span class="late" style="color:var(--mut)"><i class="dot"></i>'+fd(l.next)+'</span>';if(s==='closed')return '<span class="late" style="color:var(--mut)">Closed</span>';return '<span style="color:var(--mut2)">—</span>'}
function stagePill(st){return '<span class="pill"><i class="dot '+(STAGE_DOT[st]||'d-gry')+'"></i>'+esc(st||'New')+'</span>'}
function sub(l){return [l.city,l.type].filter(Boolean).map(esc).join(' · ')}
function isOpen(l){return l.stage!=='Won'&&l.stage!=='Lost'}
function digits(s){return String(s||'').split(',')[0].replace(/[^0-9]/g,'')}
function last10(s){var d=digits(s);return d.length>=10?d.slice(-10):d}
function waNum(l){var srcs=[l.whatsapp,l.phone,l.alt];for(var i=0;i<srcs.length;i++){var d=last10(srcs[i]);if(/^[6-9]\d{9}$/.test(d))return '91'+d}return ''}
function url(u){u=String(u||'').trim();if(!u)return '';if(/^https?:\/\//i.test(u))return u;return 'https://'+u.replace(/^\/+/,'')}
function igUrl(v){v=String(v||'').trim();if(!v)return '';if(/instagram\.com/i.test(v))return url(v);return 'https://instagram.com/'+v.replace(/^@/,'')}
function siteUrl(){return location.origin+location.pathname}
function uid(){return S.me&&S.me.id}
function personName(id){var p=S.people[id];return p?(p.name||p.email||'Member'):''}
function download(name,text,type){var b=new Blob([text],{type:type||'text/plain'});var a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},500)}
function csvCell(v){v=v==null?'':String(v);if(/^[=+\-@\t\r]/.test(v)&&!/^[+\-]?\d[\d\s.,]*$/.test(v))v="'"+v;return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v}
function toCsv(rows){return '﻿'+rows.map(function(r){return r.map(csvCell).join(',')}).join('\n')}

/* ---------- permissions ---------- */
function isAdm(){return !!(S.me&&S.me.isAdmin)}
function isOwner(){return S.role==='owner'||isAdm()}
function isMgr(){return S.role==='owner'||S.role==='manager'||isAdm()}
function can(p){if(isAdm()||S.role==='owner')return true;if(S.role==='manager')return p!=='owner';return !!(S.perms&&S.perms[p])}
function feat(f){return !!(S.org&&S.org.features&&S.org.features[f])}
function roleLabel(r){return {owner:'Owner',manager:'Manager',employee:'Employee'}[r]||(isAdm()?'Admin':'')}

/* ---------- icons ---------- */
var IC={home:'<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',bell:'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',chart:'<path d="M3 3v18h18"/><path d="M7 16v-5M12 16V8M17 16v-8"/>',gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',lock:'<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',logout:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',moon:'<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',refresh:'<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>',plus:'<path d="M12 5v14M5 12h14"/>',phone:'<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',wa:'<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/>',globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',ig:'<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/>',fb:'<path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>',li:'<path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6zM2 9h4v12H2z"/><circle cx="4" cy="4" r="2"/>',yt:'<path d="M2.5 17a24 24 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.6 49.6 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24 24 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.6 49.6 0 0 1-16.2 0A2 2 0 0 1 2.5 17"/><path d="m10 15 5-3-5-3z"/>',cart:'<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',book:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5V21h16"/>',ext:'<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',x:'<path d="M18 6 6 18M6 6l12 12"/>',store:'<path d="M3 9 4.5 4h15L21 9M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 13v8h14v-8"/>',mail:'<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 6-10 7L2 6"/>',pin:'<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',down:'<path d="m6 9 6 6 6-6"/>',rupee:'<path d="M6 3h12M6 8h12M6 13l8.5 8M6 13h3a5 5 0 0 0 0-10"/>',team:'<circle cx="9" cy="7" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20v-1a5 5 0 0 1 10 0v1M14 20v-.5a4 4 0 0 1 7-2.6"/>',shield:'<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',upload:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',dl:'<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',trash:'<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',copy:'<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',swap:'<path d="M16 3l4 4-4 4M20 7H4M8 21l-4-4 4-4M4 17h16"/>',user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 12 0v1"/>',check:'<path d="M20 6 9 17l-5-5"/>'};
function I(n){return '<svg class="i" viewBox="0 0 24 24">'+(IC[n]||'')+'</svg>'}

/* ---------- Supabase client + data ---------- */
var SB=null;
function C(){if(!SB&&CFG.supabaseUrl&&CFG.supabaseAnonKey&&window.supabase)SB=window.supabase.createClient(CFG.supabaseUrl,CFG.supabaseAnonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storageKey:'sd_auth'}});return SB}
var MAP={date:'date_added',business:'business',contact:'contact',phone:'phone',city:'city',state:'state',type:'business_type',product:'product',orders:'orders',source:'source',callStatus:'call_status',interest:'interest',stage:'stage',quote:'quote',value:'seller_value',lastCall:'last_call',next:'next_followup',calls:'calls',lost:'lost_reason',notes:'notes',liveDate:'live_date',id:'id',updated:'updated_at',segment:'segment',priority:'priority',bizStatus:'biz_status',area:'area',address:'address',alt:'alt_phone',whatsapp:'whatsapp',email:'email',website:'website',instagram:'instagram',fbli:'fbli',facebook:'facebook',linkedin:'linkedin',marketplace:'marketplace',youtube:'youtube',tradeindia:'tradeindia',otherLinks:'other_links',justdial:'justdial',indiamart:'indiamart',maps:'maps',rating:'rating',size:'size',decision:'decision',firstSource:'first_source',lastContact:'last_contact',lastPlatform:'last_platform',hasWebsite:'has_website',courier:'courier',score:'score',assigned:'assigned_to'};
var RO={createdBy:'created_by',created:'created_at',importBatch:'import_batch',orgId:'org_id'};
var DATES=['date','lastCall','next','liveDate','lastContact'],NUMS=['orders','quote','value','calls','score'],UUIDS=['assigned'];
var LISTS={types:['Instagram / WhatsApp seller','D2C brand (own website)','Manufacturer','Wholesaler / Distributor','Retailer / Showroom','Marketplace seller','Exporter','Home business / Handmade','Other'],sources:['Instagram','Google Maps','Google search','Meta Ad Library','IndiaMART','JustDial','Facebook group','LinkedIn','Marketplace','Referral','Inbound DM / Comment','Meta lead ads','Website enquiry','Expo / Event','Import','Other'],products:['Full package','Website + marketing','Shipping only','Marketing only','Payment gateway','Not sure yet'],callStatuses:['Not called','Connected','Call back later','No answer','Busy / switched off','Wrong number'],interests:['Hot','Warm','Cold','Not interested'],stages:['New','Contacted','Demo booked','Demo done','Store setup','Won','Lost'],lostReasons:['Using other platform','Commission too high','Too few orders','Not ready to go online','No response','Trust issue','Other'],priorities:['A','B','C'],states:['Andaman and Nicobar Islands','Andhra Pradesh','Arunachal Pradesh','Assam','Bihar','Chandigarh','Chhattisgarh','Dadra and Nagar Haveli and Daman and Diu','Delhi','Goa','Gujarat','Haryana','Himachal Pradesh','Jammu and Kashmir','Jharkhand','Karnataka','Kerala','Ladakh','Lakshadweep','Madhya Pradesh','Maharashtra','Manipur','Meghalaya','Mizoram','Nagaland','Odisha','Puducherry','Punjab','Rajasthan','Sikkim','Tamil Nadu','Telangana','Tripura','Uttar Pradesh','Uttarakhand','West Bengal'],platforms:['Call','WhatsApp','Instagram DM','Facebook','Email','Visit / Meeting','LinkedIn'],outcomes:['No reply','Replied','Interested','Demo booked','Demo done','Call back later','Not interested','Store setup started','Onboarded']};
function toDb(o){var r={};Object.keys(o).forEach(function(k){if(!MAP[k]||k==='updated')return;var v=o[k];if(v===undefined)return;if(DATES.indexOf(k)>-1)v=v?String(v).slice(0,10):null;else if(NUMS.indexOf(k)>-1)v=(v===''||v==null)?null:num(v);else if(UUIDS.indexOf(k)>-1)v=v||null;else v=v==null?'':String(v);r[MAP[k]]=v});return r}
function fromDb(r){var o={};Object.keys(MAP).forEach(function(k){var v=r[MAP[k]];o[k]=v==null?'':v});Object.keys(RO).forEach(function(k){o[k]=r[RO[k]]||''});return o}
function actFrom(r){return {id:r.id,date:r.date||'',leadId:r.lead_id,platform:r.platform,direction:r.direction||'Outgoing',info:r.info||'',result:r.result||'',nextAction:r.next_action||'',nextDate:r.next_date||'',created:String(r.created_at||'').slice(0,16),user:r.user_id||''}}
function chk(res){if(res.error){var m=res.error.message||'Database error';var e=new Error(m);if(res.error.code==='PGRST301'||res.status===401||/JWT|not authenticated/i.test(m)){e.auth=true;e.message='Your session ended. Please sign in again.';setTimeout(function(){if(!$('.lock'))authScreen('in','Your session ended. Please sign in again.')},300)}if(/row-level security|permission denied/i.test(m))e.message='You do not have permission to do this';throw e}return res.data}
function todayIso(){return iso(new Date())}
async function allLeads(org){var out=[],from=0;for(;;){var rows=await C().from('leads').select('*').eq('org_id',org).order('id').range(from,from+999).then(chk);out=out.concat(rows);if(rows.length<1000)break;from+=1000}return out}

async function loadAll(){var c=C();S.today=todayIso();
 var u=(await c.auth.getUser()).data.user;if(!u)throw Object.assign(new Error('Please sign in'),{auth:true});
 S.me={id:u.id,email:u.email};
 var r=await Promise.all([c.from('profiles').select('*').eq('id',u.id).maybeSingle().then(chk),c.from('members').select('org_id,role,perms,status,organizations(*)').eq('user_id',u.id).then(chk)]);
 var p=r[0]||{};Object.assign(S.me,{name:p.name||'',phone:p.phone||'',business:p.business||'',isAdmin:!!p.is_admin,currentOrg:p.current_org});
 S.orgs=(r[1]||[]).filter(function(m){return m.organizations}).map(function(m){return {id:m.org_id,role:m.role,perms:m.perms||{},status:m.status,org:m.organizations}});
 if(S.viewOrg&&isAdm()&&!S.orgs.some(function(m){return m.id===S.viewOrg})){S.org=await c.from('organizations').select('*').eq('id',S.viewOrg).single().then(chk);S.role='';S.perms={}}
 else{var want=S.viewOrg||ls('org')||p.current_org;var mem=S.orgs.find(function(m){return m.id===want&&m.status==='active'})||S.orgs.find(function(m){return m.status==='active'});
  if(!mem)throw Object.assign(new Error('no-org'),{noOrg:true});
  S.viewOrg=null;S.org=mem.org;S.role=mem.role;S.perms=mem.perms;
  if(S.org.status!=='active'&&!isAdm())throw Object.assign(new Error('suspended'),{suspended:true})}
 var o=S.org.id;
 var d=await Promise.all([allLeads(o),c.from('activities').select('*').eq('org_id',o).gte('date',addD(S.today,-150)).order('created_at').limit(5000).then(chk),c.from('org_settings').select('data').eq('org_id',o).maybeSingle().then(chk),c.from('members').select('user_id,role,perms,status,created_at').eq('org_id',o).then(chk)]);
 S.leads=d[0].map(fromDb);S.acts=d[1].map(actFrom);S.settings=(d[2]&&d[2].data)||{};S.team=d[3]||[];
 var ids=S.team.map(function(m){return m.user_id});S.people={};
 if(ids.length){var pr=await c.from('profiles').select('id,name,email,phone,last_seen').in('id',ids).then(chk);pr.forEach(function(x){S.people[x.id]=x})}
 S.lists=Object.assign({},LISTS,S.settings.lists||{});S.earn=null;S.sel={};S.loadedAt=Date.now();
 c.from('profiles').update({last_seen:new Date().toISOString()}).eq('id',u.id).then(function(){});
}
async function sbSave(ch){var id=ch.id,base=ch._base,c=C();
 if(base){var r=await c.from('leads').select('updated_at').eq('id',id).maybeSingle().then(chk);if(r&&r.updated_at&&new Date(r.updated_at)-new Date(base)>1000)throw new Error('This lead was changed by someone else. Press refresh and try again.')}
 var p=toDb(ch);delete p.id;p.updated_at=new Date().toISOString();
 return fromDb(await c.from('leads').update(p).eq('id',id).select().single().then(chk))}
async function insertLead(d){var lead=Object.assign({stage:'New',callStatus:'Not called',calls:0,date:S.today},d);delete lead.id;if(!lead.firstSource&&lead.source)lead.firstSource=lead.source;
 var row=toDb(lead);row.org_id=S.org.id;delete row.id;return fromDb(await C().from('leads').insert(row).select().single().then(chk))}
async function logAct(a,leadCh){var row=await C().from('activities').insert({date:a.date||S.today,lead_id:a.leadId,platform:a.platform,direction:a.direction||'Outgoing',info:a.info||'',result:a.result||'',next_action:a.nextAction||'',next_date:a.nextDate||null}).select().single().then(chk);
 var out={activity:actFrom(row)};if(leadCh&&leadCh.id)out.lead=await sbSave(leadCh);return out}
async function saveOrgSettings(data){var r=await C().from('org_settings').upsert({org_id:S.org.id,data:data,updated_at:new Date().toISOString()},{onConflict:'org_id'}).select().single().then(chk);S.settings=r.data;S.lists=Object.assign({},LISTS,S.settings.lists||{});return r.data}
async function serverDupes(items){if(!items.length)return {};var out={};for(var i=0;i<items.length;i+=300){try{var rows=await C().rpc('find_dupes',{o:S.org.id,items:items.slice(i,i+300)}).then(chk);(rows||[]).forEach(function(r){out[r.idx]=r})}catch(e){}}return out}
function dupeItem(i,d){return {i:i,phones:[d.phone,d.whatsapp,d.alt].filter(Boolean),name:d.business||'',city:d.city||'',site:d.website?String(d.website).toLowerCase().replace(/^https?:\/\/(www\.)?/,'').split(/[\/?#]/)[0]:'',ig:d.instagram?String(d.instagram).toLowerCase().replace(/^.*instagram\.com\//,'').replace(/[\/@?#]/g,''):''}}
function logEvent(act,tgt,info){try{C().rpc('log_event',{o:S.org.id,act:act,tgt:tgt||'',info:info||{}}).then(function(){})}catch(e){}}
function upsert(l){if(!l)return;var i=S.leads.findIndex(function(x){return x.id===l.id});if(i>-1)S.leads[i]=l;else S.leads.push(l)}
function guard(p){return p.catch(function(e){if(e&&e.auth){authScreen('in',e.message==='Please sign in'?'':e.message);throw e}toast(e.message||String(e));throw e})}

/* ---------- theme ---------- */
function applyTheme(){var s=set();var th=ls('theme')||s.theme||'dark';document.documentElement.setAttribute('data-theme',th);document.documentElement.style.setProperty('--ac',s.accent||DEF.accent);document.documentElement.style.setProperty('--map',s.mapColor||s.accent||DEF.mapColor)}
applyTheme();

/* ---------- sign in / create account / reset ---------- */
var CAPTCHA=null;
function appName(){return CFG.appName||'ShipDrop CRM'}
function captchaHtml(){return CFG.turnstileSiteKey?'<div id="cf" style="margin:6px 0 10px;min-height:65px"></div>':''}
function captchaMount(){CAPTCHA=null;if(!CFG.turnstileSiteKey||!$('#cf'))return;var go=function(){if(window.turnstile)window.turnstile.render('#cf',{sitekey:CFG.turnstileSiteKey,theme:document.documentElement.getAttribute('data-theme'),callback:function(t){CAPTCHA=t}})};if(window.turnstile)go();else{var s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js';s.onload=go;document.head.appendChild(s)}}
function capOpt(o){if(CAPTCHA)o.captchaToken=CAPTCHA;return o}
function authScreen(mode,msg,ok){mode=mode||'in';var join=ls('join');
 var head='<div class="mark">'+esc(appName()[0])+'</div><h2>'+esc(appName())+'</h2>';
 var tabs='<div class="tabs"><button data-m="in" class="'+(mode==='in'?'on':'')+'">Sign in</button><button data-m="up" class="'+(mode==='up'?'on':'')+'">Create account</button></div>';
 var body='';
 if(mode==='in')body=tabs+'<input class="inp" id="aEm" inputmode="email" autocomplete="username" placeholder="Email"><input class="inp" id="aPw" type="password" autocomplete="current-password" placeholder="Password">'+captchaHtml()+'<div class="err" id="aErr">'+esc(msg||'')+'</div><div class="ok">'+esc(ok||'')+'</div><button class="btn pri" id="aGo" style="width:100%;height:40px">Sign in</button><p style="margin:14px 0 0;font-size:12px"><span class="lnk" data-m="forgot">Forgot password?</span></p>';
 else if(mode==='up')body=tabs+(join?'<div class="warn" style="margin-bottom:10px">You are joining a team through an invite link. Your account will be added to that team.</div>':'')+'<input class="inp" id="aName" autocomplete="name" placeholder="Your name"><input class="inp" id="aBiz" autocomplete="organization" placeholder="Business name"><input class="inp" id="aPh" inputmode="tel" autocomplete="tel" placeholder="Mobile number (10 digits)"><input class="inp" id="aEm" inputmode="email" autocomplete="username" placeholder="Email"><input class="inp" id="aPw" type="password" autocomplete="new-password" placeholder="Password (8+ characters)"><label class="cbx"><input type="checkbox" id="aTerms"> <span>I agree to the <span class="lnk" id="aT">Terms and Privacy Policy</span></span></label>'+captchaHtml()+'<div class="err" id="aErr">'+esc(msg||'')+'</div><button class="btn pri" id="aGo" style="width:100%;height:40px">Create account</button>';
 else if(mode==='forgot')body='<p>Enter your email. We will send a link to set a new password.</p><input class="inp" id="aEm" inputmode="email" placeholder="Email">'+captchaHtml()+'<div class="err" id="aErr">'+esc(msg||'')+'</div><div class="ok">'+esc(ok||'')+'</div><button class="btn pri" id="aGo" style="width:100%;height:40px">Send reset link</button><p style="margin:14px 0 0;font-size:12px"><span class="lnk" data-m="in">Back to sign in</span></p>';
 else if(mode==='reset')body='<p>Set a new password for your account.</p><input class="inp" id="aPw" type="password" autocomplete="new-password" placeholder="New password (8+ characters)"><div class="err" id="aErr">'+esc(msg||'')+'</div><button class="btn pri" id="aGo" style="width:100%;height:40px">Save password</button>';
 else if(mode==='check')body='<p style="color:var(--tx2)">'+esc(msg)+'</p><button class="btn" id="aRes" style="width:100%;height:38px;margin-bottom:8px">Resend email</button><button class="btn pri" data-m="in" style="width:100%;height:38px">Back to sign in</button>';
 $('#root').innerHTML='<div class="lock"><div class="box wide">'+head+(mode==='in'||mode==='up'?'<p>'+(mode==='up'?'Create your free account':'Sign in to your dashboard')+'</p>':'')+body+'</div></div>';
 $$('[data-m]').forEach(function(b){b.onclick=function(){authScreen(b.dataset.m)}});
 if($('#aT'))$('#aT').onclick=function(e){e.preventDefault();termsModal()};
 captchaMount();
 var em=ls('email');if(em&&$('#aEm')&&mode!=='up')$('#aEm').value=em;
 var err=function(m){$('#aErr').textContent=m;var b=$('#aGo');if(b){b.disabled=false;b.textContent=b.dataset.t||b.textContent}};
 var b=$('#aGo');if(b)b.dataset.t=b.textContent;
 var busy=function(t){b.disabled=true;b.textContent=t};
 if(mode==='check'){$('#aRes').onclick=function(){C().auth.resend({type:'signup',email:ok,options:{emailRedirectTo:siteUrl()}}).then(function(r){toast(r.error?r.error.message:'Email sent again')})};return}
 var go=async function(){var c=C();
  if(mode==='in'){var e=$('#aEm').value.trim(),p=$('#aPw').value;if(!e||!p)return err('Enter your email and password');busy('Signing in…');var r=await c.auth.signInWithPassword(capOpt({email:e,password:p,options:{}}));
   if(r.error){if(/confirm/i.test(r.error.message))return authScreen('check','Please verify your email first. Open the link we sent to '+e+'.',e);return err(authMsg(r.error.message))}ls('email',e);boot()}
  else if(mode==='up'){var nm=$('#aName').value.trim(),bz=$('#aBiz').value.trim(),ph=digits($('#aPh').value),e2=$('#aEm').value.trim(),p2=$('#aPw').value;
   if(!nm)return err('Enter your name');if(!bz)return err('Enter your business name');if(ph.length===12&&ph.slice(0,2)==='91')ph=ph.slice(2);if(!/^[6-9]\d{9}$/.test(ph))return err('Enter a valid 10-digit mobile number');if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e2))return err('Enter a valid email');if(p2.length<8)return err('Password must be at least 8 characters');if(!$('#aTerms').checked)return err('Please accept the Terms and Privacy Policy');
   busy('Creating account…');var data={name:nm,business:bz,phone:ph};if(join)data.invite=join;
   var r2=await c.auth.signUp(capOpt({email:e2,password:p2,options:{emailRedirectTo:siteUrl(),data:data}}));
   if(r2.error)return err(authMsg(r2.error.message));ls('email',e2);
   if(r2.data&&r2.data.user&&Array.isArray(r2.data.user.identities)&&!r2.data.user.identities.length)return err('This email already has an account. Sign in, or use Forgot password.');
   if(r2.data&&r2.data.session){boot();return}
   authScreen('check','Account created. We sent a verification link to '+e2+'. Open it, then sign in.',e2)}
  else if(mode==='forgot'){var e3=$('#aEm').value.trim();if(!e3)return err('Enter your email');busy('Sending…');var r3=await c.auth.resetPasswordForEmail(e3,capOpt({redirectTo:siteUrl()}));if(r3.error)return err(authMsg(r3.error.message));authScreen('forgot','','If an account exists for '+e3+', a reset link is on its way.')}
  else if(mode==='reset'){var p4=$('#aPw').value;if(p4.length<8)return err('Password must be at least 8 characters');busy('Saving…');var r4=await c.auth.updateUser({password:p4});if(r4.error)return err(r4.error.message);RECOVERY=false;toast('Password updated');boot()}};
 if(b)b.onclick=function(){go().catch(function(x){err(x.message||String(x))})};
 $$('.lock input').forEach(function(i){i.onkeydown=function(e){if(e.key==='Enter'&&b)b.click()}});
 setTimeout(function(){var f=$('.lock input');if(f&&!f.value)f.focus();else if($('#aPw'))$('#aPw').focus()},60)}
function authMsg(m){m=String(m||'');if(/rate limit|too many|seconds/i.test(m))return 'Too many attempts right now. Please wait a few minutes and try again.';if(/invalid login/i.test(m))return 'Wrong email or password';if(/registered|already exists/i.test(m))return 'This email already has an account. Sign in instead.';if(/signups not allowed|signup is disabled/i.test(m))return 'New sign-ups are closed right now. Contact the admin.';if(/captcha/i.test(m))return 'Please complete the security check and try again.';if(/password/i.test(m)&&/weak|short|characters/i.test(m))return 'Choose a stronger password (8+ characters, not a common one).';return m}
function termsModal(){openModal('<div class="mh"><b>Terms and Privacy Policy</b><button class="btn ic sm" data-close>'+I('x')+'</button></div><div class="mb terms">'+
 '<p>Plain-language summary. Please read it before you create an account.</p>'+
 '<h4>Your account</h4><p>You are responsible for your login details and for the people you invite to your team. Use the app only for lawful business work.</p>'+
 '<h4>Your data</h4><p>Leads, notes and activity you add are stored in our database (Supabase) and are visible only to your workspace members, as their role allows. You can export your data at any time.</p>'+
 '<h4>Admin access</h4><p>The platform admin can see account details (name, email, mobile, business) and workspace data to provide support, prevent misuse and run the service. The admin can suspend accounts that break these terms.</p>'+
 '<h4>Contact details of leads</h4><p>Only add contact details that businesses have made public or that people shared with you, and respect requests to stop contacting them.</p>'+
 '<h4>Changes</h4><p>These terms may be updated. Continuing to use the app means you accept the updated terms.</p>'+
 '<p class="small">Questions: '+esc(CFG.supportEmail||'info@coderegular.com')+'</p></div><div class="mf"><button class="btn pri" data-close>Close</button></div>')}
function simpleScreen(title,text,extra){$('#root').innerHTML='<div class="lock"><div class="box wide"><div class="mark">'+esc(appName()[0])+'</div><h2>'+esc(title)+'</h2><p>'+esc(text)+'</p>'+(extra||'')+'<button class="btn" id="aOut" style="width:100%;height:38px;margin-top:8px">Sign out</button></div></div>';$('#aOut').onclick=signOut}
function signOut(){S.viewOrg=null;resetFilters();var c=C();(c?c.auth.signOut():Promise.resolve()).then(function(){authScreen('in')})}

/* ---------- boot ---------- */
var booted=false;
async function boot(){
 if(!window.supabase){$('#root').innerHTML='<div class="loading"><div><b>Could not load</b><div style="color:var(--mut);margin-top:4px">Check your internet and reload.</div></div></div>';return}
 if(!C()){$('#root').innerHTML='<div class="loading"><div><b>App is not configured</b><div style="color:var(--mut);margin-top:4px">config.js needs the Supabase URL and publishable key.</div></div></div>';return}
 if(!booted){booted=true;var qp=new URLSearchParams(location.search);if(qp.get('join')){ls('join',qp.get('join').slice(0,64));qp.delete('join');history.replaceState(null,'',location.pathname+(qp.toString()?'?'+qp:'')+location.hash)}
  C().auth.onAuthStateChange(function(ev){if(ev==='PASSWORD_RECOVERY'){RECOVERY=true;if($('#content'))authScreen('reset')}})}
 var ses=(await C().auth.getSession()).data.session;
 if(RECOVERY&&ses){authScreen('reset');return}
 if(!ses){authScreen(ls('join')?'up':'in');return}
 $('#root').innerHTML='<div class="loading"><div class="spin"></div></div>';
 var j=ls('join');if(j){try{var o=await C().rpc('join_org',{token:j}).then(chk);ls('org',o);toast('You joined the team')}catch(e){toast(e.message)}ls('join',null)}
 try{await loadAll()}catch(e){
  if(e.auth){authScreen('in');return}
  if(e.noOrg){simpleScreen('No workspace yet','You are not in any workspace. Open your team\'s invite link again, or start your own workspace.','<input class="inp" id="aWs" placeholder="Your business name"><button class="btn pri" id="aWsGo" style="width:100%;height:38px">Start my own workspace</button>');$('#aWsGo').onclick=function(){var n=$('#aWs').value.trim();if(!n){toast('Enter your business name');return}C().rpc('create_workspace',{ws_name:n}).then(chk).then(function(o){ls('org',o);boot()}).catch(function(x){toast(x.message)})};return}
  if(e.suspended){var others=S.orgs.filter(function(m){return m.org.status==='active'&&m.status==='active'});simpleScreen('Workspace suspended','This workspace has been suspended. Please contact the admin.',others.length?'<button class="btn pri" id="aSw" style="width:100%;height:38px">Switch workspace</button>':'');if($('#aSw'))$('#aSw').onclick=function(){ls('org',others[0].id);boot()};return}
  $('#root').innerHTML='<div class="loading"><div><b>Could not load</b><div style="color:var(--mut);margin-top:4px">'+esc(e.message)+'</div><div style="display:flex;gap:8px;justify-content:center;margin-top:12px"><button class="btn" onclick="location.reload()">Retry</button><button class="btn" onclick="signOut()">Sign out</button></div></div></div>';return}
 applyTheme();shell();route()}
function busyEditing(){var a=document.activeElement;return $('#drawer').classList.contains('on')||$('#modal').classList.contains('on')||S.route==='setup'||(a&&/INPUT|TEXTAREA|SELECT/.test(a.tagName)&&a.id!=='gsearch'&&a.id!=='lq')}
async function refresh(quiet){if(quiet&&busyEditing())return;try{await loadAll();applyTheme();if(!$('#drawer').classList.contains('on')&&!$('#modal').classList.contains('on')){shell();route()}if(!quiet)toast('Synced')}catch(e){if(e.auth)return authScreen('in');if(!quiet)toast(e.message)}}
window.addEventListener('focus',function(){if(S.loadedAt&&Date.now()-S.loadedAt>60000&&$('#content'))refresh(true)});

/* ---------- shell ---------- */
function navItems(){var n=[['overview','Overview','home']];
 if(feat('leads'))n.push(['leads','Leads','users']);
 if(feat('followups'))n.push(['followups','Follow-ups','bell']);
 if(feat('analytics'))n.push(['analytics','Analytics','chart']);
 if(feat('earnings')&&isOwner())n.push(['earnings','Earnings','rupee']);
 if(feat('team')&&isMgr())n.push(['team','Team','team']);
 if(isAdm())n.push(['admin','Admin','shield']);
 n.push(['setup','Settings','gear']);return n}
var TITLES={overview:'Overview',leads:'Leads',followups:'Follow-ups',analytics:'Analytics',earnings:'Earnings',team:'Team',admin:'Admin',setup:'Settings'};
function due(){return S.leads.filter(function(l){var s=fu(l);return s==='overdue'||s==='today'}).length}
function myNew(){return S.leads.filter(function(l){return l.assigned===uid()&&l.stage==='New'&&(!l.callStatus||l.callStatus==='Not called')}).length}
function shell(){var s=set();var logo=s.logo?'<img src="'+esc(s.logo)+'" alt="">':esc(ini(s.brand)[0]);var multi=S.orgs.length>1||isAdm();
 var banner=S.viewOrg?'<div class="banner">'+I('shield')+'<span>Viewing <b>'+esc(S.org.name)+'</b> as admin</span><button class="btn sm" id="bkBtn">Back to my workspace</button></div>':(S.org.status!=='active'?'<div class="banner">'+I('shield')+'<span>This workspace is <b>suspended</b>. Only the admin can see it.</span></div>':'');
 $('#root').innerHTML='<div class="app"><aside class="side"><div class="brand"'+(multi?' style="cursor:pointer" id="orgBtn" title="Switch workspace"':'')+'><div class="mark">'+logo+'</div><b>'+esc(s.brand)+'</b>'+(multi?'<span style="margin-left:auto;color:var(--mut)">'+I('swap')+'</span>':'')+'</div><nav class="nav" id="nav"></nav><div class="grow"></div><div class="me"><div class="av">'+esc(ini(S.me.name||S.me.email))+'</div><div class="t"><b>'+esc(S.me.name||S.me.email)+'</b><span>'+esc(roleLabel(S.role)+(isAdm()&&S.role?' · Admin':''))+' · '+esc(S.org.name)+'</span></div><button class="btn ic sm" id="outBtn" title="Sign out">'+I('logout')+'</button></div></aside><main class="main">'+banner+'<header class="top"><h1 id="title"></h1><label class="search">'+I('search')+'<input id="gsearch" placeholder="Search leads"></label><button class="btn ic" id="themeBtn" title="Theme"></button><button class="btn ic" id="syncBtn" title="Refresh">'+I('refresh')+'</button><button class="btn pri" id="addBtn">'+I('plus')+'<span>Add lead</span></button></header><div class="content" id="content"></div></main></div><nav class="bnav" id="bnav"></nav>';
 $('#outBtn').onclick=signOut;if($('#orgBtn'))$('#orgBtn').onclick=switchOrg;if($('#bkBtn'))$('#bkBtn').onclick=function(){S.viewOrg=null;boot()};
 $('#themeBtn').onclick=function(){var th=document.documentElement.getAttribute('data-theme')==='dark'?'light':'dark';ls('theme',th);applyTheme();themeIcon();if(S.route==='overview'||S.route==='earnings')route()};
 $('#syncBtn').onclick=function(){refresh()};$('#addBtn').onclick=function(){addLead()};
 $('#gsearch').oninput=function(e){S.f.q=e.target.value;S.limit=100;if(S.route!=='leads')location.hash='leads';else renderLeads()};
 themeIcon();navHtml()}
function themeIcon(){var b=$('#themeBtn');if(b)b.innerHTML=I(document.documentElement.getAttribute('data-theme')==='dark'?'sun':'moon')}
function navHtml(){var cnt={leads:S.leads.length,followups:due()};var items=navItems();
 $('#nav').innerHTML=items.map(function(n){return '<a href="#'+n[0]+'" class="'+(S.route===n[0]?'on':'')+'">'+I(n[2])+n[1]+(cnt[n[0]]!=null?'<span class="n">'+cnt[n[0]]+'</span>':'')+'</a>'}).join('');
 var main=items.slice(0,4),rest=items.slice(4);
 $('#bnav').innerHTML=main.map(function(n){return '<a href="#'+n[0]+'" class="'+(S.route===n[0]?'on':'')+'">'+I(n[2])+n[1]+'</a>'}).join('')+(rest.length?'<a id="moreNav" class="'+(rest.some(function(n){return n[0]===S.route})?'on':'')+'">'+I('menu')+'More</a>':'');
 if($('#moreNav'))$('#moreNav').onclick=function(){openModal('<div class="mh"><b>Menu</b><button class="btn ic sm" data-close>'+I('x')+'</button></div><div class="mb menu-l">'+rest.map(function(n){return '<a href="#'+n[0]+'" data-close>'+I(n[2])+n[1]+'</a>'}).join('')+'<a id="mOut">'+I('logout')+'Sign out</a></div>');$('#mOut').onclick=function(){closeModal();signOut()}}}
function resetFilters(){S.f={q:'',stage:'',call:'',state:'',city:'',type:'',source:'',has:'',prio:'',asg:''};S.sel={};S.limit=100}
function switchOrg(){var list=S.orgs.filter(function(m){return m.status==='active'});
 openModal('<div class="mh"><b>Switch workspace</b><button class="btn ic sm" data-close>'+I('x')+'</button></div><div class="mb">'+list.map(function(m){return '<div class="trow"><div class="t"><b>'+esc(m.org.name)+'</b><span>'+esc(roleLabel(m.role))+(m.org.status!=='active'?' · suspended':'')+'</span></div>'+(m.id===S.org.id&&!S.viewOrg?'<span class="tag ac">Current</span>':'<button class="btn sm" data-org="'+m.id+'">Open</button>')+'</div>'}).join('')+(isAdm()?'<p class="small" style="margin-top:12px">As admin you can open any client workspace from the Admin page.</p>':'')+'</div>');
 $$('[data-org]').forEach(function(b){b.onclick=function(){ls('org',b.dataset.org);S.viewOrg=null;resetFilters();C().from('profiles').update({current_org:b.dataset.org}).eq('id',uid()).then(function(){});closeModal();boot()}})}
function route(){var h=(location.hash||'#overview').slice(1);if(!$('#content'))return;var p=h.split('/');var items=navItems();
 S.route=items.some(function(n){return n[0]===p[0]})?p[0]:'overview';navHtml();$('#title').textContent=TITLES[S.route];$('#content').scrollTop=0;
 var fn={overview:renderOverview,leads:renderLeads,followups:renderFollowups,analytics:renderAnalytics,earnings:renderEarnings,team:renderTeam,admin:renderAdmin,setup:renderSettings}[S.route];fn();
 if(p[1]&&p[0]!=='admin')openLead(p[1])}
window.addEventListener('hashchange',route);
function route2(){navHtml();var fn={overview:renderOverview,leads:renderLeads,followups:renderFollowups,analytics:renderAnalytics,team:renderTeam}[S.route];if(fn)fn()}

/* ---------- modal + drawer basics ---------- */
function openModal(html,cls){var m=$('#modal');m.className='modal'+(cls?' '+cls:'');m.innerHTML=html;m.classList.add('on');$('#ov').classList.add('on');$$('[data-close]',m).forEach(function(b){b.addEventListener('click',closeModal)})}
function closeModal(){$('#modal').classList.remove('on');if(!$('#drawer').classList.contains('on'))$('#ov').classList.remove('on')}
function closeDrawer(){$('#drawer').classList.remove('on');$('#ov').classList.remove('on');if(/\/L/.test(location.hash))history.replaceState(null,'','#'+S.route)}
$('#ov').onclick=function(){closeDrawer();closeModal()};
document.addEventListener('keydown',function(e){if(e.key==='Escape'){closeDrawer();closeModal()}});
function segInit(sel,val,cb){$$(sel+' button').forEach(function(b){b.classList.toggle('on',b.dataset.v===val);b.onclick=function(){$$(sel+' button').forEach(function(x){x.classList.toggle('on',x===b)});cb(b.dataset.v)}})}
function opts(arr,val,all){return (all!=null?'<option value="">'+all+'</option>':'')+arr.map(function(v){var k=Array.isArray(v)?v[0]:v,t=Array.isArray(v)?v[1]:v;return '<option value="'+esc(k)+'"'+(String(k)===String(val)?' selected':'')+'>'+esc(t)+'</option>'}).join('')}
function memberOpts(val,none){var act=S.team.filter(function(m){return m.status==='active'});return '<option value="">'+(none||'Unassigned')+'</option>'+act.map(function(m){return '<option value="'+m.user_id+'"'+(m.user_id===val?' selected':'')+'>'+esc(personName(m.user_id)+(m.user_id===uid()?' (me)':''))+'</option>'}).join('')}
