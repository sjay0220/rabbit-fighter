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
    hidden_easy: '태권 지아', hidden_normal: '닥터둠 성훈',
  };
  const nickname = document.getElementById('nickname');
  const dialog = document.getElementById('leaderboard-dialog');
  const status = document.getElementById('leaderboard-status');
  const submitStatus = document.getElementById('score-submit-status');
  const list = document.getElementById('leaderboard-list');
  const retry = document.getElementById('score-retry');
  const scoreDialog = document.getElementById('score-dialog');
  const scoreSave = document.getElementById('score-save');
  const overActions = document.getElementById('game-over-actions');
  const restart = document.getElementById('game-restart');
  let offeredRecord = null;
  const adminDialog = document.getElementById('admin-dialog');
  const adminError = document.getElementById('admin-error');
  let admin = null;
  let adminEntryAllowed = false;
  try { adminEntryAllowed = sessionStorage.getItem('jiakawa.adminEntry') === '1'; } catch (_) {}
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
  function resetOffer() {
    offeredRecord = null;
    overActions.hidden = true;
    scoreSave.hidden = true;
    if (scoreDialog.open) scoreDialog.close();
  }
  window.addEventListener('game-preparing', resetOffer);
  window.addEventListener('game-started', resetOffer);
  window.addEventListener('character-selection-opened', resetOffer);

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
    if (error.code === 'auth/admin-restricted-operation') {
      return 'Firebase에서 사용자 계정 생성이 차단되어 있습니다. Authentication 설정에서 사용자 계정 생성을 허용해 주세요. (auth/admin-restricted-operation)';
    }
    if (error.code === 'auth/operation-not-allowed' || error.code === 'auth/configuration-not-found') {
      return 'Firebase Authentication에서 익명 로그인을 활성화해 주세요. (' + error.code + ')';
    }
    if (error.code === 'permission-denied') {
      return 'DB 접근이 거부됐습니다. Firestore 보안 규칙이 게시됐는지 확인해 주세요. (permission-denied)';
    }
    return '점수판에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.' +
      (error.code ? ' (' + error.code + ')' : '');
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
    document.getElementById('admin-login-open').hidden = !!admin || !adminEntryAllowed;
  }

  function openAdminLogin() {
    if (!adminEntryAllowed) return;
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
  window.addEventListener('admin-access-requested', () => {
    adminEntryAllowed = true;
    showAdminState();
    openAdminLogin();
  });
  window.addEventListener('admin-entry-cleared', () => {
    adminEntryAllowed = false;
    showAdminState();
  });
  showAdminState();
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
      if (offeredRecord === record) {
        scoreSave.textContent = '기록을 남겼어요!';
        scoreSave.disabled = true;
      }
    } catch (error) {
      submitStatus.textContent = '기록 등록 실패 · ' + errorMessage(error);
      retry.hidden = false;
      if (offeredRecord === record) scoreSave.disabled = false;
    } finally {
      submitting = false;
      retry.hidden = !pending.size;
      if (saved && pending.size) submitScore();
    }
  }

  window.addEventListener('game-finished', event => {
    const { score, difficulty, character, newBest } = event.detail;
    resetOffer();
    submitStatus.textContent = '';
    overActions.hidden = false;
    restart.disabled = true;
    setTimeout(() => { restart.disabled = false; }, 500);
    if (!newBest) return;
    if (!Number.isSafeInteger(score) || score < 1 || score > 10000000 || !characters[character]) return;
    if (difficulty !== 'easy' && difficulty !== 'normal') return;
    if (character === 'hidden_easy' && difficulty !== 'easy') return;
    if (character === 'hidden_normal' && difficulty !== 'normal') return;
    offeredRecord = { score, difficulty, character };
    scoreSave.textContent = '점수판에 기록 남기기';
    scoreSave.disabled = false;
    scoreSave.hidden = false;
  });
  scoreSave.addEventListener('click', () => {
    if (!offeredRecord || scoreSave.disabled) return;
    document.getElementById('score-summary').textContent =
      (offeredRecord.difficulty === 'easy' ? '쉬움' : '보통') + ' · ' + offeredRecord.score.toLocaleString() + '점';
    scoreDialog.showModal();
    nickname.focus();
  });
  document.getElementById('score-cancel').addEventListener('click', () => scoreDialog.close());
  document.getElementById('score-form').addEventListener('submit', event => {
    event.preventDefault();
    if (!offeredRecord || scoreSave.disabled) return;
    saveNickname();
    if (!playerName) { nickname.focus(); return; }
    offeredRecord.nickname = playerName;
    const previous = pending.get(offeredRecord.difficulty);
    if (!previous || previous.score <= offeredRecord.score) pending.set(offeredRecord.difficulty, offeredRecord);
    scoreSave.disabled = true;
    scoreDialog.close();
    submitScore();
  });
  restart.addEventListener('click', () => {
    window.dispatchEvent(new Event('game-restart-requested'));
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
