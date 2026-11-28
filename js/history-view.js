'use strict';

function createPokerHistoryView(root, history, { online = false } = {}) {
  const { cardHTML, escapeHTML, streetNames } = pokerView;
  const money = pokerGame.formatAmount;
  const actionLabels = { check: 'Check', call: 'Call', raise: 'Podbicie do', fold: 'Pas' };
  const pageSize = 15;
  let limit = pageSize;
  let entries = [];
  const rendered = new Map();
  const find = selector => root.querySelector(selector);
  const prefix = online ? 'online-history' : 'history';

  root.innerHTML = `
    <div class="history-header">
      <h2 id="${root.getAttribute('aria-labelledby')}">${online ? 'Historia rozdań online' : 'Historia'}</h2>
      ${online ? '' : '<button class="reset" type="button" id="history-resume" hidden>Wznów zapis</button>'}
      <details class="panel-mobile-menu history-menu">
        <summary aria-label="Opcje historii"><span aria-hidden="true">•••</span></summary>
        <div class="panel-mobile-menu-content"><button type="button" class="reset history-collapse">Zwiń rozdania</button></div>
      </details>
    </div>
    ${online ? '' : '<p class="hint" id="history-status" role="status">Wczytywanie historii…</p>'}
    <div id="${prefix}-entries" class="history-entries"></div>
    <button class="reset history-more" type="button" id="${prefix}-more" hidden>Pokaż starsze rozdania</button>`;

  const list = find(`#${prefix}-entries`);
  const more = find(`#${prefix}-more`);
  const resume = find('#history-resume');
  const status = find('#history-status');
  const menu = find('.history-menu');
  const collapse = find('.history-collapse');
  resume?.addEventListener('click', history.resume);
  menu.addEventListener('toggle', () => {
    if (menu.open) collapse.disabled = !list.querySelector('.history-hand[open]');
  });
  collapse.addEventListener('click', () => {
    for (const hand of list.querySelectorAll('.history-hand[open]')) hand.open = false;
    menu.open = false;
  });
  more.addEventListener('click', () => {
    limit += pageSize;
    renderEntries();
  });

  function showCards(cards) {
    return `<div class="cards mini-cards">${cards.map(cardHTML).join('')}</div>`;
  }

  function showOpponents(opponents, positions, reveal) {
    return opponents.map(opponent => {
      const visible = opponent.cards && (opponent.revealed || reveal);
      return `<div><strong>${escapeHTML(positions.get(opponent.seat) ?? opponent.name)}</strong>${showCards(visible ? opponent.cards : ['back', 'back'])}</div>`;
    }).join('');
  }

  function reviewHTML(hand) {
    const { verdict, notes, simulated } = pokerHandReview.assess(hand);
    const breakdown = notes.length
      ? `<ul>${notes.map(note => `<li><strong>${streetNames[note.street]} · ${actionLabels[note.type]}</strong><div>${escapeHTML(note.text)}</div></li>`).join('')}</ul>`
      : '<p>Rozdanie skończyło się przed Twoim pierwszym ruchem.</p>';
    const method = simulated ? '<p class="hint">Szacunki zakładają losowe karty rywali. Ich rzeczywiste zakresy i dalsze zakłady mogą zmienić ocenę.</p>' : '';
    return `<strong class="review-verdict">${escapeHTML(verdict)}</strong>${breakdown}${method}`;
  }

  function renderEntry(hand) {
    const item = document.createElement('details');
    item.className = 'history-hand';
    const { hero, board, opponents, ending } = hand;
    const positions = pokerGame.positionsForHand(hand.dealerSeat, [0, ...opponents.map(opponent => opponent.seat)]);
    const net = hero.endingStack - hero.startingStack;
    const delta = (net > 0 ? '+' : net < 0 ? '−' : '') + money(Math.abs(net)) + ' ż.';
    const date = new Date(hand.finishedAt);
    const fullTime = date.toLocaleString('pl-PL');
    const shortTime = date.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
    const actionList = hero.actions.map(action => {
      const amount = action.type === 'raise' ? action.betTo : action.chips;
      const chips = amount > 0 ? ' ' + money(amount) + ' ż.' : '';
      return `<li>${streetNames[action.street]} · ${actionLabels[action.type]}${chips}</li>`;
    }).join('');
    item.innerHTML = `
      <summary>
        <strong>Rozdanie #${hand.handNumber}</strong>
        <time datetime="${escapeHTML(date.toISOString())}" aria-label="${escapeHTML(fullTime)}"><span class="history-full-time">${fullTime}</span><span class="history-short-time">${shortTime}</span></time>
        <span class="${net > 0 ? 'history-won' : net < 0 ? 'warn' : ''}">${delta}</span>
      </summary>
      <div class="history-hand-body">
        <div class="history-cards">
          <div><strong>Twoje karty</strong>${showCards(hero.cards)}</div>
          <div><strong>Karty wspólne</strong>${board.length ? showCards(board) : '<div class="hint">Brak odkrytych kart</div>'}</div>
        </div>
        <p>${ending === 'showdown' ? 'Showdown' : 'Rozdanie zakończone pasem'} · Pula ${money(hand.pot)} ż. · Twoja wypłata ${money(hero.payout)} ż.</p>
        <strong>Twoje akcje</strong>
        ${actionList ? `<ol class="history-action-list">${actionList}</ol>` : '<p class="hint">Brak decyzji w tym rozdaniu.</p>'}
        <section class="hand-review" aria-label="Ocena rozegrania">
          <h3>Ocena rozegrania</h3>
          <div class="hand-review-content"></div>
        </section>
        ${ending === 'fold' && !online ? '<label class="history-reveal"><input type="checkbox"> Pokaż karty przeciwników</label>' : ''}
        <div class="history-cards history-opponents" aria-label="Karty przeciwników">${showOpponents(opponents, positions, false)}</div>
      </div>`;
    const reveal = item.querySelector('input');
    const cards = item.querySelector('.history-opponents');
    reveal?.addEventListener('change', () => { cards.innerHTML = showOpponents(opponents, positions, reveal.checked); });
    let reviewed = false;
    item.addEventListener('toggle', () => {
      if (!item.open || reviewed) return;
      item.querySelector('.hand-review-content').innerHTML = reviewHTML(hand);
      reviewed = true;
    });
    return item;
  }

  function renderEntries() {
    const visible = entries.slice(0, limit);
    const ids = new Set(visible.map(hand => hand.id));
    for (const id of rendered.keys()) {
      if (!ids.has(id)) rendered.delete(id);
    }
    for (const hand of visible) {
      if (!rendered.has(hand.id)) rendered.set(hand.id, renderEntry(hand));
    }
    list.replaceChildren(...visible.map(hand => rendered.get(hand.id)));
    if (!visible.length) list.textContent = 'Zakończone rozdania pojawią się tutaj.';
    more.hidden = visible.length >= entries.length;
  }

  return function render(state) {
    const { entries: nextEntries, filename, directoryName, fileState, choosing, storageWarning } = state;
    if (nextEntries !== entries || !list.hasChildNodes()) {
      entries = nextEntries;
      renderEntries();
    }
    if (online) return;
    resume.hidden = !directoryName || fileState === 'active' || fileState === 'off';
    resume.disabled = choosing;

    const messages = {
      off: storageWarning ? 'Magazyn historii w przeglądarce jest niedostępny.'
        : 'Historia zapisuje się automatycznie w tej przeglądarce.',
      active: `Automatyczny zapis do ${directoryName}/${filename}.`,
      permission: 'Przeglądarka prosi o ponowny dostęp do folderu zapisu.',
      invalid: `Plik ${filename} ma nieobsługiwany format.`,
      error: 'Zapis do pliku się nie powiódł.'
    };
    const warning = storageWarning && fileState !== 'off'
      ? ' Magazyn historii w przeglądarce jest niedostępny.' : '';
    status.classList.toggle('history-storage-info', !storageWarning && (fileState === 'off' || fileState === 'active'));
    status.textContent = `${messages[fileState]}${warning}`;
  };
}
