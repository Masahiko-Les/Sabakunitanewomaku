import './style.css';
import { enabled as FB, initUser, saveUser, loadMyWorld, plantSeed, findDeliverable, receiveSeed,
  getUid, watchLetters, watchMyLetter, writeLetter, thankLetter, resetAll, reportSeed, reportLetter, pullSeed,
  AI, requestAiLetters, requestAiReply, watchAiReply } from './firebase.js';
import { startOpening, grandmaLines, arrivalLines } from './opening/opening.js';
import { PLANT_TALK, PLANT_BUTTONS, PLANT_PLACEHOLDERS } from './talk/plant.js';
import { WateringAnimation, chooseStandTile } from './watering/watering-animation.js';
import { drawGirlWithCan } from './watering/girl-with-can.js';
import { SPROUT_ZOOM, drawSproutZoom, makeSproutZoomSeed } from './watering/sprout-zoom.js';
import { BloomBurst } from './bloom/bloom-burst.js';
import { SAMPLES, CRISIS } from './shared.js';

// 見本の種 8 つを置くか。公開版では置かない（最初は種も花もない）。VITE_USE_SAMPLES=true で試作版と同じく置く
const USE_SAMPLES = import.meta.env.VITE_USE_SAMPLES === 'true';
// 1 日に受け取る種の数の上限
const DAILY_RECEIVE = 3;
// 種と芽が消えるまで（蒔いてから）。花は消えない
const SEED_LIFE = 7 * 24 * 60 * 60 * 1000;
// 届いた種で埋めずに、自分で蒔けるように残しておく緑のマスの数
const KEEP_FREE = 2;
// 配達を見にいく間隔（アプリを開いている間）
const DELIVERY_INTERVAL = 5 * 60 * 1000;

(()=>{
const TILE=48, N=100, WORLD=TILE*N, STORM_GAP=10;
const cv=document.getElementById('c'), ctx=cv.getContext('2d');
const dk=document.createElement('canvas'), dctx=dk.getContext('2d');
const $=s=>document.querySelector(s);
const esc=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let dpr=1,vw=0,vh=0;
function resize(){dpr=Math.min(window.devicePixelRatio||1,2);vw=innerWidth;vh=innerHeight;cv.width=dk.width=vw*dpr;cv.height=dk.height=vh*dpr;cv.style.width=vw+'px';cv.style.height=vh+'px'}
addEventListener('resize',resize);resize();
// iPhone のアプリ内ブラウザ（Messenger など）では、キーボードを閉じたあとも、ページが上にずれたまま残ることがある。
// そうなると、ボタンの見えている位置と、タップを受け付ける位置がずれて「押しても反応しない」ので、キーボードが閉じたら元に戻す
const typing=()=>{const a=document.activeElement;return!!a&&/^(INPUT|TEXTAREA)$/.test(a.tagName)};
const unshift=()=>{if(!typing()&&(scrollX||scrollY||document.documentElement.scrollTop||document.body.scrollTop)){scrollTo(0,0);document.documentElement.scrollTop=0;document.body.scrollTop=0}};
addEventListener('focusout',()=>{setTimeout(unshift,60);setTimeout(unshift,400)});
if(window.visualViewport)visualViewport.addEventListener('resize',()=>setTimeout(unshift,60));
// オープニング（初回のみ。INTEGRATION.md）。見たかどうかがわかるまで、地図を黒い幕で覆っておく。?opening=1 で強制表示
const OPEN_KEY='sabaku.openingSeen',INTEREST_KEY='sabaku.interest';
const forceOpening=new URLSearchParams(location.search).get('opening')==='1';
if(forceOpening)try{history.replaceState(null,'',location.pathname)}catch(e){}
let openingEl=null;
try{if(forceOpening||localStorage.getItem(OPEN_KEY)!=='1'){openingEl=document.createElement('div');openingEl.id='opening';document.body.appendChild(openingEl)}}catch(e){}

/* ---------- noise ---------- */
function mulberry(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function hash(x,y){let h=(x*374761393+y*668265263)|0;h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296}
function vnoise(x,y){const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi,s=t=>t*t*(3-2*t);
 const a=hash(xi,yi),b=hash(xi+1,yi),c=hash(xi,yi+1),d=hash(xi+1,yi+1),u=s(xf),v=s(yf);
 return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

/* ---------- the village ---------- */
const VC={x:50*TILE,y:49.6*TILE};
const VILLAGES=[{id:'hajimari',name:'はじまりの村',x:VC.x/TILE,y:VC.y/TILE,core:2.0,r:2.3}];
const HOUSE={x:VC.x,y:VC.y-40};
// 右上の砂嵐の向こうに見える、もう一軒の家（将来、おじいちゃんが住む。いまは建物だけで、砂嵐で近づけない）
// 村の中心から右上へ約 16.5 マス：砂嵐が濃くなる境目から 3〜5 マスほど奥で、嵐の縁まで歩くと画面に入る
const HOUSE2={x:61.5*TILE,y:38.3*TILE};
const FIRE={x:VC.x,y:VC.y+12};
const TREES=[];
const GRAN={x:VC.x-50,y:VC.y+10};
const BUSHES=[[-112,-55,1],[85,-25,.9],[-40,92,.8],[72,88,1],[-98,-22,.85]].map(([dx,dy,s])=>({x:VC.x+dx,y:VC.y+dy,s}));
const inVillage=(tx,ty)=>VILLAGES.some(v=>Math.hypot(tx+.5-v.x,ty+.5-v.y)<=v.core);
// 家と茂みの絵に重なるマスには、種を置かない
const onDrawing=(tx,ty)=>{const cx=(tx+.5)*TILE,cy=(ty+.5)*TILE;
 return (Math.abs(cx-HOUSE.x)<1.3*TILE&&cy>HOUSE.y-2.8*TILE&&cy<HOUSE.y+.4*TILE)||BUSHES.some(b=>Math.hypot(cx-b.x,cy-b.y)<.6*TILE)};

/* ---------- sand texture ---------- */
const SR=220, sand=document.createElement('canvas');sand.width=sand.height=SR;
{const g=sand.getContext('2d'),img=g.createImageData(SR,SR);
 const L=[246,230,196],D=[226,190,140];
 for(let y=0;y<SR;y++)for(let x=0;x<SR;x++){
  let n=.6*vnoise(x/30,y/26)+.3*vnoise(x/10+50,y/9)+.1*vnoise(x/3,y/3+20);
  n=clamp((n-.25)*1.6,0,1);
  const i=(y*SR+x)*4;for(let k=0;k<3;k++)img.data[i+k]=L[k]+(D[k]-L[k])*n;img.data[i+3]=255}
 g.putImageData(img,0,0)}

/* ---------- samples & decorations ---------- */
const decor=new Uint8Array(N*N), decoList=[];
{const r=mulberry(7),skip=new Set(SAMPLES.map(([dx,dy])=>(50+dy)*N+50+dx));
 for(let i=0;i<460;i++){const x=Math.floor(r()*N),y=Math.floor(r()*N),p=r(),s=.8+r()*.5,o=r();
  if(Math.hypot(x+.5-VC.x/TILE,y+.5-VC.y/TILE)<6.5)continue;if(Math.hypot(x+.5-HOUSE2.x/TILE,y+.5-HOUSE2.y/TILE)<2.5)continue;if(decor[y*N+x]||skip.has(y*N+x))continue;
  const type=p<.42?1:p<.82?2:3;decor[y*N+x]=type;decoList.push({x,y,type,s,o})}}

/* ---------- state ---------- */
const KEY='sabaku-ni-tane-v3';
let S={seeds:[],init:false,introSeen:false};
let ready=false; // users/{uid} を読み終えるまで操作を受け付けない
const MUTED={}; // 知らせた手紙（users/{uid}.muted、'種ID_書いた人' → true）。自分の画面には出さない
const DUMMIES={}; // おばあちゃんの種が咲いたあとに蒔かれる 3 つの種の場所（users/{uid}.dummies、's0'〜's7' → {x,y}）
const SEEN={}; // 種ごとに、最後に見たできごとの時刻（users/{uid}.seen）
const FLOWERS=[{p:'#f29bb0',c:'#f7d36b',n:5,g:'255,150,180'},{p:'#f7c948',c:'#c97b2b',n:8,g:'255,210,90'},{p:'#ffffff',c:'#f2c14e',n:6,g:'255,250,235'},{p:'#b79be8',c:'#f5e08a',n:5,g:'190,160,255'},{p:'#f59a7a',c:'#fff1c1',n:6,g:'255,170,130'}];
// 開発用：「次の日にする」で進めた日数。日付で動く処理（練習の種のありがとう、1 日の受け取り数、種と芽の 7 日）はこの時計を使う
// サーバーの時刻（ルールの request.time）は進まないので、ルール側の期限は本当の時刻のまま
const DEV_DAYS_KEY='sabaku-dev-days';
// 「次の日にする」（設定）は、本番でも出す（友人に見せるとき、翌日の様子をイメージしてもらうため）
const devTools=true;
const devDays=(()=>{try{return devTools?Number(localStorage.getItem(DEV_DAYS_KEY))||0:0}catch(e){return 0}})();
const clock=()=>Date.now()+devDays*86400000;
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
function save(){try{localStorage.setItem(KEY,JSON.stringify(S))}catch(e){}}
function load(){try{localStorage.removeItem('sabaku-ni-tane-v1');localStorage.removeItem('sabaku-ni-tane-v2');const r=localStorage.getItem(KEY);if(r)S=JSON.parse(r)}catch(e){}
 if(!S.init){S.seeds=sampleSeeds();S.init=true;save()}}
function sampleSeeds(){if(USE_SAMPLES)return SAMPLES.map(([dx,dy,h,f,bloom,sprout],i)=>({id:'s'+i,x:50+dx,y:50+dy,mine:false,h,f,t:Date.now()-86400000*(i+1),flower:i%5,letters:[],bloom,sprout,sample:true}));
 // おばあちゃんの種が咲いたあとに蒔かれる、見本の文章から選んだ 3 つの種（users/{uid}.dummies に場所を保存）
 return Object.entries(DUMMIES).map(([id,{x,y}])=>{const i=+id.slice(1),[,,h,f]=SAMPLES[i];return{id,x,y,mine:false,h,f,t:Date.now(),flower:i%5,letters:[],bloom:0,sprout:false,sample:true}})}
load();
const thanksOf=s=>(s.bloom||0)+s.letters.filter(l=>l.thanked).length;
const stageOf=s=>thanksOf(s)>0?'flower':(s.letters.length||s.sprout)?'sprout':'seed';
const myLetter=s=>s.letters.find(l=>l.from==='me');
// 種と芽は、蒔いてから 1 週間で消える（花は消えない）。手紙を読み込む前は、花かどうかわからないので見せない
const expired=s=>!s.granny&&!s.sample&&clock()-s.t>SEED_LIFE;
const shown=s=>!expired(s)||(s.loaded&&stageOf(s)==='flower');
const hasNew=()=>S.seeds.some(s=>s.unread);
const seedOn=(tx,ty)=>S.seeds.find(s=>s.x===tx&&s.y===ty);

/* ---------- greenery & storm ---------- */
const green=new Float32Array(N*N), storm=new Float32Array(N*N);
const greenC=document.createElement('canvas'), stormC=document.createElement('canvas');greenC.width=greenC.height=stormC.width=stormC.height=N;
function rebuildWorld(){
 const gt=[];
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){let g=0;
  for(const v of VILLAGES){const d=Math.hypot(x+.5-v.x,y+.5-v.y);g=Math.max(g,1-(d-v.r)/1.2)}
  green[y*N+x]=clamp(g,0,1)}
 for(const s of S.seeds){if(s.hidden||thanksOf(s)<1)continue;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const x=s.x+dx,y=s.y+dy;if(x>=0&&y>=0&&x<N&&y<N)green[y*N+x]=1}}
 for(let i=0;i<N*N;i++)if(green[i]>=.5)gt.push(i%N,Math.floor(i/N));
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){let m=1e9;
  for(let i=0;i<gt.length;i+=2){const dx=x-gt[i],dy=y-gt[i+1];const d=dx*dx+dy*dy;if(d<m)m=d}
  storm[y*N+x]=clamp((Math.sqrt(m)-STORM_GAP)/1.5,0,1)}
 const gi=greenC.getContext('2d'),gimg=gi.createImageData(N,N),si=stormC.getContext('2d'),simg=si.createImageData(N,N);
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){const i=y*N+x,n=vnoise(x/3.5,y/3.5);
  gimg.data[i*4]=146-38*n;gimg.data[i*4+1]=190-26*n;gimg.data[i*4+2]=104-14*n;gimg.data[i*4+3]=green[i]*240;
  simg.data[i*4]=200;simg.data[i*4+1]=164;simg.data[i*4+2]=118;simg.data[i*4+3]=storm[i]*215}
 gi.putImageData(gimg,0,0);si.putImageData(simg,0,0)}
const GRANNY_SEED={h:'年をとって、できないことが、少しずつ増えてきた。',f:'できなくなったことより、できることを数えるようにしている。\n毎晩この焚き火に薪をくべるのが、いまのわたしの仕事さ。\nそれから、ここに来た人の話を聴くこと。それも、まだできる。'};
function ensureGranny(){if(!S.tutorial)S.tutorial=0;let g=S.seeds.find(s=>s.granny);if(g&&g.id==='granny')g.id='granny-seed';
 if(!g){let pos=[47,50];for(const p of [[47,50],[47,51],[46,50],[46,51],[46,48]]){if(!seedOn(p[0],p[1])&&!inVillage(p[0],p[1])){pos=p;break}}
  g={id:'granny-seed',granny:true,x:pos[0],y:pos[1],mine:false,h:GRANNY_SEED.h,f:GRANNY_SEED.f,t:Date.now(),flower:0,letters:[],bloom:0,sprout:false};S.seeds.push(g)}
 if(S.tutorial===2){const l=myLetter(g);if(l&&!l.thanked){l.thanked=true;l.thankedAt=Date.now()}}
 save()}
ensureGranny();
rebuildWorld();
const tileOf=(wx,wy)=>[Math.floor(wx/TILE),Math.floor(wy/TILE)];
function stormAt(wx,wy){const[tx,ty]=tileOf(wx,wy);if(tx<0||ty<0||tx>=N||ty>=N)return 1;return storm[ty*N+tx]}

