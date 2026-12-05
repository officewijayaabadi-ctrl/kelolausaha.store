import { afterEach, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { filterPermissionsForBusiness, filterPermissionsForRole } from '../shared/business-modules.js';
import App, {
  createPosReceiptSvg,
  getDefaultRolePermissions,
  getMenusForWorkspaceModules,
  getTeamRoleOptions,
  getUserMenus,
  getWorkspaceModulesForBusiness,
} from './App';

const { mockIo, mockSocket, mockSocketHandlers } = vi.hoisted(() => {
  const handlers = new Map();
  const socket = {
    on: vi.fn((event, handler) => {
      handlers.set(event, handler);
      return socket;
    }),
    emit: vi.fn((event, _payload, acknowledge) => {
      if (event === 'support:join') acknowledge?.({ ok: true });
    }),
    disconnect: vi.fn(),
  };
  return {
    mockIo: vi.fn(() => socket),
    mockSocket: socket,
    mockSocketHandlers: handlers,
  };
});

vi.mock('socket.io-client', () => ({ io: mockIo }));

const openOwnerPreview = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Pratinjau dashboard Owner' }));
};

afterEach(() => {
  mockIo.mockClear();
  mockSocket.on.mockClear();
  mockSocket.emit.mockClear();
  mockSocket.disconnect.mockClear();
  mockSocketHandlers.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.history.pushState({}, '', '/');
  window.localStorage.clear();
});

test('offers a restaurant Waiter role with order access but no cashier or kitchen page', () => {
  const waiterPermissions = getDefaultRolePermissions('WAITER');
  const waiterMenus = getMenusForWorkspaceModules({
    role: 'WAITER',
    permissions: waiterPermissions,
  }, ['orders'], 'restaurant');
  const waiterLabels = waiterMenus.map(([label]) => label);

  expect(getTeamRoleOptions('restaurant', false)).toContain('WAITER');
  expect(getTeamRoleOptions('laundry', false)).not.toContain('WAITER');
  expect(waiterPermissions).toContain('waiterAccess');
  expect(waiterLabels).toContain('Pesanan');
  expect(waiterLabels).toContain('Pengaturan Notifikasi');
  expect(waiterLabels).not.toContain('Kasir');
  expect(waiterLabels).not.toContain('Layar Dapur');
});

test('shows a public product site with platform features and activation prices', () => {
  const { container } = render(<App />);
  expect(screen.getByRole('heading', { name: /Kelola bisnis lebih cerdas.*Tumbuh lebih cepat/i })).toBeDefined();
  expect(screen.getByText('POS & kasir')).toBeDefined();
  expect(screen.getByText('Nota digital WhatsApp')).toBeDefined();
  expect(screen.getByText('Dealer motor')).toBeDefined();
  expect(screen.getByText(/demo selama satu bulan.*Owner Usaha/i)).toBeDefined();
  expect(screen.getByText(/Owner Usaha dapat memilih paket/)).toBeDefined();
  expect(screen.getByText(/15\.000\.000/)).toBeDefined();
  expect(container.querySelector('.public-brand-logo').getAttribute('src')).toBe('/kelolausaha-logo.svg');
});

test('previews the platform-owner console with clearly marked dealer-motor sample data', () => {
  render(<App />);
  openOwnerPreview();
  expect(screen.getByRole('heading', { name: 'Rekap semua usaha' })).toBeDefined();
  expect(screen.getByText(/Mode pratinjau Owner/)).toBeDefined();
  expect(screen.getByText('Dealer Motor Wijaya Abadi Mulia')).toBeDefined();
});

test('lets the owner open business profile management', async () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-2' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Profil Usaha' }));

  expect(await screen.findByRole('heading', { name: 'Profil Usaha' })).toBeDefined();
  expect(screen.getByRole('textbox', { name: /Nama usaha/ }).value).toBe('Dealer Motor Wijaya Abadi Mulia');
  expect(screen.getByRole('textbox', { name: /Alamat usaha/ })).toBeDefined();
  expect(screen.getByLabelText('Logo usaha')).toBeDefined();
});

test('uses the updated business logo across workspace and dashboard branding', async () => {
  localStorage.setItem('ku-demo-theme:dealer_motor', JSON.stringify({
    logoUrl: '/uploads/company/business-logo-new.png',
    dashboardLogoUrl: '/uploads/company/dashboard-logo-old.png',
  }));
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-2' },
  });

  await waitFor(() => {
    expect(document.querySelector('.brand-mark img')?.getAttribute('src'))
      .toBe('/uploads/company/business-logo-new.png');
    expect(document.querySelector('.dealer-switch .dealer-icon img')?.getAttribute('src'))
      .toBe('/uploads/company/business-logo-new.png');
    expect(document.querySelector('.overview-banner .banner-emblem img')?.getAttribute('src'))
      .toBe('/uploads/company/business-logo-new.png');
  });
});

test('opens distinct dealer target and sales report pages instead of the SPK fallback', () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-2' },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Target' }));
  expect(screen.getByRole('heading', { name: 'Target Penjualan' })).toBeDefined();
  expect(screen.getByRole('heading', { name: 'Atur target' })).toBeDefined();
  expect(screen.queryByRole('heading', { name: 'Daftar SPK' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Laporan Penjualan' }));
  expect(screen.getByRole('heading', { name: 'Laporan Penjualan' })).toBeDefined();
  expect(screen.getByRole('heading', { name: 'Rekap per cabang' })).toBeDefined();
  expect(screen.getByRole('heading', { name: 'Rekap per sales' })).toBeDefined();
  expect(screen.queryByRole('heading', { name: 'Daftar SPK' })).toBeNull();
});

test('opens distinct dealer Sales and Customer pages instead of the SPK fallback', () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-2' },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Sales' }));
  expect(screen.getByRole('heading', { name: 'Tim Sales' })).toBeDefined();
  expect(screen.getByRole('heading', { name: 'Performa per sales' })).toBeDefined();
  expect(screen.queryByRole('heading', { name: 'Daftar SPK' })).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Customer' }));
  expect(screen.getByRole('heading', { name: 'Data Pelanggan' })).toBeDefined();
  expect(screen.getByRole('heading', { name: 'Tambah pelanggan' })).toBeDefined();
  expect(screen.queryByRole('heading', { name: 'Daftar SPK' })).toBeNull();
});

test('opens workspace settings from the active workspace and keeps dealer inventory enabled', () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-2' },
  });
  expect(screen.getByRole('button', { name: 'Pengelolaan Stok' })).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Pengelolaan Stok' }));
  expect(screen.getByRole('button', { name: 'Daftar unit' })).toBeDefined();
  expect(screen.getAllByRole('heading', { name: 'Daftar unit' })[0]).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Buka pengaturan workspace' }));
  expect(screen.getByRole('menu', { name: 'Menu pengaturan workspace' })).toBeDefined();
  expect(screen.getByRole('menuitem', { name: /Pengaturan Usaha/ })).toBeDefined();
  expect(screen.getByRole('menuitem', { name: /Pengaturan POS/ })).toBeDefined();
  expect(screen.getByRole('menuitem', { name: /Stok Unit/ })).toBeDefined();
  fireEvent.click(screen.getByRole('menuitem', { name: /Struktur Workspace/ }));

  expect(screen.getByRole('heading', { name: 'Struktur Workspace' })).toBeDefined();
  const vehiclesModule = screen.getByRole('checkbox', { name: /Pengelolaan stok/ });
  expect(vehiclesModule.checked).toBe(true);
  expect(vehiclesModule.disabled).toBe(true);
  expect(vehiclesModule.checked).toBe(true);
  expect(vehiclesModule.parentElement.textContent)
    .toContain('Aktif dan wajib untuk alur stok, PDI, dan pengiriman dealer.');
  fireEvent.click(screen.getByRole('button', { name: 'Pengaturan tema usaha' }));
  expect(screen.getByRole('heading', { name: 'Pengaturan Tampilan Dashboard' })).toBeDefined();
  expect(screen.getByRole('button', { name: 'Terapkan Tema' }).disabled).toBe(false);
  expect(getWorkspaceModulesForBusiness('dealer_motor', ['dashboard'])).toContain('vehicles');
  expect(getWorkspaceModulesForBusiness('retail', ['dashboard'])).not.toContain('vehicles');
});

test('opens each stock-management submenu and updates its direct route', () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-2' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Pengelolaan Stok' }));

  const sections = [
    ['Stok Dealer dan masing-masing POS', 'dealer-stock-location-recap'],
    ['Daftar unit', 'dealer-stock-units'],
    ['Penerimaan menunggu inspeksi', 'dealer-stock-intakes'],
    ['Transfer stok antar Dealer / POS', 'dealer-stock-transfers'],
    ['Riwayat stok masuk/keluar', 'dealer-stock-movements'],
  ];
  sections.forEach(([label, targetId]) => {
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(window.location.hash).toBe(`#/${encodeURIComponent(label)}`);
    expect(document.getElementById(targetId), `${label} should have a section target`).not.toBeNull();
    sections.filter(([sectionLabel]) => sectionLabel !== label).forEach(([, otherTargetId]) => {
      expect(document.getElementById(otherTargetId), `${label} should not show another stock section`).toBeNull();
    });
  });
});

test('grants SPV stock access and gives administrators delivery schedule permission', () => {
  const spvPermissions = getDefaultRolePermissions('SPV');
  const spvMenus = getUserMenus({ role: 'SPV', permissions: spvPermissions });

  expect(spvPermissions).toContain('unitManage');
  expect(spvMenus.some(([label]) => label === 'Pengelolaan Stok')).toBe(true);
  expect(spvMenus.some(([label]) => label === 'Daftar unit')).toBe(true);
  expect(getDefaultRolePermissions('ADMIN')).toContain('deliveryScheduleManage');
  expect(getDefaultRolePermissions('ADMIN')).toContain('pdiManage');
  expect(getDefaultRolePermissions('ADMIN')).toContain('waybillManage');
  expect(getUserMenus({
    role: 'ADMIN',
    permissions: getDefaultRolePermissions('ADMIN'),
  }).some(([label]) => label === 'Surat Jalan')).toBe(true);
  expect(getWorkspaceModulesForBusiness('dealer_motor', ['dashboard'])).toContain('pdi');
});

test('shows ADH waybill approval when delivery is enabled without SPK sales', () => {
  for (const businessType of ['dealer_motor', 'dealer_vehicle']) {
    const savedModules = ['dashboard'];
    const adh = {
      role: 'ADH',
      permissions: filterPermissionsForRole(
        [],
        'ADH',
        businessType,
        savedModules,
      ),
    };
    const workspaceModules = getWorkspaceModulesForBusiness(businessType, savedModules);

    expect(adh.permissions).toContain('waybillApprove');
    expect(getMenusForWorkspaceModules(adh, workspaceModules, businessType)
      .filter(([label]) => label === 'Approval Surat Jalan')).toHaveLength(1);
    expect(getMenusForWorkspaceModules(adh, workspaceModules, businessType)
      .map(([label]) => label)).toContain('Kumpulan Surat Jalan');
    expect(getMenusForWorkspaceModules(adh, ['sales_orders'], businessType)
      .map(([label]) => label)).not.toContain('Approval Surat Jalan');
  }
});

test('shows delivery and delivery scheduling menus to dealer owners with legacy modules', () => {
  for (const businessType of ['dealer_motor', 'dealer_vehicle']) {
    const savedModules = ['dashboard'];
    const owner = {
      role: 'OWNER',
      permissions: filterPermissionsForBusiness(
        getDefaultRolePermissions('OWNER'),
        businessType,
        savedModules,
      ),
    };
    const workspaceModules = getWorkspaceModulesForBusiness(businessType, savedModules);
    const menuLabels = getMenusForWorkspaceModules(owner, workspaceModules, businessType)
      .map(([label]) => label);

    expect(menuLabels).toContain('Surat Jalan');
    expect(menuLabels).toContain('Kumpulan Surat Jalan');
    expect(menuLabels).toContain('Jadwal Pengiriman');
  }
});

test('opens the waybill collection and prints approved waybills', () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-2' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Kumpulan Surat Jalan' }));

  expect(screen.getByRole('heading', { name: 'Daftar Surat Jalan' })).toBeDefined();
  expect(screen.getByRole('columnheader', { name: 'NO. SURAT JALAN' })).toBeDefined();
  expect(screen.getByText('Disetujui ADH')).toBeDefined();
  expect(screen.getByText('PDI selesai · Siap dikirim')).toBeDefined();
  expect(screen.queryByRole('button', { name: 'Cetak SPK SPK-WAM-20261120-0001' })).toBeNull();
  const print = vi.spyOn(window, 'print').mockImplementation(() => {});
  fireEvent.click(screen.getByRole('button', { name: 'Cetak surat jalan SJ-WAM-20261120-0001' }));
  expect(print).toHaveBeenCalledOnce();
});

test('opens the dealer waybill workspace and preloads the selected approved SPK', async () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-2' },
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Jadwal Pengiriman' }));
  expect(await screen.findByRole('heading', { name: 'Jadwal Pengiriman' })).toBeDefined();
  fireEvent.click(await screen.findByRole('button', { name: 'Surat Jalan' }));

  expect(await screen.findByRole('heading', { name: 'Surat Jalan' })).toBeDefined();
  expect(screen.getByRole('combobox', { name: 'Pilih SPK surat jalan' }).value)
    .toBe('SPK-WAM-20261120-0001');
  expect(screen.getByRole('textbox', { name: 'Nama penerima' }).value).toBe('Siti Rahmawati');
  expect(screen.getByRole('textbox', { name: 'Nomor rangka' }).value).toBe('MH1DEMO12345678901');
  expect(screen.getByRole('button', { name: 'Cetak surat jalan' })).toBeDefined();
  expect(screen.getAllByText('PDI selesai · Siap driver').length).toBeGreaterThan(0);
});

test('gives the new dealer sales roles the same access and menus as Sales', () => {
  const permissions = getDefaultRolePermissions('SALES');
  const menus = getUserMenus({ role: 'SALES', permissions }).map(([label]) => label);
  for (const role of ['SALES COUNTER', 'MARKETING', 'DIGITAL MARKETING', 'SALES POS']) {
    expect(getDefaultRolePermissions(role)).toEqual(permissions);
    expect(getUserMenus({ role, permissions }).map(([label]) => label)).toEqual(menus);
  }
});

