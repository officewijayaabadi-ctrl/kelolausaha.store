import { expect, test } from 'vitest';
import { render } from '@testing-library/react';
import { getWaybillWhatsAppUrl, WaybillPrintDocument } from './DealerDocuments.jsx';

test('prints and shares the corrected recipient and vehicle details on an approved waybill', () => {
  const delivery = {
    waybillNumber: 'SJ-WAM-20261123-0001',
    spkNumber: 'SPK-WAM-20261123-0001',
    customerName: 'Nama pada SPK',
    customerPhone: '081111111111',
    customerAddress: 'Alamat lama',
    brand: 'Honda',
    model: 'Beat',
    color: 'Hitam',
    frameNumber: 'FRAME-LAMA',
    engineNumber: 'ENGINE-LAMA',
    waybillDetails: {
      recipientName: 'Nama penerima baru',
      recipientPhone: '082222222222',
      recipientAddress: 'Alamat tujuan baru',
      deliveryDate: '2026-11-23',
      vehicleName: 'Honda Scoopy',
      modelYear: '2026',
      color: 'Merah',
      frameNumber: 'FRAME-BARU',
      engineNumber: 'ENGINE-BARU',
      notes: 'Hubungi sebelum tiba',
    },
  };
  const { container } = render(
    <WaybillPrintDocument delivery={delivery} workspaceName="Dealer Contoh" />,
  );
  const printedText = container.textContent;
  const shareUrl = new URL(getWaybillWhatsAppUrl(delivery, 'Dealer Contoh'));
  const message = shareUrl.searchParams.get('text');

  expect(printedText).toContain('Nama penerima baru');
  expect(printedText).toContain('Alamat tujuan baru');
  expect(printedText).toContain('FRAME-BARU');
  expect(printedText).toContain('ENGINE-BARU');
  expect(printedText).not.toContain('Alamat lama');
  expect(shareUrl.pathname).toBe('/6282222222222');
  expect(message).toContain('Honda Scoopy');
  expect(message).toContain('Nama penerima baru');
});