/* ---------- player / camera ---------- */
const P={x:VC.x+30,y:VC.y+85,face:1};
const cam={x:clamp(P.x-vw/2,0,WORLD-vw),y:clamp(P.y-vh*.45,0,WORLD-vh)};
let target=null,pendingOpen=null,moving=false,lastStep={x:P.x,y:P.y},tapFx=null,lastStormMsg=0;
const prints=[],sparks=[],keys={};
const dust=Array.from({length:150},()=>({x:Math.random()*1400-200,y:Math.random()*1000-100,v:180+Math.random()*220,len:8+Math.random()*22}));
const flies=Array.from({length:16},(_, i)=>({a:Math.random()*6.28,r:40+Math.random()*150,s:.2+Math.random()*.4,ph:Math.random()*6.28}));
addEventListener('keydown',e=>{if(sheetOpen||!ready||inputLocked())return;const k=e.key;if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d'].includes(k)){keys[k]=1;e.preventDefault()}});
addEventListener('keyup',e=>{keys[e.key]=0});

function solid(wx,wy){const[tx,ty]=tileOf(wx,wy);
 if(tx<0||ty<0||tx>=N||ty>=N)return 'edge';
 if(storm[ty*N+tx]>.5)return 'storm';
 if(wx>HOUSE.x-44&&wx<HOUSE.x+44&&wy>HOUSE.y-56&&wy<HOUSE.y+4)return 'obj';
 if(wx>HOUSE2.x-44&&wx<HOUSE2.x+44&&wy>HOUSE2.y-56&&wy<HOUSE2.y+4)return 'obj';
 if(Math.hypot(wx-FIRE.x,(wy-FIRE.y)*1.6)<24)return 'obj';
 if(Math.hypot(wx-GRAN.x,(wy-GRAN.y-6)*1.6)<14)return 'obj';
 for(const t of TREES)if(Math.hypot(wx-t.x,(wy-t.y)*1.6)<12)return 'obj';
 return false}
function stormMsg(){const n=performance.now();if(n-lastStormMsg>4500){lastStormMsg=n;toast('砂嵐が強くて、この先へは進めない')}}

cv.addEventListener('pointerdown',e=>{if(sheetOpen||!ready||inputLocked())return;
 const wx=e.clientX+cam.x,wy=e.clientY+cam.y;tapFx={x:wx,y:wy,t:performance.now()};
 if(Math.hypot(wx-GRAN.x,wy-GRAN.y+8)<26){if(Math.hypot(P.x-GRAN.x,P.y-GRAN.y)<120)openGranny();else{target={x:GRAN.x-6,y:GRAN.y+42};pendingOpen='granny'}return}
 if(Math.hypot(wx-FIRE.x,wy-FIRE.y+8)<26&&Math.hypot(P.x-FIRE.x,P.y-FIRE.y)<130){toast('焚き火が、静かに燃えている');return}
 const[tx,ty]=tileOf(wx,wy),s0=seedOn(tx,ty),s=s0&&shown(s0)?s0:null;
 if(s){const cx=(tx+.5)*TILE,cy=(ty+.5)*TILE;
  if(Math.hypot(P.x-cx,P.y+10-cy)<TILE*1.6){openSeed(s);target=null;pendingOpen=null}
  else{target={x:cx+(P.x<cx?-TILE:TILE),y:cy-10};pendingOpen=s.id}}
 else{target={x:(tx+.5)*TILE,y:(ty+.5)*TILE-10};pendingOpen=null}});

let plantInfo=null,plantLabel='';
function plantState(){const tx=Math.floor(P.x/TILE),ty=Math.floor((P.y+10)/TILE);
 if((S.tutorial||0)<3)return{ok:false,label:['おばあちゃんと話そう','おばあちゃんの種に水やり','おばあちゃんの話を聞こう'][S.tutorial||0]};
 if(inVillage(tx,ty))return{ok:false,label:'村のまわりの緑に蒔けます'};
 if(seedOn(tx,ty))return{ok:false,label:'このマスには種があります'};
 if(green[ty*N+tx]<.5)return{ok:false,label:'緑の上にだけ蒔けます'};
 if(decor[ty*N+tx]||onDrawing(tx,ty))return{ok:false,label:'ここには蒔けません'};
 return{ok:true,label:'ここに種を蒔く',tx,ty}}

function update(dt,now){
 let vx=0,vy=0;moving=false;
 // 水やり演出：操作を返すまでは、女の子の位置と向きは演出が決める。終わったら、あとの処理（after）へ
 if(water){const st=water.anim.update(now);
  if(st.lockInput){P.x=st.girlPx.x;P.y=st.girlPx.y-11;if(st.facing==='left')P.face=-1;else if(st.facing==='right')P.face=1;moving=st.walking;target=null;pendingOpen=null}
  // マップの芽が開ききったら、画面の中央で種を大きく映して、芽が出るところを見せる（シートを開いていたら出さない）
  if(!water.zoomed&&(now-water.anim.startMs)/1000+water.anim.offset>=SPROUT_ZOOM.startAt){water.zoomed=true;if(!sheetOpen&&!reduceMotion())openZoom()}
  if(water.anim.finished){const a=water.after;water=null;if(a){if(zoom)zoom.after=a;else a()}}}
 if(!sheetOpen&&!inputLocked()){if(keys.ArrowLeft||keys.a)vx--;if(keys.ArrowRight||keys.d)vx++;if(keys.ArrowUp||keys.w)vy--;if(keys.ArrowDown||keys.s)vy++}
 const sp=175;let mx=0,my=0;
 if(vx||vy){target=null;pendingOpen=null;const l=Math.hypot(vx,vy);mx=vx/l*sp*dt;my=vy/l*sp*dt}
 else if(target&&!sheetOpen&&!inputLocked()){const dx=target.x-P.x,dy=target.y-P.y,d=Math.hypot(dx,dy);
  if(d<2.5){P.x=target.x;P.y=target.y;target=null;if(pendingOpen==='granny'){pendingOpen=null;openGranny()}else if(pendingOpen){const s=S.seeds.find(z=>z.id===pendingOpen);pendingOpen=null;if(s)openSeed(s)}}
  else{const st=Math.min(d,sp*dt);mx=dx/d*st;my=dy/d*st}}
 if(mx||my){let hit=null;
  const b1=solid(P.x+mx,P.y+10);if(!b1)P.x+=mx;else hit=b1;
  const b2=solid(P.x,P.y+my+10);if(!b2)P.y+=my;else hit=hit||b2;
  if(Math.abs(mx)>.01)P.face=mx<0?-1:1;
  moving=!(b1&&b2);
  if(hit==='storm')stormMsg();
  if(hit&&target&&(b1&&b2||hit==='storm')){target=null;pendingOpen=null}}
 if(Math.hypot(P.x-lastStep.x,P.y-lastStep.y)>16){prints.push({x:P.x,y:P.y+11,t:now,side:prints.length%2});lastStep={x:P.x,y:P.y};if(prints.length>60)prints.shift()}
 const tx=clamp(P.x-vw/2,0,WORLD-vw),ty=clamp(P.y-vh*.45,0,WORLD-vh),k=Math.min(1,dt*5);cam.x+=(tx-cam.x)*k;cam.y+=(ty-cam.y)*k;
 updateGust(dt,now); // 種を蒔いたあとの強い風（カメラの揺れは、プレイヤーを追ったあとに足す）
 if(Math.random()<dt*14)sparks.push({x:FIRE.x+(Math.random()-.5)*10,y:FIRE.y-12,vx:(Math.random()-.5)*14,vy:-30-Math.random()*40,t:0,life:.9+Math.random()*.9});
 for(const p of sparks){p.t+=dt;p.x+=p.vx*dt+Math.sin(p.t*6)*.3;p.y+=p.vy*dt}
 while(sparks.length&&sparks[0].t>sparks[0].life)sparks.shift();
 for(const p of dust){p.x+=p.v*dt;p.y+=p.v*.28*dt;if(p.x>vw+60||p.y>vh+60){p.x=-60+Math.random()*(vw*.6);p.y=Math.random()*vh-120}}
 night+=((skyNight()?1:0)-night)*Math.min(1,dt*1.4);
 document.body.classList.toggle('night',night>.5);$('#vig').style.opacity=1-night;
 plantInfo=plantState();if(plantInfo.label!==plantLabel){plantLabel=plantInfo.label;const b=$('#btnPlant');b.textContent=plantLabel;b.disabled=!plantInfo.ok}}

/* ---------- sky ---------- */
// 昼と夜：設定で「時刻に合わせる／昼／夜」を選ぶ（このブラウザに覚えておく）
const SKY_KEY='sabaku-sky';
let sessionNight=false; // オープニングの着地から、この画面を開いている間だけ夜にする（保存しない）
let night=0,skyOverride=(()=>{try{const v=localStorage.getItem(SKY_KEY);return v==='night'?true:v==='day'?false:null}catch(e){return null}})();
const autoNight=()=>{const h=new Date().getHours();return h>=18||h<6};
const skyNight=()=>sessionNight||(skyOverride===null?autoNight():skyOverride);
const skyMode=()=>skyOverride===null?'auto':skyOverride?'night':'day';
function setSky(m){sessionNight=false;skyOverride=m==='auto'?null:m==='night';try{localStorage.setItem(SKY_KEY,m)}catch(e){}}
night=skyNight()?1:0;

/* ---------- drawing ---------- */
function ell(x,y,rx,ry,c){ctx.fillStyle=c;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill()}
function drawDecor(d){const x=d.x*TILE+TILE/2+(d.o-.5)*12,y=d.y*TILE+TILE/2,s=d.s;
 if(d.type===1){ell(x+2,y+5*s,13*s,4*s,'rgba(140,100,60,.16)');ell(x,y,12*s,8*s,'#c8ad8a');ell(x-3*s,y-2.5*s,6*s,3*s,'#dcc6a6')}
 else if(d.type===2){ctx.strokeStyle='#bba56c';ctx.lineWidth=1.4;ctx.lineCap='round';ctx.beginPath();
  for(let i=-2;i<=2;i++){ctx.moveTo(x+i*2,y+4);ctx.quadraticCurveTo(x+i*3,y-4,x+i*5,y-9*s+Math.abs(i))}ctx.stroke()}
 else{ell(x+3,y+13*s,12*s,4*s,'rgba(110,90,50,.18)');ctx.fillStyle='#86a77e';
  const rr=(a,b,w,h)=>{ctx.beginPath();ctx.roundRect(a,b,w,h,w/2);ctx.fill()};
  rr(x-5*s,y-18*s,10*s,32*s);rr(x-14*s,y-8*s,7*s,14*s);rr(x+7*s,y-13*s,7*s,12*s);ctx.fillRect(x-10*s,y,6*s,4*s);ctx.fillRect(x+4*s,y-4*s,5*s,4*s);
  ctx.fillStyle='rgba(255,255,255,.18)';rr(x-3*s,y-16*s,3*s,24*s)}}
function drawFlower(x,y,type,sc,t){const F=FLOWERS[type%5],sw=Math.sin(t/900+x*.05)*1.6*sc;
 ctx.save();ctx.translate(x,y);ctx.scale(sc,sc);
 ctx.strokeStyle='#6f9a5e';ctx.lineWidth=1.8;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(0,10);ctx.quadraticCurveTo(1,4,sw,-2);ctx.stroke();
 ctx.fillStyle='#7fae6b';ctx.beginPath();ctx.ellipse(-3,6,4,1.8,-.6,0,Math.PI*2);ctx.fill();
 ctx.translate(sw,-3);ctx.fillStyle=F.p;
 for(let i=0;i<F.n;i++){ctx.save();ctx.rotate(i/F.n*Math.PI*2+t/6000);ctx.beginPath();ctx.ellipse(0,-4.6,2.8,4.6,0,0,Math.PI*2);ctx.fill();ctx.restore()}
 ctx.fillStyle=F.c;ctx.beginPath();ctx.arc(0,0,2.6,0,Math.PI*2);ctx.fill();ctx.restore()}
const OFFS=[[0,-3]];
function bloomScale(s,i,n){if(i===n-1&&s.bloomAt){const k=clamp((Date.now()-s.bloomAt)/1400,0,1);return 1-Math.pow(1-k,3)}return 1}
function drawSeed(s,t){const x=s.x*TILE+TILE/2,y=s.y*TILE+TILE/2,wa=wateringOf(s),st=wa?(wa.seedVisible?'seed':'sprout'):stageOf(s),gp=wa?wa.sprout:1;
 if((s.mine&&s.unread)||(s.granny&&(S.tutorial||0)===1)){const a=.25+.15*Math.sin(t/400);const g=ctx.createRadialGradient(x,y,2,x,y,26);g.addColorStop(0,`rgba(255,240,200,${a})`);g.addColorStop(1,'rgba(255,240,200,0)');ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,26,0,Math.PI*2);ctx.fill()}
 if(st!=='flower'){ell(x,y+4,13,5.5,'#d8b07c');ell(x,y+3,11,4,'#e2bf8c')}
 if(wa)water.anim.drawWet(ctx); // 水やり演出：土が濡れた色になる
 if(s.mine){ctx.setLineDash([2,4]);ctx.strokeStyle='rgba(255,255,255,.75)';ctx.lineWidth=1.2;ctx.beginPath();ctx.ellipse(x,y+4,17,7.5,0,0,Math.PI*2);ctx.stroke();ctx.setLineDash([])}
 if(st==='seed'){if(s.plantedAt&&t<s.plantedAt)return;const g=s.plantedAt?clamp((t-s.plantedAt)/250,0,1):1;ell(x,y+2-(1-g)*2,3.2,2.3,'#8a6440');
  // ② まで書かれた種には、小さな葉を 1 枚だけ（控えめに）
  if(s.f){ctx.fillStyle='rgba(134,184,116,.9)';ctx.beginPath();ctx.ellipse(x+4.2,y-.6,2.6,1.2,-.6,0,Math.PI*2);ctx.fill()}}
 else if(st==='sprout'){const sw=Math.sin(t/800+x)*1.2*gp,top=y+3-9*gp;ctx.strokeStyle='#6f9a5e';ctx.lineWidth=1.8;ctx.beginPath();ctx.moveTo(x,y+3);ctx.lineTo(x+sw,top);ctx.stroke();
  // 水やり演出のあいだは芽が伸びて（gp）、後半で双葉が開く。演出のあとは、いつもの芽（gp=1）
  const lf=clamp((gp-.5)*2,0,1);if(lf>0){ctx.fillStyle='#86b874';ctx.beginPath();ctx.ellipse(x+sw-4*lf,top-1*lf,4.5*lf,2.2*lf,.5,0,Math.PI*2);ctx.fill();ctx.beginPath();ctx.ellipse(x+sw+4*lf,top-2*lf,4.5*lf,2.2*lf,-.5,0,Math.PI*2);ctx.fill()}}
 else{const n=Math.min(OFFS.length,thanksOf(s));for(let i=0;i<n;i++)drawFlower(x+OFFS[i][0],y+OFFS[i][1],s.flower+i*2,bloomScale(s,i,n),t)}}
function drawPlayer(t){const bob=moving?Math.sin(t/85)*1.4:0,k=moving?Math.sin(t/85):0,x=P.x,y=P.y,f=P.face,H='#4a3a2e',SK='#f4d6b6';
 ell(x,y+12,9,3.4,'rgba(120,80,40,.22)');
 ctx.fillStyle=SK;ctx.fillRect(x-3.4,y+4,2,6-Math.max(0,k)*1.6);ctx.fillRect(x+1.4,y+4,2,6-Math.max(0,-k)*1.6);
 ell(x-2.4,y+10.4-Math.max(0,k)*1.6,2.3,1.4,'#6b4a36');ell(x+2.4,y+10.4-Math.max(0,-k)*1.6,2.3,1.4,'#6b4a36');
 ctx.fillStyle='#d4604f';ctx.beginPath();ctx.moveTo(x-8,y+6);ctx.lineTo(x-4,y-6+bob);ctx.lineTo(x+4,y-6+bob);ctx.lineTo(x+8,y+6);ctx.quadraticCurveTo(x,y+7.5,x-8,y+6);ctx.closePath();ctx.fill();
 ctx.fillStyle=H;ctx.beginPath();ctx.roundRect(x-7.2-f*.5,y-20+bob,14.4,12.5,[7,7,1.5,1.5]);ctx.fill();
 ell(x+f*1.3,y-12.2+bob,4.9,5,SK);
 ctx.fillStyle=H;ctx.beginPath();ctx.roundRect(x-7.2-f*.5,y-20+bob,14.4,5.6,[7,7,0,0]);ctx.fill();
 ell(x+f*3.2,y-11.6+bob,.9,1.1,'#3e3026')}
function drawHouse(h=HOUSE){const x=h.x,y=h.y;
 ell(x+6,y+4,54,11,'rgba(60,80,40,.22)');
 ctx.fillStyle='#efe0c4';ctx.fillRect(x-40,y-46,80,48);ctx.fillStyle='rgba(120,90,60,.10)';ctx.fillRect(x+18,y-46,22,48);
 ctx.fillStyle='#a7623f';ctx.fillRect(x+22,y-92,10,22);
 ctx.fillStyle='#c9714f';ctx.beginPath();ctx.moveTo(x-50,y-40);ctx.lineTo(x-38,y-84);ctx.lineTo(x+38,y-84);ctx.lineTo(x+50,y-40);ctx.closePath();ctx.fill();
 ctx.fillStyle='rgba(255,255,255,.12)';ctx.beginPath();ctx.moveTo(x-38,y-84);ctx.lineTo(x+38,y-84);ctx.lineTo(x+41,y-74);ctx.lineTo(x-41,y-74);ctx.fill();
 ctx.fillStyle='#a95a3d';ctx.fillRect(x-50,y-42,100,4);
 ctx.fillStyle='#8a5a3c';ctx.beginPath();ctx.roundRect(x-9,y-28,18,30,[9,9,0,0]);ctx.fill();ell(x+4,y-13,1.3,1.3,'#e9c48a');
 ctx.fillStyle='#9cc3d5';ctx.beginPath();ctx.roundRect(x-31,y-30,14,12,2);ctx.fill();ctx.beginPath();ctx.roundRect(x+17,y-30,14,12,2);ctx.fill();
 ctx.strokeStyle='#efe0c4';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x-24,y-30);ctx.lineTo(x-24,y-18);ctx.moveTo(x+24,y-30);ctx.lineTo(x+24,y-18);ctx.stroke()}
