(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const $ = id => document.getElementById(id);
  const overlay = $('overlay'), title = $('overlayTitle'), message = $('overlayMessage');
  const startButton = $('startButton'), pauseButton = $('pauseButton');
  const restartButton = $('restartButton'), muteButton = $('muteButton');
  const scoreElement = $('score'), healthElement = $('health');
  const statusText = $('statusText'), statusDot = $('statusDot');
  const W = canvas.width, H = canvas.height;
  const keys = new Set();
  const player = { x: W / 2, y: H - 58, w: 36, h: 40, speed: 390, invulnerable: 0 };
  let state = 'ready', lastTime = 0, elapsed = 0, spawnTimer = 0, shotTimer = 0;
  let score = 0, health = 3, flash = 0, enemies = [], shots = [], particles = [];
  let muted = false, audio = null;
  let seed = 123456;
  function seededRandom() { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; }
  const stars = Array.from({ length: 115 }, () => ({ x: seededRandom() * W, y: seededRandom() * H, r: .6 + seededRandom() * 1.4, a: .2 + seededRandom() * .55, speed: 15 + seededRandom() * 65 }));

  function enableAudio() {
    if (muted) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      if (!audio) audio = new AudioContextClass();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
    } catch (_) { /* Audio is optional; game remains playable. */ }
  }
  function sound(type) {
    if (muted || !audio || audio.state !== 'running') return;
    try {
      const t = audio.currentTime, osc = audio.createOscillator(), gain = audio.createGain();
      osc.type = type === 'shoot' ? 'square' : 'sawtooth';
      const startHz = type === 'shoot' ? 850 : 210;
      const endHz = type === 'shoot' ? 330 : 48;
      const duration = type === 'shoot' ? .09 : .22;
      osc.frequency.setValueAtTime(startHz, t);
      osc.frequency.exponentialRampToValueAtTime(endHz, t + duration);
      gain.gain.setValueAtTime(type === 'shoot' ? .035 : .075, t);
      gain.gain.exponentialRampToValueAtTime(.001, t + duration);
      osc.connect(gain); gain.connect(audio.destination);
      osc.start(t); osc.stop(t + duration);
    } catch (_) { /* Unsupported audio does not interrupt gameplay. */ }
  }
  function updateHud() {
    scoreElement.textContent = String(score).padStart(4, '0');
    healthElement.textContent = Array.from({ length: 3 }, (_, i) => i < health ? '♥' : '♡').join(' ');
    healthElement.setAttribute('aria-label', `${health} of 3 health points`);
  }
  function setStatus(label, active) {
    statusText.textContent = label; statusDot.classList.toggle('active', active);
  }
  function reset() {
    player.x = W / 2; player.invulnerable = 0;
    enemies = []; shots = []; particles = []; elapsed = 0;
    score = 0; health = 3; flash = 0; spawnTimer = .7; shotTimer = 0;
    keys.clear(); lastTime = 0; updateHud();
  }
  function start() {
    enableAudio(); reset(); state = 'playing';
    overlay.classList.add('hidden'); pauseButton.disabled = false;
    pauseButton.textContent = 'PAUSE'; setStatus('PLAYING', true);
  }
  function pauseToggle() {
    if (state === 'playing') {
      state = 'paused'; keys.clear(); pauseButton.textContent = 'RESUME';
      title.textContent = 'Paused'; message.textContent = 'Take a breath. Press P or Resume to continue.';
      startButton.textContent = 'RESUME GAME'; overlay.classList.remove('hidden');
      setStatus('PAUSED', false);
    } else if (state === 'paused') {
      enableAudio(); state = 'playing'; lastTime = 0;
      overlay.classList.add('hidden'); pauseButton.textContent = 'PAUSE';
      setStatus('PLAYING', true);
    }
  }
  function gameOver() {
    state = 'over'; keys.clear(); pauseButton.disabled = true;
    title.textContent = 'Game Over'; message.textContent = `Final score: ${score}. The kittens won this round!`;
    startButton.textContent = 'PLAY AGAIN'; overlay.classList.remove('hidden');
    setStatus('GAME OVER', false);
  }
  function explode(x, y, color, count = 15) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, speed = 45 + Math.random() * 175;
      particles.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        life: .3 + Math.random() * .35, maxLife: .65, size: 2 + Math.random() * 3, color });
    }
  }
  function hitPlayer() {
    if (player.invulnerable > 0 || state !== 'playing') return;
    health--; player.invulnerable = 1.3; flash = .2;
    explode(player.x, player.y, '#61e6d7', 18); sound('explode'); updateHud();
    if (health <= 0) gameOver();
  }
  function drawBackground() {
    const gradient = ctx.createLinearGradient(0, 0, 0, H);
    gradient.addColorStop(0, '#081125'); gradient.addColorStop(1, '#0b1c32');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, W, H);
    for (const star of stars) {
      ctx.globalAlpha = star.a; ctx.fillStyle = '#c5e8ff'; ctx.beginPath();
      ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1; ctx.strokeStyle = '#16324a'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, H - 25); ctx.lineTo(W, H - 25); ctx.stroke();
  }
  function drawPlayer() {
    if (player.invulnerable > 0 && Math.floor(player.invulnerable * 12) % 2 === 0) return;
    ctx.save(); ctx.translate(player.x, player.y);
    ctx.shadowBlur = 17; ctx.shadowColor = '#4cebd8'; ctx.fillStyle = '#61e6d7';
    ctx.beginPath(); ctx.moveTo(0, -25); ctx.lineTo(19, 19); ctx.lineTo(7, 13);
    ctx.lineTo(0, 20); ctx.lineTo(-7, 13); ctx.lineTo(-19, 19); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0; ctx.fillStyle = '#163954';
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(6, 8); ctx.lineTo(-6, 8); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffbc72'; ctx.fillRect(-9, 18, 5, 10); ctx.fillRect(4, 18, 5, 10);
    ctx.restore();
  }
  function drawKitten(enemy) {
    ctx.save(); ctx.translate(enemy.x, enemy.y);
    ctx.shadowBlur = 10; ctx.shadowColor = '#fb6e8a';
    ctx.fillStyle = '#fa9ab1'; ctx.strokeStyle = '#b74670'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(-20, -8); ctx.lineTo(-22, -25); ctx.lineTo(-7, -18);
    ctx.quadraticCurveTo(0, -22, 7, -18); ctx.lineTo(22, -25); ctx.lineTo(20, -8);
    ctx.arc(0, 0, 22, -.4, Math.PI + .4, false); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0; ctx.fillStyle = '#fbd3de';
    ctx.beginPath(); ctx.moveTo(-18, -14); ctx.lineTo(-18, -20); ctx.lineTo(-11, -16); ctx.fill();
    ctx.beginPath(); ctx.moveTo(18, -14); ctx.lineTo(18, -20); ctx.lineTo(11, -16); ctx.fill();
    ctx.fillStyle = '#29203b';
    ctx.beginPath(); ctx.ellipse(-8, -3, 3, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(8, -3, 3, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#b74670'; ctx.beginPath(); ctx.moveTo(-4, 6); ctx.lineTo(4, 6); ctx.lineTo(0, 10); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#783e60'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(-4, 13); ctx.moveTo(0, 10); ctx.lineTo(4, 13);
    ctx.moveTo(-7, 9); ctx.lineTo(-25, 5); ctx.moveTo(-7, 13); ctx.lineTo(-25, 15);
    ctx.moveTo(7, 9); ctx.lineTo(25, 5); ctx.moveTo(7, 13); ctx.lineTo(25, 15); ctx.stroke();
    ctx.restore();
  }
  // Axis-aligned bounding boxes: a projectile and enemy, or enemy and player, overlap only if both axes overlap.
  function overlaps(a, b) {
    return Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;
  }
  function update(dt) {
    elapsed += dt; player.invulnerable = Math.max(0, player.invulnerable - dt);
    flash = Math.max(0, flash - dt);
    for (const star of stars) star.y = (star.y + star.speed * dt) % H;
    const left = keys.has('ArrowLeft') || keys.has('KeyA');
    const right = keys.has('ArrowRight') || keys.has('KeyD');
    player.x += ((right ? 1 : 0) - (left ? 1 : 0)) * player.speed * dt;
    player.x = Math.max(24, Math.min(W - 24, player.x));
    shotTimer -= dt;
    if (keys.has('Space') && shotTimer <= 0) {
      shots.push({ x: player.x, y: player.y - 28, w: 5, h: 19 });
      shotTimer = .22; sound('shoot');
    }
    // Difficulty reaches its cap after about 2 minutes.
    const difficulty = Math.min(1, elapsed / 120);
    const interval = 1.25 - .75 * difficulty;
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      enemies.push({ x: 30 + Math.random() * (W - 60), y: -28, w: 42, h: 43,
        speed: (72 + Math.random() * 38) * (1 + difficulty * 1.15) });
      spawnTimer += interval * (.8 + Math.random() * .4);
    }
    for (const shot of shots) shot.y -= 650 * dt;
    for (const enemy of enemies) enemy.y += enemy.speed * dt;
    for (let i = shots.length - 1; i >= 0; i--) {
      let hit = false;
      for (let j = enemies.length - 1; j >= 0; j--) {
        if (overlaps(shots[i], enemies[j])) {
          const enemy = enemies.splice(j, 1)[0];
          explode(enemy.x, enemy.y, '#ff9cb3'); sound('explode');
          score += 10; updateHud(); hit = true; break;
        }
      }
      if (hit || shots[i].y < -20) shots.splice(i, 1);
    }
    // An enemy touching the ship is removed immediately; invulnerability prevents repeat damage.
    for (let i = enemies.length - 1; i >= 0; i--) {
      if (overlaps(enemies[i], player)) {
        const enemy = enemies.splice(i, 1)[0];
        explode(enemy.x, enemy.y, '#ff9cb3', 10);
        hitPlayer();
      }
    }
    enemies = enemies.filter(enemy => enemy.y < H + 30);
    for (const particle of particles) {
      particle.x += particle.vx * dt; particle.y += particle.vy * dt;
      particle.life -= dt; particle.vx *= Math.max(0, 1 - dt * 2);
      particle.vy *= Math.max(0, 1 - dt * 2);
    }
    particles = particles.filter(particle => particle.life > 0);
  }
  function render() {
    drawBackground();
    for (const shot of shots) {
      ctx.fillStyle = '#b6fff2'; ctx.shadowBlur = 12; ctx.shadowColor = '#65fbe2';
      ctx.fillRect(shot.x - shot.w / 2, shot.y - shot.h / 2, shot.w, shot.h);
    }
    ctx.shadowBlur = 0;
    for (const enemy of enemies) drawKitten(enemy);
    for (const particle of particles) {
      ctx.globalAlpha = Math.min(1, particle.life / .3); ctx.fillStyle = particle.color;
      ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
    }
    ctx.globalAlpha = 1; drawPlayer();
    if (flash > 0) { ctx.fillStyle = `rgba(255, 70, 100, ${flash * .8})`; ctx.fillRect(0, 0, W, H); }
  }
  function frame(time) {
    const dt = lastTime ? Math.min((time - lastTime) / 1000, .05) : 0;
    lastTime = time;
    if (state === 'playing') update(dt);
    render(); requestAnimationFrame(frame);
  }
  const handled = new Set(['ArrowLeft', 'ArrowRight', 'Space', 'KeyA', 'KeyD', 'KeyP', 'KeyR']);
  window.addEventListener('keydown', event => {
    if (handled.has(event.code) && (state === 'playing' || state === 'paused')) event.preventDefault();
    if (event.repeat && (event.code === 'KeyP' || event.code === 'KeyR')) return;
    if (event.code === 'KeyR') { start(); return; }
    if (event.code === 'KeyP') { pauseToggle(); return; }
    if (state === 'playing') keys.add(event.code);
  });
  window.addEventListener('keyup', event => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());
  startButton.addEventListener('click', () => state === 'paused' ? pauseToggle() : start());
  pauseButton.addEventListener('click', pauseToggle);
  restartButton.addEventListener('click', start);
  muteButton.addEventListener('click', () => {
    muted = !muted; muteButton.textContent = muted ? 'SOUND OFF' : 'SOUND ON';
    muteButton.setAttribute('aria-pressed', String(muted));
    if (!muted) enableAudio();
  });
  reset(); setStatus('READY', false); requestAnimationFrame(frame);
})();
