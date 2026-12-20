'use client';

import { useEffect, useRef, type ReactNode } from 'react';

interface NativeModalDialogProps {
  open: boolean;
  onClose: () => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  className?: string;
  children: ReactNode;
}

export function NativeModalDialog({
  open,
  onClose,
  ariaLabel,
  ariaLabelledBy,
  className = '',
  children,
}: NativeModalDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          dialog.setAttribute('open', '');
        }
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Fallback light-dismiss for browsers without `closedby="any"` support (e.g., Safari)
  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    const dialog = ref.current;
    if (!dialog || e.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const clickedOutside =
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom;
    if (clickedOutside) {
      dialog.close();
    }
  };

  return (
    <dialog
      ref={ref}
      // @ts-expect-error closedby is a modern HTML standard attribute supported in Chromium
      closedby="any"
      aria-label={ariaLabelledBy ? undefined : ariaLabel}
      aria-labelledby={ariaLabelledBy}
      onClose={onClose}
      onClick={handleBackdropClick}
      className={`re-native-dialog ${className}`}
    >
      {open ? children : null}
    </dialog>
  );
}