function drawTree(tr,t){const x=tr.x,y=tr.y,s=tr.s,sw=Math.sin(t/1400+x)*1.2;
 ell(x+5,y+3,22*s,7*s,'rgba(50,80,40,.22)');ctx.fillStyle='#8a6446';ctx.fillRect(x-3*s,y-16*s,6*s,18*s);
 ell(x+sw,y-28*s,20*s,17*s,'#6a9f58');ell(x-8*s+sw,y-33*s,13*s,11*s,'#7fb069');ell(x+7*s+sw,y-36*s,11*s,9*s,'#8fbe76');ell(x-3*s+sw,y-40*s,6*s,4*s,'rgba(255,255,255,.14)')}
function drawBush(b){const x=b.x,y=b.y,s=b.s;ell(x+3,y+3,15*s,5*s,'rgba(50,80,40,.18)');ell(x-6*s,y-3*s,9*s,7*s,'#6f9f5b');ell(x+6*s,y-3*s,9*s,7*s,'#78a862');ell(x,y-8*s,9*s,7*s,'#86b66d');
 ell(x-4*s,y-9*s,1.8,1.8,'#f6e7a8');ell(x+5*s,y-5*s,1.8,1.8,'#fff')}
function drawFireBase(){const x=FIRE.x,y=FIRE.y;
 ell(x,y+4,22,8,'rgba(60,50,40,.25)');
 for(let i=0;i<9;i++){const a=i/9*Math.PI*2;ell(x+Math.cos(a)*17,y+Math.sin(a)*7,4.5,3.3,i%2?'#a59a8c':'#b9ae9f')}
 ctx.save();ctx.translate(x,y);ctx.fillStyle='#7a5236';ctx.rotate(.45);ctx.beginPath();ctx.roundRect(-13,-3,26,6,3);ctx.fill();ctx.rotate(-.9);ctx.fillStyle='#8a5e3e';ctx.beginPath();ctx.roundRect(-13,-3,26,6,3);ctx.fill();ctx.restore()}
function flame(x,y,w,h,col){ctx.fillStyle=col;ctx.beginPath();ctx.moveTo(x,y-h);ctx.bezierCurveTo(x+w*.9,y-h*.45,x+w,y,x,y);ctx.bezierCurveTo(x-w,y,x-w*.9,y-h*.45,x,y-h);ctx.fill()}
function drawFlames(t){const x=FIRE.x,y=FIRE.y+1,f1=Math.sin(t/90)*2+Math.sin(t/37)*1.5;
 flame(x+Math.sin(t/120)*1.5,y,11,27+f1,'#ff7a32');flame(x-4,y,7,18+Math.sin(t/70)*2,'#ff9f43');flame(x+4,y,7,20+Math.cos(t/80)*2,'#ff9f43');
 flame(x,y,6,15+Math.sin(t/55)*2,'#ffd166');flame(x,y,3,8+Math.sin(t/45),'#fff3c4');
 for(const p of sparks){const a=1-p.t/p.life;ell(p.x,p.y,1.3,1.3,`rgba(255,${180+60*a|0},90,${a})`)}}
function drawGrass(t){const x0=Math.max(0,Math.floor(cam.x/TILE)),x1=Math.min(N-1,Math.floor((cam.x+vw)/TILE)),y0=Math.max(0,Math.floor(cam.y/TILE)),y1=Math.min(N-1,Math.floor((cam.y+vh)/TILE));
 ctx.lineWidth=1.3;ctx.lineCap='round';
 for(let ty=y0;ty<=y1;ty++)for(let tx=x0;tx<=x1;tx++){const g=green[ty*N+tx];if(g<.55)continue;
  ctx.strokeStyle=`rgba(88,138,70,${.75*g})`;ctx.beginPath();
  for(let k=0;k<3;k++){const h=hash(tx*3+k,ty*5);const gx=tx*TILE+6+hash(tx+k*17,ty)*36,gy=ty*TILE+8+h*34,sw=Math.sin(t/1100+gx*.04)*1.2;
   for(let i=-1;i<=1;i++){ctx.moveTo(gx+i*2,gy);ctx.quadraticCurveTo(gx+i*2.5,gy-3,gx+i*4+sw,gy-7+Math.abs(i))}}
  ctx.stroke()}}
function hole(c,x,y,r,a){const g=c.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,`rgba(0,0,0,${a})`);g.addColorStop(.5,`rgba(0,0,0,${a*.7})`);g.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=g;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}
function glow(x,y,r,rgb,a){const g=ctx.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,`rgba(${rgb},${a})`);g.addColorStop(1,`rgba(${rgb},0)`);ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill()}

function draw(t){ctx.setTransform(dpr,0,0,dpr,0,0);ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 ctx.drawImage(sand,cam.x/WORLD*SR,cam.y/WORLD*SR,vw/WORLD*SR,vh/WORLD*SR,0,0,vw,vh);
 ctx.save();ctx.translate(-cam.x,-cam.y);
 ctx.strokeStyle='rgba(170,125,70,.12)';ctx.lineWidth=1.3;
 const x0=Math.floor(cam.x/20)*20-20,x1=cam.x+vw+20;
 for(let ry=Math.floor(cam.y/30)*30-30;ry<cam.y+vh+30;ry+=30){const row=ry/30;ctx.beginPath();
  for(let x=x0;x<x1;x+=20){const yy=ry+Math.sin(x*.016+row*1.7)*7+vnoise(x/260,row*.7)*18;x===x0?ctx.moveTo(x,yy):ctx.lineTo(x,yy)}ctx.stroke()}
 ctx.restore();
 ctx.drawImage(greenC,cam.x/TILE,cam.y/TILE,vw/TILE,vh/TILE,0,0,vw,vh);
 ctx.save();ctx.translate(-cam.x,-cam.y);
 drawGrass(t);
 const now=performance.now();
 for(const p of prints){const a=1-(now-p.t)/7000;if(a<=0)continue;ell(p.x+(p.side?3:-3),p.y,2.2,1.4,`rgba(120,90,55,${.25*a})`)}
 if(tapFx){const a=1-(now-tapFx.t)/600;if(a>0){ctx.strokeStyle=`rgba(255,255,255,${.7*a})`;ctx.lineWidth=1.5;ctx.beginPath();ctx.ellipse(tapFx.x,tapFx.y,8+(1-a)*10,4+(1-a)*5,0,0,Math.PI*2);ctx.stroke()}else tapFx=null}
 const vis=(x,y)=>x>cam.x-80&&x<cam.x+vw+80&&y>cam.y-80&&y<cam.y+vh+120;
 const items=[];
 for(const d of decoList){const x=d.x*TILE+TILE/2,y=d.y*TILE+TILE/2;if(vis(x,y))items.push([y,()=>drawDecor(d)])}
 for(const s of S.seeds){if(!shown(s))continue;const x=s.x*TILE+TILE/2,y=s.y*TILE+TILE/2;if(vis(x,y))items.push([y+4,()=>drawSeed(s,t)])}
 if(vis(HOUSE2.x,HOUSE2.y))items.push([HOUSE2.y,()=>drawHouse(HOUSE2)]);
 if(vis(HOUSE.x,HOUSE.y)){items.push([HOUSE.y,()=>drawHouse()]);items.push([FIRE.y,drawFireBase]);items.push([GRAN.y+8,()=>drawGranny(t)])}
 for(const tr of TREES)if(vis(tr.x,tr.y))items.push([tr.y,()=>drawTree(tr,t)]);
 for(const b of BUSHES)if(vis(b.x,b.y))items.push([b.y,()=>drawBush(b)]);
 items.push([P.y+10,()=>{if(wateringGirl()){water.anim.setSpout(drawGirlWithCan(ctx,P.x,P.y+11,water.anim.state))}else drawPlayer(t)}]);
 items.sort((a,b)=>a[0]-b[0]).forEach(i=>i[1]());
 ctx.restore();
 ctx.drawImage(stormC,cam.x/TILE,cam.y/TILE,vw/TILE,vh/TILE,0,0,vw,vh);
 ctx.globalAlpha=.55;ctx.drawImage(stormC,cam.x/TILE+Math.sin(t/700)*.35,cam.y/TILE+Math.cos(t/900)*.25,vw/TILE,vh/TILE,0,0,vw,vh);ctx.globalAlpha=1;
 // 砂嵐の向こうの家：嵐が濃いあいだは、砂ぼこりの奥にうっすら見える（嵐が退けば、ふつうの家として見える）
 {const st=stormAt(HOUSE2.x,HOUSE2.y-20);if(st>.05&&HOUSE2.x>cam.x-120&&HOUSE2.x<cam.x+vw+120&&HOUSE2.y>cam.y-60&&HOUSE2.y<cam.y+vh+140){
  ctx.save();ctx.translate(-cam.x,-cam.y);ctx.globalAlpha=.42*st;drawHouse(HOUSE2);ctx.restore()}}
 ctx.lineWidth=1.2;ctx.lineCap='round';
 for(const p of dust){const st=stormAt(p.x+cam.x,p.y+cam.y);if(st<.15)continue;ctx.strokeStyle=`rgba(255,244,225,${.5*st})`;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x-p.len,p.y-p.len*.28);ctx.stroke()}
 const flick=1+.025*Math.sin(t/1100)+.015*Math.sin(t/430);
 if(night>.01){
  dctx.setTransform(dpr,0,0,dpr,0,0);dctx.globalCompositeOperation='source-over';dctx.clearRect(0,0,vw,vh);
  dctx.fillStyle=`rgba(5,7,22,${.93*night})`;dctx.fillRect(0,0,vw,vh);
  dctx.globalCompositeOperation='destination-out';
  // 緑地は夜でもわずかに明るく（花が咲いて緑が広がったのが、暗闇でも分かるように）
  dctx.globalAlpha=.3;dctx.drawImage(greenC,cam.x/TILE,cam.y/TILE,vw/TILE,vh/TILE,0,0,vw,vh);dctx.globalAlpha=1;
  dctx.translate(-cam.x,-cam.y);
  hole(dctx,FIRE.x,FIRE.y-6,175*flick,.95);
  for(const s of S.seeds){if(stageOf(s)!=='flower')continue;const x=s.x*TILE+TILE/2,y=s.y*TILE+TILE/2;if(!vis(x,y))continue;hole(dctx,x,y-2,36,.9)}
  hole(dctx,P.x,P.y,62,.4);
  if(water){const sp=water.anim.seedPx;hole(dctx,sp.x,sp.y-4,40,.55)} // 夜でも、水滴・波紋・芽が見えるように
  for(const l of burstLights())hole(dctx,l.x,l.y,l.r,l.a); // 花が咲く演出は、夜の暗闇を照らす
  ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(dk,0,0);ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.globalCompositeOperation='lighter';ctx.globalAlpha=.08*night;ctx.drawImage(greenC,cam.x/TILE,cam.y/TILE,vw/TILE,vh/TILE,0,0,vw,vh);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
  ctx.save();ctx.translate(-cam.x,-cam.y);ctx.globalCompositeOperation='lighter';
  glow(FIRE.x,FIRE.y-8,150*flick,'255,130,40',.32*night);glow(FIRE.x,FIRE.y-10,55*flick,'255,190,90',.4*night);
  for(const s of S.seeds){if(stageOf(s)!=='flower')continue;const x=s.x*TILE+TILE/2,y=s.y*TILE+TILE/2;if(!vis(x,y))continue;
   const n=Math.min(OFFS.length,thanksOf(s));for(let i=0;i<n;i++){const F=FLOWERS[(s.flower+i*2)%5];glow(x+OFFS[i][0],y+OFFS[i][1]-3,16*bloomScale(s,i,n)*(1+.08*Math.sin(t/700+i)),F.g,.5*night)}}
  for(const f of flies){const a=f.a+t/1000*f.s,x=VC.x+Math.cos(a)*f.r+Math.sin(t/900+f.ph)*12,y=VC.y+Math.sin(a*1.3)*f.r*.6+Math.cos(t/700+f.ph)*10;const b=(.5+.5*Math.sin(t/400+f.ph))*night;
   glow(x,y,9,'200,255,140',.5*b);ell(x,y,1.2,1.2,`rgba(235,255,190,${b})`)}
  ctx.restore();ctx.globalCompositeOperation='source-over'}
 ctx.save();ctx.translate(-cam.x,-cam.y);if(vis(FIRE.x,FIRE.y)){ctx.save();
  // 強い風のあいだ、焚き火の炎が風の強さに合わせてなびく
  if(gust){ctx.translate(FIRE.x,FIRE.y);ctx.transform(1,0,-0.75*gust.I,1,0,0);ctx.translate(-FIRE.x,-FIRE.y)}
  drawFlames(t);ctx.restore()}
 if((S.tutorial||0)===1){const g=S.seeds.find(s=>s.granny);if(g){const ax=(g.x+.5)*TILE,ay=(g.y+.5)*TILE-24+Math.sin(t/300)*4;ctx.fillStyle='rgba(217,130,91,.95)';ctx.beginPath();ctx.moveTo(ax-7,ay-9);ctx.lineTo(ax+7,ay-9);ctx.lineTo(ax,ay+1);ctx.closePath();ctx.fill()}}
 if(!sheetOpen&&Math.hypot(P.x-GRAN.x,P.y-GRAN.y)<230){const bx=GRAN.x+2,by=GRAN.y-40+Math.sin(t/500)*1.5;
  ctx.fillStyle='rgba(255,252,245,.95)';ctx.beginPath();ctx.roundRect(bx-15,by-10,30,18,9);ctx.fill();ctx.beginPath();ctx.moveTo(bx-3,by+7);ctx.lineTo(bx,by+12);ctx.lineTo(bx+3,by+7);ctx.fill();
  for(let i=-1;i<=1;i++)ell(bx+i*7,by-1,1.7,1.7,`rgba(138,117,96,${.45+.55*((Math.floor(t/350)%3)===i+1)})`)}
 ctx.restore();drawFall(t);drawGust(t);drawWaterAir();drawBursts(vis,vw,vh)}
