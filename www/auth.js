'use strict';

(() => {
  const assetVersion = new URL(document.currentScript.src).search;
  const storageKey = 'usagiTobeolJeon.auth.v1';
  const screen = document.getElementById('password-screen');
  const slots = document.querySelectorAll('#password-digits span');
  const error = document.getElementById('password-error');
  let digits = '';
  let unlocked = false;
  let selectedCharacter = null;
  let gameLoaded = false;
  let hiddenCommandCount = 0;
  let hiddenUnlocked = false;
  const hiddenCards = document.querySelectorAll('[data-hidden-difficulty]');
  const hiddenReveal = document.getElementById('hidden-reveal');
  let muted = false;
  const audioTracks = new Set();
  const muteButtons = document.querySelectorAll('.mute-toggle');
  const settingsButton = document.getElementById('back-to-characters');
  const settingsDialog = document.getElementById('settings-confirm-dialog');
  const countdown = document.getElementById('resume-countdown');
  const gameCanvas = document.getElementById('game');
  let countdownTimer = null;

  // 배경음악과 효과음 모두 공통 음소거 설정을 사용한다.
  window.gameAudio = {
    create(src) {
      const audio = new Audio(src);
      audio.muted = muted;
      audioTracks.add(audio);
      return audio;
    }
  };

  muteButtons.forEach(button => {
    button.addEventListener('click', event => {
      muted = !muted;
      audioTracks.forEach(audio => { audio.muted = muted; });
      muteButtons.forEach(toggle => {
        toggle.setAttribute('aria-pressed', String(muted));
        toggle.title = muted ? '음소거 해제' : '음소거';
      });
      // 게임 중 마우스나 터치로 누른 뒤에도 키보드 조작을 이어갈 수 있다.
      if (button.id === 'game-mute' && event.detail > 0) button.blur();
    });
  });
  function fitScreens() {
    document.querySelectorAll('.selection-content, .password-card').forEach(panel => {
      const container = panel.parentElement;
      if (container.hidden || !panel.offsetHeight) return;
      const style = getComputedStyle(container);
      const availableHeight = container.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      const availableWidth = container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const scale = Math.min(1, availableHeight / panel.offsetHeight, availableWidth / panel.offsetWidth);
      panel.style.transform = 'scale(' + Math.max(0, scale) + ')';
    });
  }
  window.addEventListener('resize', fitScreens);
  window.addEventListener('nickname-layout', fitScreens);
  if (window.visualViewport) window.visualViewport.addEventListener('resize', fitScreens);
  requestAnimationFrame(fitScreens);
  const rotateButtons = document.querySelectorAll('.rotate-toggle');
  rotateButtons.forEach(button => {
    button.addEventListener('click', event => {
      const rotated = document.body.classList.toggle('screen-rotated');
      rotateButtons.forEach(toggle => toggle.setAttribute('aria-pressed', String(rotated)));
      fitScreens();
      if (button.id === 'game-rotate' && event.detail > 0) gameCanvas.focus({ preventScroll: true });
    });
  });

  function selectCharacter(button) {
    selectedCharacter = button ? button.dataset.character : null;
    document.querySelectorAll('[data-character]').forEach(card => {
      card.setAttribute('aria-pressed', String(card === button));
    });
    document.getElementById('character-start').disabled = !button;
  }

  function updateHiddenCharacters() {
    const difficulty = document.querySelector('input[name="difficulty"]:checked').value;
    hiddenCards.forEach(card => {
      card.hidden = !hiddenUnlocked || card.dataset.hiddenDifficulty !== difficulty;
      if (card.hidden && selectedCharacter === card.dataset.character) selectCharacter(null);
    });
    fitScreens();
  }

  function resetHiddenCharacters() {
    hiddenCommandCount = 0;
    hiddenUnlocked = false;
    hiddenReveal.hidden = true;
    document.getElementById('hidden-announcement').textContent = '';
    updateHiddenCharacters();
  }

  window.addEventListener('pageshow', event => {
    if (event.persisted && !document.getElementById('character-screen').hidden) resetHiddenCharacters();
  });

  document.getElementById('hidden-command').addEventListener('click', () => {
    if (hiddenUnlocked || ++hiddenCommandCount < 5) return;
    hiddenUnlocked = true;
    updateHiddenCharacters();
    hiddenReveal.hidden = false;
    document.getElementById('hidden-announcement').textContent = '히든 친구 등장!';
  });
  hiddenReveal.addEventListener('animationend', event => {
    if (event.target === hiddenReveal) hiddenReveal.hidden = true;
  });

  document.querySelectorAll('input[name="difficulty"]').forEach(input => {
    function updateSelection() {
      document.querySelectorAll('input[name="difficulty"]').forEach(radio => {
        radio.parentElement.classList.toggle('selected', radio.checked);
      });
    }
    input.addEventListener('change', () => {
      updateSelection();
      updateHiddenCharacters();
    });
    updateSelection();
  });

  function enterGame() {
    if (unlocked) return;
    unlocked = true;
    window.removeEventListener('keydown', onKey);
    screen.remove();
    document.body.classList.replace('locked', 'selecting');
    document.getElementById('character-screen').hidden = false;
    fitScreens();
    document.querySelector('[data-character]').focus();
  }

  document.querySelectorAll('[data-character]').forEach(button => {
    button.addEventListener('click', () => {
      if (!button.hidden) selectCharacter(button);
    });
  });

  document.getElementById('character-start').addEventListener('click', () => {
    if (!selectedCharacter || document.getElementById('character-start').disabled) return;
    window.dispatchEvent(new Event('game-preparing'));
    document.getElementById('score-submit-status').textContent = '';
    document.getElementById('game').dataset.player = selectedCharacter;
    document.getElementById('game').dataset.difficulty = document.querySelector('input[name="difficulty"]:checked').value;
    document.getElementById('character-screen').hidden = true;
    document.body.classList.remove('selecting');
    document.getElementById('game').hidden = false;
    document.getElementById('game-container').hidden = false;
    document.getElementById('game-load-error').textContent = '';
    settingsButton.hidden = false;
    if (gameLoaded) {
      window.dispatchEvent(new Event('character-selected'));
      return;
    }
    gameLoaded = true;
    const script = document.createElement('script');
    script.src = 'game.js' + assetVersion;
    script.onload = () => {
      if (settingsDialog.open || countdownTimer !== null) window.dispatchEvent(new Event('game-pause-requested'));
    };
    script.onerror = () => {
      gameLoaded = false;
      script.remove();
      returnToCharacters();
      document.getElementById('game-load-error').textContent = '게임을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.';
      fitScreens();
    };
    document.body.appendChild(script);
  });

  function returnToCharacters() {
    if (settingsDialog.open) settingsDialog.close();
    if (countdownTimer !== null) clearTimeout(countdownTimer);
    countdownTimer = null;
    countdown.hidden = true;
    settingsButton.disabled = false;
    window.dispatchEvent(new Event('character-selection-opened'));
    gameCanvas.hidden = true;
    document.getElementById('game-container').hidden = true;
    settingsButton.hidden = true;
    document.body.classList.add('selecting');
    document.getElementById('character-screen').hidden = false;
    resetHiddenCharacters();
    const selectedCard = document.querySelector('[data-character][aria-pressed="true"]');
    (selectedCard || document.querySelector('[data-character]')).focus();
  }

  settingsButton.addEventListener('click', () => {
    if (settingsDialog.open || countdownTimer !== null) return;
    window.dispatchEvent(new Event('game-pause-requested'));
    settingsDialog.showModal();
  });

  document.getElementById('settings-confirm-yes').addEventListener('click', returnToCharacters);

  function resumeCountdown() {
    if (!settingsDialog.open) return;
    settingsDialog.close();
    settingsButton.disabled = true;
    countdown.hidden = false;
    let remaining = 3;
    countdown.textContent = String(remaining);
    function tick() {
      remaining--;
      if (remaining > 0) {
        countdown.textContent = String(remaining);
        countdownTimer = setTimeout(tick, 1000);
      } else {
        countdownTimer = null;
        countdown.hidden = true;
        settingsButton.disabled = false;
        gameCanvas.focus({ preventScroll: true });
        window.dispatchEvent(new Event('game-resume-requested'));
      }
    }
    countdownTimer = setTimeout(tick, 1000);
  }
  document.getElementById('settings-confirm-no').addEventListener('click', resumeCountdown);
  settingsDialog.addEventListener('cancel', event => {
    event.preventDefault();
    resumeCountdown();
  });

  document.getElementById('settings-reset').addEventListener('click', () => {
    if (!window.confirm('이 브라우저의 BEST 점수와 비밀번호 인증 기록을 초기화할까요? 토벌 랭킹에 등록한 기록은 유지됩니다.')) return;
    const keys = [storageKey, 'jiakawa.adminEntry', 'usagiTobeolJeon.best',
      'usagiTobeolJeon.best.easy', 'usagiTobeolJeon.best.normal'];
    for (const key of keys) {
      try { localStorage.removeItem(key); } catch (_) {}
      try { sessionStorage.removeItem(key); } catch (_) {}
    }
    window.location.reload();
  });

  function render() {
    slots.forEach((slot, i) => { slot.textContent = digits[i] ?? '_'; });
  }

  function addDigit(digit) {
    if (digits.length === 4) digits = '';
    error.textContent = '';
    digits += digit;
    render();
    if (digits.length !== 4) return;
    if (digits === '1021' || digits === '0603' || digits === '0220') {
      const adminRequested = digits === '0220';
      try {
        if (adminRequested) sessionStorage.setItem('jiakawa.adminEntry', '1');
        else sessionStorage.removeItem('jiakawa.adminEntry');
      } catch (_) {}
      enterGame();
      if (adminRequested) window.dispatchEvent(new Event('admin-access-requested'));
      else window.dispatchEvent(new Event('admin-entry-cleared'));
    } else {
      error.textContent = '비밀번호가 틀렸습니다';
    }
  }

  function erase(all = false) {
    digits = all ? '' : digits.slice(0, -1);
    error.textContent = '';
    render();
  }

  function onKey(event) {
    if (/^[0-9]$/.test(event.key)) {
      event.preventDefault();
      if (!event.repeat) addDigit(event.key);
    } else if (event.key === 'Backspace' || event.key === 'Escape') {
      event.preventDefault();
      erase(event.key === 'Escape');
    }
  }

  document.querySelectorAll('[data-digit]').forEach(button => {
    button.addEventListener('click', () => addDigit(button.dataset.digit));
  });
  document.getElementById('password-clear').addEventListener('click', () => erase(true));
  document.getElementById('password-backspace').addEventListener('click', () => erase());
  window.addEventListener('keydown', onKey);

  // 이전 버전에서 저장한 인증 기록도 새 접속에는 사용하지 않는다.
  try { localStorage.removeItem(storageKey); } catch (_) {}
  try { sessionStorage.removeItem(storageKey); } catch (_) {}
})();
