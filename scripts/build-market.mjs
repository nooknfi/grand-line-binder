// Data bot: copies One Piece prices, DON!! cards and newly listed sets from TCGCSV (TCGplayer data),
// the official banned list, and top tournament decks (Limitless TCG) into market/market.json, which the web page and app read. Runs on GitHub Actions; needs Node 18+.
import {writeFileSync,mkdirSync,readFileSync,existsSync} from 'node:fs';
const BASE='https://tcgcsv.com/tcgplayer/68/';
async function get(path){
  for(let a=0;a<4;a++){
    try{const r=await fetch(BASE+path,{headers:{'User-Agent':'grand-line-binder-bot'}});if(r.ok)return await r.json();if(r.status==404)return{results:[]}}catch{}
    await new Promise(res=>setTimeout(res,1500*(a+1)));
  }
  throw new Error('Could not load '+path);
}
/* Builds Grand Line Binder market data from TCGCSV (a free daily copy of TCGplayer's catalog and prices).
   get(path) must return parsed JSON for https://tcgcsv.com/tcgplayer/68/<path>. Shared by the daily bot and the app. */
async function buildMarket(get,now=Date.now()){
 const groups=(await get('groups')).results||[];
 const RAR={L:'Leader',C:'Common',UC:'Uncommon',R:'Rare',SR:'SuperRare',SEC:'SecretRare',TR:'TreasureRare',PR:'Promo','DON!!':'DON!!'};
 const strip=h=>String(h||'').replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/\r/g,'').trim();
 const code=n=>{const m=String(n).match(/^([A-Z]{2,3}\d{2}(?:-EB\d{2})?|ST-\d{2}):/);return m?m[1]:''};
 const out={v:1,updated:new Date(now).toISOString(),p:{},don:[],early:[],st:[]};
 const cutoff=now-150*864e5;
 let i=0;
 const work=groups.slice();
 async function one(g){
  let P,R;
  try{[P,R]=await Promise.all([get(g.groupId+'/products'),get(g.groupId+'/prices')])}catch{return}
  const price={};
  for(const r of R.results||[]){const m=r.marketPrice??r.midPrice;if(m==null)continue;const o=price[r.productId];if(!o||r.subTypeName=='Normal')price[r.productId]={m:+m.toFixed(2),l:r.lowPrice!=null?+r.lowPrice.toFixed(2):null}}
  const gc=code(g.name),pub=Date.parse(g.publishedOn||0)||0;
  const isEarly=gc&&!/Release Event/i.test(g.name)&&pub>cutoff;
  // starter decks, Ultra decks, deck sets: the boxed product plus every card inside
  const st=/starter deck|ultra deck|deck set|demo deck/i.test(g.name)?{code:String(g.abbreviation||gc||'').trim(),name:g.name.replace(/^[^:]+:\s*/,''),gid:g.groupId,released:(g.publishedOn||'').slice(0,10),box:null,display:null,cards:[]}:null;
  const early=isEarly?{code:gc,title:g.name.replace(/^[^:]+:\s*/,''),released:(g.publishedOn||'').slice(0,10),gid:g.groupId,cards:[]}:null;
  for(const p of P.results||[]){
   const e={};for(const x of p.extendedData||[])e[x.name]=x.value;
   const pr=price[p.productId]||{};
   const labels=(p.name.match(/\(([^)]*)\)/g)||[]).map(s=>s.slice(1,-1)).filter(s=>!/^\d+$/.test(s));
   const label=labels.join(' · ');
   if(e.CardType=='DON!!'||e.Rarity=='DON!!'){
    out.don.push([p.productId,labels.join(' · ')||'Standard',g.name.replace(/^([^:]+):.*$/,'$1'),g.name,pr.m??null]);continue;
   }
   if(!e.Number){if(st){if(/display/i.test(p.name))st.display=[p.productId,pr.m??null];else if(!st.box)st.box=[p.productId,p.name,pr.m??null]}continue} // sealed product
   if(st)st.cards.push([p.productId,e.Number,label,e.Rarity||'',pr.m??null,p.name.replace(/\s*\([^)]*\)/g,'').trim()]);
   (out.p[e.Number]=out.p[e.Number]||[]).push([p.productId,label,pr.m??null,pr.l??null,gc||g.abbreviation||'']);
   if(early)early.cards.push({id:e.Number+(labels.length?'_t'+p.productId:''),name:p.name.replace(/\s*\([^)]*\)/g,'').trim(),label,rarity:RAR[e.Rarity]||'',category:e.CardType||'',colors:(e.Color||'').split(';').filter(Boolean),cost:e.Cost!=null&&e.Cost!==''?+e.Cost:null,power:e.Power?+e.Power:null,counter:e.Counterplus?+String(e.Counterplus).replace(/\D/g,'')||null:null,life:e.Life?+e.Life:null,attributes:(e.Attribute||'').split(';').filter(Boolean),types:(e.Subtypes||'').split(';').map(s=>s.trim()).filter(Boolean),effect:strip(e.Description)||null,pid:p.productId});
  }
  if(st&&(st.box||st.cards.length)){st.cards.sort((a,b)=>a[1].localeCompare(b[1])||a[2].localeCompare(b[2]));out.st.push(st)}
  if(early&&early.cards.length){early.cards.sort((a,b)=>a.id.localeCompare(b.id));out.early.push(early)}
 }
 const runners=Array.from({length:6},async()=>{while(work.length)await one(work.shift())});
 await Promise.all(runners);
 out.don.sort((a,b)=>a[2].localeCompare(b[2])||a[0]-b[0]);
 out.early.sort((a,b)=>b.released.localeCompare(a.released));
 out.st.sort((a,b)=>b.released.localeCompare(a.released)||a.code.localeCompare(b.code));
 return out;
}

