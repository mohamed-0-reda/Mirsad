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

const MOTES = 34;
const GOLD_SHADES = ['196,154,85', '212,170,107', '230,200,135', '241,228,209'];

/**
 * A few dozen tiny gold dots drifting slowly over the dashboard.
 * Fixed canvas, pointer-events none, paused when the tab is hidden,
 * not started at all under prefers-reduced-motion. z-index 1 lifts the
 * canvas above the dashboard cards: with no z-index it painted behind them
 * (it is first in the DOM) and the dots were only visible in the gaps
 * between cards, drifting too slowly and faintly to notice.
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
      z-index: 1;
    }
  `,
})
export class GoldDustComponent implements AfterViewInit {
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly destroyRef = inject(DestroyRef);
  private raf = 0;

  ngAfterViewInit(): void {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const canvas = this.canvas().nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    let motes: DustMote[] = [];

    // Faster and more visible than the first pass (vx was ±0.11 px/frame,
    // r 1–2.6, alpha 0.08–0.4): the old dots drifted ~3 px/s, below what a
    // screenshot pixel-diff can pick up. Now ~10–20 px/s.
    const newMote = (): DustMote => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      r: 1.5 + Math.random() * 1.7,
      vx: (Math.random() - 0.5) * 0.64,
      vy: -(0.08 + Math.random() * 0.24),
      baseAlpha: 0.22 + Math.random() * 0.33,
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

    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(50, now - last);
      last = now;
      const w = window.innerWidth;
      const h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);
      const t = now / 1000;
      for (const m of motes) {
        m.x += (m.vx * dt) / 16;
        m.y += (m.vy * dt) / 16;
        if (m.y < -4) {
          m.y = h + 4;
          m.x = Math.random() * w;
        }
        if (m.x < -4) m.x = w + 4;
        if (m.x > w + 4) m.x = -4;
        const alpha = m.baseAlpha * (0.55 + 0.45 * Math.sin(t * m.speed + m.phase));
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${m.shade},${alpha.toFixed(3)})`;
        ctx.fill();
      }
      this.raf = requestAnimationFrame(tick);
    };
    const onVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(this.raf);
      } else {
        last = performance.now();
        this.raf = requestAnimationFrame(tick);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    this.raf = requestAnimationFrame(tick);
    this.destroyRef.onDestroy(() => {
      cancelAnimationFrame(this.raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    });
  }
}
