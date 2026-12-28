/**
 * @jest-environment jsdom
 */
import React, { useEffect } from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { useStoredFlag } from './useStoredFlag';
import DevBadge from '../components/DevBadge';

function Flag({ label }: { label: string }) {
  const [value, setValue] = useStoredFlag('test-flag');
  return <button onClick={() => setValue(!value)}>{`${label}:${value}`}</button>;
}

describe('useStoredFlag', () => {
  beforeEach(() => localStorage.clear());

  test('reads the stored value', () => {
    localStorage.setItem('test-flag', 'true');
    render(<Flag label="a" />);
    expect(screen.getByRole('button').textContent).toBe('a:true');
  });

  test('writing updates localStorage and every reader of the key', () => {
    render(<><Flag label="a" /><Flag label="b" /></>);
    fireEvent.click(screen.getByText('a:false'));
    expect(localStorage.getItem('test-flag')).toBe('true');
    expect(screen.getByText('b:true')).toBeTruthy();
  });
});

describe('DevBadge', () => {
  afterEach(() => { delete (window as { __TP_STUB_ACTIVE?: boolean }).__TP_STUB_ACTIVE; });

  test('shows when a sibling rendered before it sets the flag in an effect', () => {
    // Mirrors the order of DevTPStub and DevBadge in the layout
    function Stub() {
      useEffect(() => { (window as { __TP_STUB_ACTIVE?: boolean }).__TP_STUB_ACTIVE = true; }, []);
      return null;
    }
    render(<><Stub /><DevBadge /></>);
    expect(screen.getByText('Dev Stub Active')).toBeTruthy();
  });
});
