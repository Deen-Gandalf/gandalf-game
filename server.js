// Gandalf card game server. No packages needed: run with `node server.js`.
// Players talk to it with normal web requests (moves) and a live stream (table updates).
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const PAGE = fs.readFileSync(path.join(__dirname, 'index.html'));

// ---------- Game rules ----------
const SUIT={S:'♠',H:'♥',D:'♦',C:'♣'};
const RANKS=['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
let me=null;
const rid=()=>crypto.randomBytes(6).toString('hex');
const val=c=>c.r==='JK'?0:c.r==='A'?1:c.r==='J'?11:c.r==='Q'?12:c.r==='K'?((c.s==='S'||c.s==='C')?13:-1):+c.r;
const label=c=>c.r==='JK'?'a Joker':c.r+SUIT[c.s];
const powerOf=c=>({'7':'peekOwn','8':'peekOwn','9':'peekOpp','10':'peekOpp',J:'jack',Q:'skip'})[c.r]||(c.r==='K'&&(c.s==='S'||c.s==='C')?'king':null);
const POW={peekOwn:'look at one of your own cards',peekOpp:"look at one of an opponent's cards",jack:'swap any two cards on the table without looking',king:"look at an opponent's card, then choose whether to swap it with one of yours",skip:'skip the next player'};
function newDeck(){const d=[];let n=0;for(const s of 'SHDC')for(const r of RANKS)d.push({id:'c'+n++,r,s});d.push({id:'c'+n++,r:'JK',s:'R'},{id:'c'+n++,r:'JK',s:'B'});return d}
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=crypto.randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
const count=h=>(h||[]).filter(Boolean).length;
function trim(h){while(h.length&&!h[h.length-1])h.pop()}
function put(h,c){const i=h.indexOf(null);if(i>=0)h[i]=c;else h.push(c)}
function find(s,id){for(const p of s.players){const h=s.hands[p]||[];const i=h.findIndex(c=>c&&c.id===id);if(i>=0)return{p,i}}return null}
function log(s,u,m,b,c){s.log.push({u:u||null,m,b:b||null,c:c||null});if(s.log.length>14)s.log.splice(0,s.log.length-14)}
function drawCard(s){if(!s.deck.length){if(s.burn.length<2)return null;const top=s.burn.pop();s.deck=shuffle(s.burn).map(c=>({...c,id:rid()}));s.burn=[top];log(s,null,'The deck ran out, so the burn pile was shuffled into a new deck.')}return s.deck.pop()}
const myTurn=s=>s.phase==='play'&&s.players[s.turn]===me&&!(s.owes&&s.owes[me]);
function deal(s){
 const d=shuffle(newDeck()).map(c=>({...c,id:rid()}));s.hands={};for(const p of s.players)s.hands[p]=[d.pop(),d.pop(),d.pop(),d.pop()];
 s.burn=[];s.deck=d;s.round=(s.round||0)+1;s.turn=(s.round-1)%s.players.length;s.scores=s.scores||{};
 Object.assign(s,{phase:'play',step:'start',held:null,heldFrom:null,power:null,kTarget:null,caller:null,owes:{},peek:null,result:null,log:[]});
 for(const p of s.players)if(s.scores[p]==null)s.scores[p]=0;
 log(s,null,'Round '+s.round+' dealt. Good luck!');
}
function finish(s){s.phase='end';s.result={};for(const p of s.players){const t=(s.hands[p]||[]).reduce((a,c)=>a+(c?val(c):0),0);s.result[p]=t;s.scores[p]=(s.scores[p]||0)+t}
 Object.assign(s,{held:null,heldFrom:null,step:'start',power:null,kTarget:null,owes:{}});log(s,null,'Cards revealed!')}
function endTurn(s,skip){
 const n=s.players.length,c=s.turn;Object.assign(s,{held:null,heldFrom:null,power:null,kTarget:null,step:'start'});
 if(s.caller){const ci=s.players.indexOf(s.caller);if(c===(ci-1+n)%n){finish(s);return}}
 let i=c,k=skip?1:0;
 for(let g=0;g<n*3;g++){i=(i+1)%n;if(s.caller&&s.players[i]===s.caller)continue;if(k>0){k--;continue}break}
 s.turn=i;
}
function canPower(s,p){const mine=count(s.hands[me]),opp=s.players.some(q=>q!==me&&count(s.hands[q]));
 return p==='peekOwn'?mine>0:p==='jack'?s.players.reduce((n,q)=>n+count(s.hands[q]),0)>=2:opp}
const A={
 join(s){if(s.players.includes(me))return false;if(!['lobby','end'].includes(s.phase))return 'This round is in progress. You can join when it ends.';if(s.players.length>=6)return 'This table is full (6 players).';s.players.push(me);s.scores=s.scores||{};s.scores[me]=s.scores[me]||0;log(s,me,'{a} joined the table.')},
 leave(s){if(!['lobby','end'].includes(s.phase))return 'You can leave between rounds.';s.players=s.players.filter(p=>p!==me);if(s.host===me)s.host=s.players[0]||null;if(s.hands)delete s.hands[me];log(s,me,'{a} left the table.')},
 start(s){if(!['lobby','end'].includes(s.phase))return false;if(!s.players.includes(me))return 'Join the table first.';if(s.players.length<2)return 'You need at least 2 players.';deal(s)},
 call(s){if(!myTurn(s)||s.step!=='start')return false;if(s.caller)return 'Someone has already called Gandalf.';s.caller=me;log(s,me,'{a} called GANDALF! Everyone else gets one more turn.');endTurn(s,false)},
 draw(s,src){if(!myTurn(s)||s.step!=='start')return false;let c;
  if(src==='burn'){if(!s.burn.length)return 'The burn pile is empty.';c=s.burn.pop();log(s,me,'{a} took {c} from the burn pile.',null,c)}
  else{c=drawCard(s);if(!c)return 'There are no cards left to draw.';log(s,me,'{a} drew from the deck.')}
  s.held=c;s.heldFrom=src;s.step='drawn'},
 swap(s,cid){if(!myTurn(s)||s.step!=='drawn')return false;const f=find(s,cid);if(!f||f.p!==me)return 'Pick one of your own cards.';
  const out=s.hands[me][f.i];s.hands[me][f.i]=s.held;s.burn.push(out);log(s,me,'{a} swapped the drawn card into spot #'+(f.i+1)+' and burned {c}.',null,out);endTurn(s,false)},
 set(s,ids){if(!myTurn(s)||s.step!=='drawn')return false;if(ids.length<2)return 'Pick at least 2 of your cards.';
  const fs=ids.map(id=>find(s,id));if(fs.some(f=>!f||f.p!==me))return 'Pick only your own cards.';const h=s.hands[me],cs=fs.map(f=>h[f.i]);
  const spots=fs.map(f=>'#'+(f.i+1)).join(', ');
  if(cs.every(c=>c.r===cs[0].r)){fs.forEach(f=>h[f.i]=null);h[Math.min(...fs.map(f=>f.i))]=s.held;cs.forEach(c=>s.burn.push(c));trim(h);
   log(s,me,'{a} swapped the matching set in spots '+spots+' for the drawn card (now in spot #'+(Math.min(...fs.map(f=>f.i))+1)+').',null,null)}
  else{s.burn.push(s.held);const pc=drawCard(s);if(pc)put(h,pc);log(s,me,"{a} tried a set in spots "+spots+" that didn't match. The drawn card was burned and a penalty card went into spot #"+(h.indexOf(pc)+1)+'.')}
  endTurn(s,false)},
 discard(s){if(!myTurn(s)||s.step!=='drawn')return false;if(s.heldFrom!=='deck')return 'A card from the burn pile has to be swapped in.';
  const c=s.held;s.burn.push(c);s.held=null;const p=powerOf(c);log(s,me,'{a} burned {c}.',null,c);
  if(p==='skip'){log(s,me,'{a} skips the next player.');endTurn(s,true);return}
  if(p&&canPower(s,p)){s.power=p;s.step='power';return}
  endTurn(s,false)},
 peek(s,cid){if(!myTurn(s)||s.step!=='power'||!['peekOwn','peekOpp'].includes(s.power))return false;const f=find(s,cid);if(!f)return 'That card has moved. Pick again.';
  if(s.power==='peekOwn'&&f.p!==me)return 'Pick one of your own cards.';if(s.power==='peekOpp'&&f.p===me)return "Pick an opponent's card.";
  s.peek={by:me,cardId:cid,n:Date.now()};log(s,me,f.p===me?'{a} looked at their own card #'+(f.i+1)+'.':"{a} looked at {b}'s card #"+(f.i+1)+'.',f.p);endTurn(s,false)},
 jack(s,a,b){if(!myTurn(s)||s.step!=='power'||s.power!=='jack')return false;const fa=find(s,a),fb=find(s,b);if(!fa||!fb||a===b)return 'Pick two cards.';
  const t=s.hands[fa.p][fa.i];s.hands[fa.p][fa.i]=s.hands[fb.p][fb.i];s.hands[fb.p][fb.i]=t;
  if(fa.p===me&&fb.p===me)log(s,me,'{a} swapped their own cards #'+(fa.i+1)+' and #'+(fb.i+1)+'.');
  else if(fa.p===me||fb.p===me){const mi=fa.p===me?fa:fb,ot=fa.p===me?fb:fa;log(s,me,'{a} swapped their card #'+(mi.i+1)+" with {b}'s card #"+(ot.i+1)+'.',ot.p)}
  else if(fa.p===fb.p)log(s,me,"{a} swapped {b}'s cards #"+(fa.i+1)+' and #'+(fb.i+1)+'.',fa.p);
  else{log(s,me,"{a} swapped {b}'s card #"+(fa.i+1)+" with {d}'s card #"+(fb.i+1)+'.',fa.p);s.log[s.log.length-1].d=fb.p}
  endTurn(s,false)},
 kingLook(s,cid){if(!myTurn(s)||s.step!=='power'||s.power!=='king')return false;const f=find(s,cid);if(!f||f.p===me)return "Pick an opponent's card.";
  s.peek={by:me,cardId:cid,n:Date.now()};s.kTarget=cid;s.step='kswap';log(s,me,"{a} is looking at {b}'s card #"+(f.i+1)+'…',f.p)},
 kingSwap(s,cid){if(!myTurn(s)||s.step!=='kswap')return false;const t=find(s,s.kTarget);
  if(cid&&t){const f=find(s,cid);if(!f||f.p!==me)return 'Pick one of your own cards to swap.';const x=s.hands[me][f.i];s.hands[me][f.i]=s.hands[t.p][t.i];s.hands[t.p][t.i]=x;log(s,me,'{a} swapped their card #'+(f.i+1)+" with {b}'s card #"+(t.i+1)+'.',t.p)}
  else log(s,me,'{a} decided not to swap.');
  endTurn(s,false)},
 skipPower(s){if(!myTurn(s)||!['power','kswap'].includes(s.step))return false;log(s,me,'{a} chose not to use the power.');endTurn(s,false)},
 tap(s,cid){if(s.phase!=='play')return 'The round is over.';if(!s.players.includes(me))return 'Only players can tap.';if(s.owes&&s.owes[me])return 'Give your card first.';
  const top=s.burn[s.burn.length-1];if(!top)return 'The burn pile is empty.';const f=find(s,cid);if(!f)return 'That card has moved. Try again.';if(f.p===me)return "Tap an opponent's card.";
  const c=s.hands[f.p][f.i];s.owes=s.owes||{};
  if(c.r===top.r){s.hands[f.p][f.i]=null;trim(s.hands[f.p]);s.burn.push(c);if(count(s.hands[me]))s.owes[me]=f.p;log(s,me,"{a} tapped {b}'s card #"+(f.i+1)+' and was right. It was {c}!',f.p,c)}
  else{const pc=drawCard(s);const mh=s.hands[me]||(s.hands[me]=[]);if(pc)put(mh,pc);log(s,me,"{a} tapped {b}'s card #"+(f.i+1)+' and was wrong. A penalty card went into their spot #'+(mh.indexOf(pc)+1)+'.',f.p)}},
 give(s,cid){const to=s.owes&&s.owes[me];if(!to||s.phase!=='play')return false;const f=find(s,cid);if(!f||f.p!==me)return 'Choose one of your own cards.';
  const c=s.hands[me][f.i];s.hands[me][f.i]=null;trim(s.hands[me]);const th=s.hands[to]||(s.hands[to]=[]);put(th,c);delete s.owes[me];log(s,me,'{a} gave {b} their card #'+(f.i+1)+", which is now {b}'s card #"+(th.indexOf(c)+1)+'.',to)}
};

// ---------- Tables ----------
// Each room: s = full game state (never sent whole), tokens = secret token -> player id,
// clients = player id -> open live streams, reveals = cards each player may currently see.
const rooms = new Map();
const rnd = n => crypto.randomBytes(n).toString('hex');

function newCode() {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += L[crypto.randomInt(L.length)];
    if (!rooms.has(c)) return c;
  }
}

