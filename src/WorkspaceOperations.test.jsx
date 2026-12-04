import { afterEach, expect, test, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { strFromU8, unzipSync } from 'fflate';
import {
  AttendanceWorkspace,
  BranchManagement,
  buildAttendanceCsv,
  buildAttendancePdf,
  buildAttendanceXlsx,
} from './WorkspaceOperations';

const mediaDevicesDescriptor = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
const geolocationDescriptor = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
const canvasGetContextDescriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext');
const canvasToBlobDescriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'toBlob');
const createObjectUrlDescriptor = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
const revokeObjectUrlDescriptor = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');

afterEach(() => {
  vi.unstubAllGlobals();
  [
    [navigator, 'mediaDevices', mediaDevicesDescriptor],
    [navigator, 'geolocation', geolocationDescriptor],
    [HTMLCanvasElement.prototype, 'getContext', canvasGetContextDescriptor],
    [HTMLCanvasElement.prototype, 'toBlob', canvasToBlobDescriptor],
    [URL, 'createObjectURL', createObjectUrlDescriptor],
    [URL, 'revokeObjectURL', revokeObjectUrlDescriptor],
  ].forEach(([target, key, descriptor]) => {
    if (descriptor) Object.defineProperty(target, key, descriptor);
    else delete target[key];
  });
});

test('shows a modern daily attendance summary and completion progress', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    let result = {};
    if (url.endsWith('/attendance/today')) {
      result = {
        attendance: {
          workDate: '2026-12-02',
          checkInAt: '2026-12-02T01:15:00.000Z',
          checkOutAt: null,
        },
      };
    } else if (url.endsWith('/attendance/settings')) {
      result = {
        settings: {
          timezone: 'Asia/Jakarta', workStart: '08:00', workEnd: '17:00',
          workDays: [1, 2, 3, 4, 5, 6], graceMinutes: 15,
        },
      };
    } else if (url.endsWith('/attendance/requests')) {
      result = {
        requests: [{
          id: 'request-1',
          userName: 'Karyawan',
          requestType: 'permission',
          startDate: '2026-12-02',
          endDate: '2026-12-02',
          reason: 'Urusan keluarga',
          evidencePhotoUrl: '/proof.jpg',
          status: 'pending',
        }],
      };
    } else if (url.includes('/attendance/report')) {
      result = { records: [{ userId: 'user-1', status: 'present' }] };
    } else if (url.endsWith('/branches')) {
      result = { branches: [] };
    }
    return { ok: true, json: async () => result };
  }));
  render(
    <AttendanceWorkspace
      isAuthenticated
      permissions={['attendanceView', 'attendanceManage']}
      role="INDUSTRY_STAFF"
    />,
  );

  expect(await screen.findByRole('heading', { name: 'Absensi & perizinan' })).toBeDefined();
  expect(await screen.findByText('Sedang bekerja')).toBeDefined();
  expect(screen.getByRole('progressbar', { name: 'Progres absensi 1 dari 2' }).getAttribute('aria-valuenow'))
    .toBe('1');
  expect(screen.getByText('1 pengajuan')).toBeDefined();
  expect(await screen.findByText('Total karyawan')).toBeDefined();
  expect(screen.getByRole('heading', { name: 'Pengaturan jam kerja' })).toBeDefined();
  expect(screen.getByRole('button', { name: 'Setujui' })).toBeDefined();
});

test('shows branch add-on checkout only after the current quota is exhausted', async () => {
  const fetchMock = vi.fn(async (url) => ({
    ok: true,
    json: async () => url.endsWith('/branches/report')
      ? { branches: [] }
      : {
        branches: [],
        branchLimit: 3,
        activeBranches: 3,
        canManage: true,
      },
  }));
  vi.stubGlobal('fetch', fetchMock);
  render(<BranchManagement isAuthenticated role="OWNER" />);

  expect(await screen.findByRole('heading', { name: 'Tambah kuota cabang' })).toBeDefined();
  expect(screen.getByRole('button', { name: 'Bayar dengan Midtrans' })).toBeDefined();
  expect(screen.getByLabelText('Masa aktif per cabang').options[0].textContent).toContain('100.000');
});

