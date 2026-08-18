// 台面博弈 — 游戏逻辑
const T = { normal:'normal', double:'double', peek:'peek', steal:'steal', sub:'sub', swap:'swap', combo:'combo', lucky:'lucky', shield:'shield', bomb:'bomb' };
const PLAYERS = ['A','B'];
const SENTINEL = { min: 999, max: 0 };

const fixedSlotOrder = [
  {key:T.normal, name:'📋 普通牌'},
  {key:T.double, name:'✌️ 双倍卡'},
  {key:T.peek,   name:'👁️ 透视卡'},
  {key:T.steal,  name:'🤏 夺取卡'},
  {key:T.sub,    name:'🫥 替身卡'},
  {key:T.swap,   name:'🔄 换位卡'},
  {key:T.combo,  name:'⚡ 连击卡'},
  {key:T.lucky,  name:'🍀 强运卡'},
  {key:T.shield, name:'🛡️ 护盾卡'}
];

let deck = [], tableCards = [], hands = {A:[], B:[]};
let scores = {A:0, B:0};
let discarded = 0;
let current = null, gameOver = false, guessPhase = true;
let turnCount = 0;
let inLuckyPhase = false, effectProcessing = false;
let activeShieldParity = null;
let pendingMode = null;
let peekPreviewData = null;
let autoDrawTimeoutId = null;
let scoreMode = 2;
let skillMode = 0;
let mediocrityA=false, mediocrityB=false;
let suppressCountA=0, suppressCountB=0;
let blessing1A=false, blessing1B=false;
let blessing2A=false, blessing2B=false;
let reincarnationA=false, reincarnationB=false;
let reincarnationBonusA=0, reincarnationBonusB=0;
let skillUsedA=false, skillUsedB=false;
let pendingSkill=null;
let draftPhase=false, draftPlayer=null, draftAvailable=[], draftPickCount=0;
let playerSkillsA=[], playerSkillsB=[];
let statDrawsA=0, statDrawsB=0, statSkillsA=0, statSkillsB=0, statBombs=0, statCollisions=0, statMaxCombo=0, statComboChain=0;

function isBusy(){ return effectProcessing||pendingMode||pendingSkill||gameOver||guessPhase||draftPhase; }

const cardCounts = {
  [T.normal]:8, [T.double]:8, [T.peek]:8, [T.steal]:8,
  [T.sub]:8, [T.swap]:8, [T.combo]:8, [T.lucky]:4, [T.shield]:8, [T.bomb]:4
};

const cardDescriptions = {
  [T.normal]:'无特殊效果',
  [T.double]:'计分时该组分数×2',
  [T.peek]:'预览牌堆下一张',
  [T.steal]:'从对手手牌夺取一组',
  [T.sub]:'从自己手牌替换一组',
  [T.swap]:'与台面卡牌交换位置',
  [T.combo]:'强制再抽一张卡',
  [T.lucky]:'进入强运序列',
  [T.shield]:'桌面/手牌保护',
  [T.bomb]:'台面全部弃掉'
};

let handRecord = {A:{min:SENTINEL.min,max:SENTINEL.max}, B:{min:SENTINEL.min,max:SENTINEL.max}};

const logEl = document.getElementById('log');
const handA = document.getElementById('handA');
const handB = document.getElementById('handB');
const statA = document.getElementById('statA');
const statB = document.getElementById('statB');
const tableEl = document.getElementById('table');
const primaryRow = document.getElementById('primaryRow');
const secondaryRow = document.getElementById('secondaryRow');
const deckcount = document.getElementById('deckcount');
const scoreAEl = document.getElementById('scoreA');
const scoreBEl = document.getElementById('scoreB');
const panelA = document.getElementById('panelA');
const panelB = document.getElementById('panelB');
const ctrlLeft = document.getElementById('ctrlLeft');
const ctrlCenter = document.getElementById('ctrlCenter');
const ctrlRight = document.getElementById('ctrlRight');
let skillValueA = 2, skillValueB = 2;
const MAX_SKILL = 8;

const SKILL_LIST = [
  { id:'stealBook',    name:'📖 盗书',   cost:5, desc:'夺取对手手牌中面值最大的卡', needSelect:false },
  { id:'mediocrity',   name:'😐 平庸',   cost:3, desc:'下一张抽卡效果无效化（无法防爆炸），回合结束回复4能量', needSelect:false },
  { id:'generosity',   name:'🎁 慷慨',   cost:3, desc:'选一组，最小面值卡给对方；对方随机失去最大面值卡', needSelect:true },
  { id:'insight',      name:'🔍 洞察',   cost:2, desc:'预览牌堆顶部两张卡（可点击直接抽取）', needSelect:false },
  { id:'harvest',      name:'🌾 丰收',   cost:6, desc:'连续抽两张卡（无视bomb/撞组），强制收牌，爆炸卡丢弃', needSelect:false },
  { id:'blessing1',    name:'🙏 护佑Ⅰ', cost:3, desc:'本回合无视爆炸并强制收卡，撞组时随机一组失去最大卡', needSelect:false },
  { id:'blessing2',    name:'🙏 护佑Ⅱ', cost:3, desc:'本回合无视撞组并强制收卡，爆炸时随机一组失去最大卡', needSelect:false },
  { id:'suppress',     name:'⛓️ 压制',   cost:3, desc:'对手下回合强制抽3张牌（爆炸卡丢弃），然后结束回合', needSelect:false },
  { id:'reincarnation',name:'🔁 轮回',   cost:5, desc:'每抽卡积分+面值，直到撞组/爆炸/收卡；桌面卡倒序回牌堆；收卡可额外选一张桌面卡加分', needSelect:false },
  { id:'sacrifice1',   name:'🔥 献祭Ⅰ', cost:2, desc:'弃随机1卡换3能量', needSelect:false },
  { id:'sacrifice2',   name:'🔥 献祭Ⅱ', cost:2, desc:'弃随机1卡，对方减少3能量', needSelect:false },
  { id:'storm',        name:'🌪️ 风暴',   cost:6, desc:'对方开始双方依次随机弃牌，至手牌最少方为4张（对方起、对方终）', needSelect:false },
];

