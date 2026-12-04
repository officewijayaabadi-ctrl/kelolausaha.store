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
  details: {
    dueAt: '2026-12-03',
    weight: 2.5,
    clothingItems: [{ name: 'Kemeja', quantity: 2 }],
  },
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
  expect(screen.getByText('Berat timbangan')).toBeDefined();
  expect(screen.getByText('Kemeja')).toBeDefined();
  expect(screen.getByText('2 pcs')).toBeDefined();
  expect(screen.getByText(/2,5\s+kg\s+×\s+Rp\s*7\.000/)).toBeDefined();
  const updateLink = screen.getByRole('link', { name: /Buka WhatsApp · Update status/ });
  expect(updateLink.href).toContain('https://wa.me/6281234567890');
  const statusMessage = decodeURIComponent(updateLink.href.split('?text=')[1]);
  expect(statusMessage).toContain('Halo Kak *Ayu* 👋');
  expect(statusMessage).toContain('⏳ *MENUNGGU PROSES*');
  expect(statusMessage).toContain('- No. Order: LDR-20261202-0001');
  expect(statusMessage).toContain('- Estimasi selesai: 3 Desember 2026');
  expect(statusMessage).toContain('*Laundry Contoh*');
  const receiptLink = screen.getByRole('link', { name: /Buka WhatsApp · Nota lunas/ });
  expect(decodeURIComponent(receiptLink.href)).toContain('NOTA PEMBAYARAN LAUNDRY');

  fireEvent.click(screen.getByRole('button', { name: /Lanjutkan: Proses cuci/ }));
  expect(onAdvanceStatus).toHaveBeenCalledWith(order, 'washing');
});

test.each([
  ['washing', '🫧 *PROSES CUCI*', 'Mohon ditunggu ya, Kak.'],
  ['drying', '🌬️ *PROSES PENGERINGAN*', 'dilanjutkan ke tahap berikutnya.'],
  ['ironing', '👔 *PROSES SETRIKA*', 'Sedikit lagi selesai, Kak!'],
  ['ready', '✅ *SIAP DIAMBIL*', 'Jangan lupa membawa nomor order'],
  ['picked_up', '✅ *PESANAN SUDAH DIAMBIL*', '- Status: Selesai'],
])('uses the requested WhatsApp update for laundry status %s', (status, heading, body) => {
  const statusOrder = {
    ...order,
    status,
    updatedAt: '2026-12-04T04:30:00.000Z',
  };
  render(
    <LaundryOrdersWorkspace
      orders={[statusOrder]}
      workspaceName="Berkah Laundry"
      notice=""
      busyOrderId=""
      onAdvanceStatus={vi.fn()}
      onRecordPayment={vi.fn()}
    />,
  );
  const updateLink = screen.getByRole('link', { name: /Buka WhatsApp · Update status/ });
  const message = decodeURIComponent(updateLink.href.split('?text=')[1]);

  expect(message).toContain(heading);
  expect(message).toContain(body);
  expect(message).toContain('*Berkah Laundry*');
  if (status === 'picked_up') {
    expect(message).toContain('- Tanggal pengambilan: 4 Desember 2026');
  }
});

test('prepares the status message without sharing a receipt link', () => {
  const onShareWhatsApp = vi.fn();
  render(
    <LaundryOrdersWorkspace
      orders={[order]}
      workspaceName="Berkah Laundry"
      notice=""
      busyOrderId=""
      onAdvanceStatus={vi.fn()}
      onRecordPayment={vi.fn()}
      onShareWhatsApp={onShareWhatsApp}
    />,
  );

  fireEvent.click(screen.getByRole('button', { name: 'Buka WhatsApp · Update status' }));
  expect(onShareWhatsApp).toHaveBeenCalledOnce();
  expect(onShareWhatsApp.mock.calls[0][0]).toBe(order);
  expect(onShareWhatsApp.mock.calls[0][1]).toContain('⏳ *MENUNGGU PROSES*');
  expect(onShareWhatsApp.mock.calls[0][1]).toContain('*Berkah Laundry*');
  expect(onShareWhatsApp.mock.calls[0][2]).toBeUndefined();
});

