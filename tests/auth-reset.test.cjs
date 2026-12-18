const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function harness(confirm, previouslyVerified = false) {
  const elements = new Map();
  const local = new Map();
  const session = new Map();
  if (previouslyVerified) {
    local.set('usagiTobeolJeon.auth.v1', 'verified');
    session.set('usagiTobeolJeon.auth.v1', 'verified');
  }
  const state = { reloads: 0, rotated: false, events: [] };
  const listeners = {};
  const timers = new Map();
  let nextTimer = 0;
  const get = id => {
    if (!elements.has(id)) elements.set(id, { id, addEventListener(type, fn) { this[type] = fn; },
      setAttribute(name, value) { this[name] = value; }, focus() { state.focused = id; },
      showModal() { this.open = true; }, close() { this.open = false; }, remove() { this.removed = true; } });
    return elements.get(id);
  };
  const cards = ['usagi', 'hidden_easy', 'hidden_normal'].map(id => {
    const card = get(id);
    card.dataset = { character: id };
    if (id.startsWith('hidden_')) {
      card.dataset.hiddenDifficulty = id.slice(7);
      card.hidden = true;
    }
    return card;
  });
  const radios = ['easy', 'normal'].map(value => Object.assign(get(value), {
    value, checked: value === 'normal', parentElement: { classList: { toggle() {} } }
  }));
  const storage = data => ({ getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) });
  const context = vm.createContext({
    document: { currentScript: { src: 'https://example.com/auth.js?v=test' },
      getElementById: get, body: { classList: { add() {}, replace() {}, toggle() { state.rotated = !state.rotated; return state.rotated; } } },
      querySelector: selector => ({
        'input[name="difficulty"]:checked': radios.find(radio => radio.checked),
        '[data-character][aria-pressed="true"]': cards.find(card => card['aria-pressed'] === 'true'),
        '[data-character]': cards[0],
      })[selector] || null,
      querySelectorAll: selector => ({
        '.mute-toggle': [get('menu-mute'), get('game-mute')],
        '.rotate-toggle': [get('screen-rotate'), get('game-rotate')],
        '[data-hidden-difficulty]': cards.slice(1),
        '[data-character]': cards,
        'input[name="difficulty"]': radios,
      })[selector] || [] },
    window: { addEventListener(type, fn) { listeners[type] = fn; }, removeEventListener(type) { delete listeners[type]; }, dispatchEvent(event) { state.events.push(event.type); },
      confirm: () => confirm, location: { reload: () => state.reloads++ } },
    setTimeout(fn, delay) { assert.equal(delay, 1000); timers.set(++nextTimer, fn); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
    URL, Event, Audio: class {}, requestAnimationFrame() {}, localStorage: storage(local), sessionStorage: storage(session),
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'auth.js'), 'utf8'), context);
  const initiallyVerified = local.has('usagiTobeolJeon.auth.v1') || session.has('usagiTobeolJeon.auth.v1');
  for (const data of [local, session]) {
    for (const key of ['usagiTobeolJeon.auth.v1', 'jiakawa.adminEntry', 'usagiTobeolJeon.best',
      'usagiTobeolJeon.best.easy', 'usagiTobeolJeon.best.normal']) data.set(key, 'saved');
    data.set('jiakawa.nickname', '지아');
    data.set('firebase:authUser:example', 'player-identity');
  }
  function tick() {
    const [id, fn] = timers.entries().next().value;
    timers.delete(id);
    fn();
  }
  return { local, session, state, tick, initiallyVerified, reset: () => get('settings-reset').click(),
    get, listeners, audio: context.window.gameAudio };
}

test('이전 인증이 저장되어 있어도 새로 접속하면 비밀번호가 필요하다', () => {
  const h = harness(false, true);
  assert.equal(h.initiallyVerified, false);
  assert.equal(h.get('password-screen').removed, undefined);
  for (const data of [h.local, h.session]) data.delete('usagiTobeolJeon.auth.v1');
  for (const key of '1021') h.listeners.keydown({ key, preventDefault() {} });
  assert.equal(h.get('password-screen').removed, true);
  assert.equal(h.local.has('usagiTobeolJeon.auth.v1'), false);
  assert.equal(h.session.has('usagiTobeolJeon.auth.v1'), false);
});

test('초기화는 BEST와 진입 인증만 지우고 닉네임과 Firebase 식별자는 보존한다', () => {
  const h = harness(true); h.reset();
  for (const data of [h.local, h.session]) {
    assert.equal(data.has('usagiTobeolJeon.auth.v1'), false);
    assert.equal(data.has('jiakawa.adminEntry'), false);
    assert.equal(data.has('usagiTobeolJeon.best'), false);
    assert.equal(data.has('usagiTobeolJeon.best.easy'), false);
    assert.equal(data.has('usagiTobeolJeon.best.normal'), false);
    assert.equal(data.get('jiakawa.nickname'), '지아');
    assert.equal(data.get('firebase:authUser:example'), 'player-identity');
  }
  assert.equal(h.state.reloads, 1);
});

