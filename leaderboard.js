'use strict';

(() => {
  const config = {
    apiKey: 'AIzaSyAUo5i0dkeh3jKiW1Unx7NQyMGC5FtUBm0',
    authDomain: 'jiakawa-battle.firebaseapp.com',
    projectId: 'jiakawa-battle',
    storageBucket: 'jiakawa-battle.firebasestorage.app',
    messagingSenderId: '195868416933',
    appId: '1:195868416933:web:3e541a94a52d4bf8bd264c',
  };
  const characters = {
    usagi: '우사기', jia: '지아의 우사기',
    white_bear: '치이카와', jia_pink: '지아의 치이카와',
  };
  const nickname = document.getElementById('nickname');
  const dialog = document.getElementById('leaderboard-dialog');
  const status = document.getElementById('leaderboard-status');
  const submitStatus = document.getElementById('score-submit-status');
  const list = document.getElementById('leaderboard-list');
  const retry = document.getElementById('score-retry');
  const adminDialog = document.getElementById('admin-dialog');
  const adminError = document.getElementById('admin-error');
  let admin = null;
  let loginAttempt = 0;
  let connection;
  let selectedDifficulty = 'normal';
  let requestId = 0;
  const pending = new Map();
  let submitting = false;
  let playerName = '';
  try { nickname.value = localStorage.getItem('jiakawa.nickname') || ''; } catch (_) {}

  function saveNickname() {
    playerName = nickname.value.trim().slice(0, 12);
    nickname.value = playerName;
    try { localStorage.setItem('jiakawa.nickname', playerName); } catch (_) {}
  }
  nickname.addEventListener('change', saveNickname);
  window.addEventListener('game-preparing', saveNickname);

  async function connect() {
    if (!connection) {
      connection = (async () => {
        const base = 'https://www.gstatic.com/firebasejs/13.5.1/';
        const [appSdk, authSdk, dbSdk] = await Promise.all([
          import(base + 'firebase-app.js'),
          import(base + 'firebase-auth.js'),
          import(base + 'firebase-firestore.js'),
        ]);
        const app = appSdk.initializeApp(config);
        const auth = authSdk.getAuth(app);
        await auth.authStateReady();
        if (!auth.currentUser) await authSdk.signInAnonymously(auth);
        return { db: dbSdk.getFirestore(app), uid: auth.currentUser.uid, sdk: dbSdk, appSdk, authSdk };
      })().catch(error => { connection = null; throw error; });
    }
    return connection;
  }

  // 외부 연결 지연이 게임 진행을 막지 않도록 제한 시간을 둔다.
  function withTimeout(promise) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), 12000);
      promise.then(value => { clearTimeout(timer); resolve(value); }, error => {
        clearTimeout(timer); reject(error);
      });
    });
  }

  function errorMessage(error) {
    if (error.code === 'auth/operation-not-allowed' || error.code === 'auth/configuration-not-found') {
      return '점수판 연결을 준비 중입니다. 잠시 후 다시 시도해 주세요.';
    }
    return '점수판에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.';
  }

  async function loadRanking() {
    const id = ++requestId;
    const difficulty = selectedDifficulty;
    list.replaceChildren();
    status.textContent = '점수를 불러오는 중…';
    document.querySelectorAll('[data-ranking]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.ranking === difficulty));
    });
    try {
      const rows = await withTimeout((async () => {
        const { db, sdk } = await connect();
        const result = await sdk.getDocs(sdk.query(
          sdk.collection(db, 'leaderboards', difficulty, 'scores'),
          sdk.orderBy('score', 'desc'), sdk.limit(10),
        ));
        return result.docs.map(doc => ({ ...doc.data(), id: doc.id }));
      })());
      if (id !== requestId) return;
      for (const row of rows) {
        const item = document.createElement('li');
        const name = document.createElement('span');
        const score = document.createElement('strong');
        name.textContent = row.nickname + ' · ' + (characters[row.character] || '');
        score.textContent = Number(row.score).toLocaleString() + '점';
        item.append(name, score);
        if (admin) {
          const remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'score-delete';
          remove.textContent = '삭제';
          remove.setAttribute('aria-label', row.nickname + ' 기록 삭제');
          remove.addEventListener('click', () => deleteRecord(difficulty, row, remove));
          item.append(remove);
        }
        list.append(item);
      }
      status.textContent = rows.length ? '난이도별 개인 최고 기록 TOP 10' : '아직 기록이 없어요. 첫 기록을 남겨 보세요!';
    } catch (error) {
      if (id === requestId) status.textContent = errorMessage(error);
    }
  }

  function showAdminState() {
    document.getElementById('admin-status').hidden = !admin;
    document.getElementById('admin-logout').hidden = !admin;
    document.getElementById('admin-login-open').hidden = !!admin;
  }

  function openAdminLogin() {
    adminError.textContent = '';
    document.getElementById('admin-password').value = '';
    adminDialog.showModal();
    document.getElementById('admin-email').focus();
  }

  async function deleteRecord(difficulty, row, button) {
    const session = admin;
    if (!session || !window.confirm(row.nickname + '님의 ' + row.score + '점 기록을 삭제할까요?')) return;
    button.disabled = true;
    try {
      await withTimeout(session.sdk.deleteDoc(session.sdk.doc(session.db, 'leaderboards', difficulty, 'scores', row.id)));
      await loadRanking();
    } catch (_) {
      status.textContent = '삭제하지 못했습니다. 관리자 권한과 연결 상태를 확인해 주세요.';
      button.disabled = false;
    }
  }

  document.getElementById('admin-form').addEventListener('submit', async event => {
    event.preventDefault();
    const attempt = ++loginAttempt;
    const submit = document.getElementById('admin-login-submit');
    const password = document.getElementById('admin-password');
    const email = document.getElementById('admin-email').value.trim();
    const secret = password.value;
    submit.disabled = true;
    adminError.textContent = '로그인하는 중…';
    let authSession;
    try {
      const session = await withTimeout((async () => {
        const { sdk, appSdk, authSdk } = await connect();
        // 일반 플레이어의 익명 UID를 유지하도록 관리자 인증을 분리한다.
        const app = appSdk.initializeApp(config, 'leaderboard-admin');
        const auth = authSdk.getAuth(app);
        authSession = { auth, authSdk };
        await authSdk.setPersistence(auth, authSdk.inMemoryPersistence);
        const credential = await authSdk.signInWithEmailAndPassword(auth, email, secret);
        const db = sdk.getFirestore(app);
        const role = await sdk.getDoc(sdk.doc(db, 'admins', credential.user.uid));
        if (!role.exists() || role.data().enabled !== true) throw new Error('not-admin');
        if (attempt !== loginAttempt) {
          await authSdk.signOut(auth);
          throw new Error('cancelled');
        }
        return { db, sdk, auth, authSdk };
      })());
      admin = session;
      showAdminState();
      adminDialog.close();
      if (!dialog.open) dialog.showModal();
      loadRanking();
    } catch (_) {
      ++loginAttempt;
      if (authSession) await authSession.authSdk.signOut(authSession.auth).catch(() => {});
      adminError.textContent = '로그인하지 못했습니다. 관리자 계정 정보와 권한을 확인해 주세요.';
    } finally {
      password.value = '';
      submit.disabled = false;
    }
  });
  adminDialog.addEventListener('close', () => {
    ++loginAttempt;
    document.getElementById('admin-password').value = '';
  });
  document.getElementById('admin-login-close').addEventListener('click', () => adminDialog.close());
  document.getElementById('admin-login-open').addEventListener('click', openAdminLogin);
  window.addEventListener('admin-access-requested', openAdminLogin);
  document.getElementById('admin-logout').addEventListener('click', async () => {
    const session = admin;
    admin = null;
    showAdminState();
    loadRanking();
    if (session) await session.authSdk.signOut(session.auth).catch(() => {});
  });

  async function submitScore() {
    if (!pending.size || submitting) return;
    const [difficulty, record] = pending.entries().next().value;
    let saved = false;
    submitting = true;
    retry.hidden = true;
    submitStatus.textContent = '점수판에 기록을 등록하는 중…';
    try {
      await withTimeout((async () => {
        const { db, uid, sdk } = await connect();
        const ref = sdk.doc(db, 'leaderboards', record.difficulty, 'scores', uid);
        await sdk.runTransaction(db, async transaction => {
          const previous = await transaction.get(ref);
          if (previous.exists() && previous.data().score >= record.score) return;
          transaction.set(ref, {
            nickname: record.nickname, score: record.score, character: record.character,
            updatedAt: sdk.serverTimestamp(),
          });
        });
      })());
      if (pending.get(difficulty) === record) pending.delete(difficulty);
      saved = true;
      submitStatus.textContent = '개인 최고 기록을 점수판에 반영했어요';
    } catch (_) {
      submitStatus.textContent = '기록 등록 실패 · 설정 → 전체 점수판에서 다시 등록할 수 있어요';
      retry.hidden = false;
    } finally {
      submitting = false;
      retry.hidden = !pending.size;
      if (saved && pending.size) submitScore();
    }
  }

  window.addEventListener('game-finished', event => {
    const { score, difficulty, character } = event.detail;
    if (!playerName) {
      submitStatus.textContent = '닉네임을 입력하면 다음 게임부터 점수판에 등록돼요';
      return;
    }
    if (!Number.isSafeInteger(score) || score < 1 || score > 10000000 || !characters[character]) return;
    if (difficulty !== 'easy' && difficulty !== 'normal') return;
    const previous = pending.get(difficulty);
    if (!previous || previous.score < score) {
      pending.set(difficulty, { nickname: playerName, score, difficulty, character });
    }
    submitScore();
  });
  document.getElementById('leaderboard-open').addEventListener('click', () => {
    selectedDifficulty = document.querySelector('input[name="difficulty"]:checked').value;
    dialog.showModal();
    loadRanking();
  });
  document.getElementById('leaderboard-close').addEventListener('click', () => dialog.close());
  document.querySelectorAll('[data-ranking]').forEach(button => {
    button.addEventListener('click', () => { selectedDifficulty = button.dataset.ranking; loadRanking(); });
  });
  document.getElementById('leaderboard-refresh').addEventListener('click', loadRanking);
  retry.addEventListener('click', async () => { await submitScore(); loadRanking(); });
})();