function drawGranny(t){const x=GRAN.x,y=GRAN.y,br=Math.sin(t/900)*.6;
 ell(x,y+11,14,4.5,'rgba(60,50,40,.22)');
 ctx.fillStyle='#8a5e3e';ctx.beginPath();ctx.roundRect(x-11,y+2,22,8,3);ctx.fill();ell(x+11,y+6,2.5,4,'#a87a55');
 ctx.fillStyle='#8c7aa8';ctx.beginPath();ctx.moveTo(x-11,y+7);ctx.quadraticCurveTo(x-11,y-7+br,x-1,y-9+br);ctx.quadraticCurveTo(x+10,y-7+br,x+11,y+7);ctx.closePath();ctx.fill();
 ctx.fillStyle='#d98f7a';ctx.beginPath();ctx.ellipse(x,y-6+br,10,4.2,0,0,Math.PI*2);ctx.fill();ell(x+5,y-1+br,2.4,4,'#d98f7a');
 ell(x+1.5,y-14+br,6.2,6.2,'#f2d4b8');
 ell(x-1.5,y-17.5+br,6.4,4.4,'#ebe7df');ell(x-6,y-19+br,3.2,3.2,'#ebe7df');
 ctx.strokeStyle='#6b5a49';ctx.lineWidth=1;ctx.beginPath();ctx.arc(x+4.5,y-14.5+br,1.3,.2,Math.PI-.2);ctx.stroke();
 ell(x+5,y-12+br,1.5,1,'rgba(240,140,130,.55)')}

/* ---------- sheet ---------- */
let sheetOpen=false;
function openSheet(html,mount){$('#sheetBody').innerHTML=html;$('#sheet').scrollTop=0;$('#sheet').classList.add('on');$('#scrim').classList.add('on');sheetOpen=true;target=null;if(mount)mount($('#sheetBody'))}
function closeSheet(){$('#sheet').classList.remove('on');$('#scrim').classList.remove('on');sheetOpen=false;refreshDot()}
$('#scrim').onclick=closeSheet;
let toastT;function toast(m){const el=$('#toast');el.textContent=m;el.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>el.classList.remove('on'),2600)}
function refreshDot(){$('#dot').style.display=hasNew()?'inline-block':'none'}
function lineLimit(ta,max,counter){const f=()=>{const ls=ta.value.split('\n');if(ls.length>max)ta.value=ls.slice(0,max).join('\n');if(counter)counter.textContent=`${ta.value.length} / ${ta.maxLength}`};
 ta.addEventListener('input',f);ta.addEventListener('keydown',e=>{if(e.key==='Enter'&&ta.value.split('\n').length>=max)e.preventDefault()});f()}
function contactsHTML(){const c=(t,n,d)=>`<div class="ct"><b>${t}</b><a class="num" href="tel:${n.replace(/-/g,'')}">${n}</a>${d}</div>`;
 return `<div class="care contacts">${c('命があぶないとき・けがをしているとき','119','救急')}${c('#いのちSOS','0120-061-338','24時間・無料')}${c('よりそいホットライン','0120-279-338','24時間・無料')}${c('いのちの電話','0120-783-556','毎日16〜21時・無料')}${c('こころの健康相談統一ダイヤル','0570-064-556','住んでいる地域の公的な窓口につながります')}${c('18歳までの人 ── チャイルドライン','0120-99-7777','毎日16〜21時・無料')}
 <a class="lk" href="https://www.mhlw.go.jp/mamorouyokokoro/" target="_blank" rel="noopener">まもろうよ こころ（電話・LINE・チャットの相談先一覧）</a><p class="note">受付時間は変わることがあります。</p></div>`}
function careHTML(){return `<p class="hard" style="font-size:15.5px">つらい気持ちを、ここに書いてくれてありがとう。ひとりで抱えこまずに、信頼できる人や、相談の窓口に話してみてください。</p>${contactsHTML()}`}
function bloom(s){s.bloomAt=Date.now();queueBurst(s);const before=storm.reduce((a,v)=>a+(v>.5),0);rebuildWorld();const after=storm.reduce((a,v)=>a+(v>.5),0);
 setTimeout(()=>toast(after<before?'花のまわりに緑が広がり、嵐が少しやわらいだ':'花のまわりに、緑が広がった'),900)}

/* ---------- 手紙が届いたら、画面の中央にお知らせ（「やさしい言葉が届きました」「種を見てみる」「あとで」） ---------- */
// 自分の種に、ほかの人の手紙が届いたとき（閉じているあいだに届いて、まだ見ていない手紙は、次に開いたとき）。1 通につき 1 回だけ
// シートや水やりの演出、オープニングのあいだは待って、終わってから出す
const NOTICE_KEY='sabaku-letter-notified';
const noticed=new Set((()=>{try{return JSON.parse(localStorage.getItem(NOTICE_KEY)||'[]')}catch(e){return[]}})());
let noticeOpen=false,noticeFor=null,noticeIds=[];
function queueNotice(s){const ids=s.letters.filter(l=>l.from==='other'&&!l.thanked&&l.t>(SEEN[s.id]||0)&&!noticed.has(s.id+'_'+l.id)).map(l=>s.id+'_'+l.id);
 if(!ids.length)return;noticeFor=s;noticeIds.push(...ids)}
function tryNotice(){if(!noticeFor||noticeOpen||zoom||sheetOpen||!ready||openingEl||(water&&water.anim.state.lockInput))return;
 if(!S.seeds.includes(noticeFor)){noticeFor=null;noticeIds=[];return}
 for(const id of noticeIds)noticed.add(id);try{localStorage.setItem(NOTICE_KEY,JSON.stringify([...noticed].slice(-300)))}catch(e){}
 noticeIds=[];noticeOpen=true;target=null;$('#notice').classList.add('on')}
function closeNotice(){noticeOpen=false;$('#notice').classList.remove('on')}
$('#noticeLater').onclick=()=>{noticeFor=null;closeNotice()};
$('#noticeGo').onclick=()=>{const s=noticeFor;noticeFor=null;closeNotice();if(!s||!S.seeds.includes(s))return;goTo(s);setTimeout(()=>openSeed(s),380)};
setInterval(tryNotice,500);

/* ---------- 水やりのあと、種を大きく映して、芽が出るところを見せる（文字なし。本体は src/watering/sprout-zoom.js） ---------- */
// 終わったら自動で閉じる。タップでも閉じる。閉じたあとに、水やりのあとの処理（おばあちゃんの会話など）へ
let zoom=null; // { t0, rnd, after, closing }
function openZoom(){const cv=$('#zoomCv'),size=cv.clientWidth||280,dpr=Math.min(devicePixelRatio||1,3);
 cv.width=Math.round(size*dpr);cv.height=Math.round(size*dpr);
 zoom={t0:performance.now(),rnd:makeSproutZoomSeed(),after:null,closing:false,size,dpr};target=null;pendingOpen=null;
 $('#zoom').classList.add('on');requestAnimationFrame(zoomFrame)}
function zoomFrame(now){if(!zoom)return;const z=zoom,t=(now-z.t0)/1000,c=$('#zoomCv').getContext('2d');
 c.setTransform(z.dpr,0,0,z.dpr,0,0);drawSproutZoom(c,z.size,Math.min(t,SPROUT_ZOOM.close),z.rnd);
 if(t>=SPROUT_ZOOM.close&&!z.closing){z.closing=true;$('#zoom').classList.remove('on')}
 if(t>=SPROUT_ZOOM.total){zoom=null;if(z.after)z.after();return}
 requestAnimationFrame(zoomFrame)}
$('#zoom').onclick=()=>{if(zoom&&!zoom.closing)zoom.t0=performance.now()-SPROUT_ZOOM.close*1000};

/* ---------- 花が咲くときの、光り輝く演出（ありがとうを返したとき／返ってきたとき）。本体は src/bloom/bloom-burst.js ---------- */
// 演出は、シートを閉じていて、その花が画面に入ったときに始める（離れた場所の花は、近づいたときに）
const BURST_KEY='sabaku-bloom-shown';
const burstShown=new Set((()=>{try{return JSON.parse(localStorage.getItem(BURST_KEY)||'[]')}catch(e){return[]}})());
let bursts=[]; // { s: 種, b: BloomBurst }
function queueBurst(s){if(bursts.some(z=>z.s===s))return;
 const x=s.x*TILE+TILE/2+OFFS[0][0],y=s.y*TILE+TILE/2+OFFS[0][1]-3;
 bursts.push({s,b:new BloomBurst(x,y,FLOWERS[s.flower%5].g,{reduced:reduceMotion()})})}
function drawBursts(vis,vw,vh){if(!bursts.length)return;const now=performance.now();
 for(const z of bursts)if(!z.b.started&&!sheetOpen&&vis(z.b.x,z.b.y)){z.b.start(now);z.s.bloomAt=Date.now();
  if(!burstShown.has(z.s.id)){burstShown.add(z.s.id);try{localStorage.setItem(BURST_KEY,JSON.stringify([...burstShown].slice(-200)))}catch(e){}}}
 bursts=bursts.filter(z=>!z.b.done(now)&&S.seeds.includes(z.s));
 ctx.save();ctx.translate(-cam.x,-cam.y);for(const z of bursts)z.b.draw(ctx,now);ctx.restore();
 for(const z of bursts)z.b.drawScreenFlash(ctx,vw,vh,now)}
const burstLights=()=>{const now=performance.now();return bursts.map(z=>z.b.light(now)).filter(Boolean)};

/* ---------- watering: 水やりを保存できたら、女の子がじょうろで種に水をあげる演出 ---------- */
// 演出の本体・タイムラインは src/watering/watering-animation.js、女の子の絵は src/watering/girl-with-can.js
let water=null; // { id: 種の id, anim: WateringAnimation, after: 演出が終わったあとの処理 }
const reduceMotion=()=>{try{return matchMedia('(prefers-reduced-motion: reduce)').matches}catch(e){return false}};
const inputLocked=()=>!!(water&&water.anim.state.lockInput)||noticeOpen||!!zoom;
const wateringGirl=()=>!!(water&&water.anim.running&&water.anim.state.lockInput);
const wateringOf=s=>water&&water.id===s.id&&!water.anim.finished?water.anim.state:null;
function startWatering(s,after){
 const cx=(s.x+.5)*TILE,cy=(s.y+.5)*TILE,[gx,gy]=tileOf(P.x,P.y+10);
 // 立ち位置：種の上下左右のうち、歩けて一番近いマス。4 方向とも塞がっていれば、その場で演出だけ
 const stand=chooseStandTile({x:s.x,y:s.y},{x:gx,y:gy},(x,y)=>!solid((x+.5)*TILE,(y+.5)*TILE+1)&&!seedOn(x,y));
 const from={x:P.x,y:P.y+11},standPx=stand?{x:(stand.x+.5)*TILE,y:(stand.y+.5)*TILE+1}:from;
 // マップの女の子は左右の絵だけなので、上下から近づいたときは種のある側を向く
 const facing=!stand?(cx<P.x?'left':'right'):stand.facing==='up'||stand.facing==='down'?(cx<standPx.x?'left':'right'):stand.facing;
 const anim=new WateringAnimation({tileSize:TILE,seedTile:{x:s.x,y:s.y},seedPx:{x:cx,y:cy+2},fromPx:from,standPx,facing});
 target=null;pendingOpen=null;anim.start();if(reduceMotion())anim.skipToEnd();
 water={id:s.id,anim,after}}
function drawWaterAir(){if(!water)return;ctx.save();ctx.translate(-cam.x,-cam.y);water.anim.drawRipples(ctx);water.anim.drawAirEffects(ctx);ctx.restore()}

/* ---------- plant ---------- */
// 「やさしい言葉で、水をあげる」に添える、ジョウロの絵（注ぎ口から水が 3 滴）
const CAN_ICON='<svg class="canicon" viewBox="0 0 30 22" aria-hidden="true"><path d="M8 7h12l-1.4 12.2a1.6 1.6 0 0 1-1.6 1.4h-6a1.6 1.6 0 0 1-1.6-1.4z" fill="#8fb3c4"/><rect x="7" y="5.6" width="14" height="2.6" rx="1.3" fill="#7aa2b5"/><path d="M10.5 6V4.2a3.5 3.5 0 0 1 7 0V6" fill="none" stroke="#7aa2b5" stroke-width="1.8"/><path d="M19.5 12.5l6-5" stroke="#7aa2b5" stroke-width="2.2" stroke-linecap="round"/><ellipse cx="26.2" cy="6.9" rx="1.9" ry="1.2" transform="rotate(-40 26.2 6.9)" fill="#7aa2b5"/><circle cx="27.4" cy="11" r="1" fill="#a9d3e6"/><circle cx="25.6" cy="13.4" r="1" fill="#a9d3e6"/><circle cx="28.3" cy="14.6" r="1" fill="#a9d3e6"/></svg>';
// 「〇〇の種」の見出しに添える、マップと同じ土と種の絵
const SEED_ICON='<svg class="seedicon" viewBox="-14 -4 28 14" aria-hidden="true"><ellipse cx="0" cy="4" rx="13" ry="5.5" fill="#d8b07c"/><ellipse cx="0" cy="3" rx="11" ry="4" fill="#e2bf8c"/><ellipse cx="0" cy="2" rx="3.2" ry="2.3" fill="#8a6440"/></svg>';
// 芽が出た種の見出しには、マップと同じ芽の絵（土＋茎＋双葉）
const SPROUT_ICON='<svg class="seedicon sprout" viewBox="-14 -14 28 24" aria-hidden="true"><ellipse cx="0" cy="4" rx="13" ry="5.5" fill="#d8b07c"/><ellipse cx="0" cy="3" rx="11" ry="4" fill="#e2bf8c"/><path d="M0 3 L0 -6" stroke="#6f9a5e" stroke-width="1.8" stroke-linecap="round"/><ellipse cx="-4" cy="-7" rx="4.5" ry="2.2" transform="rotate(28.6 -4 -7)" fill="#86b874"/><ellipse cx="4" cy="-8" rx="4.5" ry="2.2" transform="rotate(-28.6 4 -8)" fill="#86b874"/></svg>';
// 花が咲いた種の見出しには、マップと同じ花の絵（茎・葉・その種の花の色）。白い花はシートの地に溶けないよう、花びらに細い縁
function flowerIcon(type){const F=FLOWERS[type%5];let petals='';
 for(let i=0;i<F.n;i++)petals+=`<ellipse cx="0" cy="-4.6" rx="2.8" ry="4.6" transform="rotate(${(i/F.n*360).toFixed(1)})" fill="${F.p}" stroke="#e3d3b8" stroke-width=".5"/>`;
 return `<svg class="seedicon sprout" viewBox="-12 -13 24 24" aria-hidden="true"><path d="M0 10 Q1 4 0 -2" stroke="#6f9a5e" stroke-width="1.8" stroke-linecap="round" fill="none"/><ellipse cx="-3" cy="6" rx="4" ry="1.8" transform="rotate(-34.4 -3 6)" fill="#7fae6b"/><g transform="translate(0 -3)">${petals}<circle r="2.6" fill="${F.c}"/></g></svg>`}