function newRoom() {
  const code = newCode();
  const R = {
    code, tokens: new Map(), names: {}, clients: new Map(), reveals: {}, watchers: new Set(), bots: new Set(), mem: {}, pub: {}, timers: {}, touched: Date.now(),
    s: { code, phase: 'lobby', host: null, players: [], round: 0, scores: {}, log: [], hands: {}, deck: [], burn: [], owes: {},
         turn: 0, step: 'start', held: null, heldFrom: null, power: null, kTarget: null, caller: null, peek: null, result: null }
  };
  rooms.set(code, R);
  return R;
}

const online = (R, p) => R.bots.has(p) || (R.clients.get(p) || new Set()).size > 0;

// What one player is allowed to see.
function view(R, pid) {
  const s = R.s, now = Date.now(), cu = s.players[s.turn], rv = R.reveals[pid] || {};
  const end = s.phase === 'end';
  const show = c => end || rv[c.id] > now || (s.step === 'kswap' && cu === pid && c.id === s.kTarget);
  const hands = {};
  for (const p of s.players) hands[p] = (s.hands[p] || []).map(c => (c ? (show(c) ? c : { id: c.id }) : null));
  const on = {};
  for (const p of s.players) on[p] = online(R, p);
  return {
    code: s.code, me: pid, phase: s.phase, host: s.host, players: s.players, names: R.names, online: on, scores: s.scores,
    round: s.round, turn: s.turn, step: s.step, power: s.power, kTarget: s.kTarget, caller: s.caller, owes: s.owes || {},
    heldFrom: s.heldFrom, held: s.held ? (cu === pid || s.heldFrom === 'burn' ? s.held : { id: 'held' }) : null,
    peek: s.peek ? { cardId: s.peek.cardId, n: s.peek.n } : null, result: s.result, log: s.log, hands,
    bots: [...R.bots], deckCount: s.deck.length, burnTop: s.burn[s.burn.length - 1] || null, burnCount: s.burn.length
  };
}