test('requests a public receipt link only for the paid receipt message', () => {
  const onShareWhatsApp = vi.fn();
  render(
    <LaundryOrdersWorkspace
      orders={[order]}
      workspaceName="Berkah Laundry"
      notice=""
      busyOrderId=""
      onAdvanceStatus={vi.fn()}
      onRecordPayment={vi.fn()}
      onShareWhatsApp={onShareWhatsApp}
    />,
  );

  fireEvent.click(screen.getByRole('button', { name: 'Buka WhatsApp · Nota lunas' }));
  expect(onShareWhatsApp.mock.calls[0][1]).toContain('NOTA PEMBAYARAN LAUNDRY');
  expect(onShareWhatsApp.mock.calls[0][2]).toBe(true);
});

test('prints an intake ticket with the order number and clothing details', () => {
  const print = vi.spyOn(window, 'print').mockImplementation(() => {});
  render(
    <LaundryOrdersWorkspace
      orders={[order]}
      workspaceName="Laundry Contoh"
      notice=""
      busyOrderId=""
      onAdvanceStatus={vi.fn()}
      onRecordPayment={vi.fn()}
      receiptSettings={{
        mode: 'thermal',
        storeAddress: 'Jl. Melati No. 18',
        storePhone: '081234567890',
        footerNote: 'Terima kasih sudah mencuci di sini.',
        logoUrl: '/uploads/laundry-logo.svg',
      }}
      receiptAccent={{ color: '#059669', background: '#ecfdf5' }}
    />,
  );

  fireEvent.click(screen.getByRole('button', {
    name: `Cetak nota proses ${order.orderNumber}`,
  }));
  expect(print).toHaveBeenCalledOnce();
  const ticket = document.querySelector('.laundry-intake-ticket[data-printing="true"]');
  expect(ticket?.textContent).toContain(order.orderNumber);
  expect(ticket?.textContent).toContain('Kemeja');
  expect(ticket?.textContent).toContain('Berat timbangan');
  expect(ticket?.textContent).toContain('Laundry Contoh');
  expect(ticket?.textContent).toContain('Jl. Melati No. 18');
  expect(ticket?.textContent).toContain('081234567890');
  expect(ticket?.textContent).toContain('Terima kasih sudah mencuci di sini.');
  expect(ticket?.textContent).toContain('Tempelkan nota ini pada cucian agar tidak tertukar.');
  expect(ticket?.getAttribute('data-receipt-mode')).toBe('thermal');
  expect(ticket?.querySelector('img')?.getAttribute('src')).toBe('/uploads/laundry-logo.svg');
  expect(ticket?.getAttribute('style')).toContain('#059669');

  fireEvent(window, new Event('afterprint'));
  expect(document.querySelector('.laundry-intake-ticket[data-printing="true"]')).toBeNull();
  print.mockRestore();
});

test('prints a configured pickup receipt after the laundry is collected', () => {
  const print = vi.spyOn(window, 'print').mockImplementation(() => {});
  const pickedUpOrder = { ...order, status: 'picked_up' };
  render(
    <LaundryOrdersWorkspace
      orders={[pickedUpOrder]}
      workspaceName="Laundry Contoh"
      notice=""
      busyOrderId=""
      onAdvanceStatus={vi.fn()}
      onRecordPayment={vi.fn()}
      receiptSettings={{
        mode: 'thermal',
        storeAddress: 'Jl. Melati No. 18',
        footerNote: 'Terima kasih sudah mencuci di sini.',
      }}
      receiptAccent={{ color: '#059669', background: '#ecfdf5' }}
    />,
  );

  fireEvent.click(screen.getByRole('button', {
    name: `Cetak nota pengambilan ${pickedUpOrder.orderNumber}`,
  }));
  const ticket = document.querySelector('.laundry-intake-ticket[data-printing="true"]');

  expect(ticket?.textContent).toContain('BUKTI PENGAMBILAN CUCIAN');
  expect(ticket?.textContent).toContain('Laundry Contoh');
  expect(ticket?.textContent).toContain('Jl. Melati No. 18');
  expect(ticket?.textContent).toContain('Terima kasih sudah mencuci di sini.');
  expect(ticket?.textContent).toContain('Simpan nota ini sebagai bukti pengambilan cucian.');
  expect(ticket?.getAttribute('data-receipt-mode')).toBe('thermal');

  fireEvent(window, new Event('afterprint'));
  print.mockRestore();
});

