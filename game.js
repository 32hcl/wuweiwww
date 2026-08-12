// 台面博弈 — 游戏逻辑
const T = { normal:'normal', double:'double', peek:'peek', steal:'steal', sub:'sub', swap:'swap', combo:'combo', lucky:'lucky', shield:'shield', bomb:'bomb' };
const PLAYERS = ['A','B'];
const SENTINEL = { min: 999, max: 0 };

const fixedSlotOrder = [
  {key:T.normal, name:'普通牌'},
  {key:T.double, name:'双倍卡'},
  {key:T.peek,   name:'透视卡'},
  {key:T.steal,  name:'夺取卡'},
  {key:T.sub,    name:'替身卡'},
  {key:T.swap,   name:'换位卡'},
  {key:T.combo,  name:'连击卡'},
  {key:T.lucky,  name:'强运卡'},
  {key:T.shield, name:'护盾卡'}
];

let deck = [], tableCards = [], hands = {A:[], B:[]};
let scores = {A:0, B:0};
let discarded = 0;
let current = null, gameOver = false, guessPhase = true;
let inLuckyPhase = false, effectProcessing = false;
let activeShieldParity = null;
let pendingMode = null;
let peekPreviewData = null;
let autoDrawTimeoutId = null;
let scoreMode = 2;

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
    deck.push({type:T.bomb, typeName:'爆炸卡', value:null, id:'bomb-'+i+'-'+Math.random().toString(36).slice(2,8)});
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

function updateScores(){
  const prevA=scores.A, prevB=scores.B;
  scores.A=calculateScore('A');
  scores.B=calculateScore('B');
  scoreAEl.innerText=scores.A;
  scoreBEl.innerText=scores.B;
  if(scores.A!==prevA){
    scoreAEl.style.animation='none';
    scoreAEl.offsetHeight;
    scoreAEl.style.animation='scoreBounce .5s cubic-bezier(.4,0,.2,1)';
  }
  if(scores.B!==prevB){
    scoreBEl.style.animation='none';
    scoreBEl.offsetHeight;
    scoreBEl.style.animation='scoreBounce .5s cubic-bezier(.4,0,.2,1)';
  }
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
  if(!starIntervalId) spawnBackgroundStars();
  setControlsForGuess();
  updateScores();
  renderAll();
  updateTurnPanelHighlight();
  document.body.classList.remove('game-lock');
  log('游戏初始化：各类型卡牌8张(1-8)，爆炸卡4张，强运卡4张(1-4)；已洗牌（连击卡不相邻），请猜先决定先手。');
}

function setControlsForGuess(){
  ctrlLeft.innerHTML='<button class="btn btn-primary" data-guess="A,odd">A猜奇数</button>'+
    '<button class="btn btn-primary" data-guess="A,even">A猜偶数</button>';
  ctrlCenter.innerHTML='猜先阶段';
  ctrlRight.innerHTML='<button class="btn btn-primary" data-guess="B,odd">B猜奇数</button>'+
    '<button class="btn btn-primary" data-guess="B,even">B猜偶数</button>';
  secondaryRow.innerHTML='';
}