test('shows Data Inden to users who can view their own or all SPKs', () => {
  expect(getUserMenus({ role: 'SALES', permissions: ['spkViewOwn'] })
    .map(([label]) => label)).toContain('Data Inden');
  expect(getUserMenus({ role: 'ADMIN', permissions: ['spkViewAll'] })
    .map(([label]) => label)).toContain('Data Inden');
  expect(getUserMenus({ role: 'KASIR', permissions: ['posAccess'] })
    .map(([label]) => label)).not.toContain('Data Inden');
});

test('opens the PDI inspection queue from the notification bell', () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-2' },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Prioritas inspeksi PDI' }));

  expect(screen.getByRole('heading', { name: 'Inspeksi unit (PDI)' })).toBeDefined();
  expect(screen.getByRole('heading', { name: 'Antrean inspeksi PDI' })).toBeDefined();
});

test('shows pending waybill approvals on the ADH notification bell', async () => {
  const fetchMock = vi.fn(async (url) => {
    if (url === '/api/auth/session') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          user: {
            id: 'adh-user',
            name: 'ADH Dealer',
            email: 'adh@dealer.test',
            role: 'ADH',
            permissions: ['dashboard', 'waybillApprove', 'attendanceView'],
          },
          business: {
            id: 'dealer-company',
            name: 'Dealer Contoh',
            type: 'dealer_motor',
            modules: ['dashboard', 'employees', 'vehicles', 'pdi', 'delivery'],
            subscription: { status: 'active' },
          },
        }),
      };
    }
    if (url === '/api/dealer-motor/spks?scope=waybillApproval') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          spks: [{
            id: 'spk-pending-waybill',
            status: 'DISETUJUI',
            waybillNumber: 'SJ-001',
            waybillStatus: 'PENDING_APPROVAL',
          }],
        }),
      };
    }
    return { ok: false, status: 404, json: async () => ({ message: 'Not found' }) };
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);

  const notificationButton = await screen.findByRole('button', {
    name: 'Persetujuan Surat Jalan, 1 menunggu',
  });
  fireEvent.click(notificationButton);

  expect(await screen.findByRole('heading', { name: 'Approval Surat Jalan' })).toBeDefined();
});

test('allows ADH to print a waybill immediately after approving it', async () => {
  const pendingSpk = {
    id: 'spk-pending-waybill',
    spkNumber: 'SPK-001',
    customer: 'Pelanggan Dealer',
    motor: 'Motor Dealer',
    sales: 'Sales Dealer',
    amount: 25000000,
    status: 'DISETUJUI',
    waybillNumber: 'SJ-001',
    waybillStatus: 'PENDING_APPROVAL',
  };
  const fetchMock = vi.fn(async (url, options = {}) => {
    if (url === '/api/auth/session') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          user: {
            id: 'adh-user',
            name: 'ADH Dealer',
            email: 'adh@dealer.test',
            role: 'ADH',
            permissions: ['dashboard', 'waybillApprove', 'attendanceView'],
          },
          business: {
            id: 'dealer-company',
            name: 'Dealer Contoh',
            type: 'dealer_motor',
            modules: ['dashboard', 'employees', 'vehicles', 'pdi', 'delivery', 'sales_orders'],
            subscription: { status: 'active' },
          },
        }),
      };
    }
    if (url === '/api/dealer-motor/spks?scope=waybillApproval') {
      return { ok: true, status: 200, json: async () => ({ spks: [pendingSpk] }) };
    }
    if (url.endsWith('/waybill/review') && options.method === 'PATCH') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          spk: {
            ...pendingSpk,
            waybillStatus: 'APPROVED',
            waybillRejectionReason: '',
            deliveryStatus: null,
          },
        }),
      };
    }
    return { ok: false, status: 404, json: async () => ({ message: 'Not found' }) };
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Persetujuan Surat Jalan, 1 menunggu' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Setujui Surat Jalan' }));
  const print = vi.spyOn(window, 'print').mockImplementation(() => {});

  const printButton = await screen.findByRole('button', { name: 'Cetak surat jalan SJ-001' });
  fireEvent.click(printButton);

  expect(print).toHaveBeenCalledOnce();
  expect(document.querySelector('.waybill-print-document[data-printing="true"]')?.textContent)
    .toContain('SJ-001');
  print.mockRestore();
});

test('gives the dedicated PDI role inspection access without stock or sales permissions', () => {
  const permissions = filterPermissionsForRole([], 'PDI', 'dealer_motor', ['dashboard']);
  const labels = getUserMenus({ role: 'PDI', permissions }).map(([label]) => label);

  expect(permissions).toEqual(['dashboard', 'pdiManage', 'attendanceView']);
  expect(labels).toContain('PDI');
  expect(labels).not.toContain('Stok');
  expect(labels).not.toContain('Input SPK');
  expect(getMenusForWorkspaceModules(
    { role: 'PDI', permissions },
    ['dashboard'],
    'dealer_motor',
  ).map(([label]) => label)).toContain('Absensi');

  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-7' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'PDI' }));

  expect(screen.getByRole('heading', { name: 'Inspeksi unit (PDI)' })).toBeDefined();
  expect(screen.getByRole('heading', { name: 'Antrean inspeksi PDI' })).toBeDefined();
  expect(screen.getByRole('button', { name: 'Mulai inspeksi' })).toBeDefined();
});

test('shows dashboard and attendance to business roles independent of employee module selection', () => {
  const menus = getMenusForWorkspaceModules(
    { role: 'StoreStaff', permissions: ['dashboard', 'attendanceView'] },
    ['dashboard'],
    'retail',
  ).map(([label]) => label);

  expect(menus).toContain('Dashboard');
  expect(menus).toContain('Absensi');
});

test('shows the read-only employee directory to HRD', async () => {
  const fetchMock = vi.fn(async (url, options = {}) => {
    if (url === '/api/auth/session') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          user: {
            id: 'hrd-user',
            name: 'HRD Dealer',
            email: 'hrd@dealer.test',
            role: 'HRD',
            permissions: getDefaultRolePermissions('HRD'),
          },
          business: {
            id: 'dealer-company',
            name: 'Dealer Contoh',
            type: 'dealer_motor',
            modules: ['dashboard', 'employees', 'vehicles', 'pdi', 'delivery'],
            subscription: { status: 'active' },
          },
        }),
      };
    }
    if (url === '/api/team/members') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          users: [{
            id: 'employee-1',
            name: 'Sari Karyawan',
            email: 'sari@dealer.test',
            role: 'ADMIN',
            active: true,
            approvalStatus: 'approved',
            branchName: 'Cabang Utama',
          }],
        }),
      };
    }
    if (url === '/api/workspace/operations/branches') {
      return { ok: true, status: 200, json: async () => ({ branches: [] }) };
    }
    return { ok: false, status: 404, json: async () => ({ message: 'Not found' }) };
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);

  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/team/members'));
  fireEvent.click(await screen.findByRole('button', { name: 'User Management' }));

  expect(await screen.findByRole('heading', { name: 'Manajemen karyawan' })).toBeDefined();
  expect(screen.getByText('Sari Karyawan')).toBeDefined();
  expect(screen.getByText('Cabang Utama')).toBeDefined();
  expect(screen.queryByRole('button', { name: /Buat link pendaftaran/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /Nonaktifkan akun|Aktifkan akun/ })).toBeNull();
  expect(screen.getByText(/Pengelolaan akses tetap dilakukan Owner/)).toBeDefined();
});

test('opens POS settings from the workspace quick menu', () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-2' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Buka pengaturan workspace' }));
  fireEvent.click(screen.getByRole('menuitem', { name: /Pengaturan POS/ }));

  expect(screen.getByRole('heading', { name: 'Studio Nota' })).toBeDefined();
});

test('shows the business QRIS in the cashier when QRIS is selected', async () => {
  localStorage.setItem('ku-demo-theme:dealer_motor', JSON.stringify({
    qrisUrl: '/uploads/company/qris.png',
  }));
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-2' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Kasir' }));
  fireEvent.change(screen.getByLabelText('Metode pembayaran'), { target: { value: 'QRIS' } });

  const qrisImage = await screen.findByRole('img', { name: 'QRIS pembayaran KelolaUsaha.store' });
  expect(qrisImage.getAttribute('src'))
    .toBe('/uploads/company/qris.png');
});

test('lets the Super Admin open business profile management', async () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-1' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Profil Usaha' }));

  expect(await screen.findByRole('heading', { name: 'Profil Usaha' })).toBeDefined();
  expect(screen.getByRole('textbox', { name: /Nama usaha/ })).toBeDefined();
});

test('keeps company bookkeeping and Owner invitations unavailable to Super Admin', () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-1' },
  });
  expect(screen.queryByRole('button', { name: 'Pembukuan' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Aktivasi' })).toBeNull();
  expect(screen.queryByRole('status', { name: 'Hitung mundur masa demo' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Pengelolaan Akses' }));
  fireEvent.click(screen.getByRole('button', { name: 'Atur akses Rizky Pratama' }));
  const accessRoles = Array.from(screen.getByLabelText('Peran pengguna').options)
    .map((option) => option.value);
  expect(accessRoles).not.toContain('SUPER ADMIN');
  expect(accessRoles).not.toContain('OWNER');
  fireEvent.click(screen.getByRole('button', { name: 'Batal' }));
  fireEvent.click(screen.getByRole('button', { name: 'User Management' }));
  const roleOptions = Array.from(screen.getByRole('combobox', { name: 'Peran karyawan' }).options)
    .map((option) => option.value);
  expect(roleOptions).not.toContain('SUPER ADMIN');
  expect(roleOptions).not.toContain('OWNER');
});

test('allows an Owner to invite a Super Admin but limits Super Admin invites to operations roles', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ inviteUrl: 'https://kelolausaha.store/?invite=owner-created' }) });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-2' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'User Management' }));
  const inviteRole = screen.getByRole('combobox', { name: 'Peran karyawan' });
  expect(inviteRole.value).toBe('SUPER ADMIN');
  expect(Array.from(inviteRole.options).map((option) => option.value)).toContain('PDI');
  fireEvent.click(screen.getByRole('button', { name: /buat link pendaftaran/i }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
    role: 'SUPER ADMIN',
    branchId: 'preview-branch-primary',
  });
});

test('previews dashboard changes without applying them, then applies them for the demo company', () => {
  const { container } = render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-1' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Tampilan Dashboard' }));
  const midnightTheme = Array.from(container.querySelectorAll('.theme-gallery-card'))
    .find((card) => card.textContent.includes('Midnight Dark'));
  fireEvent.click(within(midnightTheme).getByRole('button', { name: 'Pilih tema' }));
  fireEvent.change(screen.getByLabelText('Mode sidebar'), { target: { value: 'compact' } });
  fireEvent.change(screen.getByLabelText('Gaya kartu'), { target: { value: 'flat' } });

  const appShell = container.querySelector('.app-shell');
  expect(appShell.dataset.theme).toBe('ocean-blue');
  fireEvent.click(screen.getByRole('button', { name: 'Simpan Draft' }));
  expect(appShell.dataset.theme).toBe('ocean-blue');
  expect(JSON.parse(localStorage.getItem('ku-demo-theme-state:dealer_motor')).draft.themeId)
    .toBe('midnight-dark');
  fireEvent.click(screen.getByRole('button', { name: 'Terapkan Tema' }));

  expect(appShell.dataset.theme).toBe('midnight-dark');
  expect(appShell.dataset.dashboardMode).toBe('dark');
  expect(appShell.dataset.sidebar).toBe('compact');
  expect(JSON.parse(localStorage.getItem('ku-demo-theme:dealer_motor')).statCardStyle).toBe('border');
  expect(screen.getByRole('status').textContent).toContain('Tema berhasil diterapkan');
}, 30000);

test('shows enabled dashboard theme choices to the business Owner', () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-2' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Tampilan Dashboard' }));

  const applyButton = screen.getByRole('button', { name: 'Terapkan Tema' });
  expect(applyButton.disabled).toBe(false);
  expect(screen.queryByText(/tidak memiliki izin untuk mengubah tampilan perusahaan/)).toBeNull();
});

test('opens the receipt studio for Owner and Super Admin and saves workspace preferences', async () => {
  render(<App />);
  openOwnerPreview();
  const accountSelector = screen.getByRole('combobox', { name: 'Pilih akun demo' });

  fireEvent.change(accountSelector, { target: { value: 'user-2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Pengaturan Nota' }));
  expect(screen.getByRole('heading', { name: 'Studio Nota' })).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: /Struk Thermal 58\/80mm/ }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Alamat usaha pada nota' }), {
    target: { value: 'Jl. Melati No. 18' },
  });
  fireEvent.change(screen.getByRole('textbox', { name: 'Kontak / WhatsApp pada nota' }), {
    target: { value: '081234567890' },
  });
  fireEvent.change(screen.getByRole('textbox', { name: 'Judul nota' }), {
    target: { value: 'NOTA TOKO' },
  });
  fireEvent.click(screen.getByRole('button', { name: /simpan pengaturan nota/i }));
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Pengaturan nota pratinjau tersimpan'));

  expect(JSON.parse(localStorage.getItem('ku-demo-theme:dealer_motor')).receiptSettings).toMatchObject({
    mode: 'thermal',
    storeAddress: 'Jl. Melati No. 18',
    storePhone: '081234567890',
    title: 'NOTA TOKO',
  });

  fireEvent.change(accountSelector, { target: { value: 'user-1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Pengaturan Nota' }));
  expect(await screen.findByRole('heading', { name: 'Studio Nota' })).toBeDefined();
});

