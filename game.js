'use strict';

/* =========================================================
 * CONFIG: 조절 가능한 수치를 모두 이 객체에 모아 둡니다.
 * ========================================================= */
// 공격할 때 말풍선에 무작위로 뜨는 대사
const SHOUTS = [
  '푸루푸라',
  '후우~',
  '야하~ 야핫!',
  '우라!',
  '야하!',
  '우깃',
  '후우~ 응?',
  '푸라라라',
  '하아?',
];
const CHIIKAWA_SHOUTS = ['싫어!', '안돼!!', '야다!!'];
const CHARACTER_SHOUTS = {
  white_bear: CHIIKAWA_SHOUTS,
  jia_pink: CHIIKAWA_SHOUTS,
  hidden_easy: ['얍!', '호잇!', '야호!'],
};

// 배경음악: 게임 시작(첫 클릭) 때 재생, 게임오버 때 정지
const bgm = window.gameAudio.create('assets/bgm.mp3');
bgm.loop = true;
bgm.volume = 0.4;

const CONFIG = {
  width: 900,
  height: 420,
  groundY: 340,                 // 캐릭터 발이 닿는 바닥 y 좌표
  level: {
    pointsPerLevel: 100,        // 100점마다 레벨 +1 (1~100 Lv1, 101~200 Lv2 ...)
  },
  maxDeltaSec: 0.05,            // 탭 복귀 등으로 dt가 튀는 것을 막는 상한(50ms)
  storageKey: 'usagiTobeolJeon.best',

  player: { x: 450 },

  combat: {
    attackRange: 130,           // 플레이어 중심에서 좌/우 사정거리(px)
    contactDist: 34,            // 이 거리 이하로 붙으면 즉사
    missStunSec: 0.4,           // 헛클릭 경직 시간
    hitFlySec: 1.2,             // 처치된 적이 날아간 뒤 제거되기까지 시간
    hitFlySpeed: 700,           // 처치된 적이 날아가는 속도(px/s)
    deathSec: 0.6,              // 사망 연출 시간
  },

  enemy: {
    spawnMargin: 40,            // 화면 밖 스폰 위치(가장자리에서 떨어진 거리)
    baseSpeed: 170,             // 기본 이동 속도(px/s)
    speedPerLevel: 20,          // 레벨 1 올라갈 때마다 속도 증가
    speedPerSec: 1,             // 생존 1초당 속도 증가
    speedBonusMax: 200,         // 속도 증가 한계
    speedSpread: 0.12,          // 개체별 랜덤 편차(±12%)
    thirdChance: 1 / 3,         // 세 번째 적 출현 확률
    blueChance: 0.5,            // 세 번째 적이 아닐 때 파랑 적을 선택할 확률
    kinds: {
      yellow: { speedMul: 1.0, score: 1, sprite: 'enemyYellow' },
      blue:   { speedMul: 1.2, score: 1, sprite: 'enemyBlue' },   // 파랑: 조금 더 빠름 (점수는 콤보 규칙으로 계산되므로 1)
      enemy_3: { speedMul: 1.0, score: 1, sprite: 'enemyThird' },
    },
  },

  spawn: {
    baseIntervalMs: 1100,       // 기본 스폰 간격
    intervalPerLevelMs: 60,     // 레벨 1 올라갈 때마다 간격 감소
    intervalPerSec: 2,          // 생존 1초당 간격 감소
    minIntervalMs: 350,         // 최소 스폰 간격
    jitter: 0.1,                // 스폰 간격 랜덤 편차(±10%)
    minArrivalGapSec: 0.4,      // 같은 방향 적끼리 사정거리 진입 시각의 최소 간격(공정성)
    dualChance: 0.25,           // 좌우 동시 스폰을 시도할 확률
    dualMinWindowSec: 0.35,     // 동시 도달 시 두 번 클릭할 최소 여유 시간(공정성)
  },

  ui: {
    bubbleSec: 0.9,             // 공격 말풍선이 떠 있는 시간
    debugKey: 'KeyG',           // 디버그 표시 토글 키
    restartLockSec: 0.5,        // 게임오버 직후 입력을 무시하는 시간
  },
};

/* =========================================================
 * 스프라이트 시트 설정
 * - 한 행(row)은 한 동작, 열(column)은 프레임입니다.
 * - 원본은 오른쪽을 보는 방향 한 벌만 그리면 됩니다(왼쪽은 코드에서 반전).
 * - 발 위치는 프레임의 하단 중앙(bottom-center)입니다.
 * - 파일이 없거나 로드 실패 시 임시 도형으로 자동 대체됩니다.
 * ========================================================= */
const SPRITES = {
  enemyThird: {
    src: 'assets/enemy_white.png',
    frameWidth: 96, frameHeight: 96,
    scale: 1.1,
    walkFootY: [92, 92, 92, 93],
    walkFrontX: 77,
    animations: {
      walk: { row: 0, frames: 4, fps: 8, loop: true },
      hit: { row: 1, frames: 2, fps: 10, loop: false },
    },
  },
  player: {
    src: 'assets/player_jia_staff.png?v=2',
    frameWidth: 128, frameHeight: 128,
    scale: 1,                   // 화면에 그릴 배율
    animations: {
      idle:   { row: 0, frames: 4, fps: 6,  loop: true },
      attack: { row: 1, frames: 4, fps: 20, loop: false },
      punch:  { row: 2, frames: 4, fps: 20, loop: false },
      miss:   { row: 2, frames: 3, fps: 8,  loop: false },
      dead:   { row: 3, frames: 4, fps: 8,  loop: false },
    },
  },
  enemyYellow: {
    src: 'assets/enemy_yellow.png',
    frameWidth: 96, frameHeight: 96,
    scale: 1.1,
    walkFootY: [89, 89, 89, 89],
    walkFrontX: 71,
    animations: {
      walk: { row: 0, frames: 4, fps: 8,  loop: true },
      hit:  { row: 1, frames: 2, fps: 10, loop: false },
    },
  },
  enemyBlue: {
    src: 'assets/enemy_blue.png',
    frameWidth: 96, frameHeight: 96,
    scale: 1.2,
    walkFootY: [88, 88, 88, 88],
    walkFrontX: 87,
    animations: {
      walk: { row: 0, frames: 4, fps: 8,  loop: true },
      hit:  { row: 1, frames: 2, fps: 10, loop: false },
    },
  },
};

