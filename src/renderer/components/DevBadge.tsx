"use client";

import React from 'react';
import { useClientValue } from '@/lib/useClientValue';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const isStubActive = () => !!(window as any).__TP_STUB_ACTIVE;

export default function DevBadge() {
  // The stub sets its flag in an effect; React re-reads the value after mount and picks it up
  const active = useClientValue(isStubActive, false);

  if (!active) return null;

  return (
    <div style={{ position: 'fixed', top: 12, right: 500, background: '#ffcc00', padding: '6px 10px', borderRadius: 6, zIndex: 9999, boxShadow: '0 2px 6px rgba(0,0,0,0.2)' }}>
      Dev Stub Active
    </div>
  );
}