function send(res, R, pid) { try { res.write('data: ' + JSON.stringify(view(R, pid)) + '\n\n'); } catch (e) {} }
function broadcast(R) {
  for (const [pid, set] of R.clients) for (const res of set) send(res, R, pid);
  for (const w of R.watchers) send(w.res, R, w.pid);
}

function player(R, token, name) {
  let pid = R.tokens.get(token);
  if (!pid) { pid = 'p' + rnd(4); R.tokens.set(token, pid); }
  if (name) R.names[pid] = name;
  return pid;
}

// Moves a player can make, mapped to the rules above.
function doAction(R, pid, type, args) {
  const s = R.s;
  me = pid;
  const a = Array.isArray(args) ? args : [];
  const str = v => (typeof v === 'string' ? v.slice(0, 40) : null);
  switch (type) {
    case 'start': return A.start(s);
    case 'leave': return A.leave(s);
    case 'call': return A.call(s);
    case 'draw': return A.draw(s, a[0] === 'burn' ? 'burn' : 'deck');
    case 'swap': return A.swap(s, str(a[0]));
    case 'set': return A.set(s, Array.isArray(a[0]) ? a[0].slice(0, 12).map(str) : []);
    case 'discard': return A.discard(s);
    case 'peek': return A.peek(s, str(a[0]));
    case 'jack': return A.jack(s, str(a[0]), str(a[1]));
    case 'kingLook': return A.kingLook(s, str(a[0]));
    case 'kingSwap': return A.kingSwap(s, str(a[0]));
    case 'skipPower': return A.skipPower(s);
    case 'tap': return A.tap(s, str(a[0]));
    case 'give': return A.give(s, str(a[0]));
    case 'addBot': return addBot(R, pid);
    case 'removeBot': return removeBot(R, pid, str(a[0]));
    case 'skipTurn': {
      const cu = s.players[s.turn];
      if (s.phase !== 'play' || !s.players.includes(pid) || cu === pid) return false;
      if (online(R, cu)) return 'They are still connected. Give them a moment!';
      if (s.held) s.burn.push(s.held);
      log(s, pid, "{a} skipped {b}'s turn because they're offline.", cu);
      endTurn(s, false);
      return;
    }
    default: return 'Unknown move.';
  }
}

