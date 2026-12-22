export type BlueprintTemplate =
  | 'dodge'
  | 'tap'
  | 'snake'
  | 'flappy'
  | 'brick'
  | 'memory'
  | 'calculator'
  | 'timer';

export interface GameBlueprint {
  template: BlueprintTemplate;
  title: string;
  accent: string;
  accent2: string;
  bg: string;
  speed: number;
  difficulty: number;
  reply: string;
}

const SAFE_HEX_RE = /^#[0-9a-fA-F]{6}$/;

function safeHex(val: unknown, fallback: string): string {
  return typeof val === 'string' && SAFE_HEX_RE.test(val.trim()) ? val.trim() : fallback;
}

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  const num = Number(n);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function escHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function normalizeBlueprint(raw: Record<string, unknown>, lang: 'fa' | 'en'): GameBlueprint {
  const valid: BlueprintTemplate[] = [
    'dodge',
    'tap',
    'snake',
    'flappy',
    'brick',
    'memory',
    'calculator',
    'timer',
  ];
  const tplRaw = String(raw.template ?? '').toLowerCase().trim();
  const template: BlueprintTemplate = valid.includes(tplRaw as BlueprintTemplate)
    ? (tplRaw as BlueprintTemplate)
    : 'dodge';

  const defaultTitles: Record<BlueprintTemplate, string> =
    lang === 'fa'
      ? {
          dodge: 'فرار شهابی',
          tap: 'واکنش نوری',
          snake: 'مار شبانه',
          flappy: 'پرواز شفق',
          brick: 'آجرشکن نئون',
          memory: 'حافظه رنگی',
          calculator: 'ماشین‌حساب جرقه',
          timer: 'تایمر تمرکز',
        }
      : {
          dodge: 'Meteor Dodge',
          tap: 'Pulse Tap',
          snake: 'Night Snake',
          flappy: 'Aurora Flap',
          brick: 'Neon Breaker',
          memory: 'Color Memory',
          calculator: 'Spark Calc',
          timer: 'Focus Timer',
        };

  const title =
    typeof raw.title === 'string' && raw.title.trim().length >= 2 && raw.title.trim().length <= 36
      ? raw.title.trim()
      : defaultTitles[template];

  const reply =
    typeof raw.reply === 'string' && raw.reply.trim().length >= 4
      ? raw.reply.trim().slice(0, 220)
      : lang === 'fa'
        ? `«${title}» آماده شد! روی کارت پیش‌نمایش پایین بزن تا بازی کنی.`
        : `"${title}" is ready! Tap the preview card below to play.`;

  return {
    template,
    title,
    accent: safeHex(raw.accent, '#38bdf8'),
    accent2: safeHex(raw.accent2, '#a78bfa'),
    bg: safeHex(raw.bg, '#09090f'),
    speed: clamp(raw.speed, 0.7, 1.8, 1),
    difficulty: clamp(raw.difficulty, 0.7, 1.8, 1),
    reply,
  };
}

export function getBlueprintCategory(tpl: BlueprintTemplate): 'آرکید' | 'پازل' | 'رفلکس' {
  if (tpl === 'memory' || tpl === 'calculator' || tpl === 'timer') return 'پازل';
  if (tpl === 'tap' || tpl === 'dodge') return 'رفلکس';
  return 'آرکید';
}

function baseStyle(bg: string, accent: string, accent2: string): string {
  return `*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;user-select:none}
html,body{margin:0;padding:0;width:100vw;height:100vh;overflow:hidden;background:${bg};color:#f8fafc;font-family:system-ui,-apple-system,sans-serif;touch-action:none}
canvas{display:block;width:100%;height:100%}
.hud{position:fixed;top:14px;inset-inline:14px;display:flex;justify-content:space-between;align-items:center;pointer-events:none;z-index:5}
.pill{background:rgba(20,20,30,.72);border:1px solid rgba(255,255,255,.14);border-radius:999px;padding:7px 14px;font-size:13px;font-weight:700;backdrop-filter:blur(6px)}
.pill span{color:${accent};font-variant-numeric:tabular-nums}
.overlay{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:rgba(5,5,10,.72);z-index:10;text-align:center;padding:24px}
.overlay.hidden{display:none}
.title{font-size:26px;font-weight:900;letter-spacing:-.02em}
.sub{font-size:13px;color:rgba(255,255,255,.72);max-width:260px;line-height:1.6}
.btn{border:0;border-radius:999px;padding:13px 30px;font-size:15px;font-weight:800;color:#09090f;background:linear-gradient(135deg,${accent},${accent2});cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.35)}
.btn:active{transform:scale(.95)}`;
}