test('loads the Owner receipt settings in a cashier workspace without giving the cashier setup access', async () => {
  const sessionRole = 'KASIR';
  const fetchMock = vi.fn(async (url, options = {}) => {
    if (url === '/api/auth/session') {
      return {
        ok: true,
        json: async () => ({
          user: {
            id: 'laundry-cashier',
            name: 'Ayu Kasir',
            email: 'kasir@laundry.test',
            role: sessionRole,
            permissions: sessionRole === 'KASIR'
              ? ['dashboard', 'posAccess', 'priceManage', 'transactionsView', 'receiptsView', 'attendanceView']
              : ['dashboard', 'customerManage', 'attendanceView'],
          },
          business: {
            id: 'laundry-business',
            name: 'LONDRI BERKAH ABADI',
            type: 'laundry',
            modules: ['dashboard', 'products', 'prices', 'pos', 'transactions', 'digital_receipts', 'customers', 'laundry_orders', 'employees'],
          },
        }),
      };
    }
    if (url === '/api/operations/dashboard') {
      return { ok: true, json: async () => ({}) };
    }
    if (url === '/api/workspace/theme') {
      return {
        ok: true,
        json: async () => ({
          businessType: 'laundry',
          themeSettings: {
            logoUrl: '/uploads/company/laundry-logo.png',
            receiptSettings: {
              mode: 'thermal',
              accent: 'emerald',
              storeAddress: 'Jl. Melati No. 18',
              footerNote: 'Terima kasih sudah mencuci di sini.',
            },
          },
        }),
      };
    }
    if (url === '/uploads/company/laundry-logo.png') {
      return {
        ok: true,
        blob: async () => new Blob(['logo'], { type: 'image/png' }),
      };
    }
    if (url === '/api/operations/orders/laundry-order-immediate/receipt-link') {
      return {
        ok: true,
        json: async () => ({
          url: 'https://kelolausaha.store/#receipt=receipt-link-token',
          expiresAt: '2027-01-03T10:00:00.000Z',
        }),
      };
    }
    if (url === '/api/operations/orders' && options.method === 'POST') {
      const request = JSON.parse(options.body);
      return {
        ok: true,
        status: 201,
        json: async () => ({
          order: {
            id: `laundry-order-${request.paymentTiming}`,
            orderNumber: request.paymentTiming === 'after_completion'
              ? 'LDR-20261202-0002'
              : 'LDR-20261202-0001',
            status: 'received',
            paymentTiming: request.paymentTiming,
            paymentStatus: request.initialPayment ? 'paid' : 'unpaid',
            customerName: 'Ayu',
            customerPhone: '081234567890',
            subtotal: 30000,
            total: 30000,
            details: {
              ...request.details,
              clothingItems: request.clothingItems,
            },
            items: [{
              productId: 'wash-express',
              name: 'Cuci komplit express',
              unit: 'kg',
              quantity: 2.5,
              unitPrice: 12000,
              total: 30000,
            }],
            createdAt: '2026-12-02T10:00:00.000Z',
          },
        }),
      };
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);

  render(<App />);

  expect(await screen.findByText('KASIR')).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Transaksi Baru' }));
  expect(await screen.findByRole('heading', { name: 'Transaksi Baru' })).toBeDefined();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih paket laundry' }), {
    target: { value: 'wash-express' },
  });
  fireEvent.change(screen.getByLabelText('Jenis pakaian 1'), { target: { value: 'Kemeja' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Jumlah pakaian 1' }), {
    target: { value: '2' },
  });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Berat timbangan awal' }), {
    target: { value: '2.5' },
  });
  expect(screen.getAllByText(/30\.000/).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('button', { name: /Tambah paket/ }));
  expect(screen.getByText('2.5')).toBeDefined();
  expect(await screen.findByRole('region', { name: 'Pengaturan nota aktif' })).toBeDefined();
  expect(screen.getByText('Struk Thermal 58/80mm')).toBeDefined();
  expect(screen.getByText('Jl. Melati No. 18')).toBeDefined();
  expect(screen.queryByRole('button', { name: 'Pengaturan Nota' })).toBeNull();
  expect(fetchMock).toHaveBeenCalledWith('/api/workspace/theme');

  fireEvent.change(screen.getByLabelText('Nama pelanggan'), { target: { value: 'Ayu' } });
  fireEvent.change(screen.getByLabelText('Nomor WhatsApp'), { target: { value: '081234567890' } });
  expect(screen.queryByLabelText('Jumlah dibayar langsung')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Lanjut ke kasir untuk bayar/ }));
  expect(await screen.findByRole('heading', { name: 'Kasir' })).toBeDefined();
  const amountInput = screen.getByLabelText('Jumlah dibayar langsung');
  const paymentMethodInput = screen.getByLabelText('Metode pembayaran langsung');
  expect(amountInput.value).toBe('30000');
  fireEvent.change(paymentMethodInput, { target: { value: 'Transfer' } });
  fireEvent.change(amountInput, {
    target: { value: '40000' },
  });
  fireEvent.submit(amountInput.closest('form'));
  expect(screen.getByRole('status').textContent).toContain('pembayaran non-tunai');
  expect(fetchMock.mock.calls.filter(([url]) => url === '/api/operations/orders')).toHaveLength(0);

  fireEvent.change(paymentMethodInput, { target: { value: 'Tunai' } });
  expect(screen.getByText(/Kembalian Rp\s?10\.000/)).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: /Bayar & masuk antrean proses/ }));
  expect(await screen.findByRole('heading', { name: 'Status cucian' })).toBeDefined();
  expect(screen.getByRole('status').textContent).toContain('Kembalian');
  expect(screen.getByText('LDR-20261202-0001')).toBeDefined();
  expect(screen.getByRole('button', { name: /Buka WhatsApp · Nota lunas/ })).toBeDefined();
  const openWhatsApp = vi.spyOn(window, 'open').mockReturnValue({});
  fireEvent.click(screen.getByRole('button', { name: 'Buka WhatsApp · Update status' }));
  expect(openWhatsApp).toHaveBeenCalledOnce();
  const statusUrl = new URL(openWhatsApp.mock.calls[0][0]);
  expect(statusUrl.origin).toBe('https://wa.me');
  expect(statusUrl.pathname).toBe('/6281234567890');
  expect(statusUrl.searchParams.get('text')).toContain('⏳ *MENUNGGU PROSES*');
  expect(statusUrl.searchParams.get('text')).toContain('*LONDRI BERKAH ABADI*');
  expect(statusUrl.searchParams.get('text')).not.toContain('receipt-link-token');
  const whatsappWindow = { location: { replace: vi.fn() }, close: vi.fn() };
  openWhatsApp.mockReturnValueOnce(whatsappWindow);
  fireEvent.click(screen.getByRole('button', { name: 'Buka WhatsApp · Nota lunas' }));
  await waitFor(() => {
    expect(whatsappWindow.location.replace).toHaveBeenCalledOnce();
  });
  const receiptMessageUrl = new URL(whatsappWindow.location.replace.mock.calls[0][0]);
  expect(receiptMessageUrl.origin).toBe('https://wa.me');
  expect(receiptMessageUrl.searchParams.get('text')).toContain('NOTA PEMBAYARAN LAUNDRY');
  expect(receiptMessageUrl.searchParams.get('text')).toContain('https://kelolausaha.store/#receipt=receipt-link-token');
  expect(fetchMock).toHaveBeenCalledWith(
    '/api/operations/orders/laundry-order-immediate/receipt-link',
    { method: 'POST' },
  );
  expect(await screen.findByText(/Tautan nota digital berlaku sampai/)).toBeDefined();
  const createOrderRequest = fetchMock.mock.calls.find(([url]) => url === '/api/operations/orders');
  expect(JSON.parse(createOrderRequest[1].body)).toMatchObject({
    customerName: 'Ayu',
    customerPhone: '081234567890',
    details: {
      serviceName: 'Cuci komplit express',
      pricingUnit: 'kg',
      weight: 2.5,
    },
    clothingItems: [{ name: 'Kemeja', quantity: 2 }],
    paymentTiming: 'immediate',
    initialPayment: 30000,
  });

  fireEvent.click(screen.getByRole('button', { name: 'Transaksi Baru' }));
  expect(await screen.findByRole('heading', { name: 'Transaksi Baru' })).toBeDefined();
  fireEvent.change(screen.getByLabelText('Jenis pakaian 1'), { target: { value: 'Celana' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Jumlah pakaian 1' }), {
    target: { value: '1' },
  });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Berat timbangan awal' }), {
    target: { value: '1.5' },
  });
  fireEvent.click(screen.getByRole('button', { name: /Tambah paket/ }));
  fireEvent.change(screen.getByLabelText('Nama pelanggan'), { target: { value: 'Ayu' } });
  fireEvent.change(screen.getByLabelText('Nomor WhatsApp'), { target: { value: '081234567890' } });
  fireEvent.change(screen.getByLabelText('Waktu pembayaran laundry'), {
    target: { value: 'after_completion' },
  });
  expect(screen.queryByLabelText('Jumlah dibayar sekarang')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Simpan & masuk antrean proses/ }));
  expect(await screen.findByText('LDR-20261202-0002')).toBeDefined();
  const deferredOrderRequest = fetchMock.mock.calls
    .filter(([url]) => url === '/api/operations/orders')
    .map(([, options]) => JSON.parse(options.body))[1];
  expect(deferredOrderRequest).toMatchObject({
    paymentTiming: 'after_completion',
    initialPayment: 0,
    details: { weight: 1.5 },
    clothingItems: [{ name: 'Celana', quantity: 1 }],
  });
});

test('persists role changes and deactivation/reactivation of approved employees', async () => {
  const ownerId = '123e4567-e89b-12d3-a456-426614174001';
  const employeeId = '123e4567-e89b-12d3-a456-426614174002';
  const laundryModules = [
    'dashboard', 'products', 'prices', 'pos', 'transactions', 'digital_receipts',
    'customers', 'laundry_orders', 'inventory', 'employees',
  ];
  const employee = {
    id: employeeId,
    name: 'Aditia',
    email: 'aditia@laundry.test',
    role: 'SALES',
    permissions: ['dashboard', 'spkCreate', 'spkViewOwn', 'customerManage', 'attendanceView'],
    active: true,
    approvalStatus: 'approved',
  };
  const fetchMock = vi.fn(async (url, options = {}) => {
    if (url === '/api/auth/session') {
      return {
        ok: true,
        json: async () => ({
          user: {
            id: ownerId,
            name: 'Owner Laundry',
            email: 'owner@laundry.test',
            role: 'OWNER',
            permissions: ['dashboard', 'accessManage', 'themeManage', 'userManage'],
          },
          business: {
            id: '123e4567-e89b-12d3-a456-426614174003',
            name: 'LONDRI BERKAH ABADI',
            type: 'laundry',
            modules: laundryModules,
          },
        }),
      };
    }
    if (url === '/api/operations/dashboard') {
      return { ok: true, json: async () => ({}) };
    }
    if (url === '/api/team/members' && options.method !== 'PATCH') {
      return {
        ok: true,
        json: async () => ({
          users: [{
            id: ownerId,
            name: 'Owner Laundry',
            email: 'owner@laundry.test',
            role: 'OWNER',
            permissions: ['dashboard', 'accessManage', 'themeManage', 'userManage'],
            active: true,
          }, employee],
        }),
      };
    }
    if (url === '/api/billing/status') {
      return {
        ok: true,
        json: async () => ({
          business: {
            name: 'LONDRI BERKAH ABADI',
            type: 'laundry',
            modules: laundryModules,
            themeSettings: {},
            subscription: { status: 'active' },
          },
          notifications: [],
        }),
      };
    }
    if (url === '/api/finance/entries') {
      return { ok: true, json: async () => ({ entries: [] }) };
    }
    if (url === '/api/workspace/operations/branches') {
      return { ok: true, json: async () => ({ branches: [] }) };
    }
    if (url === `/api/team/members/${employeeId}/access` && options.method === 'PATCH') {
      const body = JSON.parse(options.body);
      return { ok: true, json: async () => ({ user: { ...employee, ...body } }) };
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);

  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Pengelolaan Akses' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Atur akses Aditia' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Peran pengguna' }), {
    target: { value: 'KASIR' },
  });
  expect(screen.getByRole('checkbox', { name: /Kasir \/ POS/ }).checked).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: /Simpan perubahan/ }));

  await waitFor(() => expect(screen.getByText('KASIR')).toBeDefined());
  const updateCall = fetchMock.mock.calls.find(([url, options]) => (
    url === `/api/team/members/${employeeId}/access` && options?.method === 'PATCH'
  ));
  expect(updateCall).toBeDefined();
  expect(JSON.parse(updateCall[1].body)).toMatchObject({
    role: 'KASIR',
    active: true,
    permissions: expect.arrayContaining(['posAccess', 'priceManage', 'transactionsView', 'receiptsView']),
  });
  expect(JSON.parse(updateCall[1].body).permissions).not.toContain('spkCreate');

  const confirmSpy = vi.spyOn(window, 'confirm')
    .mockReturnValueOnce(false)
    .mockReturnValue(true);
  fireEvent.click(await screen.findByRole('button', { name: 'User Management' }));
  const deactivateButton = await screen.findByRole('button', { name: 'Nonaktifkan akun Aditia' });
  fireEvent.click(deactivateButton);
  expect(screen.getByRole('button', { name: 'Nonaktifkan akun Aditia' })).toBeDefined();
  expect(confirmSpy).toHaveBeenLastCalledWith('Nonaktifkan akun Aditia?');

  fireEvent.click(screen.getByRole('button', { name: 'Nonaktifkan akun Aditia' }));
  const activateButton = await screen.findByRole('button', { name: 'Aktifkan akun Aditia' });
  const deactivationCall = fetchMock.mock.calls.filter(([url, options]) => (
    url === `/api/team/members/${employeeId}/access` && options?.method === 'PATCH'
  ))[1];
  expect(JSON.parse(deactivationCall[1].body)).toMatchObject({ role: 'KASIR', active: false });

  fireEvent.click(activateButton);
  await screen.findByRole('button', { name: 'Nonaktifkan akun Aditia' });
  const memberStatusCalls = fetchMock.mock.calls.filter(([url, options]) => (
    url === `/api/team/members/${employeeId}/access` && options?.method === 'PATCH'
  ));
  expect(memberStatusCalls).toHaveLength(3);
  expect(JSON.parse(memberStatusCalls[2][1].body)).toMatchObject({ role: 'KASIR', active: true });
});