// Everyone must hold at least one card. Anyone left with none takes one from the deck
// without seeing it (unless they're about to be given one after a correct tap).
function ensureOneCard(s) {
  if (s.phase !== 'play') return;
  const owed = Object.values(s.owes || {});
  for (const p of s.players) {
    if (count(s.hands[p]) || owed.includes(p)) continue;
    const c = drawCard(s);
    if (c) { put(s.hands[p] || (s.hands[p] = []), c); log(s, p, '{a} had no cards left, so a card from the deck went face down into spot #' + (s.hands[p].indexOf(c) + 1) + '.'); }
  }
}

function afterAction(R, before) {
  const s = R.s;
  R.moves = (R.moves || 0) + 1;
  ensureOneCard(s);
  if (s.round !== before.round && s.phase === 'play') {
    // New deal: nobody gets to look at their cards at the start, and bots forget the last round.
    R.reveals = {}; R.mem = {}; R.pub = {};
  }
  if (s.peek && s.peek.n !== before.peekN) {
    const by = s.peek.by;
    (R.reveals[by] = R.reveals[by] || {})[s.peek.cardId] = Date.now() + 5000;
    setTimeout(() => broadcast(R), 5200);
  }
  broadcast(R);
  scheduleBots(R);
}

// ---------- Computer players ----------
// Bots play on the server like anyone else. They only "know" cards they have seen themselves
// (peeks, King looks, cards they swapped in) plus cards everyone saw taken from the burn pile.
const BOT_NAMES = ['Frodo', 'Samwise', 'Merry', 'Pippin', 'Bilbo', 'Arwen', 'Legolas', 'Gimli', 'Éowyn', 'Faramir'];
const BOT_PACE = +process.env.BOT_PACE || 1; // lower = faster bots (used for testing)
const UNKNOWN = 6; // what a bot assumes an unseen card is worth

