const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function harness(adminEntry = false) {
  function element() {
    return {
      value: '', textContent: '', hidden: false, children: [], listeners: {}, dataset: {},
      addEventListener(type, fn) { this.listeners[type] = fn; },
      setAttribute() {}, focus() {},
      showModal() { this.open = true; },
      close() { this.open = false; this.listeners.close?.(); },
      replaceChildren() { this.children = []; },
      append(...children) { this.children.push(...children); },
      async click() { return this.listeners.click?.(); },
    };
  }
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const listeners = {};
  const records = new Map();
  const controls = { offline: false, reads: 0, writes: 0, authCalls: 0, authorized: false, confirm: true };
  const user = { uid: 'test-user' };
  const adminAuth = { currentUser: null, authStateReady: async () => {} };
  const sdk = {
    initializeApp: (_, name) => ({ name }),
    getAuth: app => app.name ? adminAuth : ({ currentUser: user, authStateReady: async () => {} }),
    signInAnonymously: async () => { controls.authCalls++; },
    setPersistence: async () => {},
    signInWithEmailAndPassword: async auth => {
      auth.currentUser = { uid: 'admin-user' };
      return { user: auth.currentUser };
    },
    signOut: async auth => { auth.currentUser = null; },
    getFirestore: () => ({}),
    doc: (_, ...parts) => parts.join('/'),
    collection: (_, ...parts) => parts.join('/'),
    orderBy: () => ({}), limit: n => ({ limit: n }),
    query: (collection, _, limit) => ({ collection, ...limit }),
    serverTimestamp: () => 'server-time',
    getDoc: async () => ({ exists: () => controls.authorized, data: () => ({ enabled: controls.authorized }) }),
    deleteDoc: async ref => {
      if (!controls.authorized) throw new Error('permission-denied');
      records.delete(ref);
    },
    runTransaction: async (_, fn) => {
      if (controls.offline) throw new Error('offline');
      await fn({
        get: async ref => ({ exists: () => records.has(ref), data: () => records.get(ref) }),
        set: (ref, data) => { records.set(ref, data); controls.writes++; },
      });
    },
    getDocs: async query => {
      if (controls.offline) throw new Error('offline');
      controls.reads++;
      const rows = [...records.entries()].filter(([key]) => key.startsWith(query.collection + '/'))
        .map(([key, data]) => ({ id: key.split('/').pop(), data }))
        .sort((a, b) => b.data.score - a.data.score).slice(0, query.limit);
      return { docs: rows.map(row => ({ id: row.id, data: () => row.data })) };
    },
  };
  const document = {
    getElementById: get, createElement: element,
    querySelectorAll: () => [],
    querySelector: () => ({ value: 'normal' }),
  };
  const context = vm.createContext({
    document, window: { addEventListener(type, fn) { listeners[type] = fn; }, confirm: () => controls.confirm },
    localStorage: { getItem: () => '', setItem() {} },
    sessionStorage: { getItem: () => adminEntry ? '1' : null },
    setTimeout, clearTimeout, __loadSdk: async () => sdk,
  });
  const source = fs.readFileSync(path.join(__dirname, '..', 'leaderboard.js'), 'utf8')
    .replace(/import\(base \+ 'firebase-(app|auth|firestore)\.js'\)/g, "__loadSdk('$1')");
  vm.runInContext(source, context);
  async function settle() { for (let i = 0; i < 15; i++) await new Promise(setImmediate); }
  function prepare(name) { get('nickname').value = name; listeners['game-preparing'](); }
  function finish(score, difficulty = 'normal', newBest = true, character = 'jia_pink') {
    listeners['game-finished']({ detail: { score, difficulty, character, newBest } });
  }
  async function register() {
    await get('score-save').click();
    get('score-form').listeners.submit({ preventDefault() {} });
    await settle();
  }
  async function login() {
    listeners['admin-access-requested']();
    await get('admin-login-open').click();
    get('admin-email').value = 'admin@example.com';
    get('admin-password').value = 'test-only-secret';
    await get('admin-form').listeners.submit({ preventDefault() {} });
    await settle();
  }
  return { get, controls, records, settle, prepare, finish, login, register, emit: type => listeners[type]() };
}

test('닉네임 없는 게임은 기록을 제출하지 않는다', async () => {
  const h = harness();
  h.prepare(''); h.finish(100); await h.settle();
  await h.register();
  assert.equal(h.controls.writes, 0);
  assert.equal(h.get('score-dialog').open, true);
});

