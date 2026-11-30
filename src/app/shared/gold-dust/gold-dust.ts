import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';

interface DustMote {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  baseAlpha: number;
  phase: number;
  speed: number;
  shade: string;
}

const MOTES = 40;
const GOLD_SHADES = ['196,154,85', '212,170,107', '230,200,135', '241,228,209'];

/**
 * A few dozen gold dots drifting slowly over the dashboard.
 * Fixed canvas, pointer-events none, z-index 2 (above the cards, far below
 * the sticky topbar at 1030 and modals/toasts at 2000).
 *
 * Why this version exists: two live verifications measured ~0 px changed
 * over 6–10s even though the loop code looked right. Three real causes:
 * 1. The motes faded to near-zero alpha (the twinkle factor
 *    0.55 + 0.45·sin bottoms out at 0.1, so alpha fell to ~0.02) and were
 *    tiny (r ≤ 3.2px) — most dots spent most of their life below what a
 *    screenshot pixel-diff can register, so the drift was unmeasurable
 *    even while positions changed. Now the fade floor is 0.5× base
 *    (alpha never drops below ~0.18), radius is 2.5–4.5px, base alpha is
 *    0.35–0.65 and drift is ~15–30 px/s.
 * 2. The loop had no self-healing: if a hidden-tab cancel or an exception
 *    ever stopped it, nothing restarted it. The frame body is now wrapped
 *    so rAF is always re-armed, and a 2s watchdog restarts the loop if no
 *    frame has run.
 * 3. Under prefers-reduced-motion the component returned before painting
 *    a single frame, leaving a transparent canvas. It now paints one
 *    static frame first (dots visible, no drift), matching the other
 *    effects, which skip animation under reduced motion.
 */
@Component({
  selector: 'app-gold-dust',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<canvas #canvas class="gold-dust" aria-hidden="true"></canvas>`,
  styles: `
    .gold-dust {
      position: fixed;
      inset: 0;
      pointer-events: none;
      /* Above the cards (positioned, z-index auto); the sticky topbar (1030),
         modals and toasts (2000) stay above the dust. */
      z-index: 2;
    }
  `,
})
export class GoldDustComponent implements AfterViewInit {
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly destroyRef = inject(DestroyRef);
  private raf = 0;
  private watchdog = 0;
  private lastFrame = 0;

  ngAfterViewInit(): void {
    const canvas = this.canvas().nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let motes: DustMote[] = [];

    // Visible by construction: radius 2.5–4.5px, base alpha 0.35–0.65,
    // drift ~15–30 px/s. The twinkle never fades a mote below half its
    // base alpha, so dots stay measurable for their whole life.
    const newMote = (): DustMote => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: 2.5 + Math.random() * 2,
      vx: (Math.random() - 0.5) * 1.0,
      vy: -(0.15 + Math.random() * 0.35),
      baseAlpha: 0.35 + Math.random() * 0.3,
      phase: Math.random() * Math.PI * 2,
      speed: 0.4 + Math.random() * 0.8,
      shade: GOLD_SHADES[Math.floor(Math.random() * GOLD_SHADES.length)],
    });

    const resize = () => {
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Keep the existing motes (clamped to the new viewport) so a resize
      // never teleports the dots; only seed them on first run.
      if (motes.length === 0) motes = Array.from({ length: MOTES }, newMote);
      else
        for (const m of motes) {
          m.x = Math.min(Math.max(m.x, 0), window.innerWidth);
          m.y = Math.min(Math.max(m.y, 0), window.innerHeight);
        }
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = (now: number) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);
      const t = now / 1000;
      for (const m of motes) {
        const alpha = m.baseAlpha * (0.75 + 0.25 * Math.sin(t * m.speed + m.phase));
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${m.shade},${alpha.toFixed(3)})`;
        ctx.fill();
      }
    };

    // Same convention as the counters and the confetti: no animation under
    // prefers-reduced-motion — but the dots are still painted once, so the
    // canvas is never transparent.
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let last = performance.now();
    const tick = (now: number) => {
      try {
        const dt = Math.min(50, now - last);
        last = now;
        const w = window.innerWidth;
        const h = window.innerHeight;
        for (const m of motes) {
          m.x += (m.vx * dt) / 16;
          m.y += (m.vy * dt) / 16;
          if (m.y < -4) {
            m.y = h + 4;
            m.x = Math.random() * w;
          }
          if (m.x < -4) m.x = w + 4;
          if (m.x > w + 4) m.x = -4;
        }
        draw(now);
        this.lastFrame = now;
      } finally {
        // Always re-arm: an exception in one frame must never kill the loop.
        if (!reduced) this.raf = requestAnimationFrame(tick);
      }
    };

    const start = () => {
      if (reduced) return;
      cancelAnimationFrame(this.raf);
      last = performance.now();
      this.raf = requestAnimationFrame(tick);
    };
    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
      } else {
        start();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    // Paint one frame immediately so the dots exist even before the first
    // rAF callback — and so the canvas is never transparent, including
    // under prefers-reduced-motion (where the dots stay static).
    draw(performance.now());
    this.lastFrame = performance.now();

    if (!reduced) {
      this.raf = requestAnimationFrame(tick);
      // Watchdog: if no frame has run for 2s (loop stalled for any reason),
      // restart it. Cheap (one check every 2s) and self-cancelling on destroy.
      this.watchdog = window.setInterval(() => {
        if (!document.hidden && performance.now() - this.lastFrame > 2000) start();
      }, 2000);
    }

    this.destroyRef.onDestroy(() => {
      cancelAnimationFrame(this.raf);
      window.clearInterval(this.watchdog);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    });
  }
}