function setPrimaryDefault(){
  const drawDisabledA = (current!=='A'||inLuckyPhase||effectProcessing) ? 'disabled' : '';
  const collectDisabledA = (current!=='A'||effectProcessing) ? 'disabled' : '';
  const drawDisabledB = (current!=='B'||inLuckyPhase||effectProcessing) ? 'disabled' : '';
  const collectDisabledB = (current!=='B'||effectProcessing) ? 'disabled' : '';
  ctrlLeft.innerHTML='<button class="btn btn-primary" data-action="draw" data-player="A" '+drawDisabledA+'>A抽卡</button>'+
    '<button class="btn btn-primary" data-action="collect" data-player="A" '+collectDisabledA+'>A收卡</button>';
  ctrlCenter.innerHTML='当前玩家：<strong>'+(current||'—')+'</strong>';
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
  const countA=hands.A.length;
  const recA=handRecord.A;
  if(countA>recA.max) recA.max=countA;
  if(countA<recA.min) recA.min=countA;
  statA.innerText='手牌数量：'+countA+'｜历史最低：'+recA.min+'｜历史最高：'+recA.max;

  const countB=hands.B.length;
  const recB=handRecord.B;
  if(countB>recB.max) recB.max=countB;
  if(countB<recB.min) recB.min=countB;
  statB.innerText='手牌数量：'+countB+'｜历史最低：'+recB.min+'｜历史最高：'+recB.max;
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
    if(i>=tableCards.length-newCount) el.classList.add('card-new');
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

async function zoomCardAnimate(index){
  const dom=document.getElementById('table-card-'+index);
  if(!dom) return;
  dom.classList.add('zoom-active');
  await sleep(1200);
  dom.classList.remove('zoom-active');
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
  setPrimaryDefault();
  renderAll();
}

function endTurnNormally(){
  if(gameOver) return;
  pendingMode=null;
  peekPreviewData=null;
  const opponent=getOpponent(current);
  current=opponent;
  setPrimaryDefault();
  renderAll();
  logHighlight('轮到 '+current+' 的回合');
  updateTurnPanelHighlight();
}

async function startLuckySequence(player){
  if(inLuckyPhase||gameOver) return;
  inLuckyPhase=true;
  effectProcessing=true;
  setPrimaryDefault();
  const luckyIdx=tableCards.length-1;
  logImportant(player+' 进入强运序列：运 = 0');
  let yun=0;

  while(true){
    await sleep(800);
    if(gameOver){ inLuckyPhase=false;effectProcessing=false;setPrimaryDefault();return; }
    const card=deck.pop();
    tableCards.push(card);
    renderAll();
    if(card.value!==null) yun+=card.value;
    logImportant(player+' 强运抽牌：'+card.typeName+(card.value!==null?' '+card.value:'')+'，运='+yun);

    if(card.type===T.bomb){
      logImportant('运='+yun+'<10，强运中爆炸：强运及以后弃掉，前面收牌！');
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
      endTurnNormally();return;
    }

    if(checkDuplicateWithNew()){
      logImportant('运='+yun+'<10，强运中撞组：台面卡牌回收进手牌！');
      const count=tableCards.length;
      for(let c of tableCards) placeCardIntoHand(player,c);
      tableCards=[];
      peekPreviewData=null;
      await sleep(1200);
      log(player+' 回收 '+count+' 张牌');
      renderAll();
      inLuckyPhase=false;effectProcessing=false;setPrimaryDefault();
      endTurnNormally();return;
    }

    if(tableCards.length>=8){
      logImportant('运='+yun+'<10，桌面已满8张，强制收牌！');
      const count=tableCards.length;
      for(let c of tableCards) placeCardIntoHand(player,c);
      tableCards=[];
      peekPreviewData=null;
      renderAll();
      log(player+' 强制收牌：'+count+' 张');
      await sleep(1200);
      inLuckyPhase=false;effectProcessing=false;setPrimaryDefault();
      endTurnNormally();return;
    }

    if(deck.length===0){
      log('牌堆耗尽，强运序列结束。');
      inLuckyPhase=false;effectProcessing=false;setPrimaryDefault();
      endTurnNormally();return;
    }

    if(yun>=10){
      logImportant('运='+yun+' ≥10，强运触发：回收全部台面卡牌');
      for(let c of tableCards) placeCardIntoHand(player,c);
      tableCards=[];
      renderAll();
      peekPreviewData=null;
      await sleep(1200);
      inLuckyPhase=false;effectProcessing=false;setPrimaryDefault();
      endTurnNormally();return;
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

function handleStealEffect(){
  const opponent=getOpponent(current);
  if(hands[opponent].length===0){
    log(opponent+' 手牌为空，夺取卡无法使用，取消效果');
    return 'normal';
  }
  const shieldCards=hands[opponent].filter(c=>
    c.type===T.shield && c.value!==null && (c.value%2===1)===(activeShieldParity==='odd')
  );
  if(shieldCards.length>0){
    const use=confirm(opponent+' 有护盾卡，是否使用护盾保护手牌？\n确定=使用（弃掉面值最小的护盾）\n取消=不使用（对方可自由夺取）');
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

  if(card.type===T.combo){ logHighlight('连击卡：强制抽取下一张！'); await sleep(600); return 'continue'; }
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
  if(lastShieldIdx===-1) return false;
  const leftCards=tableCards.slice(0,lastShieldIdx);
  for(const c of leftCards) placeCardIntoHand(player,c);
  const rightCards=tableCards.slice(lastShieldIdx);
  discarded+=rightCards.length;
  tableCards=[];
  peekPreviewData=null;
  logImportant('护盾保护！左侧 '+leftCards.length+' 张回收进手牌，护盾及右侧 '+rightCards.length+' 张弃掉');
  return true;
}

async function handleTableStateCheck(player){
  const card=tableCards[tableCards.length-1];
  if(card.type===T.bomb){
    logImportant('爆炸！台面全部弃掉！');
    await bombExplodeAnimate();
    discardTableCards();
    renderAll();
    await sleep(300);
    effectProcessing=false;
    endTurnNormally();
    return 'end';
  }
  if(checkDuplicateWithNew()){
    logImportant('撞组！');
    const lastIdx=tableCards.length-1;
    if(hasShieldOnTable()){ handleShieldProtection(player); }
    else{ discardTableCards(); }
    await zoomCardAnimate(lastIdx);
    await sleep(1200);
    renderAll();
    effectProcessing=false;
    endTurnNormally();
    return 'end';
  }
  if(tableCards.length>=8){
    logImportant('桌面已满8张，强制收牌！');
    const count=tableCards.length;
    for(let c of tableCards) placeCardIntoHand(player,c);
    tableCards=[];
    peekPreviewData=null;
    renderAll();
    log(player+' 强制收牌：'+count+' 张');
    await sleep(1200);
    effectProcessing=false;
    endTurnNormally();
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
  log(current+' 抽牌：'+card.typeName+(card.value!==null?' '+card.value:''));
  renderAll();
  const stateResult=await handleTableStateCheck(current);
  if(stateResult==='end') return 'end';
  return await checkRightmostCardEffect();
}

async function playerDrawStart(){
  if(effectProcessing){ log('功能卡正在发作，暂时不能抽卡');return; }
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

function collect(player){
  if(tableCards.length===0){ log('台面为空，无牌可收');return; }
  const count=tableCards.length;
  for(let c of tableCards) placeCardIntoHand(player,c);
  tableCards=[];
  peekPreviewData=null;
  log(player+' 收牌：'+count+' 张');
  renderAll();
  endTurnNormally();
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

const BUTTON_ACTIONS = {
  btnStart: ()=>openCustomModal(),
  btnReset: ()=>{ initGame(); log('游戏已重置'); },
  btnRules: ()=>openModal('modalRules'),
  btnSettings: ()=>openModal('modalScore'),
  btnConfirmCustom: ()=>confirmCustomStart(),
  btnSkillA: ()=>log('玩家A技能：功能待添加'),
  btnPassA: ()=>log('玩家A跳过：功能待添加'),
  btnSkillB: ()=>log('玩家B技能：功能待添加'),
  btnPassB: ()=>log('玩家B跳过：功能待添加'),
};

function openModal(id){
  const modal=document.getElementById(id);
  if(id==='modalScore'){
    switchModalTab('modalScore', 'score-mode'+scoreMode);
  }
  modal.classList.add('show');
}

function closeModal(id){
  document.getElementById(id).classList.remove('show');
}

function switchModalTab(modalId, tabName){
  const modal=document.getElementById(modalId);
  modal.querySelectorAll('.modal-tab').forEach(t=>t.classList.toggle('active', t.dataset.tab===tabName));
  modal.querySelectorAll('.modal-panel').forEach(p=>p.classList.toggle('active', p.id===tabName));
}

function switchScoreMode(mode){
  scoreMode=mode;
  switchModalTab('modalScore', 'score-mode'+mode);
  closeModal('modalScore');
  logImportant('记分模式切换为：模式 '+mode+'（'+(mode===1?'最高分之和':'最高分+最低分之和')+'），自动重开');
  initGame();
}

function openCustomModal(){
  renderCustomGrid();
  addCustomBtnListeners();
  openModal('modalCustom');
}

function renderCustomGrid(){
  const grid=document.getElementById('customGrid');
  const allTypes=[...fixedSlotOrder,{key:T.bomb,name:'爆炸卡'}];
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
  showSteal: ()=>startStealMode(current),
  showSub: ()=>startSubMode(current),
  showSwap: ()=>startSwapMode(current),
};

document.addEventListener('click',async (e)=>{
  const modalTab=e.target.closest('.modal-tab');
  if(modalTab){
    const tabName=modalTab.dataset.tab;
    if(tabName.startsWith('score-mode')){
      const mode=parseInt(tabName.slice(-1));
      switchScoreMode(mode);
    }else{
      const modalId=modalTab.closest('.modal-overlay').id;
      switchModalTab(modalId, tabName);
    }
    return;
  }

  const modalClose=e.target.closest('.modal-close');
  if(modalClose){ closeModal(modalClose.dataset.close); return; }

  if(e.target.classList.contains('modal-overlay') && e.target.classList.contains('show')){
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

  const btn=e.target.closest('button');
  if(!btn) return;

  if(BUTTON_ACTIONS[btn.id]){ BUTTON_ACTIONS[btn.id](); return; }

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
  await afterPlaceCheck();
}

async function handlePendingSwap(tableCardEl){
  const idx=parseInt(tableCardEl.dataset.index);
  const swapIdx=pendingMode.params.swapIdx;
  if(idx===swapIdx){ log('不能选择换位卡自身');return; }
  [tableCards[idx],tableCards[swapIdx]]=[tableCards[swapIdx],tableCards[idx]];
  logImportant(current+' 换位：'+tableCards[swapIdx].typeName+' ↔ 换位卡');
  clearHighlights(); pendingMode=null;
  renderAll();
  await checkRightmostCardEffect(true);
  if(!effectProcessing) return;
  effectProcessing=false;
  setPrimaryDefault();
  renderAll();
}

window.addEventListener('load',()=>{
  initGame();
});