function renderDodge(bp: GameBlueprint): string {
  const t = escHtml(bp.title);
  return `<!doctype html><html dir="rtl" lang="fa"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>${t}</title><style>${baseStyle(bp.bg, bp.accent, bp.accent2)}</style></head><body>
<div class="hud"><div class="pill">امتیاز: <span id="sc">0</span></div><div class="pill">رکورد: <span id="bs">0</span></div></div>
<canvas id="c"></canvas>
<div id="ov" class="overlay"><div class="title">${t}</div><div id="msg" class="sub">انگشتت را چپ و راست بکش تا از شهاب‌ها فرار کنی و ستاره بگیری!</div><button id="go" class="btn">شروع بازی</button></div>
<script>
const c=document.getElementById('c'),x=c.getContext('2d'),scEl=document.getElementById('sc'),bsEl=document.getElementById('bs'),ov=document.getElementById('ov'),msg=document.getElementById('msg'),go=document.getElementById('go');
const KEY='jrq_dodge_best',SPD=${bp.speed},DIF=${bp.difficulty},A='${bp.accent}',A2='${bp.accent2}';
const gb=()=>{try{return +localStorage.getItem(KEY)||0}catch{return 0}},sb=v=>{try{localStorage.setItem(KEY,v)}catch{}};
let W=0,H=0,dpr=1,run=false,sc=0,best=gb(),px=0,tx=0,obs=[],stars=[],parts=[],tSpawn=0,tStar=0,last=0;
bsEl.textContent=best;
function resize(){dpr=Math.min(devicePixelRatio||1,2);W=innerWidth;H=innerHeight;c.width=W*dpr;c.height=H*dpr;x.setTransform(dpr,0,0,dpr,0,0);if(!px){px=W/2;tx=W/2;}}
addEventListener('resize',resize);resize();
function move(e){tx=Math.max(26,Math.min(W-26,e.clientX));}
c.addEventListener('pointerdown',move);c.addEventListener('pointermove',e=>{if(e.buttons||e.pointerType==='touch')move(e);});
function burst(bx,by,col){for(let i=0;i<10;i++){const a=Math.random()*6.28,v=60+Math.random()*140;parts.push({x:bx,y:by,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:.45,col});}}
function start(){sc=0;obs=[];stars=[];parts=[];tSpawn=0;tStar=0;px=W/2;tx=W/2;scEl.textContent=0;run=true;ov.classList.add('hidden');last=performance.now();}
function over(){run=false;if(sc>best){best=sc;sb(best);bsEl.textContent=best;}msg.textContent='امتیاز این دست: '+sc;go.textContent='بازی دوباره';ov.classList.remove('hidden');}
go.addEventListener('click',start);
function loop(now){
  requestAnimationFrame(loop);
  const dt=Math.min((now-last)/1000,.05)||.016;last=now;
  x.fillStyle='${bp.bg}';x.fillRect(0,0,W,H);
  // subtle grid
  x.strokeStyle='rgba(255,255,255,0.035)';x.lineWidth=1;
  for(let gx=0;gx<W;gx+=44){x.beginPath();x.moveTo(gx,0);x.lineTo(gx,H);x.stroke();}
  if(run){
    px+=(tx-px)*Math.min(1,dt*14);
    const ramp=1+sc*0.012*DIF;
    tSpawn-=dt;if(tSpawn<=0){const r=14+Math.random()*16;obs.push({x:r+Math.random()*(W-r*2),y:-r-10,r,v:(210+Math.random()*110)*SPD*ramp});tSpawn=Math.max(.26,.72/ramp);}
    tStar-=dt;if(tStar<=0){stars.push({x:24+Math.random()*(W-48),y:-18,r:10,v:170*SPD});tStar=1.1;}
    const py=H-96;
    for(let i=obs.length-1;i>=0;i--){const o=obs[i];o.y+=o.v*dt;if(Math.hypot(o.x-px,o.y-py)<o.r+16){burst(px,py,'#fb7185');over();break;}if(o.y>H+40){obs.splice(i,1);sc++;scEl.textContent=sc;}}
    for(let i=stars.length-1;i>=0;i--){const s=stars[i];s.y+=s.v*dt;if(Math.hypot(s.x-px,s.y-py)<28){sc+=5;scEl.textContent=sc;burst(s.x,s.y,A);stars.splice(i,1);}else if(s.y>H+30)stars.splice(i,1);}
  }
  const py=H-96;
  // player glow ship
  x.save();x.translate(px,py);x.fillStyle=A;x.beginPath();x.moveTo(0,-20);x.lineTo(16,14);x.lineTo(0,8);x.lineTo(-16,14);x.closePath();x.fill();
  x.fillStyle='#fff';x.beginPath();x.arc(0,-2,4,0,6.28);x.fill();x.restore();
  for(const o of obs){x.fillStyle='#fb7185';x.beginPath();x.arc(o.x,o.y,o.r,0,6.28);x.fill();x.fillStyle='rgba(255,255,255,.35)';x.beginPath();x.arc(o.x-o.r*.3,o.y-o.r*.3,o.r*.28,0,6.28);x.fill();}
  for(const s of stars){x.fillStyle=A2;x.beginPath();x.arc(s.x,s.y,s.r,0,6.28);x.fill();x.fillStyle='#fff';x.beginPath();x.arc(s.x,s.y,4,0,6.28);x.fill();}
  for(let i=parts.length-1;i>=0;i--){const p=parts[i];p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;if(p.life<=0)parts.splice(i,1);else{x.globalAlpha=p.life/.45;x.fillStyle=p.col;x.beginPath();x.arc(p.x,p.y,3.5,0,6.28);x.fill();x.globalAlpha=1;}}
}
requestAnimationFrame(loop);
</script></body></html>`;
}

