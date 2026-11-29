import { Injectable, signal } from '@angular/core';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  /** Renders the confirm button in red for destructive actions. */
  danger?: boolean;
}

/** Programmatic confirmation dialog; rendered once by ConfirmHost in the root component. */
@Injectable({ providedIn: 'root' })
export class DialogService {
  readonly current = signal<ConfirmOptions | null>(null);
  private resolver: ((confirmed: boolean) => void) | null = null;

  confirm(options: ConfirmOptions): Promise<boolean> {
    this.resolve(false);
    this.current.set(options);
    return new Promise((resolve) => (this.resolver = resolve));
  }

  resolve(confirmed: boolean): void {
    this.current.set(null);
    const resolver = this.resolver;
    this.resolver = null;
    resolver?.(confirmed);
  }
}
