import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  output,
  signal,
  viewChild,
} from '@angular/core';

/** Minimal shape of the native BarcodeDetector API (Chrome/Edge on Android). */
interface NativeBarcodeDetector {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue: string }>>;
}

type NativeBarcodeDetectorCtor = new (options: {
  formats: string[];
}) => NativeBarcodeDetector;

type ScanStatus =
  | 'starting'
  | 'scanning'
  | 'denied'
  | 'nocamera'
  | 'unsupported'
  | 'error';

const SCAN_FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'qr_code',
];

const STATUS_MESSAGES: Record<ScanStatus, string> = {
  starting: 'جارٍ تشغيل الكاميرا…',
  scanning: 'وجّه الكاميرا نحو الباركود',
  denied: 'تم رفض إذن الكاميرا — فعّل الإذن من إعدادات المتصفح ثم حاول مجدداً',
  nocamera: 'لا توجد كاميرا متاحة على هذا الجهاز',
  unsupported: 'هذا المتصفح لا يدعم المسح بالكاميرا — استخدم البحث وكتابة الباركود',
  error: 'تعذّر تشغيل الكاميرا — تحقق من الإذن وحاول مجدداً',
};

/**
 * Live camera barcode scanner. Uses the native BarcodeDetector API when the
 * browser has it (Chrome on Android) and falls back to @zxing/browser.
 * The camera stream is always stopped when a barcode is found, when the
 * scanner is closed, or when the component is destroyed.
 */
@Component({
  selector: 'app-barcode-scanner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="scanner-overlay" role="dialog" aria-label="مسح باركود">
      <div class="scanner-card">
        <div class="scanner-head">
          <h5><i class="bi bi-upc-scan me-1"></i>مسح باركود بالكاميرا</h5>
          <button type="button" class="btn-close" aria-label="إغلاق" (click)="close()"></button>
        </div>
        @if (status() === 'scanning' || status() === 'starting') {
          <div class="scanner-view">
            <video #video muted playsinline autoplay></video>
            <div class="scan-frame"></div>
          </div>
        }
        <p class="scanner-message">{{ STATUS_MESSAGES[status()] }}</p>
        <div class="d-flex justify-content-end">
          <button type="button" class="btn btn-light" (click)="close()">إغلاق</button>
        </div>
      </div>
    </div>
  `,
  styles: `
    .scanner-overlay {
      position: fixed;
      inset: 0;
      z-index: 3000;
      background: rgba(5, 7, 14, 0.78);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1rem;
    }
    .scanner-card {
      width: min(480px, 100%);
      background: var(--surface-1, #261d17);
      color: var(--vanilla, #f1e4d1);
      border: 1px solid var(--border, #49382b);
      border-radius: 1rem;
      padding: 1.25rem;
      box-shadow: 0 28px 90px rgba(0, 0, 0, 0.62);
    }
    .scanner-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 1rem;
    }
    .scanner-head h5 {
      margin: 0;
      font-weight: 700;
    }
    .scanner-view {
      position: relative;
      border-radius: 0.75rem;
      overflow: hidden;
      background: #17110d;
      aspect-ratio: 4 / 3;
    }
    .scanner-view video {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .scan-frame {
      position: absolute;
      inset: 12% 10%;
      border: 2px solid var(--gold, #c49a55);
      border-radius: 0.75rem;
      box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.35);
      pointer-events: none;
    }
    .scanner-message {
      margin: 1rem 0;
      text-align: center;
      font-weight: 600;
    }
    .btn-close {
      filter: invert(1) grayscale(1);
    }
  `,
})
export class BarcodeScanner implements AfterViewInit, OnDestroy {
  readonly scanned = output<string>();
  readonly closed = output<void>();

  protected readonly STATUS_MESSAGES = STATUS_MESSAGES;
  protected readonly status = signal<ScanStatus>('starting');

  private readonly video =
    viewChild.required<ElementRef<HTMLVideoElement>>('video');

  private stream: MediaStream | null = null;
  private detector: NativeBarcodeDetector | null = null;
  private zxingReader: any = null;
  private raf = 0;
  private lastDetectAt = 0;
  private stopped = false;

  ngAfterViewInit(): void {
    void this.start();
  }

  ngOnDestroy(): void {
    this.stop();
  }

  close(): void {
    this.stop();
    this.closed.emit();
  }

  private async start(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.fail('unsupported');
      return;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
    } catch (err) {
      const name = (err as { name?: string })?.name ?? '';
      if (name === 'NotAllowedError' || name === 'SecurityError') this.fail('denied');
      else if (name === 'NotFoundError' || name === 'OverconstrainedError')
        this.fail('nocamera');
      else this.fail('error');
      return;
    }
    const video = this.video().nativeElement;
    video.srcObject = this.stream;
    try {
      await video.play();
    } catch {
      this.fail('error');
      return;
    }
    this.status.set('scanning');
    const Detector = (window as unknown as { BarcodeDetector?: NativeBarcodeDetectorCtor })
      .BarcodeDetector;
    if (Detector) {
      try {
        this.detector = new Detector({ formats: SCAN_FORMATS });
      } catch {
        this.detector = null;
      }
    }
    if (this.detector) {
      this.detectLoop();
    } else {
      await this.startZxing();
    }
  }

  /** Native detection loop, throttled to about 7 frames per second. */
  private detectLoop(): void {
    if (this.stopped) return;
    const detector = this.detector;
    const video = this.video().nativeElement;
    const now = performance.now();
    if (detector && video.readyState >= 2 && now - this.lastDetectAt > 140) {
      this.lastDetectAt = now;
      detector
        .detect(video)
        .then((codes) => {
          if (this.stopped) return;
          const code = codes?.[0]?.rawValue?.trim();
          if (code) this.onCode(code);
          else this.raf = requestAnimationFrame(() => this.detectLoop());
        })
        .catch(() => {
          if (!this.stopped) this.raf = requestAnimationFrame(() => this.detectLoop());
        });
    } else {
      this.raf = requestAnimationFrame(() => this.detectLoop());
    }
  }

  /** @zxing/browser fallback for browsers without BarcodeDetector (e.g. Safari). */
  private async startZxing(): Promise<void> {
    try {
      const { BrowserMultiFormatReader } = await import('@zxing/browser');
      if (this.stopped || !this.stream) return;
      this.zxingReader = new BrowserMultiFormatReader();
      void this.zxingReader
        .decodeFromStream(
          this.stream,
          this.video().nativeElement,
          (result: any) => {
            if (this.stopped) return;
            const code = result?.getText?.()?.trim() as string | undefined;
            if (code) this.onCode(code);
          },
        )
        .catch(() => {
          if (!this.stopped) this.fail('error');
        });
    } catch {
      if (!this.stopped) this.fail('unsupported');
    }
  }

  private onCode(code: string): void {
    if (this.stopped) return;
    this.stop();
    this.scanned.emit(code);
  }

  private fail(status: Exclude<ScanStatus, 'starting' | 'scanning'>): void {
    this.stop();
    this.status.set(status);
  }

  /** Stops the detection loop, the ZXing reader and every camera track. */
  private stop(): void {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    try {
      this.zxingReader?.reset();
    } catch {
      // Reader already stopped.
    }
    this.zxingReader = null;
    this.detector = null;
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }
}
