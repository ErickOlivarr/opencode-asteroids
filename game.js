'use strict';

const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
const W = 800;
const H = 600;

// ── Input ─────────────────────────────────────────────────────────────────────
const keys = {};
const justPressed = {};

window.addEventListener('keydown', e => {
  justPressed[e.code] = !keys[e.code];
  keys[e.code] = true;
  if (['Space', 'Enter', 'KeyM', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code))
    e.preventDefault();
});
window.addEventListener('keyup', e => { keys[e.code] = false; });

function pressed(code) {
  const val = justPressed[code];
  justPressed[code] = false;
  return val;
}

// ── Utils ─────────────────────────────────────────────────────────────────────
const wrap  = (v, max) => ((v % max) + max) % max;
const dist  = (a, b)   => Math.hypot(a.x - b.x, a.y - b.y);
const rand  = (min, max) => min + Math.random() * (max - min);
const randInt = (min, max) => Math.floor(rand(min, max + 1));

// ── Skins de la nave ──────────────────────────────────────────────────────────
// Cada skin define color del trazado, color de la llama, color de la bala y
// el polígono en coordenadas locales (sin rotar); la nariz apunta a +X.
// `flameAnchor` es el punto donde nace la llama del propulsor.
const SKINS = [
  {
    id: 'classic', name: 'Clásica',
    color: '#fff',
    flameColor: 'rgba(255,130,0,0.85)',
    bulletColor: '#fff',
    poly: [[20, 0], [-12, -9], [-7, 0], [-12, 9]],
    flameAnchor: [-8, 0],
    scale: 1,
    scoreMultiplier: 1,
  },
  {
    id: 'fighter', name: 'Fighter',
    color: '#5ad7ff',
    flameColor: 'rgba(120,200,255,0.85)',
    bulletColor: '#5ad7ff',
    poly: [[22, 0], [-10, -7], [-14, -3], [-6, 0], [-14, 3], [-10, 7]],
    flameAnchor: [-14, 0],
    scale: 1,
    scoreMultiplier: 1,
  },
  {
    id: 'cruiser', name: 'Cruiser',
    color: '#b48bff',
    flameColor: 'rgba(220,150,255,0.85)',
    bulletColor: '#d6b3ff',
    poly: [[18, 0], [6, -8], [-12, -14], [-14, -4], [-8, 0], [-14, 4], [-12, 14], [6, 8]],
    flameAnchor: [-10, 0],
    scale: 1,
    scoreMultiplier: 1,
  },
  {
    id: 'titan', name: 'Titán Morado',
    color: '#b026ff',
    flameColor: 'rgba(220,120,255,0.85)',
    bulletColor: '#d44fff',
    // Polígono 2x más grande que la nave clásica
    poly: [[40, 0], [-24, -18], [-14, 0], [-24, 18]],
    flameAnchor: [-16, 0],
    scale: 2,
    scoreMultiplier: 2,
  },
];

const SKIN_KEY = 'asteroids.skin';
let currentSkin = 0;
{
  const saved = parseInt(localStorage.getItem(SKIN_KEY), 10);
  if (Number.isInteger(saved) && saved >= 0 && saved < SKINS.length) currentSkin = saved;
}
function selectSkin(i) {
  currentSkin = wrap(i, SKINS.length);
  localStorage.setItem(SKIN_KEY, String(currentSkin));
}

// ── Bullet ────────────────────────────────────────────────────────────────────
class Bullet {
  constructor(x, y, angle, color) {
    this.x = x;
    this.y = y;
    const SPEED = 520;
    this.vx = Math.cos(angle) * SPEED;
    this.vy = Math.sin(angle) * SPEED;
    this.ttl  = 1.1;
    this.radius = 2;
    this.color = color || '#fff';
    this.dead = false;
  }

  update(dt) {
    this.x = wrap(this.x + this.vx * dt, W);
    this.y = wrap(this.y + this.vy * dt, H);
    this.ttl -= dt;
    if (this.ttl <= 0) this.dead = true;
  }