test('닥터둠 성훈의 기록은 보통 난이도에서만 제출할 수 있다', async () => {
  const h = harness();
  h.prepare('성훈');
  h.finish(100, 'easy', true, 'hidden_normal');
  assert.equal(h.get('score-save').hidden, true);
  h.finish(100, 'normal', true, 'hidden_normal');
  assert.equal(h.get('score-save').hidden, false);
  await h.register();
  assert.equal(h.records.get('leaderboards/normal/scores/test-user').character, 'hidden_normal');
});

test('태권 지아의 기록은 쉬움 난이도에서만 제출할 수 있다', async () => {
  const h = harness();
  h.prepare('지아');
  h.finish(100, 'normal', true, 'hidden_easy');
  assert.equal(h.get('score-save').hidden, true);
  h.finish(100, 'easy', true, 'hidden_easy');
  assert.equal(h.get('score-save').hidden, false);
  await h.register();
  assert.equal(h.records.get('leaderboards/easy/scores/test-user').character, 'hidden_easy');
});

test('최고 기록이어도 등록을 확정하기 전에는 저장하지 않고 취소할 수 있다', async () => {
  const h = harness(); h.prepare('지아'); h.finish(200); await h.settle();
  assert.equal(h.get('score-save').hidden, false);
  assert.equal(h.controls.writes, 0);
  await h.get('score-save').click();
  assert.equal(h.controls.writes, 0);
  await h.get('score-cancel').click();
  assert.equal(h.get('score-dialog').open, false);
  assert.equal(h.controls.writes, 0);
});

test('최고 기록을 갱신하지 않으면 등록 버튼을 숨긴다', async () => {
  const h = harness(); h.prepare('지아'); h.finish(50, 'normal', false);
  await h.settle();
  assert.equal(h.get('score-save').hidden, true);
  assert.equal(h.get('game-over-actions').hidden, false);
  assert.equal(h.controls.writes, 0);
});

test('난이도별 최고 기록만 저장하고 낮거나 같은 점수는 유지한다', async () => {
  const h = harness(); h.prepare('지아');
  for (const score of [100, 50, 100, 200]) { h.finish(score); await h.register(); }
  h.finish(40, 'easy'); await h.register();
  assert.equal(h.controls.writes, 3);
  assert.equal(h.records.get('leaderboards/normal/scores/test-user').score, 200);
  assert.equal(h.records.get('leaderboards/easy/scores/test-user').score, 40);
});

test('등록 실패 시 난이도별 높은 기록을 보관하고 재시도한다', async () => {
  const h = harness(); h.prepare('지아'); h.controls.offline = true;
  h.finish(300); await h.register();
  h.finish(10); await h.register();
  h.finish(80, 'easy'); await h.register();
  assert.equal(h.get('score-retry').hidden, false);
  h.controls.offline = false;
  await h.get('score-retry').click(); await h.settle();
  assert.equal(h.records.get('leaderboards/normal/scores/test-user').score, 300);
  assert.equal(h.records.get('leaderboards/easy/scores/test-user').score, 80);
  assert.equal(h.get('score-retry').hidden, true);
});

test('상위 10명만 출력하고 닉네임을 HTML로 해석하지 않는다', async () => {
  const h = harness();
  for (let i = 1; i <= 12; i++) h.records.set('leaderboards/normal/scores/' + i, {
    nickname: '<b>지아</b>', score: i, character: 'white_bear',
  });
  await h.get('leaderboard-open').click(); await h.settle();
  const rows = h.get('leaderboard-list').children;
  assert.equal(rows.length, 10);
  assert.equal(rows[0].children[0].textContent, '<b>지아</b> · 치이카와');
  assert.equal(rows[0].children[1].textContent, '12점');
});

test('점수판 조회 실패를 화면에 안내한다', async () => {
  const h = harness(); h.controls.offline = true;
  await h.get('leaderboard-open').click(); await h.settle();
  assert.match(h.get('leaderboard-status').textContent, /연결하지 못했습니다/);
});

test('권한 없는 이메일 계정은 관리자 UI에 진입하지 못한다', async () => {
  const h = harness();
  await h.login();
  assert.match(h.get('admin-error').textContent, /로그인하지 못했습니다/);
  assert.equal(h.get('admin-password').value, '');
  assert.equal(h.get('leaderboard-dialog').open, undefined);
});