function renderTap(bp: GameBlueprint): string {
  const t = escHtml(bp.title);
  return `<!doctype html><html dir="rtl" lang="fa"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>${t}</title><style>${baseStyle(bp.bg, bp.accent, bp.accent2)}</style></head><body>
<div class="hud"><div class="pill">امتیاز: <span id="sc">0</span></div><div class="pill">زمان: <span id="tm">30</span></div></div>
<canvas id="c"></canvas>
<div id="ov" class="overlay"><div class="title">${t}</div><div id="msg" class="sub">دایره‌های درخشان را قبل از ناپدید شدن لمس کن و کمبو بساز!</div><button id="go" class="btn">شروع</button></div>
<script>
const c=document.getElementById('c'),x=c.getContext('2d'),scEl=document.getElementById('sc'),tmEl=document.getElementById('tm'),ov=document.getElementById('ov'),msg=document.getElementById('msg'),go=document.getElementById('go');
const A='${bp.accent}',A2='${bp.accent2}',SPD=${bp.speed};
let W=0,H=0,dpr=1,run=false,sc=0,timeLeft=30,targs=[],parts=[],last=0,spawn=0,combo=0;
function resize(){dpr=Math.min(devicePixelRatio||1,2);W=innerWidth;H=innerHeight;c.width=W*dpr;c.height=H*dpr;x.setTransform(dpr,0,0,dpr,0,0);}
addEventListener('resize',resize);resize();
function addT(){const r=26+Math.random()*14;targs.push({x:r+20+Math.random()*(W-r*2-40),y:r+82+Math.random()*(H-r*2-150),r,life:1.7/SPD,max:1.7/SPD,col:Math.random()>.35?A:A2});}
c.addEventListener('pointerdown',e=>{if(!run)return;let hit=false;for(let i=targs.length-1;i>=0;i--){const o=targs[i];if(Math.hypot(e.clientX-o.x,e.clientY-o.y)<=o.r+14){hit=true;combo++;sc+=o.col===A2?2+Math.min(combo,5):1;scEl.textContent=sc;for(let k=0;k<8;k++){const a=Math.random()*6.28,v=70+Math.random()*120;parts.push({x:o.x,y:o.y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,life:.38,col:o.col});}targs.splice(i,1);addT();break;}}if(!hit)combo=0;});
function start(){sc=0;combo=0;timeLeft=30;targs=[];parts=[];spawn=0;scEl.textContent=0;tmEl.textContent=30;run=true;ov.classList.add('hidden');addT();last=performance.now();}
go.addEventListener('click',start);
function loop(now){
  requestAnimationFrame(loop);
  const dt=Math.min((now-last)/1000,.05)||.016;last=now;
  x.fillStyle='${bp.bg}';x.fillRect(0,0,W,H);
  if(run){
    timeLeft-=dt;tmEl.textContent=Math.max(0,Math.ceil(timeLeft));
    if(timeLeft<=0){run=false;let prev=0;try{prev=+localStorage.getItem('jrq_tap_best')||0}catch{}const best=Math.max(prev,sc);try{localStorage.setItem('jrq_tap_best',best)}catch{}msg.textContent='امتیاز: '+sc+' · رکورد: '+best;go.textContent='دوباره';ov.classList.remove('hidden');}
    spawn-=dt;if(spawn<=0&&targs.length<4){addT();spawn=.75/SPD;}
    for(let i=targs.length-1;i>=0;i--){const o=targs[i];o.life-=dt;if(o.life<=0){targs.splice(i,1);combo=0;}}
  }
  for(const o of targs){const p=Math.max(0,o.life/o.max);x.strokeStyle=o.col;x.lineWidth=3;x.globalAlpha=.45;x.beginPath();x.arc(o.x,o.y,o.r*(1.22-.22*p),0,6.28*p);x.stroke();x.globalAlpha=1;x.fillStyle=o.col;x.beginPath();x.arc(o.x,o.y,o.r*.82*Math.max(.35,p),0,6.28);x.fill();}
  for(let i=parts.length-1;i>=0;i--){const p=parts[i];p.life-=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;if(p.life<=0)parts.splice(i,1);else{x.globalAlpha=p.life/.38;x.fillStyle=p.col;x.beginPath();x.arc(p.x,p.y,3.5,0,6.28);x.fill();x.globalAlpha=1;}}
}
requestAnimationFrame(loop);
</script></body></html>`;
}