const canvas = document.getElementById('game');
function applyDifficulty() {
  const easy = canvas.dataset.difficulty === 'easy';
  const doom = !easy && canvas.dataset.player === 'hidden_normal';
  const taekwondo = easy && canvas.dataset.player === 'hidden_easy';
  CONFIG.combat.missStunSec = (easy ? 0.2 : 0.4) * (doom ? 0.5 : 1);
  CONFIG.combat.attackRange = (easy ? (taekwondo ? 170 : 160) : 130) * (doom ? 1.1 : 1);
  CONFIG.enemy.difficultySpeedMul = easy ? 0.9 : 1;
}
applyDifficulty();
function applyCharacter() {
  // 대기 프레임의 귀 끝~발 높이 기준. 무기는 높이에 포함하지 않는다.
  const characters = {
    usagi: { src: 'assets/player_usagi.png?v=8', bodyHeight: 99, footY: 116 },
    jia: { src: 'assets/player_jia_staff.png?v=2', bodyHeight: 116, footY: 122, visualBoost: 1.15 },
    jia_pink: { src: 'assets/player_jia_pink.png', bodyHeight: 122, footY: 124 },
    white_bear: { src: 'assets/player_white_bear.png', bodyHeight: 90, footY: 125 },
    hidden_easy: { src: 'assets/player_hidden_taekwondo.png', bodyHeight: 116, footY: 126, taekwondo: true },
    hidden_normal: { src: 'assets/player_hidden_masked_boy.png', bodyHeight: 112, footY: 124, hoverHeight: 8, laser: true },
  };
  const character = characters[canvas.dataset.player] || characters.jia;
  SPRITES.player.src = character.src;
  SPRITES.player.scale = 96 / character.bodyHeight * (character.visualBoost || 1);
  SPRITES.player.groundOffset = (128 - character.footY) * SPRITES.player.scale;
  SPRITES.player.hoverHeight = character.hoverHeight || 0;
  SPRITES.player.laser = character.laser || false;
  SPRITES.player.taekwondo = character.taekwondo || false;
  // 닥터둠 성훈은 헛공격 시 손을 뻗는 앞 두 프레임을 건너뛴다.
  const miss = SPRITES.player.animations.miss;
  miss.row = character.taekwondo ? 3 : 2;
  miss.startFrame = character.laser ? 2 : 0;
  miss.frames = character.taekwondo ? 4 : character.laser ? 2 : 3;
  miss.fps = character.taekwondo ? 20 : character.laser ? 10 : 8;
  SPRITES.player.animations.dead.row = character.taekwondo ? 4 : 3;
}
applyCharacter();
const ctx = canvas.getContext('2d');
canvas.width = CONFIG.width;
canvas.height = CONFIG.height;

/* ---------- 스프라이트 로더 ---------- */
const sheets = {};

function loadSprites() {
  for (const key of Object.keys(SPRITES)) {
    const cfg = SPRITES[key];
    const sheet = { cfg, img: null, ok: false, loading: true };
    sheets[key] = sheet;

    const img = new Image();
    img.onload = () => {
      // 프레임 크기보다 작은 이미지는 잘못된 파일로 보고 임시 도형을 쓴다
      sheet.img = img;
      sheet.ok = img.naturalWidth >= cfg.frameWidth && img.naturalHeight >= cfg.frameHeight;
      sheet.loading = false;
    };
    img.onerror = () => { sheet.ok = false; sheet.loading = false; };
    img.src = cfg.src;
  }
}

/* 애니메이션 재생 상태 (동작 이름 + 경과 시간) */
class Anim {
  constructor(sheetKey) {
    this.key = sheetKey;
    this.name = 'idle';
    this.t = 0;
  }
  play(name) { this.name = name; this.t = 0; }          // 항상 처음부터
  set(name) { if (this.name !== name) this.play(name); } // 같은 동작이면 유지
  update(dt) { this.t += dt; }

  def() {
    const anims = SPRITES[this.key].animations;
    return anims[this.name] || Object.values(anims)[0];
  }
  frame() {
    const a = this.def();
    const f = Math.floor(this.t * a.fps);
    return (a.startFrame || 0) + (a.loop ? f % a.frames : Math.min(f, a.frames - 1));
  }
  finished() {
    const a = this.def();
    return !a.loop && this.t * a.fps >= a.frames;
  }
}

/* 스프라이트가 있으면 시트에서 프레임을, 없으면 임시 도형을 그린다.
 * (x, y)는 발 위치, facing은 +1(오른쪽) / -1(왼쪽). */
function drawActor(anim, x, y, facing, drawShape) {
  const sheet = sheets[anim.key];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing, 1);                       // 왼쪽을 볼 때 좌우 반전

  if (sheet.ok) {
    const cfg = sheet.cfg;
    const a = anim.def();
    const dw = cfg.frameWidth * cfg.scale;
    const dh = cfg.frameHeight * cfg.scale;
    // 적의 아래쪽 투명 여백을 제외해 실제 발이 groundY에 닿도록 한다.
    const footY = cfg.walkFootY ? cfg.walkFootY[anim.name === 'walk' ? anim.frame() : 0] : null;
    const groundOffset = footY === null ? (cfg.groundOffset || 0) : (cfg.frameHeight - footY) * cfg.scale;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      sheet.img,
      anim.frame() * cfg.frameWidth, a.row * cfg.frameHeight,
      cfg.frameWidth, cfg.frameHeight,
      -dw / 2, -dh + groundOffset, dw, dh // 캐릭터별 발 위치 보정
    );
  } else if (!sheet.loading) {
    drawShape(ctx, anim);
  }
  ctx.restore();
}