test('0220 진입 전에는 관리자 로그인 버튼과 창을 숨긴다', async () => {
  const h = harness();
  assert.equal(h.get('admin-login-open').hidden, true);
  await h.get('admin-login-open').click();
  assert.equal(h.get('admin-dialog').open, undefined);
  h.emit('admin-access-requested');
  assert.equal(h.get('admin-login-open').hidden, false);
  assert.equal(h.get('admin-dialog').open, true);
});

test('0220 진입 상태는 같은 탭에서 복원하고 일반 진입 시 해제한다', () => {
  const h = harness(true);
  assert.equal(h.get('admin-login-open').hidden, false);
  h.emit('admin-entry-cleared');
  assert.equal(h.get('admin-login-open').hidden, true);
});

test('관리자는 확인 후 기록을 삭제하고 로그아웃하면 삭제 버튼이 사라진다', async () => {
  const h = harness(); h.controls.authorized = true;
  h.prepare('지아'); h.finish(100); await h.register();
  await h.login();
  let row = h.get('leaderboard-list').children[0];
  assert.equal(row.children[2].textContent, '삭제');
  h.controls.confirm = false;
  await row.children[2].click();
  assert.equal(h.records.size, 1);
  await h.get('admin-logout').click(); await h.settle();
  row = h.get('leaderboard-list').children[0];
  assert.equal(row.children.length, 2);
  await h.login();
  h.controls.confirm = true;
  await h.get('leaderboard-list').children[0].children[2].click(); await h.settle();
  assert.equal(h.records.size, 0);
});