/* Official banned list + tournament meta decks. Shared by the daily data bot and the Android app. */
const CARDNUM=/\b(?:OP|ST|EB|PRB|P)\d{0,2}-\d{3}\b/g;
function parseBan(html){
 const t=String(html||''),i=t.indexOf('Cards with Active Restrictions');if(i<0)return null;
 let end=t.indexOf('c-gallery',i+40);if(end<0)end=t.length;
 const sec=t.slice(i,end);
 const part=name=>{const a=sec.search(new RegExp('<h4[^>]*>\\s*'+name));if(a<0)return '';const rest=sec.slice(a+4),b=rest.search(/<h4/);return b<0?rest:rest.slice(0,b)};
 const nums=s=>[...new Set(String(s).replace(/<[^>]+>/g,' ').match(CARDNUM)||[])];
 const banned=nums(part('Banned Cards')),restricted=nums(part('Restricted Cards'));
 const pairs=part('Banned Pair Cards').split(/<ul/).slice(1).map(u=>nums(u.split('</ul>')[0])).filter(a=>a.length==2);
 const dm=t.match(/effective\s*from\s*([A-Z][a-z]+\s+\d{1,2},\s*\d{4})/);
 const d=dm?new Date(Date.parse(dm[1]+' 12:00 UTC')):null;
 if(!banned.length||!d||isNaN(d))return null;
 return{date:d.toISOString().slice(0,10),banned,restricted,pairs,src:'official'};
}
async function buildBan(getText){return parseBan(await getText('https://en.onepiece-cardgame.com/rules/restriction.html'))}

