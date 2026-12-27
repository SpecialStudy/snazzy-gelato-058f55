'use client';

import type { ReactNode } from 'react';
import { AppBottomSheet, SheetFooter } from '@/components/ui/sheet';

/**
 * Dialog wrapper kept for existing call sites. It uses the shared
 * AppBottomSheet shell and automatically wraps actions in SheetFooter so
 * every modal gets the same safe-area, scroll and button layout.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  return (
    <AppBottomSheet
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size={size}
      footer={footer ? <SheetFooter>{footer}</SheetFooter> : undefined}
    >
      {children}
    </AppBottomSheet>
  );
}

export { SheetFooter, SheetFooterButton } from '@/components/ui/sheet';
