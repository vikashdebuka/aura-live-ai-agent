(() => {
  'use strict';

  const STATE_PALETTES = {
    idle: {
      bodyTop: [242, 252, 255],
      bodyMid: [152, 226, 250],
      bodyBot: [52, 148, 212],
      accent: [56, 232, 255],
      earInner: [110, 236, 255],
      cheek: [255, 146, 178],
      glow: [56, 214, 255],
      speed: 1.0
    },
    listening: {
      bodyTop: [240, 255, 248],
      bodyMid: [142, 242, 206],
      bodyBot: [36, 168, 134],
      accent: [46, 230, 166],
      earInner: [108, 255, 204],
      cheek: [255, 166, 182],
      glow: [46, 230, 166],
      speed: 1.55
    },
    thinking: {
      bodyTop: [255, 250, 236],
      bodyMid: [255, 220, 140],
      bodyBot: [212, 138, 48],
      accent: [255, 200, 87],
      earInner: [255, 224, 130],
      cheek: [255, 152, 132],
      glow: [255, 198, 82],
      speed: 1.85
    },
    speaking: {
      bodyTop: [246, 253, 255],
      bodyMid: [146, 226, 255],
      bodyBot: [46, 136, 220],
      accent: [98, 236, 255],
      earInner: [140, 244, 255],
      cheek: [255, 136, 178],
      glow: [82, 224, 255],
      speed: 2.15
    },
    error: {
      bodyTop: [255, 242, 242],
      bodyMid: [255, 168, 168],
      bodyBot: [198, 72, 86],
      accent: [255, 107, 107],
      earInner: [255, 146, 146],
      cheek: [255, 112, 128],
      glow: [255, 107, 107],
      speed: 1.3
    },
    sleep: {
      bodyTop: [218, 232, 248],
      bodyMid: [118, 164, 212],
      bodyBot: [42, 86, 146],
      accent: [120, 188, 248],
      earInner: [108, 168, 224],
      cheek: [224, 146, 178],
      glow: [82, 146, 218],
      speed: 0.55
    }
  };

  function rgba(rgb, alpha) {
    return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${alpha})`;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpRgb(curr, target, t) {
    curr[0] = lerp(curr[0], target[0], t);
    curr[1] = lerp(curr[1], target[1], t);
    curr[2] = lerp(curr[2], target[2], t);
  }

  /**
   * Renders Aura as an expressive floating sky-spirit creature on a transparent
   * high-DPI canvas: blinking cursor-tracking eyes, reactive ears, fluttering
   * wisp wings, waving paws, animated mouth, and state-driven sparkle FX.
   */
  const ROLE_THEMES = {
    boss: {
      bodyTop: [242, 252, 255],
      bodyMid: [152, 226, 250],
      bodyBot: [52, 148, 212],
      accent: [56, 232, 255],
      earInner: [110, 236, 255],
      glow: [56, 214, 255]
    },
    coder: {
      bodyTop: [232, 244, 255],
      bodyMid: [118, 178, 255],
      bodyBot: [34, 88, 198],
      accent: [91, 157, 255],
      earInner: [128, 196, 255],
      glow: [82, 148, 255]
    },
    researcher: {
      bodyTop: [236, 255, 246],
      bodyMid: [122, 236, 192],
      bodyBot: [24, 146, 108],
      accent: [46, 230, 166],
      earInner: [108, 255, 204],
      glow: [46, 230, 166]
    },
    tester: {
      bodyTop: [255, 248, 228],
      bodyMid: [255, 214, 118],
      bodyBot: [198, 122, 32],
      accent: [255, 200, 87],
      earInner: [255, 224, 130],
      glow: [255, 196, 78]
    },
    vision: {
      bodyTop: [255, 240, 248],
      bodyMid: [255, 162, 204],
      bodyBot: [198, 68, 132],
      accent: [255, 126, 182],
      earInner: [255, 174, 212],
      glow: [255, 116, 178]
    },
    scribe: {
      bodyTop: [246, 250, 255],
      bodyMid: [190, 216, 244],
      bodyBot: [92, 128, 174],
      accent: [194, 223, 255],
      earInner: [212, 234, 255],
      glow: [172, 210, 252]
    },
    marketer: {
      bodyTop: [255, 244, 238],
      bodyMid: [255, 168, 132],
      bodyBot: [212, 78, 42],
      accent: [255, 123, 84],
      earInner: [255, 186, 152],
      glow: [255, 123, 84]
    }
  };

  class HolographicOrb {
    constructor(canvas, options = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.role = ROLE_THEMES[options.role] ? options.role : 'boss';
      this.state = 'idle';
      this.audioLevel = 0;
      this.smoothAudio = 0;
      this.phase = 0;
      this.rafId = null;
      this.lastTime = 0;

      // Cursor tracking (normalized -1..1)
      this.targetLookX = 0;
      this.targetLookY = 0;
      this.lookX = 0;
      this.lookY = 0;

      // Natural blinking
      this.blinkTimer = 2.6;
      this.blinkProgress = 0; // 0 = open, 1 = closed
      this.isBlinking = false;

      // Cheer/hop interaction burst
      this.hopTimer = 0;
      this.sparkles = [];
      this.waveTimer = 0;

      this.colors = {
        bodyTop: [...STATE_PALETTES.idle.bodyTop],
        bodyMid: [...STATE_PALETTES.idle.bodyMid],
        bodyBot: [...STATE_PALETTES.idle.bodyBot],
        accent: [...STATE_PALETTES.idle.accent],
        earInner: [...STATE_PALETTES.idle.earInner],
        cheek: [...STATE_PALETTES.idle.cheek],
        glow: [...STATE_PALETTES.idle.glow],
        speed: STATE_PALETTES.idle.speed
      };

      // Custom per-character reference image / AI-matched palette / style preset
      this.stylePreset = options.stylePreset || 'spirit';
      this.customAppearance = null;
      this.customImg = null;
      this.customImgReady = false;
      this.customImgUrl = '';

      this.resize();
      window.addEventListener('resize', () => this.resize());
      window.addEventListener('pointermove', (e) => this.handlePointerMove(e));
    }

    handlePointerMove(event) {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = (event.clientX - cx) / Math.max(120, rect.width * 1.4);
      const dy = (event.clientY - cy) / Math.max(120, rect.height * 1.4);
      this.targetLookX = Math.max(-1, Math.min(1, dx));
      this.targetLookY = Math.max(-1, Math.min(1, dy));
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(120, Math.round(rect.width || 184));
      const height = Math.max(120, Math.round(rect.height || 184));
      this.canvas.width = width * dpr;
      this.canvas.height = height * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.width = width;
      this.height = height;
    }

    setRole(role) {
      if (ROLE_THEMES[role]) {
        this.role = role;
      }
    }

    setStylePreset(preset) {
      const valid = ['spirit', 'human', 'animal', 'robot', 'dragon'];
      const clean = String(preset || 'spirit').toLowerCase();
      if (valid.includes(clean)) {
        this.stylePreset = clean;
      }
    }

    setCustomAppearance(appearance) {
      if (!appearance) {
        this.customAppearance = null;
        this.customImg = null;
        this.customImgReady = false;
        this.customImgUrl = '';
        this.stylePreset = 'spirit';
        return;
      }
      this.customAppearance = { ...appearance };
      if (appearance.stylePreset) {
        this.setStylePreset(appearance.stylePreset);
      }
      if (appearance.dataUrl && appearance.dataUrl !== this.customImgUrl) {
        this.customImgUrl = appearance.dataUrl;
        this.customImgReady = false;
        const img = new Image();
        img.onload = () => {
          this.customImg = img;
          this.customImgReady = true;
        };
        img.onerror = () => {
          this.customImgReady = false;
        };
        img.src = appearance.dataUrl;
      }
    }

    setState(state) {
      if (!STATE_PALETTES[state]) return;
      if (this.state !== state) {
        if (state === 'speaking') {
          this.waveTimer = 2.0;
          this.spawnSparkles(4);
        } else if (state === 'listening') {
          this.spawnSparkles(3);
        }
      }
      this.state = state;
    }

    setAudioLevel(level) {
      this.audioLevel = Math.max(0, Math.min(1, Number(level) || 0));
    }

    spawnPulse(strength = 0.6) {
      this.hopTimer = 0.55;
      this.waveTimer = 2.2;
      this.spawnSparkles(Math.round(4 + strength * 4));
    }

    spawnSparkles(count = 5) {
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.1;
        const speed = 28 + Math.random() * 44;
        this.sparkles.push({
          x: (Math.random() - 0.5) * 44,
          y: -18 + (Math.random() - 0.5) * 24,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 12,
          size: 3 + Math.random() * 4,
          life: 0,
          maxLife: 0.75 + Math.random() * 0.45
        });
      }
    }

    start() {
      if (this.rafId) return;
      this.lastTime = performance.now();
      const tick = (now) => {
        const dt = Math.min(0.05, (now - this.lastTime) / 1000);
        this.lastTime = now;
        this.update(dt);
        this.render();
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    }

    stop() {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    }

    update(dt) {
      const baseTarget = STATE_PALETTES[this.state] || STATE_PALETTES.idle;
      const customPal = this.customAppearance && this.customAppearance.mode === 'style' && this.customAppearance.palette
        ? this.customAppearance.palette
        : null;
      const roleTheme = customPal || ROLE_THEMES[this.role] || ROLE_THEMES.boss;
      const target = (this.state === 'idle' || this.state === 'speaking')
        ? { ...baseTarget, ...roleTheme }
        : baseTarget;
      const blend = 1 - Math.exp(-dt * 6);
      lerpRgb(this.colors.bodyTop, target.bodyTop, blend);
      lerpRgb(this.colors.bodyMid, target.bodyMid, blend);
      lerpRgb(this.colors.bodyBot, target.bodyBot, blend);
      lerpRgb(this.colors.accent, target.accent, blend);
      lerpRgb(this.colors.earInner, target.earInner, blend);
      lerpRgb(this.colors.cheek, target.cheek, blend);
      lerpRgb(this.colors.glow, target.glow, blend);
      this.colors.speed = lerp(this.colors.speed, target.speed, blend);

      this.phase += dt * this.colors.speed;

      let targetAudio = this.audioLevel;
      if (this.state === 'speaking' && targetAudio < 0.08) {
        targetAudio = 0.35 + Math.abs(Math.sin(this.phase * 5.1)) * 0.45;
      }
      this.smoothAudio = lerp(this.smoothAudio, targetAudio, 1 - Math.exp(-dt * 12));

      // Gaze target based on state
      const goalX = this.state === 'thinking' ? 0.55 : this.targetLookX;
      const goalY = this.state === 'thinking' ? -0.58 : this.targetLookY;
      this.lookX = lerp(this.lookX, goalX, 1 - Math.exp(-dt * 7));
      this.lookY = lerp(this.lookY, goalY, 1 - Math.exp(-dt * 7));

      // Natural blinking
      if (this.isBlinking) {
        this.blinkProgress += dt * 11;
        if (this.blinkProgress >= 2) {
          this.isBlinking = false;
          this.blinkProgress = 0;
          this.blinkTimer = 2.4 + Math.random() * 2.8;
        }
      } else {
        this.blinkTimer -= dt;
        if (this.blinkTimer <= 0) {
          this.isBlinking = true;
        }
      }

      if (this.hopTimer > 0) this.hopTimer = Math.max(0, this.hopTimer - dt);
      if (this.waveTimer > 0) this.waveTimer = Math.max(0, this.waveTimer - dt);

      if (this.state === 'speaking' && Math.random() < dt * 2.6) {
        this.spawnSparkles(1);
      }

      for (let i = this.sparkles.length - 1; i >= 0; i--) {
        const s = this.sparkles[i];
        s.life += dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vy += 12 * dt;
        if (s.life >= s.maxLife) this.sparkles.splice(i, 1);
      }
    }

    drawFourPointStar(ctx, x, y, r, color) {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const rad = i % 2 === 0 ? r : r * 0.34;
        const a = (i * Math.PI) / 4;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    drawEar(ctx, side, tiltExtra) {
      ctx.save();
      const baseX = side * 24;
      const baseY = -28;
      ctx.translate(baseX, baseY);
      const earBaseTilt = side * (this.state === 'listening' ? 0.22 : 0.38);
      const earWiggle = Math.sin(this.phase * (this.state === 'speaking' ? 4.5 : 2.1) + side) * 0.06;
      ctx.rotate(earBaseTilt + earWiggle + tiltExtra * side);

      // Outer luminous fox/sprite ear
      const earGrad = ctx.createLinearGradient(0, -28, 0, 8);
      earGrad.addColorStop(0, rgba(this.colors.bodyTop, 0.98));
      earGrad.addColorStop(1, rgba(this.colors.bodyMid, 0.95));
      ctx.fillStyle = earGrad;
      ctx.beginPath();
      ctx.moveTo(-12, 8);
      ctx.quadraticCurveTo(-14, -18, 0, -29);
      ctx.quadraticCurveTo(14, -18, 12, 8);
      ctx.closePath();
      ctx.fill();

      // Inner glowing ear
      ctx.fillStyle = rgba(this.colors.earInner, 0.85);
      ctx.beginPath();
      ctx.moveTo(-6, 3);
      ctx.quadraticCurveTo(-7, -12, 0, -20);
      ctx.quadraticCurveTo(7, -12, 6, 3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    drawWing(ctx, side) {
      ctx.save();
      const flapSpeed = this.state === 'speaking' ? 7.5 : this.state === 'listening' ? 5.2 : 3.2;
      const flap = Math.sin(this.phase * flapSpeed) * (this.state === 'speaking' ? 0.28 : 0.16);
      ctx.translate(side * 37, 8);
      ctx.rotate(side * (0.35 + flap));

      const wingGrad = ctx.createLinearGradient(0, 0, side * 26, -12);
      wingGrad.addColorStop(0, rgba(this.colors.bodyTop, 0.85));
      wingGrad.addColorStop(1, rgba(this.colors.accent, 0.35));
      ctx.fillStyle = wingGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(side * 22, -20, side * 28, -4);
      ctx.quadraticCurveTo(side * 20, 12, side * 4, 14);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    drawEye(ctx, cx, cy, isLeft) {
      const lookPxX = this.lookX * 3.8;
      const lookPxY = this.lookY * 2.8;
      const ex = cx + lookPxX;
      const ey = cy + lookPxY;

      const isHappy = this.state === 'speaking' && this.hopTimer > 0.15;
      const isSleeping = this.state === 'sleep';
      const blinkAmt = this.isBlinking ? (this.blinkProgress <= 1 ? this.blinkProgress : 2 - this.blinkProgress) : 0;

      if (isSleeping) {
        ctx.save();
        ctx.strokeStyle = '#0e223d';
        ctx.lineWidth = 2.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ex, ey - 1, 6.6, Math.PI * 0.14, Math.PI * 0.86);
        ctx.stroke();
        ctx.restore();
        return;
      }

      if (isHappy) {
        ctx.save();
        ctx.strokeStyle = '#0e223d';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(ex, ey + 2, 7.2, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
        ctx.restore();
        return;
      }

      const eyeR = this.state === 'listening' ? 8.2 : 7.4;
      const scaleY = Math.max(0.14, 1 - blinkAmt * 0.92);

      ctx.save();
      ctx.translate(ex, ey);
      ctx.scale(1, scaleY);

      // Soft dark sapphire eye base
      ctx.fillStyle = '#0c1f38';
      ctx.beginPath();
      ctx.ellipse(0, 0, eyeR * 0.92, eyeR * 1.08, 0, 0, Math.PI * 2);
      ctx.fill();

      // Subtle glowing lower iris crescent
      if (this.state === 'error' && !isLeft) {
        ctx.strokeStyle = rgba(this.colors.accent, 0.9);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, eyeR * 0.52, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = rgba(this.colors.accent, 0.68);
        ctx.beginPath();
        ctx.ellipse(0, eyeR * 0.42, eyeR * 0.6, eyeR * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Glossy specular catchlights
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-eyeR * 0.28, -eyeR * 0.34, eyeR * 0.32, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(eyeR * 0.28, eyeR * 0.16, eyeR * 0.14, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    drawMouth(ctx) {
      const mx = this.lookX * 1.6;
      const my = 4 + this.lookY * 1.2;

      ctx.save();
      ctx.translate(mx, my);
      if (this.state === 'speaking') {
        const open = 2.4 + this.smoothAudio * 6.8;
        ctx.fillStyle = '#0e223d';
        ctx.beginPath();
        ctx.ellipse(0, 1.5, 5.2, open * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 138, 174, 0.85)';
        ctx.beginPath();
        ctx.ellipse(0, 1.5 + open * 0.28, 3.1, Math.max(1.2, open * 0.24), 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (this.state === 'listening') {
        ctx.fillStyle = '#0e223d';
        ctx.beginPath();
        ctx.ellipse(0, 1.2, 3.4, 3.8, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (this.state === 'thinking') {
        ctx.strokeStyle = '#0e223d';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-4.5, 1.5);
        ctx.quadraticCurveTo(-1, -0.5, 2, 1.5);
        ctx.quadraticCurveTo(4, 2.5, 5.5, 0.8);
        ctx.stroke();
      } else if (this.state === 'error') {
        ctx.strokeStyle = '#0e223d';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 5.5, 4.8, Math.PI * 1.18, Math.PI * 1.82);
        ctx.stroke();
      } else {
        // Sweet tiny spirit smile
        ctx.strokeStyle = '#0e223d';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.quadraticCurveTo(-3, 4.2, 0, 1.5);
        ctx.quadraticCurveTo(3, 4.2, 6, 0);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawBossCrown(ctx, y = -46) {
      if (this.role !== 'boss') return;
      ctx.save();
      ctx.translate(0, y + Math.sin(this.phase * 2.5) * 1.4);
      ctx.fillStyle = '#ffd55c';
      ctx.strokeStyle = '#c88719';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-12, 6);
      ctx.lineTo(-14, -7);
      ctx.lineTo(-5, -1);
      ctx.lineTo(0, -11);
      ctx.lineTo(5, -1);
      ctx.lineTo(14, -7);
      ctx.lineTo(12, 6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#5eeeff';
      ctx.beginPath();
      ctx.arc(0, -1.5, 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawHumanCharacter(ctx) {
      const lookX = this.lookX * 3.5;
      const lookY = this.lookY * 2.6;
      const mouthOpen = this.state === 'speaking' ? 2.5 + this.smoothAudio * 6 : 0;

      // Floating shoulders / cozy collar jacket tinted with role/state glow
      ctx.save();
      const bodyGrad = ctx.createLinearGradient(0, 18, 0, 52);
      bodyGrad.addColorStop(0, rgba(this.colors.bodyMid, 0.98));
      bodyGrad.addColorStop(1, rgba(this.colors.bodyBot, 0.98));
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(-30, 48);
      ctx.quadraticCurveTo(-30, 22, -12, 20);
      ctx.lineTo(12, 20);
      ctx.quadraticCurveTo(30, 22, 30, 48);
      ctx.quadraticCurveTo(0, 55, -30, 48);
      ctx.closePath();
      ctx.fill();
      // Glowing collar stripe
      ctx.strokeStyle = rgba(this.colors.accent, 0.9);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 20, 13, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
      ctx.restore();

      // Back hair silhouette
      ctx.save();
      const hairGrad = ctx.createLinearGradient(0, -48, 0, 24);
      hairGrad.addColorStop(0, '#362a52');
      hairGrad.addColorStop(1, '#1d1633');
      ctx.fillStyle = hairGrad;
      ctx.beginPath();
      ctx.ellipse(0, -10, 36, 34, 0, 0, Math.PI * 2);
      ctx.fill();
      // Side locks
      ctx.beginPath();
      ctx.ellipse(-28, 6, 9, 22, 0.16, 0, Math.PI * 2);
      ctx.ellipse(28, 6, 9, 22, -0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Subtle glowing headphones / ear cuffs
      ctx.save();
      ctx.fillStyle = rgba(this.colors.accent, 0.92);
      ctx.shadowColor = rgba(this.colors.glow, 0.7);
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.roundRect(-36, -15, 9, 20, 4.5);
      ctx.roundRect(27, -15, 9, 20, 4.5);
      ctx.fill();
      ctx.restore();

      // Head / warm skin tone
      ctx.save();
      const skinGrad = ctx.createRadialGradient(-6, -16, 4, 0, -6, 32);
      skinGrad.addColorStop(0, '#fff0e4');
      skinGrad.addColorStop(0.7, '#fcd4b8');
      skinGrad.addColorStop(1, '#eab292');
      ctx.fillStyle = skinGrad;
      ctx.beginPath();
      ctx.ellipse(0, -6, 27, 26.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Front bangs / hair swoosh
      ctx.save();
      ctx.fillStyle = '#2d2248';
      ctx.beginPath();
      ctx.moveTo(-29, -12);
      ctx.quadraticCurveTo(-24, -40, 0, -39);
      ctx.quadraticCurveTo(26, -39, 30, -10);
      ctx.quadraticCurveTo(18, -22, 10, -12);
      ctx.quadraticCurveTo(0, -25, -8, -11);
      ctx.quadraticCurveTo(-18, -22, -29, -12);
      ctx.closePath();
      ctx.fill();
      // Gloss highlight on hair
      ctx.strokeStyle = 'rgba(180, 220, 255, 0.45)';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, -18, 22, -2.35, -1.75);
      ctx.stroke();
      ctx.restore();

      // Rosy cheeks
      ctx.fillStyle = rgba(this.colors.cheek, 0.45);
      ctx.beginPath();
      ctx.ellipse(-15, 2, 5.2, 3, 0, 0, Math.PI * 2);
      ctx.ellipse(15, 2, 5.2, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      // Expressive blinking eyes
      const blink = this.state === 'sleep' ? 1 : this.blinkProgress;
      for (const ex of [-10.5, 10.5]) {
        ctx.save();
        ctx.translate(ex + lookX, -4 + lookY);
        if (blink > 0.72) {
          ctx.strokeStyle = '#1f1930';
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(0, 1.5, 5.2, 0.15 * Math.PI, 0.85 * Math.PI);
          ctx.stroke();
        } else {
          ctx.scale(1, Math.max(0.16, 1 - blink));
          ctx.fillStyle = '#1b162d';
          ctx.beginPath();
          ctx.ellipse(0, 0, 5.3, 6.6, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = rgba(this.colors.accent, 0.9);
          ctx.beginPath();
          ctx.arc(0, 1.8, 3.3, 0, Math.PI);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(-1.8, -2.2, 2.1, 0, Math.PI * 2);
          ctx.arc(1.8, 2.0, 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Friendly animated mouth
      ctx.save();
      ctx.translate(0, 9);
      if (mouthOpen > 0.8) {
        ctx.fillStyle = '#d96b7c';
        ctx.beginPath();
        ctx.ellipse(0, 0, 5.2, Math.min(6.5, mouthOpen), 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = '#7d444d';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, -1.5, 5, 0.2 * Math.PI, 0.8 * Math.PI);
        ctx.stroke();
      }
      ctx.restore();

      this.drawBossCrown(ctx, -44);
    }

    drawAnimalCharacter(ctx) {
      // Fluffy wagging fox/cat tail behind body
      const wag = Math.sin(this.phase * (this.state === 'speaking' ? 7 : 3.2)) * 0.28;
      ctx.save();
      ctx.translate(22, 26);
      ctx.rotate(0.45 + wag);
      const tailGrad = ctx.createLinearGradient(0, 0, 32, -24);
      tailGrad.addColorStop(0, '#e87d3e');
      tailGrad.addColorStop(0.72, '#f7a55b');
      tailGrad.addColorStop(1, '#fff6eb');
      ctx.fillStyle = tailGrad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(26, -4, 34, -24);
      ctx.quadraticCurveTo(18, -32, 6, -12);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Cute pointed ears with slight twitch
      const twitch = Math.sin(this.phase * 1.9) > 0.92 ? 0.14 : 0;
      const drawEar = (side) => {
        ctx.save();
        ctx.translate(side * 22, -28);
        ctx.rotate(side * (0.28 + twitch));
        ctx.fillStyle = '#eb8445';
        ctx.beginPath();
        ctx.moveTo(-11, 14);
        ctx.lineTo(0, -20);
        ctx.lineTo(11, 14);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#ffd1d9';
        ctx.beginPath();
        ctx.moveTo(-6, 11);
        ctx.lineTo(0, -10);
        ctx.lineTo(6, 11);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };
      drawEar(-1);
      drawEar(1);

      // Soft round fluffy fox/cat body
      const furGrad = ctx.createRadialGradient(-8, -14, 6, 0, 6, 48);
      furGrad.addColorStop(0, '#ffbe7d');
      furGrad.addColorStop(0.65, '#f08a48');
      furGrad.addColorStop(1, '#c75c24');
      ctx.fillStyle = furGrad;
      ctx.beginPath();
      ctx.ellipse(0, 4, 38, 36, 0, 0, Math.PI * 2);
      ctx.fill();

      // Cream chest & cheek ruff
      ctx.fillStyle = '#fff6eb';
      ctx.beginPath();
      ctx.ellipse(0, 14, 29, 20, 0, 0, Math.PI * 2);
      ctx.fill();

      // Role collar / bell
      ctx.save();
      ctx.strokeStyle = rgba(this.colors.accent, 0.92);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 16, 22, 0.22 * Math.PI, 0.78 * Math.PI);
      ctx.stroke();
      ctx.fillStyle = '#ffd55c';
      ctx.beginPath();
      ctx.arc(0, 36, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Delicate whiskers
      ctx.strokeStyle = 'rgba(120, 68, 42, 0.5)';
      ctx.lineWidth = 1.4;
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 19, 4);
        ctx.lineTo(side * 37, 1);
        ctx.moveTo(side * 19, 9);
        ctx.lineTo(side * 36, 11);
        ctx.stroke();
      }

      // Expressive blinking eyes
      const blink = this.state === 'sleep' ? 1 : this.blinkProgress;
      for (const ex of [-13, 13]) {
        ctx.save();
        ctx.translate(ex + this.lookX * 3.5, -5 + this.lookY * 2.5);
        if (blink > 0.7) {
          ctx.strokeStyle = '#331d12';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(0, 1, 5.2, 0.15 * Math.PI, 0.85 * Math.PI);
          ctx.stroke();
        } else {
          ctx.scale(1, Math.max(0.15, 1 - blink));
          ctx.fillStyle = '#29170e';
          ctx.beginPath();
          ctx.ellipse(0, 0, 5.6, 6.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.arc(-1.8, -2.2, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Button nose & animated cat mouth
      ctx.fillStyle = '#ff85a2';
      ctx.beginPath();
      ctx.ellipse(0, 5, 4.2, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      this.drawMouth(ctx);

      // Cute floating paws
      const wave = this.state === 'speaking' || this.waveTimer > 0;
      ctx.fillStyle = '#fff6eb';
      ctx.beginPath();
      ctx.ellipse(-26, 26, 7.5, 6, -0.3, 0, Math.PI * 2);
      ctx.ellipse(wave ? 38 : 26, wave ? 8 + Math.sin(this.phase * 8) * 5 : 26, 7.5, 6, wave ? -0.7 : 0.3, 0, Math.PI * 2);
      ctx.fill();

      this.drawBossCrown(ctx, -40);
    }

    drawRobotCharacter(ctx) {
      // Hovering thruster glow underneath
      const thrust = 0.55 + this.smoothAudio * 0.4 + Math.sin(this.phase * 12) * 0.12;
      ctx.save();
      ctx.strokeStyle = rgba(this.colors.accent, thrust);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 44, 18, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = rgba(this.colors.glow, thrust * 0.6);
      ctx.beginPath();
      ctx.ellipse(0, 49, 12, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Floating audio-reactive antenna
      const antBounce = Math.sin(this.phase * 4.5) * 2 + this.smoothAudio * 5;
      ctx.save();
      ctx.strokeStyle = '#9db4cc';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.lineTo(0, -48 - antBounce * 0.3);
      ctx.stroke();
      ctx.fillStyle = rgba(this.colors.accent, 0.96);
      ctx.shadowColor = rgba(this.colors.glow, 0.9);
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(0, -51 - antBounce * 0.3, 5.2 + this.smoothAudio * 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Rounded futuristic pearl chassis
      const shellGrad = ctx.createRadialGradient(-12, -22, 6, 0, 4, 48);
      shellGrad.addColorStop(0, '#ffffff');
      shellGrad.addColorStop(0.6, '#d9e6f4');
      shellGrad.addColorStop(1, '#8ea6c2');
      ctx.fillStyle = shellGrad;
      ctx.beginPath();
      ctx.roundRect(-40, -34, 80, 70, 30);
      ctx.fill();

      // Side ear pods
      ctx.fillStyle = '#9cb4cf';
      ctx.beginPath();
      ctx.roundRect(-47, -11, 9, 24, 4.5);
      ctx.roundRect(38, -11, 9, 24, 4.5);
      ctx.fill();
      ctx.fillStyle = rgba(this.colors.accent, 0.9);
      ctx.beginPath();
      ctx.arc(-42.5, 1, 2.5, 0, Math.PI * 2);
      ctx.arc(42.5, 1, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // Curved OLED dark visor face
      const visorGrad = ctx.createLinearGradient(0, -24, 0, 22);
      visorGrad.addColorStop(0, '#0a1426');
      visorGrad.addColorStop(1, '#12263f');
      ctx.fillStyle = visorGrad;
      ctx.beginPath();
      ctx.roundRect(-30, -21, 60, 42, 16);
      ctx.fill();

      // Gloss reflection stripe across visor
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-20, -14);
      ctx.lineTo(10, -14);
      ctx.stroke();

      // Animated LED eyes on visor
      const blink = this.state === 'sleep' ? 1 : this.blinkProgress;
      ctx.save();
      ctx.strokeStyle = rgba(this.colors.accent, 1);
      ctx.fillStyle = rgba(this.colors.accent, 1);
      ctx.shadowColor = rgba(this.colors.glow, 0.9);
      ctx.shadowBlur = 10;
      for (const ex of [-12, 12]) {
        ctx.save();
        ctx.translate(ex + this.lookX * 3.8, -2 + this.lookY * 2.6);
        if (this.state === 'speaking') {
          // Happy curved LED arcs while speaking
          ctx.lineWidth = 3.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(0, 2, 6, Math.PI * 1.15, Math.PI * 1.85);
          ctx.stroke();
        } else if (blink > 0.7) {
          ctx.fillRect(-6, -1.2, 12, 2.4);
        } else {
          ctx.scale(1, Math.max(0.18, 1 - blink));
          ctx.beginPath();
          ctx.roundRect(-5.5, -7, 11, 14, 5.5);
          ctx.fill();
        }
        ctx.restore();
      }
      // Audio waveform bar inside visor when speaking/listening
      if (this.state === 'speaking' || this.state === 'listening') {
        for (let i = -2; i <= 2; i++) {
          const barH = 3 + Math.abs(Math.sin(this.phase * 10 + i * 0.9)) * (5 + this.smoothAudio * 8);
          ctx.fillRect(i * 5 - 1.4, 12 - barH / 2, 2.8, barH);
        }
      }
      ctx.restore();

      this.drawBossCrown(ctx, -44);
    }

    drawDragonCharacter(ctx) {
      // Shimmering flapping bat-style wings
      const flap = Math.sin(this.phase * (this.state === 'speaking' ? 7.5 : 3.4)) * 0.25;
      const drawWing = (side) => {
        ctx.save();
        ctx.translate(side * 28, -4);
        ctx.rotate(side * (0.28 + flap));
        ctx.fillStyle = rgba(this.colors.accent, 0.55);
        ctx.strokeStyle = rgba(this.colors.bodyBot, 0.9);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(side * 24, -22, side * 38, -8);
        ctx.quadraticCurveTo(side * 26, -2, side * 22, 10);
        ctx.quadraticCurveTo(side * 12, 4, 0, 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      };
      drawWing(-1);
      drawWing(1);

      // Swishing dragon tail with flickering ember flame tip
      const swish = Math.sin(this.phase * 3.6) * 5;
      ctx.save();
      ctx.strokeStyle = '#6d35b8';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(18, 28);
      ctx.quadraticCurveTo(42, 34 + swish, 46, 12 + swish);
      ctx.stroke();
      const flameR = 6 + Math.sin(this.phase * 14) * 1.8;
      ctx.fillStyle = '#ff9a3c';
      ctx.shadowColor = '#ff6d24';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(46, 8 + swish, flameR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff08c';
      ctx.beginPath();
      ctx.arc(46, 8 + swish, flameR * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Curved ivory horns
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(side * 18, -28);
        ctx.fillStyle = '#fff2cf';
        ctx.strokeStyle = '#c2a467';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(side * -5, 4);
        ctx.quadraticCurveTo(side * 10, -14, side * 14, -22);
        ctx.quadraticCurveTo(side * 2, -16, side * -9, 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Dragon body (rich iridescent emerald/violet-tinted gradient driven by state)
      const dGrad = ctx.createRadialGradient(-10, -14, 6, 0, 6, 46);
      dGrad.addColorStop(0, '#c084ff');
      dGrad.addColorStop(0.55, '#7c3aed');
      dGrad.addColorStop(1, '#3b1578');
      ctx.fillStyle = dGrad;
      ctx.beginPath();
      ctx.ellipse(0, 4, 37, 36, 0, 0, Math.PI * 2);
      ctx.fill();

      // Soft warm belly scales
      ctx.fillStyle = '#f5d9a9';
      ctx.beginPath();
      ctx.ellipse(0, 20, 22, 16, 0, 0, Math.PI * 2);
      ctx.fill();

      // Expressive glowing golden eyes
      const blink = this.state === 'sleep' ? 1 : this.blinkProgress;
      for (const ex of [-13, 13]) {
        ctx.save();
        ctx.translate(ex + this.lookX * 3.5, -5 + this.lookY * 2.5);
        if (blink > 0.72) {
          ctx.strokeStyle = '#ffd55c';
          ctx.lineWidth = 2.6;
          ctx.beginPath();
          ctx.arc(0, 1, 5.5, 0.15 * Math.PI, 0.85 * Math.PI);
          ctx.stroke();
        } else {
          ctx.scale(1, Math.max(0.16, 1 - blink));
          ctx.fillStyle = '#ffd84d';
          ctx.shadowColor = '#ffb703';
          ctx.shadowBlur = 8;
          ctx.beginPath();
          ctx.ellipse(0, 0, 6, 6.8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#241038';
          ctx.beginPath();
          ctx.ellipse(0, 0, 2.4, 5.2, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.arc(-1.6, -2.4, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Cute dragon snout nostrils & mouth
      ctx.fillStyle = '#31105e';
      ctx.beginPath();
      ctx.arc(-4.5, 5, 1.7, 0, Math.PI * 2);
      ctx.arc(4.5, 5, 1.7, 0, Math.PI * 2);
      ctx.fill();
      this.drawMouth(ctx);

      this.drawBossCrown(ctx, -44);
    }

    render() {
      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      const cx = w / 2;
      const cy = h / 2 + 8;
      const scale = Math.min(w, h) / 172;

      const hopOffset = this.hopTimer > 0 ? Math.sin((this.hopTimer / 0.55) * Math.PI) * -14 : 0;
      const bob = Math.sin(this.phase * 2.2) * (this.state === 'speaking' ? 6.5 : 5.0) + hopOffset;
      const headTilt =
        this.state === 'thinking' ? -0.14 :
        this.state === 'listening' ? Math.sin(this.phase * 2.0) * 0.05 :
        this.state === 'speaking' ? Math.sin(this.phase * 4.5) * 0.06 :
        Math.sin(this.phase * 1.1) * 0.03;

      ctx.clearRect(0, 0, w, h);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);

      // 1. Soft floating ground shadow (gives 3D levitation feel with zero app box)
      const shadowScale = 1 - bob * 0.015;
      const shadowGrad = ctx.createRadialGradient(0, 62, 2, 0, 62, 34 * shadowScale);
      shadowGrad.addColorStop(0, rgba(this.colors.glow, 0.34));
      shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.ellipse(0, 62, 34 * shadowScale, 8.5 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // 2. Soft ambient creature halo
      const haloGrad = ctx.createRadialGradient(0, bob - 4, 14, 0, bob - 4, 78);
      haloGrad.addColorStop(0, rgba(this.colors.glow, 0.32 + this.smoothAudio * 0.16));
      haloGrad.addColorStop(0.55, rgba(this.colors.glow, 0.12));
      haloGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(0, bob - 4, 78, 0, Math.PI * 2);
      ctx.fill();

      // 3. Acoustic listening arcs around ears
      if (this.state === 'listening') {
        const pulse = (this.phase * 1.4) % 1;
        ctx.save();
        ctx.strokeStyle = rgba(this.colors.accent, (1 - pulse) * 0.72);
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        const rr = 48 + pulse * 22;
        ctx.beginPath();
        ctx.arc(0, bob - 10, rr, Math.PI * 0.85, Math.PI * 1.15);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, bob - 10, rr, -Math.PI * 0.15, Math.PI * 0.15);
        ctx.stroke();
        ctx.restore();
      }

      // Main floating body transform
      ctx.save();
      ctx.translate(0, bob);
      ctx.rotate(headTilt);

      // Custom user reference image floating avatar mode (zero app background!)
      const useCustomAvatar = Boolean(
        this.customAppearance &&
        this.customAppearance.mode === 'avatar' &&
        this.customImgReady &&
        this.customImg
      );

      if (useCustomAvatar) {
        const avR = 44 + (this.state === 'speaking' ? this.smoothAudio * 4.5 : 0);
        // Subtle glowing state ring around custom avatar
        ctx.save();
        ctx.strokeStyle = rgba(this.colors.accent, 0.88);
        ctx.lineWidth = 3.2;
        ctx.shadowColor = rgba(this.colors.glow, 0.85);
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(0, 0, avR + 2.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Circular clipped cover-fit image (preserves aspect ratio & PNG transparency!)
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, avR, 0, Math.PI * 2);
        ctx.clip();
        if (this.state === 'sleep') ctx.globalAlpha = 0.78;
        const iw = this.customImg.naturalWidth || 1;
        const ih = this.customImg.naturalHeight || 1;
        const drawScale = Math.max((avR * 2) / iw, (avR * 2) / ih);
        const dw = iw * drawScale;
        const dh = ih * drawScale;
        ctx.drawImage(this.customImg, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();

        // Keep Boss crown floating above Aura even with custom reference art!
        if (this.role === 'boss') {
          ctx.save();
          ctx.translate(0, -avR - 8 + Math.sin(this.phase * 2.5) * 1.4);
          ctx.fillStyle = '#ffd55c';
          ctx.strokeStyle = '#c88719';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(-12, 6);
          ctx.lineTo(-14, -7);
          ctx.lineTo(-5, -1);
          ctx.lineTo(0, -11);
          ctx.lineTo(5, -1);
          ctx.lineTo(14, -7);
          ctx.lineTo(12, 6);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#5eeeff';
          ctx.beginPath();
          ctx.arc(0, -1.5, 2.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore(); // end custom avatar body transform
      } else if (this.stylePreset === 'human') {
        this.drawHumanCharacter(ctx);
        ctx.restore();
      } else if (this.stylePreset === 'animal') {
        this.drawAnimalCharacter(ctx);
        ctx.restore();
      } else if (this.stylePreset === 'robot') {
        this.drawRobotCharacter(ctx);
        ctx.restore();
      } else if (this.stylePreset === 'dragon') {
        this.drawDragonCharacter(ctx);
        ctx.restore();
      } else {
        // Default sky-spirit creature body

      // Swaying mini wisp tail behind body
      const tailSway = Math.sin(this.phase * 3.1) * 7;
      ctx.save();
      ctx.fillStyle = rgba(this.colors.bodyMid, 0.82);
      ctx.beginPath();
      ctx.moveTo(22, 22);
      ctx.quadraticCurveTo(46 + tailSway, 16, 44 + tailSway * 1.2, 0);
      ctx.quadraticCurveTo(54 + tailSway, 26, 20, 38);
      ctx.closePath();
      ctx.fill();
      // Glowing tail tip
      ctx.fillStyle = rgba(this.colors.accent, 0.9);
      ctx.beginPath();
      ctx.arc(44 + tailSway * 1.1, 0, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Fluttering translucent spirit wings
      this.drawWing(ctx, -1);
      this.drawWing(ctx, 1);

      // Perked ears
      this.drawEar(ctx, -1, this.state === 'thinking' ? 0.25 : 0);
      this.drawEar(ctx, 1, this.state === 'thinking' ? -0.18 : 0);

      // Soft marshmallow / sky-sprite floating body silhouette
      const bodyGrad = ctx.createRadialGradient(-14, -22, 8, 0, 8, 52);
      bodyGrad.addColorStop(0, rgba(this.colors.bodyTop, 0.99));
      bodyGrad.addColorStop(0.58, rgba(this.colors.bodyMid, 0.96));
      bodyGrad.addColorStop(1, rgba(this.colors.bodyBot, 0.95));

      ctx.save();
      ctx.fillStyle = bodyGrad;
      ctx.shadowColor = rgba(this.colors.glow, 0.55);
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.moveTo(0, -39);
      ctx.bezierCurveTo(28, -39, 41, -18, 40, 8);
      ctx.bezierCurveTo(39, 31, 22, 43, 0, 44);
      // Tiny wispy floating base curl
      ctx.bezierCurveTo(-22, 43, -39, 31, -40, 8);
      ctx.bezierCurveTo(-41, -18, -28, -39, 0, -39);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Soft belly patch
      const bellyGrad = ctx.createLinearGradient(0, 10, 0, 41);
      bellyGrad.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
      bellyGrad.addColorStop(1, 'rgba(255, 255, 255, 0.14)');
      ctx.fillStyle = bellyGrad;
      ctx.beginPath();
      ctx.ellipse(0, 26, 22, 15, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tiny glowing chest core diamond (subtle AI heart)
      const heartPulse = 1 + Math.sin(this.phase * 3.8) * 0.16 + this.smoothAudio * 0.25;
      this.drawFourPointStar(ctx, 0, 27, 6.2 * heartPulse, rgba(this.colors.accent, 0.92));

      // Cute top-head forehead tuft / sheen
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.ellipse(-12, -25, 11, 5.2, -0.35, 0, Math.PI * 2);
      ctx.fill();

      // Rosy glowing cheeks
      ctx.fillStyle = rgba(this.colors.cheek, this.state === 'speaking' ? 0.56 : 0.36);
      ctx.beginPath();
      ctx.ellipse(-22, -2, 6.5, 3.8, 0, 0, Math.PI * 2);
      ctx.ellipse(22, -2, 6.5, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Expressive blinking cursor-tracking eyes
      this.drawEye(ctx, -14.5, -10.5, true);
      this.drawEye(ctx, 14.5, -10.5, false);

      // Role-specific signature accessory (Boss crown, Coder glasses, etc.)
      if (this.role === 'boss') {
        ctx.save();
        ctx.translate(0, -45 + Math.sin(this.phase * 2.5) * 1.4);
        ctx.fillStyle = '#ffd55c';
        ctx.strokeStyle = '#c88719';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(-12, 6);
        ctx.lineTo(-14, -7);
        ctx.lineTo(-5, -1);
        ctx.lineTo(0, -11);
        ctx.lineTo(5, -1);
        ctx.lineTo(14, -7);
        ctx.lineTo(12, 6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#5eeeff';
        ctx.beginPath();
        ctx.arc(0, -1.5, 2.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (this.role === 'coder') {
        ctx.save();
        ctx.strokeStyle = '#0e223d';
        ctx.fillStyle = 'rgba(130, 224, 255, 0.25)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-25, -19, 19, 16, 5);
        ctx.roundRect(6, -19, 19, 16, 5);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(-6, -11);
        ctx.lineTo(6, -11);
        ctx.stroke();
        ctx.restore();
      } else if (this.role === 'researcher') {
        ctx.save();
        ctx.translate(0, -42);
        ctx.strokeStyle = '#149a68';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(0, 6);
        ctx.quadraticCurveTo(2, -4, 0, -10);
        ctx.stroke();
        ctx.fillStyle = '#38f0a8';
        ctx.beginPath();
        ctx.ellipse(-7, -10, 7.5, 4.2, -0.45, 0, Math.PI * 2);
        ctx.ellipse(7, -12, 7.5, 4.2, 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (this.role === 'tester') {
        ctx.save();
        ctx.translate(0, 27);
        ctx.fillStyle = '#ffd052';
        ctx.strokeStyle = '#9c6308';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0, -8);
        ctx.lineTo(7, -4);
        ctx.lineTo(5.5, 4);
        ctx.lineTo(0, 8.5);
        ctx.lineTo(-5.5, 4);
        ctx.lineTo(-7, -4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (this.role === 'vision') {
        this.drawFourPointStar(ctx, 0, -46 + Math.sin(this.phase * 4) * 1.5, 8.5, '#ff88c0');
      } else if (this.role === 'scribe') {
        ctx.save();
        ctx.translate(38, -22 + Math.sin(this.phase * 3) * 3);
        ctx.rotate(0.45);
        ctx.fillStyle = '#e8f4ff';
        ctx.beginPath();
        ctx.ellipse(0, 0, 5, 13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#486c9a';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, 12);
        ctx.lineTo(0, -11);
        ctx.stroke();
        ctx.restore();
      } else if (this.role === 'marketer') {
        ctx.save();
        ctx.translate(39, -16 + Math.sin(this.phase * 4.2) * 2.5);
        ctx.rotate(-0.25);
        ctx.fillStyle = '#ff7b54';
        ctx.strokeStyle = '#7d2810';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-8, -3);
        ctx.lineTo(8, -9);
        ctx.lineTo(8, 9);
        ctx.lineTo(-8, 3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffd55c';
        ctx.beginPath();
        ctx.arc(10, 0, 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Animated mouth
      this.drawMouth(ctx);

      // Little floating nub paws (wave when greeting / speaking!)
      const isWaving = this.waveTimer > 0 || this.state === 'speaking';
      const rightPawX = isWaving ? 41 + Math.sin(this.phase * 8.5) * 4.5 : 31;
      const rightPawY = isWaving ? 2 + Math.cos(this.phase * 8.5) * 5 : 22;
      const leftPawX = this.state === 'thinking' ? -15 : this.state === 'listening' ? -33 : -31;
      const leftPawY = this.state === 'thinking' ? 14 : this.state === 'listening' ? 16 : 22;

      const drawPaw = (px, py, rot) => {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(rot);
        ctx.fillStyle = rgba(this.colors.bodyTop, 0.96);
        ctx.beginPath();
        ctx.ellipse(0, 0, 7.6, 5.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      drawPaw(leftPawX, leftPawY, -0.35);
      drawPaw(rightPawX, rightPawY, isWaving ? -0.9 : 0.35);

      ctx.restore(); // end main body
      } // end default creature branch

      // Floating thought dots when thinking
      if (this.state === 'thinking') {
        for (let i = 0; i < 3; i++) {
          const dy = Math.sin(this.phase * 4.2 - i * 0.8) * 3.5;
          ctx.fillStyle = rgba(this.colors.accent, 0.65 + i * 0.14);
          ctx.beginPath();
          ctx.arc(36 + i * 10, -44 - i * 7 + dy, 3.2 + i * 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Drifting zZz when napping in idle Buddy mode
      if (this.state === 'sleep') {
        ctx.save();
        ctx.font = 'bold 12px system-ui, sans-serif';
        for (let i = 0; i < 3; i++) {
          const t = (this.phase * 0.9 + i * 0.33) % 1;
          ctx.fillStyle = rgba(this.colors.accent, Math.sin(t * Math.PI) * 0.9);
          ctx.fillText(i === 2 ? 'Z' : 'z', 28 + t * 24 + i * 4, -26 - t * 34);
        }
        ctx.restore();
      }

      // Floating sparkles when happy / speaking
      for (const s of this.sparkles) {
        const a = Math.max(0, 1 - s.life / s.maxLife);
        this.drawFourPointStar(ctx, s.x, s.y + bob * 0.4, s.size * (0.6 + a * 0.5), rgba(this.colors.accent, a));
      }

      ctx.restore();
    }
  }

  window.HolographicOrb = HolographicOrb;
})();
