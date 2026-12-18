const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function harness(confirm) {
  const elements = new Map();
  const local = new Map();
  const session = new Map();
  const state = { reloads: 0 };
  const get = id => {
    if (!elements.has(id)) elements.set(id, { id, addEventListener(type, fn) { this[type] = fn; },
      setAttribute(name, value) { this[name] = value; } });
    return elements.get(id);
  };
  const storage = data => ({ getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) });
  const context = vm.createContext({
    document: { currentScript: { src: 'https://example.com/auth.js?v=test' },
      getElementById: get, querySelectorAll: selector => selector === '.mute-toggle'
        ? [get('menu-mute'), get('game-mute')] : [] },
    window: { addEventListener() {}, confirm: () => confirm, location: { reload: () => state.reloads++ } },
    URL, Audio: class {}, requestAnimationFrame() {}, localStorage: storage(local), sessionStorage: storage(session),
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'auth.js'), 'utf8'), context);
  for (const data of [local, session]) {
    for (const key of ['usagiTobeolJeon.auth.v1', 'jiakawa.adminEntry', 'usagiTobeolJeon.best',
      'usagiTobeolJeon.best.easy', 'usagiTobeolJeon.best.normal']) data.set(key, 'saved');
    data.set('jiakawa.nickname', '지아');
    data.set('firebase:authUser:example', 'player-identity');
  }
  return { local, session, state, reset: () => get('settings-reset').click(),
    get, audio: context.window.gameAudio };
}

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
  assert.equal(gameMute.textContent, '음소거 ON');
  gameMute.click({ detail: 0 });
  assert.equal(bgm.muted, false);
  assert.equal(effect.muted, false);
  assert.equal(menuMute.textContent, '음소거 OFF');
  assert.equal(gameMute['aria-pressed'], 'false');
});

test('초기화를 취소하면 저장 데이터와 현재 화면을 유지한다', () => {
  const h = harness(false); h.reset();
  assert.equal(h.local.get('usagiTobeolJeon.auth.v1'), 'saved');
  assert.equal(h.local.get('usagiTobeolJeon.best.normal'), 'saved');
  assert.equal(h.state.reloads, 0);
});
