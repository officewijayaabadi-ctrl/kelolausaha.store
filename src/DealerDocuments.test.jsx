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
    modelCode: 'CODE-001',
    saleDate: '2026-11-20',
    details: { paymentType: 'CREDIT', leasing: 'Leasing Contoh' },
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
      pdiNote: 'Spion diperiksa ulang',
      pdiChecklist: [
        { id: 'motorcycle', result: 'yes' },
        { id: 'ignitionKeys', result: 'yes' },
        { id: 'mirrors', result: 'no' },
        { id: 'helmet', result: 'yes' },
        { id: 'plateHolder', result: 'yes' },
        { id: 'serviceBook', result: 'yes' },
      ],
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
  expect(printedText).toContain('Kelengkapan');
  expect(printedText).toContain('Kunci kontak');
  expect(printedText).toContain('Spion diperiksa ulang');
  expect(container.querySelector('.waybill-checklist-table tbody tr:nth-child(3) td:nth-child(4)')?.textContent).toBe('✓');
  expect(printedText).not.toContain('Alamat lama');
  const fieldValue = (label) => [...container.querySelectorAll('.dealer-document-fields > div')]
    .find((field) => field.querySelector('dt')?.textContent === label)
    ?.querySelector('dd')?.textContent;
  expect(fieldValue('Nama Motor')).toBe('Honda Scoopy');
  expect(fieldValue('Kode Motor')).toBe('CODE-001');
  const paymentValue = [...container.querySelectorAll('.waybill-document-meta > div')]
    .find((field) => field.querySelector('dt')?.textContent === 'Tunai / Leasing')
    ?.querySelector('dd')?.textContent;
  expect(paymentValue).toBe('Leasing Contoh');
  expect(fieldValue('Tgl Penjualan')).toContain('20 Nov 2026');
  expect(container.querySelectorAll('.waybill-document-columns > section')).toHaveLength(3);
  expect(container.querySelector('.waybill-document-title h1')?.textContent).toBe('SURAT JALAN');
  expect(shareUrl.pathname).toBe('/6282222222222');
  expect(message).toContain('Honda Scoopy');
  expect(message).toContain('Nama penerima baru');
});
