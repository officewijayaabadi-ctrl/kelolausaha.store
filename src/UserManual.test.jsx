import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import UserManual from './UserManual.jsx';

test('shows only available menu guides and switches to the selected guide', () => {
  render(<UserManual
    activePage="PDI"
    isAuthenticated
    menus={[['PDI', '✓'], ['Stok', '⌂']]}
  />);

  fireEvent.click(screen.getByRole('button', { name: /Buku Panduan/ }));
  const dialog = screen.getByRole('dialog');
  expect(dialog).toBeDefined();
  expect(dialog.parentElement.parentElement).toBe(document.body);
  expect(screen.getByRole('heading', { name: /inspeksi pra-pengiriman/i })).toBeDefined();

  fireEvent.click(screen.getByRole('button', { name: 'Stok' }));
  expect(screen.getByText('Pantau stok unit dealer, penerimaan unit, dan pergerakan persediaan.')).toBeDefined();
  expect(screen.queryByRole('button', { name: 'Sales' })).toBeNull();
});

test('does not show the manual before login', () => {
  render(<UserManual activePage="Dashboard" isAuthenticated={false} menus={[]} />);
  expect(screen.queryByRole('button', { name: /Buku Panduan/ })).toBeNull();
});