test('설정 및 게임 화면의 음소거 상태와 생성 전후 오디오를 함께 변경한다', () => {
  const h = harness(false);
  const menuMute = h.get('menu-mute');
  const gameMute = h.get('game-mute');
  menuMute.click({ detail: 0 });
  const bgm = h.audio.create('bgm.mp3');
  const effect = h.audio.create('effect.mp3');
  assert.equal(bgm.muted, true);
  assert.equal(effect.muted, true);
  assert.equal(gameMute.title, '음소거 해제');
  assert.equal(gameMute['aria-pressed'], 'true');
  assert.equal(menuMute['aria-pressed'], 'true');
  gameMute.click({ detail: 0 });
  assert.equal(bgm.muted, false);
  assert.equal(effect.muted, false);
  assert.equal(menuMute.title, '음소거');
  assert.equal(gameMute['aria-pressed'], 'false');
});

test('초기화를 취소하면 저장 데이터와 현재 화면을 유지한다', () => {
  const h = harness(false); h.reset();
  assert.equal(h.local.get('usagiTobeolJeon.auth.v1'), 'saved');
  assert.equal(h.local.get('usagiTobeolJeon.best.normal'), 'saved');
  assert.equal(h.state.reloads, 0);
});

test('친구를 다섯 번 누르면 선택한 난이도의 히든 카드가 나타난다', () => {
  const h = harness(false);
  const command = h.get('hidden-command');
  const easy = h.get('hidden_easy');
  const normal = h.get('hidden_normal');
  for (let i = 0; i < 4; i++) command.click();
  assert.equal(easy.hidden, true);
  assert.equal(normal.hidden, true);
  command.click();
  assert.equal(easy.hidden, true);
  assert.equal(normal.hidden, false);
  assert.equal(h.get('hidden-reveal').hidden, false);
  h.get('hidden-reveal').animationend({ target: h.get('hidden-reveal') });
  command.click();
  assert.equal(h.get('hidden-reveal').hidden, true);
  normal.click();
  assert.equal(normal['aria-pressed'], 'true');
  assert.equal(h.get('character-start').disabled, false);
  h.get('normal').checked = false;
  h.get('easy').checked = true;
  h.get('easy').change();
  assert.equal(normal.hidden, true);
  assert.equal(normal['aria-pressed'], 'false');
  assert.equal(easy.hidden, false);
  easy.click();
  assert.equal(easy['aria-pressed'], 'true');
  assert.equal(h.get('character-start').disabled, false);
  h.get('usagi').click();
  assert.equal(easy['aria-pressed'], 'false');
  assert.equal(h.get('character-start').disabled, false);
});

test('게임에서 설정으로 돌아오거나 브라우저가 페이지를 복원하면 히든 커맨드를 다시 입력해야 한다', () => {
  const h = harness(false);
  const command = h.get('hidden-command');
  const normal = h.get('hidden_normal');
  for (let i = 0; i < 5; i++) command.click();
  normal.click();
  h.get('back-to-characters').click();
  assert.equal(normal.hidden, false);
  h.get('settings-confirm-yes').click();
  assert.equal(normal.hidden, true);
  assert.equal(normal['aria-pressed'], 'false');
  assert.equal(h.get('character-start').disabled, true);
  assert.equal(h.get('hidden-reveal').hidden, true);
  assert.equal(h.state.focused, 'usagi');
  for (let i = 0; i < 4; i++) command.click();
  assert.equal(normal.hidden, true);
  command.click();
  assert.equal(normal.hidden, false);
  h.listeners.pageshow({ persisted: true });
  assert.equal(normal.hidden, true);
  command.click();
  assert.equal(normal.hidden, true);
  assert.equal(harness(false).get('hidden_normal').hidden, true);
});

test('설정 이동 확인을 취소하면 3초 동안 정지 후 현재 게임을 재개한다', () => {
  const h = harness(false);
  const settings = h.get('back-to-characters');
  const dialog = h.get('settings-confirm-dialog');
  const countdown = h.get('resume-countdown');
  settings.click();
  assert.equal(dialog.open, true);
  assert.deepEqual(h.state.events, ['game-pause-requested']);
  h.get('settings-confirm-no').click();
  assert.equal(dialog.open, false);
  assert.equal(settings.disabled, true);
  assert.equal(countdown.textContent, '3');
  assert.equal(countdown.hidden, false);
  h.tick(); assert.equal(countdown.textContent, '2');
  h.tick(); assert.equal(countdown.textContent, '1');
  assert.deepEqual(h.state.events, ['game-pause-requested']);
  h.tick();
  assert.equal(countdown.hidden, true);
  assert.equal(settings.disabled, false);
  assert.equal(h.state.focused, 'game');
  assert.deepEqual(h.state.events, ['game-pause-requested', 'game-resume-requested']);
  settings.click();
  h.get('settings-confirm-yes').click();
  assert.equal(h.get('game-container').hidden, true);
  assert.equal(h.state.events.at(-1), 'character-selection-opened');
  assert.equal(h.state.events.filter(event => event === 'game-resume-requested').length, 1);
});

test('게임과 설정 화면의 회전 버튼은 같은 회전 상태를 표시한다', () => {
  const h = harness(false);
  const menuRotate = h.get('screen-rotate');
  const gameRotate = h.get('game-rotate');
  gameRotate.click({ detail: 1 });
  assert.equal(h.state.rotated, true);
  assert.equal(menuRotate['aria-pressed'], 'true');
  assert.equal(gameRotate['aria-pressed'], 'true');
  assert.equal(h.state.focused, 'game');
  menuRotate.click({ detail: 1 });
  assert.equal(h.state.rotated, false);
  assert.equal(menuRotate['aria-pressed'], 'false');
  assert.equal(gameRotate['aria-pressed'], 'false');
});
