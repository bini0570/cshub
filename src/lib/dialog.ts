const closeGeneration = new WeakMap<HTMLDialogElement, number>();
let cachedDisplayTransition: boolean | undefined;

function canTransitionDisplay(): boolean {
  if (cachedDisplayTransition !== undefined) return cachedDisplayTransition;
  if (
    typeof window === 'undefined' ||
    !window.CSS?.supports?.('transition-behavior', 'allow-discrete') ||
    !document.body
  ) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  void getComputedStyle(probe).display;
  probe.style.display = 'none';
  cachedDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return cachedDisplayTransition;
}

export function supportsTopLayerExit(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.CSS?.supports?.('overlay', 'auto')) &&
    canTransitionDisplay()
  );
}

/**
 * Cancels any pending exit transition on a dialog so rapid close/reopen never auto-closes it.
 */
export function cancelDialogClosing(dialog: HTMLDialogElement): void {
  const nextGen = (closeGeneration.get(dialog) ?? 0) + 1;
  closeGeneration.set(dialog, nextGen);
  dialog.removeAttribute('data-closing');
}

/**
 * Smoothly closes a native modal <dialog>, filtering out infinite spinner animations
 * and guarding against close/reopen races across Safari/Firefox/Chrome.
 */
export async function closeDialogSmoothly(dialog: HTMLDialogElement): Promise<void> {
  if (!dialog.open) return;

  const gen = (closeGeneration.get(dialog) ?? 0) + 1;
  closeGeneration.set(dialog, gen);

  if (!supportsTopLayerExit()) {
    dialog.setAttribute('data-closing', '');
    const finiteAnimations = dialog
      .getAnimations({ subtree: true })
      .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);

    if (finiteAnimations.length > 0) {
      await Promise.race([
        Promise.allSettled(finiteAnimations.map((a) => a.finished)),
        new Promise<void>((resolve) => window.setTimeout(resolve, 350)),
      ]);
    }
    if (closeGeneration.get(dialog) !== gen || !dialog.hasAttribute('data-closing')) {
      return;
    }
    dialog.removeAttribute('data-closing');
  }

  if (dialog.open && closeGeneration.get(dialog) === gen) {
    dialog.close();
  }
}

/**
 * Attaches light-dismiss pointer fallback only for browsers lacking native `closedby`.
 * Requires both pointerdown and pointerup outside the dialog box and clears state on pointercancel.
 */
export function attachLightDismissFallback(
  dialog: HTMLDialogElement,
  onDismiss: () => void
): () => void {
  if (typeof HTMLDialogElement === 'undefined' || 'closedBy' in HTMLDialogElement.prototype) {
    return () => {};
  }

  const isOutside = (event: PointerEvent): boolean => {
    const r = dialog.getBoundingClientRect();
    return (
      event.clientX < r.left ||
      event.clientX > r.right ||
      event.clientY < r.top ||
      event.clientY > r.bottom
    );
  };

  let pressedOutside = false;
  const onPointerDown = (event: PointerEvent) => {
    pressedOutside = isOutside(event);
  };
  const onPointerUp = (event: PointerEvent) => {
    if (pressedOutside && isOutside(event)) {
      onDismiss();
    }
    pressedOutside = false;
  };
  const onPointerCancel = () => {
    pressedOutside = false;
  };

  dialog.addEventListener('pointerdown', onPointerDown);
  dialog.addEventListener('pointerup', onPointerUp);
  dialog.addEventListener('pointercancel', onPointerCancel);

  return () => {
    dialog.removeEventListener('pointerdown', onPointerDown);
    dialog.removeEventListener('pointerup', onPointerUp);
    dialog.removeEventListener('pointercancel', onPointerCancel);
  };
}