const isBot = (R, p) => R.bots.has(p);
function knows(R, bot, c) { return c && ((R.mem[bot] || {})[c.id] || R.pub[c.id]) ? true : false; }
function remember(R, bot, c) { if (c) (R.mem[bot] = R.mem[bot] || {})[c.id] = true; }

function addBot(R, pid) {
  const s = R.s;
  if (!['lobby', 'end'].includes(s.phase)) return 'You can add computer players between rounds.';
  if (!s.players.includes(pid)) return 'Take a seat first.';
  if (s.players.length >= 6) return 'This table is full (6 players).';
  const used = new Set(Object.values(R.names));
  const name = (BOT_NAMES.find(n => !used.has(n + ' (bot)')) || 'Bot ' + (R.bots.size + 1)) + ' (bot)';
  const id = 'b' + rnd(4);
  R.bots.add(id); R.names[id] = name;
  me = id; A.join(s);
}
function removeBot(R, pid, id) {
  const s = R.s;
  if (!['lobby', 'end'].includes(s.phase)) return 'You can remove computer players between rounds.';
  if (!s.players.includes(pid) || !R.bots.has(id)) return false;
  me = id; A.leave(s); R.bots.delete(id); delete R.mem[id];
}

// One bot move, run through the same rules and broadcast as a human move.
function botMove(R, bot, type, ...args) {
  const s = R.s;
  if (process.env.BOT_DEBUG) console.log('MOVE', bot, type, s.step);
  const before = { round: s.round, peekN: s.peek && s.peek.n };
  if (type === 'swap' || type === 'set') { if (s.held && s.heldFrom === 'burn') R.pub[s.held.id] = true; remember(R, bot, s.held); }
  const err = doAction(R, bot, type, args);
  if (process.env.BOT_DEBUG && err !== undefined) console.log('BOTERR', bot, type, JSON.stringify(args), err);
  if (err === undefined) afterAction(R, before);
  return err;
}