function renderSnake(bp: GameBlueprint): string {
  const t = escHtml(bp.title);
  return `<!doctype html><html dir="rtl" lang="fa"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>${t}</title><style>${baseStyle(bp.bg, bp.accent, bp.accent2)}
.wrap{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:64px 16px 140px}
#board{width:min(88vw,340px);aspect-ratio:1;border-radius:20px;border:1px solid rgba(255,255,255,.14);background:#0f111a}
.pad{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);display:grid;grid-template-columns:repeat(3,56px);grid-template-rows:repeat(2,50px);gap:8px;z-index:6}
.pad button{border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#fff;border-radius:14px;font-size:20px;font-weight:800;cursor:pointer}
.pad button:active{background:${bp.accent};color:#09090f}</style></head><body>
<div class="hud"><div class="pill">امتیاز: <span id="sc">0</span></div><div class="pill">رکورد: <span id="bs">0</span></div></div>
<div class="wrap"><canvas id="board" width="320" height="320"></canvas></div>
<div class="pad"><div></div><button data-d="0,-1">▲</button><div></div><button data-d="-1,0">◀</button><button data-d="0,1">▼</button><button data-d="1,0">▶</button></div>
<div id="ov" class="overlay"><div class="title">${t}</div><div id="msg" class="sub">با دکمه‌های پایین یا سوایپ جهت مار را عوض کن.</div><button id="go" class="btn">شروع</button></div>
<script>
const c=document.getElementById('board'),x=c.getContext('2d'),scEl=document.getElementById('sc'),bsEl=document.getElementById('bs'),ov=document.getElementById('ov'),msg=document.getElementById('msg'),go=document.getElementById('go');
const N=16,S=c.width/N,A='${bp.accent}',A2='${bp.accent2}',KEY='jrq_snake_best';
const gb=()=>{try{return +localStorage.getItem(KEY)||0}catch{return 0}},sb=v=>{try{localStorage.setItem(KEY,v)}catch{}};
let snake=[],dir={x:1,y:0},next={x:1,y:0},food={x:8,y:8},sc=0,best=gb(),run=false,timer=0,last=0,sx=0,sy=0;
bsEl.textContent=best;
function spawnFood(){do{food={x:Math.floor(Math.random()*N),y:Math.floor(Math.random()*N)};}while(snake.some(p=>p.x===food.x&&p.y===food.y));}
function setDir(dx,dy){if(dx===-dir.x&&dy===-dir.y)return;next={x:dx,y:dy};}
document.querySelectorAll('.pad button').forEach(b=>b.addEventListener('pointerdown',e=>{e.preventDefault();const[dx,dy]=b.dataset.d.split(',').map(Number);setDir(dx,dy);}));
addEventListener('pointerdown',e=>{sx=e.clientX;sy=e.clientY;});
addEventListener('pointerup',e=>{const dx=e.clientX-sx,dy=e.clientY-sy;if(Math.hypot(dx,dy)<28)return;if(Math.abs(dx)>Math.abs(dy))setDir(dx>0?1:-1,0);else setDir(0,dy>0?1:-1);});
function start(){snake=[{x:8,y:8},{x:7,y:8},{x:6,y:8}];dir={x:1,y:0};next={x:1,y:0};sc=0;scEl.textContent=0;spawnFood();run=true;ov.classList.add('hidden');last=performance.now();}
go.addEventListener('click',start);
function step(){dir=next;const h={x:(snake[0].x+dir.x+N)%N,y:(snake[0].y+dir.y+N)%N};if(snake.some(p=>p.x===h.x&&p.y===h.y)){run=false;if(sc>best){best=sc;sb(best);bsEl.textContent=best;}msg.textContent='امتیاز: '+sc;go.textContent='دوباره';ov.classList.remove('hidden');return;}snake.unshift(h);if(h.x===food.x&&h.y===food.y){sc+=10;scEl.textContent=sc;spawnFood();}else snake.pop();}
function loop(now){requestAnimationFrame(loop);const dt=Math.min((now-last)/1000,.05)||.016;last=now;if(run){timer+=dt;const spd=Math.max(.085,(.16/${bp.speed})-sc*.0006);if(timer>=spd){timer=0;step();}}x.fillStyle='#0f111a';x.fillRect(0,0,c.width,c.height);x.fillStyle=A2;x.beginPath();x.arc(food.x*S+S/2,food.y*S+S/2,S*.38,0,6.28);x.fill();snake.forEach((p,i)=>{x.fillStyle=i===0?'#fff':A;x.beginPath();x.roundRect(p.x*S+2,p.y*S+2,S-4,S-4,5);x.fill();});}
requestAnimationFrame(loop);
</script></body></html>`;
}