test('shows tenant summaries only after platform-owner authentication', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({ message: 'Silakan masuk kembali.' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({}) })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        user: { id: 'platform-owner', name: 'Owner Platform', email: 'owner@kelolausaha.store', role: 'PLATFORM_OWNER' },
      }),
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        businesses: [{
          id: 'company-1',
          name: 'Dealer Motor Nusantara',
          business_type: 'dealer_motor',
          owner_email: 'admin@dealer.co.id',
          status: 'trial',
          trial_ends_at: '2026-12-20T00:00:00Z',
          user_count: 2,
          paid_order_count: 0,
          lifetime_revenue: 0,
        }],
        summary: { total: 1, trials: 1, active: 0, paidRevenue: 0 },
      }),
    });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);
  fireEvent.click(screen.getByRole('link', { name: /masuk/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Masuk dengan OTP' }));
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'owner@kelolausaha.store' } });
  fireEvent.click(screen.getByRole('button', { name: /kirim kode otp/i }));
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Cek email Anda' })).toBeDefined());
  fireEvent.change(screen.getByLabelText('Kode OTP'), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: /verifikasi email/i }));
  await waitFor(() => expect(screen.getByText('Dealer Motor Nusantara')).toBeDefined());
  expect(fetchMock.mock.calls[3][0]).toBe('/api/platform/businesses');
  expect(screen.queryByRole('combobox', { name: 'Pilih akun demo' })).toBeNull();
});

test('restores a signed-in platform-owner session after returning from checkout', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        user: { id: 'platform-owner', name: 'Owner Platform', email: 'owner@kelolausaha.store', role: 'PLATFORM_OWNER' },
      }),
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        businesses: [],
        summary: { total: 0, trials: 0, active: 0, paidRevenue: 0 },
      }),
    });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Rekap semua usaha' })).toBeDefined());
  expect(fetchMock.mock.calls[0][0]).toBe('/api/auth/session');
  expect(fetchMock.mock.calls[1][0]).toBe('/api/platform/businesses');
  expect(screen.queryByRole('link', { name: 'Masuk' })).toBeNull();
});

test('shows activation dates and lets only the platform owner activate a workspace manually', async () => {
  const companyId = '11111111-1111-4111-8111-111111111111';
  const fetchMock = vi.fn(async (url, options) => {
    if (url === '/api/auth/session') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          user: { id: 'platform-owner', name: 'Owner Platform', email: 'owner@kelolausaha.store', role: 'PLATFORM_OWNER' },
        }),
      };
    }
    if (url === '/api/platform/businesses') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          businesses: [{
            id: companyId,
            name: 'Dealer Contoh',
            workspace_url: 'https://dealer-contoh.kelolausaha.store',
            business_type: 'dealer_motor',
            status: 'trial',
            plan_id: null,
            trial_ends_at: '2026-12-20T00:00:00Z',
            user_count: 2,
            active_branch_count: 1,
            branch_limit: 3,
            addon_branch_count: 0,
            paid_order_count: 0,
            lifetime_revenue: 0,
          }],
          summary: { total: 1, trials: 1, active: 0, paidRevenue: 0 },
          activity: {
            recentBusinesses: [{
              id: companyId,
              name: 'Dealer Contoh',
              workspace_url: 'https://dealer-contoh.kelolausaha.store',
              business_type: 'dealer_motor',
              created_at: '2026-11-20T08:00:00Z',
              activated_at: '2026-11-20T08:00:00Z',
              active_until: null,
              trial_ends_at: '2026-12-20T00:00:00Z',
              plan_id: null,
              subscription_status: 'trial',
            }],
            recentPayments: [],
          },
        }),
      };
    }
    if (url === `/api/platform/businesses/${companyId}/manual-activation`) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          business: {
            id: companyId,
            planId: 'month_1',
            status: 'active',
            activatedAt: '2026-11-23T12:00:00Z',
            activeUntil: '2026-12-23T12:00:00Z',
          },
        }),
      };
    }
    return { ok: false, status: 404, json: async () => ({ message: 'Not found' }) };
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);

  expect(await screen.findByRole('heading', { name: 'Rekap semua usaha' })).toBeDefined();
  expect(screen.getByRole('heading', { name: 'Aktivitas workspace terbaru' })).toBeDefined();
  expect(screen.getByText('WAKTU AKTIVASI')).toBeDefined();
  expect(screen.getByText('AKTIF SAMPAI')).toBeDefined();
  const workspaceLinks = await screen.findAllByRole('link', { name: 'Buka workspace Dealer Contoh' });
  expect(workspaceLinks).toHaveLength(2);
  expect(workspaceLinks[0].getAttribute('href')).toBe('https://dealer-contoh.kelolausaha.store');
  expect(screen.getByText(/Pembayaran Midtrans tetap mengaktifkan paket otomatis sesuai pembayaran/)).toBeDefined();

  fireEvent.change(await screen.findByRole('combobox', { name: 'Paket aktivasi manual Dealer Contoh' }), {
    target: { value: 'month_1' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Aktifkan' }));

  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
    `/api/platform/businesses/${companyId}/manual-activation`,
    expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ planId: 'month_1' }),
    }),
  ));
  expect(await screen.findByRole('status')).toBeDefined();
});

test('opens account profile and logs out from the account menu', async () => {
  const fetchMock = vi.fn(async (url) => {
    if (url === '/api/auth/session') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          user: {
            id: 'platform-owner',
            name: 'Owner Platform',
            email: 'owner@kelolausaha.store',
            role: 'PLATFORM_OWNER',
          },
        }),
      };
    }
    if (url === '/api/platform/businesses') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          businesses: [],
          summary: { total: 0, trials: 0, active: 0, paidRevenue: 0 },
        }),
      };
    }
    if (url === '/api/platform/support/tickets') {
      return { ok: true, json: async () => ({ tickets: [] }) };
    }
    if (url === '/api/auth/logout') {
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    }
    if (url === '/api/auth/change-password') {
      return { ok: true, status: 200, json: async () => ({ message: 'Password berhasil diubah.' }) };
    }
    return { ok: false, status: 404, json: async () => ({ message: 'Not found' }) };
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);

  await screen.findByRole('heading', { name: 'Rekap semua usaha' });
  fireEvent.click(screen.getByRole('button', { name: 'Menu akun' }));
  fireEvent.click(screen.getByRole('button', { name: 'Profil Saya' }));
  const profile = await screen.findByRole('dialog', { name: 'Profil Saya' });
  expect(profile.textContent).toContain('owner@kelolausaha.store');
  expect(profile.textContent).toContain('PLATFORM OWNER');
  fireEvent.change(within(profile).getByLabelText(/^Password baru/), { target: { value: 'password baru 123' } });
  fireEvent.change(within(profile).getByLabelText('Ulangi password baru'), { target: { value: 'password baru 123' } });
  fireEvent.click(within(profile).getByRole('button', { name: 'Simpan password' }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
    '/api/auth/change-password',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ currentPassword: '', newPassword: 'password baru 123' }),
    }),
  ));
  expect(await within(profile).findByText('Password berhasil diubah.')).toBeDefined();

  fireEvent.click(within(profile).getByRole('button', { name: 'Tutup' }));
  fireEvent.click(screen.getByRole('button', { name: 'Menu akun' }));
  fireEvent.click(screen.getByRole('button', { name: 'Keluar' }));

  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/auth/logout', { method: 'POST' }));
  expect(await screen.findByRole('link', { name: 'Masuk' })).toBeDefined();
});

test('creates a sequential SPK draft for the selected date', () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-5' },
  });
  fireEvent.click(screen.getAllByRole('button', { name: /buat spk baru/i })[0]);
  fireEvent.change(screen.getByLabelText(/tanggal/i), { target: { value: '2026-11-20' } });
  fireEvent.click(screen.getByRole('button', { name: /simpan draft/i }));
  expect(screen.getByRole('status').textContent).toContain('SPK-WAM-20261120-0004');
  expect(screen.getByRole('status').textContent).toContain('draft');
});

test('allows Super Admin to set permissions for an individual user', () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-1' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Pengelolaan Akses' }));
  fireEvent.click(screen.getByRole('button', { name: 'Atur akses Rizky Pratama' }));

  const reportPermission = screen.getByLabelText(/Laporan & performa/);
  expect(reportPermission.checked).toBe(false);
  fireEvent.click(reportPermission);
  fireEvent.click(screen.getByRole('button', { name: 'Simpan perubahan' }));

  const salesRow = screen.getByText('Rizky Pratama').closest('tr');
  expect(salesRow.textContent).toContain('6 modul diizinkan');

  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-5' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Laporan Penjualan' }));
  expect(screen.getByRole('heading', { name: 'Laporan Penjualan' })).toBeDefined();
});

test('verifies email first, then creates a business with its selected modules', async () => {
  const fetchMock = vi.fn(async (url) => {
    if (url === '/api/auth/session') return { ok: false, status: 401, json: async () => ({}) };
    if (url === '/api/auth/request-otp') return { ok: true, json: async () => ({}) };
    if (url === '/api/auth/verify-otp') {
      return {
        ok: true,
        json: async () => ({
          user: { id: 'new-owner', name: 'Rani WAM', email: 'rani@wam.co.id', role: 'OWNER' },
        }),
      };
    }
    if (url === '/api/auth/setup-business') {
      return {
        ok: true,
        json: async () => ({
        user: { id: 'new-owner', name: 'Rani WAM', email: 'rani@wam.co.id', role: 'OWNER' },
        business: {
          id: 'company-retail',
          name: 'Toko Rani',
          slug: 'toko-rani',
          workspaceUrl: 'https://toko-rani.kelolausaha.store',
          type: 'retail',
          modules: ['dashboard', 'pos'],
          subscription: {
            status: 'trial',
            trialEndsAt: new Date(Date.now() + 30 * 86400000).toISOString(),
          },
        },
        }),
      };
    }
    return { ok: true, json: async () => ({}) };
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);
  fireEvent.click(screen.getByRole('link', { name: /daftar/i }));
  expect(screen.getByRole('heading', { name: 'Buat workspace usaha' })).toBeDefined();

  fireEvent.change(screen.getByLabelText('Nama lengkap'), { target: { value: 'Rani WAM' } });
  fireEvent.change(screen.getByLabelText('Nomor HP'), { target: { value: '081234567890' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'rani@wam.co.id' } });
  fireEvent.change(screen.getByLabelText(/Password \(min. 6 karakter/), { target: { value: 'password rani 123' } });
  fireEvent.change(screen.getByLabelText('Ulangi password'), { target: { value: 'password rani 123' } });
  fireEvent.click(screen.getByRole('button', { name: /kirim kode otp/i }));

  await waitFor(() => expect(screen.getByRole('heading', { name: 'Cek email Anda' })).toBeDefined());
  expect(screen.getByText('rani@wam.co.id')).toBeDefined();
  const request = JSON.parse(fetchMock.mock.calls[1][1].body);
  expect(request.registerAccount).toBe(true);
  expect(request.businessName).toBeUndefined();
  expect(request.password).toBeUndefined();
  fireEvent.change(screen.getByLabelText('Kode OTP'), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: /verifikasi email/i }));
  const verifyCall = fetchMock.mock.calls.find(([url]) => url === '/api/auth/verify-otp');
  expect(JSON.parse(verifyCall[1].body).password).toBe('password rani 123');
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Siapkan usaha Anda' })).toBeDefined());
  fireEvent.change(screen.getByLabelText('Nama usaha'), { target: { value: 'Toko Rani' } });
  fireEvent.change(screen.getByLabelText('Alamat usaha'), { target: { value: 'Jalan Merdeka 10, Bojonegoro' } });
  fireEvent.change(screen.getByLabelText('Jenis usaha'), { target: { value: 'retail' } });
  fireEvent.click(screen.getByLabelText('Data pelanggan'));
  fireEvent.click(screen.getByRole('button', { name: /buat workspace usaha/i }));
  await waitFor(() => expect(screen.getByLabelText('Link workspace usaha').value)
    .toBe('https://toko-rani.kelolausaha.store'));
  fireEvent.click(screen.getByRole('button', { name: /Buka workspace/ }));
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeDefined());
  expect(screen.getByText('Rani WAM')).toBeDefined();
  expect(screen.getByRole('status', { name: 'Hitung mundur masa demo' })).toBeDefined();
  expect(screen.getByText('Demo gratis tersisa')).toBeDefined();
  expect(screen.getByRole('button', { name: 'Pembukuan' })).toBeDefined();
  expect(screen.getByRole('button', { name: 'Pengelolaan Akses' })).toBeDefined();
  expect(screen.getByRole('button', { name: 'Kasir Toko' })).toBeDefined();
  expect(screen.queryByRole('button', { name: 'Stok' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Semua Unit' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Input SPK' })).toBeNull();
  const setupCall = fetchMock.mock.calls.find(([url]) => url === '/api/auth/setup-business');
  expect(verifyCall).toBeDefined();
  expect(setupCall).toBeDefined();
  const setupPayload = JSON.parse(setupCall[1].body);
  expect(setupPayload.businessName).toBe('Toko Rani');
  expect(setupPayload.businessAddress).toBe('Jalan Merdeka 10, Bojonegoro');
  expect(setupPayload.businessType).toBe('retail');
  expect(setupPayload.modules).not.toContain('customers');
});

test('logs in with the submitted email and password', async () => {
  const fetchMock = vi.fn(async (url) => {
    if (url === '/api/auth/session') return { ok: false, status: 401, json: async () => ({}) };
    if (url === '/api/auth/login') {
      return {
        ok: true,
        json: async () => ({
          user: {
            id: 'login-owner',
            name: 'Rani WAM',
            email: 'rani@wam.co.id',
            role: 'OWNER',
            permissions: ['dashboard'],
          },
          business: {
            id: 'company-retail',
            name: 'Toko Rani',
            slug: 'toko-rani',
            type: 'retail',
            modules: ['dashboard', 'pos'],
          },
        }),
      };
    }
    if (url === '/api/team/members') return { ok: true, json: async () => ({ users: [] }) };
    return { ok: true, json: async () => ({}) };
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);

  fireEvent.click(screen.getByRole('link', { name: 'Masuk' }));
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'rani@wam.co.id' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password rani 123' } });
  fireEvent.click(screen.getByRole('button', { name: 'Masuk →' }));

  expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeDefined();
  const loginCall = fetchMock.mock.calls.find(([url]) => url === '/api/auth/login');
  expect(JSON.parse(loginCall[1].body)).toEqual({
    email: 'rani@wam.co.id',
    password: 'password rani 123',
  });
});

test('lets users request and complete a password reset with an email OTP', async () => {
  const fetchMock = vi.fn(async (url) => {
    if (url === '/api/auth/session') return { ok: false, status: 401, json: async () => ({}) };
    if (url === '/api/auth/request-password-reset') {
      return { ok: true, json: async () => ({ message: 'Jika email terdaftar, kode reset dikirim.' }) };
    }
    if (url === '/api/auth/reset-password') {
      return { ok: true, json: async () => ({ message: 'Password berhasil diubah. Silakan masuk.' }) };
    }
    return { ok: true, json: async () => ({}) };
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);

  fireEvent.click(screen.getByRole('link', { name: 'Masuk' }));
  fireEvent.click(screen.getByRole('button', { name: 'Lupa password?' }));
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'rani@wam.co.id' } });
  fireEvent.click(screen.getByRole('button', { name: /kirim kode reset/i }));
  await screen.findByRole('heading', { name: 'Buat password baru' });
  fireEvent.change(screen.getByLabelText('Kode OTP'), { target: { value: '123456' } });
  fireEvent.change(screen.getByLabelText(/^Password baru/), { target: { value: 'password baru 123' } });
  fireEvent.change(screen.getByLabelText('Ulangi password baru'), { target: { value: 'password baru 123' } });
  fireEvent.click(screen.getByRole('button', { name: /Simpan password baru/ }));

  expect(await screen.findByText('Password berhasil diubah. Silakan masuk.')).toBeDefined();
  const resetCall = fetchMock.mock.calls.find(([url]) => url === '/api/auth/reset-password');
  expect(JSON.parse(resetCall[1].body)).toEqual({
    email: 'rani@wam.co.id',
    otp: '123456',
    password: 'password baru 123',
  });
});