function ownCards(R, bot) {
  return (R.s.hands[bot] || []).map((c, i) => c && { c, i, v: knows(R, bot, c) ? val(c) : null }).filter(Boolean);
}
const worstKnown = cards => cards.filter(x => x.v !== null).sort((a, b) => b.v - a.v)[0];

function botTurn(R, bot) {
  const s = R.s;
  if (process.env.BOT_DEBUG) console.log('TURN', bot, s.step, 'cur', s.players[s.turn]===bot, 'owes', !!s.owes[bot]);
  if (s.phase !== 'play') return;
  if (s.owes[bot]) { // gave a correct tap: hand over the highest card it knows, otherwise any card
    const mine = ownCards(R, bot), pick = worstKnown(mine) || mine[0];
    if (pick) botMove(R, bot, 'give', pick.c.id);
    return;
  }
  if (s.players[s.turn] !== bot) return;
  const mine = ownCards(R, bot), unknown = mine.filter(x => x.v === null), hi = worstKnown(mine);
  const top = s.burn[s.burn.length - 1];
  const opps = s.players.filter(p => p !== bot).flatMap(p => (s.hands[p] || []).map((c, i) => c && { c, i, p }).filter(Boolean));

  if (s.step === 'start') {
    const est = mine.reduce((t, x) => t + (x.v === null ? UNKNOWN : x.v), 0);
    if (!s.caller && unknown.length <= 1 && est <= 7) return botMove(R, bot, 'call');
    if (top && val(top) <= 3 && ((hi && hi.v > val(top) + 1) || unknown.length)) return botMove(R, bot, 'draw', 'burn');
    if (botMove(R, bot, 'draw', 'deck') === undefined) return;
    if (top) return botMove(R, bot, 'draw', 'burn');
    if (!s.caller) return botMove(R, bot, 'call');
    log(s, bot, '{a} had nothing to draw and passed.'); endTurn(s, false); return afterAction(R, { round: s.round });
  }

  if (s.step === 'drawn') {
    const h = s.held, hv = val(h);
    // A known matching pair worth more than the drawn card: swap the whole set.
    const byRank = {};
    for (const x of mine) if (x.v !== null) (byRank[x.c.r] = byRank[x.c.r] || []).push(x);
    const set = Object.values(byRank).filter(g => g.length >= 2).sort((a, b) => b[0].v * b.length - a[0].v * a.length)[0];
    if (set && set.reduce((t, x) => t + x.v, 0) > hv) return botMove(R, bot, 'set', set.map(x => x.c.id));
    if (hi && hi.v > hv + 1) return botMove(R, bot, 'swap', hi.c.id);
    if (hv <= 3 && unknown.length) return botMove(R, bot, 'swap', unknown[Math.floor(Math.random() * unknown.length)].c.id);
    if (s.heldFrom === 'burn') return botMove(R, bot, 'swap', (hi || unknown[0] || mine[0]).c.id);
    return botMove(R, bot, 'discard');
  }

  if (s.step === 'power') {
    const unknownOpp = opps.filter(x => !knows(R, bot, x.c));
    if (s.power === 'peekOwn') {
      if (!unknown.length) return botMove(R, bot, 'skipPower');
      const x = unknown[0]; botMove(R, bot, 'peek', x.c.id); remember(R, bot, x.c); return;
    }
    if (s.power === 'peekOpp') {
      if (!unknownOpp.length) return botMove(R, bot, 'skipPower');
      const x = unknownOpp[Math.floor(Math.random() * unknownOpp.length)]; botMove(R, bot, 'peek', x.c.id); remember(R, bot, x.c); return;
    }
    if (s.power === 'jack') {
      const lowOpp = opps.filter(x => knows(R, bot, x.c)).sort((a, b) => val(a.c) - val(b.c))[0];
      if (hi && lowOpp && val(lowOpp.c) < hi.v - 2) return botMove(R, bot, 'jack', hi.c.id, lowOpp.c.id);
      if (hi && hi.v >= 10 && unknownOpp.length) return botMove(R, bot, 'jack', hi.c.id, unknownOpp[Math.floor(Math.random() * unknownOpp.length)].c.id);
      return botMove(R, bot, 'skipPower');
    }
    if (s.power === 'king') {
      const target = unknownOpp[Math.floor(Math.random() * unknownOpp.length)] || opps[0];
      if (!target) return botMove(R, bot, 'skipPower');
      remember(R, bot, target.c); return botMove(R, bot, 'kingLook', target.c.id);
    }
    return botMove(R, bot, 'skipPower');
  }

  if (s.step === 'kswap') {
    const t = find(s, s.kTarget), tc = t && s.hands[t.p][t.i];
    if (tc && hi && hi.v > val(tc) + 1) return botMove(R, bot, 'kingSwap', hi.c.id);
    if (tc && val(tc) <= 1 && unknown.length) return botMove(R, bot, 'kingSwap', unknown[0].c.id);
    return botMove(R, bot, 'kingSwap', null);
  }
}

