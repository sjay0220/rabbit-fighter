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
    if (!elements.has(id)) elements.set(id, { addEventListener(type, fn) { this[type] = fn; } });
    return elements.get(id);
  };
  const storage = data => ({ getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key) });
  const context = vm.createContext({
    document: { currentScript: { src: 'https://example.com/auth.js?v=test' },
      getElementById: get, querySelectorAll: () => [] },
    window: { addEventListener() {}, confirm: () => confirm, location: { reload: () => state.reloads++ } },
    URL, requestAnimationFrame() {}, localStorage: storage(local), sessionStorage: storage(session),
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'auth.js'), 'utf8'), context);
  for (const data of [local, session]) {
    for (const key of ['usagiTobeolJeon.auth.v1', 'jiakawa.adminEntry', 'usagiTobeolJeon.best',
      'usagiTobeolJeon.best.easy', 'usagiTobeolJeon.best.normal']) data.set(key, 'saved');
    data.set('jiakawa.nickname', '지아');
    data.set('firebase:authUser:example', 'player-identity');
  }
  return { local, session, state, reset: () => get('settings-reset').click() };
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

test('초기화를 취소하면 저장 데이터와 현재 화면을 유지한다', () => {
  const h = harness(false); h.reset();
  assert.equal(h.local.get('usagiTobeolJeon.auth.v1'), 'saved');
  assert.equal(h.local.get('usagiTobeolJeon.best.normal'), 'saved');
  assert.equal(h.state.reloads, 0);
});