// 見出しの絵：種・芽・花の段階に合わせる（誰かの種・おばあちゃんの種）
const stageIcon=s=>{const st=stageOf(s);return st==='flower'?flowerIcon(s.flower||0):st==='sprout'?SPROUT_ICON:SEED_ICON};
// 種カード：本文だけ。② があるときは、区切りの下に
function seedCard(s){return `<div class="parchment"><p class="hard">${esc(s.h)}</p>${s.f?`<div class="psep"></div><p class="face">${esc(s.f)}</p>`:''}</div>`}
$('#btnPlant').onclick=()=>{if(!ready||inputLocked())return;const pi=plantState();if(!pi.ok)return;plantTalk(pi,{h:'',f:''})};
// 種を蒔く：おばあちゃんとの会話。入力欄は 1 つずつ出す（① → ② → 確認）
function plantTalk(pi,draft){talkSheet(({say,you,ctl,scroll})=>{
 const talk=document.getElementById('talk');
 const ask=(key,rows,max,lines,buttons)=>{
  ctl.innerHTML=`<textarea id="tIn" class="talkin" rows="${rows}" maxlength="${max}" placeholder="${PLANT_PLACEHOLDERS[key]}"></textarea><div class="count" id="cIn"></div>
   <div class="row">${buttons.map(([id,label,cls])=>`<button class="btn ${cls} small" id="${id}">${label}</button>`).join('')}</div>`;
  const ta=ctl.querySelector('#tIn');ta.value=draft[key]||'';lineLimit(ta,lines,ctl.querySelector('#cIn'));
  const go=ctl.querySelector('#pTalk');const chk=()=>go.disabled=!ta.value.trim();ta.addEventListener('input',chk);chk();scroll();return ta};
 const step1=()=>{say(PLANT_TALK.ask);
  const ta=ask('h',2,60,2,[['pTalk',PLANT_BUTTONS.talk,'main']]);
  ctl.querySelector('#pTalk').onclick=()=>{draft.h=ta.value.trim();you(draft.h);ctl.innerHTML='';setTimeout(CRISIS.test(draft.h)?crisis:step2,400)}};
 // ① に危機的な言葉があったら：おばあちゃんの「とても苦しいときは」の話から抜き出して相談先を出し、種は蒔かずに会話を終える
 const crisis=()=>{const H=TALK.help;[H[2],'{CONTACTS}',H[5],H[7]].forEach((l,i)=>setTimeout(()=>say(l),i*350));
  setTimeout(()=>{ctl.innerHTML=`<div class="row"><button class="btn main small" id="pClose">閉じる</button></div>`;ctl.querySelector('#pClose').onclick=closeSheet;scroll()},4*350+200)};
 const step2=()=>{say(PLANT_TALK.how);
  const ta=ask('f',6,240,8,[['pSkip',PLANT_BUTTONS.skip,'ghost'],['pTalk',PLANT_BUTTONS.talk,'main']]);
  ctl.querySelector('#pTalk').onclick=()=>{draft.f=ta.value.trim();you(draft.f);ctl.innerHTML='';setTimeout(step3,400)};
  ctl.querySelector('#pSkip').onclick=()=>{draft.f='';you(PLANT_BUTTONS.skip);ctl.innerHTML='';setTimeout(()=>{say(PLANT_TALK.skipped);setTimeout(step3,700)},400)}};
 const step3=()=>{say(PLANT_TALK.ready);
  const card=document.createElement('div');card.className='preview';card.innerHTML=seedCard({h:draft.h,f:draft.f||null});talk.appendChild(card);
  ctl.innerHTML=`<p class="note">名前はどこにも表示されません。通りがかった人は、この本文だけを読めます。</p>
   <div class="row"><button class="btn ghost small" id="pEdit">${PLANT_BUTTONS.edit}</button><button class="btn main small" id="pPlant">${PLANT_BUTTONS.plant}</button></div>`;scroll();
  ctl.querySelector('#pEdit').onclick=()=>plantTalk(pi,draft);
  ctl.querySelector('#pPlant').onclick=()=>sow(pi,draft)};
 step1()})}
function sow(pi,draft){if(seedOn(pi.tx,pi.ty)){closeSheet();return}
 const h=draft.h,f=draft.f||null,crisis=CRISIS.test(h+(f||''));
 const sd={x:pi.tx,y:pi.ty,h,f,flower:Math.floor(Math.random()*5),hidden:crisis};
 const fx=performance.now();
 const pr=plantSeed(sd),ns={id:pr.id||uid(),...sd,mine:true,t:Date.now(),letters:[],plantedAt:fx+SEED_FALL};S.seeds.push(ns);save();
 if(pr.id)pr.done.then(()=>{watchOwn(ns);if(AI&&!crisis)requestAiLetters(pr.id)});
 const sx=(pi.tx+.5)*TILE,from={x:P.x,y:P.y-14};for(const dx of[-TILE*.75,TILE*.75]){if(!solid(sx+dx,P.y+10)){P.x=sx+dx;break}}
 if(crisis){openSheet(`<div class="kicker">種を預かりました</div>${careHTML()}<p class="note">この種は、ほかの人には見えない場所にそっと置いておきます。（公開版では、管理者が確認してから扱いを決める想定です）</p><div class="row"><button class="btn main small" id="x">閉じる</button></div>`,e=>e.querySelector('#x').onclick=closeSheet);return}
 // 種が手もとからマスへ落ち（0.7 秒）、シートが閉じて約 0.9 秒後に、強い風が綿毛を 5 つの世界へ運んでいく
 closeSheet();fallFx={t0:fx,from,x:sx,y:(pi.ty+.5)*TILE+2};setTimeout(()=>{fallFx=null;startGust(ns)},900)}
const SEED_FALL=700;
let fallFx=null;
function drawFall(t){const w=fallFx;if(!w)return;const k=clamp((t-w.t0)/SEED_FALL,0,1);if(k>=1)return;
 const x=w.from.x+(w.x-w.from.x)*k,y=w.from.y+(w.y-w.from.y)*k*k-Math.sin(k*Math.PI)*10;
 ctx.save();ctx.translate(-cam.x,-cam.y);ell(x,y,3.2,2.3,'#8a6440');ctx.restore()}
/* ---------- gust (種を蒔いたあとの強い風) ---------- */
let gust=null;
const GUST_N=5; // 綿毛の数（他の人の世界へ届く数）
function gustLevel(e){if(e<.9)return 1-Math.pow(1-e/.9,3);if(e<3.8)return 1;if(e<5.2)return 1-(e-3.8)/1.4;return 0}
function startGust(s){const sx=(s.x+.5)*TILE,sy=(s.y+.5)*TILE;
 gust={t0:performance.now(),sx,sy,I:0,said:false,flash:0,
  fl:Array.from({length:GUST_N},(_,i)=>({d:1.0+i*.32+Math.random()*.12,on:false,x:sx,y:sy,vx:0,vy:0,rot:Math.random()*6,wob:Math.random()*6.28,sz:.85+Math.random()*.3})),
  st:Array.from({length:240},()=>({x:Math.random()*vw*1.5-vw*.5,y:Math.random()*(vh+200)-150,v:900+Math.random()*700,len:30+Math.random()*90,w:.8+Math.random()*2.2,dk:Math.random()<.6})),
  cl:Array.from({length:12},()=>({x:Math.random()*vw*1.6-vw*.6,y:Math.random()*(vh+300)-200,r:140+Math.random()*220,v:500+Math.random()*400,a:.25+Math.random()*.3}))}}
// 講習のあとの風：綿毛が画面の左から飛んできて、練習の種のマスに降りる（降りたら onLand、すべて降りて風がおさまったら onDone）
function startGustIn(targets,onLand,onDone){
 gust={mode:'in',t0:performance.now(),sx:0,sy:0,I:0,said:true,flash:0,done:onDone,
  fl:targets.map((g,i)=>({d:1.0+i*.45,on:false,landed:false,tx:(g.x+.5)*TILE,ty:(g.y+.5)*TILE,x0:0,y0:0,x:0,y:0,rot:Math.random()*6,wob:Math.random()*6.28,sz:.85+Math.random()*.3,flash:0,land:()=>onLand(g)})),
  st:Array.from({length:240},()=>({x:Math.random()*vw*1.5-vw*.5,y:Math.random()*(vh+200)-150,v:900+Math.random()*700,len:30+Math.random()*90,w:.8+Math.random()*2.2,dk:Math.random()<.6})),
  cl:Array.from({length:12},()=>({x:Math.random()*vw*1.6-vw*.6,y:Math.random()*(vh+300)-200,r:140+Math.random()*220,v:500+Math.random()*400,a:.25+Math.random()*.3}))}}
function updateGust(dt,now){if(!gust)return;const e=(now-gust.t0)/1000,I=gustLevel(e);gust.I=I;gust.e=e;
 if(!gust.said&&e>.5){gust.said=true;toast(PLANT_TALK.gustStart)}
 for(const p of gust.st){p.x+=p.v*I*dt;p.y+=p.v*.28*I*dt;if(p.x>vw+120||p.y>vh+120){p.x=-120-Math.random()*vw*.5;p.y=Math.random()*(vh+200)-200}}
 for(const c of gust.cl){c.x+=c.v*I*dt;c.y+=c.v*.28*I*dt;if(c.x-c.r>vw||c.y-c.r>vh){c.x=-c.r-Math.random()*vw*.4;c.y=Math.random()*(vh+200)-c.r}}
 cam.x+=(Math.random()-.5)*4*I;cam.y+=(Math.random()-.5)*3*I;
 gust.flash=Math.max(0,gust.flash-dt*2.5);
 if(gust.mode==='in'){let left=0;
  for(const f of gust.fl){f.flash=Math.max(0,f.flash-dt*2);if(f.landed)continue;left++;
   if(!f.on){if(e>f.d){f.on=true;f.x0=cam.x-60;f.y0=f.ty-120-Math.random()*160}else continue}
   const p=clamp((e-f.d)/1.8,0,1),q=1-Math.pow(1-p,2);
   f.x=f.x0+(f.tx-f.x0)*q;f.y=f.y0+(f.ty-f.y0)*q+Math.sin(p*Math.PI*2+f.wob)*18*(1-p);f.rot+=dt*3;
   if(p>=1){f.landed=true;f.flash=1;f.land()}}
  if(e>5.3&&!left){const d=gust.done;gust=null;if(d)d()}
  return}
 let alive=0;
 for(const f of gust.fl){
  if(!f.on){if(e>f.d){f.on=true;f.vx=10;f.vy=-70;gust.flash=1}else{alive++;continue}}
  const W=Math.max(I,.25);
  f.vx+=(W*480-f.vx*.55)*dt;f.vy+=(18+Math.sin(e*3.2+f.wob)*90)*dt;f.vy*=.98;
  f.x+=f.vx*dt;f.y+=f.vy*dt;f.rot+=dt*(2+f.vx/160);
  const sx=f.x-cam.x,sy=f.y-cam.y;if(sx<vw+60&&sx>-60&&sy>-60&&sy<vh+60)alive++}
 if(e>5.3&&!alive){gust=null;toast(PLANT_TALK.gustEnd)}}
function drawFluff(x,y,s,rot,t){
 ctx.save();ctx.translate(x,y);ctx.rotate(Math.sin(rot)*.5);ctx.scale(s,s);
 const g=ctx.createRadialGradient(0,0,0,0,0,22);g.addColorStop(0,`rgba(255,236,180,${.55+.35*night})`);g.addColorStop(1,'rgba(255,236,180,0)');
 ctx.globalCompositeOperation='lighter';ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,22,0,Math.PI*2);ctx.fill();ctx.globalCompositeOperation='source-over';
 ctx.strokeStyle='rgba(255,252,240,.95)';ctx.fillStyle='#fffbea';ctx.lineWidth=.9;ctx.lineCap='round';
 for(let k=0;k<12;k++){const a=k/12*Math.PI*2+rot*.2,r=9+((k%2)?1.5:0),ex=Math.cos(a)*r,ey=Math.sin(a)*r-2;
  ctx.beginPath();ctx.moveTo(0,-2);ctx.lineTo(ex,ey);ctx.stroke();ctx.beginPath();ctx.arc(ex,ey,1.1,0,Math.PI*2);ctx.fill()}
 ctx.strokeStyle='rgba(240,225,190,.9)';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,-2);ctx.lineTo(0,4);ctx.stroke();
 ell(0,5.5,2.2,1.6,'#8a6440');
 ctx.restore()}
function drawGust(t){if(!gust)return;const I=gust.I;
 // 砂漠の奥から吹きつける、茶色い砂まじりの空気
 const dn=1-night*.6;
 ctx.fillStyle=`rgba(168,118,70,${.42*I*dn})`;ctx.fillRect(0,0,vw,vh);
 for(const c of gust.cl){const g=ctx.createRadialGradient(c.x,c.y,0,c.x,c.y,c.r);
  g.addColorStop(0,`rgba(150,100,55,${c.a*I*dn})`);g.addColorStop(.6,`rgba(175,125,75,${c.a*.5*I*dn})`);g.addColorStop(1,'rgba(175,125,75,0)');
  ctx.fillStyle=g;ctx.beginPath();ctx.arc(c.x,c.y,c.r,0,Math.PI*2);ctx.fill()}
 // 風の筋（濃い茶の砂と、明るい砂）
 ctx.lineCap='round';
 for(const p of gust.st){ctx.strokeStyle=p.dk?`rgba(120,80,45,${.55*I*dn})`:`rgba(240,215,175,${(.6-.3*night)*I})`;
  ctx.lineWidth=p.w;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x-p.len,p.y-p.len*.28);ctx.stroke()}
 // 種から光がはじける
 ctx.save();ctx.translate(-cam.x,-cam.y);
 if(gust.flash>0){const g=ctx.createRadialGradient(gust.sx,gust.sy,0,gust.sx,gust.sy,40);g.addColorStop(0,`rgba(255,240,190,${.7*gust.flash})`);g.addColorStop(1,'rgba(255,240,190,0)');
  ctx.globalCompositeOperation='lighter';ctx.fillStyle=g;ctx.beginPath();ctx.arc(gust.sx,gust.sy,40,0,Math.PI*2);ctx.fill();ctx.globalCompositeOperation='source-over'}
 // 綿毛
 for(const f of gust.fl){if(!f.flash)continue;const g=ctx.createRadialGradient(f.tx,f.ty,0,f.tx,f.ty,40);g.addColorStop(0,`rgba(255,240,190,${.7*f.flash})`);g.addColorStop(1,'rgba(255,240,190,0)');
  ctx.globalCompositeOperation='lighter';ctx.fillStyle=g;ctx.beginPath();ctx.arc(f.tx,f.ty,40,0,Math.PI*2);ctx.fill();ctx.globalCompositeOperation='source-over'}
 for(const f of gust.fl){if(!f.on||f.landed)continue;drawFluff(f.x,f.y-6,f.sz,f.rot,t)}
 ctx.restore()}