test('keeps branch add-on checkout hidden while quota remains', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url) => ({
    ok: true,
    json: async () => url.endsWith('/branches/report')
      ? { branches: [] }
      : {
        branches: [],
        branchLimit: 3,
        activeBranches: 2,
        canManage: true,
      },
  })));
  render(<BranchManagement isAuthenticated role="OWNER" />);

  await waitFor(() => expect(screen.getByText(/Buat cabang dan bagikan link undangan/)).toBeDefined());
  expect(screen.queryByRole('heading', { name: 'Tambah kuota cabang' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Bayar dengan Midtrans' })).toBeNull();
});

test('creates a POS location with POS-specific labels for the Wijaya Abadi workspace', async () => {
  const fetchMock = vi.fn(async (url, options = {}) => ({
    ok: true,
    json: async () => options.method === 'POST'
      ? { branch: { id: 'pos-new', name: 'POS Dealer' } }
      : url.endsWith('/branches/report')
        ? { branches: [] }
        : {
          branches: [{
            id: 'branch-primary',
            name: 'Dealer Wijaya Abadi Mulia',
            code: 'PUSAT',
            active: true,
            isPrimary: true,
          }],
          branchLimit: 3,
          activeBranches: 1,
          canManage: true,
        },
  }));
  const user = userEvent.setup();
  vi.stubGlobal('fetch', fetchMock);
  render(<BranchManagement isAuthenticated isDealerPosWorkspace role="OWNER" />);

  expect(await screen.findAllByRole('heading', { name: 'Pembuatan POS' })).toHaveLength(2);
  expect((await screen.findAllByText('Dealer utama')).length).toBeGreaterThan(0);
  fireEvent.change(screen.getByRole('textbox', { name: 'Nama POS' }), { target: { value: 'POS Dealer' } });
  await user.click(screen.getByRole('button', { name: 'Buat POS' }));

  expect((await screen.findByRole('status')).textContent).toContain('POS Dealer berhasil dibuat sebagai POS.');
  const createRequest = fetchMock.mock.calls.find(([, options]) => options?.method === 'POST');
  expect(JSON.parse(createRequest[1].body)).toEqual({ name: 'POS Dealer', address: '' });
});

test('shows stock recaps separately for the main dealer, named POS, and an unregistered POS note', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url) => ({
    ok: true,
    json: async () => url.endsWith('/branches/report')
      ? { branches: [] }
      : {
        branches: [
          { id: 'dealer', name: 'Dealer Wijaya Abadi Mulia', isPrimary: true, active: true },
          { id: 'pos-bandung', name: 'POS Bandung', isPrimary: false, active: true },
        ],
        branchLimit: 3,
        activeBranches: 2,
      },
  })));
  render(
    <BranchManagement
      isAuthenticated
      isDealerPosWorkspace
      role="OWNER"
      stockSummaryEnabled
      stockUnits={[
        {
          branchId: 'dealer',
          stockOrigin: 'opening',
          stockStatus: 'reserved',
          stockNote: 'DEALER',
          frameNumber: 'FRAME-MAIN',
          engineNumber: 'ENGINE-MAIN',
        },
        {
          branchId: 'dealer',
          stockOrigin: 'incoming',
          stockStatus: 'available',
          stockNote: 'PAMERAN KANTOR DINAS SOSIAL PR',
          frameNumber: 'FRAME-FAIR',
          engineNumber: 'ENGINE-FAIR',
        },
        {
          branchId: 'pos-bandung',
          stockOrigin: 'incoming',
          stockStatus: 'available',
          stockNote: 'DEALER',
          frameNumber: 'FRAME-POS',
          engineNumber: 'ENGINE-POS',
        },
      ]}
      stockIntakes={[{
        branchId: 'dealer',
        stockOrigin: 'incoming',
        stockNote: 'PAMERAN KANTOR DINAS SOSIAL PR',
        quantityRemaining: 2,
      }]}
    />,
  );

  const recap = await screen.findByRole('heading', { name: 'Rekap stok terpisah per Dealer dan POS' });
  const rows = Array.from(recap.closest('section').querySelectorAll('tbody tr'))
    .map((row) => Array.from(row.querySelectorAll('td')).map((cell) => cell.textContent.trim()));
  expect(rows).toEqual([
    ['Dealer Wijaya Abadi MuliaDealer utama', '1', '0', '0', '1', '0', '0', '0', '0'],
    ['POS BandungPOS', '0', '1', '0', '0', '0', '0', '0', '1'],
    ['PAMERAN KANTOR DINAS SOSIAL PRPOS dari keterangan stok', '0', '3', '2', '0', '0', '0', '0', '1'],
  ]);
});

