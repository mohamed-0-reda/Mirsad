import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  forwardRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { CompaniesService } from '../../core/companies.service';
import { Company } from '../../core/models';
import { normalizeAr } from '../../core/util';

interface PanelStyle {
  top: string;
  left: string;
  width: string;
  maxHeight: string;
}

/**
 * Shared supplier picker: a text field with live substring suggestions.
 *
 * - Matching is SUBSTRING (contains) on Arabic-normalised names
 *   (أ/إ/آ → ا، ى → ي، ة → ه، no diacritics), so typing "د" shows every
 *   supplier whose name contains "د" anywhere.
 * - Implements ControlValueAccessor, so it drops into the existing
 *   template-driven forms with [(ngModel)] + `required` exactly like the
 *   old <select> (the model value is the supplier id).
 * - The suggestion panel is `position: fixed` and positioned from the
 *   input's bounding rect, so it is never clipped by a modal body or a
 *   scrollable container; it opens upward when there is not enough room
 *   below and reserves room for the mobile bottom nav.
 */
@Component({
  selector: 'app-company-autocomplete',
  templateUrl: './company-autocomplete.html',
  styleUrl: './company-autocomplete.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => CompanyAutocompleteComponent),
      multi: true,
    },
  ],
  host: {
    '(document:click)': 'onDocumentClick($event)',
  },
})
export class CompanyAutocompleteComponent implements ControlValueAccessor {
  readonly placeholder = input('اكتب اسم المورد…');
  readonly ariaLabel = input('المورد');
  readonly inputId = input<string | undefined>(undefined);

  private readonly companiesSvc = inject(CompaniesService);
  private readonly hostEl = inject(ElementRef<HTMLElement>);
  private readonly destroyRef = inject(DestroyRef);

  readonly companies = this.companiesSvc.companies;

  private readonly inputRef = viewChild<ElementRef<HTMLInputElement>>('input');

  /** Selected company id — the model value (same as the old select's value). */
  readonly value = signal('');
  /** Text shown in the input (typed query, or the selected supplier's name). */
  readonly query = signal('');
  readonly open = signal(false);
  readonly activeIndex = signal(-1);
  readonly disabledState = signal(false);
  readonly inputFocused = signal(false);
  /** Set on blur: drives the red border for a required-but-empty control. */
  readonly touchedState = signal(false);
  readonly panelStyle = signal<PanelStyle>({
    top: '0',
    left: '0',
    width: '100%',
    maxHeight: '264px',
  });

  readonly filtered = computed(() => {
    const q = normalizeAr(this.query());
    const list = this.companies();
    if (!q) return list;
    return list.filter((c) => normalizeAr(c.name).includes(q));
  });

  readonly selectedName = computed(() => {
    const id = this.value();
    return id ? this.companies().find((c) => c.id === id)?.name ?? '' : '';
  });

  private onChange: (value: string) => void = () => {};
  private onTouched: () => void = () => {};
  private readonly onScrollResize = () => this.reposition();

  constructor() {
    // Keep the visible text in sync with the selected supplier — including
    // when the supplier list loads after the value was already written
    // (e.g. opening the edit form). Suspended while the user is typing.
    effect(
      () => {
        const name = this.selectedName();
        if (!this.inputFocused() && this.query() !== name) this.query.set(name);
      },
      { allowSignalWrites: true },
    );
    document.addEventListener('scroll', this.onScrollResize, true);
    window.addEventListener('resize', this.onScrollResize);
    this.destroyRef.onDestroy(() => {
      document.removeEventListener('scroll', this.onScrollResize, true);
      window.removeEventListener('resize', this.onScrollResize);
    });
  }

  // ----- ControlValueAccessor -----
  writeValue(id: string | null): void {
    this.value.set(id ?? '');
  }
  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(disabled: boolean): void {
    this.disabledState.set(disabled);
  }

  /**
   * Red border when the control is required, the user left it empty and
   * already blurred it. (Deliberately NOT read from NgControl: injecting
   * NgControl here created a circular DI dependency with NgModel that
   * crashed every page using this picker.)
   */
  isInvalid(): boolean {
    return (
      this.hostEl.nativeElement.hasAttribute('required') &&
      this.touchedState() &&
      !this.value()
    );
  }

  // ----- interaction -----
  onFocus(): void {
    this.inputFocused.set(true);
    this.openPanel();
  }

  onInput(text: string): void {
    this.query.set(text);
    this.activeIndex.set(-1);
    this.openPanel();
  }

  onBlur(): void {
    this.inputFocused.set(false);
    this.touchedState.set(true);
    this.onTouched();
    this.revertQuery();
  }