  draw() {
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ── Power-up ──────────────────────────────────────────────────────────────────
const POWERUP_RADIUS    = 14;
const POWERUP_DURATION  = 5;          // segundos
const SPEED_THRUST_BOOST = 260;       // aceleración extra aplicada mientras el efecto está activo
const MAX_POWERUPS      = 3;          // cap de power-ups simultáneos en pantalla
// Probabilidad de drop por tamaño de asteroide (0=sin drop, 1=pequeño, 2=mediano, 3=grande)
const DROP_BY_SIZE      = [0, 0.06, 0.10, 0.18];

const POWERUP_COLORS = {
  velocidad: '#ffdd44',
  triple:    '#44ddff',
  escudo:    '#ff66cc',
};
const TRIPLE_OFFSET     = 8;                         // separación perpendicular entre balas (px)

// ── Escudo ────────────────────────────────────────────────────────────────────
const SHIELD_DURATION  = 6;           // segundos activo al recoger el power-up
const SHIELD_RADIUS_OFFSET = 18;      // radio del escudo = ship.radius + offset

class PowerUp {
  constructor(x, y, type = 'velocidad') {
    this.x = x;
    this.y = y;
    this.type   = type;
    this.radius = POWERUP_RADIUS;
    this.rot    = 0;
    this.dead   = false;
    this.bob    = rand(0, Math.PI * 2); // desfase de parpadeo decorativo
  }

  update(dt) {
    this.rot += 1.8 * dt;
    this.bob += dt;
  }

  draw() {
    const color = POWERUP_COLORS[this.type] || POWERUP_COLORS.velocidad;

    ctx.save();
    ctx.translate(this.x, this.y);

    // Halo pulsante
    const pulse = 0.5 + 0.5 * Math.sin(this.bob * 4);
    ctx.globalAlpha = 0.20 + 0.15 * pulse;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, this.radius + 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Cuerpo: hexágono
    ctx.rotate(this.rot);
    ctx.strokeStyle = color;
    ctx.lineWidth   = 2;
    ctx.lineJoin    = 'round';
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const px = Math.cos(a) * this.radius;
      const py = Math.sin(a) * this.radius;
      if (i === 0) ctx.moveTo(px, py);
      else         ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();

    // Icono centrado (des-rotado para que se vea derecho)
    ctx.rotate(-this.rot);
    ctx.strokeStyle = color;
    ctx.lineWidth   = 1.8;

    if (this.type === 'triple') {
      // Tres disparos paralelos: líneas verticales centradas
      ctx.beginPath();
      ctx.moveTo(-6, -6); ctx.lineTo(-6,  6);
      ctx.moveTo( 0, -6); ctx.lineTo( 0,  6);
      ctx.moveTo( 6, -6); ctx.lineTo( 6,  6);
      ctx.stroke();
      // Puntas de flecha
      ctx.beginPath();
      ctx.moveTo(-6, -6); ctx.lineTo(-8, -3);
      ctx.moveTo(-6, -6); ctx.lineTo(-4, -3);
      ctx.moveTo( 0, -6); ctx.lineTo(-2, -3);
      ctx.moveTo( 0, -6); ctx.lineTo( 2, -3);
      ctx.moveTo( 6, -6); ctx.lineTo( 4, -3);
      ctx.moveTo( 6, -6); ctx.lineTo( 8, -3);
      ctx.stroke();
    } else if (this.type === 'escudo') {
      // "S" de escudo: trazo en forma de S
      ctx.beginPath();
      ctx.moveTo(-5,  5);
      ctx.lineTo( 5,  5);
      ctx.lineTo(-5,  0);
      ctx.lineTo( 5,  0);
      ctx.lineTo(-5, -5);
      ctx.stroke();
    } else {
      // Icono "V" de velocidad (default)
      ctx.beginPath();
      ctx.moveTo(-6, -4);
      ctx.lineTo( 0,  5);
      ctx.lineTo( 6, -4);
      ctx.stroke();
    }

    ctx.restore();
  }
}

// ── Asteroid ──────────────────────────────────────────────────────────────────
const RADII  = [0, 16, 30, 50];   // por tamaño 1, 2, 3
const SPEEDS = [0, 85, 55, 32];   // velocidad base por tamaño
const POINTS = [0, 100, 50, 20];  // puntos por tamaño

// ── Estrella fugaz ────────────────────────────────────────────────────────────
const SHOOTING_STAR_SPEED  = 210;   // ~2.5x el asteroide pequeño
const SHOOTING_STAR_TTL    = 6;     // segundos de vida
const SHOOTING_STAR_POINTS = 250;   // recompensa por destruir la
const SHOOTING_STAR_RADIUS = 14;
const STAR_MIN_DELAY = 10;          // intervalo de spawn (s)
const STAR_MAX_DELAY = 16;

class Asteroid {
  constructor(x, y, size = 3) {
    this.x    = x;
    this.y    = y;
    this.size = size;
    this.radius = RADII[size];
    this.dead = false;

    const angle = rand(0, Math.PI * 2);
    const speed = SPEEDS[size] + rand(-15, 15);
    this.vx = Math.cos(angle) * speed;
    this.vy = Math.sin(angle) * speed;
    this.rotSpeed = rand(-1.2, 1.2);
    this.rot = rand(0, Math.PI * 2);

    // Polígono irregular
    const n = randInt(8, 13);
    this.verts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = this.radius * rand(0.6, 1.0);
      this.verts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
  }

  update(dt) {
    this.x   = wrap(this.x + this.vx * dt, W);
    this.y   = wrap(this.y + this.vy * dt, H);
    this.rot += this.rotSpeed * dt;
  }

  split() {
    if (this.size <= 1) return [];
    return [
      new Asteroid(this.x, this.y, this.size - 1),
      new Asteroid(this.x, this.y, this.size - 1),
    ];
  }

  draw() {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.rot);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth   = 1.5;
    ctx.lineJoin    = 'round';
    ctx.beginPath();
    ctx.moveTo(this.verts[0][0], this.verts[0][1]);
    for (let i = 1; i < this.verts.length; i++)
      ctx.lineTo(this.verts[i][0], this.verts[i][1]);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
}

// ── Estrella fugaz ────────────────────────────────────────────────────────────
class ShootingStar {
  constructor(x, y) {
    this.x      = x;
    this.y      = y;
    this.radius = SHOOTING_STAR_RADIUS;
    this.ttl    = SHOOTING_STAR_TTL;
    this.life   = SHOOTING_STAR_TTL;
    this.dead   = false;

    const angle = rand(0, Math.PI * 2);
    this.vx = Math.cos(angle) * SHOOTING_STAR_SPEED;
    this.vy = Math.sin(angle) * SHOOTING_STAR_SPEED;

    this.rotSpeed = rand(-3.0, 3.0);
    this.rot      = rand(0, Math.PI * 2);

    // Estela: posiciones recientes para trazar la cola
    this.trail = [];
    const TRAIL_MAX = 14;
    this._trailMax = TRAIL_MAX;

    // Polígono irregular (estilizado como asteroide pequeño)
    const n = randInt(7, 10);
    this.verts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = this.radius * rand(0.7, 1.0);
      this.verts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
  }

  update(dt) {
    this.x = wrap(this.x + this.vx * dt, W);
    this.y = wrap(this.y + this.vy * dt, H);
    this.rot += this.rotSpeed * dt;

    // Estela: registrar posición actual (snapshots, no referencias)
    this.trail.push([this.x, this.y]);
    if (this.trail.length > this._trailMax) this.trail.shift();

    this.ttl -= dt;
    if (this.ttl <= 0) this.dead = true;
  }

  draw() {
    // Estela: conectar puntos recientes con alpha decreciente
    if (this.trail.length > 1) {
      for (let i = 1; i < this.trail.length; i++) {
        const a = (i / this.trail.length) * 0.5;
        ctx.strokeStyle = `rgba(255,210,138,${a.toFixed(2)})`;
        ctx.lineWidth = (i / this.trail.length) * 3;
        ctx.beginPath();
        ctx.moveTo(this.trail[i - 1][0], this.trail[i - 1][1]);
        ctx.lineTo(this.trail[i][0],     this.trail[i][1]);
        ctx.stroke();
      }
    }

    // Parpadeo en el último segundo de vida
    if (this.ttl < 1 && Math.floor(this.ttl * 10) % 2 === 0) return;

    ctx.save();
    ctx.translate(this.x, this.y);

    // Halo pulsante
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.012);
    ctx.globalAlpha = 0.25 + 0.20 * pulse;
    ctx.fillStyle = '#ffd28a';
    ctx.beginPath();
    ctx.arc(0, 0, this.radius + 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Cuerpo
    ctx.rotate(this.rot);
    ctx.strokeStyle = '#ffd28a';
    ctx.fillStyle   = 'rgba(255,210,138,0.25)';
    ctx.lineWidth   = 1.5;
    ctx.lineJoin    = 'round';
    ctx.beginPath();
    ctx.moveTo(this.verts[0][0], this.verts[0][1]);
    for (let i = 1; i < this.verts.length; i++)
      ctx.lineTo(this.verts[i][0], this.verts[i][1]);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }
}

// ── Ship ──────────────────────────────────────────────────────────────────────
class Ship {
  constructor() { this.reset(); }

  reset() {
    this.x      = W / 2;
    this.y      = H / 2;
    this.angle  = -Math.PI / 2;
    this.vx     = 0;
    this.vy     = 0;
    this.radius = 12 * (SKINS[currentSkin].scale || 1);
    this.thrusting     = false;
    this.invincible    = 3;
    this.shootCooldown = 0;
    this.speedTimer    = 0;   // segundos restantes del power-up de velocidad
    this.tripleTimer   = 0;   // segundos restantes del power-up de triple shot
    this.shieldTimer   = 0;   // segundos restantes del power-up de escudo
    this.dead          = false;
  }

  update(dt) {
    if (this.dead) return;
    if (this.invincible    > 0) this.invincible    -= dt;
    if (this.shootCooldown > 0) this.shootCooldown -= dt;
    if (this.speedTimer    > 0) this.speedTimer    -= dt;
    if (this.tripleTimer   > 0) this.tripleTimer   -= dt;
    if (this.shieldTimer   > 0) this.shieldTimer   -= dt;

    const ROT   = 3.5;   // rad/s
    const THRUST = 260;  // px/s²
    const DRAG   = 0.987;

    if (keys['ArrowLeft'])  this.angle -= ROT * dt;
    if (keys['ArrowRight']) this.angle += ROT * dt;

    // Aceleración extra cuando el power-up de velocidad está activo
    const thrust = THRUST + (this.speedTimer > 0 ? SPEED_THRUST_BOOST : 0);

    this.thrusting = !!keys['ArrowUp'];
    if (this.thrusting) {
      this.vx += Math.cos(this.angle) * thrust * dt;
      this.vy += Math.sin(this.angle) * thrust * dt;
    }

    this.vx *= DRAG;
    this.vy *= DRAG;
    this.x = wrap(this.x + this.vx * dt, W);
    this.y = wrap(this.y + this.vy * dt, H);

    // Colisión con power-ups sueltos
    for (const p of powerups) {
      if (!p.dead && dist(this, p) < this.radius + p.radius) {
        p.dead = true;
        this.collectPowerUp(p);
      }
    }
    powerups = powerups.filter(p => !p.dead);
  }

  collectSpeedPowerUp() {
    this.speedTimer = POWERUP_DURATION; // asigna => reinicia (no acumula)
  }

  collectTriplePowerUp() {
    this.tripleTimer = POWERUP_DURATION; // asigna => reinicia (no acumula)
  }

  collectShieldPowerUp() {
    this.shieldTimer = SHIELD_DURATION; // asigna => reinicia (no acumula)
  }

  collectPowerUp(p) {
    if (p.type === 'triple')   this.collectTriplePowerUp();
    else if (p.type === 'escudo') this.collectShieldPowerUp();
    else                       this.collectSpeedPowerUp();
  }

  tryShoot() {
    if (this.shootCooldown > 0 || this.dead) return [];
    this.shootCooldown = 0.2;
    const NOSE = 21 * (SKINS[currentSkin].scale || 1);
    const ox = this.x + Math.cos(this.angle) * NOSE;
    const oy = this.y + Math.sin(this.angle) * NOSE;
    const bcolor = SKINS[currentSkin].bulletColor;

    if (this.tripleTimer > 0) {
      // Tres balas paralelas: misma dirección, offset perpendicular.
      const px = -Math.sin(this.angle); // vector perpendicular unitario
      const py =  Math.cos(this.angle);
      return [
        new Bullet(ox - px * TRIPLE_OFFSET, oy - py * TRIPLE_OFFSET, this.angle, bcolor),
        new Bullet(ox,                      oy,                      this.angle, bcolor),
        new Bullet(ox + px * TRIPLE_OFFSET, oy + py * TRIPLE_OFFSET, this.angle, bcolor),
      ];
    }

    return [new Bullet(ox, oy, this.angle, bcolor)];
  }

  draw() {
    if (this.dead) return;
    // Parpadeo durante invencibilidad de reaparición
    if (this.invincible > 0 && Math.floor(this.invincible * 8) % 2 === 0) return;

    ctx.save();
    ctx.translate(this.x, this.y);

    // Aura del power-up de velocidad
    if (this.speedTimer > 0) {
      const alpha = 0.30 + 0.25 * Math.sin(performance.now() * 0.012);
      ctx.strokeStyle = `rgba(255,221,68,${alpha.toFixed(2)})`;
      ctx.lineWidth   = 2;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius + 10 + 3 * Math.sin(performance.now() * 0.008), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Aura del power-up de triple shot
    if (this.tripleTimer > 0) {
      const alpha = 0.30 + 0.25 * Math.sin(performance.now() * 0.014);
      ctx.strokeStyle = `rgba(68,221,255,${alpha.toFixed(2)})`;
      ctx.lineWidth   = 2;
      ctx.beginPath();
      ctx.arc(0, 0, this.radius + 16 + 3 * Math.sin(performance.now() * 0.009 + 1), 0, Math.PI * 2);
      ctx.stroke();
    }

    // Escudo: anillo magenta parpadeante
    if (this.shieldTimer > 0) {
      const alpha = 0.35 + 0.25 * Math.sin(performance.now() * 0.010);
      const r = this.radius + SHIELD_RADIUS_OFFSET;
      ctx.strokeStyle = `rgba(255,102,204,${alpha.toFixed(2)})`;
      ctx.lineWidth   = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();

      // Relleno tenue
      ctx.globalAlpha = 0.07 + 0.05 * Math.sin(performance.now() * 0.010);
      ctx.fillStyle   = POWERUP_COLORS.escudo;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    ctx.rotate(this.angle);
    const skin = SKINS[currentSkin];
    ctx.strokeStyle = skin.color;
    ctx.lineWidth   = 1.5;
    ctx.lineJoin    = 'round';

    // Silueta definida por la skin
    ctx.beginPath();
    ctx.moveTo(skin.poly[0][0], skin.poly[0][1]);
    for (let i = 1; i < skin.poly.length; i++)
      ctx.lineTo(skin.poly[i][0], skin.poly[i][1]);
    ctx.closePath();
    ctx.stroke();

    // Llama del propulsor
    if (this.thrusting && Math.random() > 0.35) {
      const ax = skin.flameAnchor[0];
      const ay = skin.flameAnchor[1];
      ctx.beginPath();
      ctx.moveTo(ax, ay - 4);
      ctx.lineTo(ax - rand(6, 14), ay);
      ctx.lineTo(ax, ay + 4);
      ctx.strokeStyle = skin.flameColor;
      ctx.stroke();
    }

    ctx.restore();
  }
}

// ── Partículas (explosión) ────────────────────────────────────────────────────
class Particle {
  constructor(x, y) {
    this.x  = x;
    this.y  = y;
    const angle = rand(0, Math.PI * 2);
    const speed = rand(30, 130);
    this.vx   = Math.cos(angle) * speed;
    this.vy   = Math.sin(angle) * speed;
    this.life = rand(0.4, 1.1);
    this.ttl  = this.life;
    this.dead = false;
  }

  update(dt) {
    this.x  += this.vx * dt;
    this.y  += this.vy * dt;
    this.ttl -= dt;
    if (this.ttl <= 0) this.dead = true;
  }

  draw() {
    const alpha = this.ttl / this.life;
    ctx.strokeStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(this.x, this.y);
    ctx.lineTo(this.x - this.vx * 0.05, this.y - this.vy * 0.05);
    ctx.stroke();
  }
}

// ── Estado del juego ──────────────────────────────────────────────────────────
let ship, bullets, asteroids, particles, powerups;
let shootingStar, starTimer;
let score, lives, level;
let state;      // 'menu' | 'playing' | 'dead' | 'gameover'
let deadTimer;
let menuPhase = 0; // ángulo de giro del preview en el menú

function spawnAsteroids(count) {
  const SAFE_DIST = 130;
  for (let i = 0; i < count; i++) {
    let x, y;
    do {
      x = rand(0, W);
      y = rand(0, H);
    } while (Math.hypot(x - W / 2, y - H / 2) < SAFE_DIST);
    asteroids.push(new Asteroid(x, y, 3));
  }
}

function initGame() {
  ship          = new Ship();
  bullets   = [];
  asteroids = [];
  particles = [];
  powerups  = [];
  shootingStar = null;
  starTimer    = rand(STAR_MIN_DELAY, STAR_MAX_DELAY);
  score  = 0;
  lives  = 3;
  level  = 1;
  state  = 'playing';
  spawnAsteroids(4);
}

// Menú de selección de skin: estado ligero, sin entidades de juego activas.
function enterMenu() {
  ship          = null;
  bullets   = [];
  asteroids = [];
  particles = [];
  powerups  = [];
  shootingStar = null;
  state     = 'menu';
  menuPhase  = 0; // ángulo de giro del preview, reinicia cada vez que se abre
}

function nextLevel() {
  level++;
  bullets   = [];
  particles = [];
  powerups  = [];
  shootingStar = null;
  starTimer    = rand(STAR_MIN_DELAY, STAR_MAX_DELAY);
  ship.reset();
  spawnAsteroids(3 + level);
}

function spawnShootingStar() {
  const SAFE_DIST = 130;
  let x, y;
  do {
    x = rand(0, W);
    y = rand(0, H);
  } while (Math.hypot(x - ship.x, y - ship.y) < SAFE_DIST);
  shootingStar = new ShootingStar(x, y);
}

function explode(x, y, count = 8) {
  for (let i = 0; i < count; i++) particles.push(new Particle(x, y));
}

function killShip() {
  explode(ship.x, ship.y, 14);
  ship.dead = true;
  lives--;
  if (lives <= 0) {
    state = 'gameover';
  } else {
    state     = 'dead';
    deadTimer = 2;
  }
}

// Rebota `body` alejándolo de `ship` a lo largo de la normal, invirtiendo la
// componente normal de su velocidad. Usado por el escudo (deflect).
function deflectBody(body, ship, separationDist) {
  let nx = body.x - ship.x;
  let ny = body.y - ship.y;
  let len = Math.hypot(nx, ny);
  if (len === 0) { nx = 1; ny = 0; len = 1; }
  nx /= len; ny /= len;
  body.x = ship.x + nx * separationDist;
  body.y = ship.y + ny * separationDist;
  const vn = body.vx * nx + body.vy * ny;
  body.vx -= 2 * vn * nx;
  body.vy -= 2 * vn * ny;
}

// ── Update ────────────────────────────────────────────────────────────────────
function update(dt) {
  if (state === 'menu') {
    if (pressed('ArrowLeft'))  selectSkin(currentSkin - 1);
    if (pressed('ArrowRight')) selectSkin(currentSkin + 1);
    if (pressed('Space') || pressed('Enter')) initGame();
    particles.forEach(p => p.update(dt));
    particles = particles.filter(p => !p.dead);
    return;
  }

  if (state === 'gameover') {
    if (pressed('Space')) initGame();
    if (pressed('KeyM'))  enterMenu();
    particles.forEach(p => p.update(dt));
    particles = particles.filter(p => !p.dead);
    return;
  }

  if (state === 'dead') {
    deadTimer -= dt;
    particles.forEach(p => p.update(dt));
    particles = particles.filter(p => !p.dead);
    asteroids.forEach(a => a.update(dt));
    if (shootingStar) {
      shootingStar.update(dt);
      if (shootingStar.dead) shootingStar = null;
    }
    if (deadTimer <= 0) { state = 'playing'; ship.reset(); }
    return;
  }

  // Disparar
  if (pressed('Space')) {
    bullets.push(...ship.tryShoot());
  }

  ship.update(dt);
  bullets.forEach(b => b.update(dt));
  asteroids.forEach(a => a.update(dt));
  particles.forEach(p => p.update(dt));
  powerups.forEach(p => p.update(dt));

  // Estrella fugaz: spawn por timer + update
  if (!shootingStar) {
    starTimer -= dt;
    if (starTimer <= 0) {
      spawnShootingStar();
      starTimer = rand(STAR_MIN_DELAY, STAR_MAX_DELAY);
    }
  } else {
    shootingStar.update(dt);
    if (shootingStar.dead) shootingStar = null;
  }

  bullets   = bullets.filter(b => !b.dead);
  particles = particles.filter(p => !p.dead);

  // Bala vs asteroide
  const newAsteroids = [];
  for (const b of bullets) {
    for (const a of asteroids) {
      if (!a.dead && !b.dead && dist(b, a) < a.radius) {
        b.dead = true;
        a.dead = true;
        score += POINTS[a.size] * (SKINS[currentSkin].scoreMultiplier || 1);
        explode(a.x, a.y, a.size * 5);
        newAsteroids.push(...a.split());

        // Posible drop de power-up (cap + probabilidad por tamaño). Tipo sorteado 50/50.
        if (powerups.length < MAX_POWERUPS && Math.random() < DROP_BY_SIZE[a.size]) {
          const type = Math.random() < 0.5 ? 'velocidad' : 'escudo';
          powerups.push(new PowerUp(a.x, a.y, type));
        }
      }
    }
  }
  asteroids = asteroids.filter(a => !a.dead).concat(newAsteroids);
  bullets   = bullets.filter(b => !b.dead);

  // Bala vs estrella fugaz
  if (shootingStar && !shootingStar.dead) {
    for (const b of bullets) {
      if (!b.dead && dist(b, shootingStar) < shootingStar.radius) {
        b.dead = true;
        shootingStar.dead = true;
        score += SHOOTING_STAR_POINTS * (SKINS[currentSkin].scoreMultiplier || 1);
        explode(shootingStar.x, shootingStar.y, 12);
        // Drop garantizado de triple shot (exclusivo de la estrella fugaz)
        if (powerups.length < MAX_POWERUPS)
          powerups.push(new PowerUp(shootingStar.x, shootingStar.y, 'triple'));
        break;
      }
    }
    if (shootingStar && shootingStar.dead) shootingStar = null;
  }

  // Nave vs asteroide o estrella fugaz
  if (ship.invincible <= 0) {
    const shielded = ship.shieldTimer > 0;

    for (const a of asteroids) {
      const hitR = shielded
        ? ship.radius + SHIELD_RADIUS_OFFSET + a.radius
        : ship.radius + a.radius * 0.82;
      if (dist(ship, a) < hitR) {
        if (shielded) {
          deflectBody(a, ship, ship.radius + SHIELD_RADIUS_OFFSET + a.radius + 0.5);
        } else {
          killShip();
          break;
        }
      }
    }

    if (!ship.dead && shootingStar && !shootingStar.dead) {
      const hitR = shielded
        ? ship.radius + SHIELD_RADIUS_OFFSET + shootingStar.radius
        : ship.radius + shootingStar.radius * 0.82;
      if (dist(ship, shootingStar) < hitR) {
        if (shielded) {
          deflectBody(shootingStar, ship, ship.radius + SHIELD_RADIUS_OFFSET + shootingStar.radius + 0.5);
        } else {
          killShip();
        }
      }
    }
  }

  // Nivel completado
  if (asteroids.length === 0) nextLevel();
}

// ── Draw ──────────────────────────────────────────────────────────────────────
function drawLifeIcon(x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-Math.PI / 2);
  const skin = SKINS[currentSkin];
  ctx.strokeStyle = skin.color;
  ctx.lineWidth   = 1.2;
  ctx.lineJoin    = 'round';
  const s = 0.5 / (skin.scale || 1);
  ctx.beginPath();
  ctx.moveTo(skin.poly[0][0] * s, skin.poly[0][1] * s);
  for (let i = 1; i < skin.poly.length; i++)
    ctx.lineTo(skin.poly[i][0] * s, skin.poly[i][1] * s);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function drawHUD() {
  ctx.fillStyle = '#fff';
  ctx.font = '15px monospace';

  ctx.textAlign = 'left';
  ctx.fillText(`SCORE  ${score}`, 14, 26);

  ctx.textAlign = 'center';
  ctx.fillText(`NIVEL ${level}`, W / 2, 26);

  for (let i = 0; i < lives; i++)
    drawLifeIcon(W - 16 - i * 22, 18);

  // Barras de power-ups: apilado dinámico de hasta 3 barras
  const BAR_W = 120;
  const BAR_H = 8;
  const bx = W / 2 - BAR_W / 2;
  const BAR_GAP = 24; // paso vertical entre barras (barra + etiqueta)
  let barsShown = 0;

  if (ship.speedTimer > 0) {
    const by = 40 + barsShown * BAR_GAP;
    const fill = (ship.speedTimer / POWERUP_DURATION) * BAR_W;
    ctx.fillStyle   = 'rgba(255,221,68,0.20)';
    ctx.fillRect(bx, by, BAR_W, BAR_H);
    ctx.fillStyle   = POWERUP_COLORS.velocidad;
    ctx.fillRect(bx, by, Math.max(0, fill), BAR_H);
    ctx.font        = '11px monospace';
    ctx.textAlign   = 'center';
    ctx.fillStyle   = POWERUP_COLORS.velocidad;
    ctx.fillText('VELOCIDAD', W / 2, by + BAR_H + 12);
    barsShown++;
  }

  if (ship.tripleTimer > 0) {
    const by = 40 + barsShown * BAR_GAP;
    const fill = (ship.tripleTimer / POWERUP_DURATION) * BAR_W;
    ctx.fillStyle   = 'rgba(68,221,255,0.20)';
    ctx.fillRect(bx, by, BAR_W, BAR_H);
    ctx.fillStyle   = POWERUP_COLORS.triple;
    ctx.fillRect(bx, by, Math.max(0, fill), BAR_H);
    ctx.font        = '11px monospace';
    ctx.textAlign   = 'center';
    ctx.fillStyle   = POWERUP_COLORS.triple;
    ctx.fillText('TRIPLE', W / 2, by + BAR_H + 12);
    barsShown++;
  }

  if (ship.shieldTimer > 0) {
    const by = 40 + barsShown * BAR_GAP;
    const fill = (ship.shieldTimer / SHIELD_DURATION) * BAR_W;
    ctx.fillStyle   = 'rgba(255,102,204,0.20)';
    ctx.fillRect(bx, by, BAR_W, BAR_H);
    ctx.fillStyle   = POWERUP_COLORS.escudo;
    ctx.fillRect(bx, by, Math.max(0, fill), BAR_H);
    ctx.font        = '11px monospace';
    ctx.textAlign   = 'center';
    ctx.fillStyle   = POWERUP_COLORS.escudo;
    ctx.fillText('ESCUDO', W / 2, by + BAR_H + 12);
    barsShown++;
  }

  // Indicador de estrella fugaz activa
  if (shootingStar && !shootingStar.dead) {
    const remaining = Math.max(0, shootingStar.ttl);
    ctx.font      = '13px monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd28a';
    ctx.fillText(`★ ESTRELLA FUGAZ  ${remaining.toFixed(1)}s`, 14, H - 16);
  }

}

function drawOverlay(title, sub) {
  ctx.textAlign   = 'center';
  ctx.fillStyle   = '#fff';
  ctx.font        = 'bold 46px monospace';
  ctx.fillText(title, W / 2, H / 2 - 18);
  ctx.font        = '18px monospace';
  ctx.fillStyle   = 'rgba(255,255,255,0.65)';
  ctx.fillText(sub, W / 2, H / 2 + 22);
}

function drawShipPreview(cx, cy, scale, angle) {
  const skin = SKINS[currentSkin];
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.strokeStyle = skin.color;
  ctx.lineWidth  = 1.5;
  ctx.lineJoin   = 'round';
  ctx.beginPath();
  ctx.moveTo(skin.poly[0][0] * scale, skin.poly[0][1] * scale);
  for (let i = 1; i < skin.poly.length; i++)
    ctx.lineTo(skin.poly[i][0] * scale, skin.poly[i][1] * scale);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

function drawMenu() {
  const skin = SKINS[currentSkin];

  // Título
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font      = 'bold 40px monospace';
  ctx.fillText('SELECCIONA TU NAVE', W / 2, 90);

  // Lista de skins
  const listY = 150;
  ctx.font = '18px monospace';
  for (let i = 0; i < SKINS.length; i++) {
    const sel = i === currentSkin;
    ctx.fillStyle    = sel ? skin.color : 'rgba(255,255,255,0.4)';
    ctx.textAlign    = 'center';
    ctx.fillText(sel ? `▶ ${SKINS[i].name} ◀` : SKINS[i].name, W / 2, listY + i * 30);
  }

  // Preview de la nave seleccionada, girando lentamente
  menuPhase += 0.015;
  drawShipPreview(W / 2, H / 2 + 30, 2.2 / (skin.scale || 1), menuPhase);

  // Detalle de la skin activa
  ctx.textAlign   = 'center';
  ctx.fillStyle   = 'rgba(255,255,255,0.7)';
  ctx.font        = '13px monospace';
  ctx.fillText(`COLOR: ${skin.color}   BALA: ${skin.bulletColor}   X${skin.scoreMultiplier || 1} PUNTOS`, W / 2, H - 96);

  // Controles
  ctx.fillStyle   = 'rgba(255,255,255,0.55)';
  ctx.font        = '14px monospace';
  ctx.fillText('← →  CAMBIAR     ESPACIO / ENTER  JUGAR', W / 2, H - 60);
}

function draw() {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  if (state === 'menu') {
    drawMenu();
    return;
  }

  particles.forEach(p => p.draw());
  asteroids.forEach(a => a.draw());
  if (shootingStar) shootingStar.draw();
  powerups.forEach(p => p.draw());
  bullets.forEach(b => b.draw());
  ship.draw();

  drawHUD();

  if (state === 'gameover')
    drawOverlay('GAME OVER    —    SPACE REINICIA    —    M MENÚ',
                `PUNTAJE: ${score}`);
}

// ── Loop principal ────────────────────────────────────────────────────────────
let lastTime = null;

function loop(ts) {
  const dt = lastTime === null ? 0 : Math.min((ts - lastTime) / 1000, 0.05);
  lastTime = ts;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

enterMenu();
requestAnimationFrame(loop);