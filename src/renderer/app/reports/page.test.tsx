import React from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import ReportsPage from './page';
import { ROUND_15_KEY } from '@/lib/constants';

const row = (company_name: string, day: string, total_seconds: number) => ({
  company_name,
  project_name: 'Project',
  task_name: 'Task',
  day,
  total_seconds,
});

const mockRows = [
  row('Acme', '2026-03-02', 1000),
  row('Acme', '2026-03-02', 500),
  row('Globex', '2026-03-02', 2000),
  row('Acme', '2026-03-03', 4000),
];

async function renderPage() {
  window.tp = { getReport: jest.fn(() => Promise.resolve(mockRows)) } as unknown as typeof window.tp;
  const { container } = render(<ReportsPage />);
  await screen.findByRole('option', { name: 'Globex' });
  return container;
}

const pickDate = (container: HTMLElement, value: string) =>
  fireEvent.change(container.querySelector('input[type="date"]')!, { target: { value } });

const pickCompany = (value: string) =>
  fireEvent.change(screen.getByRole('combobox'), { target: { value } });

const totals = () => screen.getByText('Totals').closest('tr')!;

describe('ReportsPage day totals', () => {
  beforeEach(() => localStorage.clear());

  it('is hidden until a day is selected', async () => {
    await renderPage();
    expect(screen.queryByText('Totals')).not.toBeInTheDocument();
  });

  it('sums only the selected day', async () => {
    pickDate(await renderPage(), '2026-03-02');
    expect(within(totals()).getByText('00:58:20')).toBeInTheDocument();
  });

  it('sums only the selected company on the selected day', async () => {
    pickDate(await renderPage(), '2026-03-02');
    pickCompany('Acme');
    expect(within(totals()).getByText('00:25:00')).toBeInTheDocument();
  });

  it('is hidden when the company has no time that day', async () => {
    pickDate(await renderPage(), '2026-03-03');
    pickCompany('Globex');
    expect(screen.queryByText('Totals')).not.toBeInTheDocument();
  });

  it('rounds the total to the nearest 15 minutes when checked', async () => {
    pickDate(await renderPage(), '2026-03-02');
    pickCompany('Acme');
    fireEvent.click(screen.getByLabelText('Round to nearest 15 min'));
    expect(within(totals()).getByText('00:30:00')).toBeInTheDocument();
  });

  it('matches the rounded rows and locks the box when global rounding is on', async () => {
    localStorage.setItem(ROUND_15_KEY, 'true');
    pickDate(await renderPage(), '2026-03-02');
    pickCompany('Acme');
    // rows round to 00:15:00 + 00:15:00
    expect(within(totals()).getByText('00:30:00')).toBeInTheDocument();
    expect(screen.getByLabelText('Round to nearest 15 min')).toBeDisabled();
  });
});