  onKeydown(event: KeyboardEvent): void {
    const list = this.filtered();
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!this.open()) {
        this.openPanel();
        return;
      }
      this.activeIndex.set(list.length ? (this.activeIndex() + 1) % list.length : -1);
      this.scrollActiveIntoView();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!this.open()) return;
      this.activeIndex.set(
        list.length ? (this.activeIndex() - 1 + list.length) % list.length : -1,
      );
      this.scrollActiveIntoView();
    } else if (event.key === 'Enter') {
      if (this.open()) {
        // Never let Enter submit the surrounding form while choosing.
        event.preventDefault();
        const active = this.activeIndex() >= 0 ? list[this.activeIndex()] : undefined;
        if (active) this.select(active);
        else if (list.length === 1) this.select(list[0]);
      }
    } else if (event.key === 'Escape') {
      if (this.open()) {
        event.preventDefault();
        this.closePanel();
      }
    }
  }

  onDocumentClick(event: MouseEvent): void {
    if (!this.hostEl.nativeElement.contains(event.target as Node)) this.closePanel();
  }

  select(company: Company): void {
    this.setValue(company.id);
    this.query.set(company.name);
    this.closePanel();
    this.inputRef()?.nativeElement.focus();
  }

  clear(event?: MouseEvent): void {
    event?.preventDefault();
    this.setValue('');
    this.query.set('');
    this.activeIndex.set(-1);
    this.openPanel();
    this.inputRef()?.nativeElement.focus();
  }

  togglePanel(event: MouseEvent): void {
    event.preventDefault();
    if (this.open()) {
      this.closePanel();
    } else {
      this.openPanel();
      this.inputRef()?.nativeElement.focus();
    }
  }

  private setValue(id: string): void {
    if (this.value() === id) return;
    this.value.set(id);
    this.onChange(id);
  }

  /**
   * Typing that never became a selection reverts: an exact name adopts its
   * supplier, an empty field clears the selection, anything else goes back
   * to the previously selected name (or '').
   */
  private revertQuery(): void {
    const q = normalizeAr(this.query());
    const name = this.selectedName();
    if (!q) {
      if (this.value()) this.setValue('');
      this.query.set('');
      return;
    }
    const exact = this.companies().find((c) => normalizeAr(c.name) === q);
    if (exact) {
      if (this.value() !== exact.id) this.setValue(exact.id);
      this.query.set(exact.name);
      return;
    }
    this.query.set(name);
  }

  private openPanel(): void {
    if (this.disabledState()) return;
    this.open.set(true);
    this.reposition();
  }

  private closePanel(): void {
    this.open.set(false);
    this.activeIndex.set(-1);
  }

  private reposition(): void {
    if (!this.open()) return;
    const input = this.inputRef()?.nativeElement;
    if (!input) return;
    const rect = input.getBoundingClientRect();
    // The input scrolled out of view: hide the panel instead of floating it.
    if (rect.bottom < 0 || rect.top > window.innerHeight) {
      this.closePanel();
      return;
    }
    const width = Math.max(rect.width, 200);
    let left = rect.left;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    const reserveBottom = 96; // mobile bottom nav + safe area
    const spaceBelow = window.innerHeight - rect.bottom - reserveBottom;
    const spaceAbove = rect.top - 8;
    const max = 264;
    if (spaceBelow >= 160 || spaceBelow >= spaceAbove) {
      this.panelStyle.set({
        top: `${rect.bottom + 4}px`,
        left: `${left}px`,
        width: `${width}px`,
        maxHeight: `${Math.max(120, Math.min(max, spaceBelow - 4))}px`,
      });
    } else {
      const h = Math.max(120, Math.min(max, spaceAbove - 4));
      this.panelStyle.set({
        top: `${rect.top - 4 - h}px`,
        left: `${left}px`,
        width: `${width}px`,
        maxHeight: `${h}px`,
      });
    }
  }

  private scrollActiveIntoView(): void {
    // After the active row renders, keep it visible inside the panel list.
    requestAnimationFrame(() => {
      const el = this.hostEl.nativeElement.querySelector('.company-option.active');
      el?.scrollIntoView({ block: 'nearest' });
    });
  }

  /** Split a name around the matched query (same-length normalisation only). */
  highlight(name: string): { before: string; match: string; after: string } | null {
    const q = normalizeAr(this.query());
    if (!q) return null;
    const n = normalizeAr(name);
    if (n.length !== name.length) return null;
    const i = n.indexOf(q);
    if (i < 0) return null;
    return {
      before: name.slice(0, i),
      match: name.slice(i, i + q.length),
      after: name.slice(i + q.length),
    };
  }
}