test('게임은 난이도별 BEST를 비교하고 동점과 0점은 갱신으로 처리하지 않는다', () => {
  const stored = new Map();
  const music = { playing: false, currentTime: 0, play() { this.playing = true; return Promise.resolve(); },
    pause() { this.playing = false; } };
  const canvas = { dataset: { player: 'usagi', difficulty: 'normal' },
    getContext: () => ({}), addEventListener() {} };
  const context = vm.createContext({
    document: { getElementById: () => canvas },
    window: { addEventListener() {}, dispatchEvent() {},
      gameAudio: { create: () => music } },
    Image: class {},
    Event: class { constructor(type) { this.type = type; } },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
    localStorage: { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) },
    performance: { now: () => 0 }, requestAnimationFrame() {},
    assert,
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8'), context);
  vm.runInContext(`
    function enemyAtHitX(side, kind, hitX) {
      const enemy = new Enemy(side, 170, kind);
      enemy.x = hitX - enemy.dir * enemyFrontOffset(kind);
      return enemy;
    }
    game.score = 0; game.finishGame(); assert.equal(game.newBest, false);
    game.start(); game.score = 100; game.finishGame(); assert.equal(game.newBest, true);
    game.start(); game.score = 100; game.finishGame(); assert.equal(game.newBest, false);
    game.start(); game.score = 50; game.finishGame(); assert.equal(game.newBest, false);
    canvas.dataset.difficulty = 'easy'; game.start();
    assert.equal(game.best, 0);
    game.score = 30; game.finishGame(); assert.equal(game.newBest, true);
    canvas.dataset.difficulty = 'normal'; game.start(); assert.equal(game.best, 100);
    canvas.dataset.player = 'hidden_normal'; applyDifficulty(); applyCharacter(); game.start();
    assert.equal(CONFIG.combat.attackRange, 143);
    assert.equal(CONFIG.combat.missStunSec, 0.2);
    for (const kind of ['yellow', 'blue', 'enemy_3']) {
      for (const dir of [-1, 1]) {
        game.start();
        const side = dir === -1 ? 'left' : 'right';
        const boundaryEnemy = enemyAtHitX(side, kind, game.player.x + dir * 143);
        const outsideEnemy = enemyAtHitX(side, kind, game.player.x + dir * 143.01);
        assert.equal(boundaryEnemy.hitX, game.player.x + dir * 143);
        assert.ok(Math.abs(boundaryEnemy.x - game.player.x) > 143);
        game.enemies = [outsideEnemy, boundaryEnemy];
        assert.equal(game.findTarget(dir), boundaryEnemy);
        assert.equal(game.findTarget(-dir), null);
        game.attack(dir);
        assert.equal(boundaryEnemy.state, 'hit');
        assert.equal(outsideEnemy.state, 'walk');
        assert.equal(game.findTarget(dir), null);
      }
    }
    assert.equal(SPRITES.player.laser, true);
    assert.equal(SPRITES.player.hoverHeight, 8);
    game.player.miss(1); assert.equal(game.player.stun, 0.2);
    assert.equal(game.player.anim.frame(), 2);
    game.player.drawLaser(game.player.y);
    const enemy = enemyAtHitX('right', 'yellow', game.player.x + 100);
    game.enemies = [enemy];
    game.attack(1); assert.equal(enemy.state, 'walk');
    game.player.update(0.11); assert.equal(game.player.anim.frame(), 3);
    game.player.drawLaser(game.player.y);
    game.player.update(0.1); game.attack(1); assert.equal(enemy.state, 'hit');
    applyDifficulty(); assert.equal(CONFIG.combat.attackRange, 143);
    canvas.dataset.player = 'usagi'; applyDifficulty(); applyCharacter();
    assert.equal(CONFIG.combat.attackRange, 130);
    assert.equal(CONFIG.combat.missStunSec, 0.4);
    assert.equal(SPRITES.player.laser, false);
    assert.equal(SPRITES.player.hoverHeight, 0);
    game.player.miss(1); assert.equal(game.player.anim.frame(), 0);
    canvas.dataset.difficulty = 'easy'; applyDifficulty();
    assert.equal(CONFIG.combat.attackRange, 160);
    assert.equal(CONFIG.combat.missStunSec, 0.2);
    canvas.dataset.player = 'hidden_easy'; applyDifficulty(); applyCharacter(); game.start();
    assert.equal(CONFIG.combat.attackRange, 170);
    assert.equal(CONFIG.combat.missStunSec, 0.2);
    assert.equal(SPRITES.player.animations.miss.row, 3);
    assert.equal(SPRITES.player.animations.dead.row, 4);
    game.attack(1); assert.equal(game.player.state, 'miss');
    assert.equal(game.player.stun, 0.2);
    assert.equal(game.shakeTime, 0.2);
    const originalRandom = Math.random;
    Math.random = () => 0.1;
    const punchTarget = enemyAtHitX('right', 'blue', game.player.x + 170);
    game.enemies.push(punchTarget);
    game.attack(1); assert.equal(punchTarget.state, 'walk');
    game.player.update(0.2);
    game.attack(1); assert.equal(punchTarget.state, 'hit');
    assert.equal(game.player.anim.name, 'punch'); assert.equal(game.player.anim.def().row, 2);
    Math.random = () => 0.9;
    const kickTarget = enemyAtHitX('left', 'enemy_3', game.player.x - 170);
    game.enemies.push(kickTarget);
    game.attack(-1); assert.equal(kickTarget.state, 'hit');
    assert.equal(game.player.anim.name, 'attack'); assert.equal(game.player.anim.def().row, 1);
    Math.random = originalRandom;
    canvas.dataset.player = 'usagi'; applyDifficulty(); applyCharacter();
    assert.equal(CONFIG.combat.missStunSec, 0.2);
    assert.equal(SPRITES.player.taekwondo, false);
    assert.equal(SPRITES.player.animations.miss.row, 2);
    assert.equal(SPRITES.player.animations.dead.row, 3);
    game.start();
    const pausedEnemy = enemyAtHitX('right', 'yellow', game.player.x + 100);
    game.enemies = [pausedEnemy];
    game.score = 25; game.combo = 3; game.elapsed = 4; bgm.currentTime = 7;
    const enemyX = pausedEnemy.x, spawnTimer = game.spawner.timer;
    game.pause();
    assert.equal(bgm.playing, false);
    game.update(0.05); game.attackInput(1); game.onRestartKey();
    assert.equal(game.elapsed, 4);
    assert.equal(game.score, 25); assert.equal(game.combo, 3);
    assert.equal(pausedEnemy.x, enemyX); assert.equal(pausedEnemy.state, 'walk');
    assert.equal(game.spawner.timer, spawnTimer);
    game.resume(); assert.equal(bgm.playing, true); assert.equal(bgm.currentTime, 7);
    game.attackInput(1); assert.equal(game.score, 29); assert.equal(pausedEnemy.state, 'hit');
    game.finishGame(); game.pause(); game.overTimer = 1; game.tryRestart();
    assert.equal(game.state, 'over'); game.resume(); assert.equal(bgm.playing, false);
  `, context);
});