test('lets an Admin create a user with an initial password in the workspace', async () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-4' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'User Management' }));
  await screen.findByRole('heading', { name: 'Manajemen karyawan' });
  for (const role of ['SALES COUNTER', 'MARKETING', 'DIGITAL MARKETING', 'SALES POS']) {
    expect(screen.getByRole('option', { name: role })).toBeDefined();
  }

  fireEvent.change(screen.getByLabelText('Nama lengkap'), { target: { value: 'Dewi Admin' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'dewi@example.test' } });
  fireEvent.change(screen.getByLabelText(/Password awal/), { target: { value: 'password dewi 123' } });
  fireEvent.click(screen.getByRole('button', { name: /Buat pengguna/ }));

  expect(await screen.findByText('dewi@example.test')).toBeDefined();
  expect(screen.getByRole('status').textContent).toContain('Pengguna Dewi Admin berhasil dibuat');
});

test('creates an employee registration link through the server', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) })
    .mockResolvedValue({
      ok: true,
      json: async () => ({ inviteUrl: 'https://kelolausaha.store/?invite=abc123' }),
    }));
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-1' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'User Management' }));
  fireEvent.click(screen.getByRole('button', { name: /buat link pendaftaran/i }));

  await waitFor(() => expect(screen.getByLabelText('Link pendaftaran karyawan').value)
    .toBe('https://kelolausaha.store/?invite=abc123'));
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({
    role: 'ADMIN',
    branchId: 'preview-branch-primary',
  });
});

test('menu navigation updates the URL and exposes delivery and consumer maps only to drivers', async () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-2' },
  });
  expect(screen.queryByRole('button', { name: 'Pengiriman' })).toBeNull();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-6' },
  });
  expect(screen.getByRole('button', { name: 'Pengiriman' })).toBeDefined();
  expect(await screen.findByRole('button', { name: 'Map Konsumen' })).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Pengiriman' }));
  expect(window.location.hash).toBe('#/Pengiriman');
  expect(screen.getByText(/Masuk dengan akun DRIVER/)).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Map Konsumen' }));
  expect(window.location.hash).toBe('#/Map%20Konsumen');
  expect(screen.getByRole('heading', { name: 'Map Konsumen' })).toBeDefined();
});

test('does not show the OTP step when the email service rejects a request', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) })
    .mockResolvedValue({
      ok: false,
      json: async () => ({ message: 'Email tidak dapat dikirim.' }),
    }));
  render(<App />);
  fireEvent.click(screen.getByRole('link', { name: /daftar/i }));
  fireEvent.change(screen.getByLabelText('Nama lengkap'), { target: { value: 'Rani WAM' } });
  fireEvent.change(screen.getByLabelText('Nomor HP'), { target: { value: '081234567890' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'rani@wam.co.id' } });
  fireEvent.change(screen.getByLabelText(/Password \(min. 6 karakter/), { target: { value: 'password rani 123' } });
  fireEvent.change(screen.getByLabelText('Ulangi password'), { target: { value: 'password rani 123' } });
  fireEvent.click(screen.getByRole('button', { name: /kirim kode otp/i }));

  expect((await screen.findByRole('alert')).textContent).toContain('Email tidak dapat dikirim.');
  expect(screen.queryByRole('heading', { name: 'Cek email Anda' })).toBeNull();
});

test('opens the employee registration form from an invite link', async () => {
  window.history.pushState({}, '', '/?invite=abc123');
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) })
    .mockResolvedValue({ ok: true, json: async () => ({}) });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);

  expect(screen.getByRole('heading', { name: 'Daftar sebagai karyawan' })).toBeDefined();
  expect(screen.queryByLabelText('Nama usaha')).toBeNull();
  fireEvent.change(screen.getByLabelText('Nama lengkap'), { target: { value: 'Rani Karyawan' } });
  fireEvent.change(screen.getByLabelText('Nomor HP'), { target: { value: '081234567890' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'rani@wam.co.id' } });
  fireEvent.change(screen.getByLabelText(/Password \(min. 6 karakter/), { target: { value: 'password rani 123' } });
  fireEvent.change(screen.getByLabelText('Ulangi password'), { target: { value: 'password rani 123' } });
  fireEvent.click(screen.getByRole('button', { name: /kirim kode otp/i }));

  await waitFor(() => expect(fetchMock).toHaveBeenCalled());
  expect(JSON.parse(fetchMock.mock.calls[1][1].body).inviteToken).toBe('abc123');
});

test('shows pending approval after employee OTP verification without opening a session', async () => {
  window.history.pushState({}, '', '/?invite=abc123');
  const fetchMock = vi.fn()
    .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({}) })
    .mockResolvedValueOnce({
      ok: true,
      status: 202,
      json: async () => ({
        pendingApproval: true,
        message: 'Pendaftaran berhasil. Akun Anda dapat digunakan setelah disetujui Owner atau Super Admin.',
      }),
    });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);
  fireEvent.change(screen.getByLabelText('Nama lengkap'), { target: { value: 'Rani Karyawan' } });
  fireEvent.change(screen.getByLabelText('Nomor HP'), { target: { value: '081234567890' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'rani@wam.co.id' } });
  fireEvent.change(screen.getByLabelText(/Password \(min. 6 karakter/), { target: { value: 'password rani 123' } });
  fireEvent.change(screen.getByLabelText('Ulangi password'), { target: { value: 'password rani 123' } });
  fireEvent.click(screen.getByRole('button', { name: /kirim kode otp/i }));
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Cek email Anda' })).toBeDefined());
  fireEvent.change(screen.getByLabelText('Kode OTP'), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: /verifikasi email/i }));
  expect((await screen.findByRole('status')).textContent).toContain('Pendaftaran berhasil.');
  expect(screen.queryByRole('heading', { name: 'Dashboard' })).toBeNull();
});

test('creates a POS receipt and sends its original image through WhatsApp Web', async () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-1' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Daftar Harga' }));
  fireEvent.change(screen.getByLabelText('Nama produk / jasa'), { target: { value: 'Cuci reguler' } });
  fireEvent.change(screen.getByLabelText('Satuan'), { target: { value: 'kg' } });
  fireEvent.change(screen.getByLabelText('Harga'), { target: { value: '7000' } });
  fireEvent.click(screen.getByRole('button', { name: /tambah harga/i }));

  fireEvent.click(screen.getByRole('button', { name: 'Kasir' }));
  fireEvent.click(screen.getByRole('button', { name: /cuci reguler/i }));
  fireEvent.change(screen.getByLabelText('Nama pelanggan'), { target: { value: 'Budi Santoso' } });
  fireEvent.change(screen.getByLabelText('Nomor WhatsApp'), { target: { value: '081234567890' } });
  fireEvent.change(screen.getByLabelText('Jumlah dibayar'), { target: { value: '10000' } });
  fireEvent.click(screen.getByRole('button', { name: /simpan transaksi & buat nota/i }));

  expect(screen.getByRole('heading', { name: 'Nota Digital' })).toBeDefined();
  expect(screen.getByText('Kasir: Aditya Pratama')).toBeDefined();
  expect(screen.getAllByText(/POS-\d{8}-0001/).length).toBeGreaterThan(0);
  const nativeUrl = URL;
  class TestUrl extends nativeUrl {}
  TestUrl.createObjectURL = vi.fn(() => 'blob:receipt');
  TestUrl.revokeObjectURL = vi.fn();
  vi.stubGlobal('URL', TestUrl);
  vi.stubGlobal('Image', class {
    set src(value) {
      this.onload();
    }
  });
  vi.stubGlobal('ClipboardItem', class {
    constructor(items) {
      this.items = items;
    }
  });
  const clipboardWrite = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { write: clipboardWrite } });
  const context = { drawImage: vi.fn() };
  const originalGetContext = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext');
  const originalToBlob = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'toBlob');
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: vi.fn(() => context),
  });
  Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', {
    configurable: true,
    value: vi.fn((callback) => callback(new Blob(['receipt image'], { type: 'image/png' }))),
  });
  const openWhatsApp = vi.spyOn(window, 'open').mockReturnValue({});
  fireEvent.click(screen.getByRole('button', { name: /kirim nota asli via whatsapp/i }));
  expect(await screen.findByText(/Nota asli disalin sebagai gambar/)).toBeDefined();
  expect(openWhatsApp.mock.calls[0][0]).toContain(
    'https://web.whatsapp.com/send?phone=6281234567890',
  );
  expect((await clipboardWrite.mock.calls[0][0][0].items['image/png']).type).toBe('image/png');
  if (originalGetContext) Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', originalGetContext);
  else delete HTMLCanvasElement.prototype.getContext;
  if (originalToBlob) Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', originalToBlob);
  else delete HTMLCanvasElement.prototype.toBlob;
  const print = vi.spyOn(window, 'print').mockImplementation(() => {});
  fireEvent.click(screen.getByRole('button', { name: 'Cetak nota' }));
  await waitFor(() => expect(print).toHaveBeenCalledOnce());
  window.dispatchEvent(new Event('afterprint'));
  print.mockRestore();
});

test('renders original POS receipt details into its shareable image', () => {
  const { svg } = createPosReceiptSvg({
    receiptNumber: 'POS-20261123-0001',
    customer: 'Ani',
    createdAt: '2026-11-23T09:44:00.000Z',
    items: [{ name: 'Cuci komplit express', quantity: 2, unit: 'kg', price: 12000 }],
    total: 24000,
    paymentStatus: 'LUNAS',
    paymentMethod: 'Tunai',
    cashierName: 'Arif Kasir',
  }, 'LONDRI BERKAH ABADI');

  expect(svg).toContain('LONDRI BERKAH ABADI');
  expect(svg).toContain('POS-20261123-0001');
  expect(svg).toContain('Cuci komplit express');
  expect(svg).toContain('24.000');
  expect(svg).toContain('LUNAS (Tunai)');
  expect(svg).toContain('Kasir: Arif Kasir');
});

test('applies the workspace receipt settings to its shareable image', () => {
  const { svg } = createPosReceiptSvg({
    receiptNumber: 'POS-20261123-0002',
    customer: 'Budi',
    createdAt: '2026-11-23T09:44:00.000Z',
    items: [{ name: 'Cuci kiloan', quantity: 3, unit: 'kg', price: 8000 }],
    total: 24000,
    paymentStatus: 'LUNAS',
    paymentMethod: 'Tunai',
  }, 'LONDRI BERKAH ABADI', {
    mode: 'thermal',
    accent: 'royal',
    storeAddress: 'Jl. Melati No. 18',
    storePhone: '081234567890',
    footerNote: 'Simpan nota ini.',
    logoUrl: '/uploads/company/logo.png',
  });

  expect(svg).toContain('STRUK PEMBAYARAN');
  expect(svg).toContain('fill="#2563eb"');
  expect(svg).toContain('Jl. Melati No. 18');
  expect(svg).toContain('081234567890');
  expect(svg).toContain('<image href="');
  expect(svg).toContain('/uploads/company/logo.png');
  expect(svg).toContain('Simpan nota ini.');
});

test('lets business Owners configure their own receipts without legacy theme permission', () => {
  const ownerMenus = getUserMenus({ role: 'OWNER', permissions: ['dashboard'] });
  const owner = { role: 'OWNER', permissions: ['dashboard', 'themeManage'] };
  const ownerSettingsMenus = getUserMenus(owner);
  const superAdminMenus = getUserMenus({ role: 'SUPER ADMIN', permissions: ['dashboard'] });

  expect(ownerMenus.some(([label]) => label === 'Pengaturan Nota')).toBe(true);
  expect(ownerSettingsMenus.some(([label]) => label === 'WhatsApp')).toBe(true);
  expect(superAdminMenus.some(([label]) => label === 'Pengaturan Nota')).toBe(true);
  expect(getMenusForWorkspaceModules(owner, [], 'laundry')
    .some(([label]) => label === 'WhatsApp')).toBe(true);
  expect(getMenusForWorkspaceModules(owner, [], 'dealer_motor')
    .some(([label]) => label === 'WhatsApp')).toBe(false);
});