/* Top decks from Limitless TCG (onepiece.limitlesstcg.com). getText(path) returns the page HTML. */
function parseMetaHome(html,max=14){
 const out=[];
 for(const m of String(html).matchAll(/<tr>([\s\S]*?)<\/tr>/g)){
  const r=m[1],a=r.match(/href="\/decks\/(\d+)"[^>]*>([\s\S]*?)<\/a>/);if(!a)continue;
  const sp=[...a[2].matchAll(/<span[^>]*>([^<]*)<\/span>/g)].map(x=>x[1].trim()).filter(Boolean);
  const leader=(r.match(/\/((?:OP|ST|EB|PRB|P)\d{0,2}-\d{3})_/)||[])[1]||'';
  const share=(r.match(/([\d.]+)%/)||[])[1];
  out.push({id:+a[1],colors:sp.length>1?sp[0]:'',name:sp[sp.length-1]||'',leader,share:share?+share:null,lists:[]});
  if(out.length>=max)break;
 }
 return out;
}
function parseMetaArchetype(html,max=3){
 const out=[];let ev='',date='';
 for(const m of String(html).matchAll(/<tr>([\s\S]*?)<\/tr>/g)){
  const r=m[1];
  const h=r.match(/class="sub-heading"[^>]*>[\s\S]*?<a[^>]*>([^<]*)<\/a>/);
  if(h){const s=h[1].trim(),k=s.indexOf(' - ');date=k>0?s.slice(0,k):'';ev=k>0?s.slice(k+3):s;continue}
  const l=r.match(/href="(\/decks\/list\/\d+)"/);if(!l)continue;
  const td=[...r.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(x=>x[1].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim());
  out.push({format:td[0]||'',place:td[1]||'',player:td[2]||'',event:ev,date,url:l[1]});
  if(out.length>=max)break;
 }
 return out;
}
function parseMetaList(html){
 let leader='';const cards={};
 for(const col of String(html).split('decklist-column-heading').slice(1)){
  const head=(col.match(/^">([^<]*)/)||[])[1]||'';
  for(const m of col.matchAll(/<div class="decklist-card"([^>]*)>/g)){
   const n=(m[1].match(/data-id="([^"]+)"/)||[])[1],q=+((m[1].match(/data-count="(\d+)"/)||[])[1]||0);
   if(!n||!q)continue;
   if(/Leader/i.test(head)&&!leader){leader=n;continue}
   cards[n]=(cards[n]||0)+q;
  }
 }
 return leader?{leader,cards}:null;
}
async function buildMeta(getText,{arch=14,lists=3,pause=300}={}){
 const wait=()=>new Promise(r=>setTimeout(r,pause));
 const decks=parseMetaHome(await getText('/decks'),arch);
 for(const d of decks){
  try{
   await wait();
   const ls=parseMetaArchetype(await getText('/decks/'+d.id),lists);
   for(const l of ls){await wait();try{const x=parseMetaList(await getText(l.url));if(x){Object.assign(l,x);d.lists.push(l)}}catch{}}
   if(!d.leader&&d.lists[0])d.leader=d.lists[0].leader;
  }catch{}
 }
 const keep=decks.filter(d=>d.lists.length);
 if(!keep.length)throw new Error('No meta decks found');
 return{updated:new Date().toISOString(),src:'https://onepiece.limitlesstcg.com/decks',decks:keep};
}

async function getText(url){
  for(let a=0;a<3;a++){
    try{const r=await fetch(url,{headers:{'User-Agent':'grand-line-binder-bot (github.com)'}});if(r.ok)return await r.text();if(r.status==404)break}catch{}
    await new Promise(res=>setTimeout(res,2000*(a+1)));
  }
  throw new Error('Could not load '+url);
}

const m=await buildMarket(get);
if(Object.keys(m.p).length<1000)throw new Error('Too little data came back ('+Object.keys(m.p).length+' cards); keeping the old file.');
mkdirSync('market',{recursive:true});
const file='market/market.json';
const old=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):null;

// Official banned list (keeps the last good copy if the page can't be read)
try{m.ban=await buildBan(getText)}catch(e){console.log('Banned list:',e.message)}
if(!m.ban&&old&&old.ban)m.ban=old.ban;
// Tournament decks from Limitless TCG, refreshed about once a day
const fresh=old&&old.meta&&Date.now()-Date.parse(old.meta.updated)<20*3600e3;
if(fresh)m.meta=old.meta;
else{try{m.meta=await buildMeta(p=>getText('https://onepiece.limitlesstcg.com'+p))}catch(e){console.log('Meta decks:',e.message);m.meta=old&&old.meta||null}}

if(old){const a={...old,updated:''},b={...m,updated:''};if(JSON.stringify(a)===JSON.stringify(b)){console.log('No changes');process.exit(0)}}
writeFileSync(file,JSON.stringify(m));
console.log('Saved',Object.keys(m.p).length,'card numbers,',m.don.length,'DON!! cards,',m.early.length,'recent sets,',m.ban?m.ban.banned.length+' banned cards':'no banned list,',m.meta?m.meta.decks.length+' meta decks':'no meta decks');