function logLine(html){
  const t = new Date().toLocaleTimeString();
  const d = document.createElement('div');
  d.className='log-entry';
  d.innerHTML = '<span class="log-time">['+t+']</span>'+html;
  logEl.appendChild(d);
  logEl.scrollTop = logEl.scrollHeight;
}
function log(s){ logLine(escapeHtml(s)); }
function logImportant(s){ logLine('<span class="log-important">'+escapeHtml(s)+'</span>'); }
function logHighlight(s){ logLine('<span class="log-highlight">'+escapeHtml(s)+'</span>'); }
function escapeHtml(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

function makeDeck(){
  deck = [];
  for(const t of fixedSlotOrder){
    const count = cardCounts[t.key] || 0;
    for(let v=1; v<=count; v++){
      deck.push({type:t.key, typeName:t.name, value:v, id:t.key+'-'+v+'-'+Math.random().toString(36).slice(2,8)});
    }
  }
  const bombCount = cardCounts[T.bomb] || 0;
  for(let i=0;i<bombCount;i++){
    deck.push({type:T.bomb, typeName:'💣 爆炸卡', value:null, id:'bomb-'+i+'-'+Math.random().toString(36).slice(2,8)});
  }
  shuffle(deck);
}

function shuffle(a){
  for(let i=a.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  fixAdjacentCombos(a);
}

function fixAdjacentCombos(a){
  for(let i=0;i<a.length-1;i++){
    if(a[i].type===T.combo && a[i+1].type===T.combo){
      for(let j=i+2;j<a.length;j++){
        if(a[j].type!==T.combo){ [a[i+1],a[j]]=[a[j],a[i+1]]; break; }
      }
    }
  }
  for(let i=a.length-1;i>0;i--){
    if(a[i].type===T.combo && a[i-1].type===T.combo){
      for(let j=0;j<i-1;j++){
        if(a[j].type!==T.combo){ [a[i-1],a[j]]=[a[j],a[i-1]]; break; }
      }
    }
  }
}

function calculateScore(player){
  const cards = hands[player];
  if(cards.length===0) return 0;
  const groups = {};
  for(const c of cards){
    if(c.value===null) continue;
    (groups[c.type]??=[]).push(c.value);
  }
  let score=0;
  for(const type in groups){
    const vals=groups[type];
    let typeScore;
    if(vals.length===1){
      typeScore=vals[0]*2;
    }else if(scoreMode===1){
      typeScore=Math.max(...vals);
    }else{
      typeScore=Math.min(...vals)+Math.max(...vals);
    }
    score += type===T.double ? typeScore*2 : typeScore;
  }
  return score;
}

function bounceScore(el, changed){
  if(!changed) return;
  el.style.animation='none';
  el.offsetHeight;
  el.style.animation='scoreBounce .5s cubic-bezier(.4,0,.2,1)';
}

function updateScores(){
  const prevA=scores.A, prevB=scores.B;
  scores.A=calculateScore('A')+reincarnationBonusA;
  scores.B=calculateScore('B')+reincarnationBonusB;
  scoreAEl.innerText=scores.A;
  scoreBEl.innerText=scores.B;
  bounceScore(scoreAEl, scores.A!==prevA);
  bounceScore(scoreBEl, scores.B!==prevB);
}
function updateSkillBar(player){
  const val = player==='A' ? skillValueA : skillValueB;
  const fill = document.getElementById('skillFill'+player);
  const txt = document.getElementById('skillVal'+player);
  if(fill) fill.style.width = (val/MAX_SKILL*100)+'%';
  if(txt) txt.textContent = val+'/8';
}

function incrementSkill(player){
  if(player==='A'){
    if(skillValueA < MAX_SKILL) skillValueA++;
  } else {
    if(skillValueB < MAX_SKILL) skillValueB++;
  }
  updateSkillBar(player);
}
function hasShieldOnTable(){
  return tableCards.some(c=>c.type===T.shield);
}

function updateTurnPanelHighlight(){
  panelA.classList.toggle('active-turn', current==='A');
  panelB.classList.toggle('active-turn', current==='B');
}

let starIntervalId=null;
function initGame(){
  if(autoDrawTimeoutId){ clearTimeout(autoDrawTimeoutId); autoDrawTimeoutId=null; }
  inLuckyPhase=false; gameOver=false; effectProcessing=false; guessPhase=true; discarded=0;
  peekPreviewData=null; pendingMode=null;
  makeDeck();
  tableCards=[];
  hands={A:[],B:[]};
  handRecord={A:{min:SENTINEL.min,max:SENTINEL.max}, B:{min:SENTINEL.min,max:SENTINEL.max}};
  scores={A:0,B:0};
  activeShieldParity=null;
  current=null;
  skillValueA = 2; skillValueB = 2;
  mediocrityA=false; mediocrityB=false;
  suppressCountA=0; suppressCountB=0;
  blessing1A=false; blessing1B=false;
  blessing2A=false; blessing2B=false;
  reincarnationA=false; reincarnationB=false;
  reincarnationBonusA=0; reincarnationBonusB=0;
  turnCount=0;
  skillUsedA=false; skillUsedB=false;
  pendingSkill=null;
  draftPhase=false; draftPlayer=null; draftAvailable=[]; draftPickCount=0;
  playerSkillsA=[]; playerSkillsB=[];
  updateSkillBar('A'); updateSkillBar('B');
  if(!starIntervalId) spawnBackgroundStars();
  setControlsForGuess();
  updateScores();
  renderAll();
  updateTurnPanelHighlight();
  document.body.classList.remove('game-lock');
  if(skillMode===0){
    log('游戏初始化：全部12个技能可用，请猜先决定先手。');
  } else if(skillMode===1){
    log('游戏初始化：技能模式1（随机分配4个技能），请猜先决定先手。');
  } else {
    log('游戏初始化：技能模式2（轮流选择4个技能），请猜先决定先手。');
  }
}

function setControlsForGuess(){
  ctrlLeft.innerHTML='<button class="btn btn-primary" data-guess="A,odd">A猜奇数</button>'+
    '<button class="btn btn-primary" data-guess="A,even">A猜偶数</button>';
  ctrlCenter.innerHTML='<span class="ctrl-turn">猜先阶段</span><button class="btn btn-primary" id="btnSettings">⚙ 设置</button>';
  ctrlRight.innerHTML='<button class="btn btn-primary" data-guess="B,odd">B猜奇数</button>'+
    '<button class="btn btn-primary" data-guess="B,even">B猜偶数</button>';
  secondaryRow.innerHTML='';
}

function setPrimaryDefault(){
  const tableFull = tableCards.length >= 8;
  const drawDisabledA = (current!=='A'||inLuckyPhase||effectProcessing||tableFull) ? 'disabled' : '';
  const collectDisabledA = (current!=='A'||effectProcessing) ? 'disabled' : '';
  const drawDisabledB = (current!=='B'||inLuckyPhase||effectProcessing||tableFull) ? 'disabled' : '';
  const collectDisabledB = (current!=='B'||effectProcessing) ? 'disabled' : '';
  ctrlLeft.innerHTML='<button class="btn btn-primary" data-action="draw" data-player="A" '+drawDisabledA+'>A抽卡</button>'+
    '<button class="btn btn-primary" data-action="collect" data-player="A" '+collectDisabledA+'>A收卡</button>';
  ctrlCenter.innerHTML='<span class="ctrl-turn">当前为：<strong>'+(current||'—')+'</strong></span><button class="btn btn-primary" id="btnSettings">⚙ 设置</button>';
  ctrlRight.innerHTML='<button class="btn btn-primary" data-action="draw" data-player="B" '+drawDisabledB+'>B抽卡</button>'+
    '<button class="btn btn-primary" data-action="collect" data-player="B" '+collectDisabledB+'>B收卡</button>';
  secondaryRow.innerHTML='';
}

function renderAll(){
  deckcount.innerText='牌堆剩余 '+deck.length+' 张 ｜ 弃牌 '+discarded+' 张';
  updateScores();
  updateHandStat();
  renderTable();
  renderHandsAggregate();
  updateTurnPanelHighlight();
}

function updateHandStat(){
  for(const p of ['A','B']){
    const cnt=hands[p].length, rec=handRecord[p];
    if(cnt>rec.max) rec.max=cnt;
    if(cnt<rec.min) rec.min=cnt;
    (p==='A'?statA:statB).innerText='手牌数量：'+cnt+'｜历史最低：'+rec.min+'｜历史最高：'+rec.max;
  }
}

function aggregateHandCardsFixed(cardList){
  const map={};
  for(const c of cardList){
    const g = map[c.type]??={type:c.type,typeName:c.typeName,count:0,minVal:SENTINEL.min,maxVal:-1};
    map[c.type]=g;
    g.count+=1;
    if(c.value!==null){
      if(c.value<g.minVal) g.minVal=c.value;
      if(c.value>g.maxVal) g.maxVal=c.value;
    }
  }
  return fixedSlotOrder.map(slotDef=>map[slotDef.key]||null);
}

function renderHandsAggregate(){
  renderSingleHandAggregate(hands.A, handA);
  renderSingleHandAggregate(hands.B, handB);

  handA.classList.toggle('current-hand', current==='A');
  handB.classList.toggle('current-hand', current==='B');

  if(pendingMode){
    if(pendingMode.type===T.steal) applyStealHighlights();
    if(pendingMode.type===T.swap) applySwapHighlights();
    if(pendingMode.type===T.sub) applySubHighlights();
  }
}

function renderSingleHandAggregate(hand, container){
  const slots=Array.from(container.querySelectorAll('.hand-slot'));
  const agg=aggregateHandCardsFixed(hand);
  slots.forEach((dom,idx)=>{
    dom.classList.remove('highlight-slot','empty');
    dom.style.cursor='default';
    const g=agg[idx];
    if(g){
      const valText=g.minVal!==SENTINEL.min?'最小:'+g.minVal+' 最大:'+g.maxVal:'';
      dom.innerHTML='<div class="slot-title">'+g.typeName+'</div>'+
        '<div class="slot-line">数量:'+g.count+'</div>'+
        '<div class="slot-line">'+valText+'</div>';
    }else{
      dom.classList.add('empty');
      dom.textContent='空'+idx;
    }
  });
}

function renderTable(){
  const prevLen=tableEl.querySelectorAll('.table-card').length;
  tableEl.innerHTML='';
  if(tableCards.length===0 && !peekPreviewData){
    tableEl.innerHTML='<div class="small">桌面为空</div>';
    return;
  }
  const newCount=tableCards.length-prevLen;
  for(let i=0;i<tableCards.length;i++){
    const c=tableCards[i];
    const el=document.createElement('div');
    el.className='table-card';
    if(i>=tableCards.length-newCount){ el.classList.add('card-new'); el.style.opacity='0'; }
    el.dataset.index=i;
    el.id='table-card-'+i;
    if(c.value===null){
      el.innerText=c.typeName;
    }else{
      el.innerText=c.typeName+'\n'+c.value;
    }
    tableEl.appendChild(el);
  }
  if(tableCards.length>prevLen && tableCards.length>0){
    const lastDom=document.getElementById('table-card-'+(tableCards.length-1));
    if(lastDom) setTimeout(()=>spawnCardSparkle(lastDom),100);
  }
  if(peekPreviewData){
    const prev=document.createElement('div');
    prev.className='peek-preview';
    prev.id='peekPreview';
    const c=peekPreviewData;
    prev.innerHTML='<strong>预览</strong><br>'+c.typeName+(c.value!==null?' '+c.value:'');
    tableEl.appendChild(prev);
  }
}

function placeCardIntoHand(player,card){
  hands[player].push(card);
}

function discardTableCards(){
  const count = tableCards.length;
  discarded += count;
  tableCards = [];
  peekPreviewData = null;
  return count;
}

function sleep(ms){ return new Promise(r=>setTimeout(r,ms)); }

function checkDuplicateWithNew(){
  if(tableCards.length<2) return false;
  const lastType=tableCards[tableCards.length-1].type;
  for(let i=0;i<tableCards.length-1;i++){
    if(tableCards[i].type===lastType) return true;
  }
  return false;
}

function findDuplicateIndex(){
  if(tableCards.length<2) return -1;
  const lastType=tableCards[tableCards.length-1].type;
  for(let i=0;i<tableCards.length-1;i++){
    if(tableCards[i].type===lastType) return i;
  }
  return -1;
}

function zoomCardAnimate(index){
  const dom=document.getElementById('table-card-'+index);
  if(!dom) return;
  dom.classList.add('zoom-active');
  setTimeout(()=>dom.classList.remove('zoom-active'),1200);
}

function spawnExplosionParticles(dom){
  if(!dom) return;
  const rect=dom.getBoundingClientRect();
  const cx=rect.left+rect.width/2;
  const cy=rect.top+rect.height/2;
  const colors=['#ffeb3b','#ff9800','#f44336','#ff5722','#ffc107','#ff4081','#ff6d00','#ff1744'];
  const shapes=['●','★','✦','♦','⬟','●','★','✦'];
  for(let i=0;i<20;i++){
    const p=document.createElement('div');
    p.className='particle';
    p.style.cssText='left:'+cx+'px;top:'+cy+'px;width:'+(6+Math.random()*12)+'px;height:'+(6+Math.random()*12)+'px;background:'+colors[Math.floor(Math.random()*colors.length)]+';border-radius:'+(Math.random()>0.5?'50%':'3px')+';font-size:'+(12+Math.random()*16)+'px;color:'+colors[Math.floor(Math.random()*colors.length)]+';';
    p.textContent=Math.random()>0.5?shapes[Math.floor(Math.random()*shapes.length)]:'';
    const angle=Math.random()*Math.PI*2;
    const dist=60+Math.random()*140;
    p.style.setProperty('--dx',Math.cos(angle)*dist+'px');
    p.style.setProperty('--dy',Math.sin(angle)*dist-30+'px');
    document.body.appendChild(p);
    setTimeout(()=>p.remove(),850);
  }
}

function spawnBackgroundStars(){
  setInterval(()=>{
    if(document.body.classList.contains('game-lock')) return;
    const star=document.createElement('div');
    star.className='star-particle';
    star.textContent=['⭐','✨','💫','🌟','⚡'][Math.floor(Math.random()*5)];
    star.style.left=Math.random()*100+'vw';
    star.style.animationDuration=(3+Math.random()*6)+'s';
    star.style.fontSize=(12+Math.random()*18)+'px';
    star.style.opacity=0.3+Math.random()*0.5;
    document.body.appendChild(star);
    setTimeout(()=>star.remove(),9000);
  },800);
}

function spawnCardSparkle(dom){
  if(!dom) return;
  const rect=dom.getBoundingClientRect();
  const cx=rect.left+rect.width/2;
  const cy=rect.top+rect.height/2;
  for(let i=0;i<6;i++){
    const p=document.createElement('div');
    p.className='particle';
    p.style.cssText='left:'+cx+'px;top:'+cy+'px;width:4px;height:4px;background:#ffd54f;border-radius:50%;';
    const angle=Math.random()*Math.PI*2;
    const dist=20+Math.random()*30;
    p.style.setProperty('--dx',Math.cos(angle)*dist+'px');
    p.style.setProperty('--dy',Math.sin(angle)*dist+'px');
    document.body.appendChild(p);
    setTimeout(()=>p.remove(),850);
  }
}

function makeFlyClone(className, rect, duration){
  const dur=duration||'.45s';
  const el=document.createElement('div');
  el.className=className;
  el.style.cssText='position:fixed;left:'+rect.left+'px;top:'+rect.top+'px;'+
    'width:'+rect.width+'px;height:'+rect.height+'px;'+
    'z-index:9999;transition:all '+dur+' cubic-bezier(.34,1.56,.64,1);pointer-events:none;';
  document.body.appendChild(el);
  return el;
}
function animateCloneTo(clone, rect){
  clone.style.left=rect.left+'px'; clone.style.top=rect.top+'px';
  clone.style.width=rect.width+'px'; clone.style.height=rect.height+'px';
  clone.style.transform='rotate(0deg)';
}

async function animateCardsFlyToHand(player){
  const peekEl=document.getElementById('peekPreview');
  if(peekEl) peekEl.style.opacity='0';
  const cardEls=Array.from(tableEl.querySelectorAll('.table-card'));
  if(cardEls.length===0) return;
  const handContainer=player==='A'?handA:handB;
  const slots=handContainer.querySelectorAll('.hand-slot');
  const clones=[];
  cardEls.forEach((el,i)=>{
    const card=tableCards[i];
    if(!card) return;
    const slotIdx=fixedSlotOrder.findIndex(s=>s.key===card.type);
    if(slotIdx<0||slotIdx>=slots.length) return;
    const r=el.getBoundingClientRect();
    const clone=document.createElement('div');
    clone.className='table-card';
    clone.style.cssText='position:fixed;left:'+r.left+'px;top:'+r.top+'px;'+
      'width:'+r.width+'px;height:'+r.height+'px;'+
      'z-index:99999;pointer-events:none;transition:none;';
    clone.innerText=el.innerText;
    document.body.appendChild(clone);
    clones.push({clone,slot:slots[slotIdx],slotIdx});
    el.style.opacity='0';
  });
  if(clones.length===0) return;
  void clones[0].clone.offsetWidth;
  await sleep(30);
  const slotI=Array(slots.length).fill(0);
  clones.forEach((c,i)=>{
    const slotRect=c.slot.getBoundingClientRect();
    const cr=c.clone.getBoundingClientRect();
    const nth=slotI[c.slotIdx]++;
    const tx=slotRect.left+slotRect.width/2-cr.left-cr.width/2+(nth*3);
    const ty=slotRect.top+slotRect.height/2-cr.top-cr.height/2+(nth*3);
    c.clone.style.transition='all .5s cubic-bezier(.34,1.56,.64,1)';
    c.clone.style.transitionDelay=(i*0.05)+'s';
    c.clone.style.transform='translate('+tx+'px,'+ty+'px) rotate('+((i%2?-1:1)*6)+'deg) scale(.6)';
    c.clone.style.opacity='.3';
  });
  await sleep(100+clones.length*50+500);
  clones.forEach(c=>c.clone.remove());
  cardEls.forEach(el=>{ el.style.opacity=''; });
}

async function collectTableToHand(player, animate=true){
  const count=tableCards.length;
  if(animate) await animateCardsFlyToHand(player);
  for(let c of tableCards) placeCardIntoHand(player,c);
  tableCards=[]; peekPreviewData=null;
  return count;
}

async function animateCardToTable(fromSlotEl){
  if(!fromSlotEl) return;
  const newCard=tableEl.querySelector('.table-card.card-new');
  if(!newCard) return;
  newCard.classList.remove('card-new');
  newCard.style.animation='none';
  const toRect=newCard.getBoundingClientRect();
  const fromRect=fromSlotEl.getBoundingClientRect();
  const tx=fromRect.left+fromRect.width/2-toRect.left-toRect.width/2;
  const ty=fromRect.top+fromRect.height/2-toRect.top-toRect.height/2;
  const clone=document.createElement('div');
  clone.className='table-card';
  clone.style.cssText='position:fixed;left:'+toRect.left+'px;top:'+toRect.top+'px;'+
    'width:'+toRect.width+'px;height:'+toRect.height+'px;'+
    'z-index:99999;pointer-events:none;transition:none;'+
    'transform:translate('+tx+'px,'+ty+'px) rotate(10deg) scale(.7);opacity:0;';
  clone.innerText=newCard.innerText;
  document.body.appendChild(clone);
  newCard.style.opacity='0';
  void clone.offsetWidth;
  clone.style.opacity='1';
  await sleep(30);
  clone.style.transition='all .5s cubic-bezier(.34,1.56,.64,1)';
  clone.style.transform='translate(0,0) rotate(0deg) scale(1)';
  await sleep(550);
  clone.remove();
  newCard.style.opacity='1';
}

async function animateSwapCards(idx1,idx2,rect1,rect2){
  const newCard1=document.getElementById('table-card-'+idx1);
  const newCard2=document.getElementById('table-card-'+idx2);
  if(newCard1) newCard1.style.opacity='0';
  if(newCard2) newCard2.style.opacity='0';
  const clone1=makeFlyClone('table-card',rect1,'.35s');
  const clone2=makeFlyClone('table-card',rect2,'.35s');
  await sleep(30);
  animateCloneTo(clone1,rect2);
  animateCloneTo(clone2,rect1);
  await sleep(420);
  clone1.remove(); clone2.remove();
  if(newCard1) newCard1.style.opacity='1';
  if(newCard2) newCard2.style.opacity='1';
}

async function animateDrawCardFly(){
  const newCard=tableEl.querySelector('.table-card.card-new');
  if(!newCard) return;
  newCard.classList.remove('card-new');
  newCard.style.animation='none';
  const rect=newCard.getBoundingClientRect();
  const offsetY=window.innerHeight-rect.top+20;
  const clone=document.createElement('div');
  clone.className='table-card';
  clone.style.cssText='position:fixed;left:'+rect.left+'px;top:'+rect.top+'px;'+
    'width:'+rect.width+'px;height:'+rect.height+'px;'+
    'z-index:99999;pointer-events:none;transition:none;'+
    'transform:translateY('+offsetY+'px) rotate(15deg) scale(.6);opacity:0;';
  clone.innerText=newCard.innerText;
  document.body.appendChild(clone);
  newCard.style.opacity='0';
  void clone.offsetWidth;
  clone.style.opacity='1';
  await sleep(30);
  clone.style.transition='all .5s cubic-bezier(.34,1.56,.64,1)';
  clone.style.transform='translateY(0) rotate(0deg) scale(1)';
  await sleep(550);
  clone.remove();
  newCard.style.opacity='1';
}

async function bombExplodeAnimate(){
  const lastIdx=tableCards.length-1;
  const dom=document.getElementById('table-card-'+lastIdx);
  if(dom){
    spawnExplosionParticles(dom);
    dom.classList.add('bomb-explode');
  }
  tableEl.classList.add('bomb-flash');
  await sleep(1000);
  if(dom){ dom.classList.remove('bomb-explode'); }
  tableEl.classList.remove('bomb-flash');
}

function getOpponent(player){
  return player==='A'?'B':'A';
}

function handleFirstPlayerGuess(who,which){
  if(!guessPhase){ log('猜先已完成，请直接操作'); return; }
  const r=Math.floor(Math.random()*2);
  const isOdd=r%2===1;
  activeShieldParity=isOdd?'odd':'even';
  const guessCorrect=(which==='odd'&&isOdd)||(which==='even'&&!isOdd);
  log('随机数：'+r+'（'+(isOdd?'奇数':'偶数')+'），'+who+' 猜 '+(which==='odd'?'奇数':'偶数')+' — '+(guessCorrect?'正确！':'错误'));
  logImportant('护盾卡均有桌面保护，'+(isOdd?'奇数':'偶数')+'护盾卡额外获得手牌保护');
  if(guessCorrect){
    current=who;
    logImportant(who+' 猜对！获得先手');
  }else{
    current=getOpponent(who);
    logImportant(who+' 猜错，'+current+' 获得先手');
  }
  guessPhase=false;
  if(skillMode===1){
    assignRandomSkills();
  } else if(skillMode===2){
    startDraftPhase();
    return;
  }
  startTurnUI();
}

function assignRandomSkills(){
  const allIds=SKILL_LIST.map(s=>s.id);
  shuffle(allIds);
  playerSkillsA=allIds.slice(0,4);
  playerSkillsB=allIds.slice(4,8);
  logImportant('技能模式1：随机分配完成！');
  log('玩家A技能：'+getSkillNames('A'));
  log('玩家B技能：'+getSkillNames('B'));
}

function startDraftPhase(){
  draftPhase=true;
  draftAvailable=SKILL_LIST.map(s=>s.id);
  draftPickCount=0;
  const firstPlayer=current;
  const secondPlayer=getOpponent(current);
  draftPlayer=secondPlayer;
  logImportant('技能模式2：轮流选择技能！后手('+secondPlayer+')先选');
  showDraftUI();
  openModal('modalDraft');
}

function showDraftUI(){
  const title=document.getElementById('draftTitle');
  if(title) title.textContent='⚔️ 技能选择 — 第'+(draftPickCount+1)+'/8 轮';

  const panelA=document.getElementById('draftPanelA');
  const panelB=document.getElementById('draftPanelB');
  if(panelA) panelA.classList.toggle('active', draftPlayer==='A');
  if(panelB) panelB.classList.toggle('active', draftPlayer==='B');

  const slotsA=document.getElementById('draftSlotsA');
  const slotsB=document.getElementById('draftSlotsB');
  if(slotsA) slotsA.innerHTML=renderDraftSlots(playerSkillsA, 4);
  if(slotsB) slotsB.innerHTML=renderDraftSlots(playerSkillsB, 4);

  const pool=document.getElementById('draftPool');
  if(pool){
    const showCount=Math.min(4, draftAvailable.length);
    const poolIds=draftAvailable.slice().sort(()=>Math.random()-0.5).slice(0, showCount);
    pool.innerHTML=poolIds.map(id=>{
      const sk=findSkill(id);
      return '<button class="draft-pool-btn" data-skill="'+id+'">'+
        '<span class="dp-name">'+sk.name+'</span>'+
        '<span class="dp-cost">'+sk.cost+'⚡</span>'+
        '<span class="dp-desc">'+sk.desc+'</span></button>';
    }).join('');
  }

  const info=document.getElementById('draftInfo');
  if(info) info.textContent='👉 '+draftPlayer+' 请选择第'+(draftPickCount+1)+'个技能（剩余'+(8-draftPickCount)+'个）';
}

function renderDraftSlots(skillIds, total){
  let html='';
  for(let i=0;i<total;i++){
    if(i<skillIds.length){
      const sk=findSkill(skillIds[i]);
      html+='<div class="draft-slot filled"><span>'+sk.name+'</span><span class="ds-cost">'+sk.cost+'⚡</span></div>';
    }else{
      html+='<div class="draft-slot">卡槽 '+(i+1)+'</div>';
    }
  }
  return html;
}

function handleDraftPick(skillId){
  if(!draftPhase) return;
  if(!draftAvailable.includes(skillId)) return;
  const sk=findSkill(skillId);
  if(draftPlayer==='A'){
    playerSkillsA.push(skillId);
  } else {
    playerSkillsB.push(skillId);
  }
  draftAvailable=draftAvailable.filter(id=>id!==skillId);
  draftPickCount++;
  log(draftPlayer+' 选择了【'+sk.name+'】');
  if(draftPickCount>=8){
    draftPhase=false;
    closeModal('modalDraft');
    secondaryRow.innerHTML='';
    logImportant('技能选择完成！');
    log('玩家A技能：'+getSkillNames('A'));
    log('玩家B技能：'+getSkillNames('B'));
    startTurnUI();
    return;
  }
  draftPlayer=getOpponent(draftPlayer);
  showDraftUI();
}

async function endGame(){
  if(gameOver) return;
  gameOver=true;
  updateScores();
  const scoreA=scores.A, scoreB=scores.B;
  let resultText='';
  if(scoreA>scoreB) resultText='🎉 玩家A 🦊 获胜！';
  else if(scoreB>scoreA) resultText='🎉 玩家B 🐻 获胜！';
  else resultText='🤝 平局！';
  logHighlight('════════════════════');
  logHighlight('游戏结束！');
  logHighlight('玩家A：'+scoreA+' 分 ｜ 玩家B：'+scoreB+' 分');
  logHighlight(resultText);
  logHighlight('════════════════════');
  setPrimaryDefault();
  renderAll();
  await playSfx('collect');
  showVictoryAnimation(resultText, scoreA, scoreB);
}

function showVictoryAnimation(resultText, scoreA, scoreB){
  const overlay=document.createElement('div');
  overlay.className='victory-overlay';
  overlay.innerHTML='<div class="victory-box">'+
    '<div class="victory-emoji">🏆</div>'+
    '<div class="victory-text">'+resultText+'</div>'+
    '<div class="victory-scores">🦊 玩家A：'+scoreA+' 分 ｜ 🐻 玩家B：'+scoreB+' 分</div>'+
    '<div class="victory-stats">'+
    '📊 总回合：'+turnCount+' | 💣 爆炸：'+statBombs+' | 💥 撞组：'+statCollisions+' | ⚡ 连击：'+statMaxCombo+'<br>'+
    '🃏 A抽卡：'+statDrawsA+' 技能：'+statSkillsA+' | 🃏 B抽卡：'+statDrawsB+' 技能：'+statSkillsB+
    '</div>'+
    '</div>';
  document.body.appendChild(overlay);
  requestAnimationFrame(()=>overlay.classList.add('show'));
  overlay.addEventListener('click', ()=>overlay.remove());
}
async function endTurnNormally(){
  if(gameOver) return;
  const prevPlayer=current;
  pendingMode=null;
  peekPreviewData=null;
  if(prevPlayer==='A'){
    if(mediocrityA){ mediocrityA=false; addSkillEnergy('A',4); log('玩家A 【平庸】回合结束，回复4点能量'); }
    blessing1A=false; blessing2A=false;
  } else {
    if(mediocrityB){ mediocrityB=false; addSkillEnergy('B',4); log('玩家B 【平庸】回合结束，回复4点能量'); }
    blessing1B=false; blessing2B=false;
  }
  const opponent=getOpponent(current);
  current=opponent;
  if(deck.length===0 && hands[current].length===0 && tableCards.length===0){
    endGame();
    return;
  }
  setPrimaryDefault();
  renderAll();
  const isSuppressed=current==='A'?suppressCountA:suppressCountB;
  if(isSuppressed>0){
    if(current==='A') suppressCountA=0; else suppressCountB=0;
    logHighlight(current+' 被【压制】！强制抽3张牌');
    const drawn=[];
    for(let i=0;i<3;i++){
      if(deck.length===0) break;
      drawn.push(deck.pop());
    }
    const bombs=drawn.filter(c=>c.type===T.bomb);
    const keep=drawn.filter(c=>c.type!==T.bomb);
    for(const c of keep) tableCards.push(c);
    if(bombs.length>0){ discarded+=bombs.length; log('爆炸卡 '+bombs.length+' 张被丢弃'); }
    if(tableCards.length>0){
      const cnt=await collectTableToHand(current, false);
      log(current+' 强制收牌：'+cnt+' 张');
    }
    renderAll();
    await endTurnNormally();
    return;
  }
  startTurnUI();
}

async function startLuckySequence(player){
  if(inLuckyPhase||gameOver) return;
  inLuckyPhase=true;
  effectProcessing=true;
  setPrimaryDefault();
  const luckyIdx=tableCards.length-1;
  logImportant(player+' 进入强运序列：运 = 0');
  await playSfx('lucky');
  let yun=0;

  while(true){
    await sleep(800);
    if(gameOver){ inLuckyPhase=false;effectProcessing=false;setPrimaryDefault();return; }
    const card=deck.pop();
    tableCards.push(card);
    renderAll();
    if(card.value!==null) yun+=card.value;
    logImportant(player+' 强运抽牌：'+cardLabel(card)+'，运='+yun);

    if(card.type===T.bomb){
      logImportant('运='+yun+'<10，强运中爆炸：强运及以后弃掉，前面收牌！');
      await playSfx('bomb');
      incrementSkill(player);
      await bombExplodeAnimate();
      const leftCards=tableCards.slice(0,luckyIdx);
      const rightCards=tableCards.slice(luckyIdx);
      for(const c of leftCards) placeCardIntoHand(player,c);
      discarded+=rightCards.length;
      tableCards=[];
      peekPreviewData=null;
      log(player+' 回收 '+leftCards.length+' 张，弃掉 '+rightCards.length+' 张');
      await sleep(300);
      renderAll();
      inLuckyPhase=false;effectProcessing=false;setPrimaryDefault();
      await endTurnNormally();return;
    }

    if(checkDuplicateWithNew()){
      logImportant('运='+yun+'<10，强运中撞组：台面卡牌回收进手牌！');
      await playSfx('collision');
      incrementSkill(player);
      const count=tableCards.length;
      await collectTableToHand(player);
      await sleep(1200);
      log(player+' 回收 '+count+' 张牌');
      renderAll();
      inLuckyPhase=false;effectProcessing=false;setPrimaryDefault();
      await endTurnNormally();return;
    }

    if(tableCards.length>=8){
      logImportant('运='+yun+'<10，桌面已满8张，强制收牌！');
      const count=tableCards.length;
      await collectTableToHand(player);
      renderAll();
      log(player+' 强制收牌：'+count+' 张');
      await sleep(1200);
      inLuckyPhase=false;effectProcessing=false;setPrimaryDefault();
      await endTurnNormally();return;
    }

    if(deck.length===0){
      log('牌堆耗尽，强运序列结束。');
      inLuckyPhase=false;effectProcessing=false;setPrimaryDefault();
      await endTurnNormally();return;
    }

    if(yun>=10){
      logImportant('运='+yun+' ≥10，强运触发：回收全部台面卡牌');
      await collectTableToHand(player);
      renderAll();
      await sleep(1200);
      inLuckyPhase=false;effectProcessing=false;setPrimaryDefault();
      await endTurnNormally();return;
    }
  }
}

function applySubHighlights(){
  const slots=current==='A'?Array.from(handA.querySelectorAll('.hand-slot')):Array.from(handB.querySelectorAll('.hand-slot'));
  const agg=aggregateHandCardsFixed(hands[current]);
  slots.forEach((dom,idx)=>{
    if(agg[idx]){
      dom.classList.add('highlight-slot');
      dom.style.cursor='pointer';
    }
  });
}

function showShieldModal(opponent,shieldCards){
  return new Promise((resolve)=>{
    document.getElementById('shieldTitle').textContent=opponent+' 有护盾卡！';
    document.getElementById('shieldMsg').textContent='是否使用护盾保护手牌？使用将弃掉面值最小的护盾。';
    const modal=document.getElementById('modalShield');
    const btnYes=document.getElementById('btnShieldYes');
    const btnNo=document.getElementById('btnShieldNo');
    const onYes=()=>{ modal.classList.remove('show'); btnYes.removeEventListener('click',onYes); btnNo.removeEventListener('click',onNo); resolve(true); };
    const onNo=()=>{ modal.classList.remove('show'); btnYes.removeEventListener('click',onYes); btnNo.removeEventListener('click',onNo); resolve(false); };
    btnYes.addEventListener('click',onYes);
    btnNo.addEventListener('click',onNo);
    modal.classList.add('show');
  });
}
async function handleStealEffect(){
  const opponent=getOpponent(current);
  if(hands[opponent].length===0){
    log(opponent+' 手牌为空，夺取卡无法使用，取消效果');
    return 'normal';
  }
  const shieldCards=hands[opponent].filter(c=>
    c.type===T.shield && c.value!==null && (c.value%2===1)===(activeShieldParity==='odd')
  );
  if(shieldCards.length>0){
    const use=await showShieldModal(opponent,shieldCards);
    if(use){
      shieldCards.sort((a,b)=>(a.value||0)-(b.value||0));
      const smallest=shieldCards[0];
      const idx=hands[opponent].indexOf(smallest);
      hands[opponent].splice(idx,1);
      discarded++;
      logImportant(opponent+' 使用护盾（值='+smallest.value+'），护盾弃掉，夺取无效！');
      renderAll();
      return 'normal';
    }
    log(opponent+' 选择不使用护盾');
  }
  logHighlight('夺取卡：点击对手手牌槽位夺取一张');
  startStealMode(current);
  return 'effect';
}

async function checkRightmostCardEffect(skipSwap){
  const card=tableCards[tableCards.length-1];
  if(!card) return 'normal';

  const isMediocrity=current==='A'?mediocrityA:mediocrityB;
  if(isMediocrity){
    if(current==='A') mediocrityA=false; else mediocrityB=false;
    log(current+' 【平庸】生效，卡牌 '+card.typeName+' 效果被无效化');
    return 'normal';
  }

  if(card.type===T.combo){ statComboChain++; if(statComboChain>statMaxCombo) statMaxCombo=statComboChain; logHighlight('连击卡：强制抽取下一张！'); await sleep(600); return 'continue'; }
  if(card.type===T.lucky){ renderAll(); effectProcessing=false; await startLuckySequence(current); return 'end'; }
  if(card.type===T.peek){
    if(deck.length>0){
      peekPreviewData=deck[deck.length-1];
      logHighlight('透视卡：点击预览卡牌可直接抽取 → '+peekPreviewData.typeName+(peekPreviewData.value!==null?' '+peekPreviewData.value:''));
    }else{ log('透视卡：牌堆已空，无法预览'); }
    renderAll();
    return 'normal';
  }
  if(card.type===T.steal) return handleStealEffect();
  if(card.type===T.sub){
    if(hands[current].length===0){ log(current+' 手牌为空，替身卡无法使用，取消效果'); return 'normal'; }
    logHighlight('替身卡：点击自己手牌槽位选择一组');
    startSubMode(current);
    return 'effect';
  }
  if(card.type===T.swap){
    if(skipSwap){ log('换位卡不能再次触发换位'); return 'normal'; }
    if(tableCards.length<2){ log('换位卡左侧无卡，无法换位'); return 'normal'; }
    logHighlight('换位卡：点击台面卡牌交换位置');
    startSwapMode(current);
    return 'effect';
  }
  return 'normal';
}

async function afterPlaceCheck(){
  const stateResult=await handleTableStateCheck(current);
  if(stateResult==='end') return;
  const result=await checkRightmostCardEffect();
  if(result==='continue'){ await keepDrawingCards(); return; }
  if(result==='effect'||result==='end') return;
  effectProcessing=false;
  setPrimaryDefault();
  renderAll();
}

function handleShieldProtection(player){
  let lastShieldIdx=-1;
  for(let i=tableCards.length-1;i>=0;i--){
    if(tableCards[i].type===T.shield){ lastShieldIdx=i; break; }
  }
  if(lastShieldIdx===-1) return;
  const leftCards=tableCards.slice(0,lastShieldIdx);
  for(const c of leftCards) placeCardIntoHand(player,c);
  const rightCards=tableCards.slice(lastShieldIdx);
  discarded+=rightCards.length;
  tableCards=[];
  peekPreviewData=null;
  logImportant('护盾保护！左侧 '+leftCards.length+' 张回收进手牌，护盾及右侧 '+rightCards.length+' 张弃掉');
}

async function handleTableStateCheck(player){
  const card=tableCards[tableCards.length-1];
  const isReincarnation=player==='A'?reincarnationA:reincarnationB;
  const isBlessing1=player==='A'?blessing1A:blessing1B;
  const isBlessing2=player==='A'?blessing2A:blessing2B;

  if(card.type===T.bomb){
    statBombs++;
    if(isBlessing1){
      logImportant('【护佑Ⅰ】生效，无视爆炸，强制收卡！');
      tableCards.pop(); discarded++;
      if(tableCards.length>0){
        const cnt=await collectTableToHand(player);
        log(player+' 强制收牌：'+cnt+' 张');
      }
      renderAll();
      effectProcessing=false;
      await endTurnNormally();
      return 'end';
    }
    if(isBlessing2){
      logImportant('【护佑Ⅱ】生效，爆炸时随机一组失去最大卡！');
      const lost=pickLargestFromRandomGroup(hands[player]);
      if(lost){ const li=hands[player].indexOf(lost); hands[player].splice(li,1); discarded++; logImportant(player+' 随机失去 '+lost.typeName+(lost.value!==null?' '+lost.value:'')); }
    }
    if(isReincarnation){
      logImportant('【轮回】中爆炸！');
      await playSfx('bomb');
      incrementSkill(player);
      await bombExplodeAnimate();
      await endReincarnation(player,'爆炸');
      return 'end';
    }
    logImportant('爆炸！台面全部弃掉！');
    await playSfx('bomb');
    incrementSkill(player);
    await bombExplodeAnimate();
    discardTableCards();
    renderAll();
    await sleep(300);
    effectProcessing=false;
    await endTurnNormally();
    return 'end';
  }
  if(checkDuplicateWithNew()){
    statCollisions++;
    if(isBlessing2){
      logImportant('【护佑Ⅱ】生效，无视撞组，强制收卡！');
      if(tableCards.length>0){
        const cnt=await collectTableToHand(player);
        log(player+' 强制收牌：'+cnt+' 张');
      }
      renderAll();
      effectProcessing=false;
      await endTurnNormally();
      return 'end';
    }
    if(isBlessing1){
      logImportant('【护佑Ⅰ】生效，撞组时随机一组失去最大卡！');
      const lost=pickLargestFromRandomGroup(hands[player]);
      if(lost){ const li=hands[player].indexOf(lost); hands[player].splice(li,1); discarded++; logImportant(player+' 随机失去 '+lost.typeName+(lost.value!==null?' '+lost.value:'')); }
      discardTableCards();
      renderAll();
      await sleep(300);
      effectProcessing=false;
      await endTurnNormally();
      return 'end';
    }
    if(isReincarnation){
      logImportant('【轮回】中撞组！');
      await playSfx('collision');
      incrementSkill(player);
      await endReincarnation(player,'撞组');
      return 'end';
    }
    logImportant('撞组！');
    await playSfx('collision');
    incrementSkill(player);
    const lastIdx=tableCards.length-1;
    const dupIdx=findDuplicateIndex();
    if(hasShieldOnTable()){ handleShieldProtection(player); }
    else{ discardTableCards(); }
    zoomCardAnimate(lastIdx);
    if(dupIdx>=0) zoomCardAnimate(dupIdx);
    await sleep(1200);
    renderAll();
    effectProcessing=false;
    await endTurnNormally();
    return 'end';
  }
  if(tableCards.length>=8){
    if(isReincarnation){
      logImportant('【轮回】中桌面已满8张，强制收牌！');
      const count=await collectTableToHand(player, false);
      renderAll();
      log(player+' 强制收牌：'+count+' 张');
      await sleep(1200);
      await endReincarnation(player,'收卡');
      return 'end';
    }
    logImportant('桌面已满8张，强制收牌！');
    const count=tableCards.length;
  await collectTableToHand(player);
  log(player+' 收牌：'+count+' 张');
  await playSfx('collect');
    await sleep(1200);
    effectProcessing=false;
    await endTurnNormally();
    return 'end';
  }
  return 'continue';
}

async function keepDrawingCards(){
  effectProcessing=true;
  let keep=true;
  while(keep && deck.length>0){
    const r=await drawCardFromDeck();
    if(r==='end'||r==='effect') return;
    keep=(r==='continue');
  }
  effectProcessing=false;
  setPrimaryDefault();
  renderAll();
}

async function drawCardFromDeck(){
  if(deck.length===0){ log('牌堆已空'); return 'end'; }
  const card=deck.pop();
  tableCards.push(card);
  peekPreviewData=null;
  if(current==='A') statDrawsA++; else statDrawsB++;
  const isReincarnation=current==='A'?reincarnationA:reincarnationB;
  if(isReincarnation&&card.value!==null){
    if(current==='A') reincarnationBonusA+=card.value; else reincarnationBonusB+=card.value;
    updateScores();
    log(current+' 【轮回】抽牌：'+card.typeName+' '+card.value+'（积分+'+card.value+'，当前'+scores[current]+'分）');
  } else {
    log(current+' 抽牌：'+cardLabel(card));
  }
  await playSfx('draw');
  renderAll();
  await animateDrawCardFly();
  const stateResult=await handleTableStateCheck(current);
  if(stateResult==='end') return 'end';
  if(isReincarnation) return 'normal';
  return await checkRightmostCardEffect();
}

async function playerDrawStart(){
  if(isBusy()){ log('游戏正忙，暂时不能抽卡');return; }
  if(deck.length===0){ log('牌堆已空，无法抽卡');return; }
  await keepDrawingCards();
}

async function handlePeekDraw(){
  if(!peekPreviewData || effectProcessing || gameOver) return;
  effectProcessing=true;
  const result=await drawCardFromDeck();
  if(result==='end'||result==='effect') return;
  if(result==='continue') await keepDrawingCards();
  effectProcessing=false;
  setPrimaryDefault();
  renderAll();
}

async function collect(player){
  if(isBusy()){ log('游戏正忙，暂时不能收卡'); return; }
  const isReincarnation=player==='A'?reincarnationA:reincarnationB;
  if(isReincarnation){
    if(tableCards.length===0){ log('台面为空，无牌可收，【轮回】结束'); await endReincarnation(player,'收卡'); return; }
    logImportant(player+' 【轮回】收卡！桌面卡将倒序放回牌堆');
    await endReincarnation(player,'收卡');
    return;
  }
  if(tableCards.length===0){ log('台面为空，无牌可收');return; }
  const count=tableCards.length;
  await collectTableToHand(player);
  log(player+' 收牌：'+count+' 张');
  await playSfx('collect');
  renderAll();
  await endTurnNormally();
}

function applyStealHighlights(){
  const opponent=getOpponent(current);
  const slots=opponent==='A'?Array.from(handA.querySelectorAll('.hand-slot')):Array.from(handB.querySelectorAll('.hand-slot'));
  const agg=aggregateHandCardsFixed(hands[opponent]);
  slots.forEach((dom,idx)=>{
    if(agg[idx]){
      dom.classList.add('highlight-slot');
      dom.style.cursor='pointer';
    }
  });
}

function applySwapHighlights(){
  if(tableCards.length<2) return;
  const swapIdx=pendingMode.params.swapIdx;
  tableEl.querySelectorAll('.table-card').forEach(el=>{
    if(parseInt(el.dataset.index)===swapIdx) return;
    el.classList.add('highlight-table-card');
    el.style.cursor='pointer';
  });
}

function clearHighlights(){
  handA.querySelectorAll('.hand-slot').forEach(d=>{d.classList.remove('highlight-slot');d.style.cursor='default';});
  handB.querySelectorAll('.hand-slot').forEach(d=>{d.classList.remove('highlight-slot');d.style.cursor='default';});
  tableEl.querySelectorAll('.table-card').forEach(d=>{d.classList.remove('highlight-table-card');d.style.cursor='default';});
}

function startStealMode(player){
  const opponent=getOpponent(player);
  const agg=aggregateHandCardsFixed(hands[opponent]);
  if(!agg.some(g=>g!==null)){ log(opponent+' 手牌为空，无法夺取');return; }
  pendingMode={type:T.steal,params:{opponent}};
  secondaryRow.innerHTML='<button class="btn btn-secondary" data-action="cancelMode">取消夺取</button>';
  renderHandsAggregate();
}

function startSubMode(player){
  if(!aggregateHandCardsFixed(hands[player]).some(g=>g!==null)){ log(player+' 手牌为空，无法替身');return; }
  pendingMode={type:T.sub};
  renderAll();
}

function startSwapMode(player){
  if(tableCards.length<2){ log('换位卡左侧无卡，无法换位');return; }
  pendingMode={type:T.swap,params:{swapIdx:tableCards.length-1}};
  renderAll();
}

function pickSmallestFromGroup(hand, typeKey){
  const cards=hand.filter(c=>c.type===typeKey);
  if(cards.length===0) return null;
  cards.sort((a,b)=>(a.value===null?1e9:a.value)-(b.value===null?1e9:b.value));
  return cards[0];
}
function pickLargestFromHand(hand){
  const cards=hand.filter(c=>c.value!==null);
  if(cards.length===0) return null;
  cards.sort((a,b)=>(b.value||0)-(a.value||0));
  return cards[0];
}
function pickLargestFromRandomGroup(hand){
  const groups={};
  for(const c of hand){ if(c.value===null) continue; (groups[c.type]??=[]).push(c); }
  const keys=Object.keys(groups);
  if(keys.length===0) return null;
  const randKey=keys[Math.floor(Math.random()*keys.length)];
  groups[randKey].sort((a,b)=>(b.value||0)-(a.value||0));
  return groups[randKey][0];
}

function getSkillEnergy(player){
  return player==='A'?skillValueA:skillValueB;
}

function addSkillEnergy(player, amount){
  if(player==='A'){
    skillValueA=Math.max(0,Math.min(MAX_SKILL,skillValueA+amount));
    updateSkillBar('A');
  } else {
    skillValueB=Math.max(0,Math.min(MAX_SKILL,skillValueB+amount));
    updateSkillBar('B');
  }
}

function spendSkillEnergy(player, amount){
  addSkillEnergy(player, -amount);
}

function getAvailableSkills(player){
  const playerSkills=player==='A'?playerSkillsA:playerSkillsB;
  if(skillMode===0) return SKILL_LIST;
  return SKILL_LIST.filter(s=>playerSkills.includes(s.id));
}

function findSkill(id){ return SKILL_LIST.find(s=>s.id===id); }
function getSkillNames(player){ const ids=player==='A'?playerSkillsA:playerSkillsB; return ids.map(id=>findSkill(id).name).join('、'); }
function cardLabel(c){ return c.typeName+(c.value!==null?' '+c.value:''); }
function resetSkillUI(){ clearHighlights(); pendingSkill=null; secondaryRow.innerHTML=''; }
function markSkillUsed(player){
  if(player==='A') skillUsedA=true; else skillUsedB=true;
  const btn=document.getElementById('btnSkill'+player);
  if(btn){ btn.textContent='🔒 已用'; btn.disabled=true; }
}
function startTurnUI(){
  if(current==='A') skillUsedA=false; else skillUsedB=false;
  const btnA=document.getElementById('btnSkillA');
  const btnB=document.getElementById('btnSkillB');
  if(btnA){ btnA.textContent='⚡ 技能'; btnA.disabled=(current!=='A'); }
  if(btnB){ btnB.textContent='⚡ 技能'; btnB.disabled=(current!=='B'); }
  const panelA=document.getElementById('panelA');
  const panelB=document.getElementById('panelB');
  if(panelA) panelA.classList.remove('pulse-turn');
  if(panelB) panelB.classList.remove('pulse-turn');
  const activePanel=current==='A'?panelA:panelB;
  if(activePanel){ activePanel.classList.add('pulse-turn'); setTimeout(()=>activePanel.classList.remove('pulse-turn'),600); }
  setPrimaryDefault(); renderAll(); logHighlight('轮到 '+current+' 的回合'); incrementSkill(current);
  turnCount++;
  statComboChain=0;
  log('── 第 '+turnCount+' 回合 ──');
}

function checkSkillCondition(player, skillId){
  const opp=getOpponent(player);
  switch(skillId){
    case 'stealBook': return hands[opp].length>0;
    case 'insight': return deck.length>0;
    case 'harvest': return deck.length>0;
    case 'suppress': return deck.length>0;
    case 'sacrifice1': return hands[player].length>0;
    case 'sacrifice2': return hands[player].length>0;
    case 'storm': return Math.min(hands[player].length,hands[opp].length)>4;
    case 'generosity': return hands[player].length>0 && hands[opp].length>0;
    default: return true;
  }
}

function showSkillPanel(player){
  if(current!==player){ log('不是 '+player+' 的回合，无法使用技能'); return; }
  if(effectProcessing){ log('功能卡正在发作，暂时不能使用技能'); return; }
  const skillUsed = player==='A' ? skillUsedA : skillUsedB;
  if(skillUsed){ log(player+' 本回合已使用过技能，无法再次使用'); return; }
  if(gameOver||guessPhase||draftPhase) return;
  const energy=getSkillEnergy(player);
  const skills=getAvailableSkills(player);
  const title=document.getElementById('skillModalTitle');
  if(title) title.innerHTML='<span style="font-size:28px;">⚡</span> 技能选择 — <span style="color:#e91e63;">'+player+'</span> <span style="font-size:14px;color:#8d6e63;">（能量：'+energy+'/8）</span>';
  const grid=document.getElementById('skillModalGrid');
  if(!grid) return;
  grid.innerHTML='';
  for(const sk of skills){
    const afford=energy>=sk.cost;
    const conditionMet=checkSkillCondition(player, sk.id);
    const usable=afford && conditionMet;
    let cls='skill-modal-card';
    if(!afford) cls+=' disabled';
    else if(!conditionMet) cls+=' locked';
    const card=document.createElement('div');
    card.className=cls;
    card.dataset.skill=sk.id;
    card.dataset.player=player;
    card.innerHTML='<div class="sm-header"><span class="sm-name">'+sk.name+'</span><span class="sm-cost">'+sk.cost+'⚡</span></div><div class="sm-desc">'+sk.desc+'</div>';
    if(usable){
      card.addEventListener('click',()=>{
        closeModal('modalSkill');
        executeSkill(player, sk.id);
      });
    }
    grid.appendChild(card);
  }
  openModal('modalSkill');
}

function executeSkill(player, skillId){
  const sk=findSkill(skillId);
  if(!sk) return;
  const energy=getSkillEnergy(player);
  if(energy<sk.cost){ log(player+' 能量不足！需要 '+sk.cost+'，当前 '+energy); return; }
  if(sk.needSelect){
    pendingSkill={skillId,player};
    secondaryRow.innerHTML='<span style="font-weight:bold;">请点击手牌槽位选择卡组</span> <button class="btn btn-secondary" data-action="cancelSkill">取消</button>';
    if(skillId==='generosity'){
      const ele=player==='A'?handA:handB;
      const slots=Array.from(ele.querySelectorAll('.hand-slot'));
      const agg=aggregateHandCardsFixed(hands[player]);
      slots.forEach((dom,idx)=>{ if(agg[idx]){ dom.classList.add('highlight-slot'); dom.style.cursor='pointer'; } });
    }
    return;
  }
  pendingSkill=null; secondaryRow.innerHTML='';
  if(player==='A') statSkillsA++; else statSkillsB++;
  switch(skillId){
    case 'stealBook': doStealBook(player); break;
    case 'mediocrity': doMediocrity(player); break;
    case 'insight': doInsight(player); break;
    case 'harvest': doHarvest(player); break;
    case 'blessing1': doBlessing1(player); break;
    case 'blessing2': doBlessing2(player); break;
    case 'suppress': doSuppress(player); break;
    case 'reincarnation': doReincarnation(player); break;
    case 'sacrifice1': doSacrificeCore(player,true,false); break;
    case 'sacrifice2': doSacrificeCore(player,false,true); break;
    case 'storm': doStorm(player); break;
  }
}

function doStealBook(player){
  const opp=getOpponent(player);
  if(hands[opp].length===0){ log(opp+' 手牌为空，盗书无法使用'); return; }
  const card=pickLargestFromHand(hands[opp]);
  if(!card){ log(opp+' 手牌无有效卡牌'); return; }
  markSkillUsed(player);
  spendSkillEnergy(player,5);
  const idx=hands[opp].indexOf(card);
  hands[opp].splice(idx,1); hands[player].push(card);
  logImportant(player+' 使用【盗书】！夺取了 '+opp+' 的 '+cardLabel(card)+'（最大面值）');
  renderAll();
}

function doMediocrity(player){
  markSkillUsed(player);
  spendSkillEnergy(player,3);
  if(player==='A') mediocrityA=true; else mediocrityB=true;
  logImportant(player+' 使用【平庸】！下一张卡牌效果将被无效化，回合结束后回复4能量');
}

function doInsight(player){
  if(deck.length===0){ log('牌堆已空，洞察无法使用'); return; }
  markSkillUsed(player);
  spendSkillEnergy(player,2);
  const top1=deck[deck.length-1];
  const top2=deck.length>=2?deck[deck.length-2]:null;
  let msg=player+' 使用【洞察】！牌堆顶部：'+top1.typeName+(top1.value!==null?' '+top1.value:'');
  if(top2) msg+=' | 下一张：'+top2.typeName+(top2.value!==null?' '+top2.value:'');
  else msg+=' | 牌堆仅剩一张';
  logHighlight(msg);
  peekPreviewData = tableCards.length >= 8 ? null : top1;
  renderAll();
}

async function doHarvest(player){
  if(deck.length===0){ log('牌堆已空，丰收无法使用'); return; }
  markSkillUsed(player);
  spendSkillEnergy(player,6);
  logImportant(player+' 使用【丰收】！连续抽两张卡，无视bomb/撞组');
  effectProcessing=true;
  setPrimaryDefault();
  const drawn=[];
  for(let i=0;i<2;i++){
    if(deck.length===0){ log('牌堆已空，丰收中断'); break; }
    const card=deck.pop();
    drawn.push(card);
    log(player+' 丰收抽牌：'+cardLabel(card));
    await playSfx('draw');
  }
  const bombs=drawn.filter(c=>c.type===T.bomb);
  const keep=drawn.filter(c=>c.type!==T.bomb);
  for(const c of keep) tableCards.push(c);
  if(bombs.length>0){ discarded+=bombs.length; log('爆炸卡 '+bombs.length+' 张被丢弃（不可收）'); }
  peekPreviewData=null;
  renderAll();
  const count=await collectTableToHand(player, false);
  log(player+' 强制收牌：'+count+' 张');
  await playSfx('collect');
  renderAll();
  effectProcessing=false;
  await endTurnNormally();
}

function doBlessing1(player){
  markSkillUsed(player);
  spendSkillEnergy(player,3);
  if(player==='A') blessing1A=true; else blessing1B=true;
  logImportant(player+' 使用【护佑Ⅰ】！本回合无视爆炸，但撞组时随机一组失去最大卡');
}

function doBlessing2(player){
  markSkillUsed(player);
  spendSkillEnergy(player,3);
  if(player==='A') blessing2A=true; else blessing2B=true;
  logImportant(player+' 使用【护佑Ⅱ】！本回合无视撞组，但爆炸时随机一组失去最大卡');
}

function doSuppress(player){
  if(deck.length===0){ log('牌堆已空，压制无法使用'); return; }
  markSkillUsed(player);
  spendSkillEnergy(player,3);
  const opp=getOpponent(player);
  if(opp==='A') suppressCountA=3; else suppressCountB=3;
  logImportant(player+' 使用【压制】！'+opp+' 下回合强制抽3张牌（爆炸卡丢弃），然后结束回合');
}

function doReincarnation(player){
  markSkillUsed(player);
  spendSkillEnergy(player,5);
  if(player==='A') reincarnationA=true; else reincarnationB=true;
  logImportant(player+' 使用【轮回】！每抽一张卡积分增加，直到撞组/爆炸/收卡结束');
  log('桌面卡将在结束时倒序放回牌堆；收卡结束时可选一张加入手牌并再记一次加分');
}

function doSacrificeCore(player, giveEnergy, oppEnergy){
  if(hands[player].length===0){ log(player+' 手牌为空，献祭无法使用'); return; }
  markSkillUsed(player);
  spendSkillEnergy(player,2);
  const idx=Math.floor(Math.random()*hands[player].length);
  const card=hands[player].splice(idx,1)[0];
  discarded++;
  if(giveEnergy) addSkillEnergy(player,3);
  if(oppEnergy) addSkillEnergy(getOpponent(player),-3);
  const label=giveEnergy?'获得3能量':'，对方减少3能量';
  logImportant(player+' 使用【献祭'+(giveEnergy?'Ⅰ':'Ⅱ')+'】！弃掉 '+cardLabel(card)+label);
  renderAll();
}

function doStorm(player){
  const opp=getOpponent(player);
  const minLen=Math.min(hands[player].length,hands[opp].length);
  const target=4;
  if(minLen<=target){ log('手牌最少方≤4张，风暴无效果'); return; }
  markSkillUsed(player);
  spendSkillEnergy(player,6);
  const lose=minLen-target;
  let turn=opp;
  for(let i=0;i<lose*2;i++){
    if(hands[turn].length===0){ turn=turn==='A'?'B':'A'; continue; }
    const idx=Math.floor(Math.random()*hands[turn].length);
    const card=hands[turn].splice(idx,1)[0];
    discarded++;
    log(turn+' 随机弃掉 '+cardLabel(card));
    turn=turn==='A'?'B':'A';
  }
  logImportant(player+' 使用【风暴】！双方轮流弃牌至最少方为'+target+'张');
  renderAll();
}

async function handlePendingGenerosity(slotEl){
  const player=pendingSkill.player;
  const slotIdx=parseInt(slotEl.dataset.slot);
  const sk=findSkill('generosity');
  if(hands[player].length===0){ log(player+' 手牌为空，慷慨无法使用'); resetSkillUI(); return; }
  const opp=getOpponent(player);
  if(hands[opp].length===0){ log(opp+' 手牌为空，慷慨无法使用'); resetSkillUI(); return; }
  const energy=getSkillEnergy(player);
  if(energy<sk.cost){ log(player+' 能量不足'); resetSkillUI(); return; }
  const chosen=pickSmallestFromGroup(hands[player],fixedSlotOrder[slotIdx].key);
  if(!chosen){ log('该卡组无卡牌'); return; }
  spendSkillEnergy(player,sk.cost);
  markSkillUsed(player);
  if(player==='A') statSkillsA++; else statSkillsB++;
  const myIdx=hands[player].indexOf(chosen);
  hands[player].splice(myIdx,1); hands[opp].push(chosen);
  logImportant(player+' 使用【慷慨】！将 '+chosen.typeName+(chosen.value!==null?' '+chosen.value:'')+'（'+fixedSlotOrder[slotIdx].key+'组最小面值）给予 '+opp);
  const lost=pickLargestFromRandomGroup(hands[opp]);
  if(lost&&lost!==chosen){
    const lostIdx=hands[opp].indexOf(lost);
    hands[opp].splice(lostIdx,1); discarded++;
    logImportant(opp+' 随机失去 '+lost.typeName+(lost.value!==null?' '+lost.value:'')+'（随机卡组最大面值）');
  }else{ log(opp+' 无其他卡牌可失去'); }
  resetSkillUI();
  renderAll();
}

async function endReincarnation(player, triggeredBy){
  if(player==='A') reincarnationA=false; else reincarnationB=false;
  const savedCards=tableCards.slice();
  for(let i=tableCards.length-1;i>=0;i--){
    deck.push(tableCards[i]);
  }
  tableCards=[]; peekPreviewData=null;
  logImportant(player+' 【轮回】结束（'+triggeredBy+'），'+savedCards.length+' 张桌面卡倒序放回牌堆');
  if(triggeredBy==='收卡' && savedCards.length>0){
    await showReincarnationPick(player, savedCards);
  }
  renderAll();
  effectProcessing=false;
  await endTurnNormally();
}

function showReincarnationPick(player, savedCards){
  return new Promise((resolve)=>{
    const cardsWithValue=savedCards.filter(c=>c.value!==null).slice(0,8);
    if(cardsWithValue.length===0){ resolve(); return; }
    secondaryRow.innerHTML='<span style="font-weight:bold;">【轮回】选择一张桌面卡加入手牌并加分</span> <button class="btn btn-secondary" data-action="cancelReincarnation">跳过</button>';
    pendingSkill={skillId:'reincarnation_pick',player,cardsBack:cardsWithValue};
    tableCards.push(...cardsWithValue);
    renderTable();
    tableEl.querySelectorAll('.table-card').forEach(el=>{
      el.classList.add('highlight-table-card');
      el.style.cursor='pointer';
    });
    const origClick=async(e)=>{
      const tc=e.target.closest('.table-card.highlight-table-card');
      if(tc){
        const idx=parseInt(tc.dataset.index);
        const card=tableCards[idx];
        tableCards=tableCards.filter(c=>c!==card);
        hands[player].push(card);
        scores[player]+=(card.value||0);
        updateScores();
        logImportant(player+' 选择 '+cardLabel(card)+' 加入手牌，再记一次加分（+'+card.value+'）');
        resetSkillUI();
        document.removeEventListener('click',origClick);
        renderAll();
        resolve();
      }
    };
    document.addEventListener('click',origClick);
    setTimeout(()=>{
      if(pendingSkill&&pendingSkill.skillId==='reincarnation_pick'){
        document.removeEventListener('click',origClick);
        resetSkillUI();
        renderAll(); resolve();
      }
    },30000);
  });
}

function toggleLog(){
  const logEl=document.getElementById('log');
  const btn=document.getElementById('btnLogToggle');
  const collapsed=logEl.classList.toggle('collapsed');
  btn.textContent=collapsed?'📋':'📋';
  btn.title=collapsed?'展开日志':'收起日志';
}

const BUTTON_ACTIONS = {
  btnStart: ()=>openCustomModal(),
  btnReset: ()=>{ initGame(); log('游戏已重置'); },
  btnRules: ()=>openModal('modalRules'),
  btnSettings: ()=>openModal('modalSettings'),
  btnScoreMode: ()=>openModal('modalGame'),
  btnLogToggle: ()=>toggleLog(),
  btnConfirmCustom: ()=>confirmCustomStart(),
  btnSkillA: ()=>showSkillPanel('A'),
  btnSkillB: ()=>showSkillPanel('B'),

};

function openModal(id){
  const modal=document.getElementById(id);
  if(id==='modalGame'){
    showGameModeTab('score');
    updateScoreToggleUI();
    updateSkillToggleUI();
  }
  modal.classList.add('show');
}

function closeModal(id){
  document.getElementById(id).classList.remove('show');
  if(id==='modalSettings') stopBgmAbout();
}

function showGameModeTab(tabName){
  const modal=document.getElementById('modalGame');
  modal.querySelectorAll('.modal-tab').forEach(t=>t.classList.toggle('active', t.dataset.tab===tabName));
  const sp=document.getElementById('score-panel');
  const kp=document.getElementById('skill-panel');
  if(sp) sp.style.display=tabName==='score'?'block':'none';
  if(kp) kp.style.display=tabName==='skill'?'block':'none';
  if(tabName==='skill') renderSkillPreview();
}

function renderSkillPreview(){
  const container=document.getElementById('skillListPreview');
  if(!container) return;
  let html='<h4>⚡ 全部 12 个技能</h4><div class="skill-preview-grid">';
  for(const sk of SKILL_LIST){
    html+='<div class="skill-preview-item"><span class="sp-cost">'+sk.cost+'⚡</span><span class="sp-name">'+sk.name+'</span><span class="sp-desc">'+sk.desc+'</span></div>';
  }
  html+='</div>';
  container.innerHTML=html;
}

function updateScoreToggleUI(){
  const t1=document.getElementById('toggleScore1');
  const t2=document.getElementById('toggleScore2');
  if(t1) t1.classList.toggle('active', scoreMode===1);
  if(t2) t2.classList.toggle('active', scoreMode===2);
  const detail=document.getElementById('scoreDetail');
  if(detail){
    detail.textContent=scoreMode===1
      ?'每个卡组取面值最高分，所有卡组分数累加。单张卡牌：分数×2；双倍卡组：该组分数×2。'
      :'每个卡组取面值最高分+最低分，所有卡组分数累加。单张卡牌：分数×2；双倍卡组：该组分数×2。';
  }
}

function updateSkillToggleUI(){
  const t0=document.getElementById('toggleSkill0');
  const t1=document.getElementById('toggleSkill1');
  const t2=document.getElementById('toggleSkill2');
  if(t0) t0.classList.toggle('active', skillMode===0);
  if(t1) t1.classList.toggle('active', skillMode===1);
  if(t2) t2.classList.toggle('active', skillMode===2);
}

function switchScoreMode(mode){
  scoreMode=mode;
  updateScoreToggleUI();
  closeModal('modalGame');
  logImportant('记分模式切换为：模式 '+mode+'（'+(mode===1?'最高分之和':'最高分+最低分之和')+'），自动重开');
  initGame();
}

function switchSkillMode(mode){
  skillMode=mode;
  updateSkillToggleUI();
  closeModal('modalGame');
  const names=['全技能','随机分配4个','轮流选择4个'];
  logImportant('技能模式切换为：'+names[mode]+'，自动重开');
  initGame();
}

function switchModalTab(modalId, tabName){
  if(modalId==='modalGame'){
    showGameModeTab(tabName);
    return;
  }
  const modal=document.getElementById(modalId);
  modal.querySelectorAll('.modal-tab').forEach(t=>t.classList.toggle('active', t.dataset.tab===tabName));
  modal.querySelectorAll('.modal-panel').forEach(p=>p.classList.toggle('active', p.id===tabName));
}

function openCustomModal(){
  renderCustomGrid();
  addCustomBtnListeners();
  openModal('modalCustom');
}

function renderCustomGrid(){
  const grid=document.getElementById('customGrid');
  const allTypes=[...fixedSlotOrder,{key:T.bomb,name:'💣 爆炸卡'}];
  let html='';
  for(const t of allTypes){
    const count=cardCounts[t.key];
    const desc=cardDescriptions[t.key];
    const isShield=t.key===T.shield;
    const delta=isShield?2:1;
    html+='<div class="custom-row">'+
      '<span class="custom-name">'+t.name+'</span>'+
      '<span class="custom-desc">'+desc+'</span>'+
      '<div class="custom-count-wrap">'+
        '<button class="custom-btn" data-type="'+t.key+'" data-delta="'+-delta+'"'+(count<=0?' disabled':'')+'>−</button>'+
        '<span class="custom-count">'+count+'</span>'+
        '<button class="custom-btn" data-type="'+t.key+'" data-delta="'+delta+'">+</button>'+
      '</div>'+
    '</div>';
  }
  grid.innerHTML=html;
}

function adjustCardCount(type, delta){
  cardCounts[type] = Math.max(0, (cardCounts[type]||0)+delta);
  renderCustomGrid();
  addCustomBtnListeners();
}

function addCustomBtnListeners(){
  document.querySelectorAll('#customGrid .custom-btn').forEach(btn=>{
    btn.onclick=()=>adjustCardCount(btn.dataset.type, parseInt(btn.dataset.delta));
  });
}

function confirmCustomStart(){
  closeModal('modalCustom');
  logImportant('自定义卡组配置完成，游戏开始！');
  initGame();
}

const DATA_ACTIONS = {
  draw: (player)=>{ if(player!==current) log('不是 '+player+' 的回合，无法操作'); else playerDrawStart(); },
  collect: (player)=>{ if(player!==current) log('不是 '+player+' 的回合，无法操作'); else collect(current); },
  restart: ()=>initGame(),
  cancelMode: ()=>{ clearHighlights(); pendingMode=null; setPrimaryDefault(); },
  cancelSkill: ()=>{ resetSkillUI(); },
  cancelReincarnation: ()=>{ resetSkillUI(); renderAll(); },
  showSteal: ()=>startStealMode(current),
  showSub: ()=>startSubMode(current),
  showSwap: ()=>startSwapMode(current),
};

document.addEventListener('click',async (e)=>{
  const modalTab=e.target.closest('.modal-tab');
  if(modalTab){
    const tabName=modalTab.dataset.tab;
    if(tabName==='score'||tabName==='skill'){
      switchModalTab('modalGame', tabName);
    }else{
      const modalId=modalTab.closest('.modal-overlay').id;
      switchModalTab(modalId, tabName);
      if(tabName==='settings-about'){
        if(bgmPlaying){
          bgmSavedIdx=bgmIdx; bgmWasPlaying=true;
        }
        const hiddenIdx=BGM_TRACKS.findIndex(t=>t.hidden);
        if(hiddenIdx!==-1) playBgmTrack(hiddenIdx);
      }else{
        stopBgmAbout();
      }
    }
    return;
  }

  const settingsToggle=e.target.closest('.settings-toggle');
  if(settingsToggle){
    if(settingsToggle.dataset.score){
      switchScoreMode(parseInt(settingsToggle.dataset.score));
    }
    if(settingsToggle.dataset.skill){
      switchSkillMode(parseInt(settingsToggle.dataset.skill));
    }
    return;
  }

  const modalClose=e.target.closest('.modal-close');
  if(modalClose){ closeModal(modalClose.dataset.close); return; }

  if(e.target.classList.contains('modal-overlay') && e.target.classList.contains('show')){
    if(e.target.id==='modalSettings') stopBgmAbout();
    e.target.classList.remove('show');
    return;
  }

  if(gameOver) return;

  const peekEl=e.target.closest('#peekPreview');
  if(peekEl && peekPreviewData && !effectProcessing){ handlePeekDraw(); return; }

  if(pendingMode){
    const slotEl=e.target.closest('.hand-slot.highlight-slot');
    if(pendingMode.type===T.steal && slotEl){
      await handlePendingSteal(slotEl);
      return;
    }
    if(pendingMode.type===T.sub && slotEl){
      await handlePendingSub(slotEl);
      return;
    }
    if(pendingMode.type===T.swap){
      const tableCardEl=e.target.closest('.table-card.highlight-table-card');
      if(tableCardEl){ await handlePendingSwap(tableCardEl); return; }
    }
    return;
  }

  if(pendingSkill){
    const slotEl=e.target.closest('.hand-slot.highlight-slot');
    if(pendingSkill.skillId==='generosity' && slotEl){
      await handlePendingGenerosity(slotEl);
      return;
    }
    if(pendingSkill.skillId==='reincarnation_pick') return;
    return;
  }

  const btn=e.target.closest('button');
  if(!btn) return;
  if(isBusy() && !btn.classList.contains('draft-btn') && !btn.classList.contains('draft-pool-btn') && !btn.dataset.guess && !btn.id.startsWith('btnLogToggle')) return;

  if(btn.classList.contains('draft-btn') && btn.dataset.skill){
    handleDraftPick(btn.dataset.skill);
    return;
  }

  if(btn.classList.contains('draft-pool-btn') && btn.dataset.skill){
    handleDraftPick(btn.dataset.skill);
    return;
  }

  if(BUTTON_ACTIONS[btn.id]){ BUTTON_ACTIONS[btn.id](); return; }

  if(btn.classList.contains('skill-btn') && btn.dataset.skill && btn.dataset.player){
    executeSkill(btn.dataset.player, btn.dataset.skill);
    return;
  }

  if(btn.dataset.guess){
    const [who,which]=btn.dataset.guess.split(',');
    handleFirstPlayerGuess(who,which);
    return;
  }

  if(btn.dataset.action){
    const fn=DATA_ACTIONS[btn.dataset.action];
    if(fn){ fn(btn.dataset.player); return; }
  }
});

async function handlePendingSteal(slotEl){
  const slotIdx=parseInt(slotEl.dataset.slot);
  const opponent=pendingMode.params.opponent;
  const chosen=pickSmallestFromGroup(hands[opponent], fixedSlotOrder[slotIdx].key);
  if(!chosen) return;
  const idx=hands[opponent].indexOf(chosen);
  hands[opponent].splice(idx,1);
  tableCards.push(chosen);
  logImportant(current+' 夺取了 '+opponent+' 的 '+chosen.typeName+(chosen.value!==null?' '+chosen.value:'')+'（'+fixedSlotOrder[slotIdx].key+'组，最小面值）');
  clearHighlights(); pendingMode=null;
  renderAll();
  await animateCardToTable(slotEl);
  await afterPlaceCheck();
}

async function handlePendingSub(slotEl){
  const slotIdx=parseInt(slotEl.dataset.slot);
  const chosen=pickSmallestFromGroup(hands[current], fixedSlotOrder[slotIdx].key);
  if(!chosen) return;
  const idx=hands[current].indexOf(chosen);
  hands[current].splice(idx,1);
  tableCards.push(chosen);
  logImportant(current+' 替身：从手牌抽取 '+chosen.typeName+(chosen.value!==null?' '+chosen.value:'')+'（'+fixedSlotOrder[slotIdx].key+'组，最小面值）');
  clearHighlights(); pendingMode=null;
  renderAll();
  await animateCardToTable(slotEl);
  await afterPlaceCheck();
}

async function handlePendingSwap(tableCardEl){
  const idx=parseInt(tableCardEl.dataset.index);
  const swapIdx=pendingMode.params.swapIdx;
  if(idx===swapIdx){ log('不能选择换位卡自身');return; }
  const card1=document.getElementById('table-card-'+idx);
  const card2=document.getElementById('table-card-'+swapIdx);
  const rect1=card1?card1.getBoundingClientRect():null;
  const rect2=card2?card2.getBoundingClientRect():null;
  [tableCards[idx],tableCards[swapIdx]]=[tableCards[swapIdx],tableCards[idx]];
  logImportant(current+' 换位：'+tableCards[swapIdx].typeName+' ↔ 换位卡');
  clearHighlights(); pendingMode=null;
  renderAll();
  if(rect1&&rect2) await animateSwapCards(idx,swapIdx,rect1,rect2);
  await checkRightmostCardEffect(true);
  if(!effectProcessing) return;
  effectProcessing=false;
  setPrimaryDefault();
  renderAll();
}

let bgmAutoStarted = false;
let bgmSavedIdx = -1, bgmWasPlaying = false;
function stopBgmAbout(){
  const hiddenIdx=BGM_TRACKS.findIndex(t=>t.hidden);
  if(hiddenIdx!==-1 && bgmPlaying && bgmIdx===hiddenIdx){
    stopBgm();
    if(bgmWasPlaying && bgmSavedIdx>=0){
      bgmIdx=bgmSavedIdx;
      bgmSavedIdx=-1; bgmWasPlaying=false;
      playBgmTrack(bgmIdx);
    }
  }
}
function startRandomBgm(){
  if(bgmAutoStarted) return;
  bgmAutoStarted = true;
  if(!audioCtx){ initAudioSystem(); }
  if(!audioCtx) return;
  if(audioCtx.state==='suspended'){ audioCtx.resume().catch(()=>{}); }
  const visible=BGM_TRACKS.reduce((a,t,i)=>{if(!t.hidden)a.push(i);return a;},[]);
  bgmIdx = visible[Math.floor(Math.random()*visible.length)];
  playBgmTrack(bgmIdx);
  renderBgmTracklist();
  logHighlight('🎵 随机播放：'+BGM_TRACKS[bgmIdx].name);
}

window.addEventListener('load',()=>{
  initGame();
  initAudioSystem();
  initSettingsUI();
  document.addEventListener('click', startRandomBgm, {once:true});
});

/* ========== 音频系统 ========== */
let audioCtx=null, bgmGain=null, bgmOsc=[], bgmPlaying=false, bgmVolume=0.5;
let bgmIdx=0, bgmTimeout=null, bgmNoteIdx=0, bgmTotalNotes=0, bgmProgressTimer=null;

const BGM_TRACKS=[
  {name:'🎵 欢乐颂 — 贝多芬',dur:'0:35',notes:[
    [659,330,392],659,698,784, [784,247,294],698,659,587, [523,330,392],523,587,659, [659,247,294],587,587,587,
    [659,330,392],659,698,784, [784,247,294],698,659,587, [523,330,392],523,587,659, [587,247,294],523,523,523,
    [587,175,220],587,659,523, [587,247,294],659,698,659, [523,330,392],587,659,698, [659,247,294],587,523,587,
    [659,330,392],659,698,784, [784,247,294],698,659,587, [523,330,392],523,587,659, [587,247,294],523,523,523,
    [1319,330,392],1319,1397,1568, [1568,247,294],1397,1319,1175, [1047,330,392],1047,1175,1319, [1319,247,294],1175,1175,1175,
    [1319,330,392],1319,1397,1568, [1568,247,294],1397,1319,1175, [1047,330,392],1047,1175,1319, [1175,247,294],1047,1047,1047,
    [1175,175,220],1175,1319,1047, [1175,247,294],1319,1397,1319, [1047,330,392],1175,1319,1397, [1319,247,294],1175,1047,1175,
    [1319,330,392],1319,1397,1568, [1568,247,294],1397,1319,1175, [1047,330,392],1047,1175,1319, [1175,247,294],1047,1047,1047,
    [784,330,392],784,698,659, [784,330,392],784,698,659, [587,247,294],523,587,659, [784,330,392],659,587,523,
    [523,330,392],523,587,659, [784,330,392],784,698,659, [587,247,294],523,587,659, [523,330,392],523,523,523
  ],tempo:0.22},
  {name:'🐱 跳跃猫咪',dur:'0:45',notes:[[523,330,392],659,784,659,[523,262,330],440,392,523,[587,220,262],659,523,440,[392,247,294],349,330,392],tempo:0.18},
  {name:'🐱 毛球圆舞曲',dur:'0:50',notes:[[440,330,392],523,587,659,[784,247,294],880,784,659,[587,262,330],523,440,392,[349,220,262],330,294,330],tempo:0.16},
  {name:'🐱 午后阳光',dur:'0:42',notes:[[392,330,392],440,523,392,[440,262,330],523,587,523,[440,220,262],392,349,330,[294,247,294],330,349,392],tempo:0.2},
  {name:'🐱 小鱼干之歌',dur:'0:48',notes:[[330,330,392],392,440,494,[523,247,294],587,523,494,[440,262,330],392,440,494,[523,220,262],440,392,330],tempo:0.17},
  {name:'🐱 窗台小憩',dur:'0:38',notes:[[587,262,330],523,494,440,[392,247,294],349,330,349,[392,220,262],440,494,523,[587,330,392],659,587,523],tempo:0.19},
  {name:'🎹 晨光',dur:'1:00',notes:[[262,330,392],330,392,330,[262,247,294],330,392,523,[392,262,330],330,262,294,[330,220,262],262,220,262],tempo:0.35},
  {name:'🎹 星空漫步',dur:'0:55',notes:[[330,262,330],392,440,392,[330,220,262],294,262,294,[330,330,392],392,440,523,[440,247,294],392,330,294],tempo:0.3},
  {name:'🎹 静谧之湖',dur:'0:48',notes:[[196,330,392],262,330,262,[196,196,247],262,330,392,[330,262,330],262,196,220,[247,220,262],262,294,330],tempo:0.32},
  {name:'🎹 雨后初晴',dur:'0:52',notes:[[294,220,262],349,392,440,[349,247,294],392,440,523,[440,330,392],392,349,294,[262,262,330],294,330,349],tempo:0.33},
  {name:'🎹 远山淡影',dur:'0:44',notes:[[220,262,330],262,294,330,[392,247,294],330,294,262,[220,220,262],247,262,294,[330,330,392],262,220,196],tempo:0.36},
  {name:'🎻 小步舞曲',dur:'1:10',notes:[[392,330,392],440,494,523,[587,247,294],523,494,440,[392,330,392],440,494,523,[587,247,294],659,587,523,[494,330,392],440,392,349,[330,247,294],349,392,440],tempo:0.22},
  {name:'🎻 月光奏鸣曲',dur:'1:05',notes:[[262,262,330],330,349,392,[440,220,262],392,349,330,[262,330,392],330,349,392,[349,247,294],330,262,294,[330,330,392],262,247,262],tempo:0.25},
  {name:'🎻 春之圆舞曲',dur:'0:55',notes:[[523,330,392],587,659,784,[880,247,294],784,659,587,[523,262,330],494,523,587,[659,220,262],587,523,494,[440,247,294],392,349,330],tempo:0.2},
  {name:'🎻 G弦咏叹调',dur:'1:02',notes:[[196,330,392],262,330,349,[392,262,330],440,494,523,[494,220,262],440,392,349,[330,247,294],294,262,330,[294,330,392],262,247,220,[196,262,330],247,262,294],tempo:0.24},
  {name:'🎻 卡农片段',dur:'0:58',notes:[[262,330,392],330,392,440,[523,247,294],440,392,330,[262,262,330],330,392,440,[523,196,247],587,523,440,[392,220,262],440,523,494,[440,330,392],392,349,330],tempo:0.21},
  {name:'🌸 穿越时空的思恋',dur:'0:34',hidden:true,notes:[
    [440,262,330],494,523,587, [392,247,294],587,523,494, [349,220,262],392,440,523, [392,247,294],494,494,494,
    [659,330,392],698,784,880, [587,349,440],698,659,587, [440,262,330],494,523,587, [659,330,392],659,659,659,
    [587,349,440],659,698,784, [349,220,262],698,659,587, [440,262,330],494,440,523, [349,220,262],698,698,698,
    [784,349,440],880,988,1047, [523,330,392],1047,988,880, [587,349,440],698,784,880, [659,330,392],988,988,988,
    [440,262,330],494,523,587, [392,247,294],587,523,494, [349,220,262],392,440,523, [392,247,294],494,494,494,
    [523,330,392],587,659,784, [440,262,330],784,659,587, [440,262,330],494,440,494, [440,262,330],523,523,523
  ],tempo:0.35},
];

async function playSfx(type){
  if(!audioCtx){ initAudioSystem(); }
  if(!audioCtx) return;
  if(audioCtx.state==='suspended'){ await audioCtx.resume(); }
  const now=audioCtx.currentTime;
  switch(type){
    case 'draw':{
      const o=audioCtx.createOscillator(); const g=audioCtx.createGain();
      o.type='sine'; o.frequency.setValueAtTime(1200,now); o.frequency.exponentialRampToValueAtTime(800,now+0.05);
      g.gain.setValueAtTime(0.12,now); g.gain.exponentialRampToValueAtTime(0.001,now+0.08);
      o.connect(g); g.connect(audioCtx.destination); o.start(now); o.stop(now+0.1);
    }break;
    case 'collect':{
      [523,659,784].forEach((f,i)=>{
        const o=audioCtx.createOscillator(); const g=audioCtx.createGain();
        o.type='triangle'; o.frequency.value=f;
        const t=now+i*0.08;
        g.gain.setValueAtTime(0.12,t); g.gain.exponentialRampToValueAtTime(0.001,t+0.15);
        o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t+0.15);
      });
    }break;
    case 'bomb':{
      const bufferSize=audioCtx.sampleRate*0.3;
      const buffer=audioCtx.createBuffer(1,bufferSize,audioCtx.sampleRate);
      const data=buffer.getChannelData(0);
      for(let i=0;i<bufferSize;i++){ data[i]=(Math.random()*2-1)*Math.pow(1-i/bufferSize,2); }
      const src=audioCtx.createBufferSource(); src.buffer=buffer;
      const g=audioCtx.createGain(); const filter=audioCtx.createBiquadFilter();
      filter.type='lowpass'; filter.frequency.setValueAtTime(400,now); filter.frequency.exponentialRampToValueAtTime(50,now+0.3);
      g.gain.setValueAtTime(0.25,now); g.gain.exponentialRampToValueAtTime(0.001,now+0.3);
      src.connect(filter); filter.connect(g); g.connect(audioCtx.destination); src.start(now); src.stop(now+0.3);
    }break;
    case 'collision':{
      [300,350].forEach(f=>{
        const o=audioCtx.createOscillator(); const g=audioCtx.createGain();
        o.type='square'; o.frequency.value=f;
        g.gain.setValueAtTime(0.1,now); g.gain.exponentialRampToValueAtTime(0.001,now+0.15);
        o.connect(g); g.connect(audioCtx.destination); o.start(now); o.stop(now+0.15);
      });
    }break;
    case 'lucky':{
      for(let i=0;i<5;i++){
        const o=audioCtx.createOscillator(); const g=audioCtx.createGain();
        o.type='sine'; o.frequency.value=800+Math.random()*1200;
        const t=now+Math.random()*0.3;
        g.gain.setValueAtTime(0.07,t); g.gain.exponentialRampToValueAtTime(0.001,t+0.1);
        o.connect(g); g.connect(audioCtx.destination); o.start(t); o.stop(t+0.1);
      }
    }break;
  }
}

function initAudioSystem(){
  try{
    if(audioCtx) return;
    audioCtx=new(window.AudioContext||window.webkitAudioContext)();
    bgmGain=audioCtx.createGain();
    bgmGain.gain.value=bgmVolume;
    bgmGain.connect(audioCtx.destination);
  }catch(e){console.warn('AudioContext init failed:',e);}
}

function stopBgm(){
  bgmOsc.forEach(o=>{try{o.stop()}catch(e){}});
  bgmOsc=[];
  if(bgmTimeout){clearTimeout(bgmTimeout);bgmTimeout=null;}
  if(bgmProgressTimer){clearInterval(bgmProgressTimer);bgmProgressTimer=null;}
  bgmPlaying=false;
  updateBgmUI();
}

function playBgmTrack(idx){
  stopBgm();
  if(!audioCtx){initAudioSystem();}
  if(!audioCtx) return;
  if(audioCtx.state==='suspended'){
    audioCtx.resume().then(()=>{
      playBgmTrackInner(idx);
    }).catch(()=>{});
    return;
  }
  playBgmTrackInner(idx);
}
function playBgmTrackInner(idx){
  bgmIdx=idx; bgmNoteIdx=0;
  let track=BGM_TRACKS[idx];
  let notes=track.notes, tempo=track.tempo;
  bgmTotalNotes=notes.length;
  function playNext(){
    if(!bgmPlaying) return;
    const loopSec = notes.length * tempo;      // 单次循环时长
    const elapsedSec = (bgmNoteIdx/notes.length) * loopSec;  // 已播放时长
    if(bgmNoteIdx>0 && bgmNoteIdx%notes.length===0){
      if(elapsedSec >= 20 && Math.random() < 0.9){
        const visible=BGM_TRACKS.reduce((a,t,i)=>{if(!t.hidden)a.push(i);return a;},[]);
        if(visible.length>1){
          let newIdx=visible[Math.floor(Math.random()*visible.length)];
          while(newIdx===bgmIdx) newIdx=visible[Math.floor(Math.random()*visible.length)];
          bgmIdx=newIdx; bgmNoteIdx=0;
          track=BGM_TRACKS[bgmIdx];
          notes=track.notes; tempo=track.tempo;
          bgmTotalNotes=notes.length;
          updateBgmUI();
          playNext();
          return;
        }
      }
    }
    const noteData=notes[bgmNoteIdx%notes.length];
    const freqs=Array.isArray(noteData)?noteData:[noteData];
    const isChord=Array.isArray(noteData);
    freqs.forEach(freq=>{
      const osc=audioCtx.createOscillator();
      const gain=audioCtx.createGain();
      osc.type=isChord?'sine':'triangle';
      osc.frequency.value=freq;
      gain.gain.value=0;
      gain.gain.linearRampToValueAtTime(isChord?0.07:0.15,tempo*0.05+audioCtx.currentTime);
      gain.gain.linearRampToValueAtTime(0,tempo*0.7+audioCtx.currentTime);
      osc.connect(gain); gain.connect(bgmGain);
      osc.start(); osc.stop(audioCtx.currentTime+tempo*0.8);
      bgmOsc.push(osc);
    });
    bgmNoteIdx++;
    updateBgmProgress();
    bgmTimeout=setTimeout(playNext,tempo*1000);
  }
  bgmPlaying=true;
  playNext();
  bgmProgressTimer=setInterval(updateBgmProgress,200);
  updateBgmUI();
}

function updateBgmProgress(){
  const fill=document.getElementById('bgmProgressFill');
  if(fill){
    const pct=bgmPlaying?Math.min(100,((bgmNoteIdx%bgmTotalNotes)/bgmTotalNotes)*100):0;
    fill.style.width=pct+'%';
  }
}

function toggleBgm(){
  if(bgmPlaying){stopBgm();}else{playBgmTrack(bgmIdx);}
}

function setBgmVolume(val){
  bgmVolume=val/100;
  if(bgmGain) bgmGain.gain.value=bgmVolume;
  const el=document.getElementById('volumeVal');
  if(el) el.textContent=val+'%';
}

function updateBgmUI(){
  const playBtn=document.getElementById('bgmPlay');
  const nowEl=document.getElementById('bgmNow');
  if(playBtn) playBtn.textContent=bgmPlaying?'||':'▶';
  if(nowEl){
    nowEl.textContent=bgmPlaying?BGM_TRACKS[bgmIdx].name:'未播放';
  }
  renderBgmTracklist();
}

function renderBgmTracklist(){
  const list=document.getElementById('bgmTracklist');
  if(!list) return;
  list.innerHTML=BGM_TRACKS.filter(t=>!t.hidden).map((t,i)=>{
    const tIdx=BGM_TRACKS.indexOf(t);
    return '<div class="bgm-track'+(bgmPlaying&&bgmIdx===tIdx?' playing':'')+'" data-bgm-idx="'+tIdx+'">'+
    '<span class="track-num">'+(i+1)+'</span>'+
    '<span class="track-name">'+t.name+'</span>'+
    '<span class="track-dur">'+t.dur+'</span></div>';
  }).join('');
}

/* ========== 设置界面交互 ========== */
function initSettingsUI(){
  const volSlider=document.getElementById('volumeSlider');
  if(volSlider) volSlider.addEventListener('input',()=>setBgmVolume(volSlider.value));
  document.addEventListener('click',e=>{
    const trackEl=e.target.closest('.bgm-track');
    if(trackEl){
      playBgmTrack(parseInt(trackEl.dataset.bgmIdx));
      return;
    }
    const btn=e.target.closest('#bgmPlay,#bgmPrev,#bgmNext');
    if(btn){
      if(btn.id==='bgmPlay') toggleBgm();
      else{
        const visible=BGM_TRACKS.reduce((a,t,i)=>{if(!t.hidden)a.push(i);return a;},[]);
        let cur=visible.indexOf(bgmIdx);
        if(cur===-1) cur=0;
        cur=btn.id==='bgmPrev'?(cur-1+visible.length)%visible.length:(cur+1)%visible.length;
        bgmIdx=visible[cur];
        playBgmTrack(bgmIdx);
      }
      return;
    }
    const toggleEl=e.target.closest('.settings-toggle');
    if(toggleEl){
      document.querySelectorAll('.settings-toggle').forEach(t=>t.classList.remove('active'));
      toggleEl.classList.add('active');
    }
  });
  renderBgmTracklist();
}