test('exports filtered attendance data as safe CSV rows', () => {
  const csv = buildAttendanceCsv([{
    userName: '=SUM(1,1)',
    role: 'SALES',
    branchName: 'Cabang "Utama"',
    status: 'present',
    checkInAt: '2026-11-23T01:00:00.000Z',
    checkOutAt: null,
    checkInMapsUrl: 'https://maps.google.com/?q=-7.1,112.2',
  }], '2026-11-23');

  expect(csv).toContain('"Nama karyawan"');
  expect(csv).toContain("\"'=SUM(1,1)\"");
  expect(csv).toContain('"Cabang ""Utama"""');
  expect(csv).toContain('"Hadir"');
  expect(csv).toContain('"https://maps.google.com/?q=-7.1,112.2"');
});

test('exports attendance data to a valid XLSX workbook with escaped, non-formula cells', async () => {
  const bytes = await buildAttendanceXlsx([{
    userName: '=SUM(1,1)',
    role: 'SALES',
    branchName: 'Cabang & Utama',
    status: 'present',
    checkInAt: '2026-11-23T01:00:00.000Z',
    checkOutAt: null,
    checkInMapsUrl: 'https://maps.google.com/?q=-7.1,112.2',
  }], '2026-11-23');
  const workbook = unzipSync(bytes);
  const worksheet = strFromU8(workbook['xl/worksheets/sheet1.xml']);

  expect(workbook['[Content_Types].xml']).toBeDefined();
  expect(worksheet).toContain('<dimension ref="A1:H2"/>');
  expect(worksheet).toContain('&apos;=SUM(1,1)');
  expect(worksheet).toContain('Cabang &amp; Utama');
  expect(worksheet).toContain('Hadir');
});

test('exports attendance data to a multi-page-ready PDF document', async () => {
  const bytes = await buildAttendancePdf([{
    userName: 'Ayu Pratama',
    role: 'SALES',
    branchName: 'Cabang Utama',
    status: 'present',
    checkInAt: '2026-11-23T01:00:00.000Z',
    checkOutAt: null,
    checkInMapsUrl: 'https://maps.google.com/?q=-7.1,112.2',
  }], '2026-11-23', 'Cabang Utama');
  const signature = new TextDecoder().decode(bytes.slice(0, 5));

  expect(signature).toBe('%PDF-');
});

test('downloads the filtered attendance report as an XLSX file from the report controls', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    let result = {};
    if (url.endsWith('/attendance/today')) result = { attendance: null };
    else if (url.endsWith('/branches')) result = { branches: [] };
    else if (url.endsWith('/attendance/settings')) {
      result = { settings: { timezone: 'Asia/Jakarta', workStart: '08:00', workEnd: '17:00', workDays: [1, 2, 3, 4, 5, 6], graceMinutes: 15 } };
    } else if (url.includes('/attendance/report')) {
      result = { records: [{ userId: 'user-1', userName: 'Ayu Pratama', role: 'ADMIN', branchName: 'Cabang Utama', status: 'present' }] };
    } else if (url.includes('/attendance/requests')) result = { requests: [] };
    return { ok: true, json: async () => result };
  }));
  const createObjectURL = vi.fn(() => 'blob:attendance-report');
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectURL });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
  const clickDownload = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  render(<AttendanceWorkspace isAuthenticated role="ADMIN" />);

  fireEvent.click(await screen.findByRole('button', { name: 'Ekspor XLSX' }));

  await waitFor(() => expect(createObjectURL).toHaveBeenCalledOnce());
  expect(createObjectURL.mock.calls[0][0].type)
    .toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  expect(clickDownload).toHaveBeenCalledOnce();
  expect((await screen.findByRole('status')).textContent).toContain('berhasil diekspor sebagai XLSX');
});

test('requires a live camera photo for attendance instead of an image file', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    let result = {};
    if (url.endsWith('/attendance/today')) result = { attendance: null };
    if (url.endsWith('/branches')) result = { branches: [{ id: 'branch-id', name: 'Cabang' }] };
    if (url.endsWith('/attendance/settings')) {
      result = {
        settings: {
          timezone: 'Asia/Jakarta',
          workStart: '08:00',
          workEnd: '17:00',
          workDays: [1, 2, 3, 4, 5, 6],
          graceMinutes: 15,
        },
      };
    }
    if (url.includes('/attendance/requests')) result = { requests: [] };
    return { ok: true, json: async () => result };
  }));

  const { container } = render(<AttendanceWorkspace isAuthenticated role="SALES" />);

  expect(await screen.findByRole('heading', { name: 'Absensi masuk' })).toBeDefined();
  await waitFor(() => expect(container.querySelectorAll('input[type="file"]')).toHaveLength(1));
  expect(screen.getAllByRole('button', { name: 'Mulai absensi' })).toHaveLength(1);
  expect(screen.queryByRole('button', { name: 'Absen masuk dengan foto & lokasi' })).toBeNull();
  expect(container.querySelectorAll('.attendance-action-card input[type="file"]')).toHaveLength(0);
});

