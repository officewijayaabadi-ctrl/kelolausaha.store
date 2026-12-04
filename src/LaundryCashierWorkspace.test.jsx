import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import LaundryCashierWorkspace from './LaundryCashierWorkspace.jsx';

const draft = {
  customerName: 'Ayu',
  customerPhone: '081234567890',
  dueAt: '5 Des 2026',
  total: 30000,
  weight: 2.5,
  clothingItems: [{ name: 'Kemeja', quantity: 2 }],
  items: [{
    id: 'wash-express',
    name: 'Cuci komplit express',
    unit: 'kg',
    quantity: 2.5,
    price: 12000,
  }],
};

test('shows intake details and submits a direct payment from the cashier', () => {
  const onSubmitDraft = vi.fn((event) => event.preventDefault());
  render(
    <LaundryCashierWorkspace
      draft={draft}
      unpaidOrders={[]}
      notice=""
      busyOrderId=""
      saving={false}
      paymentAmount="30000"
      paymentMethod="Tunai"
      onPaymentAmountChange={vi.fn()}
      onPaymentMethodChange={vi.fn()}
      onSubmitDraft={onSubmitDraft}
      onRecordPayment={vi.fn()}
      onStartNew={vi.fn()}
    />,
  );

  expect(screen.getByText('Kemeja')).toBeDefined();
  expect(screen.getByText('Berat timbangan').closest('.laundry-order-item')?.textContent)
    .toContain('2,5 kg');
  expect(screen.getByText('Cuci komplit express')).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: /Bayar & masuk antrean proses/ }));
  expect(onSubmitDraft).toHaveBeenCalled();
});

test('lets the cashier collect the remaining payment for a direct-pay order', () => {
  const order = {
    id: 'laundry-order-2',
    orderNumber: 'LDR-20261204-0002',
    customerName: 'Budi',
    customerPhone: '081234567890',
    total: 25000,
    paymentStatus: 'partial',
    paymentTiming: 'immediate',
    payments: [{ amount: 10000 }],
  };
  const onRecordPayment = vi.fn();
  render(
    <LaundryCashierWorkspace
      draft={null}
      unpaidOrders={[order]}
      notice=""
      busyOrderId=""
      saving={false}
      paymentAmount=""
      paymentMethod="Tunai"
      onPaymentAmountChange={vi.fn()}
      onPaymentMethodChange={vi.fn()}
      onSubmitDraft={vi.fn()}
      onRecordPayment={onRecordPayment}
      onStartNew={vi.fn()}
    />,
  );

  fireEvent.change(screen.getByRole('spinbutton', {
    name: `Jumlah pembayaran kasir ${order.orderNumber}`,
  }), { target: { value: '15000' } });
  fireEvent.click(screen.getByRole('button', { name: 'Simpan pembayaran' }));
  expect(onRecordPayment).toHaveBeenCalledWith(order, 15000, 'Tunai', 0);
});

test('accepts cash above the remaining cashier balance and previews change', () => {
  const order = {
    id: 'laundry-order-3',
    orderNumber: 'LDR-20261204-0003',
    customerName: 'Budi',
    customerPhone: '081234567890',
    total: 25000,
    paymentStatus: 'partial',
    paymentTiming: 'immediate',
    payments: [{ amount: 10000 }],
  };
  const onRecordPayment = vi.fn();
  render(
    <LaundryCashierWorkspace
      draft={null}
      unpaidOrders={[order]}
      notice=""
      busyOrderId=""
      saving={false}
      paymentAmount=""
      paymentMethod="Tunai"
      onPaymentAmountChange={vi.fn()}
      onPaymentMethodChange={vi.fn()}
      onSubmitDraft={vi.fn()}
      onRecordPayment={onRecordPayment}
      onStartNew={vi.fn()}
    />,
  );

  fireEvent.change(screen.getByRole('spinbutton', {
    name: `Jumlah pembayaran kasir ${order.orderNumber}`,
  }), { target: { value: '20000' } });
  expect(screen.getByText(/Kembalian Rp\s?5\.000/)).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Simpan pembayaran' }));
  expect(onRecordPayment).toHaveBeenCalledWith(order, 15000, 'Tunai', 5000);
});