function renderFlappy(bp: GameBlueprint): string {
  const t = escHtml(bp.title);
  return `<!doctype html><html dir="rtl" lang="fa"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>${t}</title><style>${baseStyle(bp.bg, bp.accent, bp.accent2)}</style></head><body>
<div class="hud"><div class="pill">امتیاز: <span id="sc">0</span></div><div class="pill">رکورد: <span id="bs">0</span></div></div>
<canvas id="c"></canvas>
<div id="ov" class="overlay"><div class="title">${t}</div><div id="msg" class="sub">ضربه بزن تا بپری و از بین ستون‌ها عبور کنی!</div><button id="go" class="btn">پرواز</button></div>
<script>
const c=document.getElementById('c'),x=c.getContext('2d'),scEl=document.getElementById('sc'),bsEl=document.getElementById('bs'),ov=document.getElementById('ov'),msg=document.getElementById('msg'),go=document.getElementById('go');
const A='${bp.accent}',A2='${bp.accent2}',KEY='jrq_flap_best',SPD=${bp.speed};
const gb=()=>{try{return +localStorage.getItem(KEY)||0}catch{return 0}},sb=v=>{try{localStorage.setItem(KEY,v)}catch{}};
let W=0,H=0,dpr=1,run=false,sc=0,best=gb(),by=0,bv=0,pipes=[],tP=0,last=0;
bsEl.textContent=best;
function resize(){dpr=Math.min(devicePixelRatio||1,2);W=innerWidth;H=innerHeight;c.width=W*dpr;c.height=H*dpr;x.setTransform(dpr,0,0,dpr,0,0);}
addEventListener('resize',resize);resize();
c.addEventListener('pointerdown',()=>{if(run)bv=-360;});
function start(){sc=0;by=H/2;bv=-200;pipes=[];tP=0;scEl.textContent=0;run=true;ov.classList.add('hidden');last=performance.now();}
function over(){run=false;if(sc>best){best=sc;sb(best);bsEl.textContent=best;}msg.textContent='امتیاز: '+sc;go.textContent='دوباره';ov.classList.remove('hidden');}
go.addEventListener('click',start);
function loop(now){requestAnimationFrame(loop);const dt=Math.min((now-last)/1000,.05)||.016;last=now;x.fillStyle='${bp.bg}';x.fillRect(0,0,W,H);const bx=W*.28;if(run){bv+=980*dt;by+=bv*dt;if(by<18||by>H-18)over();tP-=dt;if(tP<=0){const gap=155,top=80+Math.random()*(H-gap-190);pipes.push({x:W+40,top,gap,passed:false});tP=1.55/SPD;}for(let i=pipes.length-1;i>=0;i--){const p=pipes[i];p.x-=190*SPD*dt;if(!p.passed&&p.x+54<bx){p.passed=true;sc++;scEl.textContent=sc;}if(bx+14>p.x&&bx-14<p.x+54&&(by-14<p.top||by+14>p.top+p.gap))over();if(p.x<-70)pipes.splice(i,1);}}
for(const p of pipes){x.fillStyle=A2;x.beginPath();x.roundRect(p.x,0,54,p.top,10);x.roundRect(p.x,p.top+p.gap,54,H,10);x.fill();}
x.fillStyle=A;x.beginPath();x.arc(bx,by||H/2,15,0,6.28);x.fill();x.fillStyle='#fff';x.beginPath();x.arc(bx+5,(by||H/2)-4,4,0,6.28);x.fill();}
requestAnimationFrame(loop);
</script></body></html>`;
}

