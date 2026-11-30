'use client';

import React from 'react';
import { SelectMenu } from '@/components/SelectMenu';
import type { SortOrder } from '@/lib/formatters';

const SORT_OPTIONS: Array<{ value: SortOrder; label: string }> = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'updated', label: 'Updated' },
];

interface SortMenuProps {
  value: SortOrder;
  onChange: (value: SortOrder) => void;
  ariaLabel?: string;
  size?: 'sm' | 'md';
}

export function SortMenu({
  value,
  onChange,
  ariaLabel = 'Sort captures',
  size = 'md',
}: SortMenuProps) {
  return (
    <SelectMenu
      value={value}
      options={SORT_OPTIONS}
      onChange={onChange}
      ariaLabel={ariaLabel}
      size={size}
      variant="card"
    />
  );
}