test('requires full payment before handing over laundry that is ready', () => {
  const unpaidOrder = {
    ...order,
    status: 'ready',
    paymentStatus: 'partial',
    total: 25000,
    paymentTiming: 'after_completion',
    payments: [{ amount: 10000, method: 'Tunai' }],
  };
  const paidOrder = {
    ...unpaidOrder,
    paymentStatus: 'paid',
    payments: [{ amount: 25000, method: 'Tunai' }],
  };
  const onAdvanceStatus = vi.fn();
  const props = {
    workspaceName: 'Laundry Contoh',
    notice: '',
    busyOrderId: '',
    onAdvanceStatus,
    onRecordPayment: vi.fn(),
  };
  const { rerender } = render(<LaundryOrdersWorkspace orders={[unpaidOrder]} {...props} />);
  const pickupButton = screen.getByRole('button', { name: /Lanjutkan: Sudah diambil/ });

  expect(pickupButton.disabled).toBe(true);
  expect(screen.getByText(/Pembayaran harus lunas sebelum cucian diserahkan/)).toBeDefined();
  fireEvent.click(pickupButton);
  expect(onAdvanceStatus).not.toHaveBeenCalled();

  rerender(<LaundryOrdersWorkspace orders={[paidOrder]} {...props} />);
  const paidPickupButton = screen.getByRole('button', { name: /Lanjutkan: Sudah diambil/ });
  expect(paidPickupButton.disabled).toBe(false);
  fireEvent.click(paidPickupButton);
  expect(onAdvanceStatus).toHaveBeenCalledWith(paidOrder, 'picked_up');
});

test('records an outstanding payment for a laundry order', () => {
  const unpaidOrder = {
    ...order,
    paymentStatus: 'partial',
    total: 25000,
    paymentTiming: 'after_completion',
    status: 'ready',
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
      onOpenCashier={vi.fn()}
    />,
  );

  fireEvent.change(screen.getByRole('spinbutton', { name: `Jumlah pembayaran ${order.orderNumber}` }), {
    target: { value: '15000' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Simpan pembayaran' }));
  expect(onRecordPayment).toHaveBeenCalledWith(unpaidOrder, 15000, 'Tunai', 0);
});

test('accepts cash above the remaining laundry balance and shows change', () => {
  const unpaidOrder = {
    ...order,
    paymentStatus: 'unpaid',
    total: 12900,
    paymentTiming: 'after_completion',
    status: 'ready',
    payments: [],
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
      onOpenCashier={vi.fn()}
    />,
  );

  fireEvent.change(screen.getByRole('spinbutton', { name: `Jumlah pembayaran ${order.orderNumber}` }), {
    target: { value: '20000' },
  });
  expect(screen.getByText(/Kembalian Rp\s?7\.100/)).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Simpan pembayaran' }));
  expect(onRecordPayment).toHaveBeenCalledWith(unpaidOrder, 12900, 'Tunai', 7100);
});

test('keeps non-cash payments capped at the remaining balance', () => {
  const unpaidOrder = {
    ...order,
    paymentStatus: 'unpaid',
    total: 12900,
    paymentTiming: 'after_completion',
    status: 'ready',
    payments: [],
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
      onOpenCashier={vi.fn()}
    />,
  );
  const amountInput = screen.getByRole('spinbutton', {
    name: `Jumlah pembayaran ${order.orderNumber}`,
  });
  fireEvent.change(screen.getByRole('combobox', {
    name: `Metode pembayaran ${order.orderNumber}`,
  }), { target: { value: 'QRIS' } });
  fireEvent.change(amountInput, { target: { value: '20000' } });

  expect(amountInput.max).toBe('12900');
  fireEvent.submit(amountInput.closest('form'));
  expect(onRecordPayment).not.toHaveBeenCalled();
});

test('routes outstanding direct-pay laundry orders to the cashier', () => {
  const unpaidOrder = { ...order, paymentStatus: 'unpaid', payments: [], paymentTiming: 'immediate' };
  const onOpenCashier = vi.fn();
  render(
    <LaundryOrdersWorkspace
      orders={[unpaidOrder]}
      workspaceName="Laundry Contoh"
      notice=""
      busyOrderId=""
      onAdvanceStatus={vi.fn()}
      onRecordPayment={vi.fn()}
      onOpenCashier={onOpenCashier}
    />,
  );

  expect(screen.queryByRole('spinbutton', {
    name: `Jumlah pembayaran ${order.orderNumber}`,
  })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Buka kasir untuk bayar' }));
  expect(onOpenCashier).toHaveBeenCalled();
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