test('creates and prints a motorcycle purchase receipt from submitted SPK data', async () => {
  const user = userEvent.setup();
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-4' },
  });
  fireEvent.click(screen.getAllByRole('button', { name: /Buat SPK baru/ })[0]);
  await screen.findByRole('heading', { name: 'Input SPK' });
  fireEvent.change(screen.getByLabelText(/^Tanggal/), { target: { value: '2026-11-20' } });
  fireEvent.click(screen.getByRole('radio', { name: 'KIRIM' }));
  fireEvent.change(screen.getByLabelText(/Marketing/), { target: { value: 'Rizky Pratama' } });
  fireEvent.change(screen.getByLabelText(/Nama Pemohon/), { target: { value: 'Budi Santoso' } });
  fireEvent.change(screen.getByLabelText(/Alamat Lengkap/), { target: { value: 'Jalan Merdeka 10, Bojonegoro' } });
  fireEvent.change(screen.getByLabelText(/Nama STNK/), { target: { value: 'Budi Santoso' } });
  fireEvent.change(screen.getByLabelText(/No\. Telepon/), { target: { value: '081234567890' } });
  fireEvent.change(screen.getByLabelText(/Pekerjaan Konsumen/), { target: { value: 'Wiraswasta' } });
  fireEvent.change(screen.getByLabelText(/Social Media/), { target: { value: 'budi.santoso' } });
  fireEvent.change(screen.getByLabelText(/Email/), { target: { value: 'budi@example.com' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Motor' }), {
    target: { value: 'Vario 160 CBS' },
  });
  fireEvent.change(screen.getByLabelText(/Warna/), { target: { value: 'Hitam' } });
  fireEvent.change(screen.getByLabelText(/Harga OTR/), { target: { value: '25300000' } });
  fireEvent.click(screen.getByRole('radio', { name: 'TUNAI' }));
  fireEvent.change(screen.getByLabelText(/Program/), { target: { value: 'REG' } });
  fireEvent.change(screen.getByLabelText(/Sumber Order/), { target: { value: 'Walk in Dealer' } });
  fireEvent.change(screen.getByLabelText(/DP Pricelist/), { target: { value: '1000000' } });
  fireEvent.change(screen.getByLabelText(/Angsuran/), { target: { value: '1500000' } });
  fireEvent.change(screen.getByLabelText(/Tenor/), { target: { value: '24' } });
  fireEvent.change(screen.getByLabelText(/Diskon/), { target: { value: '0' } });
  fireEvent.change(screen.getByLabelText(/Uang Masuk \/ DP Bayar/), { target: { value: '25300000' } });
  fireEvent.change(screen.getByLabelText(/Uang Tanda Jadi/), { target: { value: '5000000' } });
  fireEvent.click(screen.getByRole('radio', { name: 'Tunai' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Dikirim' }));
  fireEvent.click(screen.getByRole('radio', { name: '1' }));
  const pdfFile = new File(['%PDF-1.4'], 'document.pdf', { type: 'application/pdf' });
  for (const field of ['ktp', 'kk', 'paymentProof']) {
    await user.upload(document.querySelector(`input[name="${field}"]`), pdfFile);
  }
  fireEvent.submit(document.querySelector('.spk-form'));

  fireEvent.click(await screen.findByRole('button', { name: 'Nota Digital' }));
  expect(screen.getByText('KWITANSI')).toBeDefined();
  expect(screen.getByText('dua puluh lima juta tiga ratus ribu rupiah')).toBeDefined();
  expect(screen.getByText('MH1ABC12345678901')).toBeDefined();
  expect(screen.getByText('ABC1234567')).toBeDefined();
  expect(screen.getAllByText('Budi Santoso').length).toBeGreaterThan(0);
  const shareUrl = new URL(screen.getByRole('link', { name: /kirim kwitansi via whatsapp/i }).href);
  expect(shareUrl.hostname).toBe('wa.me');
  expect(shareUrl.searchParams.get('text')).toContain('No. Rangka: MH1ABC12345678901');

  const print = vi.spyOn(window, 'print').mockImplementation(() => {});
  fireEvent.click(screen.getByRole('button', { name: 'Cetak kwitansi' }));
  await waitFor(() => expect(print).toHaveBeenCalledOnce());
  print.mockRestore();
});

test('prints and shares SPK and issued waybill documents', () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-2' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Semua SPK' }));

  const print = vi.spyOn(window, 'print').mockImplementation(() => {});
  fireEvent.click(screen.getByRole('button', { name: 'Cetak SPK SPK-WAM-20261120-0001' }));
  expect(print).toHaveBeenCalledOnce();
  const printedSpk = document.querySelector('.spk-print-document[data-printing="true"]');
  expect(printedSpk.textContent).toContain('Siti Rahmawati');
  expect(printedSpk.querySelector('.spk-document-banner-generated')).not.toBeNull();
  expect(screen.getByRole('link', { name: 'Bagikan SPK SPK-WAM-20261120-0001 via WhatsApp' }).href)
    .toContain('https://wa.me/6281234567890');

  fireEvent.click(screen.getByRole('button', { name: 'Cetak surat jalan SJ-WAM-20261120-0001' }));
  expect(print).toHaveBeenCalledTimes(2);
  expect(document.querySelector('.waybill-print-document[data-printing="true"]').textContent)
    .toContain('SJ-WAM-20261120-0001');
  expect(screen.getByRole('link', { name: 'Bagikan surat jalan SJ-WAM-20261120-0001 via WhatsApp' }).href)
    .toContain('https://wa.me/6281234567890');
  window.dispatchEvent(new Event('afterprint'));
  print.mockRestore();
});

test('allows SPK verification and approval only for the matching permissions', () => {
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-4' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Verifikasi SPK' }));
  fireEvent.click(screen.getByRole('button', { name: 'Verifikasi SPK SPK-WAM-20261119-0008' }));
  expect(screen.getAllByText('APPROVAL SVP').length).toBeGreaterThan(0);
  expect(screen.queryByRole('button', { name: /Setujui SPK/ })).toBeNull();

  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-3' },
  });
  fireEvent.click(screen.getByRole('button', { name: /Approval/ }));
  expect(screen.getByRole('button', { name: 'Setujui SPK SPK-WAM-20261120-0003' })).toBeDefined();
  expect(screen.queryByRole('button', { name: /Verifikasi SPK SPK-/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Notifikasi persetujuan/ }));
  expect(screen.getByRole('heading', { name: 'Approval' })).toBeDefined();
});

test('keeps bookkeeping visible after saving a note with a server date timestamp', async () => {
  const branchId = '123e4567-e89b-12d3-a456-426614174000';
  const savedEntry = {
    id: 'entry-1',
    branchId,
    type: 'expense',
    category: 'Operasional',
    description: 'Catatan uji',
    amount: '125000',
    entryDate: '2026-11-22T00:00:00.000Z',
    createdAt: '2026-11-22T10:00:00.000Z',
  };
  const fetchMock = vi.fn(async (url, options = {}) => {
    if (url === '/api/auth/session') {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          user: {
            id: 'owner-1',
            name: 'Rika Wijaya',
            email: 'rika@example.test',
            role: 'OWNER',
            permissions: ['dashboard', 'financeView', 'financeManage'],
          },
          business: { id: 'company-1', name: 'Usaha Contoh' },
        }),
      };
    }
    if (url === '/api/team/members') {
      return {
        ok: true,
        json: async () => ({
          users: [{
            id: 'owner-1',
            name: 'Rika Wijaya',
            email: 'rika@example.test',
            role: 'OWNER',
            permissions: ['dashboard', 'financeView', 'financeManage'],
            active: true,
          }],
        }),
      };
    }
    if (url === '/api/finance/entries' && options.method === 'POST') {
      return { ok: true, json: async () => ({ entry: savedEntry }) };
    }
    if (url === '/api/finance/entries') {
      return { ok: true, json: async () => ({ entries: [] }) };
    }
    if (url === '/api/workspace/operations/branches') {
      return {
        ok: true,
        json: async () => ({
          branches: [{ id: branchId, name: 'Cabang Utama', isPrimary: true }],
        }),
      };
    }
    if (url === '/api/billing/status') {
      return {
        ok: true,
        json: async () => ({
          business: { subscription: { status: 'trial' }, themeSettings: {} },
          notifications: [],
        }),
      };
    }
    return { ok: false, status: 404, json: async () => ({ message: 'Not found' }) };
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Pembukuan' }));
  await screen.findByRole('option', { name: 'Cabang Utama' });
  fireEvent.change(screen.getByLabelText('Kategori'), { target: { value: 'Operasional' } });
  fireEvent.change(screen.getByLabelText('Keterangan'), { target: { value: 'Catatan uji' } });
  fireEvent.change(screen.getByLabelText('Nominal pembukuan'), { target: { value: '125000' } });
  fireEvent.change(screen.getByLabelText('Jenis'), { target: { value: 'expense' } });
  fireEvent.click(screen.getByRole('button', { name: /Simpan catatan/ }));

  expect(await screen.findByText('Catatan uji')).toBeDefined();
  expect(screen.getByRole('heading', { name: 'Pembukuan & laba rugi' })).toBeDefined();
  expect(screen.getAllByText('Cabang Utama').length).toBeGreaterThan(0);
  expect(fetchMock.mock.calls.find(([, options]) => options?.method === 'POST')?.[1].body)
    .toContain(branchId);
});

