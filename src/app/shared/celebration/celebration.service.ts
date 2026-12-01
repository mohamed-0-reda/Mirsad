import { Injectable, signal } from '@angular/core';

/** Colourful confetti (orange / blue / pink / teal / amber) — matches the new palette. */
const CONFETTI_COLORS = ['#f97316', '#2563eb', '#ec4899', '#14b8a6', '#f59e0b'];
const SOUND_KEY = 'mirsad.soundEnabled';
const BURST_MS = 1000;

/**
 * Colourful celebration burst + soft success chime for user-initiated saves.
 * Best-effort by design: a failure here must never break the save flow.
 */
@Injectable({ providedIn: 'root' })
export class CelebrationService {
  readonly soundEnabled = signal(this.readSoundPreference());
  private audio: AudioContext | null = null;

  /** Colourful confetti burst + chime. Safe to call on every successful save. */
  celebrate(): void {
    this.burst();
    this.chime();
  }

  /**
   * Brief (~1s) colourful confetti burst from the centre of the viewport.
   * Non-blocking (pointer-events: none), removed when done, skipped entirely
   * when the user prefers reduced motion.
   */
  burst(): void {
    if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    // z-index 2100: above the modal (2000), its backdrop (1990) and the
    // toasts (2000). celebrate() is called before the save modal closes, so
    // at 1900 the whole 1s burst used to run hidden behind the backdrop.
    canvas.style.cssText =
      'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2100;';
    document.body.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      canvas.remove();
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.scale(dpr, dpr);
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2 - 40;
    const pieces = Array.from({ length: 70 }, () => {
      const angle = Math.random() * Math.PI * 2;
      const speed = 3 + Math.random() * 7;
      return {
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 3,
        size: 3 + Math.random() * 4,
        color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.3,
      };
    });
    const start = performance.now();
    const tick = (now: number) => {
      const elapsed = now - start;
      const p = Math.min(1, elapsed / BURST_MS);
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      for (const piece of pieces) {
        piece.vy += 0.14;
        piece.x += piece.vx;
        piece.y += piece.vy;
        piece.rot += piece.vr;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - p);
        ctx.translate(piece.x, piece.y);
        ctx.rotate(piece.rot);
        ctx.fillStyle = piece.color;
        ctx.fillRect(-piece.size / 2, -piece.size / 2, piece.size, piece.size * 0.6);
        ctx.restore();
      }
      if (p < 1) requestAnimationFrame(tick);
      else canvas.remove();
    };
    requestAnimationFrame(tick);
  }

  /**
   * Short soft chime (Web Audio oscillator, no audio file). Plays only on
   * user-initiated saves, never on page load; muted via the Settings toggle.
   */
  chime(): void {
    if (!this.soundEnabled()) return;
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.audio ??= new Ctor();
      const ctx = this.audio;
      const play = () => {
        // C5 – E5 – G5, soft arpeggio.
        const notes = [523.25, 659.25, 783.99];
        notes.forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.value = freq;
          const t = ctx.currentTime + i * 0.09;
          gain.gain.setValueAtTime(0, t);
          gain.gain.linearRampToValueAtTime(0.12, t + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.55);
        });
      };
      if (ctx.state === 'suspended') void ctx.resume().then(play).catch(() => undefined);
      else play();
    } catch {
      // Sound is best-effort; ignore failures.
    }
  }

  setSoundEnabled(enabled: boolean): void {
    this.soundEnabled.set(enabled);
    try {
      localStorage.setItem(SOUND_KEY, enabled ? '1' : '0');
    } catch {
      // Private mode etc. — the in-memory signal still works for this session.
    }
  }

  private readSoundPreference(): boolean {
    try {
      return localStorage.getItem(SOUND_KEY) !== '0';
    } catch {
      return true;
    }
  }
}
