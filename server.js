const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  pingInterval: 10000,
  pingTimeout: 20000,
  transports: ['websocket', 'polling']
});

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const LEDGER_FILE = path.join(DATA_DIR, 'ledger.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// Serve public/ if present, and always serve index.html whether in public/ or root
app.use(express.static(path.join(__dirname, 'public')));
app.get('/', (req, res) => {
  const pubIndex = path.join(__dirname, 'public', 'index.html');
  const rootIndex = path.join(__dirname, 'index.html');
  if (fs.existsSync(pubIndex)) return res.sendFile(pubIndex);
  if (fs.existsSync(rootIndex)) return res.sendFile(rootIndex);
  res.status(404).send('Khong tim thay file index.html');
});

// =========================================================================
// PERSISTENT LEDGER (Club Roster + Tournament History)
// =========================================================================
function loadLedger() {
  try {
    if (fs.existsSync(LEDGER_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(LEDGER_FILE, 'utf8'));
      return {
        clubMembers: Array.isArray(parsed.clubMembers) ? parsed.clubMembers : [],
        history: Array.isArray(parsed.history) ? parsed.history : []
      };
    }
  } catch (e) {
    console.error('Error reading ledger.json:', e.message);
  }
  return { clubMembers: [], history: [] };
}

let ledger = loadLedger();

function saveLedger() {
  try {
    fs.writeFileSync(LEDGER_FILE, JSON.stringify(ledger, null, 2), 'utf8');
  } catch (e) {
    console.error('Error writing ledger.json:', e.message);
  }
}

function defaultChibi() {
  return { hair: 'short', hairColor: '#1e293b', skin: '#fde2c4', eyes: 'sparkle', acc: 'hoodie', bg: '#3b82f6' };
}

function randomChibi(idx = 0) {
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const bgs = ['#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#ef4444', '#06b6d4', '#64748b'];
  return {
    hair: pick(['short', 'bob', 'spiky', 'twintails', 'long', 'bald']),
    hairColor: pick(['#1e293b', '#7c2d12', '#d97706', '#ec4899', '#6366f1', '#14b8a6']),
    skin: pick(['#fde2c4', '#f6c79c', '#e5a87a', '#c68652']),
    eyes: pick(['sparkle', 'happy', 'cool', 'smug']),
    acc: pick(['hoodie', 'suit', 'crown', 'cat', 'cap']),
    bg: bgs[idx % bgs.length]
  };
}

function registerClubMember(name, chibi) {
  const cleanName = String(name || '').trim().slice(0, 18);
  if (!cleanName) return;
  const existing = ledger.clubMembers.find(m => m.name.toLowerCase() === cleanName.toLowerCase());
  if (existing) {
    if (chibi) existing.chibi = chibi;
  } else {
    ledger.clubMembers.push({ name: cleanName, chibi: chibi || defaultChibi() });
  }
  saveLedger();
}

// =========================================================================
// POKER ENGINE (52-Card Deck & 7-Card Hand Evaluator)
// =========================================================================
const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
const RANK_LABEL = { 2:'2',3:'3',4:'4',5:'5',6:'6',7:'7',8:'8',9:'9',10:'10',11:'J',12:'Q',13:'K',14:'A' };
const HAND_NAMES_VI = [
  'Mậu thầu',
  'Một Đôi',
  'Hai Đôi',
  'Sám cô',
  'Sảnh',
  'Thùng',
  'Cù lũ',
  'Tứ quý',
  'Thùng phá sảnh',
  'Sảnh Chúa'
];

function createDeck() {
  const d = [];
  for (const s of SUITS) for (const r of RANKS) d.push({ r, s });
  for (let i = d.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

function evaluate5(cards) {
  const ranks = cards.map(c => c.r).sort((a, b) => b - a);
  const suits = cards.map(c => c.s);
  const isFlush = suits.every(s => s === suits[0]);

  const counts = {};
  for (const r of ranks) counts[r] = (counts[r] || 0) + 1;
  const groups = Object.entries(counts)
    .map(([r, c]) => ({ r: Number(r), c }))
    .sort((a, b) => b.c - a.c || b.r - a.r);

  const uniqueRanks = [...new Set(ranks)];
  let isStraight = false;
  let straightHigh = 0;
  if (uniqueRanks.length === 5) {
    if (uniqueRanks[0] - uniqueRanks[4] === 4) {
      isStraight = true;
      straightHigh = uniqueRanks[0];
    } else if (uniqueRanks.join(',') === '14,5,4,3,2') {
      isStraight = true;
      straightHigh = 5;
    }
  }

  let cat = 0;
  let tiebreak = [];
  if (isStraight && isFlush) {
    cat = straightHigh === 14 ? 9 : 8;
    tiebreak = [straightHigh];
  } else if (groups[0].c === 4) {
    cat = 7;
    tiebreak = [groups[0].r, groups[1].r];
  } else if (groups[0].c === 3 && groups[1].c === 2) {
    cat = 6;
    tiebreak = [groups[0].r, groups[1].r];
  } else if (isFlush) {
    cat = 5;
    tiebreak = ranks;
  } else if (isStraight) {
    cat = 4;
    tiebreak = [straightHigh];
  } else if (groups[0].c === 3) {
    cat = 3;
    tiebreak = [groups[0].r, ...groups.slice(1).map(g => g.r)];
  } else if (groups[0].c === 2 && groups[1].c === 2) {
    cat = 2;
    tiebreak = [groups[0].r, groups[1].r, groups[2].r];
  } else if (groups[0].c === 2) {
    cat = 1;
    tiebreak = [groups[0].r, ...groups.slice(1).map(g => g.r)];
  } else {
    cat = 0;
    tiebreak = ranks;
  }

  let score = cat * 1e10;
  tiebreak.forEach((v, idx) => { score += v * Math.pow(15, 4 - idx); });
  return { cat, score, name: HAND_NAMES_VI[cat] };
}

function evaluateBestHand(cards) {
  if (cards.length < 2) return { cat: 0, score: 0, name: 'Chờ bài' };
  if (cards.length < 5) {
    const r = cards.map(c => c.r).sort((a, b) => b - a);
    if (r[0] === r[1]) return { cat: 1, score: 1e10 + r[0] * 1000, name: `Đôi ${RANK_LABEL[r[0]]}` };
    const suited = cards[0].s === cards[1].s ? ' đồng chất' : '';
    return { cat: 0, score: r[0] * 100 + r[1], name: `Bài cao ${RANK_LABEL[r[0]]}${suited}` };
  }
  let best = null;
  const n = cards.length;
  for (let a = 0; a < n - 4; a++)
    for (let b = a + 1; b < n - 3; b++)
      for (let c = b + 1; c < n - 2; c++)
        for (let d = c + 1; d < n - 1; d++)
          for (let e = d + 1; e < n; e++) {
            const res = evaluate5([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (!best || res.score > best.score) best = res;
          }
  return best;
}

function fmtChip(n) {
  if (n >= 1000000) return (n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1) + 'k';
  return String(n);
}

// =========================================================================
// MULTIPLAYER ROOM MANAGER
// =========================================================================
const rooms = new Map();
const TURN_TIMEOUT_MS = 35000;
const SHOWDOWN_DELAY_MS = 7000; // +4s extra delay so everyone can clearly compare cards & enjoy animations

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? generateRoomCode() : code;
}

function createRoom(code, hostPlayer) {
  const room = {
    code,
    hostId: hostPlayer.playerId,
    phase: 'lobby',
    settings: {
      buyIn: 100000,
      startingStack: 500000,
      sbStart: 10000,
      bbStart: 20000,
      blindInc: 10000,
      handsPerLevel: 3,
      showHandHelper: true
    },
    players: [hostPlayer],
    chat: [],
    game: null,
    timers: { turn: null, nextStep: null }
  };
  rooms.set(code, room);
  return room;
}

function clearRoomTimers(room) {
  if (!room) return;
  if (room.timers.turn) { clearTimeout(room.timers.turn); room.timers.turn = null; }
  if (room.timers.nextStep) { clearTimeout(room.timers.nextStep); room.timers.nextStep = null; }
}

function getBlindForCurrentHand(room) {
  const g = room.game;
  if (g && g.customBlinds) return g.customBlinds;
  const s = room.settings;
  const level = g ? g.level : 1;
  const inc = (level - 1) * s.blindInc;
  return { sb: s.sbStart + inc, bb: s.bbStart + inc };
}

function addRoomChat(room, sender, text, isSystem = false, chibi = null, senderId = null) {
  const entry = {
    id: 'c_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    sender,
    senderId,
    text: String(text).slice(0, 220),
    isSystem,
    chibi,
    ts: Date.now()
  };
  room.chat.push(entry);
  if (room.chat.length > 80) room.chat.shift();
  io.to(room.code).emit('chat:message', entry);
}

function buildStateForPlayer(room, viewerPlayerId) {
  const g = room.game;
  const publicPlayers = room.players.map((p, idx) => {
    const showCards = !g ? false : (
      p.playerId === viewerPlayerId ||
      (g.street === 'showdown' && !p.folded && !p.eliminated)
    );
    return {
      playerId: p.playerId,
      name: p.name,
      isBot: !!p.isBot,
      connected: p.isBot ? true : !!p.connected,
      ready: !!p.ready,
      chibi: p.chibi,
      seatIdx: idx,
      chips: p.chips || 0,
      bet: p.bet || 0,
      folded: !!p.folded,
      allIn: !!p.allIn,
      eliminated: !!p.eliminated,
      finishRank: p.finishRank || null,
      lastAction: p.lastAction || '',
      mood: p.mood || 'normal',
      showdownHandName: (g && g.street === 'showdown' && !p.folded && !p.eliminated && p.eval) ? p.eval.name : '',
      cards: showCards ? (p.cards || []) : (p.cards && p.cards.length === 2 ? [{ hidden: true }, { hidden: true }] : [])
    };
  });

  let heroHandName = '';
  const viewer = room.players.find(p => p.playerId === viewerPlayerId);
  if (g && viewer && viewer.cards && viewer.cards.length === 2 && !viewer.eliminated && room.settings.showHandHelper) {
    heroHandName = evaluateBestHand([...viewer.cards, ...g.community]).name;
  }

  const aliveCount = room.players.filter(p => !p.eliminated).length;

  return {
    code: room.code,
    hostId: room.hostId,
    phase: room.phase,
    settings: room.settings,
    players: publicPlayers,
    chat: room.chat,
    ledger,
    game: g ? {
      handNum: g.handNum,
      level: g.level,
      blinds: getBlindForCurrentHand(room),
      pendingBlindOverride: g.pendingBlindOverride || null,
      aliveCount,
      dealerIdx: g.dealerIdx,
      pot: g.pot,
      community: g.community,
      street: g.street,
      currentBet: g.currentBet,
      minRaise: g.minRaise,
      turnIdx: g.turnIdx,
      turnDeadline: g.turnDeadline || null,
      winnerIds: g.winnerIds,
      showdownLoserIds: g.showdownLoserIds || [],
      statusText: g.statusText,
      heroHandName,
      lastMatchResult: g.lastMatchResult || null
    } : null
  };
}

function broadcastRoomState(room) {
  for (const p of room.players) {
    if (!p.isBot && p.socketId) {
      io.to(p.socketId).emit('room:state', buildStateForPlayer(room, p.playerId));
    }
  }
}

// =========================================================================
// TOURNAMENT GAMEPLAY LOOP
// =========================================================================
function alivePlayers(room) {
  return room.players.filter(p => !p.eliminated);
}

function nextAliveIdx(room, fromIdx) {
  const n = room.players.length;
  for (let i = 1; i <= n; i++) {
    const idx = (fromIdx + i) % n;
    if (!room.players[idx].eliminated) return idx;
  }
  return -1;
}

function nextActionableIdx(room, fromIdx) {
  const n = room.players.length;
  for (let i = 1; i <= n; i++) {
    const idx = (fromIdx + i) % n;
    const p = room.players[idx];
    if (!p.eliminated && !p.folded && !p.allIn) return idx;
  }
  return -1;
}

function startTournament(room) {
  clearRoomTimers(room);
  if (room.players.length < 2) return;

  room.players.forEach(p => {
    registerClubMember(p.name, p.chibi);
    p.chips = room.settings.startingStack;
    p.cards = [];
    p.bet = 0;
    p.totalBet = 0;
    p.folded = false;
    p.allIn = false;
    p.eliminated = false;
    p.finishRank = null;
    p.actedThisStreet = false;
    p.lastAction = '';
    p.mood = 'normal';
    p.eval = null;
  });

  room.phase = 'playing';
  room.game = {
    handNum: 0,
    level: 1,
    customBlinds: null,
    pendingBlindOverride: null,
    dealerIdx: -1,
    deck: [],
    community: [],
    pot: 0,
    street: 'preflop',
    currentBet: room.settings.bbStart,
    minRaise: room.settings.bbStart,
    turnIdx: -1,
    turnDeadline: null,
    eliminatedOrder: [],
    winnerIds: [],
    showdownLoserIds: [],
    statusText: 'Chuẩn bị chia bài...',
    lastMatchResult: null
  };

  addRoomChat(
    room,
    'Hệ thống',
    `🏆 Giải đấu bắt đầu! ${room.players.length} người • Buy-in ${room.settings.buyIn.toLocaleString('vi-VN')}đ • Hạng 1 thắng hết, Hạng 2 huề tiền!`,
    true
  );

  startNextHand(room);
}

function postChips(room, player, amount, label) {
  const actual = Math.min(amount, player.chips);
  player.chips -= actual;
  player.bet += actual;
  player.totalBet += actual;
  room.game.pot += actual;
  if (player.chips === 0) {
    player.allIn = true;
    player.lastAction = 'ALL-IN!';
  } else if (label) {
    player.lastAction = `${label} ${fmtChip(actual)}`;
  }
  return actual;
}

function startNextHand(room) {
  if (!room.game || room.phase !== 'playing') return;
  clearRoomTimers(room);

  const alive = alivePlayers(room);
  if (alive.length <= 1) {
    finishTournament(room);
    return;
  }

  const g = room.game;
  g.handNum += 1;

  // Apply Host's heads-up custom blind override if queued for this hand
  if (g.pendingBlindOverride) {
    g.customBlinds = { ...g.pendingBlindOverride };
    g.pendingBlindOverride = null;
    addRoomChat(room, 'Hệ thống', `⚡ Áp dụng mức Blind Host chỉnh: ${fmtChip(g.customBlinds.sb)} / ${fmtChip(g.customBlinds.bb)}!`, true);
  } else {
    const newLevel = Math.floor((g.handNum - 1) / room.settings.handsPerLevel) + 1;
    if (newLevel > g.level) {
      g.level = newLevel;
      if (g.customBlinds) {
        g.customBlinds = {
          sb: g.customBlinds.sb + room.settings.blindInc,
          bb: g.customBlinds.bb + room.settings.blindInc
        };
      }
      const b = getBlindForCurrentHand(room);
      addRoomChat(room, 'Hệ thống', `⬆️ Tăng Blind Vòng ${g.level}: ${fmtChip(b.sb)} / ${fmtChip(b.bb)}!`, true);
    }
  }

  const blinds = getBlindForCurrentHand(room);
  g.deck = createDeck();
  g.community = [];
  g.pot = 0;
  g.street = 'preflop';
  g.currentBet = blinds.bb;
  g.minRaise = blinds.bb;
  g.winnerIds = [];
  g.showdownLoserIds = [];
  g.turnDeadline = null;

  room.players.forEach(p => {
    p.cards = [];
    p.bet = 0;
    p.totalBet = 0;
    p.folded = p.eliminated;
    p.allIn = false;
    p.actedThisStreet = false;
    p.lastAction = '';
    p.mood = 'normal';
    p.eval = null;
  });

  g.dealerIdx = nextAliveIdx(room, g.dealerIdx);
  const sbIdx = alive.length === 2 ? g.dealerIdx : nextAliveIdx(room, g.dealerIdx);
  const bbIdx = nextAliveIdx(room, sbIdx);

  room.players.forEach(p => {
    if (!p.eliminated) p.cards = [g.deck.pop(), g.deck.pop()];
  });

  postChips(room, room.players[sbIdx], blinds.sb, 'SB');
  postChips(room, room.players[bbIdx], blinds.bb, 'BB');
  g.currentBet = Math.max(room.players[sbIdx].bet, room.players[bbIdx].bet);
  g.turnIdx = nextActionableIdx(room, bbIdx);
  g.statusText = `Ván #${g.handNum} — Pre-Flop (Blind ${fmtChip(blinds.sb)}/${fmtChip(blinds.bb)})`;

  io.to(room.code).emit('sfx', 'card');
  scheduleTurn(room);
}

function scheduleTurn(room) {
  if (!room.game || room.phase !== 'playing') return;
  clearRoomTimers(room);
  const g = room.game;

  const activeInHand = room.players.filter(p => !p.eliminated && !p.folded);
  if (activeInHand.length === 1) {
    resolveSingleWinner(room, activeInHand[0]);
    return;
  }

  const canAct = activeInHand.filter(p => !p.allIn);
  const allMatched = canAct.every(p => p.actedThisStreet && p.bet === g.currentBet);
  if (canAct.length === 0 || (canAct.length === 1 && canAct[0].bet >= g.currentBet && allMatched) || allMatched) {
    g.turnIdx = -1;
    g.turnDeadline = null;
    broadcastRoomState(room);
    room.timers.nextStep = setTimeout(() => advanceStreet(room), 800);
    return;
  }

  if (g.turnIdx < 0 || room.players[g.turnIdx].folded || room.players[g.turnIdx].allIn || room.players[g.turnIdx].eliminated) {
    g.turnIdx = nextActionableIdx(room, g.turnIdx);
  }

  const current = room.players[g.turnIdx];
  if (current.isBot) {
    g.turnDeadline = null;
    broadcastRoomState(room);
    room.timers.turn = setTimeout(() => runBotAction(room, current), 850 + Math.random() * 550);
  } else {
    g.turnDeadline = Date.now() + TURN_TIMEOUT_MS;
    broadcastRoomState(room);
    room.timers.turn = setTimeout(() => {
      const toCall = Math.max(0, g.currentBet - current.bet);
      addRoomChat(room, 'Hệ thống', `⏰ ${current.name} hết giờ — tự động ${toCall === 0 ? 'Xem' : 'Bỏ bài'}.`, true);
      applyPlayerAction(room, current, toCall === 0 ? 'check' : 'fold', 0);
    }, TURN_TIMEOUT_MS);
  }
}

function applyPlayerAction(room, player, action, raiseTo = 0) {
  if (!room.game || room.phase !== 'playing') return;
  const g = room.game;
  const idx = room.players.findIndex(p => p.playerId === player.playerId);
  if (idx !== g.turnIdx) return;

  clearRoomTimers(room);
  const toCall = Math.max(0, g.currentBet - player.bet);

  if (action === 'fold') {
    player.folded = true;
    player.actedThisStreet = true;
    player.lastAction = 'Bỏ bài';
    io.to(room.code).emit('sfx', 'fold');
  } else if (action === 'check' && toCall === 0) {
    player.actedThisStreet = true;
    player.lastAction = 'Xem';
    io.to(room.code).emit('sfx', 'check');
  } else if (action === 'call') {
    const paid = postChips(room, player, toCall, null);
    player.actedThisStreet = true;
    if (!player.allIn) player.lastAction = `Theo ${fmtChip(paid)}`;
    io.to(room.code).emit('sfx', 'chip');
  } else if (action === 'raise') {
    const target = Math.max(g.currentBet + g.minRaise, Number(raiseTo) || 0);
    const needed = Math.max(0, target - player.bet);
    postChips(room, player, needed, null);
    if (player.bet > g.currentBet) {
      g.minRaise = Math.max(g.minRaise, player.bet - g.currentBet);
      g.currentBet = player.bet;
      room.players.forEach(p => { if (p.playerId !== player.playerId) p.actedThisStreet = false; });
    }
    player.actedThisStreet = true;
    if (!player.allIn) player.lastAction = `Tố ${fmtChip(player.bet)}`;
    io.to(room.code).emit('sfx', 'chip');
  } else {
    if (toCall === 0) {
      player.actedThisStreet = true;
      player.lastAction = 'Xem';
    } else {
      player.folded = true;
      player.actedThisStreet = true;
      player.lastAction = 'Bỏ bài';
    }
  }

  g.turnIdx = nextActionableIdx(room, idx);
  scheduleTurn(room);
}

function runBotAction(room, bot) {
  if (!room.game || room.phase !== 'playing') return;
  const g = room.game;
  const toCall = Math.max(0, g.currentBet - bot.bet);
  const blinds = getBlindForCurrentHand(room);
  const evalRes = evaluateBestHand([...bot.cards, ...g.community]);

  let strength = 0.25;
  if (g.street === 'preflop') {
    const [c1, c2] = bot.cards;
    const high = Math.max(c1.r, c2.r);
    const low = Math.min(c1.r, c2.r);
    if (c1.r === c2.r) strength = 0.66 + c1.r / 40;
    else if (high >= 13 && low >= 10) strength = 0.72;
    else if (high >= 11 && c1.s === c2.s) strength = 0.56;
    else strength = 0.24 + high / 48;
  } else {
    strength = Math.min(0.98, 0.2 + evalRes.cat * 0.16);
  }

  const roll = strength + (Math.random() * 0.24 - 0.12);
  if (toCall === 0) {
    if (roll > 0.72 && bot.chips > blinds.bb) {
      const raiseAmt = Math.min(bot.chips + bot.bet, g.currentBet + blinds.bb * 2);
      applyPlayerAction(room, bot, 'raise', raiseAmt);
    } else {
      applyPlayerAction(room, bot, 'check');
    }
  } else {
    const potOdds = toCall / Math.max(1, g.pot + toCall);
    if (roll > 0.8 && bot.chips > toCall + blinds.bb) {
      const raiseAmt = Math.min(bot.chips + bot.bet, g.currentBet + Math.max(g.minRaise, blinds.bb * 2));
      applyPlayerAction(room, bot, 'raise', raiseAmt);
    } else if (roll > potOdds + 0.12 || toCall <= blinds.bb) {
      applyPlayerAction(room, bot, 'call');
    } else {
      applyPlayerAction(room, bot, 'fold');
    }
  }
}

function advanceStreet(room) {
  if (!room.game || room.phase !== 'playing') return;
  const g = room.game;
  room.players.forEach(p => {
    p.bet = 0;
    p.actedThisStreet = false;
    if (!p.folded && !p.eliminated && !p.allIn) p.lastAction = '';
  });
  g.currentBet = 0;
  g.minRaise = getBlindForCurrentHand(room).bb;

  if (g.street === 'preflop') {
    g.street = 'flop';
    g.community.push(g.deck.pop(), g.deck.pop(), g.deck.pop());
    g.statusText = `Ván #${g.handNum} — FLOP`;
    io.to(room.code).emit('sfx', 'card');
  } else if (g.street === 'flop') {
    g.street = 'turn';
    g.community.push(g.deck.pop());
    g.statusText = `Ván #${g.handNum} — TURN`;
    io.to(room.code).emit('sfx', 'card');
  } else if (g.street === 'turn') {
    g.street = 'river';
    g.community.push(g.deck.pop());
    g.statusText = `Ván #${g.handNum} — RIVER`;
    io.to(room.code).emit('sfx', 'card');
  } else {
    resolveShowdown(room);
    return;
  }

  g.turnIdx = nextActionableIdx(room, g.dealerIdx);
  const activeNotAllIn = room.players.filter(p => !p.eliminated && !p.folded && !p.allIn);
  if (activeNotAllIn.length <= 1) {
    g.turnIdx = -1;
    broadcastRoomState(room);
    room.timers.nextStep = setTimeout(() => advanceStreet(room), 1150);
  } else {
    scheduleTurn(room);
  }
}

function resolveSingleWinner(room, winner) {
  const g = room.game;
  winner.chips += g.pot;
  winner.mood = 'win';
  g.winnerIds = [winner.playerId];
  g.showdownLoserIds = [];
  g.turnIdx = -1;
  g.turnDeadline = null;
  g.statusText = `🎉 ${winner.name} ăn pot ${fmtChip(g.pot)} (đối thủ bỏ bài)!`;
  io.to(room.code).emit('sfx', 'chip');
  broadcastRoomState(room);
  room.timers.nextStep = setTimeout(() => checkEliminations(room), 2600);
}

function resolveShowdown(room) {
  const g = room.game;
  g.street = 'showdown';
  g.turnIdx = -1;
  g.turnDeadline = null;

  const contenders = room.players.filter(p => !p.eliminated && !p.folded);
  contenders.forEach(p => {
    p.eval = evaluateBestHand([...p.cards, ...g.community]);
  });

  let remaining = [...contenders];
  const contrib = {};
  room.players.forEach(p => { contrib[p.playerId] = p.totalBet; });

  const summaries = [];
  let guard = 0;
  while (remaining.length > 0 && guard++ < 10) {
    const minBet = Math.min(...remaining.map(p => contrib[p.playerId] || 0));
    if (minBet <= 0) {
      remaining = remaining.filter(p => (contrib[p.playerId] || 0) > 0);
      continue;
    }
    let slice = 0;
    room.players.forEach(p => {
      const take = Math.min(contrib[p.playerId] || 0, minBet);
      contrib[p.playerId] = (contrib[p.playerId] || 0) - take;
      slice += take;
    });

    const bestScore = Math.max(...remaining.map(p => p.eval.score));
    const winners = remaining.filter(p => p.eval.score === bestScore);
    const share = Math.floor(slice / winners.length);
    const rem = slice - share * winners.length;
    winners.forEach((w, idx) => {
      w.chips += share + (idx === 0 ? rem : 0);
    });
    if (summaries.length === 0) {
      summaries.push(`${winners.map(w => w.name).join(' & ')} thắng ${fmtChip(slice)} (${winners[0].eval.name})`);
    }
    remaining = remaining.filter(p => (contrib[p.playerId] || 0) > 0);
  }

  room.players.forEach(p => {
    if ((contrib[p.playerId] || 0) > 0) {
      p.chips += contrib[p.playerId];
      contrib[p.playerId] = 0;
    }
  });

  // True hand winner(s): ONLY the player(s) with the highest hand score across all showdown contenders (Main Pot winner / split-pot winners)
  const overallBestScore = Math.max(...contenders.map(p => p.eval.score));
  g.winnerIds = contenders
    .filter(p => p.eval.score === overallBestScore)
    .map(p => {
      p.mood = 'win';
      return p.playerId;
    });

  // Identify losers who went to showdown (NOT folded players!)
  const showdownLoserIds = contenders
    .filter(p => !g.winnerIds.includes(p.playerId))
    .map(p => p.playerId);
  g.showdownLoserIds = showdownLoserIds;

  g.statusText = `🏆 ${summaries[0] || 'Showdown kết thúc'}`;
  io.to(room.code).emit('sfx', 'chip');
  broadcastRoomState(room);

  // Trigger fun showdown celebration: winner throws 💩 at showdown losers + shows 🖕 badge
  if (g.winnerIds.length > 0) {
    setTimeout(() => {
      io.to(room.code).emit('showdown:celebrate', {
        winnerIds: g.winnerIds,
        loserIds: showdownLoserIds
      });
    }, 650);
  }

  room.timers.nextStep = setTimeout(() => checkEliminations(room), SHOWDOWN_DELAY_MS);
}

function checkEliminations(room) {
  if (!room.game || room.phase !== 'playing') return;
  const g = room.game;
  const newlyOut = room.players.filter(p => !p.eliminated && p.chips <= 0);
  if (newlyOut.length > 0) {
    newlyOut.sort((a, b) => a.totalBet - b.totalBet);
    newlyOut.forEach(p => {
      p.eliminated = true;
      g.eliminatedOrder.push(p.playerId);
      const rank = room.players.length - g.eliminatedOrder.length + 1;
      p.finishRank = rank;
      addRoomChat(room, 'Hệ thống', `💀 ${p.name} đã bị loại ở Hạng ${rank}!`, true);
      if (p.socketId) {
        io.to(p.socketId).emit('player:eliminated', { rank, buyIn: room.settings.buyIn, totalPlayers: room.players.length });
      }
    });
  }

  const remaining = alivePlayers(room);
  if (remaining.length === 2 && newlyOut.length > 0) {
    addRoomChat(room, 'Hệ thống', `🔥 Chung kết 2 người! Host có thể bấm "⚡ Chỉnh Blind ván sau" để đẩy nhanh tốc độ.`, true);
  }

  if (remaining.length <= 1) {
    finishTournament(room);
  } else {
    startNextHand(room);
  }
}

function finishTournament(room) {
  if (!room.game || room.phase === 'finished') return;
  clearRoomTimers(room);
  room.phase = 'finished';

  const alive = alivePlayers(room);
  if (alive.length === 1) alive[0].finishRank = 1;

  const N = room.players.length;
  const B = room.settings.buyIn;
  const results = {};

  const participantNames = new Set(room.players.map(p => p.name.toLowerCase()));
  ledger.clubMembers.forEach(m => {
    if (!participantNames.has(m.name.toLowerCase())) {
      results[m.name] = { name: m.name, participated: false, rank: null, net: 0 };
    }
  });

  room.players.forEach(p => {
    let net = -B;
    if (N === 2) {
      net = p.finishRank === 1 ? B : -B;
    } else {
      if (p.finishRank === 1) net = (N - 2) * B;
      else if (p.finishRank === 2) net = 0;
      else net = -B;
    }
    results[p.name] = { name: p.name, participated: true, rank: p.finishRank, net };
  });

  const matchRecord = {
    id: 'm_' + Date.now(),
    roomCode: room.code,
    date: new Date().toLocaleString('vi-VN', { hour:'2-digit', minute:'2-digit', day:'2-digit', month:'2-digit', year:'numeric' }),
    buyIn: B,
    playerCount: N,
    handsPlayed: room.game.handNum,
    results
  };

  ledger.history.unshift(matchRecord);
  saveLedger();

  const champion = room.players.find(p => p.finishRank === 1) || room.players[0];
  room.game.lastMatchResult = {
    championName: champion.name,
    championChibi: champion.chibi,
    matchRecord
  };

  addRoomChat(room, 'Hệ thống', `👑 ${champion.name} VÔ ĐỊCH giải đấu! Kết quả đã lưu vào sổ lịch sử.`, true);
  broadcastRoomState(room);
  io.to(room.code).emit('tournament:finished', room.game.lastMatchResult);
}

// =========================================================================
// SOCKET.IO EVENTS
// =========================================================================
io.on('connection', socket => {
  let currentRoomCode = null;
  let currentPlayerId = null;

  socket.on('room:create', ({ playerId, name, chibi }, cb) => {
    const cleanName = String(name || 'Host').trim().slice(0, 16) || 'Host';
    const pid = playerId || ('u_' + Math.random().toString(36).slice(2, 10));
    const code = generateRoomCode();
    const player = {
      playerId: pid,
      socketId: socket.id,
      name: cleanName,
      isBot: false,
      connected: true,
      ready: true,
      chibi: chibi || defaultChibi()
    };
    const room = createRoom(code, player);
    registerClubMember(cleanName, player.chibi);

    currentRoomCode = code;
    currentPlayerId = pid;
    socket.join(code);
    addRoomChat(room, 'Hệ thống', `✨ ${cleanName} đã tạo phòng ${code}. Gửi link cho hội bạn vào chơi!`, true);
    broadcastRoomState(room);
    if (cb) cb({ ok: true, code, playerId: pid });
  });

  socket.on('room:join', ({ code, playerId, name, chibi, silent }, cb) => {
    const cleanCode = String(code || '').trim().toUpperCase();
    const room = rooms.get(cleanCode);
    if (!room) return cb && cb({ ok: false, error: `Không tìm thấy phòng "${cleanCode}". Kiểm tra lại mã phòng!` });

    const pid = playerId || ('u_' + Math.random().toString(36).slice(2, 10));
    const existing = room.players.find(p => p.playerId === pid);

    if (existing) {
      const wasDisconnected = !existing.connected;
      existing.socketId = socket.id;
      existing.connected = true;
      if (name && room.phase === 'lobby') existing.name = String(name).trim().slice(0, 16) || existing.name;
      if (chibi && room.phase === 'lobby') existing.chibi = chibi;
      currentRoomCode = cleanCode;
      currentPlayerId = pid;
      socket.join(cleanCode);
      if (wasDisconnected && !silent) {
        addRoomChat(room, 'Hệ thống', `🔄 ${existing.name} đã kết nối lại bàn.`, true);
      }
      broadcastRoomState(room);
      return cb && cb({ ok: true, code: cleanCode, playerId: pid, reconnected: true });
    }

    if (room.phase !== 'lobby') {
      return cb && cb({ ok: false, error: 'Giải đấu đang diễn ra, đợi ván sau nhé!' });
    }
    if (room.players.length >= 8) {
      return cb && cb({ ok: false, error: 'Phòng đã đủ tối đa 8 người!' });
    }

    const cleanName = String(name || `Bạn #${room.players.length + 1}`).trim().slice(0, 16);
    const newPlayer = {
      playerId: pid,
      socketId: socket.id,
      name: cleanName,
      isBot: false,
      connected: true,
      ready: false,
      chibi: chibi || randomChibi(room.players.length)
    };
    room.players.push(newPlayer);
    registerClubMember(cleanName, newPlayer.chibi);

    currentRoomCode = cleanCode;
    currentPlayerId = pid;
    socket.join(cleanCode);
    addRoomChat(room, 'Hệ thống', `👋 ${cleanName} vừa tham gia phòng!`, true);
    broadcastRoomState(room);
    if (cb) cb({ ok: true, code: cleanCode, playerId: pid });
  });

  // Instant state re-sync for mobile clients waking up from background
  socket.on('room:sync', ({ code, playerId }) => {
    const cleanCode = String(code || currentRoomCode || '').trim().toUpperCase();
    const pid = playerId || currentPlayerId;
    const room = rooms.get(cleanCode);
    if (!room || !pid) return;
    const existing = room.players.find(p => p.playerId === pid);
    if (!existing) return;
    existing.socketId = socket.id;
    existing.connected = true;
    currentRoomCode = cleanCode;
    currentPlayerId = pid;
    socket.join(cleanCode);
    io.to(socket.id).emit('room:state', buildStateForPlayer(room, pid));
  });

  socket.on('player:toggleReady', () => {
    const room = rooms.get(currentRoomCode);
    if (!room || room.phase !== 'lobby') return;
    const p = room.players.find(x => x.playerId === currentPlayerId);
    if (!p) return;
    p.ready = !p.ready;
    broadcastRoomState(room);
  });

  socket.on('room:updateSettings', newSettings => {
    const room = rooms.get(currentRoomCode);
    if (!room || room.hostId !== currentPlayerId || room.phase !== 'lobby') return;
    room.settings = {
      buyIn: Math.max(1000, Number(newSettings.buyIn) || 50000),
      startingStack: Math.max(1000, Number(newSettings.startingStack) || 500000),
      sbStart: Math.max(100, Number(newSettings.sbStart) || 10000),
      bbStart: Math.max(200, Number(newSettings.bbStart) || 20000),
      blindInc: Math.max(0, Number(newSettings.blindInc) ?? 10000),
      handsPerLevel: Math.max(1, Math.min(20, Number(newSettings.handsPerLevel) || 3)),
      showHandHelper: !!newSettings.showHandHelper
    };
    broadcastRoomState(room);
  });

  // Host override Small/Big Blind for the next hand when only 2 players remain (Heads-up)
  socket.on('game:setNextBlinds', ({ sb, bb }, cb) => {
    const room = rooms.get(currentRoomCode);
    if (!room || !room.game || room.phase !== 'playing') {
      return cb && cb({ ok: false, error: 'Chưa có ván đấu đang diễn ra.' });
    }
    if (room.hostId !== currentPlayerId) {
      return cb && cb({ ok: false, error: 'Chỉ Host mới được chỉnh Blind!' });
    }
    if (alivePlayers(room).length !== 2) {
      return cb && cb({ ok: false, error: 'Tính năng này chỉ bật khi bàn còn 2 người cuối!' });
    }
    const cleanSb = Math.max(100, Math.round(Number(sb) || 0));
    const cleanBb = Math.max(cleanSb, Math.round(Number(bb) || cleanSb * 2));
    room.game.pendingBlindOverride = { sb: cleanSb, bb: cleanBb };
    addRoomChat(room, 'Hệ thống', `⚡ Host đã đặt Blind ván tiếp theo: ${fmtChip(cleanSb)} / ${fmtChip(cleanBb)}!`, true);
    broadcastRoomState(room);
    if (cb) cb({ ok: true });
  });

  socket.on('room:addBot', () => {
    const room = rooms.get(currentRoomCode);
    if (!room || room.hostId !== currentPlayerId || room.phase !== 'lobby') return;
    if (room.players.length >= 8) return;
    const botNames = ['Minh Bot', 'Hương Bot', 'Tuấn Bot', 'Đạt All-in', 'Vy Bot', 'Khánh Gà', 'Nam Đô'];
    const used = new Set(room.players.map(p => p.name));
    const bName = botNames.find(n => !used.has(n)) || `Bot #${room.players.length + 1}`;
    const bot = {
      playerId: 'bot_' + Math.random().toString(36).slice(2, 8),
      socketId: null,
      name: bName,
      isBot: true,
      connected: true,
      ready: true,
      chibi: randomChibi(room.players.length)
    };
    room.players.push(bot);
    addRoomChat(room, 'Hệ thống', `🤖 Host đã thêm ${bName} vào bàn.`, true);
    broadcastRoomState(room);
  });

  socket.on('room:kick', ({ targetPlayerId }) => {
    const room = rooms.get(currentRoomCode);
    if (!room || room.hostId !== currentPlayerId || room.phase !== 'lobby') return;
    if (targetPlayerId === room.hostId) return;
    const idx = room.players.findIndex(p => p.playerId === targetPlayerId);
    if (idx === -1) return;
    const [removed] = room.players.splice(idx, 1);
    if (removed.socketId) io.to(removed.socketId).emit('room:kicked');
    addRoomChat(room, 'Hệ thống', `🚪 ${removed.name} đã rời phòng.`, true);
    broadcastRoomState(room);
  });

  socket.on('room:start', () => {
    const room = rooms.get(currentRoomCode);
    if (!room || room.hostId !== currentPlayerId) return;
    if (room.players.length < 2) return;
    startTournament(room);
  });

  socket.on('room:backToLobby', () => {
    const room = rooms.get(currentRoomCode);
    if (!room || room.hostId !== currentPlayerId) return;
    clearRoomTimers(room);
    room.phase = 'lobby';
    room.game = null;
    room.players.forEach(p => { p.ready = p.isBot || p.playerId === room.hostId; });
    broadcastRoomState(room);
  });

  socket.on('game:action', ({ action, raiseTo }) => {
    const room = rooms.get(currentRoomCode);
    if (!room || room.phase !== 'playing') return;
    const player = room.players.find(p => p.playerId === currentPlayerId);
    if (!player) return;
    applyPlayerAction(room, player, action, raiseTo);
  });

  socket.on('chat:send', ({ text }) => {
    const room = rooms.get(currentRoomCode);
    if (!room || !text || !String(text).trim()) return;
    const player = room.players.find(p => p.playerId === currentPlayerId);
    if (!player) return;
    addRoomChat(room, player.name, String(text).trim(), false, player.chibi, player.playerId);
  });

  socket.on('emoji:throw', ({ targetPlayerId, emoji }) => {
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    const sender = room.players.find(p => p.playerId === currentPlayerId);
    const receiver = room.players.find(p => p.playerId === targetPlayerId);
    if (!sender || !receiver) return;
    const allowed = ['💣', '💩', '😂', '😭', '🍅', '🍻'];
    const safeEmoji = allowed.includes(emoji) ? emoji : '💣';
    io.to(room.code).emit('emoji:thrown', { fromId: sender.playerId, toId: receiver.playerId, emoji: safeEmoji });
    const verb = safeEmoji === '💣' ? 'quăng bom vào' : safeEmoji === '💩' ? 'quăng shit vào' : `gửi ${safeEmoji} tới`;
    addRoomChat(room, 'Hiệu ứng', `${sender.name} vừa ${verb} ${receiver.name}! ${safeEmoji}`, true);
  });

  socket.on('ledger:addAbsentMember', ({ name }) => {
    const room = rooms.get(currentRoomCode);
    if (!room || room.hostId !== currentPlayerId) return;
    registerClubMember(name, randomChibi(ledger.clubMembers.length));
    broadcastRoomState(room);
  });

  socket.on('ledger:clear', () => {
    const room = rooms.get(currentRoomCode);
    if (!room || room.hostId !== currentPlayerId) return;
    ledger.history = [];
    saveLedger();
    broadcastRoomState(room);
  });

  socket.on('disconnect', () => {
    if (!currentRoomCode || !currentPlayerId) return;
    const room = rooms.get(currentRoomCode);
    if (!room) return;
    const p = room.players.find(x => x.playerId === currentPlayerId);
    if (p && p.socketId === socket.id) {
      p.connected = false;
      p.socketId = null;
      broadcastRoomState(room);
    }
    const anyHumanConnected = room.players.some(x => !x.isBot && x.connected);
    if (!anyHumanConnected) {
      setTimeout(() => {
        const r = rooms.get(currentRoomCode);
        if (r && !r.players.some(x => !x.isBot && x.connected)) {
          clearRoomTimers(r);
          rooms.delete(currentRoomCode);
        }
      }, 30 * 60 * 1000);
    }
  });
});

server.listen(PORT, () => {
  console.log(`♠️ Poker Bạn Bè Online đang chạy tại http://localhost:${PORT}`);
});