/* ---------- 임시 도형 (발 위치 0,0, 오른쪽을 본 모습) ---------- */
function drawPlayerShape(c, anim) {
  const name = anim.name === 'punch' ? 'attack' : anim.name, t = anim.t;
  let tilt = 0;
  if (name === 'dead') tilt = -Math.PI / 2 * Math.min(1, t * 3); // 뒤로 넘어짐
  if (name === 'miss') tilt = Math.sin(t * 30) * 0.12;           // 휘청
  if (name === 'attack') tilt = 0.08;
  c.rotate(tilt);

  c.lineCap = 'round';
  c.strokeStyle = '#2b2d42';                  // 다리
  c.lineWidth = 9;
  c.beginPath();
  c.moveTo(-7, -50); c.lineTo(-10, 0);
  c.moveTo(7, -50); c.lineTo(10, 0);
  c.stroke();

  c.fillStyle = '#3a86ff';                    // 몸통
  c.fillRect(-18, -100, 36, 54);

  c.fillStyle = '#ffd6a5';                    // 머리
  c.beginPath(); c.arc(2, -116, 17, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#1d1d1d';
  c.fillRect(9, -120, 4, 5);

  if (name !== 'dead') {                      // 팔
    c.strokeStyle = '#ffd6a5';
    c.lineWidth = 8;
    c.beginPath();
    c.moveTo(12, -84);
    if (name === 'attack') {
      const p = t < 0.1 ? t / 0.1 : Math.max(0, 1 - (t - 0.1) / 0.1);
      c.lineTo(12 + 62 * p, -84);             // 앞으로 뻗었다가 복귀
    } else if (name === 'miss') {
      c.lineTo(12 + 20 * Math.sin(t * 25), -84 - 10 * Math.cos(t * 25));
    } else {
      c.lineTo(22, -64);                      // 기본 자세
    }
    c.stroke();
  }
}

function drawEnemyShape(c, anim) {
  const hit = anim.name === 'hit';
  const t = anim.t;
  if (hit) {                                  // 맞고 회전하며 날아감
    c.translate(0, -30);
    c.rotate(t * 14);
    c.translate(0, 30);
  }
  const bob = hit ? 0 : Math.abs(Math.sin(t * 12)) * 5;
  const legSwing = hit ? 0 : Math.sin(t * 12) * 6;

  c.lineCap = 'round';
  c.strokeStyle = '#5a1e2b';                  // 다리
  c.lineWidth = 6;
  c.beginPath();
  c.moveTo(-8, -12); c.lineTo(-8 + legSwing, 0);
  c.moveTo(8, -12); c.lineTo(8 - legSwing, 0);
  c.stroke();

  c.fillStyle = '#e63946';                    // 몸통
  c.beginPath(); c.ellipse(0, -30 - bob, 22, 20, 0, 0, Math.PI * 2); c.fill();

  c.fillStyle = '#f1faee';                    // 뿔
  c.beginPath();
  c.moveTo(-14, -44 - bob); c.lineTo(-10, -60 - bob); c.lineTo(-4, -46 - bob);
  c.fill();

  c.fillStyle = '#ffffff';                    // 눈
  c.beginPath(); c.arc(8, -34 - bob, 6, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#111111';
  c.beginPath(); c.arc(10, -34 - bob, 3, 0, Math.PI * 2); c.fill();
}

/* ---------- 엔티티 ---------- */
class Player {
  constructor() {
    this.x = CONFIG.player.x;
    this.y = CONFIG.groundY;
    this.facing = 1;
    this.state = 'idle';       // idle | attack | miss | dead
    this.stun = 0;
    this.anim = new Anim('player');
  }

  attack(dir) {
    this.facing = dir;
    this.state = 'attack';
    this.anim.play(SPRITES.player.taekwondo && Math.random() < 0.5 ? 'punch' : 'attack');
  }

  miss(dir) {
    this.facing = dir;
    this.state = 'miss';
    this.stun = CONFIG.combat.missStunSec;   // 경직: 이 동안 입력 무시
    this.anim.play('miss');
  }

  die() {
    this.state = 'dead';
    this.anim.play('dead');
  }

  setIdle() {
    this.state = 'idle';
    this.anim.play('idle');
  }

  update(dt) {
    this.anim.update(dt);
    if (this.state === 'attack' && this.anim.finished()) this.setIdle();
    if (this.state === 'miss') {
      const wasStunned = this.stun > 0;
      this.stun = Math.max(0, this.stun - dt);
      if (this.stun === 0 && (wasStunned || this.anim.finished())) this.setIdle();
    }
  }

  draw() {
    const sprite = SPRITES.player;
    const drawY = this.y - (this.state === 'dead' ? 0 : sprite.hoverHeight);
    if (sprite.laser) this.drawLaser(drawY);
    drawActor(this.anim, this.x, drawY, this.facing, drawPlayerShape);
  }

  drawLaser(drawY) {
    // 공격 시트의 광선 프레임에 맞춰 사정거리 끝까지 에너지를 연장한다.
    if (this.state !== 'attack' || this.anim.frame() !== 2) return;
    const startX = this.x + this.facing * 15;
    const endX = this.x + this.facing * CONFIG.combat.attackRange;
    const y = drawY - 59;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.shadowColor = '#43ff35';
    ctx.shadowBlur = 12;
    ctx.strokeStyle = '#22e935';
    ctx.lineWidth = 27;
    ctx.beginPath();
    ctx.moveTo(startX, y);
    ctx.lineTo(endX, y);
    ctx.stroke();
    ctx.strokeStyle = '#e0ffd0';
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.restore();
  }
}

class Enemy {
  constructor(side, speed, kind) {
    this.dir = side === 'left' ? 1 : -1;     // 플레이어 쪽으로 가는 방향
    this.x = spawnX(side);
    this.y = CONFIG.groundY;
    this.speed = speed;
    this.kind = kind;                         // yellow | blue | enemy_3
    this.score = CONFIG.enemy.kinds[kind].score;  // 처치 시 점수
    this.state = 'walk';                      // walk | hit
    this.life = 0;                            // hit 이후 경과 시간
    this.anim = new Anim(CONFIG.enemy.kinds[kind].sprite);
  }

  get hitX() {
    return this.x + this.dir * enemyFrontOffset(this.kind);
  }

  hit() {
    this.state = 'hit';
    this.life = 0;
    this.anim.play('hit');
  }

  update(dt) {
    this.anim.update(dt);
    if (this.state === 'walk') {
      this.x += this.dir * this.speed * dt;
    } else {
      this.life += dt;
      this.x -= this.dir * CONFIG.combat.hitFlySpeed * dt;   // 반대 방향으로 날아감
    }
  }

  alive() {
    if (this.state !== 'hit') return true;
    const offscreen = this.x < -80 || this.x > CONFIG.width + 80;
    return !offscreen && this.life < CONFIG.combat.hitFlySec;
  }

  draw(attackable = false) {
    ctx.save();
    if (this.state === 'hit') {
      ctx.globalAlpha = Math.max(0, 1 - this.life / CONFIG.combat.hitFlySec);
    }
    drawActor(this.anim, this.x, this.y, this.dir, drawEnemyShape);
    if (this.state === 'walk') {
      // 이동 방향 앞쪽에 실제 공격 판정 위치를 표시한다.
      ctx.beginPath();
      ctx.arc(this.hitX, this.y + 9, 4, 0, Math.PI * 2);
      ctx.fillStyle = attackable ? '#6dff87' : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#1b2737';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }
}

// 원본 스프라이트가 오른쪽을 보는 상태에서 투명 여백을 제외한 몸 앞쪽 경계.
function enemyFrontOffset(kind) {
  const sprite = SPRITES[CONFIG.enemy.kinds[kind].sprite];
  return (sprite.walkFrontX - sprite.frameWidth / 2) * sprite.scale;
}

function spawnX(side) {
  return side === 'left' ? -CONFIG.enemy.spawnMargin
                         : CONFIG.width + CONFIG.enemy.spawnMargin;
}

/* ---------- 스폰 (난이도 계산 + 공정성 검사) ---------- */

// 점수로부터 레벨 계산: 1~100점 Lv1, 101~200점 Lv2 ...
function levelOf(score) {
  return Math.max(1, Math.ceil(score / CONFIG.level.pointsPerLevel));
}

// 레벨과 생존 시간에 따른 기본 속도(편차 없음). 한계값까지만 증가.
function baseEnemySpeed(level, elapsed) {
  const e = CONFIG.enemy;
  const bonus = Math.min(e.speedBonusMax, (level - 1) * e.speedPerLevel + elapsed * e.speedPerSec);
  return (e.baseSpeed + bonus) * e.difficultySpeedMul;
}

// 개체별 랜덤 편차 적용
function withSpread(speed) {
  const s = CONFIG.enemy.speedSpread;
  return speed * (1 + (Math.random() * 2 - 1) * s);
}

// 동시 도달 시 사정거리 진입 ~ 접촉까지 두 번 클릭할 여유가 있는지
function dualWindowOk(speed, kind) {
  const reactionSec = (CONFIG.combat.attackRange + enemyFrontOffset(kind) - CONFIG.combat.contactDist) / speed;
  return reactionSec >= CONFIG.spawn.dualMinWindowSec;
}

// 이 방향에 새 적을 넣어도, 같은 방향 기존 적과 사정거리 진입 간격이 충분한지
// (같은 방향 적이 겹쳐 연달아 도달해 피할 수 없게 되는 것을 막는다)
function canSpawn(game, side, speed, kind) {
  const px = CONFIG.player.x, range = CONFIG.combat.attackRange;
  const dir = side === 'left' ? 1 : -1;
  const tNew = (Math.abs(spawnX(side) - px) - enemyFrontOffset(kind) - range) / speed;
  for (const e of game.enemies) {
    if (e.state !== 'walk' || e.dir !== dir) continue;
    const tE = Math.max(0, (e.hitX - px) * -dir - range) / e.speed;
    if (Math.abs(tNew - tE) < CONFIG.spawn.minArrivalGapSec) return false;
  }
  return true;
}

class Spawner {
  constructor() {
    this.timer = 0;
    this.interval = CONFIG.spawn.baseIntervalMs / 1000;
    this.rollInterval(1, 0);
  }

  // 레벨과 시간에 따라 다음 스폰 간격을 정한다(최소값 보장, 약간의 랜덤)
  rollInterval(level, elapsed) {
    const s = CONFIG.spawn;
    const base = Math.max(
      s.minIntervalMs,
      s.baseIntervalMs - (level - 1) * s.intervalPerLevelMs - elapsed * s.intervalPerSec
    );
    const jitter = 1 + (Math.random() * 2 - 1) * s.jitter;
    this.interval = Math.max(s.minIntervalMs, base * jitter) / 1000;
  }

  update(dt, game) {
    this.timer += dt;
    if (this.timer < this.interval) return;

    const base = baseEnemySpeed(levelOf(game.score), game.elapsed);
    const kinds = CONFIG.enemy.kinds;
    const pickKind = () => {
      if (Math.random() < CONFIG.enemy.thirdChance) return 'enemy_3';
      return Math.random() < CONFIG.enemy.blueChance ? 'blue' : 'yellow';
    };
    const kindSpeed = (k, b) => b * kinds[k].speedMul;
    let spawned = false;

    // 1) 좌우 동시 스폰 (확률 + 양쪽 모두 두 번 클릭할 여유가 있을 때만)
    const kL = pickKind(), kR = pickKind();
    if (Math.random() < CONFIG.spawn.dualChance && dualWindowOk(kindSpeed(kL, base), kL) &&
        dualWindowOk(kindSpeed(kR, base), kR) &&
        canSpawn(game, 'left', kindSpeed(kL, base), kL) &&
        canSpawn(game, 'right', kindSpeed(kR, base), kR)) {
      game.enemies.push(new Enemy('left', kindSpeed(kL, base), kL),
                        new Enemy('right', kindSpeed(kR, base), kR));
      spawned = true;
    } else {
      // 2) 한쪽만 스폰 (방향 순서는 랜덤)
      const order = Math.random() < 0.5 ? ['left', 'right'] : ['right', 'left'];
      for (const side of order) {
        const kind = pickKind();
        const speed = withSpread(kindSpeed(kind, base));
        if (canSpawn(game, side, speed, kind)) {
          game.enemies.push(new Enemy(side, speed, kind));
          spawned = true;
          break;
        }
      }
    }

    // 둘 다 조건을 못 맞추면 timer를 유지해 다음 프레임에 재시도
    if (spawned) {
      this.timer = 0;
      this.rollInterval(levelOf(game.score), game.elapsed);
    }
  }
}

/* ---------- 게임 본체 ---------- */
const bestByDifficulty = {};
function bestDifficulty() {
  return canvas.dataset.difficulty === 'easy' ? 'easy' : 'normal';
}
function loadBest() {
  const difficulty = bestDifficulty();
  let stored = 0;
  try {
    const value = Number(localStorage.getItem(CONFIG.storageKey + '.' + difficulty));
    if (Number.isSafeInteger(value) && value >= 0) stored = value;
  } catch (_) {}
  return Math.max(stored, bestByDifficulty[difficulty] || 0);
}

function saveBest(value) {
  const difficulty = bestDifficulty();
  bestByDifficulty[difficulty] = value;
  try {
    localStorage.setItem(CONFIG.storageKey + '.' + difficulty, String(value));
  } catch (e) {
    /* 저장 실패는 무시 */
  }
}

class Game {
  constructor() {
    this.best = loadBest();
    this.debug = false;
    this.reset();
    this.state = 'title';                     // title | playing | dying | over
  }

  // 새 판 준비 (state는 호출하는 쪽에서 정함)
  reset() {
    this.paused = false;
    this.best = loadBest();
    this.player = new Player();
    this.enemies = [];
    this.spawner = new Spawner();
    this.score = 0;
    this.combo = 0;                           // 헛클릭 없이 연속으로 잡은 적 수
    this.elapsed = 0;
    this.texts = [];
    this.bubble = null;
    this.shakeTime = 0;
    this.flashTime = 0;
    this.deathTimer = 0;
    this.overTimer = 0;
    this.newBest = false;
  }

  start() {
    this.reset();
    this.state = 'playing';
    window.dispatchEvent(new Event('game-started'));
    bgm.currentTime = 0;
    bgm.play().catch(() => {});               // 사용자 입력 직후라 재생이 허용됨
  }

  pause() {
    if (this.paused) return;
    this.paused = true;
    bgm.pause();
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    if (this.state === 'playing' || this.state === 'dying') bgm.play().catch(() => {});
  }

  /* ----- 입력 ----- */
  // dir: -1 = 왼쪽, +1 = 오른쪽
  attackInput(dir) {
    if (this.paused) return;
    if (this.state === 'title') return this.start();
    if (this.state !== 'playing') return;
    this.attack(dir);
  }

  onMouse(dir) {
    if (this.state === 'over') return;
    this.attackInput(dir);
  }

  onKey(dir) {                                // 방향키: 게임오버 화면에서는 무시
    if (this.state === 'over') return;
    this.attackInput(dir);
  }

  onRestartKey() {                            // R / Space
    if (this.paused) return;
    if (this.state === 'title') return this.start();
    if (this.state === 'over') this.tryRestart();
  }

  tryRestart() {
    if (this.paused || this.overTimer < CONFIG.ui.restartLockSec) return;   // 게임오버 직후 입력 무시
    this.start();
  }

  attack(dir) {
    const p = this.player;
    if (this.paused || p.stun > 0) return;     // 일시정지 또는 경직 중에는 입력 무시

    this.showBubble(dir);                     // 공격할 때마다 말풍선 대사
    const target = this.findTarget(dir);
    if (target) {
      target.hit();
      p.attack(dir);
      // 처치 성공: 콤보 +1, 획득 점수 = 현재 콤보 값 (콤보 32면 한 번에 32점)
      this.combo += 1;
      const gain = this.combo * target.score;
      this.score += gain;
      this.addText('+' + gain, p.x, CONFIG.groundY - 150, '#ffe066');
    } else {
      // 헛클릭: 콤보 초기화 + 경직 + 흔들림 + MISS 표시
      this.combo = 0;
      p.miss(dir);
      this.shakeTime = CONFIG.combat.missStunSec;
      this.addText('MISS!', p.x, CONFIG.groundY - 150, '#ff5c5c');
    }
  }

  // 해당 방향 사정거리 안에서 가장 가까운 '걷고 있는' 적
  findTarget(dir) {
    const p = this.player, range = CONFIG.combat.attackRange;
    let best = null, bestDist = Infinity;
    for (const e of this.enemies) {
      if (e.state !== 'walk') continue;
      if (Math.sign(e.x - p.x) !== dir) continue;   // 방향이 다르면 제외
      const d = Math.max(0, (e.hitX - p.x) * dir);
      if (d <= range && d < bestDist) {
        best = e;
        bestDist = d;
      }
    }
    return best;
  }

  // 공격 시 선택한 캐릭터의 대사 중 하나를 무작위로 띄운다.
  showBubble(dir) {
    const shouts = CHARACTER_SHOUTS[canvas.dataset.player] || SHOUTS;
    const text = shouts[Math.floor(Math.random() * shouts.length)];
    this.bubble = { text, dir, life: CONFIG.ui.bubbleSec, max: CONFIG.ui.bubbleSec };
  }

  // 말풍선: 흰 별 모양 + 검은 테두리, 튀어나오는 효과와 끝에서 페이드아웃
  drawBubble() {
    const b = this.bubble;
    if (!b) return;
    const t = 1 - b.life / b.max;                       // 0 → 1
    const pop = t < 0.15 ? 0.6 + (t / 0.15) * 0.4 : 1;  // 처음에 살짝 커지며 등장
    const alpha = Math.min(1, b.life / 0.25);           // 끝 0.25초 동안 페이드
    const x = this.player.x + 60 * b.dir;
    const y = CONFIG.groundY - 190;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.scale(pop, pop);
    ctx.lineJoin = 'miter';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#111111';
    ctx.fillStyle = '#ffffff';
    drawBurst(ctx, 0, 0, 100, 62, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#111111';
    ctx.font = 'bold 22px "Malgun Gothic", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.text, 0, 0);
    ctx.restore();
  }

  die() {
    this.state = 'dying';
    this.deathTimer = CONFIG.combat.deathSec;
    this.flashTime = 0.4;
    this.player.die();
  }

  finishGame() {
    this.state = 'over';
    bgm.pause();
    this.overTimer = 0;
    this.newBest = this.score > this.best;
    if (this.newBest) {
      this.best = this.score;
      saveBest(this.best);
    }
    window.dispatchEvent(new CustomEvent('game-finished', { detail: {
      score: this.score,
      difficulty: canvas.dataset.difficulty === 'easy' ? 'easy' : 'normal',
      character: canvas.dataset.player,
      newBest: this.newBest,
    } }));
  }

  /* ----- 갱신 ----- */
  update(dt) {
    if (this.paused) return;
    this.updateTexts(dt);
    if (this.bubble && (this.bubble.life -= dt) <= 0) this.bubble = null;
    if (this.shakeTime > 0) this.shakeTime -= dt;
    if (this.flashTime > 0) this.flashTime -= dt;
    this.player.update(dt);                   // 캐릭터 연출은 항상 진행

    if (this.state === 'dying') {
      this.deathTimer -= dt;
      if (this.deathTimer <= 0) this.finishGame();
      return;
    }
    if (this.state === 'over') {
      this.overTimer += dt;
      return;
    }
    if (this.state !== 'playing') return;

    this.elapsed += dt;
    this.spawner.update(dt, this);
    for (const e of this.enemies) e.update(dt);

    // 접촉 판정: 걸어오는 적이 중심 거리 contactDist 이하이면 즉사
    for (const e of this.enemies) {
      if (e.state === 'walk' &&
          Math.abs(e.x - this.player.x) <= CONFIG.combat.contactDist) {
        this.die();
        return;
      }
    }
    this.enemies = this.enemies.filter(e => e.alive());
  }

  addText(text, x, y, color) {
    this.texts.push({ text, x, y, color, life: 0.8, max: 0.8 });
  }

  updateTexts(dt) {
    for (const t of this.texts) {
      t.life -= dt;
      t.y -= 30 * dt;
    }
    this.texts = this.texts.filter(t => t.life > 0);
  }

  /* ----- 렌더링 ----- */
  render() {
    const W = CONFIG.width, H = CONFIG.height;
    ctx.clearRect(0, 0, W, H);

    ctx.save();
    // 미스 흔들림: 경직 동안 점점 약해지는 좌우 떨림
    if (this.shakeTime > 0) {
      const k = this.shakeTime / CONFIG.combat.missStunSec;
      ctx.translate(Math.sin(this.shakeTime * 90) * 8 * k, 0);
    }
    drawBackground();
    const canAttack = !this.paused && this.state === 'playing' && this.player.stun === 0;
    const leftTarget = canAttack ? this.findTarget(-1) : null;
    const rightTarget = canAttack ? this.findTarget(1) : null;
    drawRangeGuide(this.player.x, CONFIG.combat.attackRange, keysHeld, leftTarget, rightTarget);
    for (const e of this.enemies) e.draw(e === leftTarget || e === rightTarget);
    this.player.draw();
    this.drawBubble();
    if (this.debug) this.drawDebug();
    ctx.restore();

    this.drawTexts();
    this.drawHUD();

    if (this.flashTime > 0) {                 // 사망 순간 붉은 플래시
      ctx.fillStyle = `rgba(255,0,0,${(this.flashTime / 0.4) * 0.35})`;
      ctx.fillRect(0, 0, W, H);
    }
    if (this.state === 'title') this.drawTitle();
    if (this.state === 'over') this.drawOver();
  }

  drawTexts() {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = 'bold 30px "Malgun Gothic", Arial, sans-serif';
    for (const t of this.texts) {
      ctx.globalAlpha = Math.max(0, t.life / t.max);
      ctx.fillStyle = t.color;
      txt(t.text, t.x, t.y);
    }
    ctx.restore();
  }

  drawHUD() {
    const W = CONFIG.width;
    ctx.save();
    // 밝은 배경에서도 글씨가 읽히도록 그림자
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 2;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 64px "Malgun Gothic", Arial, sans-serif';
    txt(String(this.score), W / 2, 72);

    // 레벨 표시 (점수 오른쪽)
    const scoreHalf = ctx.measureText(String(this.score)).width / 2;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9ed8ff';
    ctx.font = 'bold 28px "Malgun Gothic", Arial, sans-serif';
    txt('Level ' + levelOf(this.score), W / 2 + scoreHalf + 16, 72);

    // 콤보 표시 (점수 아래 가운데)
    ctx.textAlign = 'center';
    ctx.fillStyle = this.combo > 0 ? '#ffe066' : 'rgba(255,255,255,0.5)';
    ctx.font = 'bold 22px "Malgun Gothic", Arial, sans-serif';
    txt('Combo +' + this.combo, W / 2, 104);

    const difficultyText = '난이도 · ' + (canvas.dataset.difficulty === 'easy' ? '쉬움' : '보통');
    const bestText = 'BEST ' + this.best;
    ctx.font = 'bold 24px "Malgun Gothic", Arial, sans-serif';
    ctx.shadowColor = 'rgba(45, 35, 30, 0.5)';
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    txt(difficultyText, W - 28, 76);
    ctx.fillStyle = '#ffe681';
    txt(bestText, W - 28, 110);
    ctx.restore();
  }

  drawTitle() {
    const W = CONFIG.width;
    dimScreen(0.55);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 48px "Malgun Gothic", Arial, sans-serif';
    txt('토벌 준비 됐어?!!', W / 2, 200);

    if (Math.floor(Date.now() / 500) % 2 === 0) {
      ctx.fillStyle = '#ffe066';
      ctx.font = 'bold 22px "Malgun Gothic", Arial, sans-serif';
      txt('클릭하여 시작', W / 2, 320);
    }
    ctx.restore();
  }

  drawOver() {
    const W = CONFIG.width;
    dimScreen(0.6);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff5c5c';
    ctx.font = 'bold 56px "Malgun Gothic", Arial, sans-serif';
    txt('GAME OVER', W / 2, 150);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px "Malgun Gothic", Arial, sans-serif';
    txt('SCORE  ' + this.score, W / 2, 210);

    ctx.font = '24px "Malgun Gothic", Arial, sans-serif';
    ctx.fillStyle = '#e0e6ff';
    txt('BEST  ' + this.best, W / 2, 252);
    if (this.newBest) {
      ctx.fillStyle = '#ffe066';
      txt('NEW BEST!', W / 2, 286);
    }

    ctx.restore();
  }

  // 디버그: 접촉 거리, 사정거리 경계, 적 속도, 스폰 정보
  drawDebug() {
    const px = this.player.x, gy = CONFIG.groundY, range = CONFIG.combat.attackRange;
    const contact = CONFIG.combat.contactDist;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(0,255,255,0.8)';            // 사정거리 경계
    for (const x of [px - range, px + range]) {
      ctx.beginPath(); ctx.moveTo(x, gy - 140); ctx.lineTo(x, gy + 4); ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(255,80,80,0.9)';            // 접촉 판정 거리
    for (const x of [px - contact, px + contact]) {
      ctx.beginPath(); ctx.moveTo(x, gy - 140); ctx.lineTo(x, gy + 4); ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = '12px Consolas, monospace';
    ctx.textAlign = 'center';
    for (const e of this.enemies) {
      txt(Math.round(e.speed) + 'px/s', e.x, gy - 75);
    }
    ctx.textAlign = 'left';
    txt(
      `DEBUG  enemies:${this.enemies.length}  interval:${Math.round(this.spawner.interval * 1000)}ms  t:${this.elapsed.toFixed(1)}s`,
      12, CONFIG.height - 12
    );
    ctx.restore();
  }
}

/* ---------- 배경/보조 그리기 ---------- */
// 배경 이미지: assets/background.png 가 있으면 그것을 쓰고, 없으면 아래 절차적 배경을 쓴다.
const BACKGROUND = { src: 'assets/background.png' };
const bgImage = new Image();
let bgImageOk = false;
bgImage.onload = () => { bgImageOk = bgImage.naturalWidth > 0; };
bgImage.onerror = () => { bgImageOk = false; };  // 조용히 폴백
bgImage.src = BACKGROUND.src;

let bgScene = null;   // 절차적 배경은 한 번만 그려 캐시한다

function drawBackground() {
  const W = CONFIG.width, H = CONFIG.height;
  if (bgImageOk) {
    ctx.drawImage(bgImage, 0, 0, W, H);
    return;
  }
  if (!bgScene) {
    bgScene = document.createElement('canvas');
    bgScene.width = W;
    bgScene.height = H;
    drawScene(bgScene.getContext('2d'));
  }
  ctx.drawImage(bgScene, 0, 0);
}

/* ---------- 절차적 배경 (밝은 하늘 / 언덕 / 나무 / 흙) ---------- */
function circle(g, x, y, r, color) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

function drawCloud(g, x, y, k) {
  circle(g, x, y, 26 * k, '#ffffff');
  circle(g, x + 30 * k, y - 12 * k, 34 * k, '#ffffff');
  circle(g, x + 62 * k, y, 24 * k, '#ffffff');
  g.fillStyle = '#ffffff';
  g.fillRect(x - 6 * k, y - 2 * k, 74 * k, 22 * k);
}

function drawBird(g, x, y, k) {
  g.strokeStyle = '#2b2d42';
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(x - 10 * k, y - 3 * k);
  g.quadraticCurveTo(x - 4 * k, y - 8 * k, x, y);
  g.quadraticCurveTo(x + 4 * k, y - 8 * k, x + 10 * k, y - 3 * k);
  g.stroke();
}

function drawSparkle(g, x, y, r) {
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.moveTo(x, y - r);
  g.quadraticCurveTo(x + r * 0.15, y - r * 0.15, x + r, y);
  g.quadraticCurveTo(x + r * 0.15, y + r * 0.15, x, y + r);
  g.quadraticCurveTo(x - r * 0.15, y + r * 0.15, x - r, y);
  g.quadraticCurveTo(x - r * 0.15, y - r * 0.15, x, y - r);
  g.fill();
}

function drawTree(g, x, baseY, k) {
  // 기둥
  g.fillStyle = '#8a5a2b';
  g.beginPath();
  g.moveTo(x - 10 * k, baseY);
  g.lineTo(x - 6 * k, baseY - 70 * k);
  g.lineTo(x + 6 * k, baseY - 70 * k);
  g.lineTo(x + 10 * k, baseY);
  g.fill();
  // 나무 윗부분 (겹치는 원 여러 개, 밝은 하이라이트 포함)
  const top = baseY - 120 * k;
  const blobs = [[-40, -30, 42], [0, -60, 50], [40, -30, 42], [-20, -5, 35], [25, -8, 36]];
  for (const [dx, dy, r] of blobs) circle(g, x + dx * k, top + dy * k, r * k, '#8fd14f');
  for (const [dx, dy, r] of blobs) circle(g, x + (dx + 8) * k, top + (dy - 8) * k, r * 0.45 * k, '#c4ec7a');
}

function drawScene(g) {
  const W = CONFIG.width, H = CONFIG.height;

  // 하늘 (위: 청록 → 아래: 밝은 흰색)
  const sky = g.createLinearGradient(0, 0, 0, 260);
  sky.addColorStop(0, '#17a89e');
  sky.addColorStop(0.55, '#9fd9dc');
  sky.addColorStop(1, '#eef9fb');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);

  // 구름, 새, 반짝이
  drawCloud(g, 90, 150, 1.0);
  drawCloud(g, 430, 95, 1.4);
  drawCloud(g, 740, 120, 0.9);
  drawCloud(g, 300, 205, 0.7);
  drawBird(g, 375, 230, 1.0);
  drawBird(g, 700, 150, 0.8);
  drawBird(g, 480, 170, 0.6);
  for (const [x, y, r] of [[300, 60, 9], [640, 210, 7], [830, 60, 8], [870, 300, 6], [150, 320, 7]]) {
    drawSparkle(g, x, y, r);
  }

  // 멀리 있는 덤불 띠
  for (let x = -10; x < W + 30; x += 30) circle(g, x, 300, 24, '#5e9a6c');
  g.fillStyle = '#5e9a6c';
  g.fillRect(0, 300, W, 60);

  // 언덕 (밝은 연두)
  g.fillStyle = '#9ed36b';
  g.beginPath();
  g.moveTo(0, 326);
  g.quadraticCurveTo(225, 298, 450, 324);
  g.quadraticCurveTo(675, 350, 900, 322);
  g.lineTo(W, H);
  g.lineTo(0, H);
  g.fill();

  // 잔디 면 (캐릭터가 서는 바닥 = groundY 근처)
  g.fillStyle = '#6fb83f';
  g.beginPath();
  g.moveTo(0, CONFIG.groundY - 4);
  g.quadraticCurveTo(300, CONFIG.groundY - 14, 600, CONFIG.groundY - 4);
  g.quadraticCurveTo(780, CONFIG.groundY + 2, W, CONFIG.groundY - 6);
  g.lineTo(W, 366);
  g.lineTo(0, 366);
  g.fill();

  // 풀잎 (삼각형 여러 개)
  for (let x = 0; x < W; x += 7) {
    const h = 10 + ((x * 37) % 9);
    g.fillStyle = (x * 13) % 2 ? '#4d9a2a' : '#2f7a2a';
    g.beginPath();
    g.moveTo(x, 362);
    g.lineTo(x + 3, 362 - h);
    g.lineTo(x + 6, 362);
    g.fill();
  }

  // 흙 (어두운 띠 + 점 무늬)
  g.fillStyle = '#6b4a2b';
  g.fillRect(0, 366, W, H - 366);
  g.fillStyle = '#4a3018';
  g.fillRect(0, 366, W, 5);
  for (let x = 6; x < W; x += 23) {
    const y = 380 + ((x * 17) % 30);
    circle(g, x, y, 2.5, '#3b2412');
  }

  // 나무 2그루 (뒤쪽 배경 요소)
  drawTree(g, 150, CONFIG.groundY + 4, 1.1);
  drawTree(g, 745, CONFIG.groundY + 8, 0.9);
}

// 방향키를 누르고 있는 동안 true (-1: 왼쪽, 1: 오른쪽)
const keysHeld = { '-1': false, '1': false };

// 사정거리 구간을 바닥에 표시하고 실제 공격 가능 방향을 강조한다.
function drawRangeGuide(px, range, held, leftTarget, rightTarget) {
  const gy = CONFIG.groundY;
  const side = (dir, x, target) => {
    ctx.save();
    ctx.fillStyle = target ? '#6dff87' : held[dir] ? '#ffe66d' : '#22c8ff';
    ctx.fillRect(x, gy - 5, range, 10);
    ctx.strokeStyle = '#153b61';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, gy - 5, range, 10);
    ctx.strokeStyle = target ? '#e2ffe7' : held[dir] ? '#fff9d6' : '#c9f5ff';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 2, gy - 3, range - 4, 6);
    ctx.restore();
  };
  side(-1, px - range, leftTarget);
  side(1, px, rightTarget);
}

// 말풍선용 별 모양(폭발) 경로. 뾰족한 점과 안쪽 점을 번갈아 찍는다.
function drawBurst(g, cx, cy, rx, ry, spikes) {
  const n = spikes * 2;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const k = i % 2 === 0 ? 1 : 0.72 + 0.08 * Math.sin(i * 2.3);  // 불규칙하게 들쭉날쭉
    const x = cx + Math.cos(a) * rx * k, y = cy + Math.sin(a) * ry * k;
    if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.closePath();
}

// 검은 테두리가 있는 글자 그리기 (밝은 배경에서도 읽히도록)
// 테두리 두께는 글자 크기에 비례하며 최소 2px
function txt(text, x, y) {
  const m = ctx.font.match(/(\d+(?:\.\d+)?)px/);
  const size = m ? parseFloat(m[1]) : 16;
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, size / 10);
  ctx.strokeStyle = '#000000';
  ctx.strokeText(text, x, y);
  ctx.fillText(text, x, y);
}

function dimScreen(alpha) {
  ctx.fillStyle = `rgba(0,0,0,${alpha})`;
  ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
}

/* ---------- 시작 ---------- */
const game = new Game();
loadSprites();
window.addEventListener('game-restart-requested', () => {
  if (game.state === 'over') game.tryRestart();
});
window.addEventListener('game-pause-requested', () => {
  game.pause();
  keysHeld[-1] = keysHeld[1] = false;
});
window.addEventListener('game-resume-requested', () => game.resume());
window.addEventListener('character-selection-opened', () => {
  game.state = 'title';
  game.paused = false;
  bgm.pause();
  keysHeld[-1] = keysHeld[1] = false;
});
window.addEventListener('character-selected', () => {
  applyDifficulty();
  applyCharacter();
  loadSprites();
  game.reset();
  game.state = 'title';
});

// 우클릭 컨텍스트 메뉴 차단
canvas.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('contextmenu', e => e.preventDefault());

canvas.addEventListener('pointerdown', e => {
  e.preventDefault();
  if (e.pointerType === 'mouse') {
    if (e.button === 0) game.onMouse(-1);     // 왼쪽 클릭 = 왼쪽 공격
    else if (e.button === 2) game.onMouse(1); // 오른쪽 클릭 = 오른쪽 공격
    return;
  }
  // 터치/펜: 화면 왼쪽 절반 = 왼쪽 공격, 오른쪽 절반 = 오른쪽 공격
  const rect = canvas.getBoundingClientRect();
  const rotated = document.body.classList.contains('screen-rotated');
  const leftHalf = rotated
    ? e.clientY - rect.top < rect.height / 2
    : e.clientX - rect.left < rect.width / 2;
  game.onMouse(leftHalf ? -1 : 1);
});

// 방향키 누름 상태 추적 (사정거리 강조용). 공격 입력과 별개로 동작한다.
const DIR_OF_KEY = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 };

window.addEventListener('keydown', e => {
  if (canvas.hidden || game.paused) return;
  if (document.querySelector('dialog[open]') || e.target.closest('input, button')) return;
  if (DIR_OF_KEY[e.code] !== undefined) keysHeld[DIR_OF_KEY[e.code]] = true;
  if (e.repeat) return;                       // 키를 누르고 있어도 연속 공격 방지
  switch (e.code) {
    case 'ArrowLeft':
    case 'KeyA':
      e.preventDefault();
      game.onKey(-1);
      break;
    case 'ArrowRight':
    case 'KeyD':
      e.preventDefault();
      game.onKey(1);
      break;
    case 'KeyR':
    case 'Space':
      e.preventDefault();
      game.onRestartKey();
      break;
    case CONFIG.ui.debugKey:
      game.debug = !game.debug;
      break;
  }
});

window.addEventListener('keyup', e => {
  if (DIR_OF_KEY[e.code] !== undefined) keysHeld[DIR_OF_KEY[e.code]] = false;
});
window.addEventListener('blur', () => { keysHeld[-1] = keysHeld[1] = false; });  // 창을 벗어나면 해제

// 메인 루프: dt 기반이라 프레임레이트와 무관하게 속도가 일정하다
let last = performance.now();
function loop(now) {
  const dt = Math.min((now - last) / 1000, CONFIG.maxDeltaSec);
  last = now;
  if (canvas.hidden) {
    requestAnimationFrame(loop);
    return;
  }
  game.update(dt);
  game.render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
