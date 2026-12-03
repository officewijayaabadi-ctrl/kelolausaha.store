import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import LaundryOrdersWorkspace from './LaundryOrdersWorkspace.jsx';

const order = {
  id: 'laundry-order-1',
  orderNumber: 'LDR-20261202-0001',
  status: 'received',
  paymentStatus: 'paid',
  customerName: 'Ayu',
  customerPhone: '081234567890',
  total: 17500,
  details: { dueAt: '2026-12-03' },
  items: [{
    productId: 'wash-regular',
    name: 'Cuci reguler',
    quantity: 2.5,
    unit: 'kg',
    unitPrice: 7000,
    total: 17500,
  }],
  payments: [{ amount: 17500, method: 'Tunai' }],
};

test('shows laundry progress, next step, and a prepared WhatsApp receipt when paid', () => {
  const onAdvanceStatus = vi.fn();
  render(
    <LaundryOrdersWorkspace
      orders={[order]}
      workspaceName="Laundry Contoh"
      notice=""
      busyOrderId=""
      onAdvanceStatus={onAdvanceStatus}
      onRecordPayment={vi.fn()}
    />,
  );

  expect(screen.getByRole('heading', { name: 'Status cucian' })).toBeDefined();
  expect(screen.getByText('Cuci reguler')).toBeDefined();
  expect(screen.getByText(/2,5\s+kg\s+×\s+Rp\s*7\.000/)).toBeDefined();
  const updateLink = screen.getByRole('link', { name: /Buka WhatsApp · Update status/ });
  expect(updateLink.href).toContain('https://wa.me/6281234567890');
  const receiptLink = screen.getByRole('link', { name: /Buka WhatsApp · Nota lunas/ });
  expect(decodeURIComponent(receiptLink.href)).toContain('NOTA PEMBAYARAN LAUNDRY');

  fireEvent.click(screen.getByRole('button', { name: /Lanjutkan: Proses cuci/ }));
  expect(onAdvanceStatus).toHaveBeenCalledWith(order, 'washing');
});

test('records an outstanding payment for a laundry order', () => {
  const unpaidOrder = {
    ...order,
    paymentStatus: 'partial',
    total: 25000,
    payments: [{ amount: 10000, method: 'Tunai' }],
  };
  const onRecordPayment = vi.fn();
  render(
    <LaundryOrdersWorkspace
      orders={[unpaidOrder]}
      workspaceName="Laundry Contoh"
      notice=""
      busyOrderId=""
      onAdvanceStatus={vi.fn()}
      onRecordPayment={onRecordPayment}
    />,
  );

  fireEvent.change(screen.getByRole('spinbutton', { name: `Jumlah pembayaran ${order.orderNumber}` }), {
    target: { value: '15000' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Simpan pembayaran' }));
  expect(onRecordPayment).toHaveBeenCalledWith(unpaidOrder, 15000, 'Tunai');
});

test('holds deferred laundry payments until the order is ready for pickup', () => {
  const deferredOrder = {
    ...order,
    paymentTiming: 'after_completion',
    paymentStatus: 'unpaid',
    payments: [],
  };
  const props = {
    workspaceName: 'Laundry Contoh',
    notice: '',
    busyOrderId: '',
    onAdvanceStatus: vi.fn(),
    onRecordPayment: vi.fn(),
  };

  const { rerender } = render(<LaundryOrdersWorkspace orders={[deferredOrder]} {...props} />);
  expect(screen.getByText('Pembayaran dapat dicatat setelah cucian berstatus siap diambil.')).toBeDefined();
  expect(screen.queryByRole('spinbutton', {
    name: `Jumlah pembayaran ${deferredOrder.orderNumber}`,
  })).toBeNull();

  rerender(
    <LaundryOrdersWorkspace
      orders={[{ ...deferredOrder, status: 'ready' }]}
      {...props}
    />,
  );
  expect(screen.getByRole('spinbutton', {
    name: `Jumlah pembayaran ${deferredOrder.orderNumber}`,
  })).toBeDefined();
});