/* ---------- open seed ---------- */
const stageText={seed:'まだ、水を待っています',sprout:'芽が出ています',flower:'花が咲いています'};
function openSeed(s){if(s.mine)return openMine(s);if(s.granny)return openGrannySeed(s);
 const mine=myLetter(s);
 // 誰かの種：状態は文字で書かず、見出しの絵（種／芽／花）でわかるようにする
 let body=`<div class="kicker seedk">${stageIcon(s)}誰かの種</div>${seedCard(s)}`;
 if(!mine&&(S.tutorial||0)<3){body+=`<p class="note">水やりは、焚き火のそばのおばあちゃんに教わってからにしよう。</p><div class="row"><button class="btn soft small" id="x">閉じる</button></div>`}
 else if(!mine){body+=`<label class="wlabel">${CAN_ICON}やさしい言葉で、水をあげる（10行まで）</label><textarea id="tL" rows="5" maxlength="300" placeholder="アドバイスより、まずは受けとめる言葉を"></textarea><div class="count" id="cL"></div>
  ${s.sample?'':'<p class="note">手紙は、この種を蒔いた人にだけ届きます。ほかの人には見えません。</p>'}
  <div class="row"><button class="btn ghost small" id="x">閉じる</button><button class="btn main small" id="ok" disabled>水をあげる</button></div>`}
 else{body+=`<div class="letter"><div class="from">あなたが届けた手紙</div><div class="txt">${esc(mine.text)}</div></div>
  <p class="state">${mine.thanked?'ありがとうが返ってきて、花がひとつ咲きました。':'花が咲くのを待ちましょう'}</p>${mine.thanked&&s.sample&&AI_REPLY[s.id]?`<div class="letter"><div class="from">${AI_FROM.reply}</div><div class="txt">${esc(AI_REPLY[s.id])}</div></div>`:''}<div class="row"><button class="btn soft small" id="x">閉じる</button></div>`}
 const canRep=FB&&!s.sample&&!s.granny;
 if(canRep)body=body.replace(/(<div class="row">[^]*<\/div>)$/,'<div class="row" style="justify-content:flex-start;margin-top:8px"><button class="btn ghost small" id="rep" style="padding-left:0">この種を知らせる</button></div>$1');
 markSeen(s);
 openSheet(body,el=>{el.querySelector('#x').onclick=closeSheet;
  const rp=el.querySelector('#rep');if(rp)rp.onclick=()=>{if(!rp.dataset.c){rp.dataset.c=1;rp.textContent='本当に知らせる';return}
   reportSeed(s.id);stopWatch(s.id);S.seeds=S.seeds.filter(z=>z!==s);save();rebuildWorld();refreshDot();closeSheet();toast('知らせました。この種は、あなたの世界から見えなくなります')};
  const ta=el.querySelector('#tL');if(!ta)return;
  const ok=el.querySelector('#ok');lineLimit(ta,10,el.querySelector('#cL'));ta.addEventListener('input',()=>ok.disabled=!ta.value.trim());
  // 水やり：先に保存し、保存できたらシートを閉じて演出。保存できなければ演出は出さない（ボタンを押せる状態に戻す）
  ok.onclick=async()=>{if(ok.dataset.busy)return;ok.dataset.busy=1;ok.disabled=true;
   const l={id:getUid()||uid(),from:'me',text:ta.value.trim(),t:Date.now(),thanked:false};
   const saved=s.sample?await saveUser({['sampleLetters.'+s.id]:{text:l.text,t:l.t,thanked:false}}):FB?await writeLetter(s.id,l.text):true;
   if(saved===false){delete ok.dataset.busy;ok.disabled=false;return}
   s.letters.push(l);save();
   if(!s.sample&&FB)watchReceived(s);
   if(s.sample&&AI)requestAiReply(s.id).then(()=>watchReply(s));
   // 運営の種：芽が出るのと同時に花が咲かないよう、水やりの演出が終わってから BLOOM_WAIT のあいだは、ありがとうを返さない
   if(s.sample){thankHold.add(s.id);closeSheet();toast('水をあげました');startWatering(s,()=>setTimeout(()=>{thankHold.delete(s.id);sampleThanks()},BLOOM_WAIT));return}
   closeSheet();toast('水をあげました');startWatering(s)}})}

function openMine(s){
 const letters=s.letters.map(l=>`<div class="letter"><div class="from">${l.from==='me'?'自分から自分への手紙':l.ai?AI_FROM.letter:'誰かからの手紙'}</div><div class="txt">${esc(l.text)}</div>
  <div class="act">${FB&&l.from!=='me'?`<button class="btn ghost small" data-rep="${l.id}" style="margin-right:auto;padding-left:0">この手紙を知らせる</button>`:''}${l.thanked?'ありがとうを返しました':expired(s)?'':`<button class="btn main small" data-thx="${l.id}">ありがとう</button>`}</div></div>`).join('');
 const body=`<div class="kicker seedk">${SEED_ICON}あなたの種</div>${seedCard(s)}
 <p class="state">${s.hidden?'この種は、ほかの人には見えない場所に置いてあります':stageText[stageOf(s)]}</p>
 ${s.letters.length?`<div class="sec">届いた手紙</div>${letters}`:`<p class="empty">まだ水やりされていません。誰かが通りかかるのを、静かに待っています。</p>`}
 <div class="row" style="justify-content:flex-start;margin-top:8px"><button class="btn ghost small" id="pull" style="padding-left:0">種を抜く</button></div>
 <div class="row"><button class="btn soft small" id="x">閉じる</button></div>`;
 markSeen(s);
 openSheet(body,el=>{el.querySelector('#x').onclick=closeSheet;
  el.querySelector('#pull').onclick=()=>confirmPull(s);
  el.querySelectorAll('[data-rep]').forEach(b=>b.onclick=()=>{if(!b.dataset.c){b.dataset.c=1;b.textContent='本当に知らせる';return}
   const w=b.dataset.rep;MUTED[s.id+'_'+w]=true;reportLetter(s.id,w);s.letters=s.letters.filter(z=>z.id!==w);save();rebuildWorld();refreshDot();openMine(s);toast('知らせました。この手紙は、もう表示されません')});
  el.querySelectorAll('[data-thx]').forEach(b=>b.onclick=()=>{const l=s.letters.find(z=>z.id===b.dataset.thx);if(!l)return;l.thanked=true;l.thankedAt=Date.now();save();thankLetter(s.id,l.id);
   b.parentElement.textContent='ありがとうを返しました';if(!s.hidden){bloom(s);setTimeout(closeSheet,500)}});})}

// 種を抜く：確認してから、みんなの世界から消す（やめておくと、自分の種のシートに戻る）
function confirmPull(s){openSheet(`<h2>この種を抜きますか？</h2>
 <p class="empty">ほかの人の砂漠に届いた種も、いっしょに消えます。<br>届いた手紙も、読めなくなります。<br>抜いた種は、もとに戻せません。</p>
 <div class="row"><button class="btn ghost small" id="pNo">やめておく</button><button class="btn main small" id="pYes">抜く</button></div>`,el=>{
  el.querySelector('#pNo').onclick=()=>openMine(s);
  const y=el.querySelector('#pYes');y.onclick=()=>{if(y.dataset.busy)return;y.dataset.busy=1;
   stopWatch(s.id);if(FB)pullSeed(s.id);S.seeds=S.seeds.filter(z=>z!==s);save();rebuildWorld();refreshDot();closeSheet();toast('種を抜きました')}})}

/* ---------- my seeds list ---------- */
function goTo(s){const cx=(s.x+.5)*TILE,cy=(s.y+.5)*TILE;P.x=cx-TILE;P.y=cy-10;if(solid(P.x,P.y+10))P.x=cx+TILE;
 cam.x=clamp(P.x-vw/2,0,WORLD-vw);cam.y=clamp(P.y-vh*.45,0,WORLD-vh);prints.length=0;lastStep={x:P.x,y:P.y};target=null}
$('#btnMine').onclick=()=>{if(!ready||inputLocked())return;
 const mine=S.seeds.filter(s=>s.mine&&shown(s)).sort((a,b)=>b.t-a.t),wat=S.seeds.filter(s=>!s.mine&&myLetter(s)&&shown(s));
 const item=s=>`<button class="list-item" data-go="${s.id}">${s.unread?'<span class="dot" style="margin:0 6px 0 0"></span>':''}${esc(s.h.split('\n')[0])}<div class="s">${s.hidden?'見えない場所に置いてあります':stageText[stageOf(s)]}${s.mine&&s.letters.length?` ・ 手紙 ${s.letters.length}通`:''}${!s.mine&&myLetter(s).thanked?' ・ ありがとうが返ってきました':''}</div></button>`;
 openSheet(`<div class="kicker seedk">${SEED_ICON}わたしの種</div>
 ${mine.length?mine.map(item).join(''):'<p class="empty">まだ種を蒔いていません。<br>村のまわりの緑で、気になったマスを選んで「ここに種を蒔く」を押してみてください。</p>'}
 <div class="sec">水をあげた種</div>${wat.length?wat.map(item).join(''):'<p class="empty">砂漠を歩いて、誰かの種を探してみてください。</p>'}
 <div class="row"><button class="btn soft small" id="x">閉じる</button></div>`,el=>{el.querySelector('#x').onclick=closeSheet;
  el.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{const s=S.seeds.find(z=>z.id===b.dataset.go);if(!s)return;closeSheet();goTo(s);setTimeout(()=>openSeed(s),380)})})};

/* ---------- the grandmother by the fire ---------- */
const TALK={
 world:[
  'ここはね、見わたすかぎりの砂漠なんだ。「生きづらさ」っていう名前の砂漠さ。',
  'ひとりで歩くには、ちょっと広すぎるし、乾きすぎてる。遠くでは砂嵐も吹いていて、その先へは進めないんだよ。',
  'でもね、ここに来た人たちが、自分の生きづらさを「種」にして蒔いてくれる。',
  '通りがかった誰かが、その種にやさしい言葉の手紙で水をあげる。蒔いた人が「ありがとう」を返すと、花が咲くんだ。',
  '花が咲くと、まわりの砂がほんの少しだけ緑になる。その緑に、また別の誰かが種を蒔く。',
  'そうやって、この小さな村から、少しずつ、少しずつ緑が広がってきたんだよ。緑が広がると、嵐もだんだんやわらいでいく。',
  'ひとりでは越えられない砂漠も、みんなで蒔いて、みんなで水をあげれば、ちょっとずつ生きやすい場所になる。わたしはそう信じてるよ。',
  '急がなくていいからね。あんたのペースで歩いておいで。この火は、いつでも燃えてるから。'],
 seed:[
  '種の蒔き方かい。むずかしく考えなくていいんだよ。',
  '種には、書くところがふたつある。ひとつめは「抱えている生きづらさ」。ここは2行までだよ。',
  'いちばん困っていることを、ひとつだけ、短く書くといい。いっぺんにたくさん書くと、読む人もどこに水をあげたらいいか迷っちゃうからね。',
  'たとえば「人と話すとき、言葉が詰まってしまう。」とか、「朝、布団から出られない日が続いている。」くらいで十分さ。',
  'ふたつめは「それに、どう向き合っているか」。こっちは8行まで書ける。',
  'うまくいってることじゃなくていいんだよ。試してみたこと、ちょっと楽になった瞬間、支えになってる人やもの。そういうのを書いてごらん。',
  '「いつ・どんなときに・何をしてみたら・どうだったか」の順に書くと、読む人にもよく伝わるねぇ。',
  'たとえば、「電話の前は、最初のひと言だけメモに書いておく。それだけで、少し落ち着いて話せた日があった。」こんなふうにね。',
  'まだ向き合い方が見つからないなら、「どうしたらいいかわからなくて、ここに書いてみた。」でもいいんだよ。書いてみたこと自体が、ひとつの向き合い方なんだから。',
  'それからね、名前や住んでいる場所、学校や職場の名前みたいに、あんたが誰かわかってしまうことは書かないでおくれ。ほかの誰かを悪く言うことも、書かないでおこうね。',
  'この砂漠は、みんなが安心して歩ける場所にしたいからさ。ここでは、生きづらさと、その向き合い方だけが旅をするんだよ。',
  '種は、緑の上にだけ蒔ける。村のまわりの緑か、花が咲いて広がった緑を探して、その上に立って「ここに種を蒔く」を押してごらん。'],
 water:[
  '水やりはね、種を蒔くのと同じくらい、大事なしごとなんだよ。',
  '誰かの種を見つけたら、まずはゆっくり読んでごらん。この人はどんな気持ちで書いたのかなって、想像しながらね。',
  'それから、いちばん大事なこと。水やりは「アドバイスより、共感」なんだ。',
  '「こうすればいいよ」「もっとこうしたら？」って言いたくなる気持ちも、よくわかる。でもね、苦しいときに正しい答えを渡されると、かえって「わかってもらえなかった」って感じてしまうことがあるんだよ。',
  'だから、まずは受けとめる。「それは、つらかったね」「書いてくれて、ありがとう」。それだけで、乾いた土がじんわり湿るのさ。',
  '向き合い方のところを読んで、いいなと思ったことがあったら、それを伝えてあげるといい。「その工夫、すてきだね」ってね。自分で見つけた力を認めてもらえると、人はまた歩けるんだ。',
  '同じような経験があったら、少しだけ分けてあげてもいい。「わたしも、似たことで苦しかったことがあるよ」。ひとりじゃないってわかるだけで、救われることがあるからねぇ。',
  '反対に、「そんなの大したことないよ」「もっと大変な人もいる」みたいな言葉は、どんなに軽い気持ちでも、相手を傷つけてしまう。「がんばれ」も、もう十分がんばってる人には、重たく聞こえることがあるんだ。',
  '言葉は丁寧に、ゆっくり書いておくれ。送る前にいっぺん読み返して、「これをもらったら、自分はうれしいかな」って考えてみるといい。',
  '短くたっていいんだよ。上手な言葉より、あたたかい言葉のほうが、ずっとよく花を咲かせるからね。',
  'それにね、人にやさしい言葉をかけていると、不思議と自分の心もやわらかくなる。水やりは、あんた自身のためにもなるんだよ。'],
 help:[
  'ひとつ、大事な話をさせておくれ。',
  'この砂漠は、みんなで少しずつ生きやすくしていく場所だけど、すぐに助けが届く場所じゃないんだ。手紙が届くまで、時間がかかることもある。',
  'だからね、「死にたい」「消えてしまいたい」と思うくらい苦しいときや、ひとりでいるのがあぶないと感じるときは、ここに書くより先に、人に直接話してほしいんだ。',
  '身近な信頼できる人でもいいし、相談の窓口でもいい。電話の向こうには、話を聴くことを仕事にしている人たちがいるからね。',
  '{CONTACTS}',
  'けがをしている、命があぶない、っていうときは、迷わず119番だよ。',
  '電話が苦手なら、LINEやチャットで相談できるところもある。「まもろうよ こころ」っていうページにまとまってるから、のぞいてごらん。',
  '助けを求めるのは、弱いことじゃない。生きるための、立派な向き合い方なんだよ。',
  '話せたら、また火にあたりにおいで。待ってるからね。']};