function renderBrick(bp: GameBlueprint): string {
  const t = escHtml(bp.title);
  return `<!doctype html><html dir="rtl" lang="fa"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>${t}</title><style>${baseStyle(bp.bg, bp.accent, bp.accent2)}</style></head><body>
<div class="hud"><div class="pill">امتیاز: <span id="sc">0</span></div><div class="pill">سطح: <span id="lv">1</span></div></div>
<canvas id="c"></canvas>
<div id="ov" class="overlay"><div class="title">${t}</div><div id="msg" class="sub">تخته را چپ و راست بکش و تمام آجرها را بشکن!</div><button id="go" class="btn">شروع</button></div>
<script>
const c=document.getElementById('c'),x=c.getContext('2d'),scEl=document.getElementById('sc'),lvEl=document.getElementById('lv'),ov=document.getElementById('ov'),msg=document.getElementById('msg'),go=document.getElementById('go');
const A='${bp.accent}',A2='${bp.accent2}',SPD=${bp.speed};
let W=0,H=0,dpr=1,run=false,sc=0,lv=1,px=0,pw=88,bx=0,by=0,vx=0,vy=0,bricks=[],last=0;
function resize(){dpr=Math.min(devicePixelRatio||1,2);W=innerWidth;H=innerHeight;c.width=W*dpr;c.height=H*dpr;x.setTransform(dpr,0,0,dpr,0,0);if(!px)px=W/2;}
addEventListener('resize',resize);resize();
function makeBricks(){bricks=[];const cols=6,rows=4+Math.min(lv-1,2),pad=8,bw=(W-28-(cols-1)*pad)/cols;for(let r=0;r<rows;r++)for(let col=0;col<cols;col++)bricks.push({x:14+col*(bw+pad),y:82+r*28,w:bw,h:20,col:r%2?A2:A});}
function resetBall(){bx=W/2;by=H-140;vx=(Math.random()>.5?1:-1)*185*SPD;vy=-290*SPD;}
function start(){sc=0;lv=1;scEl.textContent=0;lvEl.textContent=1;makeBricks();resetBall();px=W/2;run=true;ov.classList.add('hidden');last=performance.now();}
go.addEventListener('click',start);
function mv(e){px=Math.max(pw/2,Math.min(W-pw/2,e.clientX));}
c.addEventListener('pointerdown',mv);c.addEventListener('pointermove',e=>{if(e.buttons||e.pointerType==='touch')mv(e);});
function loop(now){requestAnimationFrame(loop);const dt=Math.min((now-last)/1000,.05)||.016;last=now;x.fillStyle='${bp.bg}';x.fillRect(0,0,W,H);const py=H-92;
if(run){bx+=vx*dt;by+=vy*dt;if(bx<9||bx>W-9)vx*=-1;if(by<9)vy=Math.abs(vy);if(by>H+10){run=false;msg.textContent='امتیاز: '+sc;go.textContent='دوباره';ov.classList.remove('hidden');}
if(vy>0&&by+9>=py&&by-9<=py+14&&bx>=px-pw/2-8&&bx<=px+pw/2+8){vy=-Math.abs(vy);vx=(bx-px)*4.2;}
for(let i=bricks.length-1;i>=0;i--){const b=bricks[i];if(bx+9>b.x&&bx-9<b.x+b.w&&by+9>b.y&&by-9<b.y+b.h){bricks.splice(i,1);vy*=-1;sc+=10;scEl.textContent=sc;break;}}
if(bricks.length===0){lv++;lvEl.textContent=lv;makeBricks();resetBall();}}
for(const b of bricks){x.fillStyle=b.col;x.beginPath();x.roundRect(b.x,b.y,b.w,b.h,6);x.fill();}
x.fillStyle='#fff';x.beginPath();x.roundRect(px-pw/2,py,pw,14,7);x.fill();
x.fillStyle=A;x.beginPath();x.arc(bx||W/2,by||H-140,9,0,6.28);x.fill();}
requestAnimationFrame(loop);
</script></body></html>`;
}