test('uses one camera action button to capture and submit attendance', async () => {
  let todayCalls = 0;
  const fetchMock = vi.fn(async (url) => {
    let result = {};
    if (url.endsWith('/attendance/today')) {
      todayCalls += 1;
      result = todayCalls === 1
        ? { attendance: null }
        : {
          attendance: {
            checkInAt: '2026-11-23T01:00:00.000Z',
            checkInMapsUrl: 'https://maps.google.com/?q=-7.1,112.2',
            checkOutAt: null,
          },
        };
    }
    if (url.endsWith('/branches')) result = { branches: [{ id: 'branch-id', name: 'Cabang' }] };
    if (url.endsWith('/attendance/settings')) {
      result = {
        settings: {
          timezone: 'Asia/Jakarta',
          workStart: '08:00',
          workEnd: '17:00',
          workDays: [1, 2, 3, 4, 5, 6],
          graceMinutes: 15,
        },
      };
    }
    if (url.includes('/attendance/requests')) result = { requests: [] };
    return { ok: true, json: async () => result };
  });
  vi.stubGlobal('fetch', fetchMock);
  const stream = { getTracks: () => [{ stop: vi.fn() }] };
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn().mockResolvedValue(stream) },
  });
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: vi.fn((onSuccess) => onSuccess({
        coords: { latitude: -7.1, longitude: 112.2 },
      })),
    },
  });
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({
    width: 640,
    height: 480,
    close: vi.fn(),
  })));
  const context = {
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    fillText: vi.fn(),
  };
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: vi.fn(() => context),
  });
  Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', {
    configurable: true,
    value: vi.fn((callback) => callback(new Blob(['photo'], { type: 'image/jpeg' }))),
  });

  const { container } = render(<AttendanceWorkspace isAuthenticated role="SALES" />);

  fireEvent.click(await screen.findByRole('button', { name: 'Mulai absensi' }));
  const video = await waitFor(() => {
    const activeVideo = container.querySelector('.attendance-action-card video');
    expect(activeVideo).not.toBeNull();
    return activeVideo;
  });
  Object.defineProperty(video, 'videoWidth', { configurable: true, value: 640 });
  Object.defineProperty(video, 'videoHeight', { configurable: true, value: 480 });
  fireEvent.canPlay(video);
  fireEvent.click(await screen.findByRole('button', { name: 'Ambil foto & absen' }));

  expect(await screen.findByText(/Sudah absen masuk/)).toBeDefined();
  expect(fetchMock.mock.calls.some(([url, options]) => (
    url.endsWith('/attendance/check-in') && options.method === 'POST'
  ))).toBe(true);
});

test('shows one camera and prevents repeating check-in when attendance is already recorded', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    let result = {};
    if (url.endsWith('/attendance/today')) {
      result = {
        attendance: {
          checkInAt: '2026-11-23T01:00:00.000Z',
          checkInMapsUrl: 'https://maps.google.com/?q=-7.1,112.2',
          checkOutAt: null,
        },
      };
    }
    if (url.endsWith('/branches')) result = { branches: [{ id: 'branch-id', name: 'Cabang' }] };
    if (url.endsWith('/attendance/settings')) {
      result = {
        settings: {
          timezone: 'Asia/Jakarta',
          workStart: '08:00',
          workEnd: '17:00',
          workDays: [1, 2, 3, 4, 5, 6],
          graceMinutes: 15,
        },
      };
    }
    if (url.includes('/attendance/requests')) result = { requests: [] };
    return { ok: true, json: async () => result };
  }));

  const { container } = render(<AttendanceWorkspace isAuthenticated role="SALES" />);

  expect(await screen.findByText(/Sudah absen masuk/)).toBeDefined();
  expect(screen.queryByRole('button', { name: 'Absen masuk dengan foto & lokasi' })).toBeNull();
  expect(screen.getAllByRole('button', { name: 'Mulai absensi' })).toHaveLength(1);
  expect(container.querySelectorAll('.attendance-action-card input[type="file"]')).toHaveLength(0);
});