const TOPICS=[['world','この世界のこと'],['seed','種の蒔き方'],['water','水やりのこつ'],['help','とても苦しいときは']];
const TUT={
 intro:[
  'おや、はじめて見る顔だねぇ。よく来たね。まあ、火にあたっていきな。',
  'ここはね、「生きづらさ」っていう名前の砂漠なんだ。ここに来た人は、みんなそれぞれ、自分だけの砂漠を歩いてる。',
  'でもね、ときどき、どこかの誰かが蒔いた種が、風に運ばれてあんたの砂漠にも届くんだよ。',
  'その種にやさしい言葉で水をあげて、蒔いた人が「ありがとう」を返すと、花が咲く。花が咲くと、砂漠が少しずつ緑になっていくんだ。',
  'あんたが種を蒔く前に、まずは水やりを覚えてほしいんだ。',
  'じつはね、わたしも種を蒔いてあるんだよ。ほら、わたしのすぐそばの、左のところさ。',
  '水やりのこつは「アドバイスより、共感」。「こうしたら？」より、「それはさみしいね」「その考え方、すてきだね」って、受けとめる言葉をかけてあげることさ。',
  'うまく書こうとしなくていいからね。わたしの種を読んで、やさしい言葉で水をあげてみておくれ。'],
 practice:['ほら砂風に乗って、種が飛んできたよ。やさしい言葉で水やりしてみておくれ。'],
 remind:['わたしの種は、すぐそばの左のところだよ。','アドバイスより、共感。受けとめる言葉で、水をあげてみておくれ。'],
 reading:['（おばあちゃんが、あなたの言葉をゆっくり読んでいる……）','……ありがとうねぇ。あったかい言葉だった。','こんなふうに言ってもらえると、明日もまた薪をくべようって思えるよ。','じゃあ、わたしからも「ありがとう」を返そうね。'],
 finish:['ほら、咲いたねぇ。まわりの砂も、少し緑になっただろう？','あんたの言葉で、この砂漠がひとつ、生きやすくなったんだよ。','こんどは、あんたの番だ。緑の上に立って、あんたの生きづらさを種にして蒔いてごらん。','あんたの種も、どこかの誰かの砂漠に届いて、きっと誰かが水をあげてくれるからね。','書き方に迷ったら、いつでもわたしに聞きにおいで。']};
function talkSheet(build){openSheet(`<div class="kicker">焚き火のそばのおばあちゃん</div><div class="talk" id="talk"></div><div id="ctl"></div>`,el=>{
 const talk=el.querySelector('#talk'),ctl=el.querySelector('#ctl');
 const scroll=()=>requestAnimationFrame(()=>{const sh=$('#sheet');sh.scrollTo({top:sh.scrollHeight,behavior:'smooth'})});
 const say=txt=>{const d=document.createElement('div');if(txt==='{CONTACTS}')d.innerHTML=contactsHTML();else{d.className='bub';d.textContent=txt}talk.appendChild(d);scroll()};
 const you=txt=>{const d=document.createElement('div');d.className='bub me';d.textContent=txt;talk.appendChild(d)};
 const play=(lines,done)=>{let i=0;const next=()=>{say(lines[i++]);
  if(i<lines.length){ctl.innerHTML=`<div class="row"><button class="btn soft small" id="nx">つぎへ</button></div>`;ctl.querySelector('#nx').onclick=next}
  else{ctl.innerHTML='';setTimeout(done,400)}};next()};
 const button=(label,fn)=>{ctl.innerHTML=`<div class="row"><button class="btn main small" id="bt">${label}</button></div>`;ctl.querySelector('#bt').onclick=fn;scroll()};
 build({say,you,play,button,ctl,scroll})})}
function grannySeed(){return S.seeds.find(s=>s.granny)}
function walkToGrannySeed(){const g=grannySeed();if(!g)return;target={x:(g.x+.5)*TILE+TILE,y:(g.y+.5)*TILE-10};pendingOpen=g.id}
// 初回講習のはじまり：「おばあちゃんの種を見にいく」。自動では歩かず、プレイヤーが自分でおばあちゃんの種を探してタップする
function goGrannySeed(){S.tutorial=1;S.metGranny=true;save();saveUser({tutorial:1,metGranny:true});closeSheet()}
// 講習の締めの会話のあと：風が吹いて、練習の種 3 つが飛んでくる →「ほら風に乗って…」
function finishTutorial(){S.tutorial=3;S.metGranny=true;save();saveUser({tutorial:3,metGranny:true});closeSheet();setTimeout(()=>plantDummies(true),900)}
function grannyThanks(){talkSheet(({play,button})=>play(TUT.reading,()=>button('花を見る',()=>{
 const g=grannySeed(),l=g&&myLetter(g);if(l&&!l.thanked){l.thanked=true;l.thankedAt=Date.now();save()}
 closeSheet();if(g)bloom(g);
 setTimeout(()=>talkSheet(({play,button})=>play(TUT.finish,()=>button('はじめる',finishTutorial))),3200)})))}
function openGrannySeed(s){const mine=myLetter(s),tu=S.tutorial||0;
 let body=`<div class="kicker seedk">${stageIcon(s)}おばあちゃんの種</div>${seedCard(s)}`;
 if(!mine&&tu>=1){body+=`<div class="care" style="font-size:13.5px;line-height:1.95"><b style="font-weight:500">水やりのこつ</b><br>・まずは、気持ちを受けとめる<br>　（「それは、さみしいですね」）<br>・向き合い方の、よいところを伝える<br>　（「その考え方、すてきです」）<br>・アドバイスは、しなくて大丈夫</div>
  <label class="wlabel">${CAN_ICON}やさしい言葉で、水をあげる（10行まで）</label><textarea id="tL" rows="5" maxlength="300" placeholder="たとえば：できることを数えるって、すてきですね。"></textarea><div class="count" id="cL"></div>
  <div class="row"><button class="btn ghost small" id="x">閉じる</button><button class="btn main small" id="ok" disabled>水をあげる</button></div>`}
 else if(!mine){body+=`<p class="note">先に、焚き火のそばのおばあちゃんに話しかけてみよう。</p><div class="row"><button class="btn soft small" id="x">閉じる</button></div>`}
 else{body+=`<div class="letter"><div class="from">あなたがおばあちゃんに届けた手紙</div><div class="txt">${esc(mine.text)}</div></div><p class="state">${mine.thanked?'おばあちゃんから、ありがとうが返ってきました。':'おばあちゃんが、手紙を読んでいます。'}</p><div class="row"><button class="btn soft small" id="x">閉じる</button></div>`}
 openSheet(body,el=>{el.querySelector('#x').onclick=closeSheet;const ta=el.querySelector('#tL');if(!ta)return;
  const ok=el.querySelector('#ok');lineLimit(ta,10,el.querySelector('#cL'));ta.addEventListener('input',()=>ok.disabled=!ta.value.trim());
  ok.onclick=async()=>{if(ok.dataset.busy)return;ok.dataset.busy=1;ok.disabled=true;const text=ta.value.trim();
   if(await saveUser({tutorial:2,grannyLetter:text})===false){delete ok.dataset.busy;ok.disabled=false;return}
   s.letters.push({id:uid(),from:'me',text,t:Date.now(),thanked:false});S.tutorial=2;save();
   // 水やりの演出が終わってから、おばあちゃんが手紙を読む
   closeSheet();toast('水をあげました');startWatering(s,()=>setTimeout(grannyThanks,400))}})}
function openGranny(){target=null;const tu=S.tutorial||0;
 if(tu===0)return talkSheet(({play,button})=>play(TUT.intro,()=>button('おばあちゃんの種を見にいく',goGrannySeed)));
 if(tu===1)return talkSheet(({play,button})=>play(TUT.remind,()=>button('おばあちゃんの種を見にいく',()=>{closeSheet();walkToGrannySeed()})));
 if(tu===2)return talkSheet(({play,button})=>play(TUT.finish,()=>button('はじめる',finishTutorial)));
 talkSheet(({say,you,play,ctl,scroll})=>{
  const menu=()=>{ctl.innerHTML=`<div class="topics">${TOPICS.map(([k,l])=>`<button class="topic" data-k="${k}">${l}</button>`).join('')}<button class="topic bye" data-k="bye">またね</button></div>`;
   ctl.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{const k=b.dataset.k;if(k==='bye'){closeSheet();return}you(b.textContent);play(TALK[k],()=>{say('ほかに、聞きたいことはあるかい？');menu()})});scroll()};
  say('おや、また来てくれたんだねぇ。まあ、火にあたっていきな。');say('何か、聞きたいことはあるかい？');menu()})}

/* ---------- help ---------- */
function openHelp(){openSheet(`<div class="help"><div class="kicker">この世界について</div><h2>砂漠に種を蒔く</h2>
 <p>砂漠のまんなかに、家が一軒だけの小さな村があります。村から先は、どこまでも砂漠。緑から10マス離れると砂嵐が吹いていて、その先へは進めません。種は、緑の上にだけ蒔けます。</p>
 <div class="flow"><div><b>🌰</b>種を蒔く</div><i>›</i><div><b>✉️</b>手紙で<br>水やり</div><i>›</i><div><b>🌱</b>芽が出る</div><i>›</i><div><b>🤲</b>ありがとう</div><i>›</i><div><b>🌸</b>花が咲き<br>緑が広がる</div></div>
 <p>種には、抱えている生きづらさと、それにどう向き合っているかを書きます。誰かの種を見つけたら、やさしい言葉の手紙で水をあげてください。手紙は蒔いた人にだけ届き、名前はどこにも表示されません。</p>
 <p>蒔いた人が「ありがとう」を返すと花が咲き、まわり8マスの砂が緑に変わります。そこにまた種が蒔けるようになります。緑が広がるほど嵐はやわらぎ、世界は少しずつ先へひらけていきます。</p>
 <p>焚き火のそばのおばあちゃんに話しかけると、この世界のことや、種の蒔き方・水やりのこつを教えてくれます。</p>
 <p class="note">砂漠をタップすると歩けます（パソコンでは矢印キーでも）。右上の ☾ で昼と夜を切り替えられます（ふだんは時刻に合わせて変わります）。</p>
 <div class="row"><button class="btn main small" id="x">歩きはじめる</button></div></div>`,el=>{
  el.querySelector('#x').onclick=()=>{const first=(S.tutorial||0)<1;S.introSeen=true;save();saveUser({introSeen:true});closeSheet();if(first)setTimeout(()=>toast('焚き火のそばのおばあちゃんに、話しかけてみよう'),500)}})}

/* ---------- settings ---------- */
// 利用規約などのページ（public/ に置いた下書き）
const LINKS=[['利用規約','/terms.html'],['プライバシーポリシー','/privacy.html'],['お問い合わせ','/contact.html']];
function openSettings(){
 const seg=[['auto','時刻に合わせる'],['day','昼'],['night','夜']].map(([k,t])=>`<button data-sky="${k}"${k===skyMode()?' class="on"':''}>${t}</button>`).join('');
 openSheet(`<div class="settings"><div class="kicker">設定</div><h2>設定</h2>
 <button class="list-item go" id="sHelp">この世界について</button>
 <button class="list-item go" id="sOpening">オープニングをもう一度見る</button>
 ${devTools?`<button class="list-item go" id="sNextDay">次の日にする（開発用・いま +${devDays} 日）</button>`:''}
 <label>昼と夜</label><div class="seg">${seg}</div>
 <div class="gap"></div><button class="list-item go" id="sCare">困ったときの相談先</button>
 <label>データについて</label><p class="data">名前や連絡先は保存しません。種と手紙は、このブラウザに結びついた記録として保存されます。ブラウザのデータを消したり、別の端末で開いたりすると、自分の世界には戻れません。</p>
 <div class="row" style="justify-content:flex-start;margin-top:8px"><button class="btn ghost small" id="rst" style="padding-left:0">すべてのデータを消す</button></div>
 <div class="gap"></div>${LINKS.map(([t,u])=>`<a class="list-item go" href="${u}" target="_blank" rel="noopener">${t}</a>`).join('')}
 <div class="row"><button class="btn main small" id="x">閉じる</button></div></div>`,el=>{
  el.querySelector('#x').onclick=closeSheet;
  el.querySelector('#sHelp').onclick=openHelp;
  const nd=el.querySelector('#sNextDay');if(nd)nd.onclick=()=>{try{localStorage.setItem(DEV_DAYS_KEY,String(devDays+1))}catch(e){}location.reload()};
  el.querySelector('#sOpening').onclick=()=>{location.href=location.pathname+'?opening=1'};
  el.querySelector('#sCare').onclick=openCare;
  el.querySelectorAll('[data-sky]').forEach(b=>b.onclick=()=>{setSky(b.dataset.sky);el.querySelectorAll('[data-sky]').forEach(x=>x.classList.toggle('on',x===b))});
  const r=el.querySelector('#rst');r.onclick=async()=>{if(!r.dataset.c){r.dataset.c=1;r.textContent='本当に消す';return}
   if(r.dataset.busy)return;r.dataset.busy=1;
   // 自分の記録と自分の世界を消し、新しい匿名アカウントで最初から（ほかの人の世界にある種や手紙はそのまま）
   try{await resetAll()}catch(e){console.error('[resetAll]',e)}
   // 新しいアカウントで、オープニングからはじめる（オープニングを見た印と、選んだ関心テーマも消す）
   try{localStorage.removeItem(KEY);localStorage.removeItem(OPEN_KEY);localStorage.removeItem(INTEREST_KEY);localStorage.removeItem(DEV_DAYS_KEY);localStorage.removeItem(BURST_KEY);localStorage.removeItem(NOTICE_KEY)}catch(e){}
   location.reload()}})}
function openCare(){openSheet(`<div class="kicker">困ったときの相談先</div>${contactsHTML()}<div class="row"><button class="btn main small" id="x">閉じる</button></div>`,e=>e.querySelector('#x').onclick=closeSheet)}
$('#btnSet').onclick=()=>{if(ready&&!inputLocked())openSettings()};

/* ---------- loop ---------- */
let last=performance.now();
function frame(ts){const dt=Math.min(.05,(ts-last)/1000);last=ts;update(dt,ts);draw(ts);requestAnimationFrame(frame)}
requestAnimationFrame(frame);refreshDot();

/* ---------- user (Firestore) ---------- */
// 講習の進み具合・説明を見たか・おばあちゃんへの手紙は users/{uid} を正とする
function applyUser(u){if(!u)return;S.tutorial=u.tutorial||0;S.metGranny=!!u.metGranny;S.introSeen=!!u.introSeen;
 U.openingSeen=!!u.openingSeen;U.receivedToday=u.receivedToday||0;U.receivedDate=u.receivedDate||'';U.refillDate=u.refillDate||'';Object.assign(SEEN,u.seen||{});Object.assign(MUTED,u.muted||{});
 if(!USE_SAMPLES&&u.dummies){Object.assign(DUMMIES,u.dummies);const have=new Set(S.seeds.map(s=>s.id));S.seeds.push(...sampleSeeds().filter(s=>!have.has(s.id)))}
 for(const s of S.seeds){if(!s.sample)continue;const l=(u.sampleLetters||{})[s.id];
  if(l)s.letters=[{id:'sample-letter',from:'me',text:l.text,t:l.t,thanked:!!l.thanked}];else s.letters=[]}
 for(const s of S.seeds)if(s.sample&&s.letters.length)watchReply(s);
 const g=grannySeed();if(g)g.letters=u.grannyLetter?[{id:'granny-letter',from:'me',text:u.grannyLetter,t:Date.now(),thanked:S.tutorial>=2}]:[];
 save();rebuildWorld()}