function renderMemory(bp: GameBlueprint): string {
  const t = escHtml(bp.title);
  return `<!doctype html><html dir="rtl" lang="fa"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>${t}</title><style>${baseStyle(bp.bg, bp.accent, bp.accent2)}
.grid{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);display:grid;grid-template-columns:repeat(4,1fr);gap:10px;width:min(88vw,320px)}
.card{aspect-ratio:1;border-radius:16px;border:1px solid rgba(255,255,255,.15);background:rgba(255,255,255,.08);display:flex;align-items:center;justify-content:center;font-size:28px;cursor:pointer;transition:transform .16s}
.card.open,.card.done{background:rgba(255,255,255,.18);border-color:${bp.accent}}
.card.done{opacity:.48}</style></head><body>
<div class="hud"><div class="pill">حرکت: <span id="mv">0</span></div><div class="pill">جفت: <span id="pr">0/8</span></div></div>
<div id="grid" class="grid"></div>
<div id="ov" class="overlay"><div class="title">${t}</div><div id="msg" class="sub">کارت‌های هم‌شکل را با کمترین حرکت پیدا کن!</div><button id="go" class="btn">شروع</button></div>
<script>
const emojis=['🔥','⚡','🌙','💎','🚀','🎯','🎧','🍀'],g=document.getElementById('grid'),mvEl=document.getElementById('mv'),prEl=document.getElementById('pr'),ov=document.getElementById('ov'),msg=document.getElementById('msg'),go=document.getElementById('go');
let open=[],moves=0,pairs=0,lock=false;
function start(){moves=0;pairs=0;open=[];lock=false;mvEl.textContent=0;prEl.textContent='0/8';ov.classList.add('hidden');g.innerHTML='';const deck=[...emojis,...emojis].sort(()=>Math.random()-.5);deck.forEach(em=>{const b=document.createElement('button');b.className='card';b.dataset.em=em;b.textContent='?';b.addEventListener('click',()=>flip(b));g.appendChild(b);});}
function flip(b){if(lock||b.classList.contains('open')||b.classList.contains('done'))return;b.classList.add('open');b.textContent=b.dataset.em;open.push(b);if(open.length===2){moves++;mvEl.textContent=moves;const[a,c]=open;if(a.dataset.em===c.dataset.em){a.classList.add('done');c.classList.add('done');pairs++;prEl.textContent=pairs+'/8';open=[];if(pairs===8){msg.textContent='آفرین! در '+moves+' حرکت تمام شد.';go.textContent='دوباره';ov.classList.remove('hidden');}}else{lock=true;setTimeout(()=>{a.classList.remove('open');c.classList.remove('open');a.textContent='?';c.textContent='?';open=[];lock=false;},600);}}}
go.addEventListener('click',start);
</script></body></html>`;
}

