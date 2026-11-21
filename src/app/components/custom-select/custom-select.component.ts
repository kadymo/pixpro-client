import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostListener,
  computed,
  effect,
  forwardRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

export interface SelectOption<T = unknown> {
  value: T;
  label: string;
}

const NO_INPUT_VALUE = Symbol('NO_INPUT_VALUE');

@Component({
  selector: 'app-select',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => CustomSelectComponent),
      multi: true,
    },
  ],
  template: `
    <div class="relative w-full">
      <button
        type="button"
        role="combobox"
        [attr.id]="controlId() ?? null"
        [attr.data-testid]="testId() ?? null"
        [attr.aria-expanded]="isOpen()"
        aria-haspopup="listbox"
        [disabled]="isDisabled()"
        (click)="toggle()"
        (keydown)="onTriggerKeydown($event)"
        class="w-full flex items-center justify-between gap-2 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-left text-sm font-normal text-neutral-900 shadow-sm transition-colors hover:border-neutral-400 focus:border-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900/10 disabled:cursor-not-allowed disabled:bg-neutral-50 disabled:opacity-60"
      >
        <span class="truncate" [class.text-neutral-400]="!selectedOption()">
          {{ selectedOption()?.label ?? placeholder() }}
        </span>
        <svg
          class="w-3.5 h-3.5 text-neutral-500 shrink-0 transition-transform duration-150"
          [class.rotate-180]="isOpen()"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          aria-hidden="true"
        >
          <path
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            d="M19 9l-7 7-7-7"
          />
        </svg>
      </button>

      @if (isOpen()) {
        <ul
          role="listbox"
          class="absolute left-0 right-0 z-50 mt-1.5 max-h-56 min-w-full overflow-auto rounded-xl border border-neutral-200 bg-white p-1 shadow-lg ring-1 ring-black/5"
        >
          @for (opt of options(); track opt.label; let i = $index) {
            <li role="presentation">
              <button
                type="button"
                role="option"
                [attr.aria-selected]="isSelected(opt.value)"
                (click)="selectOption(opt)"
                (mouseenter)="highlightedIndex.set(i)"
                class="w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors"
                [ngClass]="
                  isSelected(opt.value)
                    ? 'bg-neutral-900 text-white font-medium'
                    : highlightedIndex() === i
                      ? 'bg-neutral-100 text-neutral-900'
                      : 'text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900'
                "
              >
                <span class="truncate">{{ opt.label }}</span>
                @if (isSelected(opt.value)) {
                  <svg
                    class="w-3.5 h-3.5 shrink-0"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    aria-hidden="true"
                  >
                    <path
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      stroke-width="2.5"
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                }
              </button>
            </li>
          }
        </ul>
      }
    </div>
  `,
})
export class CustomSelectComponent<T = unknown>
  implements ControlValueAccessor
{
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly options = input<ReadonlyArray<SelectOption<T>>>([]);
  readonly value = input<T | typeof NO_INPUT_VALUE>(NO_INPUT_VALUE);
  readonly disabled = input(false);
  readonly placeholder = input('Selecione...');
  readonly controlId = input<string | undefined>(undefined);
  readonly testId = input<string | undefined>(undefined);

  readonly valueChange = output<T>();

  readonly isOpen = signal(false);
  readonly highlightedIndex = signal(-1);
  private readonly internalValue = signal<T | undefined>(undefined);
  private readonly cvaDisabled = signal(false);

  readonly isDisabled = computed(() => this.disabled() || this.cvaDisabled());

  readonly selectedOption = computed(() => {
    const current = this.internalValue();
    return this.options().find((opt) => Object.is(opt.value, current)) ?? null;
  });

  private onChange: (value: T) => void = () => {};
  private onTouched: () => void = () => {};

  constructor() {
    effect(
      () => {
        const external = this.value();
        if (external !== NO_INPUT_VALUE) {
          this.internalValue.set(external);
        }
      },
      { allowSignalWrites: true },
    );
  }

  writeValue(value: T): void {
    this.internalValue.set(value);
  }

  registerOnChange(fn: (value: T) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.cvaDisabled.set(isDisabled);
    if (isDisabled) {
      this.isOpen.set(false);
    }
  }

  toggle(): void {
    if (this.isDisabled()) return;
    if (this.isOpen()) {
      this.close();
    } else {
      this.open();
    }
  }

  open(): void {
    if (this.isDisabled()) return;
    const currentIdx = this.options().findIndex((opt) =>
      Object.is(opt.value, this.internalValue()),
    );
    this.highlightedIndex.set(currentIdx >= 0 ? currentIdx : 0);
    this.isOpen.set(true);
  }

  close(): void {
    if (!this.isOpen()) return;
    this.isOpen.set(false);
    this.highlightedIndex.set(-1);
    this.onTouched();
  }

  selectOption(opt: SelectOption<T>): void {
    this.internalValue.set(opt.value);
    this.onChange(opt.value);
    this.valueChange.emit(opt.value);
    this.close();
  }

  isSelected(optionValue: T): boolean {
    return Object.is(optionValue, this.internalValue());
  }

  onTriggerKeydown(event: KeyboardEvent): void {
    if (this.isDisabled()) return;
    const opts = this.options();
    if (opts.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!this.isOpen()) {
        this.open();
        return;
      }
      const next = (this.highlightedIndex() + 1) % opts.length;
      this.highlightedIndex.set(next);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!this.isOpen()) {
        this.open();
        return;
      }
      const prev =
        (this.highlightedIndex() - 1 + opts.length) % opts.length;
      this.highlightedIndex.set(prev);
    } else if (event.key === 'Enter' || event.key === ' ') {
      if (this.isOpen()) {
        event.preventDefault();
        const idx = this.highlightedIndex();
        if (idx >= 0 && idx < opts.length) {
          this.selectOption(opts[idx]);
        }
      }
    } else if (event.key === 'Escape' && this.isOpen()) {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.isOpen()) return;
    const target = event.target as Node | null;
    if (target && !this.host.nativeElement.contains(target)) {
      this.close();
    }
  }

  @HostListener('document:keydown.escape')
  onDocumentEscape(): void {
    if (this.isOpen()) {
      this.close();
    }
  }
}