// 自分の世界の種は worlds/{uid}/tiles と seeds を正とする。
// 手紙・ありがとうは、このあと watchers が seeds/{id}/letters から読み込む。
function applyWorld(list){if(!list)return;const prev=new Map(S.seeds.map(s=>[s.id,s]));
 const keep=s=>{const p=prev.get(s.id);return p?{...s,letters:p.letters||[],unread:!!p.unread}:s};
 // 手紙を読み込むまでは、花かどうかわからない（片付けるのは読み込んでから）
 const fromFs=({tile,seed})=>({id:seed.id,x:tile.x,y:tile.y,mine:tile.kind==='own',h:seed.h,f:seed.f,
  t:seed.createdAt?.toMillis?.()||Date.now(),flower:seed.flower||0,letters:[],hidden:seed.status==='hidden'});
 const g=grannySeed();S.seeds=[...sampleSeeds().map(keep),...(g?[g]:[]),...list.map(fromFs)];save();rebuildWorld()}
const U={receivedToday:0,receivedDate:''};
const dayKey=ms=>{const d=new Date(ms);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`};

/* ---------- samples: 見本の種への手紙は、どこにも届かず、翌日にありがとうが返って花が咲く ---------- */
const BLOOM_WAIT=10*1000,thankHold=new Set(); // 水やりの演出が終わってから、花が咲くまで（運営の種）
function sampleThanks(){const t=dayKey(clock());let ch=false;
 for(const s of S.seeds){if(!s.sample||thankHold.has(s.id))continue;const l=myLetter(s);
  if(l&&!l.thanked&&dayKey(l.t)<t){l.thanked=true;l.thankedAt=Date.now();s.unread=true;ch=true;bloom(s);
   saveUser({['sampleLetters.'+s.id+'.thanked']:true})}}
 if(ch){save();refreshDot()}}

/* ---------- delivery: まだ 5 つの世界に届いていない種を、自分の世界に受け取る ---------- */
// 練習の種：講習が終わると、風に乗って全員共通の 3 つ（見本から軽めのもの）が、プレイヤーの近くの空いている緑に飛んでくる
// （自分で蒔く場所は残す）。本物の種が届き始めるのは、このどれかに水やりしてから
const PRACTICE=[1,7,0]; // SAMPLES の番号：朝、布団から出られない／人混みで息が苦しい／言葉が詰まる
function plantDummies(animate){if(USE_SAMPLES||Object.keys(DUMMIES).length)return;
 const free=freeGreenTiles().sort((a,b)=>Math.hypot((a[0]+.5)*TILE-P.x,(a[1]+.5)*TILE-P.y)-Math.hypot((b[0]+.5)*TILE-P.x,(b[1]+.5)*TILE-P.y));
 const n=Math.min(PRACTICE.length,free.length-KEEP_FREE);if(n<=0)return;
 const near=free.slice(0,Math.max(n,8));
 const picks=PRACTICE.slice(0,n).map(i=>{const [x,y]=near.splice(Math.floor(Math.random()*near.length),1)[0];DUMMIES['s'+i]={x,y};return{id:'s'+i,x,y}});
 // 練習の種が届いた日は、補充しない（翌日から）
 U.refillDate=dayKey(clock());saveUser({dummies:{...DUMMIES},refillDate:U.refillDate});
 const add=id=>{if(S.seeds.some(s=>s.id===id))return;S.seeds.push(...sampleSeeds().filter(s=>s.id===id));save();rebuildWorld()};
 if(!animate){picks.forEach(p=>add(p.id));return}
 startGustIn(picks,p=>add(p.id),()=>talkSheet(({play,button})=>play(TUT.practice,()=>button('閉じる',closeSheet))))}
// 本物の種を受け取ってよいか：練習の種のどれかに水やりした（または、もう本物の種が届いている）
const practiceDone=()=>S.seeds.some(s=>s.sample&&myLetter(s))||S.seeds.some(s=>!s.mine&&!s.sample&&!s.granny);
// （本物の種は、この翌日の補充から届く）
function freeGreenTiles(){const out=[];
 for(let y=0;y<N;y++)for(let x=0;x<N;x++){if(green[y*N+x]<.5||inVillage(x,y)||decor[y*N+x]||onDrawing(x,y)||seedOn(x,y))continue;out.push([x,y])}
 return out}
// ほかの人と同時に受け取ろうとすると、ルールで弾かれる（先に書いた人がいる）ので、少し待って読み直す
async function receiveWithRetry(id,x,y,t){
 for(let i=0;i<6;i++){try{return await receiveSeed(id,x,y,t,DAILY_RECEIVE)}
  catch(e){if(!['permission-denied','aborted','failed-precondition'].includes(e.code)||i===5){console.error('[receiveSeed]',e);return null}
   await new Promise(r=>setTimeout(r,150+Math.random()*350*(i+1)))}}
 return null}
let delivering=false;
// 本物の種を、最大 max 個まで受け取る（1 日 3 つまで）。受け取った数を返す
// 1 日の受け取り数は、本当の日付で数える（ルールが、サーバーの時刻より先の日付を受け付けないため。「次の日にする」で進めても、本物の種は本当の 1 日に 3 つまで）
async function receiveReal(max){let got=0;
 {const t=dayKey(Date.now());let n=U.receivedDate===t?U.receivedToday:0;if(n>=DAILY_RECEIVE)return 0;const lim=Math.min(DAILY_RECEIVE,n+max);
  // ほかの人に先を越されることもあるので、候補は多めに取り、足りなければ探しなおす
  for(let round=0;round<3&&n<lim;round++){
  const ids=await findDeliverable(new Set(S.seeds.map(s=>s.id)),(lim-n)*4).catch(e=>{console.error('[findDeliverable]',e);return[]});if(!ids.length)break;
  for(const id of ids){if(n>=lim)break;
   const free=freeGreenTiles();if(free.length<=KEEP_FREE)break; // 自分で蒔く場所を残し、それ以上空いていなければ、次の機会に回す
   const[x,y]=free[Math.floor(Math.random()*free.length)];
   const r=await receiveWithRetry(id,x,y,t);
   if(!r)continue;n=r.count;U.receivedToday=n;U.receivedDate=t;got++;
   if(seedOn(x,y))continue;
   S.seeds.push({id,x,y,mine:false,h:r.seed.h,f:r.seed.f,t:r.seed.createdAt?.toMillis?.()||Date.now(),flower:r.seed.flower||0,letters:[]});save()}}}
 return got}
// 種の状態のもの：まだ自分が水やりしていない、ほかの人の種（本物・練習・運営の種）
const FILL_TARGET=3;
const seedStateCount=()=>S.seeds.filter(s=>!s.mine&&!s.granny&&!s.hidden&&shown(s)&&!myLetter(s)).length;
// 日付が変わったら、種の状態のものが 3 つになるまで補充する：まず本物の種（1 日 3 つまで）、足りなければ運営が用意した種
// （講習が終わり、練習の種のどれかに水やりしてから。補充した日は users.refillDate に記録して、その日はもう補充しない）
async function receiveSeeds(){if(delivering||!ready||(S.tutorial||0)<3||!practiceDone())return;
 const today=dayKey(clock());if(U.refillDate===today)return;delivering=true;
 try{let need=FILL_TARGET-seedStateCount();
  if(need>0&&FB){need-=await receiveReal(need).catch(e=>{console.error('[receiveReal]',e);return 0});
   // ほかの人と取り合いになったり、通信に失敗したりして、まだ届けられる本物の種が残っているなら、今日の補充はまだ終えない（少しして、もう一度）
   const n=U.receivedDate===dayKey(Date.now())?U.receivedToday:0;
   if(need>0&&n<DAILY_RECEIVE){const left=await findDeliverable(new Set(S.seeds.map(s=>s.id)),1).catch(()=>null);
    if(left===null||left.length){refillRetry=Math.min(6,refillRetry+1);if(refillRetry<6){setTimeout(receiveSeeds,3000+Math.random()*4000);return}}}}
  if(need>0)addFillers(need);
  refillRetry=0;U.refillDate=today;saveUser({refillDate:today})}
 finally{delivering=false}}
let refillRetry=0;
// 運営が用意した種（見本の文章のうち、まだ使っていないもの）を、空いている緑のマスに置く。手紙はどこにも届かず、翌日にありがとうが返る
function addFillers(n){if(USE_SAMPLES)return;
 const pool=SAMPLES.map((_,i)=>i).filter(i=>!DUMMIES['s'+i]).sort(()=>Math.random()-.5);
 const free=freeGreenTiles();let added=0;
 for(const i of pool){if(added>=n||free.length<=KEEP_FREE)break;const [x,y]=free.splice(Math.floor(Math.random()*free.length),1)[0];DUMMIES['s'+i]={x,y};added++}
 if(!added)return;
 saveUser({dummies:{...DUMMIES}});
 const have=new Set(S.seeds.map(s=>s.id));S.seeds.push(...sampleSeeds().filter(s=>!have.has(s.id)));save();rebuildWorld()}

/* ---------- letters & thanks: 手紙が届く・ありがとうが返る ---------- */
// 未読：自分の種に、ほかの人（自分以外）から手紙が届いた／自分の手紙に、ありがとうが返ってきた
function lastEvent(s){if(s.mine)return Math.max(0,...s.letters.filter(l=>l.from!=='me').map(l=>l.t));
 const l=myLetter(s);return l&&l.thanked?(l.thankedAt||1):0}
function markSeen(s){if(s.unread){s.unread=false;save()}
 if(!FB||s.sample||s.granny)return;const e=lastEvent(s);if(e>(SEEN[s.id]||0)){SEEN[s.id]=e;saveUser({['seen.'+s.id]:e})}}
const watchers=new Map();
let rebuildT=0;function rebuildSoon(){clearTimeout(rebuildT);rebuildT=setTimeout(()=>{prune();rebuildWorld();save();refreshDot()},60)}
function stopWatch(id){const f=watchers.get(id);if(f){f();watchers.delete(id)}}
// 1 週間たって、花にならなかった種と芽を、自分の世界から片付ける（マスが空く）
function prune(){const gone=S.seeds.filter(s=>expired(s)&&s.loaded&&stageOf(s)!=='flower');if(!gone.length)return false;
 for(const s of gone)stopWatch(s.id);S.seeds=S.seeds.filter(s=>!gone.includes(s));save();rebuildWorld();refreshDot();return true}
// 自分の種：届いた手紙をずっと見張る（蒔いた人だけが読める）
function watchOwn(s){if(!FB||watchers.has(s.id))return;
 watchers.set(s.id,watchLetters(s.id,ls=>{const me=getUid();s.loaded=true;
  s.letters=ls.filter(l=>!MUTED[s.id+'_'+l.id]).sort((a,b)=>a.t-b.t).map(l=>({id:l.id,from:l.writerUid===me?'me':'other',text:l.text,t:l.t,thanked:l.thanked,thankedAt:l.thankedAt,ai:l.ai}));
  s.unread=lastEvent(s)>(SEEN[s.id]||0);queueNotice(s);rebuildSoon()}))}
// 届いた種：自分が書いた手紙に、ありがとうが返ってくるまで見張る（返ったら取り消せないので、そこで終わり）
function watchReceived(s){if(!FB||watchers.has(s.id))return;
 watchers.set(s.id,watchMyLetter(s.id,(l,first)=>{s.loaded=true;
  if(!l){if(first)stopWatch(s.id);rebuildSoon();return}
  const was=!!myLetter(s)?.thanked;
  s.letters=[{id:l.id,from:'me',text:l.text,t:l.t,thanked:l.thanked,thankedAt:l.thankedAt}];
  s.unread=lastEvent(s)>(SEEN[s.id]||0);
  if(l.thanked)stopWatch(s.id);
  if(l.thanked&&!was&&!first){bloom(s);save();refreshDot()}
  // 閉じているあいだに返ってきたありがとう：次に開いたとき、まだ演出を見ていなければ（3 日以内のもの）
  else if(l.thanked&&first&&!burstShown.has(s.id)&&Date.now()-(l.thankedAt||0)<3*86400000){bloom(s);save();refreshDot()}
  else rebuildSoon()}))}
/* ---------- AI（デモ版）：まだ利用者が少ないので、AI が手紙とひと言を書く（VITE_USE_AI=true のとき。本体は api/） ---------- */
// 自分の種：蒔いた直後に、AI が 1〜2 通の手紙を書く（ほかの手紙と同じく、ありがとうを返すと花が咲く）
// 運営の種：手紙を書くと、AI がひと言を返す。見せるのは、ありがとうが返ってきてから（翌日）
const AI_FROM={letter:'誰かからの手紙（AIによるデモ）',reply:'ひと言（AIによるデモ）'};
const AI_REPLY={}; // 運営の種の id → AI のひと言
const replyWatch=new Set();
function watchReply(s){if(!AI||replyWatch.has(s.id))return;replyWatch.add(s.id);watchAiReply(s.id,t=>{if(t)AI_REPLY[s.id]=t;else delete AI_REPLY[s.id]})}
function startWatchers(){for(const s of S.seeds){if(s.sample||s.granny)continue;s.mine?watchOwn(s):watchReceived(s)}}

/* ---------- opening: 初回だけ、オープニング → おばあちゃんの到着のことば → 初回講習 ---------- */
function runOpening(){let chose=false;
 startOpening(openingEl,{
  onChoice:v=>{chose=true;try{localStorage.setItem(INTEREST_KEY,v)}catch(e){}saveUser({interest:v})},
  onLanding:()=>{sessionNight=true;night=1},
  onLanded:c=>{openingEl=null;try{localStorage.setItem(OPEN_KEY,'1')}catch(e){}
   S.introSeen=true;save();saveUser({openingSeen:true,introSeen:true,...(chose?{}:{interest:null})});U.openingSeen=true;
   // 講習前：到着のことば → 水やりの説明 → おばあちゃんの種へ。講習を始めている人（もう一度見る）：到着のことばだけ
   if((S.tutorial||0)===0)talkSheet(({play,button})=>play(grandmaLines(c),()=>button('おばあちゃんの種を見にいく',goGrannySeed)));
   else talkSheet(({play,button})=>play(arrivalLines(c),()=>button('はじめる',closeSheet)))}})}

initUser().then(async u=>{if(u)applyWorld(await loadMyWorld());applyUser(u);startWatchers();if(u&&(S.tutorial||0)>=3)plantDummies(false)}).catch(e=>console.error('[initUser]',e)).finally(()=>{ready=true;sampleThanks();refreshDot();
 // はじめての人（講習を始めておらず、オープニングも見ていない）にだけ、オープニングを出す
 if(openingEl&&(forceOpening||(!S.metGranny&&(S.tutorial||0)===0&&!U.openingSeen))){runOpening();receiveSeeds();setInterval(receiveSeeds,DELIVERY_INTERVAL);setInterval(()=>{sampleThanks();prune()},60*1000);return}
 if(openingEl){openingEl.remove();openingEl=null}
 try{localStorage.setItem(OPEN_KEY,'1')}catch(e){}
 if(!S.introSeen)setTimeout(openHelp,400);
 receiveSeeds();setInterval(receiveSeeds,DELIVERY_INTERVAL);setInterval(()=>{sampleThanks();prune()},60*1000)});
})();