function renderCalculator(bp: GameBlueprint): string {
  const t = escHtml(bp.title);
  return `<!doctype html><html dir="rtl" lang="fa"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>${t}</title><style>${baseStyle(bp.bg, bp.accent, bp.accent2)}
.calc{position:fixed;inset:0;display:flex;flex-direction:column;justify-content:flex-end;padding:20px 18px 28px;gap:14px}
.disp{text-align:left;direction:ltr;font-size:44px;font-weight:800;min-height:60px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0 8px}
.keys{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;direction:ltr}
.k{height:64px;border:0;border-radius:20px;background:rgba(255,255,255,.08);color:#fff;font-size:22px;font-weight:700;cursor:pointer}
.k:active{transform:scale(.94)}.op{background:rgba(56,189,248,.22);color:${bp.accent}}.eq{background:linear-gradient(135deg,${bp.accent},${bp.accent2});color:#09090f;grid-column:span 2}</style></head><body>
<div class="calc"><div id="d" class="disp">0</div><div class="keys">
<button class="k op" data-k="C">C</button><button class="k op" data-k="B">⌫</button><button class="k op" data-k="%">%</button><button class="k op" data-k="/">÷</button>
<button class="k" data-k="7">7</button><button class="k" data-k="8">8</button><button class="k" data-k="9">9</button><button class="k op" data-k="*">×</button>
<button class="k" data-k="4">4</button><button class="k" data-k="5">5</button><button class="k" data-k="6">6</button><button class="k op" data-k="-">−</button>
<button class="k" data-k="1">1</button><button class="k" data-k="2">2</button><button class="k" data-k="3">3</button><button class="k op" data-k="+">+</button>
<button class="k" data-k="0">0</button><button class="k" data-k=".">.</button><button class="k eq" data-k="=">=</button>
</div></div><script>
const d=document.getElementById('d');let expr='';
document.querySelectorAll('.k').forEach(b=>b.addEventListener('click',()=>{const k=b.dataset.k;if(k==='C')expr='';else if(k==='B')expr=expr.slice(0,-1);else if(k==='='){try{const clean=expr.replace(/[^0-9+\\-*/.%]/g,'');expr=clean?String(Function('return ('+clean+')')()):'';}catch{expr='';}}else expr+=k;d.textContent=expr||'0';}));
</script></body></html>`;
}

function renderTimer(bp: GameBlueprint): string {
  const t = escHtml(bp.title);
  return `<!doctype html><html dir="rtl" lang="fa"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><title>${t}</title><style>${baseStyle(bp.bg, bp.accent, bp.accent2)}
.wrap{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;padding:24px}
.time{font-size:62px;font-weight:900;font-variant-numeric:tabular-nums;letter-spacing:.02em;direction:ltr}
.presets{display:flex;gap:8px}.pbtn{border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.07);color:#fff;border-radius:999px;padding:8px 14px;font-size:13px;font-weight:700;cursor:pointer}
.row{display:flex;gap:12px}</style></head><body>
<div class="wrap"><div class="title">${t}</div><div id="tm" class="time">05:00</div>
<div class="presets"><button class="pbtn" data-s="60">۱ دقیقه</button><button class="pbtn" data-s="300">۵ دقیقه</button><button class="pbtn" data-s="1500">۲۵ دقیقه</button></div>
<div class="row"><button id="go" class="btn">شروع</button><button id="rs" class="pbtn">ریست</button></div></div>
<script>
const tm=document.getElementById('tm'),go=document.getElementById('go'),rs=document.getElementById('rs');
let base=300,left=300,id=null;
function draw(){const m=Math.floor(left/60),s=left%60;tm.textContent=String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');}
document.querySelectorAll('.pbtn[data-s]').forEach(b=>b.addEventListener('click',()=>{clearInterval(id);id=null;base=+b.dataset.s;left=base;go.textContent='شروع';draw();}));
go.addEventListener('click',()=>{if(id){clearInterval(id);id=null;go.textContent='ادامه';return;}if(left<=0)left=base;go.textContent='توقف';id=setInterval(()=>{left--;draw();if(left<=0){clearInterval(id);id=null;go.textContent='شروع';}},1000);});
rs.addEventListener('click',()=>{clearInterval(id);id=null;left=base;go.textContent='شروع';draw();});
draw();
</script></body></html>`;
}

export function renderBlueprintHtml(bp: GameBlueprint): string {
  switch (bp.template) {
    case 'tap':
      return renderTap(bp);
    case 'snake':
      return renderSnake(bp);
    case 'flappy':
      return renderFlappy(bp);
    case 'brick':
      return renderBrick(bp);
    case 'memory':
      return renderMemory(bp);
    case 'calculator':
      return renderCalculator(bp);
    case 'timer':
      return renderTimer(bp);
    case 'dodge':
    default:
      return renderDodge(bp);
  }
}
