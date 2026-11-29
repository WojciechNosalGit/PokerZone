'use strict';

const pokerView = (() => {
  const { formatAmount: money, displayName, wagerKind, nextHandDelay } = pokerGame;
  const { currentHandScore, rank5, handNames } = pokerCards;
  const streetNames = { preflop: 'Preflop', flop: 'Flop', turn: 'Turn', river: 'River', showdown: 'Showdown' };
  const htmlEntities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const escapeHTML = value => String(value).replace(/[&<>"']/g, char => htmlEntities[char]);
  const formatPercent = new Intl.NumberFormat('pl-PL', { style: 'percent', maximumFractionDigits: 0 }).format;
  const formatWinRate = new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' }).format;
  const formatBigBlinds = value => `${value.toLocaleString('pl-PL', { maximumFractionDigits: 2 })} BB`;
  const defaultRaiseBigBlinds = 3;
  const turnWarningSeconds = 5;
  const suitNames = { '♥': 'hearts', '♠': 'spades', '♦': 'diamonds', '♣': 'clubs' };
  const rankLabel = rank => ({ 14: 'A', 13: 'K', 12: 'Q', 11: 'J' })[rank] ?? String(rank);
  const analysisPreference = 'poker-lab-show-analysis';
  const sessionStatsHelp = 'VPIP: jak często dobrowolnie wchodzisz do puli przed flopem. PFR: jak często podbijasz przed flopem. Boty zaczną lekko dostosowywać decyzje po 4 rozdaniach. Pamięć działa do końca tej sesji.';
  const avatarActionNames = new Map([['check', 'Check'], ['call', 'Call'], ['bet', 'Bet'], ['raise', 'Raise']]);
  const positionNames = {
    BTN: 'Dealer / Button', SB: 'Small Blind', BB: 'Big Blind', 'BTN / SB': 'Dealer / Small Blind',
    UTG: 'Under the Gun', 'UTG+1': 'Under the Gun +1', 'UTG+2': 'Under the Gun +2', HJ: 'Hijack', CO: 'Cutoff'
  };
  // Każdy stołek ma stałe miejsce, licząc od gracza przez lewy i górny brzeg.
  const seatClasses = [
    'hero-seat', 'lower-seat', 'side-seat', 'upper-seat', 'top-seat',
    'upper-seat right-seat', 'side-seat right-seat', 'lower-seat right-seat'
  ];
  const seatPositions = {
    2: [0, 4],
    3: [0, 3, 5],
    4: [0, 2, 4, 6],
    5: [0, 1, 3, 5, 7],
    6: [0, 1, 3, 4, 5, 7],
    7: [0, 1, 2, 3, 5, 6, 7],
    8: [0, 1, 2, 3, 4, 5, 6, 7]
  };
  const seatClass = (count, id) => seatClasses[seatPositions[count][id]];

  function applySeatProfile(root, player) {
    const seat = root.querySelector(`[data-seat="${player.id}"]`);
    if (!seat) return;
    pokerAvatars.setAvatar(seat.querySelector('.seat-avatar'), player.avatar);
    const label = player.name;
    const plate = seat.querySelector('.seat-name');
    plate.textContent = label;
    plate.dataset.tooltip = label;
    seat.setAttribute('aria-label', `Miejsce gracza ${label}`);
    seat.querySelector('.pocket-cards')?.setAttribute('aria-label', `Karty gracza ${label}`);
  }

  function applyProfile(root, state) {
    if (state) applySeatProfile(root, state.players[0]);
  }

  function cardHTML(card) {
    if (card === null) return '<div class="card blank" aria-label="Karta jeszcze nieodkryta"></div>';
    if (card === 'back') return '<div class="card back" aria-label="Karta zakryta"></div>';
    const rank = rankLabel(card.r);
    const red = card.s === '♥' || card.s === '♦';
    const safeRank = escapeHTML(rank);
    const safeSuit = escapeHTML(card.s);
    return `<div class="card face${red ? ' red' : ''}" data-suit="${suitNames[card.s] || ''}" aria-label="${safeRank} ${safeSuit}">
      <span class="rank">${safeRank}</span><span class="suit">${safeSuit}</span>
    </div>`;
  }

  function pocketCardsHTML(player, state, preview) {
    if (!player.hand.length) return '<div class="pocket-space" aria-hidden="true"></div>';
    const ownSeat = !preview && player.id === 0;
    const showdown = !ownSeat && (state.runoutFrom || state.street === 'showdown') && !player.folded;
    const reveal = ownSeat || showdown;
    const cards = player.hand.map(card => showdown
      ? `<div class="showdown-card">${cardHTML(card)}<div class="showdown-back" aria-hidden="true">${cardHTML('back')}</div></div>`
      : cardHTML(reveal ? card : 'back')).join('');
    const appearance = showdown ? ' pocket-showdown' : reveal ? '' : ' pocket-covered';
    const hidden = !ownSeat && player.folded ? ' aria-hidden="true"' : '';
    return `<div class="cards pocket-cards${appearance}" role="group" aria-label="Karty gracza ${escapeHTML(player.name)}"${hidden}>${cards}</div>`;
  }

  function chipPileHTML(chips, maxStacks = 3) {
    const chipsPerStack = 5;
    const visible = [...chips].sort((a, b) => b - a).slice(0, maxStacks * chipsPerStack);
    const stacks = [];
    for (let offset = 0; offset < visible.length; offset += chipsPerStack) {
      const stack = visible.slice(offset, offset + chipsPerStack);
      const discs = stack.map((value, level) =>
        `<span class="chip-disc" data-denomination="${value}" style="--chip-level:${level}"></span>`).join('');
      stacks.push(`<span class="chip-stack" style="--stack-levels:${stack.length - 1}">${discs}</span>`);
    }
    return `<span class="chip-pile" aria-hidden="true">${stacks.join('')}</span>`;
  }

  const wagerChipPositions = [
    [-0.47, -0.35], [0.45, 0.29], [-1.41, 0.34], [1.43, -0.32],
    [0.49, -0.38], [-0.49, 0.39], [-1.43, -0.32], [1.42, 0.36]
  ];

  function chipScatterHTML(chips) {
    const capacity = wagerChipPositions.length;
    const overflow = Math.max(0, chips.length - capacity);
    const discs = wagerChipPositions.slice(0, chips.length).map(([x, y], slot) => {
      // Przy większej stawce zostaw na filcu pierwsze żetony i te dorzucone ostatnio.
      const index = slot < capacity / 2 ? slot : slot + overflow;
      return `<span class="wager-chip" data-chip-index="${index}" style="--chip-x:${x};--chip-y:${y}"><span class="chip-disc" data-denomination="${chips[index]}"></span></span>`;
    });
    return `<span class="chip-scatter" aria-hidden="true">${discs.join('')}</span>`;
  }

  function actionLabelHTML(action, className = 'action-label') {
    return action ? `<span class="${className}" data-action="${escapeHTML(action.kind)}">${escapeHTML(action.text)}</span>` : '';
  }

  function logEntryHTML(entry) {
    if (!entry.action) {
      return `<li class="log-entry log-event log-${escapeHTML(entry.kind)}">${escapeHTML(entry.text)}</li>`;
    }
    const details = entry.analysis ? `<div class="log-analysis"><span>Equity <strong>${formatPercent(entry.analysis.equity)}</strong></span><span>Pot odds <strong>${formatPercent(entry.analysis.potOdds)}</strong></span></div>` : '';
    return `<li class="log-entry">
     <div class="log-action"><strong>${escapeHTML(entry.playerName)}</strong>${actionLabelHTML(entry.action)}</div>
     ${details}
    </li>`;
  }

  function tableSeatHTML(player, state, interactiveProfile, clock, preview = false) {
    const hero = player.id === 0;
    const participating = player.hand.length === 2;
    if (!preview && !hero && !participating && !player.waiting) return '';

    const amount = player.bet;
    const allIn = participating && !player.folded && player.allIn;
    const turn = state.phase === 'betting' && !state.dealing && state.actor === player.id;
    const preset = pokerAvatars.isPreset(player.avatar) ? ` data-avatar-preset="${player.avatar}"` : '';
    const portrait = `<span class="seat-avatar"${preset} aria-hidden="true"></span>`;
    const ring = turn && player.kind === 'human' && clock
      ? '<span class="turn-clock" role="timer" aria-label="Czas na ruch"><span class="zone-visually-hidden turn-clock-label"></span></span>' : '';
    const avatarControl = hero && interactiveProfile
      ? `<div class="hero-tools">
         <button type="button" id="table-profile" class="hero-profile" aria-label="Twój profil" aria-haspopup="dialog" aria-controls="player-profile" data-tooltip="Profil">
           ${portrait}<span class="zone-tooltip hero-profile-label" aria-hidden="true">Profil</span>
         </button>
         ${ring}
         <button type="button" id="write-chat" class="zone-tooltip hero-chat-button" aria-haspopup="dialog" aria-controls="table-chat-dialog">Napisz</button>
       </div>`
      : portrait + ring;
    const seatStatus = player.folded ? 'spot-folded' : 'spot-active';
    const label = escapeHTML(player.name);
    const positionLabel = player.position
      ? `<abbr tabindex="0" data-tooltip="${escapeHTML(positionNames[player.position] ?? player.position)}">${escapeHTML(player.position)}</abbr>`
      : '';
    const action = player.folded || player.lastAction?.kind === 'blind' ? null : player.lastAction;
    const avatarAction = !allIn && avatarActionNames.get(action?.kind);
    const allInMarker = allIn ? '<span class="all-in-badge"><span class="all-in-suit" aria-hidden="true">♠</span>All-in</span>' : '';
    const wager = amount > 0
      ? `<div class="spot-chips${allIn ? ' all-in-wager' : ''}" role="group" aria-label="Stawka w obecnej rundzie: ${money(amount)} żetonów">${chipScatterHTML(player.betChips)}<strong>${money(amount)}</strong>${allInMarker}</div>`
      : allInMarker;
    const dealer = player.id === state.dealer;
    return `<section class="table-seat ${seatClass(state.players.length, player.id)}" data-seat="${player.id}" aria-label="Miejsce gracza ${label}">
   <div class="bet-spot ${seatStatus} ${amount > 0 ? 'has-bet' : ''} ${turn ? 'turn' : ''}">
     ${pocketCardsHTML(player, state, preview)}
     <div class="seat-info">
       <div class="seat-details">
         <div class="seat-name" data-tooltip="${label}">${label}</div>
         <div class="money">${money(player.stack)}</div>
       </div>
       ${avatarAction ? actionLabelHTML({ kind: action.kind, text: avatarAction }, 'action-label avatar-action') : ''}
       ${avatarControl}
     </div>
     <div class="seat-position">${positionLabel}</div>
     <div class="seat-action">${allIn || avatarAction ? '' : actionLabelHTML(action)}</div>
   </div>
   ${wager ? `<div class="seat-wager">${wager}</div>` : ''}
   ${dealer ? '<div class="seat-role-markers"><span class="position-badge pos-d" tabindex="0" data-tooltip="Dealer / button">D</span></div>' : ''}
  </section>`;
  }

  function feltHTML(state, { pot, seats, extra = '', handNumber = state.handNo, tutorial, runningOut = false }) {
    const playersInGame = state.players.filter(seat => seat.stack > 0
      || (state.phase === 'betting' && seat.hand.length === 2 && seat.allIn)).length;
    return `<div class="felt" data-seats="${state.players.length}"${tutorial ? ' data-tutorial' : ''}${runningOut ? ' data-runout' : ''} role="group" aria-label="Stół pokerowy">
   <div class="table-corner table-round">
     ${handNumber ? `<span class="table-hand-cards" role="img" aria-label="Rozdanie ${handNumber}"><strong aria-hidden="true">${money(handNumber)}</strong></span>` : ''}
     <span class="table-stakes">NL ${state.smallBlind}/${state.bigBlind}</span>
   </div>
   <div class="table-corner table-players" role="img" aria-label="Gracze w grze: ${playersInGame}">
     <span class="table-player-icon" aria-hidden="true"></span><strong aria-hidden="true">${playersInGame}</strong>
   </div>
   <div class="felt-center">
     <div class="board-meta">
       ${centerPotHTML(pot, state.potChips, state.phase)}
       <div class="street">${streetNames[state.street] || ''}</div>
     </div>
     <div class="board-row"><div class="board">${Array.from({ length: 5 }, (_, i) => cardHTML(state.board[i] || null)).join('')}</div><div class="deal-deck card back" aria-hidden="true"></div></div>
   </div>
   ${seats}${extra}
 </div>`;
  }

  function seatPlaceholderHTML(count, id, selectable = false, busy = false) {
    const avatar = '<span class="seat-avatar" aria-hidden="true"></span>';
    const plate = selectable
      ? `<button class="seat-info available-seat-button" type="button" data-online-seat="${id}" aria-label="Usiądź na miejscu ${id + 1}" ${busy ? 'disabled' : ''}>Usiądź${avatar}</button>`
      : `<div class="seat-info"><span>Czeka na gracza</span>${avatar}</div>`;
    return `<section class="table-seat ${seatClass(count, id)} seat-placeholder" data-seat="${id}">
           <div class="bet-spot"><div class="pocket-space"></div>
             ${plate}
             <div class="seat-position" aria-hidden="true"></div><div class="seat-action" aria-hidden="true"></div>
           </div>
         </section>`;
  }

  function renderSeatPicker(root, offer, chooseSeat, busy) {
    const { bigBlind, occupants, spots } = offer;
    const state = offer.state ?? { smallBlind: bigBlind / 2, bigBlind, phase: 'idle', board: [], potChips: [],
      players: spots.map((spot, id) => ({ id, name: occupants?.[id]?.name ?? (spot === 'bot' ? 'Bot' : 'Gracz'),
        avatar: occupants?.[id]?.avatar, stack: spot === 'free' ? 0 : pokerGame.buyInFor(bigBlind), bet: 0, contributed: 0, hand: [] })) };
    const seats = state.players.map((player, id) => spots[id] === 'free'
      ? seatPlaceholderHTML(spots.length, id, true, busy)
      : tableSeatHTML(player, state, false, null, true)).join('');
    const pot = state.players.reduce((total, player) => total + player.contributed, 0);
    const markup = feltHTML(state, { pot, seats });
    const stage = root.querySelector('.felt[data-seat-selection]');
    const focused = document.activeElement?.closest('[data-online-seat]');
    if (stage) {
      const template = document.createElement('template');
      template.innerHTML = markup;
      [...template.content.firstElementChild.children].forEach((replacement, index) => {
        const current = stage.children[index];
        const button = current.querySelector('[data-online-seat]');
        if (button && replacement.querySelector('[data-online-seat]')) button.disabled = busy;
        else if (current.outerHTML !== replacement.outerHTML) current.replaceWith(replacement);
      });
    } else {
      root.innerHTML = `<div class="layout"><div class="table-panel">${markup}</div></div>`;
      const table = root.querySelector('.felt');
      table.dataset.seatSelection = '';
      table.addEventListener('click', event => {
        const button = event.target.closest('[data-online-seat]:enabled');
        if (button) chooseSeat(Number(button.dataset.onlineSeat));
      });
    }
    if (!stage || (focused && !focused.isConnected)) {
      root.querySelector('[data-online-seat]:enabled')?.focus({ preventScroll: true });
    }
  }

  function centerPotHTML(amount, chips, phase) {
    const settled = phase !== 'betting';
    return `<div class="pot-display${settled ? ' pot-display-settled' : ''}" role="group" aria-label="Pula ${money(amount)} żetonów">
   <div class="pot-chips${settled ? ' pot-chips-settled' : ''}" aria-hidden="true">${chipPileHTML(chips, 4)}</div>
   <span class="pot-label" aria-hidden="true">Pula</span>
   <strong class="pot-value">${money(amount)}</strong>
  </div>`;
  }

  const nextHandButton = `<button class="next-hand action-replacement" id="nextHand" type="button" style="--next-hand-delay:${nextHandDelay}ms">
   Następne rozdanie <span aria-hidden="true">→</span>
   <svg class="next-hand-outline" aria-hidden="true">
     <path class="next-hand-track"/>
     <path class="next-hand-progress" pathLength="100"/>
   </svg>
  </button>`;

  function layoutNextHandOutline(button) {
    const { clientWidth: width, clientHeight: height } = button;
    if (width <= 2 || height <= 2) return;
    const right = width - 1;
    const bottom = height - 1;
    const cut = Number.parseFloat(getComputedStyle(button).getPropertyValue('--next-hand-cut'));
    const radius = Math.min(cut || 8, (width - 2) / 2, (height - 2) / 2);
    const corner = cut ? 'L' : `A ${radius} ${radius} 0 0 1`;
    const path = [
      `M ${width / 2} 1 H ${right - radius} ${corner} ${right} ${1 + radius}`,
      `V ${bottom - radius} ${corner} ${right - radius} ${bottom}`,
      `H ${1 + radius} ${corner} 1 ${bottom - radius}`,
      `V ${1 + radius} ${corner} ${1 + radius} 1 Z`
    ].join(' ');
    for (const outline of button.querySelectorAll('.next-hand-outline path')) outline.setAttribute('d', path);
  }

  function layoutRoundOutcome(button) {
    if (button.querySelector('.next-hand-outline')) layoutNextHandOutline(button);
    for (const winner of button.parentElement.querySelectorAll('.round-award-winner')) {
      const available = winner.clientWidth;
      if (!available) continue;
      const name = winner.firstElementChild;
      name.style.fontSize = '';
      const width = name.offsetWidth;
      if (width >= available) name.style.fontSize = `${(available - 1) / width}em`;
    }
  }

  function roundOutcomeSummaryHTML(state, payouts) {
    const awards = (state.payouts ?? payouts).filter(([, amount]) => amount > 0).sort((a, b) => b[1] - a[1]);
    if (!awards.length) {
      return state.summary ? `<p class="round-outcome-summary" role="status">${escapeHTML(state.summary)}</p>` : '';
    }
    const showdown = state.street === 'showdown';
    const multiple = awards.length > 1;
    const boardHand = multiple && state.board.length === 5 ? describeScore(rank5(state.board)) : '';
    const splitPot = multiple ? awards.reduce((total, [, amount]) => total + amount, 0) : 0;
    return `<div class="round-outcome-summary${multiple ? ' round-outcome-multiple' : ''}" role="status">
     <h2 class="round-outcome-heading"><span aria-hidden="true">🏆</span> ${multiple ? 'Podział puli' : 'Zwycięzca'}</h2>
     ${multiple ? `<p class="round-split-pot"><span class="bankroll-icon" aria-hidden="true"></span> Pula ${money(splitPot)}</p>` : ''}
     <ul class="round-awards" role="list" aria-label="Wynik rozdania">
       ${awards.map(([id, amount]) => {
         const winner = state.players[id];
         const hand = !multiple && showdown && winner.hand.every(Boolean)
           ? describeScore(currentHandScore(winner.hand, state.board)) : '';
         const reason = showdown ? hand || 'Showdown' : 'Po foldzie';
         return `<li class="round-award">
           ${multiple ? `<span class="seat-avatar round-award-avatar" data-award-seat="${id}" aria-hidden="true"></span>` : ''}
           <strong class="round-award-winner"><span>${escapeHTML(winner.name)}</span></strong>
           ${multiple ? '' : `<span class="round-award-hand"><span aria-hidden="true">${showdown ? '♠' : '↪'}</span> ${reason}</span>`}
           <strong class="round-award-amount">${multiple ? '' : '<span class="bankroll-icon" aria-hidden="true"></span>'}+${money(amount)}<span class="zone-visually-hidden"> żetonów</span></strong>
         </li>`;
       }).join('')}
     </ul>
     ${boardHand ? `<p class="round-board-hand"><span aria-hidden="true">♠</span> <span>Układ na stole: <strong>${boardHand}</strong></span></p>` : ''}
   </div>`;
  }

  function controlsHTML(state, { pot, min, outgoing, returning, returningWagers, enteringPresets, tutorial, online, payouts }) {
    const { smallBlind, bigBlind } = state;
    const player = state.players[0];
    const connected = !online || online.connected;
    const active = connected && state.phase === 'betting' && player.hand.length === 2 && !player.folded && !player.allIn;
    const canAct = active && !state.dealing && state.actor === 0;
    const toCall = active ? Math.max(0, state.currentBet - player.bet) : 0;
    const guided = tutorial && !tutorial.practice;
    const allows = action => !guided || tutorial.actions?.includes(action);
    const canFold = active && allows('fold') && (!guided || canAct);
    const canCall = canAct && allows('call');
    const max = Math.min(player.bet + player.stack, tutorial?.raiseMax ?? Infinity);
    const canRaise = canAct && allows('raise') && player.canRaise && max > state.currentBet;
    const lowerLimit = Math.min(min, max);
    const target = Math.min(max, Math.max(lowerLimit, defaultRaiseBigBlinds * bigBlind));
    const alignedLimits = lowerLimit % smallBlind === 0 && max % smallBlind === 0;
    const chipRange = outgoing?.slider ?? { min: lowerLimit, max, step: alignedLimits ? smallBlind : 'any', value: target };
    const blindRange = outgoing?.blindSlider ?? {
      min: lowerLimit / bigBlind,
      max: max / bigBlind,
      step: alignedLimits ? smallBlind / bigBlind : 'any',
      value: target / bigBlind
    };
    const customBlinds = Number(blindRange.value);
    const raiseByPot = fraction => Math.round((state.currentBet + pot * fraction) / smallBlind) * smallBlind;
    const preflop = state.street === 'preflop';
    const preflopTarget = Math.round(2.5 * bigBlind);
    const presets = preflop
      ? [['2 BB', 2 * bigBlind], ['2,5 BB', preflopTarget], [formatBigBlinds(customBlinds), Math.round(customBlinds * bigBlind)]]
      : [['30% puli', raiseByPot(0.3)], ['50% puli', raiseByPot(0.5)], ['70% puli', raiseByPot(0.7)]];
    presets.push(['All-in', player.bet + player.stack]);
    const complete = state.phase === 'finished' || state.phase === 'gameover';
    const concealed = complete ? 'aria-hidden="true"' : '';
    const amount = canRaise ? money(target) : outgoing?.amount ?? '';
    const callLabel = outgoing?.call ?? (active ? toCall === 0 ? 'Check' : 'Call ' + money(Math.min(toCall, player.stack)) : 'Check / Call');
    const wagerName = avatarActionNames.get(wagerKind(state));
    const raiseLabel = outgoing?.raise ?? (canRaise ? wagerName + ' ' + money(target) : wagerName);
    const refillPractice = tutorial?.practice && state.phase === 'gameover';
    const rematch = online?.host && state.phase === 'gameover';
    const next = guided || refillPractice
      ? `<button class="next-hand action-replacement" id="nextHand" type="button">${escapeHTML(tutorial.nextLabel)} <span aria-hidden="true">→</span></button>`
      : nextHandButton;
    const replacement = rematch
      ? `<button class="next-hand action-replacement" id="nextHand" type="button" ${connected ? '' : 'disabled'}>Nowa partia</button>`
      : connected && (state.phase === 'finished' || refillPractice) ? next : '';

    function stepperHTML(suffix, label, stepLabel, range) {
      const showBlinds = suffix && !preflop;
      return `<div class="raise-stepper${suffix ? ' raise-stepper-secondary' : ''}">
        <button class="raise-step" type="button" id="raiseLess${suffix}" aria-label="Zmniejsz stawkę ${stepLabel}" disabled><span aria-hidden="true">−</span></button>
        <input id="raiseSlider${suffix}" type="range" aria-label="${label}" ${suffix ? `aria-valuetext="${formatBigBlinds(customBlinds)}"` : ''} min="${range.min}" max="${range.max}" step="${range.step}" value="${range.value}" ${canRaise && Number(range.min) < Number(range.max) ? '' : 'disabled'}>
        <button class="raise-step" type="button" id="raiseMore${suffix}" aria-label="Zwiększ stawkę ${stepLabel}" disabled><span aria-hidden="true">+</span></button>
        ${showBlinds ? `<output id="raiseBlindValue" for="raiseSliderSecondary">${formatBigBlinds(customBlinds)}</output>` : ''}
      </div>`;
    }

    return `<div class="raise-controls${returningWagers ? ' round-wagers-enter' : ''}" role="group" aria-label="Wysokość stawki">
   ${stepperHTML('', 'Stawka w żetonach', 'o jeden small blind', chipRange)}
   <output id="raiseTo" for="raiseSlider raiseSliderSecondary raiseLess raiseMore raiseLessSecondary raiseMoreSecondary" aria-label="Stawka w żetonach">${escapeHTML(amount)}</output>
   ${stepperHTML('Secondary', 'Stawka w big blindach', 'w big blindach', blindRange)}
   <div class="raise-presets${enteringPresets ? ' raise-presets-enter' : ''}">
    ${presets.map(([label, amount], index) => `<button type="button" ${preflop && index === 2 ? 'id="raiseBlindPreset"' : ''} data-raise-to="${amount}" aria-pressed="false" ${canRaise && amount >= lowerLimit && amount <= max ? '' : 'disabled'}>${label}</button>`).join('')}
   </div>
  </div><div class="action-grid${complete ? ' round-complete' : ''}${outgoing ? ' round-transition' : ''}${returning ? ' round-start' : ''}">
   <button class="fold" id="fold" aria-pressed="${state.foldPending}" ${canFold ? '' : 'disabled'} ${concealed}>Fold<span class="fold-pending-indicator" aria-hidden="true">✓</span></button>
   <button class="call" id="call" ${canCall ? '' : 'disabled'} ${concealed}>${escapeHTML(callLabel)}</button>
   <button class="raise" id="raise" ${canRaise ? '' : 'disabled'} ${concealed}>${escapeHTML(raiseLabel)}</button>
   ${replacement ? `<div class="round-outcome">
     ${roundOutcomeSummaryHTML(state, payouts)}
     ${replacement}
   </div>` : ''}
  </div>`;
  }

  function statusHTML(state, player, online) {
    if (online && !online.connected) return 'Czekamy na połączenie wszystkich graczy.';
    if (player.waiting) return 'Zagrasz od następnego rozdania po wpłaceniu big blinda.';
    if (state.phase === 'finished' || state.phase === 'gameover') {
      return `<span class="result-title">${escapeHTML(state.summary)}</span>`;
    }
    if (state.dealing) return 'Tasowanie i rozdawanie kart…';
    if (state.phase !== 'betting') return 'Przygotowanie rozdania';
    if (state.runoutFrom) return '<button class="skip-runout" id="skip-runout" type="button">Pomiń animację</button>';
    if (state.actor === -1) return state.street === 'river' ? 'Showdown…' : 'Odkrywanie kart wspólnych…';
    if (state.actor !== 0) {
      const actor = state.players[state.actor];
      return `Ruch: <strong>${escapeHTML(online ? actor.name : displayName(actor))}</strong> ${online ? 'podejmuje decyzję…' : 'analizuje rozdanie…'}`;
    }
    const toCall = Math.min(Math.max(0, state.currentBet - player.bet), player.stack);
    return `<strong>Twoja kolej.</strong> Wybierz ruch. Do sprawdzenia: <strong>${money(toCall)}</strong>`;
  }

  function describeScore(score, includeRanks = false) {
    if (!score) return '';
    const [kind, high, second] = score;
    if (kind === 8 && high === 14) return 'Poker królewski';
    if (!includeRanks) return handNames[kind];
    const ranks = kind === 2 || kind === 6 ? `${rankLabel(high)} i ${rankLabel(second)}` : rankLabel(high);
    return `${handNames[kind]} (${ranks})`;
  }

  function handStatusHTML(hand, board) {
    const name = describeScore(currentHandScore(hand, board), true);
    return name ? `<span class="table-corner hand-status">Układ <strong>${name}</strong></span>` : '';
  }

  function createView(root, game, openProfile, { nextHand = game.startHand, replay, advanceOverview, onTurnTick } = {}) {
    const find = selector => root.querySelector(selector);
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const outcomeResize = typeof ResizeObserver === 'function'
      ? new ResizeObserver(entries => entries.forEach(({ target }) => layoutRoundOutcome(target))) : null;
    function positionOverview(spotlight, bubble = find('.tutorial-overview')) {
      bubble?.style.setProperty('--spotlight-height', `${spotlight.offsetHeight}px`);
    }
    const overviewResize = advanceOverview && typeof ResizeObserver === 'function'
      ? new ResizeObserver(([{ target }]) => positionOverview(target)) : null;
    let showAnalysis = false;
    let previousSessionId;
    let previousPhase;
    let clockFrame;
    let clockTurn;
    let lastClockSecond;
    try {
      showAnalysis = localStorage.getItem(analysisPreference) === 'true';
    } catch {
      // Widoczność można zmienić także wtedy, gdy przeglądarka blokuje zapis preferencji.
    }

    function startClock(clock, { sessionId, handNo, street, actor }) {
      const turn = `${sessionId}:${handNo}:${street}:${actor}`;
      if (turn !== clockTurn) {
        clockTurn = turn;
        lastClockSecond = turnWarningSeconds + 1;
      }
      const element = find('.turn-clock');
      if (!element || !clock) return;
      const label = element.querySelector('.turn-clock-label');
      const refresh = () => {
        const remaining = Math.max(0, clock.endsAt - performance.now());
        const seconds = Math.ceil(remaining / 1000);
        const text = seconds + ' s';
        if (label.textContent !== text) label.textContent = text;
        element.style.setProperty('--time-left', remaining / (clock.seconds * 1000));
        element.classList.toggle('turn-clock-low', seconds <= turnWarningSeconds);
        if (seconds > 0 && seconds < lastClockSecond) {
          lastClockSecond = seconds;
          onTurnTick?.();
        }
        if (remaining) clockFrame = requestAnimationFrame(refresh);
      };
      refresh();
    }

    function bindControls(turn, runningOut, tutorial, online) {
      find('#table-profile')?.addEventListener('click', openProfile);
      if (runningOut) {
        find('.felt').addEventListener('click', event => {
          const button = event.target.closest('button');
          if (!button || button.id === 'skip-runout') game.skipRunout();
        });
      }
      const analysis = find('#showAnalysis');
      analysis?.addEventListener('change', () => {
        showAnalysis = analysis.checked;
        find('.log-panel').dataset.showAnalysis = String(showAnalysis);
        try {
          localStorage.setItem(analysisPreference, String(showAnalysis));
        } catch {
          // Ustawienie nadal działa dla otwartej gry.
        }
      });
      const nextButton = find('#nextHand');
      if (nextButton) {
        layoutRoundOutcome(nextButton);
        outcomeResize?.observe(nextButton);
        if (document.fonts.status === 'loading') {
          void document.fonts.ready.then(() => {
            if (nextButton.isConnected) layoutRoundOutcome(nextButton);
          });
        }
        nextButton.addEventListener('click', () => {
          const { phase } = game.getState();
          if (phase === 'finished' || (phase === 'gameover' && (tutorial?.practice || online?.host))) nextHand();
        });
      }
      find('#tutorial-replay')?.addEventListener('click', replay);
      find('#tutorial-overview-next')?.addEventListener('click', advanceOverview);
      if (turn) find('#call').addEventListener('click', () => game.act(0, { type: 'call' }));
      const fold = find('#fold');
      fold.addEventListener('click', () => fold.setAttribute('aria-pressed', String(game.requestFold())));

      const raise = find('#raise');
      if (raise.disabled) return;
      const state = game.getState();
      const { smallBlind: step, bigBlind } = state;
      const wagerName = avatarActionNames.get(wagerKind(state));
      const slider = find('#raiseSlider');
      const blindSlider = find('#raiseSliderSecondary');
      const output = find('#raiseTo');
      const blindPreset = find('#raiseBlindPreset');
      const blindValue = find('#raiseBlindValue');
      const decrease = find('#raiseLess');
      const increase = find('#raiseMore');
      const blindDecrease = find('#raiseLessSecondary');
      const blindIncrease = find('#raiseMoreSecondary');
      const presets = [...root.querySelectorAll('.raise-presets button')];
      const min = Number(slider.min);
      const max = Number(slider.max);
      let target = slider.valueAsNumber;

      function selectRaise(amount) {
        target = Math.min(max, Math.max(min, amount));
        const formatted = money(target);
        const blinds = target / bigBlind;
        const blindLabel = formatBigBlinds(blinds);
        slider.value = String(target);
        blindSlider.value = String(blinds);
        blindSlider.setAttribute('aria-valuetext', blindLabel);
        output.value = formatted;
        raise.textContent = wagerName + ' ' + formatted;
        decrease.disabled = blindDecrease.disabled = target <= min;
        increase.disabled = blindIncrease.disabled = target >= max;
        if (blindPreset) {
          blindPreset.textContent = blindLabel;
          blindPreset.dataset.raiseTo = String(target);
        } else {
          blindValue.value = blindLabel;
        }
        const selected = presets.findLast(button => button !== blindPreset && !button.disabled && Number(button.dataset.raiseTo) === target) ?? blindPreset;
        for (const button of presets) button.setAttribute('aria-pressed', String(button === selected));
      }

      function snapRaise(amount) {
        const lower = Math.max(min, Math.floor(amount / step) * step);
        const upper = Math.min(max, Math.ceil(amount / step) * step);
        selectRaise(amount - lower < upper - amount ? lower : upper);
      }

      function stepRaise(direction) {
        const currentStep = direction > 0 ? Math.floor(target / step) : Math.ceil(target / step);
        selectRaise((currentStep + direction) * step);
      }

      for (const button of [decrease, blindDecrease]) button.addEventListener('click', () => stepRaise(-1));
      for (const button of [increase, blindIncrease]) button.addEventListener('click', () => stepRaise(1));
      slider.addEventListener('input', () => snapRaise(slider.valueAsNumber));
      blindSlider.addEventListener('input', () => snapRaise(blindSlider.valueAsNumber * bigBlind));
      if (slider.step === 'any') {
        // Nieregularne minimum lub all-in nadal pozwala używać strzałek co small blind.
        const directions = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };
        for (const range of [slider, blindSlider]) range.addEventListener('keydown', event => {
          const direction = directions[event.key];
          if (!direction) return;
          event.preventDefault();
          stepRaise(direction);
        });
      }
      for (const button of presets) {
        button.addEventListener('click', () => selectRaise(Number(button.dataset.raiseTo)));
      }
      raise.addEventListener('click', () => game.act(0, { type: 'raise', target }));
      selectRaise(target);
    }

    return function render(state, { restored = false, tutorial, online, payouts = [] } = {}) {
      cancelAnimationFrame(clockFrame);
      overviewResize?.disconnect();
      if (!state || state.phase === 'left') {
        outcomeResize?.disconnect();
        previousSessionId = undefined;
        previousPhase = undefined;
        clockTurn = undefined;
        root.replaceChildren();
        return;
      }
      const sameSession = previousSessionId === state.sessionId;
      const logScroll = sameSession ? find('.log')?.scrollTop ?? 0 : 0;
      const showStatsHelp = sameSession && find('.session-stats-help')?.open;
      const focusedControl = ['#showAnalysis', '#table-profile', '#write-chat', '#skip-runout', '#fold', '#tutorial-overview-next', '#session-stats-info'].find(selector => {
        const control = find(selector);
        return control && control === document.activeElement;
      });
      const player = state.players[0];
      const turn = state.phase === 'betting' && !state.dealing && state.actor === 0;
      const runningOut = Boolean(state.runoutFrom);
      const finished = state.phase === 'finished';
      const showHand = turn || finished || state.phase === 'gameover';
      const outgoing = !restored && sameSession && previousPhase === 'betting' && (finished || state.phase === 'gameover')
        ? {
          amount: find('#raiseTo')?.value, call: find('#call')?.textContent, raise: find('#raise')?.textContent,
          slider: find('#raiseSlider'), blindSlider: find('#raiseSliderSecondary')
        } : null;
      const previousNextHand = !restored && sameSession && previousPhase === 'finished' && state.phase === 'betting'
        && !reducedMotion.matches ? find('#nextHand:has(.next-hand-progress)') : null;
      const returningWagers = !restored && state.phase === 'betting' && Boolean(find('#nextHand'));
      const enteringPresets = state.phase === 'betting' && (!sameSession || previousPhase !== 'betting');
      const departingOutcome = previousNextHand?.parentElement.cloneNode(true);
      const departingNextHand = departingOutcome?.querySelector('#nextHand');
      if (departingNextHand) {
        const progress = getComputedStyle(previousNextHand.querySelector('.next-hand-progress')).strokeDashoffset;
        departingNextHand.querySelector('.next-hand-progress').style.strokeDashoffset = progress;
        departingNextHand.removeAttribute('id');
        departingNextHand.disabled = true;
        departingNextHand.classList.add('next-hand-outgoing');
        departingOutcome.setAttribute('aria-hidden', 'true');
        departingOutcome.classList.add('round-outcome-outgoing');
      }
      previousSessionId = state.sessionId;
      previousPhase = state.phase;
      const pot = game.pot();
      const stats = state.stats;
      const winRate = game.bigBlindsPer100();
      const handNumber = tutorial?.number ?? state.handNo;
      const overview = tutorial?.overview;
      const finishingOverview = tutorial && !overview && find('.tutorial-overview');
      const percent = count => stats.hands ? Math.round(count / stats.hands * 100) + '%' : '—';
      outcomeResize?.disconnect();
      const seats = state.players.map(seat => online && !seat.name
        ? seatPlaceholderHTML(state.players.length, seat.id)
        : tableSeatHTML(seat, state, !tutorial, online?.clock)).join('');
      const controls = controlsHTML(state, {
        pot, min: game.minRaiseTo(), outgoing, returning: Boolean(departingOutcome), returningWagers, enteringPresets, tutorial, online, payouts
      });
      const extra = `
   <div class="table-corner table-status" role="status">${statusHTML(state, player, online)}</div>
   ${showHand ? handStatusHTML(player.hand, state.board) : ''}
   ${overview ? `<section class="tutorial-coach tutorial-overview" data-target="${overview.target}" aria-label="Oznaczenia stołu">
     <div><h2>${escapeHTML(overview.title)}</h2><span>Krok ${overview.step} z ${overview.total}</span></div>
     <p>${escapeHTML(overview.prompt)}</p>
     <button class="zone-art-button" id="tutorial-overview-next" type="button">${overview.step === overview.total ? 'Zagraj rozdanie' : 'Dalej'}</button>
   </section>` : ''}
   ${tutorial && !overview ? `<section class="tutorial-coach tutorial-hand-guide"${tutorial.practice ? '' : ' data-guided'} aria-label="Samouczek">
     <div><h2>${escapeHTML(tutorial.title)}</h2><span>Rozdanie ${tutorial.number}${tutorial.total ? ` z ${tutorial.total}` : ''}</span></div>
     <p>${escapeHTML(tutorial.prompt)}</p>
     ${finished && !tutorial.practice ? '<button id="tutorial-replay" class="zone-art-button" type="button">Powtórz rozdanie</button>' : ''}
   </section>` : ''}`;
      root.innerHTML = `<div class="layout"><div class="table-panel">
 ${feltHTML(state, { pot, seats, extra, handNumber, tutorial, runningOut })}
 <div class="table-footer">
   <div class="controls zone-surface">${controls}</div>
 </div>
 </div><aside class="session-panels">${online ? '' : `<section class="panel session-stats">
 <div class="session-stats-heading">
   <h2>Twój styl gry<span class="session-stats-suffix"> (ta sesja)</span></h2>
   <details class="panel-mobile-menu session-stats-help"${showStatsHelp ? ' open' : ''}>
     <summary id="session-stats-info" aria-label="Informacje o statystykach">i</summary>
     <p class="panel-mobile-menu-content">${sessionStatsHelp}</p>
   </details>
 </div>
 <div class="statline"><span>Rozdania</span><strong>${stats.hands}</strong></div>
 <div class="statline"><span tabindex="0" data-tooltip="Wynik netto w big blindach na 100 zakończonych rozdań">Wynik sesji</span><strong>${winRate === null ? '—' : formatWinRate(winRate)} BB/100</strong></div>
 <div class="statline"><span>VPIP</span><strong>${percent(stats.vpip)}</strong></div>
 <div class="statline"><span>PFR</span><strong>${percent(stats.pfr)}</strong></div>
 <div class="statline"><span>Raise / Call</span><strong>${stats.raises} / ${stats.calls}</strong></div>
 <p class="hint session-stats-hint">${sessionStatsHelp}</p>
 </section>`}<section class="panel log-panel" data-show-analysis="${!online && showAnalysis}">
 <h2 id="table-actions-title">Akcje przy stole</h2>
 ${online ? '' : `<label class="log-options"><input type="checkbox" id="showAnalysis" ${showAnalysis ? 'checked' : ''}> Pokaż equity i pot odds</label>`}
 <ol class="log" aria-labelledby="table-actions-title">${state.logs.map(logEntryHTML).join('')}</ol>
 ${online ? '' : '<p class="hint log-analysis">Equity to szacowany udział w puli. Pot odds to koszt sprawdzenia w stosunku do puli po sprawdzeniu.</p>'}
 </section></aside></div>`;
      pokerAvatars.setAvatar(find('.hero-seat .seat-avatar'), player.avatar);
      for (const avatar of root.querySelectorAll('.round-award-avatar')) {
        pokerAvatars.setAvatar(avatar, state.players[Number(avatar.dataset.awardSeat)].avatar);
      }
      if (overview) {
        const spotlight = find(`.${overview.target}`);
        const bubble = find('.tutorial-overview');
        spotlight.classList.add('tutorial-spotlight');
        positionOverview(spotlight, bubble);
        overviewResize?.observe(spotlight);
        const scroll = { block: 'nearest', inline: 'nearest' };
        spotlight.scrollIntoView(scroll);
        bubble.scrollIntoView(scroll);
      }
      if (tutorial?.best) {
        const board = root.querySelectorAll('.board .card');
        tutorial.best.forEach(index => board[index].classList.add('tutorial-best-card'));
        for (const card of root.querySelectorAll('.hero-seat .pocket-cards .card')) card.classList.add('tutorial-best-card');
      }
      if (departingNextHand) {
        departingNextHand.addEventListener('animationend', () => departingOutcome.remove(), { once: true });
        departingNextHand.addEventListener('animationcancel', () => departingOutcome.remove(), { once: true });
        find('.action-grid').append(departingOutcome);
      }
      bindControls(turn, runningOut, tutorial, online);
      if (online) startClock(online.clock, state);
      find('.log').scrollTop = logScroll;
      if (finishingOverview) find('#call').focus({ preventScroll: true });
      else if (focusedControl) find(focusedControl)?.focus({ preventScroll: true });
    };
  }

  return { createView, renderSeatPicker, applyProfile, applySeatProfile, cardHTML, chipPileHTML, escapeHTML, streetNames };
})();