// A bot taps an opponent's card when it knows that card matches the top of the burn pile.
function botTapTarget(R, bot) {
  const s = R.s, top = s.burn[s.burn.length - 1];
  if (s.phase !== 'play' || !top || s.owes[bot]) return null;
  for (const p of s.players) {
    if (p === bot) continue;
    for (const c of s.hands[p] || []) if (c && c.r === top.r && knows(R, bot, c)) return c.id;
  }
  return null;
}

function later(R, key, ms, fn) {
  if (R.timers[key]) return;
  R.timers[key] = setTimeout(() => { delete R.timers[key]; if (rooms.get(R.code) === R) fn(); }, ms);
}
function scheduleBots(R) {
  const s = R.s;
  if (s.phase !== 'play' || !R.bots.size) return;
  const cu = s.players[s.turn];
  for (const bot of R.bots) {
    if (!s.players.includes(bot)) continue;
    if (s.owes[bot]) later(R, bot + ':give', 1300 * BOT_PACE, () => botTurn(R, bot));
    else if (bot === cu) later(R, bot + ':turn', (s.step === 'start' ? 1700 : 1400) * BOT_PACE, () => {
      const k = () => R.moves;
      const was = k();
      try { botTurn(R, bot); } catch (e) { console.error('bot error', e); }
      if (process.env.BOT_DEBUG && k() === was) console.log('SAME', was, 'cur', R.s.players[R.s.turn]===bot, 'owes', JSON.stringify(R.s.owes));
      if (k() === was && R.s.phase === 'play' && R.s.players[R.s.turn] === bot) { // nothing happened: pass the turn
        if (process.env.BOT_DEBUG) console.log('PASS', JSON.stringify({turnIs:R.s.players[R.s.turn]===bot,step:R.s.step,power:R.s.power,held:R.s.held,heldFrom:R.s.heldFrom,owes:R.s.owes,hand:R.s.hands[bot],deck:R.s.deck.length,burn:R.s.burn.length}));
        if (R.s.held) R.s.burn.push(R.s.held);
        log(R.s, bot, '{a} passed.'); endTurn(R.s, false); afterAction(R, { round: R.s.round });
      }
    });
    if (botTapTarget(R, bot)) later(R, bot + ':tap', (1600 + Math.random() * 2200) * BOT_PACE, () => { const id = botTapTarget(R, bot); if (id) botMove(R, bot, 'tap', id); });
  }
}

