import {
  Directive,
  ElementRef,
  effect,
  inject,
  input,
} from '@angular/core';

/**
 * Replays a CSS keyframe animation class whenever the bound value changes,
 * and cleans up the class once the animation finishes so ancestor elements
 * never retain transform/filter containing blocks for fixed modals.
 */
@Directive({
  selector: '[tAnimateOnChange]',
  standalone: true,
})
export class AnimateOnChangeDirective {
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly value = input<unknown>(undefined, { alias: 'tAnimateOnChange' });
  readonly animateClass = input<string>('t-text-swap', { alias: 'tAnimateClass' });
  readonly truthyOnly = input<boolean>(false, { alias: 'tAnimateTruthyOnly' });

  private initialized = false;
  private previousValue: unknown = undefined;
  private activeClasses: string[] = [];
  private cleanupListener: (() => void) | null = null;

  constructor() {
    effect(() => {
      const next = this.value();
      const cssClass = this.animateClass();

      if (!this.initialized) {
        this.initialized = true;
        this.previousValue = next;
        if (this.truthyOnly() && next) {
          this.replay(cssClass);
        }
        return;
      }

      if (Object.is(next, this.previousValue)) {
        return;
      }

      this.previousValue = next;

      if (this.truthyOnly() && !next) {
        return;
      }

      this.replay(cssClass);
    });
  }

  private replay(cssClass: string): void {
    const el = this.host.nativeElement;
    if (!el || !cssClass) return;

    this.clearActiveClasses(el);

    const classes = cssClass.split(/\s+/).filter(Boolean);
    if (classes.length === 0) return;

    // Force reflow so the browser restarts the CSS keyframe cleanly.
    void el.offsetWidth;
    el.classList.add(...classes);
    this.activeClasses = classes;

    const onFinish = (event: AnimationEvent) => {
      if (event.target !== el) return;
      this.clearActiveClasses(el);
    };

    el.addEventListener('animationend', onFinish);
    el.addEventListener('animationcancel', onFinish);
    this.cleanupListener = () => {
      el.removeEventListener('animationend', onFinish);
      el.removeEventListener('animationcancel', onFinish);
    };
  }

  private clearActiveClasses(el: HTMLElement): void {
    if (this.cleanupListener) {
      this.cleanupListener();
      this.cleanupListener = null;
    }
    if (this.activeClasses.length > 0) {
      el.classList.remove(...this.activeClasses);
      this.activeClasses = [];
    }
  }
}