test('routes a restaurant digital order through cashier, kitchen, waiter, payment, and WhatsApp receipt', async () => {
  let createdRestaurantOrder;
  let createdRestaurantProduct;
  const downloadedQrFiles = [];
  const brandedQrSvgs = [];
  const readQrSvg = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('QR SVG cannot be read.'));
    reader.readAsText(blob);
  });
  class QrDownloadUrl extends URL {
    static createObjectURL(blob) {
      brandedQrSvgs.push(blob);
      return `blob:restaurant-qr-${brandedQrSvgs.length}`;
    }

    static revokeObjectURL() {}
  }
  vi.stubGlobal('URL', QrDownloadUrl);
  vi.stubGlobal('Image', class {
    set src(value) {
      this.source = value;
      this.onload?.();
    }
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() });
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
    'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAkGBxAQEBUQEA8VFRUVFRUVFRUVFRUVFRUVFRUWFhUVFRUYHSggGBolGxUVITEhJSkrLi4uFx8zODMsNygtLisBCgoKDg0OGxAQGy0lICUtLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLS0tLf/AABEIAAEAAgMBIgACEQEDEQH/xAAUAAEAAAAAAAAAAAAAAAAAAAAA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEAMQAAAB/wD/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/AV//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAECAQE/AX//xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oACAICAQE/AX//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAY/Al//xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAE/IX//2Q==',
  );
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function downloadQr() {
    downloadedQrFiles.push({ filename: this.download, href: this.href });
  });
  const fetchMock = vi.fn(async (url, options = {}) => {
    if (url === '/api/auth/session') return { ok: false, status: 401, json: async () => ({}) };
    if (url === '/api/auth/verify-otp') {
      return {
        ok: true,
        json: async () => ({
          user: { id: 'restaurant-owner', name: 'Rani Cafe', email: 'rani@cafe.test', role: 'OWNER' },
        }),
      };
    }
    if (url === '/api/auth/setup-business') {
      return {
        ok: true,
        json: async () => ({
          user: { id: 'restaurant-owner', name: 'Rani Cafe', email: 'rani@cafe.test', role: 'OWNER' },
          business: {
            id: '11111111-1111-4111-8111-111111111111',
            name: 'Kafe Rani',
            slug: 'kafe-rani',
            workspaceUrl: 'https://kafe-rani.kelolausaha.store',
            type: 'restaurant',
            modules: ['dashboard', 'products', 'prices', 'pos', 'transactions', 'digital_receipts', 'menu', 'orders', 'tables', 'suppliers', 'sales_reports', 'employees'],
          },
        }),
      };
    }
    if (url === '/api/operations/products' && options.method === 'POST') {
      const request = JSON.parse(options.body);
      createdRestaurantProduct = {
        id: '55555555-5555-4555-8555-555555555555',
        category: request.category,
        stock: request.stock,
        description: request.description,
      };
      return { ok: true, json: async () => ({ product: createdRestaurantProduct }) };
    }
    if (url === `/api/operations/products/${createdRestaurantProduct?.id}/menu-badges` && options.method === 'PATCH') {
      const badges = JSON.parse(options.body);
      createdRestaurantProduct = { ...createdRestaurantProduct, ...badges };
      return { ok: true, json: async () => ({ product: { id: createdRestaurantProduct.id, ...badges } }) };
    }
    if (url === `/api/operations/products/${createdRestaurantProduct?.id}/menu-description` && options.method === 'PATCH') {
      const { description } = JSON.parse(options.body);
      createdRestaurantProduct = { ...createdRestaurantProduct, description };
      return { ok: true, json: async () => ({ product: { id: createdRestaurantProduct.id, description } }) };
    }
    if (url === `/api/operations/products/${createdRestaurantProduct?.id}/category` && options.method === 'PATCH') {
      const category = JSON.parse(options.body).category;
      createdRestaurantProduct = { ...createdRestaurantProduct, category };
      return { ok: true, json: async () => ({ product: { id: createdRestaurantProduct.id, category } }) };
    }
    if (url === '/api/operations/orders' && options.method === 'POST') {
      const request = JSON.parse(options.body);
      createdRestaurantOrder = {
        id: '33333333-3333-4333-8333-333333333333',
        orderNumber: 'RES-20261204-ABC123',
        status: 'awaiting_waiter',
        paymentStatus: 'unpaid',
        paymentTiming: request.paymentTiming,
        customerName: request.customerName,
        customerPhone: request.customerPhone,
        total: 28000,
        details: request.details,
        items: [{ productId: 'nasi-goreng', name: 'Nasi goreng spesial', unit: 'porsi', quantity: 1, unitPrice: 28000, total: 28000 }],
        createdAt: '2026-12-04T04:30:00.000Z',
      };
      return { ok: true, json: async () => ({ order: createdRestaurantOrder }) };
    }
    if (url === '/api/operations/restaurant/orders') {
      return { ok: true, json: async () => ({ orders: createdRestaurantOrder ? [createdRestaurantOrder] : [] }) };
    }
    if (url.endsWith('/status') && options.method === 'PATCH') {
      const status = JSON.parse(options.body).status;
      createdRestaurantOrder = { ...createdRestaurantOrder, status };
      return { ok: true, json: async () => ({ order: { id: createdRestaurantOrder.id, status } }) };
    }
    if (url.endsWith('/payments') && options.method === 'POST') {
      createdRestaurantOrder = { ...createdRestaurantOrder, paymentStatus: 'paid' };
      return { ok: true, json: async () => ({ order: { id: createdRestaurantOrder.id, paymentStatus: 'paid' } }) };
    }
    return { ok: true, json: async () => ({}) };
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);
  fireEvent.click(screen.getByRole('link', { name: /daftar/i }));
  fireEvent.change(screen.getByLabelText('Nama lengkap'), { target: { value: 'Rani Cafe' } });
  fireEvent.change(screen.getByLabelText('Nomor HP'), { target: { value: '081234567890' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'rani@cafe.test' } });
  fireEvent.change(screen.getByLabelText(/Password \(min. 6 karakter/), { target: { value: 'password cafe 123' } });
  fireEvent.change(screen.getByLabelText('Ulangi password'), { target: { value: 'password cafe 123' } });
  fireEvent.click(screen.getByRole('button', { name: /kirim kode otp/i }));
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Cek email Anda' })).toBeDefined());
  fireEvent.change(screen.getByLabelText('Kode OTP'), { target: { value: '123456' } });
  fireEvent.click(screen.getByRole('button', { name: /verifikasi email/i }));
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Siapkan usaha Anda' })).toBeDefined());
  fireEvent.change(screen.getByLabelText('Nama usaha'), { target: { value: 'Kafe Rani' } });
  fireEvent.change(screen.getByLabelText('Alamat usaha'), { target: { value: 'Jalan Kuliner 5, Jakarta' } });
  fireEvent.change(screen.getByLabelText('Jenis usaha'), { target: { value: 'restaurant' } });
  fireEvent.click(screen.getByRole('button', { name: /buat workspace usaha/i }));
  await waitFor(() => expect(screen.getByLabelText('Link workspace usaha').value)
    .toBe('https://kafe-rani.kelolausaha.store'));
  fireEvent.click(screen.getByRole('button', { name: /Buka workspace/ }));
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeDefined());
  await waitFor(() => expect(screen.queryByText('Memuat ringkasan operasional…')).toBeNull());

  fireEvent.click(screen.getByRole('button', { name: 'Menu & Harga' }));
  await screen.findByRole('heading', { name: 'Daftar Harga' });
  fireEvent.change(screen.getByLabelText('Nama produk / jasa'), { target: { value: 'Pisang cokelat' } });
  fireEvent.change(screen.getByLabelText('Satuan'), { target: { value: 'porsi' } });
  fireEvent.change(screen.getByLabelText('Harga'), { target: { value: '16000' } });
  fireEvent.change(screen.getByLabelText('Jenis menu'), { target: { value: 'Cemilan' } });
  fireEvent.change(screen.getByLabelText('Keterangan masakan'), { target: { value: 'Pisang digoreng renyah dengan cokelat.' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Menu favorit' }));
  fireEvent.click(screen.getByRole('button', { name: /Tambah harga/ }));
  const productCategory = await screen.findByRole('combobox', { name: 'Jenis menu Pisang cokelat' });
  expect(productCategory.value).toBe('Cemilan');
  const createProductRequest = JSON.parse(fetchMock.mock.calls.find(
    ([url, options]) => url === '/api/operations/products' && options?.method === 'POST',
  )[1].body);
  expect(createProductRequest.category).toBe('Cemilan');
  expect(createProductRequest.description).toBe('Pisang digoreng renyah dengan cokelat.');
  expect(createProductRequest.details.menuBadges).toEqual({ isFavorite: true, isBestSeller: false });
  const productDescription = await screen.findByRole('textbox', { name: 'Keterangan menu Pisang cokelat' });
  expect(productDescription.value).toBe('Pisang digoreng renyah dengan cokelat.');
  fireEvent.change(productDescription, { target: { value: 'Pisang goreng renyah dengan cokelat lumer.' } });
  fireEvent.click(within(productDescription.closest('tr')).getByRole('button', { name: 'Simpan' }));
  await waitFor(() => expect(createdRestaurantProduct.description).toBe('Pisang goreng renyah dengan cokelat lumer.'));
  const bestSellerCheckbox = await screen.findByRole('checkbox', { name: 'Best seller Pisang cokelat' });
  fireEvent.click(bestSellerCheckbox);
  await waitFor(() => expect(createdRestaurantProduct.isBestSeller).toBe(true));
  fireEvent.change(productCategory, { target: { value: 'Makanan' } });
  await waitFor(() => expect(createdRestaurantProduct.category).toBe('Makanan'));

  fireEvent.click(screen.getByRole('button', { name: 'Menu Digital' }));
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Menu Digital' })).toBeDefined());
  fireEvent.click(screen.getByRole('button', { name: /Buat QR Code/ }));
  const generalQr = await screen.findByAltText('QR menu umum');
  expect(generalQr.getAttribute('src')).toContain('data:image/svg+xml');
  expect(new URL(screen.getByRole('link', { name: 'Buka menu' }).href).searchParams.get('menu')).toBe('restaurant');
  expect(screen.getByRole('button', { name: 'Unduh JPG' })).toBeDefined();
  expect(screen.getByRole('button', { name: 'Unduh PDF' })).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Unduh JPG' }));
  expect(await screen.findByText('QR menu umum berhasil diunduh sebagai JPG.')).toBeDefined();
  expect(downloadedQrFiles[0]).toMatchObject({ filename: 'menu-digital-umum.jpg' });
  expect(downloadedQrFiles[0].href).toMatch(/^data:image\/jpeg;base64,/);
  expect(await readQrSvg(brandedQrSvgs[0])).toContain('Kafe Rani');
  fireEvent.click(screen.getByRole('button', { name: 'Unduh PDF' }));
  expect(await screen.findByText('QR menu umum berhasil diunduh sebagai PDF.')).toBeDefined();
  expect(downloadedQrFiles[1]).toMatchObject({ filename: 'menu-digital-umum.pdf' });
  expect(downloadedQrFiles[1].href).toMatch(/^data:application\/pdf/);
  fireEvent.change(screen.getByRole('combobox', { name: 'Jenis QR menu' }), { target: { value: 'tables' } });
  fireEvent.change(screen.getByRole('spinbutton', { name: 'Jumlah meja' }), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: /Buat QR Code/ }));
  expect(await screen.findByAltText('QR menu meja 01')).toBeDefined();
  expect(await screen.findByAltText('QR menu meja 02')).toBeDefined();
  const firstTableQr = document.querySelectorAll('.restaurant-qr-card')[0];
  fireEvent.click(within(firstTableQr).getByRole('button', { name: 'Unduh JPG' }));
  expect(await screen.findByText('QR meja 01 berhasil diunduh sebagai JPG.')).toBeDefined();
  expect(downloadedQrFiles[2]).toMatchObject({ filename: 'menu-digital-meja-01.jpg' });
  expect(await readQrSvg(brandedQrSvgs[2])).toContain('MEJA 01');
  const tableQrLink = screen.getAllByRole('link', { name: 'Buka menu' })[0];
  expect(new URL(tableQrLink.href).searchParams.get('table')).toBe('01');
  expect(screen.getAllByRole('button', { name: 'Unduh JPG' })).toHaveLength(2);
  expect(screen.getAllByRole('button', { name: 'Unduh PDF' })).toHaveLength(2);
  expect(JSON.parse(localStorage.getItem('ku:restaurant-qr-codes:11111111-1111-4111-8111-111111111111')))
    .toHaveLength(2);

  expect(screen.queryByLabelText('Nama pemesan')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Input Pesanan' }));
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Input Pesanan' })).toBeDefined());
  expect(screen.queryByRole('button', { name: /Buat QR Code/ })).toBeNull();
  expect(screen.queryByLabelText('Nama pemesan')).toBeNull();
  expect(document.querySelector('.pos-product-image').getAttribute('src')).toBe('/menu/nasi-goreng.svg');
  fireEvent.click(screen.getByRole('button', { name: 'Cari menu' }));
  fireEvent.change(screen.getByRole('searchbox', { name: 'Cari menu' }), { target: { value: 'nasi' } });
  expect(screen.queryByRole('button', { name: /Es teh manis/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Nasi goreng spesial/ }));
  expect(screen.getByLabelText('Nama pemesan')).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: /Tambah pesanan/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Tutup pencarian' }));
  fireEvent.click(screen.getByRole('button', { name: /2\. Pesanan/ }));
  expect(screen.getByLabelText('Jumlah Nasi goreng spesial').textContent).toBe('1');
  fireEvent.change(screen.getByLabelText('Nama pemesan'), { target: { value: 'Budi Santoso' } });
  fireEvent.change(screen.getByLabelText('Nomor HP / WhatsApp'), { target: { value: '081234567890' } });
  fireEvent.change(screen.getByLabelText('Nomor meja'), { target: { value: '05' } });
  fireEvent.change(screen.getByLabelText('Waktu pembayaran'), { target: { value: 'Bayar di awal' } });
  fireEvent.change(screen.getByLabelText('Catatan khusus (opsional)'), { target: { value: 'Tanpa bawang' } });
  fireEvent.click(screen.getByRole('button', { name: 'Pesan →' }));

  expect(await screen.findByText('Budi Santoso · Meja 05')).toBeDefined();
  expect(screen.getByText('Tanpa bawang')).toBeDefined();
  expect(screen.getByText('MENUNGGU VALIDASI WAITER')).toBeDefined();
  expect(await screen.findByRole('button', { name: 'Konfirmasi ke pelanggan' })).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Konfirmasi ke pelanggan' }));
  expect(await screen.findByText('TERKONFIRMASI WAITER')).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Kirim ke kasir' }));
  expect(await screen.findByText('MENUNGGU APPROVAL KASIR')).toBeDefined();
  const cashierOrderBell = screen.getByRole('button', { name: 'Pesanan masuk, 1 perlu ditangani' });
  fireEvent.click(cashierOrderBell);
  await screen.findByRole('heading', { name: 'Pesanan' });
  expect(screen.getByRole('button', { name: /Setujui & kirim ke dapur/i })).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: /Setujui & kirim ke dapur/i }));
  await screen.findByText('DALAM ANTREAN DAPUR');
  const setIntervalSpy = vi.spyOn(window, 'setInterval');
  fireEvent.click(screen.getByRole('button', { name: 'Layar Dapur' }));
  await screen.findByRole('heading', { name: 'Layar Dapur' });
  expect(screen.getByText('Otomatis diperbarui setiap 30 detik')).toBeDefined();
  expect(setIntervalSpy.mock.calls.some(([, interval]) => interval === 30000)).toBe(true);
  await waitFor(() => expect(screen.getByText(/^Terakhir diperbarui:/).textContent).not.toContain('menunggu data'));
  const restaurantPollCount = fetchMock.mock.calls.filter(([url]) => url === '/api/operations/restaurant/orders').length;
  const refreshCallback = setIntervalSpy.mock.calls.find(([, interval]) => interval === 30000)?.[0];
  await act(async () => refreshCallback());
  await waitFor(() => expect(
    fetchMock.mock.calls.filter(([url]) => url === '/api/operations/restaurant/orders'),
  ).toHaveLength(restaurantPollCount + 1));
  expect(screen.getByText((_, element) => (
    element.classList.contains('restaurant-kitchen-customer')
      && element.textContent.includes('Budi Santoso')
  ))).toBeDefined();
  fireEvent.click(await screen.findByRole('button', { name: /Mulai memasak/ }));
  await screen.findByRole('button', { name: /Siap disajikan/ });
  fireEvent.click(screen.getByRole('button', { name: /Siap disajikan/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Antrean Pesanan' }));
  await screen.findByRole('button', { name: /Waiter: tandai diantar/i });
  fireEvent.click(screen.getByRole('button', { name: /Waiter: tandai diantar/i }));
  await screen.findByRole('button', { name: /Konfirmasi pembayaran lunas/i });
  await waitFor(() => expect(screen.getByRole('button', { name: /Konfirmasi pembayaran lunas/i }).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: /Konfirmasi pembayaran lunas/i }));
  await waitFor(() => expect(createdRestaurantOrder.paymentStatus).toBe('paid'));
  expect(await screen.findByText('SELESAI')).toBeDefined();
  expect(await screen.findByText('LUNAS')).toBeDefined();

  fireEvent.click(screen.getByRole('button', { name: 'Nota Restoran' }));
  expect(screen.getByRole('button', { name: /Kirim nota asli via WhatsApp/i })).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Pengaturan Nota' }));
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Set Up Printer' })).toBeDefined());
  fireEvent.change(screen.getByRole('combobox', { name: 'Koneksi printer' }), { target: { value: 'bluetooth' } });
  fireEvent.change(screen.getByRole('combobox', { name: 'Lebar struk thermal' }), { target: { value: '58' } });
  expect(screen.getByText('Set Up Printer Bluetooth')).toBeDefined();
  expect(JSON.parse(localStorage.getItem('ku:printer-setup:11111111-1111-4111-8111-111111111111'))).toEqual({
    connection: 'bluetooth',
    paperWidth: '58',
  });
}, 30000);