// ---------- Web server ----------
function body(req) {
  return new Promise(resolve => {
    let d = '';
    req.on('data', c => { d += c; if (d.length > 10000) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(d || '{}')); } catch (e) { resolve({}); } });
  });
}
function json(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); }
const cleanName = n => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 16);
const validToken = t => typeof t === 'string' && /^[a-z0-9]{16,64}$/.test(t);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(PAGE);
    }
    if (url.pathname === '/healthz') return json(res, 200, { ok: true });

    if (req.method === 'GET' && url.pathname === '/api/stream') {
      const R = rooms.get(String(url.searchParams.get('code') || '').toUpperCase());
      const token = url.searchParams.get('token');
      if (!R || !validToken(token)) { res.writeHead(404); return res.end(); }
      const pid = player(R, token);
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write('retry: 2000\n\n');
      if (!R.clients.has(pid)) R.clients.set(pid, new Set());
      R.clients.get(pid).add(res);
      R.touched = Date.now();
      broadcast(R);
      const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) {} }, 20000);
      req.on('close', () => { clearInterval(ping); const set = R.clients.get(pid); if (set) set.delete(res); broadcast(R); });
      return;
    }

    if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
      const b = await body(req);
      if (!validToken(b.token)) return json(res, 400, { error: 'Please reload the page.' });

      if (url.pathname === '/api/create') {
        const name = cleanName(b.name);
        if (!name) return json(res, 400, { error: 'Enter your name first.' });
        if (rooms.size > 500) return json(res, 503, { error: 'Too many tables are open. Try again later.' });
        const R = newRoom();
        const pid = player(R, b.token, name);
        R.s.host = pid; me = pid; A.join(R.s);
        return json(res, 200, { code: R.code });
      }
      const R = rooms.get(String(b.code || '').toUpperCase());
      if (!R) return json(res, 404, { error: 'No table found with that code.' });
      R.touched = Date.now();

      if (url.pathname === '/api/join') {
        const name = cleanName(b.name);
        if (!name && !R.tokens.has(b.token)) return json(res, 400, { error: 'Enter your name first.' });
        const pid = player(R, b.token, name);
        me = pid;
        const err = A.join(R.s);
        broadcast(R);
        return json(res, 200, { code: R.code, note: typeof err === 'string' ? err : null });
      }
      if (url.pathname === '/api/act') {
        const pid = R.tokens.get(b.token);
        if (!pid) return json(res, 403, { error: 'Join the table first.' });
        const before = { round: R.s.round, peekN: R.s.peek && R.s.peek.n };
        const err = doAction(R, pid, String(b.type || ''), b.args);
        if (typeof err === 'string') return json(res, 200, { error: err });
        if (err !== false) afterAction(R, before);
        return json(res, 200, { ok: true });
      }
    }
    res.writeHead(404); res.end('Not found');
  } catch (e) {
    console.error(e);
    try { json(res, 500, { error: 'Something went wrong on the server.' }); } catch (_) {}
  }
});

// Close tables nobody has used for 3 hours.
setInterval(() => {
  const old = Date.now() - 3 * 3600 * 1000;
  for (const [code, R] of rooms) {
    const anyone = [...R.clients.values()].some(set => set.size);
    if (!anyone && R.touched < old) rooms.delete(code);
  }
}, 10 * 60 * 1000);

server.listen(PORT, () => console.log('Gandalf is running on port ' + PORT));