test('opens a table QR as a public menu and stores the order with its automatic table number', () => {
  window.history.pushState({}, '', '/?menu=restaurant&workspace=company-123&table=05');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: false,
    status: 401,
    json: async () => ({ message: 'Silakan masuk.' }),
  }));
  render(<App />);

  expect(screen.getByAltText('Nasi goreng spesial').getAttribute('src')).toBe('/menu/nasi-goreng.svg');
  expect(screen.getByAltText('Es teh manis').getAttribute('src')).toBe('/menu/es-teh.svg');
  expect(screen.getAllByText(/28\.000/).length).toBeGreaterThan(0);
  expect(screen.queryByLabelText('Nomor meja')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Tambah Nasi goreng spesial' }));
  expect(screen.getByText('Nomor meja otomatis:')).toBeDefined();
  expect(screen.getByText('05')).toBeDefined();
  expect(screen.getByLabelText('Jumlah Nasi goreng spesial').textContent).toBe('1');
  fireEvent.click(screen.getByRole('button', { name: 'Tambah jumlah Nasi goreng spesial' }));
  fireEvent.click(screen.getByRole('button', { name: 'Tambah jumlah Nasi goreng spesial' }));
  expect(screen.getByLabelText('Jumlah Nasi goreng spesial').textContent).toBe('3');
  fireEvent.click(screen.getByRole('button', { name: 'Kurangi Nasi goreng spesial' }));
  expect(screen.getByLabelText('Jumlah Nasi goreng spesial').textContent).toBe('2');
  fireEvent.click(screen.getByRole('button', { name: /Tambah pesanan/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Tambah Es teh manis' }));
  expect(screen.getByLabelText('Jumlah Nasi goreng spesial').textContent).toBe('2');
  expect(screen.getByLabelText('Jumlah Es teh manis').textContent).toBe('1');
  fireEvent.click(screen.getByRole('button', { name: 'Hapus Nasi goreng spesial dari pesanan' }));
  expect(screen.queryByLabelText('Jumlah Nasi goreng spesial')).toBeNull();
  expect(screen.getByLabelText('Jumlah Es teh manis').textContent).toBe('1');
  fireEvent.change(screen.getByLabelText('Nama pemesan'), { target: { value: 'Budi Santoso' } });
  fireEvent.change(screen.getByLabelText('Nomor HP / WhatsApp'), { target: { value: '081234567890' } });
  fireEvent.change(screen.getByLabelText('Catatan khusus (opsional)'), { target: { value: 'Saus dipisah' } });
  fireEvent.click(screen.getByRole('button', { name: 'Pesan' }));

  expect(screen.getByRole('status').textContent).toContain('Waiter akan mengonfirmasi pesanan');
  const orders = JSON.parse(localStorage.getItem('ku:restaurant-orders:company-123'));
  expect(orders[0].tableNumber).toBe('05');
  expect(orders[0].customer).toBe('Budi Santoso');
  expect(orders[0].specialNotes).toBe('Saus dipisah');
  expect(orders[0].paymentStatus).toBe('BELUM LUNAS');
  expect(orders[0].status).toBe('awaiting_waiter');
  expect(orders[0].orderStatus).toBe('MENUNGGU VALIDASI WAITER');
  expect(orders[0].items).toMatchObject([{ id: 'drink-menu', quantity: 1 }]);
});

test('loads the workspace menu catalog and uploaded product images on the public QR menu', async () => {
  const companyId = '11111111-1111-4111-8111-111111111111';
  window.history.pushState({}, '', `/?menu=restaurant&workspace=${companyId}`);
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    if (String(url).includes(`/api/public/restaurant/${companyId}/menu`)) {
      return {
        ok: true,
        json: async () => ({
          company: { name: 'Kafe Sentosa', logoUrl: `/uploads/${companyId}/logo.png` },
          products: [{
            id: '33333333-3333-4333-8333-333333333333',
            name: 'Kopi Susu Gula Aren',
            unit: 'gelas',
            price: 18000,
            imageUrl: `/uploads/${companyId}/kopi.jpg`,
            description: 'Kopi dengan gula aren dan susu segar.',
            isFavorite: true,
            isBestSeller: true,
          }],
        }),
      };
    }
    return { ok: false, status: 401, json: async () => ({ message: 'Silakan masuk.' }) };
  }));
  render(<App />);

  expect((await screen.findAllByText('Kafe Sentosa')).length).toBeGreaterThan(0);
  expect(screen.getByAltText('Kafe Sentosa logo').getAttribute('src')).toBe(`/uploads/${companyId}/logo.png`);
  expect(screen.getByAltText('Kopi Susu Gula Aren').getAttribute('src')).toBe(`/uploads/${companyId}/kopi.jpg`);
  expect(screen.getByText('Kopi dengan gula aren dan susu segar.')).toBeDefined();
  expect(screen.getByText('FAVORIT')).toBeDefined();
  expect(screen.getByText('BEST SELLER')).toBeDefined();
  expect(screen.queryByAltText('Nasi goreng spesial')).toBeNull();
});

test('searches the public digital menu and clears the search when the search panel closes', async () => {
  const companyId = '11111111-1111-4111-8111-111111111111';
  window.history.pushState({}, '', `/?menu=restaurant&workspace=${companyId}`);
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    if (String(url).includes(`/api/public/restaurant/${companyId}/menu`)) {
      return {
        ok: true,
        json: async () => ({
          company: { name: 'Kafe Sentosa' },
          products: [
            { id: 'kopi-1', name: 'Kopi Susu Gula Aren', unit: 'gelas', price: 18000, category: 'Minuman' },
            { id: 'teh-1', name: 'Es Teh Lemon', unit: 'gelas', price: 12000, category: 'Cemilan' },
          ],
        }),
      };
    }
    return { ok: false, status: 401, json: async () => ({ message: 'Silakan masuk.' }) };
  }));
  render(<App />);

  expect(await screen.findByRole('button', { name: 'Cari menu' })).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Cari menu' }));
  fireEvent.change(screen.getByRole('searchbox', { name: 'Cari menu' }), { target: { value: 'teh' } });

  expect(screen.getByAltText('Es Teh Lemon')).toBeDefined();
  expect(screen.queryByAltText('Kopi Susu Gula Aren')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Tutup pencarian' }));

  expect(screen.getByAltText('Kopi Susu Gula Aren')).toBeDefined();
  expect(screen.getByAltText('Es Teh Lemon')).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Cemilan' }));
  expect(screen.getByAltText('Es Teh Lemon')).toBeDefined();
  expect(screen.queryByAltText('Kopi Susu Gula Aren')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Semua menu' }));
  expect(screen.getByAltText('Kopi Susu Gula Aren')).toBeDefined();
});

test('saves a public QR menu order for waiter confirmation and keeps the cart when the API fails', async () => {
  const companyId = '11111111-1111-4111-8111-111111111111';
  const productId = '33333333-3333-4333-8333-333333333333';
  const sentOrders = [];
  let failOrderRequest = false;
  window.history.pushState({}, '', `/?menu=restaurant&workspace=${companyId}`);
  vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => {
    const requestUrl = String(url);
    if (requestUrl.includes(`/api/public/restaurant/${companyId}/menu`)) {
      return {
        ok: true,
        json: async () => ({
          company: { name: 'Kafe Sentosa' },
          products: [{ id: productId, name: 'Kopi Susu', unit: 'gelas', price: 18000 }],
        }),
      };
    }
    if (requestUrl.includes(`/api/public/restaurant/${companyId}/orders`) && options.method === 'POST') {
      sentOrders.push(JSON.parse(options.body));
      if (failOrderRequest) {
        return { ok: false, status: 503, json: async () => ({ message: 'Kasir tidak dapat dijangkau.' }) };
      }
      return {
        ok: true,
        json: async () => ({ order: { id: '44444444-4444-4444-8444-444444444444', order_number: 'RES-20261204-ABC123' } }),
      };
    }
    return { ok: false, status: 401, json: async () => ({ message: 'Silakan masuk.' }) };
  }));
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Tambah Kopi Susu' }));
  fireEvent.change(screen.getByLabelText('Nama pemesan'), { target: { value: 'Ayu' } });
  fireEvent.change(screen.getByLabelText('Nomor HP / WhatsApp'), { target: { value: '081234567890' } });
  fireEvent.change(screen.getByLabelText('Nomor meja'), { target: { value: '05' } });
  fireEvent.click(screen.getByRole('button', { name: 'Pesan' }));

  expect(await screen.findByText(/RES-20261204-ABC123 berhasil dibuat/)).toBeDefined();
  expect(sentOrders).toEqual([{
    customerName: 'Ayu',
    customerPhone: '081234567890',
    tableNumber: '05',
    orderChannel: 'Menu QR',
    paymentTiming: 'Bayar di kasir',
    specialNotes: '',
    items: [{ productId, quantity: 1 }],
  }]);
  expect(screen.queryByRole('button', { name: 'Pesan' })).toBeNull();

  failOrderRequest = true;
  fireEvent.click(screen.getByRole('button', { name: /Tambah pesanan/i }));
  fireEvent.click(screen.getByRole('button', { name: 'Tambah Kopi Susu' }));
  fireEvent.change(screen.getByLabelText('Nama pemesan'), { target: { value: 'Ayu' } });
  fireEvent.change(screen.getByLabelText('Nomor HP / WhatsApp'), { target: { value: '081234567890' } });
  fireEvent.change(screen.getByLabelText('Nomor meja'), { target: { value: '05' } });
  fireEvent.click(screen.getByRole('button', { name: 'Pesan' }));

  expect(await screen.findByText(/Pesanan belum terkirim: Kasir tidak dapat dijangkau/)).toBeDefined();
  expect(screen.getByLabelText('Jumlah Kopi Susu').textContent).toBe('1');
  expect(sentOrders).toHaveLength(2);
});

test('opens the floating support form and sends the signed-in user email to support', async () => {
  const ticket = {
    id: 'ticket-1',
    ticket_number: 'KU-1234ABCD',
    requester_name: 'Rika Wijaya',
    requester_email: 'rika@wam.co.id',
    subject: 'Pertanyaan lainnya',
    status: 'new',
  };
  let ticketCreated = false;
  const fetchMock = vi.fn(async (url, options = {}) => {
    if (url === '/api/support/contact') {
      return { ok: true, json: async () => ({ email: 'kelolausaha.store@gmail.com' }) };
    }
    if (url === '/api/support/tickets' && options.method === 'POST') {
      ticketCreated = true;
      return { ok: true, json: async () => ({ ticket: { id: ticket.id } }) };
    }
    if (url.startsWith('/api/support/tickets?email=')) {
      return { ok: true, json: async () => ({ tickets: ticketCreated ? [ticket] : [] }) };
    }
    if (url.startsWith(`/api/support/tickets/${ticket.id}?email=`)) {
      return {
        ok: true,
        json: async () => ({
          ticket,
          messages: [{
            id: 'message-1',
            sender_type: 'user',
            sender_name: ticket.requester_name,
            body: 'Email bantuan belum masuk.',
            created_at: '2026-11-23T00:00:00.000Z',
          }],
        }),
      };
    }
    return { ok: false, status: 401, json: async () => ({}) };
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-2' },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Buka bantuan' }));
  const directEmailLink = await screen.findByRole('link', { name: 'Email langsung ↗' });
  expect(directEmailLink.getAttribute('href')).toBe('mailto:kelolausaha.store@gmail.com?subject=Bantuan%20KelolaUsaha.store');
  fireEvent.click(screen.getByRole('button', { name: 'Pusat bantuan' }));

  expect(await screen.findByRole('heading', { name: 'Pusat Bantuan KelolaUsaha' })).toBeDefined();
  expect(screen.getByRole('textbox', { name: 'Nama' }).value).toBe('Rika Wijaya');
  expect(screen.getByRole('textbox', { name: 'Email' }).value).toBe('rika@wam.co.id');
  fireEvent.change(screen.getByRole('textbox', { name: 'Pesan' }), {
    target: { value: 'Email bantuan belum masuk.' },
  });
  fireEvent.click(screen.getByRole('button', { name: /Kirim pesan/ }));

  await waitFor(() => expect(fetchMock.mock.calls.some(([url, options]) => (
    url === '/api/support/tickets'
      && options.method === 'POST'
      && JSON.parse(options.body).email === 'rika@wam.co.id'
  ))).toBe(true));
  expect(await screen.findByRole('status')).toBeDefined();
});

test('shows the latest support reply automatically in the help center', async () => {
  const ticket = {
    id: 'ticket-replied',
    ticket_number: 'KU-ABCD1234',
    requester_name: 'Rika Wijaya',
    requester_email: 'rika@wam.co.id',
    subject: 'Pertanyaan lainnya',
    status: 'waiting_user',
  };
  const fetchMock = vi.fn(async (url) => {
    if (url === '/api/support/contact') {
      return { ok: true, json: async () => ({ email: 'kelolausaha.store@gmail.com' }) };
    }
    if (url.startsWith('/api/support/tickets?email=')) {
      return { ok: true, json: async () => ({ tickets: [ticket] }) };
    }
    if (url.startsWith(`/api/support/tickets/${ticket.id}?email=`)) {
      return {
        ok: true,
        json: async () => ({
          ticket,
          messages: [{
            id: 'reply-1',
            sender_type: 'owner',
            sender_name: 'Tim Support KelolaUsaha.store',
            body: 'Balasan email dari tim support.',
            created_at: '2026-11-23T00:00:00.000Z',
          }],
        }),
      };
    }
    return { ok: false, status: 401, json: async () => ({}) };
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);
  openOwnerPreview();
  fireEvent.change(screen.getByRole('combobox', { name: 'Pilih akun demo' }), {
    target: { value: 'user-2' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Buka bantuan' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Pusat bantuan' }));

  expect(await screen.findByText('Balasan email dari tim support.')).toBeDefined();
  expect(screen.getByRole('button', { name: /KU-ABCD1234.*Pertanyaan lainnya/ })).toBeDefined();
});

test('notifies signed-in users about support replies in the floating operator widget', async () => {
  const ticket = {
    id: 'ticket-replied',
    ticket_number: 'KU-ABCD1234',
    requester_name: 'Rika Wijaya',
    requester_email: 'rika@wam.co.id',
    subject: 'Pertanyaan lainnya',
    status: 'waiting_user',
    unread_owner_count: 1,
    latest_owner_message: 'Balasan sudah kami kirim.',
  };
  const fetchMock = vi.fn(async (url, options = {}) => {
    if (url === '/api/auth/session') {
      return {
        ok: true,
        json: async () => ({
          user: {
            id: 'owner-1',
            name: 'Rika Wijaya',
            email: ticket.requester_email,
            role: 'OWNER',
            permissions: ['dashboard'],
          },
          business: { id: 'company-1', name: 'Usaha Contoh' },
        }),
      };
    }
    if (url.startsWith('/api/support/tickets?email=')) {
      return { ok: true, json: async () => ({ tickets: [ticket] }) };
    }
    if (url === `/api/support/tickets/${ticket.id}/read` && options.method === 'POST') {
      return { ok: true, json: async () => ({ ok: true }) };
    }
    if (url.startsWith(`/api/support/tickets/${ticket.id}?email=`)) {
      return {
        ok: true,
        json: async () => ({
          ticket,
          messages: [{
            id: 'reply-1',
            sender_type: 'owner',
            sender_name: 'Tim Support KelolaUsaha.store',
            body: ticket.latest_owner_message,
            created_at: '2026-11-23T00:00:00.000Z',
          }],
        }),
      };
    }
    return { ok: false, status: 404, json: async () => ({ message: 'Not found' }) };
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);

  const operatorButton = await screen.findByRole('button', { name: 'Buka bantuan, 1 balasan baru' });
  fireEvent.click(operatorButton);
  fireEvent.click(await screen.findByRole('button', { name: /KU-ABCD1234.*Pertanyaan lainnya/ }));

  expect(await screen.findByText(ticket.latest_owner_message)).toBeDefined();
  await act(async () => mockSocketHandlers.get('connect')?.());
  expect(screen.getByText('● Chat real-time aktif')).toBeDefined();
  expect(mockSocket.emit).toHaveBeenCalledWith(
    'support:join',
    { email: ticket.requester_email },
    expect.any(Function),
  );
  await waitFor(() => expect(fetchMock.mock.calls.some(([url, options]) => (
    url === `/api/support/tickets/${ticket.id}/read` && options.method === 'POST'
  ))).toBe(true));
});
