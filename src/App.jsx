import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import QRCode from 'qrcode';
import { io } from 'socket.io-client';
import PublicSite from './PublicSite';
import { plans as activationPlans } from '../shared/plans.js';
import {
  businessTypes,
  filterPermissionsForBusiness,
  filterPermissionsForRole,
  getRequiredPermissionsForRole,
  isWhatsAppAvailableForBusiness,
  isPermissionAvailableForBusiness,
} from '../shared/business-modules.js';
import { dealerSalesRoles, isDealerSalesRole } from '../shared/dealer-sales-roles.js';
import {
  getIndustryRoles,
  flattenRolePermissions,
} from '../shared/industry-business-engine.js';
import {
  defaultDashboardThemeSettings,
  defaultThemeSettings,
  getThemeColors,
  normalizeDashboardThemeSettings,
  normalizeThemeSettings,
  receiptAccents,
  receiptModes,
} from './themes.js';
import DashboardThemeSettings from './DashboardThemeSettings.jsx';
import IndustryDashboard from './IndustryDashboard.jsx';
import LaundryCashierWorkspace from './LaundryCashierWorkspace.jsx';
import LaundryOrdersWorkspace from './LaundryOrdersWorkspace.jsx';
import { AttendanceWorkspace, BranchManagement } from './WorkspaceOperations.jsx';
import {
  DealerMotorStockTransfers,
  DealerMotorWorkspace,
  DriverDeliveryWorkspace,
} from './DealerMotorWorkspace.jsx';
import UserManual from './UserManual.jsx';
import { BusinessProfileSettings } from './BusinessProfileSettings.jsx';
import WhatsAppSettings from './whatsapp/WhatsAppSettings.jsx';
import {
  DealerCustomersPage,
  DealerSalesReportPage,
  DealerSalesTeamPage,
  DealerSpkQueuePage,
  DealerTargetsPage,
} from './DealerSalesPages.jsx';
import DealerWaybillWorkspace from './DealerWaybillWorkspace.jsx';
import {
  getSpkWhatsAppUrl,
  getWaybillWhatsAppUrl,
  SpkPrintDocument,
  WaybillPrintDocument,
} from './DealerDocuments.jsx';
import { createPosReceiptPng, createPosReceiptSvg, downloadPosReceipt } from './pos-receipt.js';
import './App.css';

const dealerName = 'Dealer Motor Wijaya Abadi Mulia';

const stockManagementMenu = 'Pengelolaan Stok';
const stockSubmenuItems = [
  { label: 'Stok Dealer dan masing-masing POS', icon: '⌂' },
  { label: 'Daftar unit', icon: '▤' },
  { label: 'Penerimaan menunggu inspeksi', icon: '✓' },
  { label: 'Transfer stok antar Dealer / POS', icon: '↔' },
  { label: 'Riwayat stok masuk/keluar', icon: '↕' },
];
const stockSubmenuLabels = new Set(stockSubmenuItems.map(({ label }) => label));

function pageFromHash() {
  if (!window.location.hash.startsWith('#/')) return '';
  try {
    return decodeURIComponent(window.location.hash.slice(2));
  } catch {
    return '';
  }
}

const salesRoleMenus = [
  ['Dashboard', '▦'],
  ['Absensi', '◷'],
  ['Input SPK', '+'],
  ['Customer', '♙'],
  ['Follow Up', '↗'],
  ['Pengajuan', '▤'],
  ['SPK Saya', '▣'],
];

const roleMenus = {
  'SUPER ADMIN': [
    ['Dashboard', '▦'],
    ['Profil Usaha', '⌂'],
    ['Struktur Workspace', '☷'],
    ['Cabang', '⌂'],
    ['Absensi', '◷'],
    ['Kasir', '＋'],
    ['Daftar Harga', 'Rp'],
    ['Transaksi', '▤'],
    ['Status Cucian', '◷'],
    ['Nota Digital', '▧'],
    ['Menu Digital', '☷'],
    ['Input Pesanan', '＋'],
    ['Pesanan', '☷'],
    ['User Management', '♧'],
    ['Pengelolaan Akses', '♙'],
    ['Tampilan Dashboard', '⚙'],
    ['Pengaturan Nota', '▧'],
    ['Log Aktivitas', '▤'],
    ['Pengaturan Notifikasi', '♧'],
  ],
  OWNER: [
    ['Dashboard', '▦'],
    ['Profil Usaha', '⌂'],
    ['Struktur Workspace', '☷'],
    ['Cabang', '⌂'],
    ['Absensi', '◷'],
    ['Kasir', '＋'],
    ['Pembukuan', 'Rp'],
    ['Aktivasi', '↗'],
    ['Pengelolaan Akses', '♙'],
    ['Daftar Harga', 'Rp'],
    ['Transaksi', '▤'],
    ['Status Cucian', '◷'],
    ['Nota Digital', '▧'],
    ['Menu Digital', '☷'],
    ['Input Pesanan', '＋'],
    ['Pesanan', '☷'],
    [stockManagementMenu, '▦'],
    ['Semua SPK', '▤'],
    ['Laporan Penjualan', '▥'],
    ['Target', '◎'],
    ['User Management', '♙'],
    ['Pengaturan Notifikasi', '♧'],
    ['Tampilan Dashboard', '⚙'],
    ['Pengaturan Nota', '▧'],
    ['WhatsApp', '☏'],
    ['Pengaturan Notifikasi', '♧'],
  ],
  SVP: [
    ['Dashboard', '▦'],
    ['Absensi', '◷'],
    [stockManagementMenu, '▦'],
    ['Sales', '♙'],
    ['SPK', '▤'],
    ['Approval', '✓'],
    ['Performance', '↗'],
  ],
  ADMIN: [
    ['Dashboard', '▦'],
    ['Absensi', '◷'],
    ['Kasir', '＋'],
    ['Daftar Harga', 'Rp'],
    ['Transaksi', '▤'],
    ['Status Cucian', '◷'],
    ['Nota Digital', '▧'],
    ['Menu Digital', '☷'],
    ['Input Pesanan', '＋'],
    ['Pesanan', '☷'],
    ['Input SPK', '+'],
    ['Customer', '♙'],
    ['Sales', '♧'],
    [stockManagementMenu, '▦'],
    ['Leasing', '▣'],
    ['Dokumen', '▤'],
    ['Verifikasi SPK', '✓'],
    ['User Management', '♙'],
  ],
  SALES: salesRoleMenus,
  'SALES COUNTER': salesRoleMenus,
  MARKETING: salesRoleMenus,
  'DIGITAL MARKETING': salesRoleMenus,
  'SALES POS': salesRoleMenus,
  KASIR: [
    ['Dashboard', '▦'],
    ['Absensi', '◷'],
    ['Kasir', '＋'],
    ['Daftar Harga', 'Rp'],
    ['Transaksi', '▤'],
    ['Status Cucian', '◷'],
    ['Nota Digital', '▧'],
    ['Menu Digital', '☷'],
    ['Input Pesanan', '＋'],
    ['Pesanan', '☷'],
    ['Pengaturan Notifikasi', '♧'],
  ],
  DAPUR: [
    ['Layar Dapur', '◷'],
    ['Absensi', '◷'],
  ],
  WAITER: [
    ['Pesanan', '☷'],
    ['Absensi', '◷'],
    ['Pengaturan Notifikasi', '♧'],
  ],
  DRIVER: [
    ['Dashboard', '▦'],
    ['Pengiriman', '↗'],
    ['Map Konsumen', '⌖'],
    ['Absensi', '◷'],
  ],
  PLATFORM_OWNER: [
    ['Semua Usaha', '▥'],
    ['Pusat Bantuan', '?'],
  ],
  HRD: [
    ['Dashboard', '▦'],
    ['Absensi', '◷'],
    ['Cabang', '⌂'],
    ['User Management', '♙'],
  ],
  ADH: [
    ['Dashboard', '▦'],
    ['Approval Surat Jalan', '✓'],
    ['Absensi', '◷'],
  ],
  PDI: [
    ['Dashboard', '▦'],
    ['Absensi', '◷'],
  ],
  SPV: [
    ['Dashboard', '▦'],
    ['Absensi', '◷'],
    [stockManagementMenu, '▦'],
  ],
  'KEPALA TOKO': [
    ['Dashboard', '▦'],
    ['Absensi', '◷'],
  ],
};

const accessModules = [
  { id: 'dashboard', label: 'Dashboard', group: 'Umum' },
  { id: 'spkCreate', label: 'Input SPK', group: 'Penjualan' },
  { id: 'spkViewAll', label: 'Lihat semua SPK', group: 'Penjualan' },
  { id: 'spkViewOwn', label: 'Lihat SPK sendiri', group: 'Penjualan' },
  { id: 'spkVerify', label: 'Verifikasi SPK', group: 'Penjualan' },
  { id: 'spkApprove', label: 'Approval SPK', group: 'Penjualan' },
  { id: 'customerManage', label: 'Data pelanggan', group: 'Data pelanggan' },
  { id: 'salesManage', label: 'Data sales', group: 'Data dealer' },
  { id: 'unitManage', label: 'Unit dealer & motor', group: 'Data dealer' },
  { id: 'pdiManage', label: 'Inspeksi unit (PDI)', group: 'Data dealer' },
  { id: 'deliveryManage', label: 'Pengiriman motor', group: 'Operasional' },
  { id: 'deliveryScheduleManage', label: 'Jadwal pengiriman', group: 'Operasional' },
  { id: 'waybillManage', label: 'Terbitkan surat jalan', group: 'Operasional' },
  { id: 'waybillApprove', label: 'Verifikasi & approval surat jalan', group: 'Operasional' },
  { id: 'leasingManage', label: 'Data leasing & promo', group: 'Data dealer' },
  { id: 'reportsView', label: 'Laporan & performa', group: 'Laporan' },
  { id: 'targetManage', label: 'Target penjualan', group: 'Laporan' },
  { id: 'financeView', label: 'Lihat pembukuan & laba rugi', group: 'Keuangan' },
  { id: 'financeManage', label: 'Kelola pembukuan', group: 'Keuangan' },
  { id: 'posAccess', label: 'Kasir / POS', group: 'Operasional' },
  { id: 'kitchenAccess', label: 'Layar Dapur', group: 'Operasional' },
  { id: 'waiterAccess', label: 'Validasi pesanan waiter', group: 'Operasional' },
  { id: 'priceManage', label: 'Daftar harga', group: 'Operasional' },
  { id: 'transactionsView', label: 'Transaksi', group: 'Operasional' },
  { id: 'receiptsView', label: 'Nota digital', group: 'Operasional' },
  { id: 'activationManage', label: 'Aktivasi paket', group: 'Administrasi' },
  { id: 'platformBusinesses', label: 'Rekap semua usaha', group: 'Platform' },
  { id: 'platformBilling', label: 'Rekap pembayaran', group: 'Platform' },
  { id: 'supportManage', label: 'Pusat bantuan', group: 'Platform' },
  { id: 'themeManage', label: 'Tampilan dashboard', group: 'Pengaturan' },
  { id: 'userManage', label: 'Manajemen pengguna', group: 'Administrasi' },
  { id: 'accessManage', label: 'Pengelolaan akses', group: 'Administrasi' },
  { id: 'attendanceView', label: 'Lihat absensi cabang', group: 'Karyawan' },
  { id: 'attendanceManage', label: 'Atur jam kerja & pengajuan', group: 'Karyawan' },
  { id: 'branchManage', label: 'Kelola cabang workspace', group: 'Administrasi' },
];

const salesRolePermissions = ['dashboard', 'spkCreate', 'spkViewOwn', 'customerManage', 'attendanceView'];
const rolePermissions = {
  'SUPER ADMIN': ['dashboard', 'spkCreate', 'spkViewAll', 'spkViewOwn', 'spkVerify', 'spkApprove', 'customerManage', 'salesManage', 'unitManage', 'pdiManage', 'leasingManage', 'posAccess', 'priceManage', 'transactionsView', 'receiptsView', 'userManage', 'accessManage', 'themeManage', 'attendanceView', 'branchManage', 'deliveryScheduleManage', 'waybillManage', 'waybillApprove'],
  OWNER: ['dashboard', 'spkCreate', 'spkViewAll', 'spkViewOwn', 'spkVerify', 'spkApprove', 'customerManage', 'salesManage', 'unitManage', 'pdiManage', 'leasingManage', 'reportsView', 'targetManage', 'posAccess', 'priceManage', 'transactionsView', 'receiptsView', 'userManage', 'accessManage', 'themeManage', 'activationManage', 'financeView', 'financeManage', 'attendanceView', 'attendanceManage', 'branchManage', 'deliveryScheduleManage', 'waybillManage'],
  HRD: ['dashboard', 'userManage', 'attendanceView', 'attendanceManage', 'branchManage'],
  ADH: ['dashboard', 'waybillApprove', 'attendanceView'],
  PDI: ['dashboard', 'pdiManage', 'attendanceView'],
  SVP: ['dashboard', 'spkViewAll', 'unitManage', 'salesManage', 'spkApprove', 'reportsView', 'attendanceView'],
  SPV: ['dashboard', 'attendanceView', 'unitManage'],
  'KEPALA TOKO': ['dashboard', 'attendanceView'],
  ADMIN: ['dashboard', 'spkCreate', 'spkViewAll', 'spkVerify', 'customerManage', 'salesManage', 'unitManage', 'pdiManage', 'leasingManage', 'posAccess', 'priceManage', 'transactionsView', 'receiptsView', 'userManage', 'attendanceView', 'deliveryScheduleManage', 'waybillManage'],
  SALES: salesRolePermissions,
  'SALES COUNTER': salesRolePermissions,
  MARKETING: salesRolePermissions,
  'DIGITAL MARKETING': salesRolePermissions,
  'SALES POS': salesRolePermissions,
  KASIR: ['dashboard', 'posAccess', 'priceManage', 'transactionsView', 'receiptsView', 'attendanceView'],
  DAPUR: ['kitchenAccess', 'attendanceView'],
  WAITER: ['waiterAccess', 'attendanceView'],
  DRIVER: ['dashboard', 'deliveryManage', 'attendanceView'],
  PLATFORM_OWNER: ['platformBusinesses', 'platformBilling', 'supportManage'],
};

export function getTeamRoleOptions(businessType, includeSuperAdmin, currentRole = '') {
  const isDealerWorkspace = ['dealer_motor', 'dealer_vehicle'].includes(businessType);
  const roles = [
    ...(includeSuperAdmin ? ['SUPER ADMIN'] : []),
    'HRD',
    ...(isDealerWorkspace ? ['ADH', 'PDI'] : []),
    'SVP',
    'SPV',
    'KEPALA TOKO',
    'ADMIN',
    ...(isDealerWorkspace ? dealerSalesRoles : ['SALES']),
    'KASIR',
    ...(businessType === 'restaurant' ? ['DAPUR', 'WAITER'] : []),
    'DRIVER',
  ];
  if (currentRole === 'SUPER ADMIN' && !roles.includes('SUPER ADMIN')) roles.push('SUPER ADMIN');
  return roles;
}

export const getDefaultRolePermissions = (role) => [...(rolePermissions[role] || [])];

const superAdminRestrictedPermissions = [
  'reportsView', 'targetManage', 'financeView', 'financeManage',
  'activationManage',
];
const platformAccessPermissions = new Set(['platformBusinesses', 'platformBilling', 'supportManage']);

const extraPermissionMenus = [
  ['Input SPK', '+', 'spkCreate'],
  ['Semua SPK', '▤', 'spkViewAll'],
  ['SPK Saya', '▣', 'spkViewOwn'],
  ['Data Inden', '▤', 'indentDataView'],
  ['Verifikasi SPK', '✓', 'spkVerify'],
  ['Approval', '✓', 'spkApprove'],
  ['Approval Surat Jalan', '✓', 'waybillApprove'],
  ['Surat Jalan', '↗', 'waybillManage'],
  ['Jadwal Pengiriman', '↗', 'deliveryScheduleManage'],
  ['Customer', '♙', 'customerManage'],
  ['Sales', '♧', 'salesManage'],
  [stockManagementMenu, '▦', 'unitManage'],
  ['PDI', '✓', 'pdiManage'],
  ['Pengiriman', '↗', 'deliveryManage'],
  ['Leasing & Promo', '▣', 'leasingManage'],
  ['Laporan Penjualan', '▥', 'reportsView'],
  ['Target', '◎', 'targetManage'],
  ['Pembukuan', 'Rp', 'financeView'],
  ['Kasir', '＋', 'posAccess'],
  ['Input Pesanan', '＋', 'posAccess'],
  ['Daftar Harga', 'Rp', 'priceManage'],
  ['Transaksi', '▤', 'transactionsView'],
  ['Nota Digital', '▧', 'receiptsView'],
  ['Aktivasi', '↗', 'activationManage'],
  ['Tampilan Dashboard', '⚙', 'themeManage'],
  ['User Management', '♙', 'userManage'],
  ['Pengelolaan Akses', '♙', 'accessManage'],
  ['Struktur Workspace', '☷', 'accessManage'],
  ['Absensi', '◷', 'attendanceView'],
  ['Cabang', '⌂', 'branchManage'],
];

function menuPermission(label) {
  if (label === 'Dashboard') return 'dashboard';
  if (label === 'Input SPK') return 'spkCreate';
  if (['Semua SPK', 'SPK'].includes(label)) return 'spkViewAll';
  if (['SPK Saya', 'Pengajuan', 'Follow Up'].includes(label)) return 'spkViewOwn';
  if (label === 'Data Inden') return 'indentDataView';
  if ([stockManagementMenu, 'Stok', ...stockSubmenuLabels, 'Semua Unit', 'Unit Dealer', 'Motor', 'Unit & Motor'].includes(label)) return 'unitManage';
  if (label === 'PDI') return 'pdiManage';
  if (label === 'Pengiriman') return 'deliveryManage';
  if (label === 'Map Konsumen') return 'deliveryManage';
  if (['Laporan Penjualan', 'Performance'].includes(label)) return 'reportsView';
  if (label === 'Target') return 'targetManage';
  if (label === 'Pembukuan') return 'financeView';
  if (label === 'User Management') return 'userManage';
  if (['Pengelolaan Akses', 'Struktur Workspace', 'Log Aktivitas'].includes(label)) return 'accessManage';
  if (label === 'Approval') return 'spkApprove';
  if (label === 'Approval Surat Jalan') return 'waybillApprove';
  if (label === 'Surat Jalan') return 'waybillManage';
  if (label === 'Jadwal Pengiriman') return 'deliveryScheduleManage';
  if (label === 'Verifikasi SPK' || label === 'Dokumen') return 'spkVerify';
  if (label === 'Customer') return 'customerManage';
  if (label === 'Sales') return 'salesManage';
  if (['Leasing', 'Leasing & Promo'].includes(label)) return 'leasingManage';
  if (label === 'Kasir') return 'posAccess';
  if (label === 'Daftar Harga') return 'priceManage';
  if (label === 'Transaksi') return 'transactionsView';
  if (label === 'Status Cucian') return 'transactionsView';
  if (label === 'Nota Digital') return 'receiptsView';
  if (label === 'Layar Dapur') return 'kitchenAccess';
  if (label === 'Pengaturan Notifikasi') return 'posAccess';
  if (['Menu Digital', 'Input Pesanan', 'Pesanan'].includes(label)) return 'posAccess';
  if (label === 'Aktivasi') return 'activationManage';
  if (label === 'Semua Usaha') return 'platformBusinesses';
  if (label === 'Pusat Bantuan') return 'supportManage';
  if (['Tampilan Dashboard', 'Profil Usaha'].includes(label)) return 'themeManage';
  if (label === 'Pengaturan Nota') return 'themeManage';
  if (label === 'WhatsApp') return 'themeManage';
  if (label === 'Absensi') return 'attendanceView';
  if (label === 'Cabang') return 'branchManage';
  return null;
}

function getUserMenus(user) {
  const permissions = (user?.permissions ?? []).filter((permission) => user?.role !== 'SUPER ADMIN'
    || !superAdminRestrictedPermissions.includes(permission));
  const canViewIndentData = permissions.includes('spkViewAll') || permissions.includes('spkViewOwn');
  const baseMenus = (roleMenus[user?.role] ?? []).filter(([label]) => {
    const permission = menuPermission(label);
    return permission && (
      (label === 'Data Inden' ? canViewIndentData : permissions.includes(permission)
        || (['Pesanan', 'Pengaturan Notifikasi'].includes(label)
          && permissions.includes('waiterAccess')))
      || (['Tampilan Dashboard', 'Pengaturan Nota', 'Struktur Workspace'].includes(label)
        && ['OWNER', 'SUPER ADMIN'].includes(user?.role))
    );
  });
  const representedPermissions = new Set((roleMenus[user?.role] ?? [])
    .map(([label]) => menuPermission(label)).filter(Boolean));
  const additionalMenus = extraPermissionMenus.filter(([, , permission]) => (
    (permission === 'indentDataView' ? canViewIndentData : permissions.includes(permission))
      && !representedPermissions.has(permission)
  ));
  const dashboardMenu = permissions.includes('dashboard')
    && !baseMenus.some(([label]) => label === 'Dashboard')
    ? [['Dashboard', '▦']]
    : [];
  if (permissions.includes('waybillManage') || permissions.includes('waybillApprove')) {
    additionalMenus.push(['Kumpulan Surat Jalan', '▤']);
  }
  const menus = [...baseMenus, ...dashboardMenu, ...additionalMenus];
  if (!permissions.includes('unitManage')) return menus;
  const stockMenu = menus.some(([label]) => label === stockManagementMenu)
    ? []
    : [[stockManagementMenu, '▦']];
  const legacyStockMenu = menus.some(([label]) => label === 'Stok')
    ? []
    : [['Stok', '⌂']];
  return [
    ...menus,
    ...stockMenu,
    ...stockSubmenuItems.map(({ label, icon }) => [label, icon]),
    ...legacyStockMenu,
  ];
}

const menuModules = {
  Kasir: 'pos',
  'Transaksi Baru': 'pos',
  'Daftar Harga': 'prices',
  Transaksi: 'transactions',
  'Status Cucian': 'laundry_orders',
  'Nota Digital': 'digital_receipts',
  'Menu Digital': 'menu',
  'Input Pesanan': 'orders',
  Pesanan: 'orders',
  'Layar Dapur': 'orders',
  'Pengaturan Notifikasi': 'orders',
  Customer: 'customers',
  Sales: 'sales_team',
  Leasing: 'financing',
  'Leasing & Promo': 'financing',
  'Laporan Penjualan': 'sales_reports',
  Performance: 'sales_reports',
  Target: 'targets',
  Stok: 'vehicles',
  [stockManagementMenu]: 'vehicles',
  ...Object.fromEntries(stockSubmenuItems.map(({ label }) => [label, 'vehicles'])),
  PDI: 'pdi',
  'Semua Unit': 'vehicles',
  'Unit Dealer': 'vehicles',
  'Unit & Motor': 'vehicles',
  Motor: 'vehicles',
  'Input SPK': 'sales_orders',
  'Semua SPK': 'sales_orders',
  SPK: 'sales_orders',
  'SPK Saya': 'sales_orders',
  'Data Inden': 'sales_orders',
  Pengajuan: 'sales_orders',
  'Verifikasi SPK': 'sales_orders',
  Approval: 'sales_orders',
  'Approval Surat Jalan': 'delivery',
  'Surat Jalan': 'delivery',
  'Kumpulan Surat Jalan': 'delivery',
  'Jadwal Pengiriman': 'delivery',
  Dokumen: 'sales_orders',
};

export function getMenusForWorkspaceModules(user, workspaceModules, businessType) {
  const menus = getUserMenus(user).filter(([label]) => (
    (label !== 'WhatsApp' || isWhatsAppAvailableForBusiness(businessType))
    && (!menuModules[label] || workspaceModules.includes(menuModules[label]))
  ));
  if (businessType === 'restaurant'
    && workspaceModules.includes('orders')
    && (user?.permissions?.includes('posAccess')
      || user?.permissions?.includes('kitchenAccess'))
    && !menus.some(([label]) => label === 'Layar Dapur')) {
    menus.push(['Layar Dapur', '◷']);
  }
  if (businessType !== 'laundry' || !menus.some(([label]) => label === 'Kasir')) return menus;
  return menus.flatMap(([label, icon]) => (
    label === 'Kasir' ? [['Transaksi Baru', '＋'], [label, icon]] : [[label, icon]]
  ));
}

function getWorkspaceModulesForBusiness(businessType, configuredModules) {
  const defaultModules = businessTypes[businessType].modules.map(([id]) => id);
  const modules = Array.isArray(configuredModules) && configuredModules.length
    ? configuredModules
    : defaultModules;
  const requiredModules = ['dealer_motor', 'dealer_vehicle'].includes(businessType)
    ? ['vehicles', 'pdi', 'delivery']
    : [];
  return [...new Set([...modules, ...requiredModules])];
}

const businessMenuLabels = {
  laundry: { 'Transaksi Baru': 'Transaksi Baru', Kasir: 'Kasir Laundry', 'Daftar Harga': 'Layanan & Harga', Transaksi: 'Transaksi Laundry', 'Status Cucian': 'Status Cucian & Pengambilan', 'Nota Digital': 'Nota Laundry', Customer: 'Pelanggan' },
  dealer_motor: {},
  retail: { Kasir: 'Kasir Toko', 'Daftar Harga': 'Produk & Harga', Transaksi: 'Transaksi Toko', 'Nota Digital': 'Nota Toko', 'Laporan Penjualan': 'Laporan Usaha', Customer: 'Pelanggan' },
  restaurant: { Kasir: 'Kasir Restoran', 'Daftar Harga': 'Menu & Harga', Transaksi: 'Transaksi Restoran', 'Nota Digital': 'Nota Restoran', 'Input Pesanan': 'Input Pesanan', Pesanan: 'Antrean Pesanan', 'Layar Dapur': 'Layar Dapur', 'Laporan Penjualan': 'Laporan Usaha', Customer: 'Pelanggan' },
  services: { Kasir: 'Kasir Layanan', 'Daftar Harga': 'Layanan & Tarif', Transaksi: 'Transaksi Layanan', 'Nota Digital': 'Nota Layanan', 'Laporan Penjualan': 'Laporan Usaha', Customer: 'Pelanggan' },
  workshop: { Kasir: 'Kasir Bengkel', 'Daftar Harga': 'Jasa & Sparepart', Transaksi: 'Transaksi Bengkel', 'Nota Digital': 'Nota Bengkel', Customer: 'Pelanggan' },
  salon: { Kasir: 'Kasir Salon', 'Daftar Harga': 'Layanan & Tarif', Transaksi: 'Transaksi Salon', 'Nota Digital': 'Nota Salon', Customer: 'Pelanggan' },
  printing: { Kasir: 'Kasir Percetakan', 'Daftar Harga': 'Produk & Harga Cetak', Transaksi: 'Transaksi Percetakan', 'Nota Digital': 'Nota Percetakan', Customer: 'Pelanggan' },
  distribution: { Kasir: 'Kasir Grosir', 'Daftar Harga': 'Produk & Harga Grosir', Transaksi: 'Transaksi Grosir', 'Nota Digital': 'Nota Grosir', 'Laporan Penjualan': 'Laporan Usaha', Customer: 'Pelanggan' },
};

const dealerOnlyMenus = new Set([
  'Input SPK', 'Semua SPK', 'SPK', 'SPK Saya', 'Data Inden', 'Pengajuan', 'Follow Up',
  'Verifikasi SPK', 'Approval', 'Sales', 'Motor', 'Leasing', 'Leasing & Promo',
  'Approval Surat Jalan', 'Surat Jalan', 'Jadwal Pengiriman', 'Dokumen', 'Pengiriman', 'Performance', 'Stok', stockManagementMenu,
  ...stockSubmenuLabels, 'PDI', 'Semua Unit', 'Unit Dealer', 'Unit & Motor', 'Target',
]);

const initialUsers = [
  { id: 'user-1', name: 'Aditya Pratama', email: 'aditya@wam.co.id', role: 'SUPER ADMIN', active: true },
  { id: 'user-2', name: 'Rika Wijaya', email: 'rika@wam.co.id', role: 'OWNER', active: true },
  { id: 'user-3', name: 'Dedi Kurniawan', email: 'dedi@wam.co.id', role: 'SVP', active: true },
  { id: 'user-4', name: 'Siti Aminah', email: 'siti@wam.co.id', role: 'ADMIN', active: true },
  { id: 'user-5', name: 'Rizky Pratama', email: 'rizky@wam.co.id', role: 'SALES', active: true },
  { id: 'user-6', name: 'Budi Driver', email: 'driver@wam.co.id', role: 'DRIVER', active: true },
  { id: 'user-7', name: 'Arif PDI', email: 'pdi@wam.co.id', role: 'PDI', active: true },
].map((user) => ({ ...user, permissions: getDefaultRolePermissions(user.role) }));
initialUsers.push({
  id: 'platform-owner-demo',
  name: 'Owner KelolaUsaha.store',
  email: 'owner@kelolausaha.store',
  role: 'PLATFORM_OWNER',
  active: true,
  permissions: [...rolePermissions.PLATFORM_OWNER],
});

const initialSpks = [
  { id: 'SPK-WAM-20261120-0003', customer: 'Nadia Putri', motor: 'Honda Beat Deluxe', sales: 'Rizky Pratama', amount: 19800000, status: 'APPROVAL SVP', date: '20 Nov 2026' },
  { id: 'SPK-WAM-20261120-0002', customer: 'Budi Santoso', motor: 'Honda Vario 160', sales: 'Dewi Anggraini', amount: 28750000, status: 'VERIFIKASI ADMIN', date: '20 Nov 2026' },
  {
    id: 'SPK-WAM-20261120-0001',
    customer: 'Siti Rahmawati',
    customerPhone: '081234567890',
    customerAddress: 'Jl. Merdeka No. 10, Bojonegoro',
    customerNik: '3578123456789012',
    motor: 'Honda Scoopy',
    brand: 'Honda',
    model: 'Honda Scoopy',
    specification: '110 cc',
    color: 'Hitam',
    year: 2026,
    frameNumber: 'MH1DEMO12345678901',
    engineNumber: 'DEMO1234567',
    unitId: 'preview-unit-scoopy',
    sales: 'Andi Saputra',
    amount: 22400000,
    otrPrice: 22400000,
    status: 'DISETUJUI',
    pdiStatus: 'completed',
    deliveryStatus: 'ready',
    waybillNumber: 'SJ-WAM-20261120-0001',
    waybillStatus: 'APPROVED',
    waybillIssuedAt: '2026-11-20T08:30:00.000Z',
    date: '20 Nov 2026',
  },
  { id: 'SPK-WAM-20261119-0008', customer: 'Fajar Maulana', motor: 'Honda PCX 160', sales: 'Rizky Pratama', amount: 33750000, status: 'SUBMITTED', date: '19 Nov 2026' },
];

const previewDealerMotorUnits = [{
  id: 'preview-unit-vario-160',
  branchId: 'preview-branch-primary',
  branchName: 'Cabang Utama',
  brand: 'Honda',
  model: 'Vario 160',
  specification: 'CBS',
  modelYear: 2026,
  color: 'Hitam',
  frameNumber: 'MH1ABC12345678901',
  engineNumber: 'ABC1234567',
  otrPrice: 28750000,
  stockOrigin: 'opening',
  stockStatus: 'available',
  stockEntryDate: '2026-11-20',
}];

const normalizeSpkLabel = (value) => String(value || '')
  .toLowerCase()
  .replace(/^honda\s+/, '')
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

const stockMatchesSpkMotor = (motor, stock) => {
  const selectedLabel = normalizeSpkLabel(motor);
  const stockLabel = normalizeSpkLabel(`${stock.model} ${stock.specification}`);
  return selectedLabel === stockLabel || selectedLabel.startsWith(`${stockLabel} `);
};
const indentModelMatchesStock = (motor, stock) => {
  const requestedTokens = normalizeSpkLabel(motor).split(' ').filter(Boolean);
  const stockTokens = new Set(normalizeSpkLabel(`${stock.model} ${stock.specification}`).split(' ').filter(Boolean));
  return requestedTokens.length > 0 && requestedTokens.every((token) => stockTokens.has(token));
};
const formatIndentDate = (value) => {
  const date = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '—';
  const month = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' })
    .format(new Date(`${date}T00:00:00.000Z`));
  return `${date.slice(8, 10)}-${month}-${date.slice(2, 4)}`;
};

const statusClass = (status) => status.toLowerCase().replaceAll(' ', '-');
const formatLedgerEntryDate = (value) => new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' })
  .format(new Date(`${String(value).slice(0, 10)}T00:00:00`));
const formatWorkspaceDateTime = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
};

function isTenantWorkspaceHost(hostname = window.location.hostname) {
  const host = String(hostname).toLowerCase();
  return host.endsWith('.kelolausaha.store') && host !== 'www.kelolausaha.store';
}

function initialsFor(value) {
  return String(value || '')
    .trim()
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase() || 'U';
}

const rupiah = (value) => new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
}).format(Number(value) || 0);

function terbilangRupiah(value) {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount) || amount < 0) return '';
  const words = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
  const belowThousand = (number) => {
    if (number < 12) return words[number];
    if (number < 20) return `${belowThousand(number - 10)} belas`;
    if (number < 100) return `${belowThousand(Math.floor(number / 10))} puluh${number % 10 ? ` ${belowThousand(number % 10)}` : ''}`;
    if (number < 200) return `seratus${number > 100 ? ` ${belowThousand(number - 100)}` : ''}`;
    return `${belowThousand(Math.floor(number / 100))} ratus${number % 100 ? ` ${belowThousand(number % 100)}` : ''}`;
  };
  const spell = (number) => {
    if (number < 1000) return belowThousand(number);
    if (number < 2000) return `seribu${number > 1000 ? ` ${spell(number - 1000)}` : ''}`;
    for (const [size, label] of [[1e12, 'triliun'], [1e9, 'miliar'], [1e6, 'juta'], [1e3, 'ribu']]) {
      if (number >= size) {
        const quantity = Math.floor(number / size);
        const remainder = number % size;
        return `${spell(quantity)} ${label}${remainder ? ` ${spell(remainder)}` : ''}`;
      }
    }
    return belowThousand(number);
  };
  return `${spell(amount)} rupiah`;
}

function daysUntil(value) {
  if (!value) return null;
  return Math.max(0, Math.ceil((new Date(value).getTime() - Date.now()) / 86400000));
}

function getCountdown(value, now) {
  const remaining = Math.max(0, new Date(value).getTime() - now);
  return {
    days: Math.floor(remaining / 86400000),
    hours: Math.floor((remaining % 86400000) / 3600000),
    minutes: Math.floor((remaining % 3600000) / 60000),
    seconds: Math.floor((remaining % 60000) / 1000),
  };
}

function padCountdown(value) {
  return `${value}`.padStart(2, '0');
}

function getNextSpkNumber(dateCode, items) {
  const prefix = `SPK-WAM-${dateCode}-`;
  const highestNumber = items.reduce((highest, item) => {
    const number = item.spkNumber || item.id;
    if (!number.startsWith(prefix)) return highest;
    return Math.max(highest, Number(number.slice(prefix.length)) || 0);
  }, 0);
  return `${highestNumber + 1}`.padStart(4, '0');
}

function getToday() {
  const date = new Date();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function getDateAfterDays(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

const restaurantMenuCategories = ['Makanan', 'Minuman', 'Cemilan'];

function normalizeRestaurantMenuCategory(value) {
  const category = typeof value === 'string' ? value.trim() : '';
  return restaurantMenuCategories.find((item) => item.toLowerCase() === category.toLowerCase()) || '';
}

function normalizeRestaurantOrder(order) {
  const details = order.details && typeof order.details === 'object' ? order.details : {};
  const statusLabels = {
    awaiting_waiter: 'MENUNGGU VALIDASI WAITER',
    waiter_confirmed: 'TERKONFIRMASI WAITER',
    awaiting_cashier: 'MENUNGGU APPROVAL KASIR',
    queued: 'DALAM ANTREAN DAPUR',
    in_kitchen: 'DIPROSES DAPUR',
    ready: 'SIAP DIANTAR',
    served: 'SELESAI',
    completed: 'SELESAI',
    cancelled: 'DIBATALKAN',
  };
  return {
    id: order.id,
    receiptNumber: order.orderNumber || order.order_number,
    customer: order.customerName || order.customer_name || '',
    whatsapp: order.customerPhone || order.customer_phone || '',
    tableNumber: details.tableNumber || '',
    specialNotes: details.specialNotes || '',
    items: (Array.isArray(order.items) ? order.items : []).map((item) => ({
      id: item.productId || item.id || item.name,
      name: item.name,
      unit: item.unit,
      quantity: Number(item.quantity),
      price: Number(item.unitPrice ?? item.price),
    })),
    total: Number(order.total) || 0,
    paymentTiming: (order.paymentTiming || details.paymentTiming) === 'Bayar di awal'
      ? 'Bayar di awal'
      : 'Nanti di kasir',
    paymentStatus: (order.paymentStatus || order.payment_status) === 'paid' ? 'LUNAS' : 'BELUM LUNAS',
    orderStatus: statusLabels[order.status] || order.status || 'MENUNGGU APPROVAL KASIR',
    status: order.status || ({
      'MENUNGGU APPROVAL KASIR': 'awaiting_cashier',
      'MENUNGGU VALIDASI WAITER': 'awaiting_waiter',
      'TERKONFIRMASI WAITER': 'waiter_confirmed',
      'DALAM ANTREAN DAPUR': 'queued',
      'DIPROSES DAPUR': 'in_kitchen',
      'SIAP DIANTAR': 'ready',
      SELESAI: 'served',
    }[order.orderStatus] || ''),
    createdAt: order.createdAt || order.created_at || new Date().toISOString(),
  };
}

function RestaurantCustomerMenu({ workspaceKey, tableNumber }) {
  const isWorkspaceCatalog = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(workspaceKey || '');
  const [cart, setCart] = useState([]);
  const [menuItems, setMenuItems] = useState(() => (isWorkspaceCatalog ? [] : priceCatalogs.restaurant));
  const [menuBusinessName, setMenuBusinessName] = useState('KelolaUsaha.store');
  const [menuBusinessLogo, setMenuBusinessLogo] = useState('');
  const [menuLoading, setMenuLoading] = useState(isWorkspaceCatalog);
  const [menuError, setMenuError] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [customer, setCustomer] = useState('');
  const [phone, setPhone] = useState('');
  const [table, setTable] = useState(tableNumber || '');
  const [specialNotes, setSpecialNotes] = useState('');
  const [paymentTiming, setPaymentTiming] = useState('Nanti di kasir');
  const [message, setMessage] = useState('');
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const [activeStep, setActiveStep] = useState('menu');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (!isWorkspaceCatalog) {
      setMenuItems(priceCatalogs.restaurant);
      setMenuLoading(false);
      setMenuError('');
      return undefined;
    }
    let cancelled = false;
    const loadMenu = async () => {
      setMenuLoading(true);
      try {
        const response = await fetch(`/api/public/restaurant/${encodeURIComponent(workspaceKey)}/menu`);
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Katalog menu tidak dapat dimuat.');
        if (!result.company || typeof result.company.name !== 'string' || !Array.isArray(result.products)) {
          throw new Error('Data katalog menu dari server tidak valid.');
        }
        const products = result.products.map((product) => {
          const price = Number(product.price);
          if (typeof product.name !== 'string' || typeof product.unit !== 'string' || !Number.isFinite(price)) {
            throw new Error('Data produk pada katalog menu tidak valid.');
          }
          return {
            id: product.id,
            name: product.name,
            unit: product.unit,
            price,
            category: normalizeRestaurantMenuCategory(product.category),
            description: typeof product.description === 'string' ? product.description : '',
            imageUrl: typeof product.imageUrl === 'string' ? product.imageUrl : '',
            isFavorite: product.isFavorite === true,
            isBestSeller: product.isBestSeller === true,
          };
        });
        if (!cancelled) {
          setMenuItems(products);
          setMenuBusinessName(result.company.name);
          setMenuBusinessLogo(typeof result.company.logoUrl === 'string'
            && result.company.logoUrl.startsWith(`/uploads/${workspaceKey}/`)
            ? result.company.logoUrl
            : '');
          setMenuError('');
        }
      } catch (error) {
        if (!cancelled) setMenuError(error.message);
      } finally {
        if (!cancelled) setMenuLoading(false);
      }
    };
    loadMenu();
    return () => {
      cancelled = true;
    };
  }, [workspaceKey, isWorkspaceCatalog]);

  const addItem = (item) => {
    setCart((current) => {
      const existing = current.find((cartItem) => cartItem.id === item.id);
      return existing
        ? current.map((cartItem) => cartItem.id === item.id
          ? { ...cartItem, quantity: cartItem.quantity + 1 }
          : cartItem)
        : [...current, { ...item, quantity: 1 }];
    });
    setActiveStep('order');
  };
  const adjustItemQuantity = (itemId, change) => setCart((current) => current
    .map((item) => item.id === itemId
      ? { ...item, quantity: item.quantity + change }
      : item)
    .filter((item) => item.quantity > 0));
  const removeItem = (itemId) => setCart((current) => current.filter((item) => item.id !== itemId));
  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const cartItemCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const heroProduct = menuItems.find((item) => item.imageUrl) || menuItems[0];
  const visibleMenuItems = menuItems.filter((item) => (
    (selectedCategory === 'all'
      || (selectedCategory === 'uncategorized' ? !item.category : item.category === selectedCategory))
    && item.name.toLowerCase().includes(searchTerm.trim().toLowerCase())
  ));

  const submitOrder = async (event) => {
    event.preventDefault();
    if (orderSubmitting) return;
    if (!cart.length) {
      setMessage('Pilih minimal satu menu.');
      return;
    }
    if (isWorkspaceCatalog) {
      setOrderSubmitting(true);
      setMessage('');
      try {
        const response = await fetch(`/api/public/restaurant/${encodeURIComponent(workspaceKey)}/orders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customerName: customer.trim(),
            customerPhone: phone.trim(),
            tableNumber: table.trim(),
            orderChannel: 'Menu QR',
            paymentTiming: paymentTiming === 'Bayar di awal' ? 'Bayar di awal' : 'Bayar di kasir',
            specialNotes: specialNotes.trim(),
            items: cart.map((item) => ({ productId: item.id, quantity: item.quantity })),
          }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Pesanan tidak dapat dikirim ke kasir.');
        if (typeof result.order?.order_number !== 'string') throw new Error('Nomor pesanan dari server tidak valid.');
        setCart([]);
        setCustomer('');
        setPhone('');
        setSpecialNotes('');
        setPaymentTiming('Nanti di kasir');
          setMessage(`Pesanan ${result.order.order_number} berhasil dibuat. Waiter akan mengonfirmasi pesanan Anda sebelum diteruskan ke kasir.`);
      } catch (error) {
        setMessage(`Pesanan belum terkirim: ${error.message}`);
      } finally {
        setOrderSubmitting(false);
      }
      return;
    }
    try {
      const dateCode = getToday().replaceAll('-', '');
      const key = `ku:restaurant-orders:${workspaceKey || 'demo'}`;
      const savedOrders = JSON.parse(localStorage.getItem(key) || '[]');
      if (!Array.isArray(savedOrders) || savedOrders.some((order) => typeof order.receiptNumber !== 'string')) {
        throw new Error('Data pesanan tersimpan tidak valid.');
      }
      const prefix = `RNS-${dateCode}-`;
      const nextNumber = savedOrders.reduce((highest, order) => (
        order.receiptNumber.startsWith(prefix)
          ? Math.max(highest, Number(order.receiptNumber.slice(prefix.length)) || 0)
          : highest
      ), 0) + 1;
      const order = {
        receiptNumber: `${prefix}${`${nextNumber}`.padStart(4, '0')}`,
        customer: customer.trim(),
        whatsapp: phone,
        tableNumber: table.trim(),
        specialNotes: specialNotes.trim(),
        items: cart,
        total,
        paymentTiming,
        paymentStatus: 'BELUM LUNAS',
        orderStatus: 'MENUNGGU VALIDASI WAITER',
        status: 'awaiting_waiter',
        createdAt: new Date().toISOString(),
      };
      localStorage.setItem(key, JSON.stringify([order, ...savedOrders]));
      setCart([]);
      setMessage(`Pesanan ${order.receiptNumber} berhasil dibuat. Waiter akan mengonfirmasi pesanan Anda sebelum diteruskan ke kasir.`);
    } catch (error) {
      setMessage(`Pesanan tidak dapat disimpan di browser ini: ${error.message}`);
    }
  };

  const scrollToMenuCatalog = () => {
    document.getElementById('restaurant-public-products')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <main className="restaurant-public-menu">
      <header className="restaurant-public-header">
        {menuBusinessLogo
          ? <img className="restaurant-public-logo" src={menuBusinessLogo} alt={`${menuBusinessName} logo`} />
          : <span aria-hidden="true" className="restaurant-public-logo-fallback">{menuBusinessName.trim().charAt(0).toUpperCase() || 'M'}</span>}
        <span className="restaurant-public-brand-copy"><small>MENU DIGITAL</small><strong>{menuBusinessName}</strong></span>
        <span className="restaurant-public-header-note">Pesan langsung · Nikmati bersama</span>
      </header>
      <section className="restaurant-public-content">
        {activeStep === 'menu' ? (
          <section aria-label={`Selamat datang di ${menuBusinessName}`} className="restaurant-public-hero">
            <div className="restaurant-public-hero-copy">
              <span className="restaurant-public-eyebrow">HANGAT • SEGAR • DIBUAT DENGAN HATI</span>
              <h1>Temukan rasa istimewa di <em>{menuBusinessName}</em></h1>
              <p>Pilih hidangan favorit, atur pesananmu, dan kami siapkan dengan penuh rasa.</p>
              <button className="restaurant-public-hero-button" onClick={scrollToMenuCatalog} type="button">Jelajahi menu <span aria-hidden="true">↓</span></button>
              <div className="restaurant-public-hero-points"><span>✦ Bahan pilihan</span><span>✦ Pesan praktis</span></div>
            </div>
            {heroProduct?.imageUrl ? (
              <div className="restaurant-public-hero-photo">
                <img alt="" aria-hidden="true" src={getRestaurantMenuImage(heroProduct)} />
                <div className="restaurant-public-hero-caption">
                  <span>REKOMENDASI DARI KAMI</span>
                  <strong>{heroProduct.name}</strong>
                  <small>{rupiah(heroProduct.price)} / {heroProduct.unit}</small>
                </div>
              </div>
            ) : <div aria-hidden="true" className="restaurant-public-hero-art"><span>RASA PILIHAN</span><strong>Selamat<br />menikmati</strong></div>}
            <div aria-hidden="true" className="restaurant-public-hero-stamp">RASA<br />ISTIMEWA</div>
          </section>
        ) : (
          <div className="restaurant-public-order-intro">
            <span className="restaurant-public-eyebrow">PESANAN ANDA</span>
            <h1>Lengkapi pemesanan</h1>
            <p>Periksa pilihanmu, tambahkan catatan, lalu kirim ke kasir.</p>
          </div>
        )}
        {message && <div className="notice" role="status">{message}</div>}
        {menuError && <div className="notice" role="alert">{menuError}</div>}
        <nav aria-label="Halaman menu dan pemesanan" className="restaurant-public-steps">
          <button aria-current={activeStep === 'menu' ? 'step' : undefined} className={activeStep === 'menu' ? 'active' : ''} onClick={() => setActiveStep('menu')} type="button">1. Menu</button>
          <button aria-current={activeStep === 'order' ? 'step' : undefined} className={activeStep === 'order' ? 'active' : ''} onClick={() => setActiveStep('order')} type="button">2. Pemesanan{cartItemCount > 0 ? ` (${cartItemCount})` : ''}</button>
        </nav>
        {activeStep === 'menu' ? (
          <>
            <div className="restaurant-public-heading" id="restaurant-public-catalog-heading">
              <div><span className="restaurant-public-eyebrow">DARI DAPUR KAMI</span><h2>Jelajahi menu</h2><p>Hidangan pilihan untuk menemani harimu.</p></div>
              {cartItemCount > 0 && <button className="restaurant-public-cart-shortcut" onClick={() => setActiveStep('order')} type="button">Lihat pesanan <strong>{cartItemCount}</strong><span>· {rupiah(total)}</span></button>}
            </div>
            <div className="restaurant-public-menu-tools">
              <button aria-expanded={searchOpen} className="restaurant-public-search-toggle" onClick={() => {
                setSearchOpen((open) => !open);
                if (searchOpen) setSearchTerm('');
              }} type="button"><span aria-hidden="true">⌕</span>{searchOpen ? 'Tutup pencarian' : 'Cari menu'}</button>
              {searchOpen && <input aria-label="Cari menu" autoFocus onChange={(event) => setSearchTerm(event.target.value)} placeholder="Ketik nama menu..." type="search" value={searchTerm} />}
            </div>
            <div aria-label="Filter jenis menu" className="restaurant-menu-categories" role="group">
              <button aria-pressed={selectedCategory === 'all'} className={selectedCategory === 'all' ? 'active' : ''} onClick={() => setSelectedCategory('all')} type="button">Semua menu</button>
              {restaurantMenuCategories.map((category) => <button aria-pressed={selectedCategory === category} className={selectedCategory === category ? 'active' : ''} key={category} onClick={() => setSelectedCategory(category)} type="button">{category}</button>)}
              {menuItems.some((item) => !item.category) && <button aria-pressed={selectedCategory === 'uncategorized'} className={selectedCategory === 'uncategorized' ? 'active' : ''} onClick={() => setSelectedCategory('uncategorized')} type="button">Lainnya</button>}
            </div>
            <section aria-label="Daftar menu" className="restaurant-public-products" id="restaurant-public-products">
              {menuLoading && <p className="restaurant-public-empty">Memuat katalog menu…</p>}
              {!menuLoading && visibleMenuItems.map((item) => <article key={item.id}>
                <div className="restaurant-public-product-photo">
                  <img alt={item.name} src={getRestaurantMenuImage(item)} />
                  <div className="restaurant-public-product-badges">
                    {item.isBestSeller && <span className="best-seller">BEST SELLER</span>}
                    {item.isFavorite && <span className="favorite">FAVORIT</span>}
                  </div>
                </div>
                <div className="restaurant-public-product-info">
                  <small className="restaurant-public-product-category">{item.category || 'Menu pilihan'}</small>
                  <div className="restaurant-public-product-main">
                    <h2>{item.name}</h2>
                    <button aria-label={`Tambah ${item.name}`} onClick={() => addItem(item)} type="button"><span>Tambah</span><strong aria-hidden="true">＋</strong></button>
                  </div>
                  {item.description && <p className="restaurant-public-product-description">{item.description}</p>}
                  <p className="restaurant-public-product-price"><strong>{rupiah(item.price)}</strong><span> / {item.unit}</span></p>
                </div>
              </article>)}
              {!menuLoading && !menuError && !menuItems.length && <p className="restaurant-public-empty">Menu belum tersedia. Silakan hubungi usaha ini.</p>}
              {!menuLoading && menuItems.length > 0 && !visibleMenuItems.length && <p className="restaurant-public-empty">Menu tidak ditemukan. Ubah pencarian atau filter jenis.</p>}
            </section>
          </>
        ) : (
          <form aria-label="Pemesanan menu" className="restaurant-public-form" onSubmit={submitOrder}>
            <div className="restaurant-public-order-heading">
              <div><h2>Ringkasan pesanan</h2><p>{cartItemCount} item pilihanmu</p></div>
              <button className="restaurant-public-add-more" onClick={() => setActiveStep('menu')} type="button">＋ Tambah pesanan</button>
            </div>
            {!cart.length && <p className="restaurant-public-empty">Belum ada menu di pesanan. Pilih menu terlebih dahulu.</p>}
            {cart.map((item) => <div className="restaurant-public-cart-item" key={item.id}>
              <div className="restaurant-public-cart-info">
                <span>{item.name}</span>
                <div className="restaurant-public-cart-controls">
                  <button aria-label={`Kurangi ${item.name}`} onClick={() => adjustItemQuantity(item.id, -1)} type="button">−</button>
                  <output aria-label={`Jumlah ${item.name}`}>{item.quantity}</output>
                  <button aria-label={`Tambah jumlah ${item.name}`} onClick={() => adjustItemQuantity(item.id, 1)} type="button">+</button>
                  <button aria-label={`Hapus ${item.name} dari pesanan`} className="restaurant-public-cart-remove" onClick={() => removeItem(item.id)} type="button">Hapus</button>
                </div>
              </div>
              <strong>{rupiah(item.price * item.quantity)}</strong>
            </div>)}
            {!!cart.length && <>
              <label className="field"><span>Nama pemesan</span><input autoComplete="name" onChange={(event) => setCustomer(event.target.value)} required value={customer} /></label>
              <label className="field"><span>Nomor HP / WhatsApp</span><input autoComplete="tel" onChange={(event) => setPhone(event.target.value)} required type="tel" value={phone} /></label>
              <label className="field"><span>Catatan khusus (opsional)</span><textarea maxLength="500" onChange={(event) => setSpecialNotes(event.target.value)} placeholder="Contoh: tanpa bawang, level pedas sedang" rows="3" value={specialNotes} /></label>
              {tableNumber
                ? <p className="restaurant-qr-table">Nomor meja otomatis: <strong>{tableNumber}</strong></p>
                : <label className="field"><span>Nomor meja</span><input onChange={(event) => setTable(event.target.value)} required value={table} /></label>}
              <label className="field"><span>Waktu pembayaran</span><select onChange={(event) => setPaymentTiming(event.target.value)} value={paymentTiming}><option>Bayar di awal</option><option>Nanti di kasir</option></select></label>
              <div className="restaurant-public-total"><span>Total</span><strong>{rupiah(total)}</strong></div>
              <button aria-label="Pesan" className="button button-primary" disabled={!cart.length || orderSubmitting} type="submit">{orderSubmitting ? 'Menyimpan pesanan…' : 'Pesan'} <span>→</span></button>
              <small>Waiter akan memeriksa dan mengonfirmasi pesanan sebelum meneruskannya ke kasir.</small>
            </>}
          </form>
        )}
      </section>
    </main>
  );
}

const priceCatalogs = {
  laundry: [
    { id: 'wash-regular', name: 'Cuci komplit reguler', unit: 'kg', price: 7000 },
    { id: 'wash-express', name: 'Cuci komplit express', unit: 'kg', price: 12000 },
    { id: 'dry-clean', name: 'Cuci kering', unit: 'kg', price: 5000 },
    { id: 'ironing', name: 'Setrika saja', unit: 'kg', price: 5000 },
    { id: 'bed-cover', name: 'Bed cover', unit: 'pcs', price: 25000 },
    { id: 'blanket', name: 'Selimut', unit: 'pcs', price: 15000 },
  ],
  dealer_motor: [
    { id: 'beat-deluxe', name: 'Honda Beat Deluxe', unit: 'unit', price: 19800000 },
    { id: 'vario-160', name: 'Honda Vario 160', unit: 'unit', price: 28750000 },
    { id: 'scoopy', name: 'Honda Scoopy', unit: 'unit', price: 22400000 },
  ],
  dealer_vehicle: [
    { id: 'motor-unit', name: 'Sepeda motor', unit: 'unit', price: 25000000 },
    { id: 'car-unit', name: 'Mobil', unit: 'unit', price: 250000000 },
  ],
  retail: [
    { id: 'retail-product', name: 'Produk retail', unit: 'pcs', price: 25000 },
    { id: 'retail-bundle', name: 'Paket produk', unit: 'paket', price: 50000 },
  ],
  restaurant: [
    { id: 'food-menu', name: 'Nasi goreng spesial', category: 'Makanan', unit: 'porsi', price: 28000, imageUrl: '/menu/nasi-goreng.svg' },
    { id: 'drink-menu', name: 'Es teh manis', category: 'Minuman', unit: 'gelas', price: 8000, imageUrl: '/menu/es-teh.svg' },
    { id: 'snack-menu', name: 'Pisang goreng', category: 'Cemilan', unit: 'porsi', price: 15000, imageUrl: '/menu/pisang-goreng.svg' },
  ],
  services: [
    { id: 'service-basic', name: 'Jasa layanan', unit: 'layanan', price: 50000 },
  ],
  workshop: [
    { id: 'service-tuneup', name: 'Jasa servis ringan', unit: 'jasa', price: 75000 },
    { id: 'oil', name: 'Oli mesin', unit: 'pcs', price: 65000 },
  ],
  salon: [
    { id: 'haircut', name: 'Potong rambut', unit: 'layanan', price: 50000 },
    { id: 'haircare', name: 'Perawatan rambut', unit: 'layanan', price: 100000 },
  ],
  printing: [
    { id: 'print-a4', name: 'Cetak A4', unit: 'lembar', price: 1000 },
    { id: 'print-color', name: 'Cetak warna A4', unit: 'lembar', price: 2500 },
  ],
  distribution: [
    { id: 'wholesale-item', name: 'Produk grosir', unit: 'dus', price: 150000 },
    { id: 'wholesale-unit', name: 'Produk satuan', unit: 'pcs', price: 15000 },
  ],
};

function getRestaurantKitchenStage(order) {
  if (['queued', 'in_kitchen', 'ready'].includes(order.status)) return order.status;
  return {
    'DALAM ANTREAN DAPUR': 'queued',
    'DIPROSES DAPUR': 'in_kitchen',
    'SIAP DIANTAR': 'ready',
  }[order.orderStatus] || '';
}

const restaurantKitchenStages = [
  { status: 'queued', title: 'Dalam Antrean', action: 'Mulai memasak', nextStatus: 'in_kitchen' },
  { status: 'in_kitchen', title: 'Sedang Dimasak', action: 'Siap disajikan', nextStatus: 'ready' },
  { status: 'ready', title: 'Siap Disajikan', action: '' },
];

function formatRestaurantOrderDuration(createdAt, now) {
  const createdTime = Date.parse(createdAt);
  if (!Number.isFinite(createdTime)) return '--:--:--';
  const elapsedSeconds = Math.max(0, Math.floor((now - createdTime) / 1000));
  const hours = Math.floor(elapsedSeconds / 3600);
  const minutes = Math.floor((elapsedSeconds % 3600) / 60);
  const seconds = elapsedSeconds % 60;
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, '0')).join(':');
}

function getRestaurantMenuImage(item) {
  if (typeof item?.imageUrl === 'string' && item.imageUrl.startsWith('/')) return item.imageUrl;
  const name = String(item?.name || '').toLowerCase();
  if (name.includes('pisang') || name.includes('banana')) return '/menu/pisang-goreng.svg';
  if (name.includes('nasi') || name.includes('rice')) return '/menu/nasi-goreng.svg';
  if (/\b(teh|tea|kopi|coffee|jus|drink|minuman)\b/.test(name)) return '/menu/es-teh.svg';
  return '/menu/menu-default.svg';
}

const defaultPrinterSettings = Object.freeze({ connection: 'system', paperWidth: '80' });

function normalizePrinterSettings(settings) {
  return {
    connection: settings?.connection === 'bluetooth' ? 'bluetooth' : 'system',
    paperWidth: settings?.paperWidth === '58' ? '58' : '80',
  };
}

function escapeXml(value) {
  return String(value).replace(/[<>&'"]/g, (character) => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    "'": '&apos;',
    '"': '&quot;',
  })[character]);
}

function createBrandedRestaurantQrSvg(qrSvg, businessName, menuLabel, accentColor, businessType = 'restaurant') {
  const viewBoxMatch = qrSvg.match(/viewBox="0 0 (\d+) (\d+)"/);
  const qrContent = qrSvg.replace(/^\s*<svg\b[^>]*>/, '').replace(/<\/svg>\s*$/, '').trim();
  if (!viewBoxMatch || !qrContent) throw new Error('Format QR SVG tidak valid.');

  const plainName = String(businessName || 'Menu Digital').trim();
  const name = escapeXml(plainName);
  const fittedName = plainName.length > 22 ? 'textLength="750" lengthAdjust="spacingAndGlyphs"' : '';
  const initials = escapeXml(initialsFor(businessName));
  const palette = {
    restaurant: { primary: '#157354', paper: '#f5f2e9', ink: '#29382f', gold: '#c4a36a' },
  }[businessType] || { primary: '#157354', paper: '#f5f2e9', ink: '#29382f', gold: '#c4a36a' };
  const primary = /^#[\da-f]{6}$/i.test(accentColor) ? accentColor : palette.primary;
  const titleSize = plainName.length > 34 ? 29 : plainName.length > 22 ? 34 : 39;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1180" viewBox="0 0 900 1180">
    <defs>
      <linearGradient id="poster-paper" x1="0" x2="1" y1="0" y2="1">
        <stop offset="0" stop-color="${palette.paper}"/>
        <stop offset="1" stop-color="#fffdf8"/>
      </linearGradient>
      <filter id="poster-shadow" x="-10%" y="-10%" width="120%" height="130%">
        <feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#21352c" flood-opacity=".08"/>
      </filter>
    </defs>
    <rect width="900" height="1180" rx="40" fill="url(#poster-paper)"/>
    <rect x="20" y="20" width="860" height="1140" rx="34" fill="#fff" stroke="#e9e4d8" stroke-width="2"/>
    <path d="M54 20h792a34 34 0 0 1 34 34v12H20V54a34 34 0 0 1 34-34Z" fill="${primary}"/>
    <circle cx="450" cy="120" r="36" fill="${primary}" opacity=".1"/>
    <circle cx="450" cy="120" r="27" fill="#fff"/>
    <text x="450" y="129" text-anchor="middle" fill="${primary}" font-family="Arial, Helvetica, sans-serif" font-size="23" font-weight="700">${initials}</text>
    <text x="450" y="193" text-anchor="middle" fill="${palette.ink}" font-family="Arial, Helvetica, sans-serif" font-size="${titleSize}" font-weight="700" ${fittedName}>${name}</text>
    <path d="M405 215h90" stroke="${palette.gold}" stroke-linecap="round" stroke-width="3"/>
    <text x="450" y="246" text-anchor="middle" fill="${primary}" font-family="Arial, Helvetica, sans-serif" font-size="16" font-weight="700" letter-spacing="3">MENU DIGITAL</text>
    <rect x="112" y="278" width="676" height="676" rx="30" fill="#fff" stroke="#e9e4d8" stroke-width="2" filter="url(#poster-shadow)"/>
    <rect x="143" y="309" width="614" height="614" rx="20" fill="#fff"/>
    <svg x="165" y="331" width="570" height="570" viewBox="0 0 ${viewBoxMatch[1]} ${viewBoxMatch[2]}" shape-rendering="crispEdges">${qrContent}</svg>
    <rect x="310" y="984" width="280" height="52" rx="26" fill="${primary}" opacity=".1"/>
    <text x="450" y="1018" text-anchor="middle" fill="${primary}" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="700" letter-spacing="1">${escapeXml(menuLabel)}</text>
    <text x="450" y="1072" text-anchor="middle" fill="${palette.ink}" font-family="Arial, Helvetica, sans-serif" font-size="17">Arahkan kamera untuk melihat menu</text>
    <text x="450" y="1098" text-anchor="middle" fill="#7d877f" font-family="Arial, Helvetica, sans-serif" font-size="15">dan memesan langsung dari meja</text>
    <path d="M160 1120h580" stroke="#e9e4d8" stroke-width="2"/>
    <text x="450" y="1143" text-anchor="middle" fill="#8b948d" font-family="Arial, Helvetica, sans-serif" font-size="12">Dikelola dengan KelolaUsaha.store</text>
  </svg>`;
}

function restaurantQrSvgToJpeg(svg) {
  return new Promise((resolve, reject) => {
   const objectUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
   const image = new Image();
   const releaseUrl = () => URL.revokeObjectURL(objectUrl);
   image.onload = () => {
     try {
       const canvas = document.createElement('canvas');
       canvas.width = 1800;
       canvas.height = 2360;
       const context = canvas.getContext('2d');
       if (!context) throw new Error('Canvas tidak tersedia untuk membuat gambar JPG.');
       context.drawImage(image, 0, 0, canvas.width, canvas.height);
       const jpeg = canvas.toDataURL('image/jpeg', 0.94);
       if (!jpeg.startsWith('data:image/jpeg;base64,')) throw new Error('Gambar JPG QR tidak dapat dibuat.');
       resolve(jpeg);
     } catch (error) {
       reject(error);
     } finally {
       releaseUrl();
     }
   };
   image.onerror = () => {
     releaseUrl();
     reject(new Error('Desain QR tidak dapat dibuka untuk dibuat menjadi JPG.'));
   };
   image.src = objectUrl;
  });
}

async function restaurantQrJpegToPdf(jpeg) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const image = pdf.getImageProperties(jpeg);
  const scale = Math.min(pageWidth / image.width, pageHeight / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  pdf.addImage(jpeg, 'JPEG', (pageWidth - width) / 2, (pageHeight - height) / 2, width, height);
  const dataUrl = pdf.output('datauristring');
  if (!dataUrl.startsWith('data:application/pdf')) throw new Error('File PDF QR tidak dapat dibuat.');
  return dataUrl;
}

function normalizeWhatsAppNumber(value) {
  const digits = value.replace(/\D/g, '');
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

function dateTimeLocalInput(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

async function getApiError(response, fallback) {
  try {
    const body = await response.json();
    return body.message || fallback;
  } catch {
    return fallback;
  }
}

function AuthScreen({ mode, onModeChange, onBack, onAuthenticated }) {
  const [message, setMessage] = useState('');
  const [messageIsError, setMessageIsError] = useState(false);
  const [otpRequested, setOtpRequested] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [email, setEmail] = useState('');
  const [otpPayload, setOtpPayload] = useState(null);
  const [registrationPassword, setRegistrationPassword] = useState('');
  const [otpLogin, setOtpLogin] = useState(false);
  const [forgotPassword, setForgotPassword] = useState(false);
  const [resetOtpSent, setResetOtpSent] = useState(false);
  const isRegister = mode === 'register';
  const inviteToken = new URLSearchParams(window.location.search).get('invite') ?? '';
  const isEmployeeInvite = isRegister && Boolean(inviteToken);
  const isTenantWorkspace = isTenantWorkspaceHost();
  const [tenantBrand, setTenantBrand] = useState(null);
  const [tenantBrandError, setTenantBrandError] = useState('');
  const tenantSlugLabel = window.location.hostname.split('.')[0]
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
  const tenantBrandName = tenantBrand?.name || tenantSlugLabel || 'Workspace usaha';
  const brandName = isTenantWorkspace ? tenantBrandName : 'KELOLAUSAHA.STORE';
  const brandMark = isTenantWorkspace
    ? tenantBrand?.logoUrl
      ? <img className="auth-brand-mark" alt="" src={tenantBrand.logoUrl} />
      : <span className="auth-brand-mark auth-tenant-brand-mark">{initialsFor(tenantBrandName)}</span>
    : <img className="auth-brand-mark" alt="" src="/kelolausaha-mark.svg" />;
  const isTenantRegistration = isTenantWorkspace && isRegister;

  useEffect(() => {
    if (!isTenantWorkspace) return undefined;
    let cancelled = false;
    const loadTenantBrand = async () => {
      try {
        const response = await fetch('/api/public/workspace');
        if (!response.ok) throw new Error(await getApiError(response, 'Identitas workspace tidak dapat dimuat.'));
        const result = await response.json();
        if (!result.workspace?.name) throw new Error('Nama workspace dari server tidak valid.');
        if (!cancelled) setTenantBrand(result.workspace);
      } catch (error) {
        if (!cancelled) setTenantBrandError(error.message);
      }
    };
    loadTenantBrand();
    return () => {
      cancelled = true;
    };
  }, [isTenantWorkspace]);

  const sendOtp = async (event) => {
    event.preventDefault();
    setMessage('');
    setMessageIsError(false);
    setSubmitting(true);
    const formData = otpRequested ? null : new FormData(event.currentTarget.form ?? event.currentTarget);
    const emailAddress = formData?.get('email') || email;
    if (isRegister && formData) {
      const password = String(formData.get('password') || '');
      if (password !== String(formData.get('passwordConfirmation') || '')) {
        setMessage('Konfirmasi password tidak sama.');
        setMessageIsError(true);
        setSubmitting(false);
        return;
      }
      setRegistrationPassword(password);
    }
    const payload = otpRequested ? otpPayload : {
      email: emailAddress,
      ...(isRegister ? {
        name: formData.get('name'),
        phone: formData.get('phone'),
        ...(!isEmployeeInvite ? { registerAccount: true } : {}),
      } : {}),
      ...(isEmployeeInvite ? { inviteToken } : {}),
    };
    setEmail(emailAddress);
    setOtpPayload(payload);
    try {
      const response = await fetch('/api/auth/request-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        setMessage(await getApiError(response, 'Kode OTP tidak dapat dikirim. Silakan coba lagi.'));
        setMessageIsError(true);
        return;
      }
      setOtpRequested(true);
      setMessage('Kode OTP telah dikirim ke alamat email Anda.');
    } catch {
      setMessage('Layanan OTP tidak tersedia. Pastikan server aplikasi sudah terhubung.');
      setMessageIsError(true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleOtpSubmit = async (event) => {
    event.preventDefault();
    setMessage('');
    setMessageIsError(false);
    setSubmitting(true);
    const otp = new FormData(event.currentTarget).get('otp');
    try {
      const response = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          otp,
          inviteToken: inviteToken || undefined,
          ...(isRegister || isEmployeeInvite ? { password: registrationPassword } : {}),
        }),
      });
      if (!response.ok) {
        setMessage(await getApiError(response, 'Kode OTP salah atau sudah kedaluwarsa.'));
        setMessageIsError(true);
        return;
      }
      const result = await response.json();
      if (result.pendingApproval) {
        setMessage(result.message || 'Pendaftaran menunggu persetujuan Owner atau Super Admin.');
        setMessageIsError(false);
        setOtpRequested(false);
        setOtpPayload(null);
        return;
      }
      if (!result.user?.id || !result.user?.role) {
        setMessage('Respons autentikasi server tidak lengkap. Silakan hubungi administrator.');
        setMessageIsError(true);
        return;
      }
      setRegistrationPassword('');
      onAuthenticated(result, otpPayload);
    } catch {
      setMessage('Layanan verifikasi tidak tersedia. Silakan coba lagi.');
      setMessageIsError(true);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasswordLogin = async (event) => {
    event.preventDefault();
    setMessage('');
    setMessageIsError(false);
    setSubmitting(true);
    const formData = new FormData(event.currentTarget);
    const emailAddress = String(formData.get('email') || '').trim().toLowerCase();
    setEmail(emailAddress);
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: emailAddress,
          password: formData.get('password'),
        }),
      });
      if (!response.ok) {
        setMessage(await getApiError(response, 'Email atau password salah.'));
        setMessageIsError(true);
        return;
      }
      const result = await response.json();
      if (!result.user?.id || !result.user?.role) {
        throw new Error('Respons autentikasi server tidak lengkap.');
      }
      onAuthenticated(result);
    } catch (error) {
      setMessage(error.message || 'Layanan login tidak tersedia. Silakan coba lagi.');
      setMessageIsError(true);
    } finally {
      setSubmitting(false);
    }
  };

  const requestPasswordReset = async (event) => {
    event.preventDefault();
    setMessage('');
    setMessageIsError(false);
    setSubmitting(true);
    const form = event.currentTarget.form || event.currentTarget;
    const emailAddress = String(new FormData(form).get('email') || email).trim().toLowerCase();
    setEmail(emailAddress);
    try {
      const response = await fetch('/api/auth/request-password-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailAddress }),
      });
      if (!response.ok) {
        setMessage(await getApiError(response, 'Kode reset tidak dapat dikirim.'));
        setMessageIsError(true);
        return;
      }
      const result = await response.json();
      setResetOtpSent(true);
      setMessage(result.message || 'Jika email terdaftar, kode reset akan dikirim ke email tersebut.');
    } catch {
      setMessage('Layanan reset password tidak tersedia. Silakan coba lagi.');
      setMessageIsError(true);
    } finally {
      setSubmitting(false);
    }
  };

  const resetPassword = async (event) => {
    event.preventDefault();
    setMessage('');
    setMessageIsError(false);
    setSubmitting(true);
    const formData = new FormData(event.currentTarget);
    const password = String(formData.get('password') || '');
    if (password !== String(formData.get('passwordConfirmation') || '')) {
      setMessage('Konfirmasi password tidak sama.');
      setMessageIsError(true);
      setSubmitting(false);
      return;
    }
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          otp: formData.get('otp'),
          password,
        }),
      });
      if (!response.ok) {
        setMessage(await getApiError(response, 'Password tidak dapat diatur ulang.'));
        setMessageIsError(true);
        return;
      }
      const result = await response.json();
      setForgotPassword(false);
      setResetOtpSent(false);
      setOtpLogin(false);
      setMessage(result.message || 'Password berhasil diubah. Silakan masuk.');
    } catch {
      setMessage('Layanan reset password tidak tersedia. Silakan coba lagi.');
      setMessageIsError(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-orb auth-orb-one" />
      <div className="auth-orb auth-orb-two" />
      {!isTenantWorkspace && <a className="auth-back-link" href="#dashboard" onClick={(event) => {
        event.preventDefault();
        onBack();
      }}>← Kembali</a>}
      <section className="auth-layout">
        <div className="auth-showcase">
          <div className="auth-brand">{brandMark}<span>{brandName}</span></div>
          <div className="auth-showcase-content">
            <span className="auth-kicker"><span /> {isTenantWorkspace ? 'WORKSPACE USAHA' : 'WORKSPACE UNTUK USAHA'}</span>
            <h1>Semua urusan usaha,<br /><em>lebih mudah.</em></h1>
            <p>{isTenantWorkspace ? `Masuk ke ruang kerja ${tenantBrandName} untuk mengelola operasional dan tim usaha.` : 'Atur operasional usaha dan tim Anda dalam satu ruang kerja yang bisa disesuaikan dengan jenis bisnis.'}</p>
            <div className="auth-showcase-art" aria-hidden="true">
              <div className="art-ring art-ring-one" />
              <div className="art-ring art-ring-two" />
              <div className="art-sparkle sparkle-one">✳</div>
              <div className="art-sparkle sparkle-two">✦</div>
              <div className="art-card art-card-back"><span>PROGRESS PENJUALAN</span><strong>68%</strong><i><b /></i></div>
              <div className="art-card art-card-front"><span className="art-check">✓</span><span><strong>Workspace siap</strong><small>Operasional usaha lebih praktis</small></span></div>
              <div className="art-moto"><span>KU</span></div>
            </div>
          </div>
          <div className="auth-showcase-footer"><span>{isTenantWorkspace ? `Ruang kerja ${tenantBrandName}` : 'Satu ruang kerja untuk usaha Anda'}</span><span>{brandName}</span></div>
        </div>

        <div className="auth-form-side">
          <div className="auth-mobile-brand">{brandMark}<strong>{brandName}</strong></div>
          <div className="auth-form-wrap" key={`${mode}-${otpRequested}-${isEmployeeInvite}`}>
            <div className="auth-welcome-icon">{otpRequested || resetOtpSent ? '✉' : forgotPassword ? '⌑' : isRegister ? '✳' : '↗'}</div>
            <span className="auth-overline">{otpRequested || resetOtpSent ? 'VERIFIKASI EMAIL' : forgotPassword ? 'PEMULIHAN AKUN' : isRegister ? 'MULAI KELOLA USAHA' : 'SELAMAT DATANG KEMBALI'}</span>
            <h2>{otpRequested
              ? 'Cek email Anda'
              : forgotPassword
                ? resetOtpSent ? 'Buat password baru' : 'Lupa password?'
                : isTenantRegistration || isEmployeeInvite
                  ? 'Daftar sebagai karyawan'
                  : isRegister
                    ? 'Buat workspace usaha'
                    : isTenantWorkspace
                      ? `Masuk ke ${tenantBrandName}`
                      : 'Masuk ke akun'}</h2>
            <p className="auth-description">{otpRequested
              ? <>Masukkan kode OTP 6 digit yang dikirim ke <strong>{email}</strong>.</>
              : forgotPassword
                ? resetOtpSent
                  ? <>Masukkan kode OTP dari email <strong>{email}</strong> dan password baru.</>
                  : 'Masukkan email akun Anda. Kami akan mengirim kode untuk mengatur ulang password.'
                : isEmployeeInvite || isTenantRegistration
                  ? `Lengkapi data diri untuk bergabung ke workspace ${tenantBrandName}. Pendaftaran menunggu persetujuan Owner atau Super Admin.`
                  : isRegister
                    ? 'Verifikasi email dan buat password untuk akun baru Anda.'
                    : isTenantWorkspace
                      ? `Masuk ke akun workspace ${tenantBrandName} menggunakan email dan password.`
                      : 'Masuk menggunakan email dan password. Akun lama tetap bisa masuk dengan OTP.'}</p>
            {tenantBrandError && <div className="auth-message" role="status">{tenantBrandError}</div>}

            {!otpRequested && !forgotPassword && <div className="auth-tabs" aria-label="Masuk atau daftar">
              <a aria-current={!isRegister ? 'page' : undefined} className={!isRegister ? 'selected' : ''} href="#masuk" onClick={(event) => {
                event.preventDefault();
                setOtpLogin(false);
                setForgotPassword(false);
                setMessage('');
                onModeChange('login');
              }}>Masuk</a>
              <a aria-current={isRegister ? 'page' : undefined} className={isRegister ? 'selected' : ''} href="#daftar" onClick={(event) => {
                event.preventDefault();
                setOtpLogin(false);
                setForgotPassword(false);
                setMessage('');
                onModeChange('register');
              }}>Daftar</a>
              <span className={`auth-tab-indicator ${isRegister ? 'to-register' : ''}`} />
            </div>}

            {otpRequested ? (
              <form className="auth-form" onSubmit={handleOtpSubmit}>
                <label className="auth-field"><span>Kode OTP</span><input autoComplete="one-time-code" inputMode="numeric" maxLength="6" name="otp" pattern="[0-9]{6}" placeholder="Masukkan 6 digit kode" required /></label>
                {message && <div className={`auth-message ${messageIsError ? 'error' : ''}`} role={messageIsError ? 'alert' : 'status'}>{message}</div>}
                <button className="auth-submit" disabled={submitting} type="submit">{submitting ? 'Memverifikasi…' : 'Verifikasi email'} <span>→</span></button>
                <button className="otp-resend" disabled={submitting} onClick={sendOtp} type="button">Kirim ulang kode</button>
                <button className="otp-change-email" onClick={() => {
                  setOtpRequested(false);
                  setRegistrationPassword('');
                  setMessage('');
                }} type="button">← Ganti alamat email</button>
              </form>
            ) : forgotPassword && !resetOtpSent ? (
              <form className="auth-form" key="reset-email" onSubmit={requestPasswordReset}>
                <label className="auth-field"><span>Email</span><input autoComplete="email" defaultValue={email} name="email" onChange={(event) => setEmail(event.target.value)} placeholder="nama@email.com" required type="email" /></label>
                {message && <div className={`auth-message ${messageIsError ? 'error' : ''}`} role={messageIsError ? 'alert' : 'status'}>{message}</div>}
                <button className="auth-submit" disabled={submitting} type="submit">{submitting ? 'Mengirim…' : 'Kirim kode reset'} <span>→</span></button>
                <button className="otp-change-email" onClick={() => {
                  setForgotPassword(false);
                  setMessage('');
                }} type="button">← Kembali ke login</button>
              </form>
            ) : forgotPassword ? (
              <form className="auth-form" key="reset-password" onSubmit={resetPassword}>
                <label className="auth-field"><span>Kode OTP</span><input autoComplete="one-time-code" inputMode="numeric" maxLength="6" name="otp" pattern="[0-9]{6}" placeholder="Masukkan 6 digit kode" required /></label>
                <label className="auth-field"><span>Password baru (minimal 6 karakter, huruf dan angka)</span><input autoComplete="new-password" minLength={6} maxLength={128} name="password" pattern="(?=.*[A-Za-z])(?=.*[0-9]).{6,128}" required type="password" /></label>
                <label className="auth-field"><span>Ulangi password baru</span><input autoComplete="new-password" minLength={6} maxLength={128} name="passwordConfirmation" pattern="(?=.*[A-Za-z])(?=.*[0-9]).{6,128}" required type="password" /></label>
                {message && <div className={`auth-message ${messageIsError ? 'error' : ''}`} role={messageIsError ? 'alert' : 'status'}>{message}</div>}
                <button className="auth-submit" disabled={submitting} type="submit">{submitting ? 'Menyimpan…' : 'Simpan password baru'} <span>→</span></button>
                <button className="otp-resend" disabled={submitting} onClick={requestPasswordReset} type="button">Kirim ulang kode reset</button>
              </form>
            ) : isRegister ? (
              <form className="auth-form" onSubmit={sendOtp}>
                <label className="auth-field"><span>Nama lengkap</span><input autoComplete="name" name="name" placeholder="Contoh: Aditya Pratama" required /></label>
                <label className="auth-field"><span>Nomor HP</span><input autoComplete="tel" name="phone" placeholder="08xxxxxxxxxx" required type="tel" /></label>
                <label className="auth-field"><span>Email</span><input autoComplete="email" name="email" placeholder="nama@email.com" required type="email" /></label>
                <label className="auth-field"><span>Password (min. 6 karakter, huruf dan angka)</span><input autoComplete="new-password" maxLength={128} minLength={6} name="password" pattern="(?=.*[A-Za-z])(?=.*[0-9]).{6,128}" required type="password" /></label>
                <label className="auth-field"><span>Ulangi password</span><input autoComplete="new-password" maxLength={128} minLength={6} name="passwordConfirmation" pattern="(?=.*[A-Za-z])(?=.*[0-9]).{6,128}" required type="password" /></label>
                {message && <div className={`auth-message ${messageIsError ? 'error' : ''}`} role={messageIsError ? 'alert' : 'status'}>{message}</div>}
                <button className="auth-submit" disabled={submitting} type="submit">{submitting ? 'Mengirim…' : 'Kirim kode OTP'} <span>→</span></button>
              </form>
            ) : otpLogin ? (
              <form className="auth-form" onSubmit={sendOtp}>
                <label className="auth-field"><span>Email</span><input autoComplete="email" defaultValue={email} name="email" onChange={(event) => setEmail(event.target.value)} placeholder="nama@email.com" required type="email" /></label>
                {message && <div className={`auth-message ${messageIsError ? 'error' : ''}`} role={messageIsError ? 'alert' : 'status'}>{message}</div>}
                <button className="auth-submit" disabled={submitting} type="submit">{submitting ? 'Mengirim…' : 'Kirim kode OTP'} <span>→</span></button>
                <button className="otp-change-email" onClick={() => {
                  setOtpLogin(false);
                  setMessage('');
                }} type="button">← Masuk dengan password</button>
              </form>
            ) : (
              <form className="auth-form" onSubmit={handlePasswordLogin}>
                <label className="auth-field"><span>Email</span><input autoComplete="email" defaultValue={email} name="email" onChange={(event) => setEmail(event.target.value)} placeholder="nama@email.com" required type="email" /></label>
                <label className="auth-field"><span>Password</span><input autoComplete="current-password" maxLength={128} name="password" required type="password" /></label>
                {message && <div className={`auth-message ${messageIsError ? 'error' : ''}`} role={messageIsError ? 'alert' : 'status'}>{message}</div>}
                <button className="auth-submit" disabled={submitting} type="submit">{submitting ? 'Masuk…' : 'Masuk'} <span>→</span></button>
                <button className="otp-change-email" onClick={() => {
                  setForgotPassword(true);
                  setResetOtpSent(false);
                  setMessage('');
                }} type="button">Lupa password?</button>
                <button className="otp-resend" onClick={() => {
                  setOtpLogin(true);
                  setMessage('');
                }} type="button">Masuk dengan OTP</button>
              </form>
            )}

            <div className="auth-terms">{otpRequested || resetOtpSent || otpLogin || isRegister ? 'Kode OTP hanya dikirim melalui server email yang terhubung. Jangan bagikan kode ini kepada siapa pun.' : 'Password disimpan secara aman dan tidak dapat dilihat oleh administrator.'}</div>
            <div className="auth-secure-note"><span>✓</span> Akses aman untuk {isTenantWorkspace ? tenantBrandName : 'workspace usaha Anda'}</div>
            {isRegister && !inviteToken && isTenantWorkspace
              && <p className="auth-description">Pendaftaran melalui workspace ini akan menunggu persetujuan Owner atau Super Admin.</p>}
          </div>
        </div>
      </section>
    </main>
  );
}

function BusinessSetupScreen({ onComplete }) {
  const [businessType, setBusinessType] = useState('dealer_motor');
  const [selectedModules, setSelectedModules] = useState(
    businessTypes.dealer_motor.modules.map(([id]) => id),
  );
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [setupResult, setSetupResult] = useState(null);
  const [linkCopied, setLinkCopied] = useState(false);

  const updateBusinessType = (event) => {
    const nextType = event.target.value;
    setBusinessType(nextType);
    setSelectedModules(businessTypes[nextType].modules.map(([id]) => id));
  };

  const toggleModule = (moduleId) => {
    setSelectedModules((current) => current.includes(moduleId)
      ? current.filter((id) => id !== moduleId)
      : [...current, moduleId]);
  };

  const submitSetup = async (event) => {
    event.preventDefault();
    setMessage('');
    setSubmitting(true);
    const formData = new FormData(event.currentTarget);
    try {
      const response = await fetch('/api/auth/setup-business', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: formData.get('businessName'),
          businessAddress: formData.get('businessAddress'),
          businessType,
          modules: selectedModules,
        }),
      });
      if (!response.ok) {
        setMessage(await getApiError(response, 'Data usaha belum dapat disimpan.'));
        return;
      }
      const result = await response.json();
      if (!result.user?.id || !result.business?.id || !result.business?.workspaceUrl) {
        setMessage('Respons setup usaha dari server tidak lengkap. Silakan hubungi administrator.');
        return;
      }
      setSetupResult(result);
    } catch {
      setMessage('Setup usaha tidak dapat dihubungkan ke server. Silakan coba lagi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-orb auth-orb-one" />
      <div className="auth-orb auth-orb-two" />
      <section className="auth-layout">
        <div className="auth-showcase">
          <div className="auth-brand"><img className="auth-brand-mark" src="/kelolausaha-mark.svg" alt="" /><span>KELOLAUSAHA.STORE</span></div>
          <div className="auth-showcase-content">
            <span className="auth-kicker"><span /> EMAIL TERVERIFIKASI</span>
            <h1>Siapkan usaha,<br /><em>mulai bertumbuh.</em></h1>
            <p>Tentukan jenis usaha dan modul awal. Anda dapat menyesuaikan workspace kembali nanti.</p>
          </div>
          <div className="auth-showcase-footer"><span>Satu ruang kerja untuk usaha Anda</span><span>KELOLAUSAHA.STORE</span></div>
        </div>
        <div className="auth-form-side">
          <div className="auth-form-wrap">
            <div className="auth-welcome-icon">✳</div>
            {setupResult ? (
              <>
                <span className="auth-overline">WORKSPACE SIAP</span>
                <h2>{setupResult.business.name}</h2>
                <p className="auth-description">Alamat workspace dan tautan pendaftaran karyawan sudah dibuat otomatis.</p>
                <label className="auth-field"><span>Link workspace usaha</span><input aria-label="Link workspace usaha" readOnly value={setupResult.business.workspaceUrl} onFocus={(event) => event.target.select()} /></label>
                <p className="auth-description">Bagikan link ini kepada karyawan. Pendaftaran mereka akan menunggu persetujuan Owner atau Super Admin.</p>
                {message && <div className="auth-message error" role="alert">{message}</div>}
                <button className="auth-submit" onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(setupResult.business.workspaceUrl);
                    setLinkCopied(true);
                    setMessage('');
                  } catch {
                    setMessage('Link tidak dapat disalin otomatis. Pilih dan salin link di atas.');
                  }
                }} type="button">{linkCopied ? 'Link berhasil disalin' : 'Salin link workspace'}</button>
                <button className="auth-submit" onClick={() => onComplete(setupResult, { businessType, modules: selectedModules })} type="button">Buka workspace <span>→</span></button>
              </>
            ) : (
              <>
                <span className="auth-overline">LANGKAH TERAKHIR</span>
                <h2>Siapkan usaha Anda</h2>
                <p className="auth-description">Email berhasil diverifikasi. Lengkapi data usaha untuk membuat workspace demo satu bulan.</p>
                <form className="auth-form" onSubmit={submitSetup}>
                  <label className="auth-field"><span>Nama usaha</span><input autoComplete="organization" name="businessName" placeholder="Contoh: Dealer Motor Sejahtera" required /></label>
                  <label className="auth-field"><span>Alamat usaha</span><input autoComplete="street-address" name="businessAddress" placeholder="Jalan, kota, dan provinsi" required /></label>
                  <label className="auth-field"><span>Jenis usaha</span><select className="auth-select" name="businessType" onChange={updateBusinessType} value={businessType}>{Object.entries(businessTypes).map(([id, business]) => <option key={id} value={id}>{business.label}</option>)}</select></label>
                  <fieldset className="structure-picker">
                    <legend>Struktur workspace <small>Pilih modul yang dibutuhkan</small></legend>
                    <div className="structure-list">{businessTypes[businessType].modules.map(([id, label]) => <label className="structure-option" key={id}><input checked={selectedModules.includes(id)} onChange={() => toggleModule(id)} type="checkbox" /><span>{label}</span></label>)}</div>
                  </fieldset>
                  {message && <div className="auth-message error" role="alert">{message}</div>}
                  <button className="auth-submit" disabled={submitting} type="submit">{submitting ? 'Membuat workspace…' : 'Buat workspace usaha'} <span>→</span></button>
                </form>
                <div className="auth-secure-note"><span>✓</span> Demo satu bulan · Tanpa biaya di awal</div>
              </>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}

function App() {
  const [activeUserId, setActiveUserId] = useState('platform-owner-demo');
  const [activePage, setActivePage] = useState(() => pageFromHash() || 'Semua Usaha');
  const [stockMenuExpanded, setStockMenuExpanded] = useState(() => (
    stockSubmenuLabels.has(pageFromHash()) || pageFromHash() === 'Stok'
  ));
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [needsBusinessSetup, setNeedsBusinessSetup] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [billingData, setBillingData] = useState(null);
  const [platformData, setPlatformData] = useState(null);
  const [platformBranchLimits, setPlatformBranchLimits] = useState({});
  const [platformBranchLimitSaving, setPlatformBranchLimitSaving] = useState('');
  const [platformManualPlanSelections, setPlatformManualPlanSelections] = useState({});
  const [platformManualActivationSaving, setPlatformManualActivationSaving] = useState('');
  const [supportName, setSupportName] = useState('');
  const [supportEmail, setSupportEmail] = useState('');
  const [supportSubject, setSupportSubject] = useState('Bagaimana cara mendaftarkan usaha?');
  const [supportDraft, setSupportDraft] = useState('');
  const [supportTickets, setSupportTickets] = useState([]);
  const [supportUnreadTickets, setSupportUnreadTickets] = useState([]);
  const [supportActiveTicket, setSupportActiveTicket] = useState(null);
  const [supportMessages, setSupportMessages] = useState([]);
  const [supportStartNew, setSupportStartNew] = useState(false);
  const [supportOwnerTickets, setSupportOwnerTickets] = useState([]);
  const [supportOwnerTicket, setSupportOwnerTicket] = useState(null);
  const [supportOwnerMessages, setSupportOwnerMessages] = useState([]);
  const [supportOwnerReply, setSupportOwnerReply] = useState('');
  const [supportOwnerStatus, setSupportOwnerStatus] = useState('waiting_user');
  const [supportContactEmail, setSupportContactEmail] = useState('');
  const [supportRealtimeConnected, setSupportRealtimeConnected] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportError, setSupportError] = useState('');
  const [supportNotice, setSupportNotice] = useState('');
  const [billingError, setBillingError] = useState('');
  const [sessionMessage, setSessionMessage] = useState('');
  const [selectedPlan, setSelectedPlan] = useState('year_1');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [themeSettings, setThemeSettings] = useState(defaultThemeSettings);
  const [themeDraft, setThemeDraft] = useState(defaultDashboardThemeSettings);
  const [previousDashboardTheme, setPreviousDashboardTheme] = useState(null);
  const [dashboardThemeHistory, setDashboardThemeHistory] = useState([]);
  const [themeDraftDirty, setThemeDraftDirty] = useState(false);
  const [themeNotice, setThemeNotice] = useState('');
  const [themeError, setThemeError] = useState('');
  const [themeSaving, setThemeSaving] = useState(false);
  const themeLoadedRef = useRef(false);
  const themeLoadedUserRef = useRef('');
  const themeDraftDirtyRef = useRef(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [systemDarkMode, setSystemDarkMode] = useState(() => (
    typeof window !== 'undefined'
      && window.matchMedia
      && window.matchMedia('(prefers-color-scheme: dark)').matches
  ));
  const [workspaceMenuOpen, setWorkspaceMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [accountProfileOpen, setAccountProfileOpen] = useState(false);
  const [profilePasswordBusy, setProfilePasswordBusy] = useState(false);
  const [profilePasswordMessage, setProfilePasswordMessage] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [businessProfile, setBusinessProfile] = useState({
    name: '', address: '', phone: '', logoUrl: '', qrisUrl: '', spkBannerUrl: '',
  });
  const [businessProfileLoading, setBusinessProfileLoading] = useState(false);
  const [businessProfileSaving, setBusinessProfileSaving] = useState(false);
  const [businessProfileUploading, setBusinessProfileUploading] = useState(false);
  const [businessProfileError, setBusinessProfileError] = useState('');
  const [businessProfileNotice, setBusinessProfileNotice] = useState('');
  const [businessType, setBusinessType] = useState('dealer_motor');
  const [workspaceModules, setWorkspaceModules] = useState(
    businessTypes.dealer_motor.modules.map(([id]) => id),
  );
  const [workspaceModuleDraft, setWorkspaceModuleDraft] = useState(
    businessTypes.dealer_motor.modules.map(([id]) => id),
  );
  const [workspaceModulesSaving, setWorkspaceModulesSaving] = useState(false);
  const [authView, setAuthView] = useState(() => (
    new URLSearchParams(window.location.search).has('invite')
      ? 'register'
      : isTenantWorkspaceHost() ? 'login' : null
  ));
  const [spks, setSpks] = useState(initialSpks);
  const [pendingWaybillApprovalCount, setPendingWaybillApprovalCount] = useState(0);
  const [dealerSalespeople, setDealerSalespeople] = useState([]);
  const [businessCustomers, setBusinessCustomers] = useState([]);
  const [users, setUsers] = useState(initialUsers);
  const [workspaceName, setWorkspaceName] = useState('KelolaUsaha.store');
  const [workspaceUrl, setWorkspaceUrl] = useState('');
  const [workspaceSlug, setWorkspaceSlug] = useState('');
  const [accessDraft, setAccessDraft] = useState(null);
  const [accessSaving, setAccessSaving] = useState(false);
  const [inviteRole, setInviteRole] = useState('SUPER ADMIN');
  const [industryRole, setIndustryRole] = useState('');
  const [inviteBranchId, setInviteBranchId] = useState('');
  const [inviteUrl, setInviteUrl] = useState('');
  const [inviting, setInviting] = useState(false);
  const [newUserDraft, setNewUserDraft] = useState({
    name: '',
    email: '',
    phone: '',
    role: 'ADMIN',
    branchId: '',
    password: '',
  });
  const [newUserSaving, setNewUserSaving] = useState(false);
  const [memberDecisionBusy, setMemberDecisionBusy] = useState('');
  const [priceItems, setPriceItems] = useState(priceCatalogs.dealer_motor);
  const [priceDraft, setPriceDraft] = useState({
    name: '',
    unit: '',
    category: restaurantMenuCategories[0],
    description: '',
    isFavorite: false,
    isBestSeller: false,
    price: '',
    stock: '0',
    minimumStock: '0',
    stockTracked: false,
    imageFile: null,
    imagePreview: '',
  });
  const [priceSaving, setPriceSaving] = useState(false);
  const [priceCategorySavingId, setPriceCategorySavingId] = useState('');
  const [priceBadgesSavingId, setPriceBadgesSavingId] = useState('');
  const [priceDescriptionDrafts, setPriceDescriptionDrafts] = useState({});
  const [priceDescriptionSavingId, setPriceDescriptionSavingId] = useState('');
  const [cart, setCart] = useState([]);
  const [restaurantInputStep, setRestaurantInputStep] = useState('menu');
  const [restaurantInputSearchOpen, setRestaurantInputSearchOpen] = useState(false);
  const [restaurantInputSearchTerm, setRestaurantInputSearchTerm] = useState('');
  const [restaurantInputMenuCategory, setRestaurantInputMenuCategory] = useState('all');
  const [selectedLaundryPackageId, setSelectedLaundryPackageId] = useState('');
  const [laundryPackageQuantity, setLaundryPackageQuantity] = useState('1');
  const [laundryWeightKg, setLaundryWeightKg] = useState('');
  const [laundryClothingItems, setLaundryClothingItems] = useState([{ name: '', quantity: '1' }]);
  const [laundryDueDate, setLaundryDueDate] = useState(() => getDateAfterDays(1));
  const [laundryPaymentTiming, setLaundryPaymentTiming] = useState('immediate');
  const [laundryCheckoutPending, setLaundryCheckoutPending] = useState(false);
  const [laundryOrders, setLaundryOrders] = useState([]);
  const [laundryOrderBusyId, setLaundryOrderBusyId] = useState('');
  const [laundryOrderSaving, setLaundryOrderSaving] = useState(false);
  const [posCustomer, setPosCustomer] = useState('');
  const [posWhatsApp, setPosWhatsApp] = useState('');
  const [posTableNumber, setPosTableNumber] = useState('');
  const [posPaymentMethod, setPosPaymentMethod] = useState('Tunai');
  const [posAmountPaid, setPosAmountPaid] = useState('');
  const [posTransactions, setPosTransactions] = useState([]);
  const [printingReceipt, setPrintingReceipt] = useState('');
  const [motorReceipts, setMotorReceipts] = useState([]);
  const [printingMotorReceipt, setPrintingMotorReceipt] = useState('');
  const [printingSpk, setPrintingSpk] = useState('');
  const [printingWaybill, setPrintingWaybill] = useState('');
  const [waybillFocusSpkId, setWaybillFocusSpkId] = useState('');
  const [deliveryScheduleDrafts, setDeliveryScheduleDrafts] = useState({});
  const [scheduleSavingId, setScheduleSavingId] = useState('');
  const [restaurantOrders, setRestaurantOrders] = useState([]);
  const [restaurantOrderBusyId, setRestaurantOrderBusyId] = useState('');
  const [restaurantOrdersLastUpdated, setRestaurantOrdersLastUpdated] = useState(null);
  const [orderNotificationSettings, setOrderNotificationSettings] = useState({
    orderNotificationsEnabled: true,
    desktopPushEnabled: false,
    soundEnabled: true,
  });
  const [orderNotificationPushAvailable, setOrderNotificationPushAvailable] = useState(false);
  const [orderNotificationPublicKey, setOrderNotificationPublicKey] = useState('');
  const [orderNotificationSettingsLoading, setOrderNotificationSettingsLoading] = useState(false);
  const [orderNotificationSettingsSaving, setOrderNotificationSettingsSaving] = useState(false);
  const [orderNotificationSettingsError, setOrderNotificationSettingsError] = useState('');
  const [orderNotificationSettingsNotice, setOrderNotificationSettingsNotice] = useState('');
  const [restaurantKitchenNow, setRestaurantKitchenNow] = useState(() => Date.now());
  const [restaurantOrderWorkspaceKey, setRestaurantOrderWorkspaceKey] = useState('KelolaUsaha.store');
  const [printerSettings, setPrinterSettings] = useState(defaultPrinterSettings);
  const [printerSetupError, setPrinterSetupError] = useState('');
  const [printerSetupNotice, setPrinterSetupNotice] = useState('');
  const [restaurantQrCodes, setRestaurantQrCodes] = useState([]);
  const [restaurantQrMode, setRestaurantQrMode] = useState('general');
  const [restaurantQrTableCount, setRestaurantQrTableCount] = useState('10');
  const [restaurantQrBusy, setRestaurantQrBusy] = useState(false);
  const [restaurantQrDownloadBusy, setRestaurantQrDownloadBusy] = useState('');
  const [orderPaymentTiming, setOrderPaymentTiming] = useState('Nanti di kasir');
  const [orderSpecialNotes, setOrderSpecialNotes] = useState('');
  const [countdownNow, setCountdownNow] = useState(Date.now());
  const [financeEntries, setFinanceEntries] = useState([]);
  const [workspaceBranches, setWorkspaceBranches] = useState([]);
  const [dealerMotorUnits, setDealerMotorUnits] = useState(previewDealerMotorUnits);
  const [dealerMotorIntakes, setDealerMotorIntakes] = useState([]);
  const [dealerMotorStockLoading, setDealerMotorStockLoading] = useState(false);
  const [dealerMotorStockError, setDealerMotorStockError] = useState('');
  const [dealerMotorWorkflowSettings, setDealerMotorWorkflowSettings] = useState(null);
  const [dealerMotorWorkflowSettingsLoading, setDealerMotorWorkflowSettingsLoading] = useState(false);
  const [dealerMotorWorkflowSettingsSaving, setDealerMotorWorkflowSettingsSaving] = useState(false);
  const [spkVerifierDraft, setSpkVerifierDraft] = useState('');
  const [dealerMotorMovements, setDealerMotorMovements] = useState([]);
  const [dealerMotorCatalog, setDealerMotorCatalog] = useState([]);
  const [dealerMotorCatalogLoading, setDealerMotorCatalogLoading] = useState(false);
  const [dealerMotorCatalogError, setDealerMotorCatalogError] = useState('');
  const [spkStockAssignmentDrafts, setSpkStockAssignmentDrafts] = useState({});
  const [spkStockAssignmentSavingId, setSpkStockAssignmentSavingId] = useState('');
  const [spkStockAssignmentError, setSpkStockAssignmentError] = useState({});
  const [indentPoDateDrafts, setIndentPoDateDrafts] = useState({});
  const [indentPoDateSavingId, setIndentPoDateSavingId] = useState('');
  const [indentPoDateErrors, setIndentPoDateErrors] = useState({});
  const [financeBranchId, setFinanceBranchId] = useState('');
  const [financeDraft, setFinanceDraft] = useState({
    type: 'income',
    category: '',
    description: '',
    amount: '',
    entryDate: getToday(),
  });
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState({
    date: '',
    deliveryOrderStatus: '',
    unit: '',
    sales: '',
    salesUserId: '',
    stockSelection: '',
    motorKey: '',
    customer: '',
    whatsapp: '',
    address: '',
    motor: '',
    type: '',
    color: '',
    frameNumber: '',
    engineNumber: '',
    year: '',
    occupation: '',
    socialMedia: '',
    email: '',
    unitId: '',
    stockIntakeId: '',
    stnkName: '',
    otr: '',
    purchaseType: '',
    dpPricelist: '',
    tenor: '',
    installment: '',
    promo: '',
    orderSource: '',
    discount: '',
    mediatorName: '',
    mediatorFee: '',
    depositPaid: '',
    bookingFee: '',
    paymentMethod: '',
    shippingMethod: '',
    ownershipCount: '',
    notes: '',
    ktpFile: null,
    kkFile: null,
    poLeasingFile: null,
    paymentProofFile: null,
    mediatorKtpFile: null,
    shareLocation: '',
  });

  const counts = useMemo(() => ({
    total: spks.length,
    submitted: spks.filter((item) => item.status === 'SUBMITTED').length,
    approval: spks.filter((item) => item.status === 'APPROVAL SVP').length,
    complete: spks.filter((item) => item.status === 'SELESAI').length,
  }), [spks]);
  const cartTotal = cart.reduce((total, item) => total + item.price * item.quantity, 0);
  const restaurantInputItemCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const restaurantInputMenuItems = priceItems.filter((item) => (
    (restaurantInputMenuCategory === 'all'
      || (restaurantInputMenuCategory === 'uncategorized' ? !item.category : item.category === restaurantInputMenuCategory))
    && item.name.toLowerCase().includes(restaurantInputSearchTerm.trim().toLowerCase())
  ));
  const amountPaid = Number(posAmountPaid) || 0;
  const changeDue = Math.max(0, amountPaid - cartTotal);
  const unreadBillingNotifications = billingData?.notifications?.filter((item) => !item.read_at) ?? [];
  const isServerBackedRestaurantWorkspace = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
    .test(restaurantOrderWorkspaceKey);
  const unreadSupportMessageCount = supportUnreadTickets.reduce(
    (total, ticket) => total + (Number(ticket.unread_owner_count) || 0),
    0,
  );
  const financeSummary = financeEntries.reduce((summary, entry) => {
    summary[entry.type] += Number(entry.amount);
    return summary;
  }, { income: 0, expense: 0 });
  financeSummary.profit = financeSummary.income - financeSummary.expense;

  const updateForm = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };
  const updateSpkDeliveryOrderStatus = (event) => {
    const { value } = event.target;
    setForm((current) => ({
      ...current,
      deliveryOrderStatus: value,
      motorKey: '',
      motor: '',
      type: '',
      color: '',
      frameNumber: '',
      engineNumber: '',
      year: '',
      otr: '',
      stockSelection: '',
      unitId: '',
      stockIntakeId: '',
    }));
  };

  const openPage = (page) => {
    if (page === 'Input Pesanan') {
      setRestaurantInputStep('menu');
      setRestaurantInputSearchOpen(false);
      setRestaurantInputSearchTerm('');
      setRestaurantInputMenuCategory('all');
    }
    setActivePage(page);
    if (stockSubmenuLabels.has(page) || page === 'Stok') setStockMenuExpanded(true);
    setWorkspaceMenuOpen(false);
    setNotice('');
    setSupportError('');
    const nextHash = `#/${encodeURIComponent(page)}`;
    if (window.location.hash !== nextHash) {
      window.history.pushState(null, '', `${window.location.pathname}${window.location.search}${nextHash}`);
    }
  };

  const printerSettingsStorageKey = `ku:printer-setup:${restaurantOrderWorkspaceKey}`;
  const updatePrinterSettings = (changes) => {
    const updatedSettings = normalizePrinterSettings({ ...printerSettings, ...changes });
    try {
      window.localStorage.setItem(printerSettingsStorageKey, JSON.stringify(updatedSettings));
      setPrinterSettings(updatedSettings);
      setPrinterSetupError('');
      setPrinterSetupNotice('Pengaturan printer tersimpan di perangkat ini untuk usaha ini.');
    } catch (error) {
      setPrinterSetupNotice('');
      setPrinterSetupError(`Pengaturan printer tidak dapat disimpan: ${error.message}`);
    }
  };

  useEffect(() => {
    setPrinterSetupError('');
    setPrinterSetupNotice('');
    try {
      const savedSettings = window.localStorage.getItem(printerSettingsStorageKey);
      if (!savedSettings) {
        setPrinterSettings(defaultPrinterSettings);
        return;
      }
      const parsedSettings = JSON.parse(savedSettings);
      if (!parsedSettings || typeof parsedSettings !== 'object' || Array.isArray(parsedSettings)) {
        throw new Error('Format pengaturan tidak valid.');
      }
      setPrinterSettings(normalizePrinterSettings(parsedSettings));
    } catch (error) {
      setPrinterSettings(defaultPrinterSettings);
      setPrinterSetupError(`Pengaturan printer tidak dapat dimuat: ${error.message}`);
    }
  }, [printerSettingsStorageKey]);

  useEffect(() => {
    const syncPageFromUrl = () => {
      const page = pageFromHash();
      if (page) {
        setActivePage(page);
        if (stockSubmenuLabels.has(page) || page === 'Stok') setStockMenuExpanded(true);
        setNotice('');
      }
    };
    window.addEventListener('popstate', syncPageFromUrl);
    window.addEventListener('hashchange', syncPageFromUrl);
    return () => {
      window.removeEventListener('popstate', syncPageFromUrl);
      window.removeEventListener('hashchange', syncPageFromUrl);
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!media) return undefined;
    const updateSystemTheme = (event) => setSystemDarkMode(event.matches);
    setSystemDarkMode(media.matches);
    media.addEventListener?.('change', updateSystemTheme);
    return () => media.removeEventListener?.('change', updateSystemTheme);
  }, []);

  const createSupportTicket = async (event) => {
    event.preventDefault();
    setSupportBusy(true);
    setSupportError('');
    try {
      const response = await fetch('/api/support/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: supportName, email: supportEmail, subject: supportSubject, message: supportDraft }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Pesan bantuan tidak dapat dikirim.');
      setSupportName(supportName);
      setSupportDraft('');
      setSupportStartNew(false);
      await loadSupportTickets(supportEmail);
      setSupportActiveTicket(result.ticket);
      await loadSupportConversation(result.ticket.id, supportEmail);
      setSupportNotice('Pesan berhasil dikirim ke tim KelolaUsaha.store.');
    } catch (error) {
      setSupportError(error.message);
    } finally {
      setSupportBusy(false);
    }
  };

  const loadSupportTickets = async (email) => {
    if (!email) return;
    const response = await fetch(`/api/support/tickets?email=${encodeURIComponent(email)}`);
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Percakapan bantuan tidak dapat dimuat.');
    setSupportTickets(result.tickets);
  };

  const markSupportTicketRead = async (ticketId, email) => {
    if (!isAuthenticated) return;
    const response = await fetch(`/api/support/tickets/${ticketId}/read`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Notifikasi bantuan tidak dapat diperbarui.');
    setSupportUnreadTickets((current) => current.filter((ticket) => ticket.id !== ticketId));
  };

  const loadSupportConversation = async (ticketId, email) => {
    const response = await fetch(`/api/support/tickets/${ticketId}?email=${encodeURIComponent(email)}`);
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Percakapan tidak dapat dimuat.');
    setSupportActiveTicket(result.ticket);
    setSupportMessages(result.messages);
    await markSupportTicketRead(ticketId, email);
  };

  const sendSupportMessage = async (event) => {
    event.preventDefault();
    if (!supportActiveTicket?.id) return;
    setSupportBusy(true);
    setSupportError('');
    try {
      const response = await fetch(`/api/support/tickets/${supportActiveTicket.id}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: supportEmail, message: supportDraft }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Pesan tidak dapat dikirim.');
      setSupportDraft('');
      await loadSupportConversation(supportActiveTicket.id, supportEmail);
    } catch (error) {
      setSupportError(error.message);
    } finally {
      setSupportBusy(false);
    }
  };

  const loadOwnerSupportTickets = async () => {
    const response = await fetch('/api/platform/support/tickets');
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Daftar bantuan tidak dapat dimuat.');
    setSupportOwnerTickets(result.tickets);
  };

  const openOwnerSupportTicket = async (ticketId) => {
    const response = await fetch(`/api/platform/support/tickets/${ticketId}`);
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Percakapan tidak dapat dimuat.');
    setSupportOwnerTicket(result.ticket);
    setSupportOwnerMessages(result.messages);
    setSupportOwnerStatus(result.ticket.status === 'new' ? 'processing' : result.ticket.status);
  };

  const replyOwnerSupportTicket = async (event) => {
    event.preventDefault();
    if (!supportOwnerTicket?.id) return;
    setSupportBusy(true);
    setSupportError('');
    try {
      const response = await fetch(`/api/platform/support/tickets/${supportOwnerTicket.id}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: supportOwnerReply, status: supportOwnerStatus }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Balasan tidak dapat dikirim.');
      setSupportOwnerReply('');
      await openOwnerSupportTicket(supportOwnerTicket.id);
      await loadOwnerSupportTickets();
      setSupportNotice('Balasan berhasil dikirim dan disimpan ke percakapan.');
    } catch (error) {
      setSupportError(error.message);
    } finally {
      setSupportBusy(false);
    }
  };

  const persistRestaurantOrders = (nextOrders) => {
    try {
      localStorage.setItem(`ku:restaurant-orders:${restaurantOrderWorkspaceKey}`, JSON.stringify(nextOrders));
      setRestaurantOrders(nextOrders);
      return true;
    } catch (error) {
      setNotice(`Pesanan tidak dapat disimpan di browser ini: ${error.message}`);
      return false;
    }
  };

  useEffect(() => {
    const key = `ku:restaurant-orders:${restaurantOrderWorkspaceKey}`;
    const syncOrders = (event) => {
      if (event.key !== key) return;
      try {
        const nextOrders = JSON.parse(event.newValue || '[]');
        if (!Array.isArray(nextOrders)) throw new Error('Format data pesanan tidak valid.');
        setRestaurantOrders(nextOrders);
      } catch (error) {
        setNotice(`Pesanan tidak dapat dibaca: ${error.message}`);
      }
    };
    window.addEventListener('storage', syncOrders);
    return () => window.removeEventListener('storage', syncOrders);
  }, [restaurantOrderWorkspaceKey]);

  useEffect(() => {
    const clearPrintingReceipt = () => {
      setPrintingReceipt('');
      setPrintingMotorReceipt('');
      setPrintingSpk('');
      setPrintingWaybill('');
    };
    window.addEventListener('afterprint', clearPrintingReceipt);
    return () => window.removeEventListener('afterprint', clearPrintingReceipt);
  }, []);

  useEffect(() => {
    const key = `ku:restaurant-qr-codes:${restaurantOrderWorkspaceKey}`;
    try {
      const savedCodes = JSON.parse(localStorage.getItem(key) || '[]');
      if (!Array.isArray(savedCodes)) throw new Error('Format QR menu tidak valid.');
      const validCodes = savedCodes.filter((code) => (
        code
        && typeof code.url === 'string'
        && typeof code.dataUrl === 'string'
        && (code.tableNumber === null || (typeof code.tableNumber === 'string' && /^\d{2}$/.test(code.tableNumber)))
      ));
      setRestaurantQrCodes(validCodes);
    } catch (error) {
      setRestaurantQrCodes([]);
      setNotice(`QR menu tidak dapat dimuat: ${error.message}`);
    }
  }, [restaurantOrderWorkspaceKey]);

  const generateRestaurantQrCodes = async (event) => {
    event.preventDefault();
    const tableCount = Number(restaurantQrTableCount);
    if (restaurantQrMode === 'tables' && (!Number.isInteger(tableCount) || tableCount < 1 || tableCount > 100)) {
      setNotice('Jumlah QR meja harus antara 1 dan 100.');
      return;
    }
    setRestaurantQrBusy(true);
    setNotice('');
    try {
      const baseUrl = new URL(window.location.href);
      baseUrl.pathname = '/';
      baseUrl.search = '';
      baseUrl.hash = '';
      baseUrl.searchParams.set('menu', 'restaurant');
      baseUrl.searchParams.set('workspace', restaurantOrderWorkspaceKey);
      const tableNumbers = restaurantQrMode === 'tables'
        ? Array.from({ length: tableCount }, (_, index) => `${index + 1}`.padStart(2, '0'))
        : [null];
      const codes = await Promise.all(tableNumbers.map(async (tableNumber) => {
        const url = new URL(baseUrl);
        if (tableNumber) url.searchParams.set('table', tableNumber);
        const svg = await QRCode.toString(url.toString(), {
          type: 'svg',
          width: 280,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: { dark: '#263244', light: '#ffffff' },
        });
        const brandedSvg = createBrandedRestaurantQrSvg(
          svg,
          workspaceName,
          tableNumber ? `MEJA ${tableNumber}` : 'MENU UMUM',
          activeReceiptAccent.color,
          businessType,
        );
        return {
          tableNumber,
          url: url.toString(),
          dataUrl: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(brandedSvg)}`,
          brandedSvg,
        };
      }));
      setRestaurantQrCodes(codes);
      try {
        localStorage.setItem(
          `ku:restaurant-qr-codes:${restaurantOrderWorkspaceKey}`,
          JSON.stringify(codes.map(({ tableNumber, url, dataUrl }) => ({ tableNumber, url, dataUrl }))),
        );
      } catch (error) {
        setNotice(`${codes.length} QR menu dibuat, tetapi tidak dapat disimpan: ${error.message}`);
        return;
      }
      setNotice(`${codes.length} QR menu berhasil dibuat dan siap diunduh.`);
    } catch (error) {
      setNotice(`QR menu tidak dapat dibuat: ${error.message}`);
    } finally {
      setRestaurantQrBusy(false);
    }
  };

  const downloadRestaurantQrCode = async (code, format) => {
    const identity = code.tableNumber ? `meja ${code.tableNumber}` : 'menu umum';
    const filename = `menu-digital-${code.tableNumber ? `meja-${code.tableNumber}` : 'umum'}`;
    setRestaurantQrDownloadBusy(`${code.tableNumber || 'umum'}-${format}`);
    setNotice('');
    try {
      const jpeg = await restaurantQrSvgToJpeg(code.brandedSvg);
      const dataUrl = format === 'jpg' ? jpeg : await restaurantQrJpegToPdf(jpeg);
      const download = document.createElement('a');
      download.href = dataUrl;
      download.download = `${filename}.${format}`;
      document.body.appendChild(download);
      download.click();
      download.remove();
      setNotice(`QR ${identity} berhasil diunduh sebagai ${format.toUpperCase()}.`);
    } catch (error) {
      setNotice(`QR ${identity} gagal diunduh: ${error.message}`);
    } finally {
      setRestaurantQrDownloadBusy('');
    }
  };

  const addToCart = (priceItem, quantity = 1) => {
    if (!Number.isFinite(Number(quantity)) || Number(quantity) <= 0) return;
    setCart((current) => {
      const existing = current.find((item) => item.id === priceItem.id);
      return existing
        ? current.map((item) => item.id === priceItem.id
          ? { ...item, quantity: item.quantity + Number(quantity) }
          : item)
        : [...current, { ...priceItem, quantity: Number(quantity) }];
    });
  };

  const addRestaurantMenuItem = (item) => {
    addToCart(item);
    setRestaurantInputStep('order');
  };

  const updateCartQuantity = (itemId, quantity) => {
    setCart((current) => quantity <= 0
      ? current.filter((item) => item.id !== itemId)
      : current.map((item) => item.id === itemId ? { ...item, quantity } : item));
  };

  const addSelectedLaundryPackage = () => {
    const selectedPackage = priceItems.find((item) => item.id === selectedLaundryPackageId)
      || priceItems[0];
    const quantity = selectedPackage?.unit === 'kg'
      ? Number(laundryWeightKg)
      : Number(laundryPackageQuantity);
    if (!selectedPackage || !Number.isFinite(quantity) || quantity <= 0) {
      setNotice(selectedPackage?.unit === 'kg'
        ? 'Isi berat timbangan terlebih dahulu.'
        : 'Pilih paket laundry dan isi jumlah yang valid.');
      return;
    }
    addToCart(selectedPackage, quantity);
    if (selectedPackage.unit !== 'kg') setLaundryPackageQuantity('1');
  };

  const updateLaundryClothingItem = (index, field, value) => {
    setLaundryClothingItems((current) => current.map((item, itemIndex) => (
      itemIndex === index ? { ...item, [field]: value } : item
    )));
  };

  const addLaundryClothingItem = () => {
    setLaundryClothingItems((current) => [...current, { name: '', quantity: '1' }]);
  };

  const removeLaundryClothingItem = (index) => {
    setLaundryClothingItems((current) => current.length > 1
      ? current.filter((_, itemIndex) => itemIndex !== index)
      : current);
  };

  const updateLaundryWeight = (value) => {
    setLaundryWeightKg(value);
    const weight = Number(value);
    if (Number.isFinite(weight) && weight > 0) {
      setCart((current) => current.map((item) => item.unit === 'kg'
        ? { ...item, quantity: weight }
        : item));
    }
  };

  const addPriceItem = async (event) => {
    event.preventDefault();
    if (priceSaving) return;
    const formElement = event.currentTarget;
    const newItem = {
      id: `price-${Date.now()}`,
      name: priceDraft.name.trim(),
      unit: priceDraft.unit.trim(),
      category: businessType === 'restaurant' ? priceDraft.category : '',
      description: businessType === 'restaurant' ? priceDraft.description.trim() : '',
      isFavorite: businessType === 'restaurant' && priceDraft.isFavorite,
      isBestSeller: businessType === 'restaurant' && priceDraft.isBestSeller,
      price: Number(priceDraft.price),
      stock: Number(priceDraft.stock) || 0,
      minimumStock: Number(priceDraft.minimumStock) || 0,
      stockTracked: priceDraft.stockTracked,
      stockIn: priceDraft.stockTracked ? (Number(priceDraft.stock) || 0) : 0,
      stockOut: 0,
    };
    if (!newItem.name || !newItem.unit || newItem.price <= 0
      || newItem.stock < 0 || newItem.minimumStock < 0
      || newItem.description.length > 500
      || (businessType === 'restaurant' && !restaurantMenuCategories.includes(newItem.category))) {
      setNotice('Lengkapi nama, satuan, harga, dan nilai stok dengan benar.');
      return;
    }
    setPriceSaving(true);
    try {
      let imageUrl = priceDraft.imagePreview;
      if (isAuthenticated && priceDraft.imageFile) {
        const imageForm = new FormData();
        imageForm.append('file', priceDraft.imageFile);
        const imageResponse = await fetch('/api/workspace/products/image', { method: 'POST', body: imageForm });
        const imageResult = await imageResponse.json();
        if (!imageResponse.ok) throw new Error(imageResult.message || 'Gambar menu tidak dapat diunggah.');
        if (typeof imageResult.url !== 'string') throw new Error('Alamat gambar menu dari server tidak valid.');
        imageUrl = imageResult.url;
      }
      newItem.imageUrl = imageUrl;
      if (isAuthenticated) {
        const response = await fetch('/api/operations/products', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: newItem.name,
            unit: newItem.unit,
            category: newItem.category || undefined,
            costPrice: 0,
            sellingPrice: newItem.price,
            stock: newItem.stock,
            minimumStock: newItem.minimumStock,
            stockTracked: newItem.stockTracked,
            itemType: newItem.stockTracked ? 'product' : 'service',
            description: businessType === 'restaurant' ? newItem.description : undefined,
            imageUrl,
            details: businessType === 'restaurant' ? {
              menuBadges: {
                isFavorite: newItem.isFavorite,
                isBestSeller: newItem.isBestSeller,
              },
            } : undefined,
          }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Produk tidak dapat disimpan.');
        if (!result.product || typeof result.product.id !== 'string') throw new Error('Data produk dari server tidak valid.');
        if (businessType === 'restaurant' && result.product.category !== newItem.category) {
          throw new Error('Jenis menu tersimpan di server tidak sesuai.');
        }
        newItem.id = result.product.id;
        newItem.stock = Number(result.product.stock) || 0;
      }
    } catch (error) {
      setNotice(error.message);
      return;
    } finally {
      setPriceSaving(false);
    }
    setPriceItems((current) => [...current, newItem]);
    setPriceDraft({
      name: '',
      unit: '',
      category: restaurantMenuCategories[0],
      description: '',
      isFavorite: false,
      isBestSeller: false,
      price: '',
      stock: '0',
      minimumStock: '0',
      stockTracked: false,
      imageFile: null,
      imagePreview: '',
    });
    formElement.reset();
    setNotice(`${newItem.name} berhasil ditambahkan ke daftar harga.`);
  };

  const updateRestaurantProductCategory = async (product, category) => {
    if (priceCategorySavingId || !restaurantMenuCategories.includes(category)) {
      if (!restaurantMenuCategories.includes(category)) setNotice('Pilih jenis menu yang tersedia.');
      return;
    }
    setPriceCategorySavingId(product.id);
    setNotice('');
    try {
      if (isAuthenticated) {
        const response = await fetch(`/api/operations/products/${encodeURIComponent(product.id)}/category`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ category }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Jenis menu tidak dapat diperbarui.');
        if (result.product?.id !== product.id || result.product.category !== category) {
          throw new Error('Data jenis menu dari server tidak valid.');
        }
      }
      setPriceItems((current) => current.map((item) => (item.id === product.id ? { ...item, category } : item)));
      setNotice(`${product.name} sekarang dikategorikan sebagai ${category}.`);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setPriceCategorySavingId('');
    }
  };

  const updateRestaurantProductBadges = async (product, isFavorite, isBestSeller) => {
    if (priceBadgesSavingId) return;
    if (typeof isFavorite !== 'boolean' || typeof isBestSeller !== 'boolean') {
      setNotice('Label menu tidak valid.');
      return;
    }
    setPriceBadgesSavingId(product.id);
    setNotice('');
    try {
      if (isAuthenticated) {
        const response = await fetch(`/api/operations/products/${encodeURIComponent(product.id)}/menu-badges`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isFavorite, isBestSeller }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Label menu tidak dapat diperbarui.');
        if (result.product?.id !== product.id
          || result.product.isFavorite !== isFavorite
          || result.product.isBestSeller !== isBestSeller) {
          throw new Error('Data label menu dari server tidak valid.');
        }
      }
      setPriceItems((current) => current.map((item) => (
        item.id === product.id ? { ...item, isFavorite, isBestSeller } : item
      )));
      setNotice(`Label menu ${product.name} berhasil diperbarui.`);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setPriceBadgesSavingId('');
    }
  };

  const updateRestaurantProductDescription = async (product) => {
    if (priceDescriptionSavingId) return;
    const description = String(priceDescriptionDrafts[product.id] ?? product.description ?? '').trim();
    if (description.length > 500) {
      setNotice('Keterangan menu maksimal 500 karakter.');
      return;
    }
    setPriceDescriptionSavingId(product.id);
    setNotice('');
    try {
      if (isAuthenticated) {
        const response = await fetch(`/api/operations/products/${encodeURIComponent(product.id)}/menu-description`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ description }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Keterangan menu tidak dapat diperbarui.');
        if (result.product?.id !== product.id || result.product.description !== description) {
          throw new Error('Data keterangan menu dari server tidak valid.');
        }
      }
      setPriceItems((current) => current.map((item) => (
        item.id === product.id ? { ...item, description } : item
      )));
      setPriceDescriptionDrafts((current) => {
        const next = { ...current };
        delete next[product.id];
        return next;
      });
      setNotice(`Keterangan menu ${product.name} berhasil diperbarui.`);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setPriceDescriptionSavingId('');
    }
  };

  const selectPriceImage = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      event.target.value = '';
      setNotice('Ukuran gambar maksimal 2 MB.');
      return;
    }
    if (file.type && !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      event.target.value = '';
      setNotice('Format gambar tidak didukung. Gunakan PNG, JPG, atau WebP.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        setNotice('Pratinjau gambar menu tidak dapat dibaca.');
        return;
      }
      setPriceDraft((current) => ({ ...current, imageFile: file, imagePreview: reader.result }));
      setNotice('');
    };
    reader.onerror = () => setNotice('Pratinjau gambar menu tidak dapat dibaca.');
    reader.readAsDataURL(file);
  };

  const savePosTransaction = async (event) => {
    event.preventDefault();
    if (cart.length === 0) {
      setNotice('Tambahkan minimal satu produk atau jasa ke transaksi.');
      return;
    }
    const insufficientItem = cart.find((item) => item.stockTracked
      && Number(item.stock) < Number(item.quantity));
    if (insufficientItem) {
      setNotice(`Stok ${insufficientItem.name} tidak mencukupi. Stok tersedia ${insufficientItem.stock} ${insufficientItem.unit}.`);
      return;
    }
    if (businessType === 'laundry') {
      const customerName = posCustomer.trim();
      const isCashierCheckout = activePage === 'Kasir' && laundryCheckoutPending;
      const total = cart.reduce((sum, item) => sum + Math.round(item.price * item.quantity), 0);
      const amountReceived = Math.round(amountPaid);
      const amountToPay = isCashierCheckout
        ? posPaymentMethod === 'Tunai' ? Math.min(amountReceived, total) : amountReceived
        : 0;
      const changeDue = isCashierCheckout && posPaymentMethod === 'Tunai'
        ? Math.max(0, amountReceived - total) : 0;
      const weight = Number(laundryWeightKg);
      const clothingItems = laundryClothingItems.map((item) => ({
        name: item.name.trim(),
        quantity: Number(item.quantity),
      }));
      if (!customerName || !posWhatsApp.trim()) {
        setNotice('Nama dan nomor WhatsApp pelanggan wajib diisi untuk pesanan laundry.');
        return;
      }
      if (!Number.isFinite(weight) || weight <= 0 || weight > 1000000) {
        setNotice('Berat timbangan harus lebih dari 0 kg.');
        return;
      }
      if (clothingItems.some((item) => !item.name || !Number.isSafeInteger(item.quantity) || item.quantity <= 0)) {
        setNotice('Isi jenis dan jumlah setiap pakaian yang diterima.');
        return;
      }
      if (isCashierCheckout
        && (!Number.isSafeInteger(amountPaid) || amountToPay <= 0
          || (posPaymentMethod !== 'Tunai' && amountToPay > total))) {
        setNotice(posPaymentMethod === 'Tunai'
          ? 'Masukkan jumlah uang tunai yang valid.'
          : 'Jumlah pembayaran non-tunai harus berupa angka bulat dan tidak boleh melebihi total pesanan.');
        return;
      }
      if (!laundryDueDate) {
        setNotice('Estimasi selesai cucian wajib ditentukan.');
        return;
      }

      const pricingUnit = cart.every((item) => item.unit === 'kg') ? 'kg' : 'pcs';
      const details = {
        serviceName: cart.map((item) => item.name).join(', ').slice(0, 200),
        pricingUnit,
        weight,
        dueAt: laundryDueDate,
      };
      const orderDetails = { ...details, clothingItems };
      if (laundryPaymentTiming === 'immediate' && !isCashierCheckout) {
        setLaundryCheckoutPending(true);
        setPosAmountPaid(String(total));
        openPage('Kasir');
        setNotice('Data cucian siap. Lanjutkan pembayaran di kasir.');
        return;
      }
      setLaundryOrderSaving(true);
      try {
        let order;
        if (isAuthenticated) {
          const response = await fetch('/api/operations/orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              customerName,
              customerPhone: posWhatsApp.trim(),
              items: cart.map((item) => ({ productId: item.id, quantity: item.quantity })),
              details,
              clothingItems,
              paymentTiming: laundryPaymentTiming,
              initialPayment: amountToPay,
              paymentMethod: amountToPay > 0 ? posPaymentMethod : undefined,
            }),
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.message || 'Pesanan laundry tidak dapat disimpan.');
          if (!result.order) throw new Error('Data pesanan laundry dari server tidak valid.');
          order = result.order;
        } else {
          const dateCode = getToday().replaceAll('-', '');
          const nextNumber = laundryOrders.filter((item) => item.orderNumber?.startsWith(`LDR-${dateCode}-`)).length + 1;
          order = {
            id: `demo-laundry-${Date.now()}`,
            orderNumber: `LDR-${dateCode}-${`${nextNumber}`.padStart(4, '0')}`,
            status: 'received',
            paymentTiming: laundryPaymentTiming,
            paymentStatus: amountToPay === total ? 'paid' : amountToPay > 0 ? 'partial' : 'unpaid',
            customerName,
            customerPhone: posWhatsApp.trim(),
            subtotal: total,
            total,
            details: orderDetails,
            items: cart.map((item) => ({
              productId: item.id,
              name: item.name,
              unit: item.unit,
              quantity: item.quantity,
              unitPrice: item.price,
              total: Math.round(item.price * item.quantity),
            })),
            createdAt: new Date().toISOString(),
          };
        }

        const orderItems = (Array.isArray(order.items) ? order.items : []).map((item) => ({
          productId: item.productId || item.id,
          name: item.name,
          unit: item.unit,
          quantity: Number(item.quantity),
          unitPrice: Number(item.unitPrice ?? item.price),
          total: Number(item.total ?? Math.round(Number(item.unitPrice ?? item.price) * Number(item.quantity))),
        }));
        const normalizedOrder = {
          ...order,
          id: order.id || `demo-laundry-${Date.now()}`,
          orderNumber: order.orderNumber || order.order_number,
          businessType: 'laundry',
          status: order.status || 'received',
          paymentTiming: order.paymentTiming || laundryPaymentTiming,
          paymentStatus: order.paymentStatus || order.payment_status || 'unpaid',
          customerName: order.customerName || customerName,
          customerPhone: order.customerPhone || posWhatsApp.trim(),
          subtotal: Number(order.subtotal ?? total),
          total: Number(order.total ?? total),
          details: order.details || orderDetails,
          items: orderItems.length ? orderItems : cart.map((item) => ({
            productId: item.id,
            name: item.name,
            unit: item.unit,
            quantity: item.quantity,
            unitPrice: item.price,
            total: Math.round(item.price * item.quantity),
          })),
          payments: Array.isArray(order.payments)
            ? order.payments
            : amountToPay > 0
              ? [{ amount: amountToPay, method: posPaymentMethod, paidAt: new Date().toISOString() }]
              : [],
          createdAt: order.createdAt || new Date().toISOString(),
        };
        const transaction = {
          receiptNumber: normalizedOrder.orderNumber,
          customer: normalizedOrder.customerName,
          whatsapp: normalizedOrder.customerPhone,
          items: normalizedOrder.items.map((item) => ({
            id: item.productId || item.name,
            name: item.name,
            unit: item.unit,
            quantity: item.quantity,
            price: item.unitPrice,
          })),
          total: normalizedOrder.total,
          amountPaid: amountToPay,
          paymentMethod: posPaymentMethod,
          paymentStatus: normalizedOrder.paymentStatus === 'paid' ? 'LUNAS' : 'BELUM LUNAS',
          cashierName: activeUser.name,
          createdAt: normalizedOrder.createdAt,
        };
        setLaundryOrders((current) => [normalizedOrder, ...current]);
        setPosTransactions((current) => [transaction, ...current]);
        setPriceItems((current) => current.map((item) => {
          if (!item.stockTracked) return item;
          const sold = cart.find((cartItem) => cartItem.id === item.id);
          if (!sold) return item;
          return {
            ...item,
            stock: Math.max(0, Number(item.stock) - Number(sold.quantity)),
            stockOut: (Number(item.stockOut) || 0) + Number(sold.quantity),
          };
        }));
        setCart([]);
        setPosCustomer('');
        setPosWhatsApp('');
        setPosAmountPaid('');
        setLaundryWeightKg('');
        setLaundryClothingItems([{ name: '', quantity: '1' }]);
        setLaundryCheckoutPending(false);
        setLaundryPaymentTiming('immediate');
        setLaundryPackageQuantity('1');
        setLaundryDueDate(getDateAfterDays(1));
        const changeMessage = changeDue > 0 ? ` Kembalian ${rupiah(changeDue)}.` : '';
        setNotice(laundryPaymentTiming === 'after_completion'
          ? `${normalizedOrder.orderNumber} diterima dan masuk antrean menunggu proses. Pembayaran setelah cucian siap diambil.`
          : `${normalizedOrder.orderNumber} diterima setelah pembayaran dan masuk antrean menunggu proses.${changeMessage}`);
        setActivePage('Status Cucian');
      } catch (error) {
        setNotice(error.message);
      } finally {
        setLaundryOrderSaving(false);
      }
      return;
    }

    const dateCode = getToday().replaceAll('-', '');
    const prefix = `POS-${dateCode}-`;
    const nextNumber = posTransactions.reduce((highest, transaction) => {
      if (!transaction.receiptNumber.startsWith(prefix)) return highest;
      return Math.max(highest, Number(transaction.receiptNumber.slice(prefix.length)) || 0);
    }, 0) + 1;
    const transaction = {
      receiptNumber: `${prefix}${`${nextNumber}`.padStart(4, '0')}`,
      customer: posCustomer.trim() || 'Pelanggan umum',
      whatsapp: posWhatsApp,
      items: cart,
      total: cartTotal,
      amountPaid,
      paymentMethod: posPaymentMethod,
      paymentStatus: amountPaid >= cartTotal ? 'LUNAS' : 'BELUM LUNAS',
      cashierName: activeUser.name,
      createdAt: new Date().toISOString(),
    };
    setPosTransactions((current) => [transaction, ...current]);
    setPriceItems((current) => current.map((item) => {
      if (!item.stockTracked) return item;
      const sold = cart.find((cartItem) => cartItem.id === item.id);
      if (!sold) return item;
      const quantity = Number(sold.quantity) || 0;
      return {
        ...item,
        stock: Math.max(0, Number(item.stock) - quantity),
        stockOut: (Number(item.stockOut) || 0) + quantity,
      };
    }));
    setCart([]);
    setPosCustomer('');
    setPosWhatsApp('');
    setPosAmountPaid('');
    setNotice(`${transaction.receiptNumber} berhasil disimpan.`);
    setActivePage('Nota Digital');
  };

  const advanceLaundryOrder = async (order, status) => {
    setLaundryOrderBusyId(order.id);
    try {
      let updatedOrder;
      if (isAuthenticated) {
        const response = await fetch(`/api/operations/orders/${order.id}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Status cucian tidak dapat diperbarui.');
        if (!result.order) throw new Error('Data status cucian dari server tidak valid.');
        updatedOrder = { ...order, ...result.order };
      } else {
        updatedOrder = { ...order, status, updatedAt: new Date().toISOString() };
      }
      setLaundryOrders((current) => current.map((item) => item.id === order.id ? updatedOrder : item));
      setNotice(`${order.orderNumber}: status diperbarui ke ${status}. Siapkan pesan WhatsApp untuk pelanggan.`);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setLaundryOrderBusyId('');
    }
  };

  const recordLaundryPayment = async (order, amount, method, changeDue = 0) => {
    const paid = (order.payments || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const remaining = Math.max(0, Number(order.total) - paid);
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > remaining) {
      setNotice('Jumlah pembayaran melebihi sisa tagihan atau tidak valid.');
      return;
    }
    setLaundryOrderBusyId(order.id);
    try {
      let updatedOrder;
      if (isAuthenticated) {
        const response = await fetch(`/api/operations/orders/${order.id}/payments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amount, method }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Pembayaran tidak dapat disimpan.');
        if (!result.order) throw new Error('Data pembayaran dari server tidak valid.');
        updatedOrder = {
          ...order,
          ...result.order,
          payments: [...(order.payments || []), { amount, method, paidAt: new Date().toISOString() }],
        };
      } else {
        updatedOrder = {
          ...order,
          paymentStatus: paid + amount === Number(order.total) ? 'paid' : 'partial',
          payments: [...(order.payments || []), { amount, method, paidAt: new Date().toISOString() }],
        };
      }
      setLaundryOrders((current) => current.map((item) => item.id === order.id ? updatedOrder : item));
      const newPaidTotal = paid + amount;
      setPosTransactions((current) => current.map((transaction) => transaction.receiptNumber === order.orderNumber
        ? {
          ...transaction,
          amountPaid: newPaidTotal,
          paymentMethod: method,
          paymentStatus: newPaidTotal >= Number(order.total) ? 'LUNAS' : 'BELUM LUNAS',
        }
        : transaction));
      const changeMessage = changeDue > 0 ? ` Kembalian ${rupiah(changeDue)}.` : '';
      setNotice(newPaidTotal >= Number(order.total)
        ? `${order.orderNumber} lunas. Nota siap dibagikan melalui WhatsApp.${changeMessage}`
        : `Pembayaran ${order.orderNumber} dicatat. Sisa tagihan ${rupiah(Number(order.total) - newPaidTotal)}.${changeMessage}`);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setLaundryOrderBusyId('');
    }
  };

  const submitRestaurantOrder = async (event) => {
    event.preventDefault();
    if (!cart.length) {
      setNotice('Pilih minimal satu menu sebelum mengirim pesanan.');
      return;
    }
    if (isAuthenticated) {
      const paymentTiming = orderPaymentTiming === 'Bayar di awal' ? 'Bayar di awal' : 'Bayar di kasir';
      const details = {
        tableNumber: posTableNumber.trim(),
        orderChannel: 'Meja',
        paymentTiming,
        specialNotes: orderSpecialNotes.trim(),
      };
      setRestaurantOrderBusyId('new-order');
      try {
        const response = await fetch('/api/operations/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customerName: posCustomer.trim(),
            customerPhone: posWhatsApp.trim(),
            items: cart.map((item) => ({ productId: item.id, quantity: item.quantity })),
            details,
            paymentTiming,
          }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Pesanan tidak dapat dikirim ke kasir.');
        if (!result.order) throw new Error('Data pesanan dari server tidak valid.');
        const order = normalizeRestaurantOrder({
          ...result.order,
          customerName: posCustomer.trim(),
          customerPhone: posWhatsApp.trim(),
          details,
        });
        if (!order.id || !order.receiptNumber) throw new Error('Nomor pesanan dari server tidak valid.');
        setRestaurantOrders((current) => [order, ...current.filter((item) => item.id !== order.id)]);
        setCart([]);
        setPosCustomer('');
        setPosWhatsApp('');
        setPosTableNumber('');
        setOrderPaymentTiming('Nanti di kasir');
        setOrderSpecialNotes('');
        setNotice(`${order.receiptNumber} dikirim ke kasir. Silakan tunggu konfirmasi pesanan.`);
        setActivePage('Pesanan');
      } catch (error) {
        setNotice(error.message);
      } finally {
        setRestaurantOrderBusyId('');
      }
      return;
    }
    const dateCode = getToday().replaceAll('-', '');
    const prefix = `RNS-${dateCode}-`;
    const nextNumber = restaurantOrders.reduce((highest, order) => {
      if (!order.receiptNumber.startsWith(prefix)) return highest;
      return Math.max(highest, Number(order.receiptNumber.slice(prefix.length)) || 0);
    }, 0) + 1;
    const order = {
      receiptNumber: `${prefix}${`${nextNumber}`.padStart(4, '0')}`,
      customer: posCustomer.trim(),
      whatsapp: posWhatsApp,
      tableNumber: posTableNumber.trim(),
      specialNotes: orderSpecialNotes.trim(),
      items: cart.map((item) => ({ ...item })),
      total: cartTotal,
      paymentTiming: orderPaymentTiming,
      paymentStatus: 'BELUM LUNAS',
      orderStatus: 'MENUNGGU APPROVAL KASIR',
      createdAt: new Date().toISOString(),
    };
    if (!persistRestaurantOrders([order, ...restaurantOrders])) return;
    setCart([]);
    setPosCustomer('');
    setPosWhatsApp('');
    setPosTableNumber('');
    setOrderPaymentTiming('Nanti di kasir');
    setOrderSpecialNotes('');
    setNotice(`${order.receiptNumber} dikirim ke kasir. Silakan tunggu konfirmasi pesanan.`);
    setActivePage('Pesanan');
  };

  const saveOrderNotificationSettings = async (nextSettings) => {
    setOrderNotificationSettingsSaving(true);
    setOrderNotificationSettingsError('');
    setOrderNotificationSettingsNotice('');
    try {
      const response = await fetch('/api/notifications/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: nextSettings }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Pengaturan notifikasi tidak dapat disimpan.');
      if (!result.settings || typeof result.settings !== 'object') {
        throw new Error('Data pengaturan notifikasi yang disimpan tidak valid.');
      }
      setOrderNotificationSettings(result.settings);
      setOrderNotificationSettingsNotice('Pengaturan notifikasi berhasil disimpan untuk akun Anda.');
      return true;
    } catch (error) {
      setOrderNotificationSettingsError(error.message);
      return false;
    } finally {
      setOrderNotificationSettingsSaving(false);
    }
  };

  const enableOrderPushNotifications = async () => {
    setOrderNotificationSettingsSaving(true);
    setOrderNotificationSettingsError('');
    setOrderNotificationSettingsNotice('');
    try {
      if (!orderNotificationPushAvailable || !orderNotificationPublicKey) {
        throw new Error('Notifikasi latar belakang belum dikonfigurasi pada server.');
      }
      if (typeof Notification === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
        throw new Error('Browser ini tidak mendukung notifikasi push.');
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Izin notifikasi browser belum diberikan.');
      const registration = await navigator.serviceWorker.register('/sw.js');
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        const padding = '='.repeat((4 - (orderNotificationPublicKey.length % 4)) % 4);
        const decoded = window.atob(`${orderNotificationPublicKey.replace(/-/g, '+').replace(/_/g, '/')}${padding}`);
        const applicationServerKey = Uint8Array.from(decoded, (character) => character.charCodeAt(0));
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });
      }
      const subscriptionResponse = await fetch('/api/notifications/subscriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription: subscription.toJSON() }),
      });
      const subscriptionResult = await subscriptionResponse.json();
      if (!subscriptionResponse.ok) {
        throw new Error(subscriptionResult.message || 'Perangkat ini gagal didaftarkan untuk notifikasi.');
      }
      const nextSettings = { ...orderNotificationSettings, desktopPushEnabled: true };
      const settingsResponse = await fetch('/api/notifications/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: nextSettings }),
      });
      const settingsResult = await settingsResponse.json();
      if (!settingsResponse.ok) {
        throw new Error(settingsResult.message || 'Pengaturan notifikasi tidak dapat disimpan.');
      }
      setOrderNotificationSettings(settingsResult.settings);
      setOrderNotificationSettingsNotice('Notifikasi pesanan aktif di perangkat ini, termasuk saat halaman ditutup selama sesi akun masih aktif.');
    } catch (error) {
      setOrderNotificationSettingsError(error.message);
    } finally {
      setOrderNotificationSettingsSaving(false);
    }
  };

  const disableOrderPushNotifications = async () => {
    const nextSettings = { ...orderNotificationSettings, desktopPushEnabled: false };
    if (!await saveOrderNotificationSettings(nextSettings)) return;
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    try {
      const registration = await navigator.serviceWorker.getRegistration('/');
      const subscription = await registration?.pushManager.getSubscription();
      if (!subscription) return;
      const response = await fetch('/api/notifications/subscriptions', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Perangkat tidak dapat dilepas dari notifikasi.');
      await subscription.unsubscribe();
    } catch (error) {
      setOrderNotificationSettingsError(`Notifikasi telah dinonaktifkan, tetapi perangkat belum berhasil dilepas: ${error.message}`);
    }
  };

  const updateOrderNotificationSetting = (key, value) => {
    if (key === 'desktopPushEnabled') {
      if (value) {
        enableOrderPushNotifications();
      } else {
        disableOrderPushNotifications();
      }
      return;
    }
    saveOrderNotificationSettings({ ...orderNotificationSettings, [key]: value });
  };

  const updateRestaurantWaiterStatus = async (order, status) => {
    const labels = {
      waiter_confirmed: 'TERKONFIRMASI WAITER',
      awaiting_cashier: 'MENUNGGU APPROVAL KASIR',
    };
    const successMessages = {
      waiter_confirmed: `${order.receiptNumber} telah dikonfirmasi kepada pelanggan.`,
      awaiting_cashier: `${order.receiptNumber} diteruskan ke kasir.`,
    };
    if (!labels[status]) {
      setNotice('Status konfirmasi waiter tidak valid.');
      return;
    }
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(order.id || '')) {
      await updatePersistedRestaurantOrder(order, status, labels[status], successMessages[status]);
      return;
    }
    const updatedOrders = restaurantOrders.map((item) => item.receiptNumber === order.receiptNumber
      ? { ...item, status, orderStatus: labels[status] }
      : item);
    if (!persistRestaurantOrders(updatedOrders)) return;
    setNotice(successMessages[status]);
  };

  const updatePersistedRestaurantOrder = async (order, status, orderStatus, successMessage) => {
    setRestaurantOrderBusyId(order.id);
    try {
      const response = await fetch(`/api/operations/orders/${encodeURIComponent(order.id)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Status pesanan tidak dapat diperbarui.');
      if (!result.order || result.order.id !== order.id) throw new Error('Data status pesanan dari server tidak valid.');
      setRestaurantOrders((current) => current.map((item) => item.id === order.id
        ? { ...item, status: result.order.status, orderStatus, updatedAt: result.order.updatedAt }
        : item));
      if (status === 'queued') {
        setPosTransactions((current) => current.some((item) => item.receiptNumber === order.receiptNumber)
          ? current
          : [{ ...order, paymentMethod: 'Tunai / kasir', amountPaid: 0 }, ...current]);
      }
      setNotice(successMessage);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setRestaurantOrderBusyId('');
    }
  };

  const approveRestaurantOrder = async (order) => {
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(order.id || '')) {
      await updatePersistedRestaurantOrder(
        order,
        'queued',
        'DALAM ANTREAN DAPUR',
        `${order.receiptNumber} disetujui dan diteruskan ke dapur.`,
      );
      return;
    }
    const updatedOrders = restaurantOrders.map((item) => item.receiptNumber === order.receiptNumber
      ? { ...item, status: 'queued', orderStatus: 'DALAM ANTREAN DAPUR' }
      : item);
    if (!persistRestaurantOrders(updatedOrders)) return;
    setPosTransactions((current) => current.some((item) => item.receiptNumber === order.receiptNumber)
      ? current
      : [{
        ...order,
        paymentMethod: 'Tunai / kasir',
        amountPaid: 0,
      }, ...current]);
    setNotice(`${order.receiptNumber} disetujui dan diteruskan ke dapur.`);
  };

  const updateRestaurantOrderStatus = async (receiptNumber, orderStatus) => {
    const order = restaurantOrders.find((item) => item.receiptNumber === receiptNumber);
    const persistedStatus = {
      'SIAP DIANTAR': 'ready',
      SELESAI: 'served',
    }[orderStatus];
    if (order && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(order.id || '')) {
      if (!persistedStatus) {
        setNotice('Status pesanan restoran tidak valid.');
        return;
      }
      await updatePersistedRestaurantOrder(
        order,
        persistedStatus,
        orderStatus,
        `${receiptNumber}: status diperbarui menjadi ${orderStatus.toLowerCase()}.`,
      );
      return;
    }
    const updatedOrders = restaurantOrders.map((order) => order.receiptNumber === receiptNumber
      ? { ...order, orderStatus }
      : order);
    if (!persistRestaurantOrders(updatedOrders)) return;
    setNotice(`${receiptNumber}: status diperbarui menjadi ${orderStatus.toLowerCase()}.`);
  };

  const markRestaurantOrderPaid = async (receiptNumber) => {
    const order = restaurantOrders.find((item) => item.receiptNumber === receiptNumber);
    if (order && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(order.id || '')) {
      setRestaurantOrderBusyId(order.id);
      try {
        const response = await fetch(`/api/operations/orders/${encodeURIComponent(order.id)}/payments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ amount: order.total, method: 'Tunai' }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Pembayaran pesanan tidak dapat disimpan.');
        if (result.order?.paymentStatus !== 'paid') throw new Error('Status pembayaran dari server tidak valid.');
        setRestaurantOrders((current) => current.map((item) => item.id === order.id
          ? { ...item, paymentStatus: 'LUNAS' }
          : item));
        setPosTransactions((current) => current.map((transaction) => transaction.receiptNumber === receiptNumber
          ? { ...transaction, amountPaid: transaction.total, paymentStatus: 'LUNAS' }
          : transaction));
        setNotice(`${receiptNumber} telah dikonfirmasi lunas.`);
      } catch (error) {
        setNotice(error.message);
      } finally {
        setRestaurantOrderBusyId('');
      }
      return;
    }
    const updatedOrders = restaurantOrders.map((order) => order.receiptNumber === receiptNumber
      ? { ...order, paymentStatus: 'LUNAS' }
      : order);
    if (!persistRestaurantOrders(updatedOrders)) return;
    setPosTransactions((current) => current.map((transaction) => transaction.receiptNumber === receiptNumber
      ? { ...transaction, amountPaid: transaction.total, paymentStatus: 'LUNAS' }
      : transaction));
    setNotice(`${receiptNumber} telah dikonfirmasi lunas.`);
  };

  const saveFinanceEntry = async (event) => {
    event.preventDefault();
    const entry = {
      ...financeDraft,
      category: financeDraft.category.trim(),
      description: financeDraft.description.trim(),
      amount: Number(financeDraft.amount),
      branchId: financeBranchId || undefined,
    };
    if (!entry.category || !entry.description || !Number.isSafeInteger(entry.amount) || entry.amount <= 0) {
      setNotice('Lengkapi kategori, keterangan, dan nominal yang valid.');
      return;
    }
    if (isAuthenticated) {
      try {
        const response = await fetch('/api/finance/entries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(entry),
        });
        if (!response.ok) throw new Error(await getApiError(response, 'Catatan pembukuan tidak dapat disimpan.'));
        const result = await response.json();
        if (!result.entry || typeof result.entry !== 'object') {
          throw new Error('Server tidak mengembalikan catatan pembukuan yang valid.');
        }
        const branchName = workspaceBranches.find((branch) => branch.id === result.entry.branchId)?.name;
        setFinanceEntries((current) => [{
          ...result.entry,
          branchName: result.entry.branchName || branchName,
        }, ...current]);
      } catch (error) {
        setNotice(error.message);
        return;
      }
    } else {
      setFinanceEntries((current) => [
        { ...entry, id: `demo-finance-${Date.now()}`, createdAt: new Date().toISOString() },
        ...current,
      ]);
    }
    setFinanceDraft({ type: 'income', category: '', description: '', amount: '', entryDate: getToday() });
    setNotice('Catatan pembukuan berhasil disimpan.');
  };

  const savePlatformBranchLimit = async (business) => {
    const branchLimit = Number(platformBranchLimits[business.id] ?? business.branch_limit);
    if (!Number.isInteger(branchLimit) || branchLimit < 3 || branchLimit > 10000) {
      setBillingError('Batas cabang harus berupa angka antara 3 dan 10.000.');
      return;
    }
    setPlatformBranchLimitSaving(business.id);
    setBillingError('');
    try {
      const response = await fetch(`/api/platform/businesses/${business.id}/branch-limit`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ branchLimit }),
      });
      if (!response.ok) throw new Error(await getApiError(response, 'Batas cabang tidak dapat disimpan.'));
      setPlatformData((current) => ({
        ...current,
        businesses: current.businesses.map((item) => item.id === business.id
          ? { ...item, branch_limit: branchLimit }
          : item),
      }));
      setNotice(`Batas cabang ${business.name} diperbarui menjadi ${branchLimit}.`);
    } catch (error) {
      setBillingError(error.message);
    } finally {
      setPlatformBranchLimitSaving('');
    }
  };

  const updateRestaurantKitchenStatus = async (order, status) => {
    const nextOrderStatus = {
      in_kitchen: 'DIPROSES DAPUR',
      ready: 'SIAP DIANTAR',
    }[status];
    if (!nextOrderStatus) {
      setNotice('Status dapur tidak valid.');
      return;
    }
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(order.id || '')) {
      await updatePersistedRestaurantOrder(
        order,
        status,
        nextOrderStatus,
        `${order.receiptNumber}: ${nextOrderStatus.toLowerCase()}.`,
      );
      return;
    }
    const updatedOrders = restaurantOrders.map((item) => item.receiptNumber === order.receiptNumber
      ? { ...item, status, orderStatus: nextOrderStatus }
      : item);
    if (persistRestaurantOrders(updatedOrders)) {
      setNotice(`${order.receiptNumber}: ${nextOrderStatus.toLowerCase()}.`);
    }
  };

  const manuallyActivatePlatformBusiness = async (business) => {
    const planId = platformManualPlanSelections[business.id] || 'year_1';
    setPlatformManualActivationSaving(business.id);
    setBillingError('');
    try {
      const response = await fetch(`/api/platform/businesses/${business.id}/manual-activation`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Aktivasi manual tidak dapat disimpan.');
      if (!result.business?.id || result.business.planId !== planId || !result.business.activatedAt) {
        throw new Error('Data aktivasi manual dari server tidak valid.');
      }
      const updatedFields = {
        plan_id: result.business.planId,
        status: result.business.status,
        active_until: result.business.activeUntil,
        activated_at: result.business.activatedAt,
      };
      setPlatformData((current) => ({
        ...current,
        businesses: current.businesses.map((item) => item.id === business.id
          ? { ...item, ...updatedFields }
          : item),
        activity: {
          ...current.activity,
          recentBusinesses: current.activity.recentBusinesses.map((item) => item.id === business.id
            ? { ...item, ...updatedFields }
            : item),
        },
      }));
      setNotice(`${business.name} diaktifkan manual dengan paket ${activationPlans.find((plan) => plan.id === planId)?.label || planId}.`);
    } catch (error) {
      setBillingError(error.message);
    } finally {
      setPlatformManualActivationSaving('');
    }
  };

  const getWhatsAppReceiptUrl = (transaction) => {
    const phone = normalizeWhatsAppNumber(transaction.whatsapp || '');
    if (phone.length < 10 || phone.length > 15) return '';
    const message = `Halo ${transaction.customer}, berikut nota asli ${transaction.receiptNumber} dari ${workspaceName}.`;
    return `https://web.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(message)}`;
  };

  const openWhatsAppWithReceipt = async (
    whatsappUrl,
    transaction,
    receiptNumber,
    receiptLabel = 'Nota asli',
    downloadAttachment = false,
  ) => {
    let chatOpened = false;
    const openWhatsApp = () => {
      try {
        chatOpened = Boolean(window.open(whatsappUrl, '_blank'));
      } catch {
        chatOpened = false;
      }
    };
    openWhatsApp();

    let preparationMessage;
    try {
      const image = await createPosReceiptPng(transaction, workspaceName, receiptSettings);
      if (downloadAttachment) {
        downloadPosReceipt(image, receiptNumber);
        preparationMessage = `${receiptLabel} diunduh. Lampirkan file PNG tersebut pada chat WhatsApp yang terbuka, lalu tekan Kirim.`;
      } else if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })]);
          preparationMessage = `${receiptLabel} disalin sebagai gambar. Di WhatsApp Web, tekan Ctrl+V pada chat pelanggan, lalu tekan Kirim.`;
        } catch {
          downloadPosReceipt(image, receiptNumber);
          preparationMessage = `${receiptLabel} diunduh. Lampirkan file PNG tersebut pada chat pelanggan di WhatsApp Web, lalu tekan Kirim.`;
        }
      } else {
        downloadPosReceipt(image, receiptNumber);
        preparationMessage = `${receiptLabel} diunduh. Lampirkan file PNG tersebut pada chat pelanggan di WhatsApp Web, lalu tekan Kirim.`;
      }
    } catch (error) {
      preparationMessage = `Nota tidak dapat disiapkan: ${error.message}`;
    }
    setNotice(chatOpened
      ? preparationMessage
      : `${preparationMessage} Pop-up WhatsApp diblokir; izinkan pop-up lalu coba lagi.`);
  };

  const sharePosReceipt = async (transaction) => {
    const whatsappUrl = getWhatsAppReceiptUrl(transaction);
    if (!whatsappUrl) {
      setNotice('Nomor WhatsApp tidak valid; nota belum dapat dibagikan.');
      return;
    }
    await openWhatsAppWithReceipt(whatsappUrl, transaction, transaction.receiptNumber);
  };

  const shareLaundryWhatsApp = async (order, message, includeReceiptLink = false) => {
    const phone = normalizeWhatsAppNumber(order.customerPhone || '');
    if (phone.length < 10 || phone.length > 15) {
      setNotice('Nomor WhatsApp tidak valid; pesan dan nota belum dapat disiapkan.');
      return;
    }
    let whatsappMessage = message;
    if (includeReceiptLink) {
      const whatsappWindow = window.open('about:blank', '_blank');
      if (!whatsappWindow) {
        setNotice('Pop-up WhatsApp diblokir; izinkan pop-up lalu coba lagi.');
        return;
      }
      try {
        const response = await fetch(`/api/operations/orders/${encodeURIComponent(order.id)}/receipt-link`, {
          method: 'POST',
        });
        if (!response.ok) throw new Error(await getApiError(response, 'Tautan nota tidak dapat dibuat.'));
        const result = await response.json();
        if (!result.url || !result.expiresAt) throw new Error('Server tidak mengembalikan tautan nota yang valid.');
        whatsappMessage = `${message}\n\nNota digital: ${result.url}`;
        whatsappWindow.location.replace(
          `https://wa.me/${phone}?text=${encodeURIComponent(whatsappMessage)}`,
        );
        setNotice(`Tautan nota digital berlaku sampai ${new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' }).format(new Date(result.expiresAt))}.`);
      } catch (error) {
        whatsappWindow.close();
        setNotice(`Pesan nota tidak dapat disiapkan: ${error.message}`);
      }
      return;
    }

    const whatsappUrl = `https://wa.me/${phone}?text=${encodeURIComponent(whatsappMessage)}`;
    try {
      if (!window.open(whatsappUrl, '_blank')) {
        setNotice('Pop-up WhatsApp diblokir; izinkan pop-up lalu coba lagi.');
      }
    } catch (error) {
      setNotice(`WhatsApp tidak dapat dibuka: ${error.message}`);
    }
  };

  const getMotorReceiptWhatsappUrl = (receipt) => {
    const phone = normalizeWhatsAppNumber(receipt.whatsapp || '');
    if (phone.length < 10 || phone.length > 15) return '';
    const message = [
      `Halo ${receipt.customer}, berikut kwitansi pembelian motor dari ${workspaceName}.`,
      `No. Kwitansi: ${receipt.receiptNumber}`,
      `Tanggal: ${receipt.dateLabel}`,
      `Jumlah: ${rupiah(receipt.amount)} (${terbilangRupiah(receipt.amount)})`,
      `Motor: ${receipt.motor}`,
      `No. Rangka: ${receipt.frameNumber || '-'}`,
      `No. Mesin: ${receipt.engineNumber || '-'}`,
      `Tahun/Warna: ${receipt.year || '-'} / ${receipt.color || '-'}`,
      `Atas nama STNK: ${receipt.stnkName}`,
      `Alamat: ${receipt.address}`,
      `Keterangan: ${receipt.note}`,
    ].join('\n');
    return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
  };

  const printPosReceipt = (receiptNumber) => {
    flushSync(() => setPrintingReceipt(receiptNumber));
    window.print();
  };

  const printMotorReceipt = (receiptNumber) => {
    flushSync(() => setPrintingMotorReceipt(receiptNumber));
    window.print();
  };

  const printSpkDocument = (spk) => {
    flushSync(() => setPrintingSpk(spk.id));
    window.print();
  };

  const printWaybillDocument = (spk) => {
    flushSync(() => setPrintingWaybill(spk.id));
    window.print();
  };

  const saveDeliverySchedule = async (spk) => {
    const localDateTime = deliveryScheduleDrafts[spk.id] || dateTimeLocalInput(spk.deliveryScheduledAt);
    const scheduledAt = new Date(localDateTime);
    if (!localDateTime || Number.isNaN(scheduledAt.getTime()) || scheduledAt.getTime() <= Date.now()) {
      setNotice('Pilih jadwal pengiriman pada waktu mendatang.');
      return;
    }

    setScheduleSavingId(spk.id);
    try {
      const response = await fetch(`/api/dealer-motor/spks/${spk.id}/delivery-schedule`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scheduledAt: scheduledAt.toISOString() }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Jadwal pengiriman tidak dapat disimpan.');
      if (!result.spk?.deliveryScheduledAt) throw new Error('Jadwal pengiriman dari server tidak valid.');
      setSpks((current) => current.map((item) => (
        item.id === spk.id
          ? {
            ...item,
            deliveryScheduledAt: result.spk.deliveryScheduledAt,
            deliveryScheduleHistory: [
              {
                previousScheduledAt: item.deliveryScheduledAt || null,
                scheduledAt: result.spk.deliveryScheduledAt,
                createdAt: new Date().toISOString(),
                changedByName: activeUser.name,
              },
              ...(item.deliveryScheduleHistory || []),
            ],
          }
          : item
      )));
      setDeliveryScheduleDrafts((current) => ({ ...current, [spk.id]: '' }));
      setNotice(`Jadwal pengiriman ${spk.spkNumber || spk.id} berhasil diperbarui.`);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setScheduleSavingId('');
    }
  };

  const availableSpkStock = [
    ...dealerMotorUnits
      .filter((unit) => unit.stockStatus === 'available')
      .map((unit) => ({ ...unit, selection: `unit:${unit.id}`, stockKind: 'unit' })),
    ...dealerMotorIntakes
      .filter((intake) => Number(intake.quantityRemaining) > 0)
      .map((intake) => ({ ...intake, selection: `intake:${intake.id}`, stockKind: 'intake' })),
  ];
  const assignableIndentStock = (spk) => dealerMotorUnits.filter((unit) => (
    unit.stockStatus === 'available'
    && unit.branchId === spk.branchId
    && indentModelMatchesStock(spk.motor, unit)
    && normalizeSpkLabel(unit.color) === normalizeSpkLabel(spk.color)
    && (!spk.year || Number(unit.modelYear) === Number(spk.year))
  ));
  const spkMotorChoices = [...new Map(availableSpkStock
    .map((stock) => {
      const label = [stock.model, stock.specification].filter(Boolean).join(' ').trim();
      return [normalizeSpkLabel(label), { key: label, label }];
    })
    .filter(([key]) => key))
    .values()]
    .sort((left, right) => left.label.localeCompare(right.label, 'id'));
  const indentMotorChoices = [...new Map(dealerMotorCatalog
    .map((product) => [normalizeSpkLabel(product.name), {
      key: product.name,
      label: product.name,
    }])
    .filter(([key]) => key))
    .values()]
    .sort((left, right) => left.label.localeCompare(right.label, 'id'));
  const visibleSpkMotorChoices = form.deliveryOrderStatus === 'INDENT'
    ? indentMotorChoices
    : spkMotorChoices;
  const selectedIndentProduct = form.deliveryOrderStatus === 'INDENT'
    ? dealerMotorCatalog.find((product) => product.name === form.motorKey)
    : null;

  const updateSpkMotor = (motor) => {
    if (form.deliveryOrderStatus === 'INDENT') {
      const product = dealerMotorCatalog.find((item) => item.name === motor);
      setForm((current) => ({
        ...current,
        motorKey: motor,
        motor,
        type: product?.category || '',
        color: product?.colors?.[0] || '',
        frameNumber: '',
        engineNumber: '',
        year: product ? String(product.modelYear) : '',
        otr: product?.price ? String(product.price) : '',
        stockSelection: '',
        unitId: '',
        stockIntakeId: '',
      }));
      return;
    }
    const stock = availableSpkStock.find((item) => stockMatchesSpkMotor(motor, item));
    setForm((current) => ({
      ...current,
      motorKey: motor,
      motor,
      type: stock?.specification || '',
      color: '',
      stockSelection: '',
      unitId: '',
      stockIntakeId: '',
      frameNumber: '',
      engineNumber: '',
      year: '',
      otr: stock?.otrPrice == null ? '' : String(stock.otrPrice),
    }));
  };

  const updateSpkColor = (color) => {
    if (form.deliveryOrderStatus === 'INDENT') {
      setForm((current) => ({
        ...current,
        color,
        stockSelection: '',
        unitId: '',
        stockIntakeId: '',
        frameNumber: '',
        engineNumber: '',
      }));
      return;
    }
    const stock = availableSpkStock.find((item) => (
      stockMatchesSpkMotor(form.motor, item)
      && normalizeSpkLabel(item.color) === normalizeSpkLabel(color)
    ));
    setForm((current) => ({
      ...current,
      color,
      stockSelection: stock?.selection || '',
      unitId: stock?.stockKind === 'unit' ? stock.id : '',
      stockIntakeId: stock?.stockKind === 'intake' ? stock.id : '',
      frameNumber: stock?.frameNumber || '',
      engineNumber: stock?.engineNumber || '',
      year: stock ? String(stock.modelYear) : '',
      otr: stock?.otrPrice == null ? '' : String(stock.otrPrice),
    }));
  };

  const updateSpkAttachment = (field, event) => {
    const file = event.target.files?.[0] || null;
    if (file && file.size > 10 * 1024 * 1024) {
      setNotice('Setiap dokumen SPK maksimal 10 MB.');
      event.target.value = '';
      return;
    }
    setForm((current) => ({ ...current, [field]: file }));
  };

  const beginNewSpk = () => {
    setForm({
      date: '',
      deliveryOrderStatus: '',
      unit: '',
      unitId: '',
      stockIntakeId: '',
      stockSelection: '',
      sales: isDealerSalesRole(activeUser.role) ? activeUser.name : '',
      salesUserId: isDealerSalesRole(activeUser.role) ? activeUser.id : '',
      motorKey: '',
      customer: '',
      whatsapp: '',
      address: '',
      motor: '',
      type: '',
      color: '',
      frameNumber: '',
      engineNumber: '',
      year: '',
      occupation: '',
      socialMedia: '',
      email: '',
      stnkName: '',
      otr: '',
      purchaseType: '',
      dpPricelist: '',
      tenor: '',
      installment: '',
      promo: '',
      orderSource: '',
      discount: '',
      mediatorName: '',
      mediatorFee: '',
      depositPaid: '',
      bookingFee: '',
      paymentMethod: '',
      shippingMethod: '',
      ownershipCount: '',
      notes: '',
      ktpFile: null,
      kkFile: null,
      poLeasingFile: null,
      paymentProofFile: null,
      mediatorKtpFile: null,
      shareLocation: '',
    });
    openPage('Input SPK');
  };

  const saveSpk = async (status) => {
    const dateCode = form.date.replaceAll('-', '');
    const number = getNextSpkNumber(dateCode, spks);
    const spkNumber = `SPK-WAM-${dateCode}-${number}`;
    const isIndent = form.deliveryOrderStatus === 'INDENT';
    const selectedStock = availableSpkStock.find((stock) => stock.selection === form.stockSelection);
    const selectedUnit = selectedStock?.stockKind === 'unit' ? selectedStock : null;
    const selectedIntake = selectedStock?.stockKind === 'intake' ? selectedStock : null;
    if (status === 'SUBMITTED' && !isIndent && !selectedStock) {
      setNotice('Pilih motor dan warna yang tersedia sebelum submit SPK.');
      return;
    }
    if (status === 'SUBMITTED' && isIndent && (!form.motorKey || !form.color)) {
      setNotice('Pilih model dan warna motor inden sebelum submit SPK.');
      return;
    }
    const dateLabel = new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(`${form.date}T00:00:00`));
    const newSpk = {
      id: spkNumber,
      spkNumber,
      customer: form.customer || 'Customer baru',
      motor: form.motor || [selectedStock?.brand, selectedStock?.model, selectedStock?.specification]
        .filter(Boolean).join(' ') || 'Motor belum dipilih',
      sales: isDealerSalesRole(activeUser.role)
        ? activeUser.name
        : dealerSalespeople.find((person) => person.id === form.salesUserId)?.name
          || form.sales || 'Belum ditentukan',
      salesUserId: isDealerSalesRole(activeUser.role) ? activeUser.id : form.salesUserId,
      unitId: selectedUnit?.id || '',
      stockIntakeId: selectedIntake?.id || '',
      amount: Number(form.otr) || 0,
      otrPrice: Number(form.otr) || 0,
      customerNik: '',
      customerPhone: form.whatsapp,
      customerAddress: form.address,
      brand: selectedStock?.brand || (isIndent ? 'Honda' : ''),
      model: selectedStock?.model || form.motor,
      specification: selectedStock?.specification || form.type,
      color: selectedStock?.color || form.color,
      year: selectedStock?.modelYear || form.year,
      frameNumber: selectedUnit?.frameNumber || form.frameNumber,
      engineNumber: selectedUnit?.engineNumber || form.engineNumber,
      details: {
        date: form.date,
        deliveryOrderStatus: form.deliveryOrderStatus,
        occupation: form.occupation,
        socialMedia: form.socialMedia,
        email: form.email,
        marketing: form.sales,
        stnkName: form.stnkName,
        motor: form.motor,
        specification: form.type,
        modelYear: form.year,
        color: form.color,
        purchaseType: form.purchaseType,
        paymentType: form.purchaseType === 'TUNAI' ? 'CASH' : 'CREDIT',
        leasing: form.purchaseType === 'TUNAI' ? '' : form.purchaseType,
        program: form.promo,
        promo: form.promo,
        orderSource: form.orderSource,
        otrPrice: form.otr,
        dpPricelist: form.dpPricelist,
        downPayment: form.depositPaid,
        tenor: form.tenor,
        installment: form.installment,
        discount: form.discount,
        mediatorName: form.mediatorName,
        mediatorFee: form.mediatorFee,
        depositPaid: form.depositPaid,
        bookingFee: form.bookingFee,
        paymentMethod: form.paymentMethod,
        shippingMethod: form.shippingMethod,
        ownershipCount: form.ownershipCount,
        notes: form.notes,
        shareLocation: form.shareLocation,
        receiptAmount: form.depositPaid,
        receiptCity: selectedStock?.branchName || '',
        receiptNote: form.notes,
      },
      status,
      date: dateLabel,
    };

    if (status === 'SUBMITTED' && isAuthenticated) {
      try {
        const requestBody = new FormData();
        requestBody.append('unitId', selectedUnit?.id || '');
        requestBody.append('stockIntakeId', selectedIntake?.id || '');
        requestBody.append('customerName', form.customer);
        requestBody.append('customerNik', '');
        requestBody.append('customerPhone', form.whatsapp);
        requestBody.append('customerAddress', form.address);
        requestBody.append('salesUserId', isDealerSalesRole(activeUser.role) ? activeUser.id : form.salesUserId);
        requestBody.append('details', JSON.stringify(newSpk.details));
        [
          ['ktpFile', 'ktp'],
          ['kkFile', 'kk'],
          ['poLeasingFile', 'poLeasing'],
          ['paymentProofFile', 'paymentProof'],
          ['mediatorKtpFile', 'mediatorKtp'],
        ].forEach(([field, attachmentName]) => {
          if (form[field]) requestBody.append(attachmentName, form[field]);
        });
        const response = await fetch('/api/dealer-motor/spks', {
          method: 'POST',
          body: requestBody,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'SPK tidak dapat disimpan.');
        if (!result.spk?.id || !result.spk?.spkNumber) throw new Error('Data SPK dari server tidak valid.');
        if (!isIndent && (!result.unit?.id || !result.unitStatus?.stockStatus || !result.movement?.id)) {
          throw new Error('Status stok motor dari server tidak valid.');
        }
        setSpks((current) => [result.spk, ...current]);
        const receipt = {
          receiptNumber: `KWB${dateCode.slice(2, 6)}.${String(motorReceipts.filter((entry) => entry.date === form.date).length + 1).padStart(5, '0')}`,
          spkNumber: result.spk.spkNumber,
          unitId: result.spk.unitId,
          date: form.date,
          dateLabel,
          city: result.spk.branchName || selectedStock?.branchName || '',
          customer: form.customer,
          whatsapp: form.whatsapp,
          amount: Number(form.depositPaid),
          motor: result.spk.motor,
          frameNumber: result.spk.frameNumber,
          engineNumber: result.spk.engineNumber,
          year: result.spk.year,
          color: result.spk.color,
          stnkName: form.stnkName.trim(),
          address: form.address,
          note: form.notes.trim() || `Pembayaran ${form.customer}`,
        };
        setMotorReceipts((current) => [receipt, ...current]);
        if (result.unit?.id) {
          setDealerMotorUnits((current) => current.some((unit) => unit.id === result.unit.id)
            ? current.map((unit) => (
              unit.id === result.unit.id ? { ...unit, ...result.unit } : unit
            ))
            : [result.unit, ...current]);
        }
        if (result.intake) {
          setDealerMotorIntakes((current) => current.map((intake) => (
            intake.id === result.intake.id ? { ...intake, ...result.intake } : intake
          )));
        }
        if (result.movement?.id) {
          setDealerMotorMovements((current) => [result.movement, ...current]);
        }
        openPage(activeUser.permissions.includes('spkViewAll') ? 'Semua SPK' : 'SPK Saya');
        setNotice(`${result.spk.spkNumber} berhasil disimpan dan menunggu verifikasi Admin.`);
        return;
      } catch (error) {
        setNotice(error.message);
        return;
      }
    }

    if (status === 'SUBMITTED') {
      const dateReceipts = motorReceipts.filter((receipt) => receipt.date === form.date).length;
      const receipt = {
        receiptNumber: `KWB${dateCode.slice(2, 6)}.${String(dateReceipts + 1).padStart(5, '0')}`,
        spkNumber: newSpk.id,
        date: form.date,
        dateLabel,
        city: selectedStock?.branchName || '',
        customer: form.customer,
        whatsapp: form.whatsapp,
        amount: Number(form.depositPaid),
        motor: form.motor,
        frameNumber: form.frameNumber.trim(),
        engineNumber: form.engineNumber.trim(),
        year: form.year,
        color: form.color,
        stnkName: form.stnkName.trim(),
        address: form.address,
        note: form.notes.trim() || `Pembayaran ${form.customer}`,
      };
      setMotorReceipts((current) => [receipt, ...current]);
    }

    setSpks((current) => [newSpk, ...current]);
    openPage(activeUser.permissions.includes('spkViewAll') ? 'Semua SPK' : 'SPK Saya');
    setNotice(`${newSpk.spkNumber} berhasil disimpan sebagai ${status.toLowerCase()}.`);
  };

  const transitionSpk = async (spk, permission, allowedStatuses, nextStatus, actionLabel) => {
    if (!activeUser.permissions.includes(permission)) {
      setNotice('Akun ini tidak memiliki hak akses untuk tindakan tersebut.');
      return;
    }
    if (!allowedStatuses.includes(spk.status)) {
      setNotice(`Status ${spk.spkNumber || spk.id} sudah berubah dan tidak dapat ${actionLabel.toLowerCase()}.`);
      return;
    }
    if (isAuthenticated) {
      try {
        const action = nextStatus === 'APPROVAL SVP' ? 'verify' : 'approve';
        const response = await fetch(`/api/dealer-motor/spks/${spk.id}/${action}`, { method: 'PATCH' });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || `SPK tidak dapat ${actionLabel.toLowerCase()}.`);
        const changedStatus = result.spk?.status;
        if (!changedStatus) throw new Error('Status SPK dari server tidak valid.');
        setSpks((current) => current.map((item) => (
          item.id === spk.id ? {
            ...item,
            status: changedStatus,
            deliveryStatus: result.spk.deliveryStatus ?? item.deliveryStatus,
            waybillNumber: result.spk.waybillNumber ?? item.waybillNumber,
            waybillIssuedAt: result.spk.waybillIssuedAt ?? item.waybillIssuedAt,
          } : item
        )));
        setNotice(`${spk.spkNumber || spk.id} berhasil ${actionLabel.toLowerCase()}.`);
        return;
      } catch (error) {
        setNotice(error.message);
        return;
      }
    }
    setSpks((current) => current.map((item) => (
      item.id === spk.id && allowedStatuses.includes(item.status)
        ? nextStatus === 'DISETUJUI'
          ? {
            ...item,
            status: nextStatus,
            deliveryStatus: 'ready',
            waybillNumber: (item.spkNumber || item.id).replace(/^SPK-/, 'SJ-'),
            waybillIssuedAt: new Date().toISOString(),
          }
          : { ...item, status: nextStatus }
        : item
    )));
    setNotice(`${spk.spkNumber || spk.id} berhasil ${actionLabel.toLowerCase()}.`);
  };

  const verifySpk = (spk) => transitionSpk(
    spk,
    'spkVerify',
    ['SUBMITTED', 'VERIFIKASI ADMIN'],
    'APPROVAL SVP',
    'diverifikasi dan dikirim untuk approval SVP',
  );

  const approveSpk = (spk) => transitionSpk(
    spk,
    'spkApprove',
    ['APPROVAL SVP'],
    'DISETUJUI',
    'disetujui',
  );

  const assignIndentStock = async (spk) => {
    const unitId = spkStockAssignmentDrafts[spk.id];
    if (!unitId) {
      setSpkStockAssignmentError((current) => ({
        ...current,
        [spk.id]: 'Pilih unit stok yang sesuai terlebih dahulu.',
      }));
      return;
    }
    setSpkStockAssignmentError((current) => ({ ...current, [spk.id]: '' }));
    setSpkStockAssignmentSavingId(spk.id);
    try {
      const response = await fetch(`/api/dealer-motor/spks/${spk.id}/assign-stock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ unitId }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Unit stok tidak dapat ditautkan.');
      if (result.spk?.id !== spk.id || result.spk.unitId !== unitId || result.unit?.id !== unitId) {
        throw new Error('Data unit SPK dari server tidak valid.');
      }
      setSpks((current) => current.map((item) => (
        item.id === spk.id ? { ...item, ...result.spk } : item
      )));
      setDealerMotorUnits((current) => current.map((unit) => (
        unit.id === unitId ? { ...unit, ...result.unit } : unit
      )));
      if (result.movement?.id) {
        setDealerMotorMovements((current) => [result.movement, ...current]);
      }
      setSpkStockAssignmentDrafts((current) => ({ ...current, [spk.id]: '' }));
      setSpkStockAssignmentError((current) => ({ ...current, [spk.id]: '' }));
      setNotice(`Unit stok berhasil ditautkan ke ${spk.spkNumber || spk.id}.`);
    } catch (error) {
      setSpkStockAssignmentError((current) => ({
        ...current,
        [spk.id]: error.message,
      }));
    } finally {
      setSpkStockAssignmentSavingId('');
    }
  };

  const saveIndentPoDate = async (spk) => {
    if (!isAuthenticated || !activeUser.permissions.includes('unitManage')) {
      setIndentPoDateErrors((current) => ({
        ...current,
        [spk.id]: 'Akun ini tidak memiliki hak untuk mengubah tanggal PO.',
      }));
      return;
    }
    const poDate = indentPoDateDrafts[spk.id] ?? spk.details?.poDate ?? '';
    setIndentPoDateSavingId(spk.id);
    setIndentPoDateErrors((current) => ({ ...current, [spk.id]: '' }));
    try {
      const response = await fetch(`/api/dealer-motor/spks/${spk.id}/indent-po-date`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ poDate: poDate || null }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Tanggal PO tidak dapat disimpan.');
      if (result.spk?.id !== spk.id || (result.spk.poDate || '') !== poDate) {
        throw new Error('Data tanggal PO dari server tidak valid.');
      }
      setSpks((current) => current.map((item) => (
        item.id === spk.id
          ? { ...item, details: { ...item.details, poDate: result.spk.poDate || '' } }
          : item
      )));
      setIndentPoDateDrafts((current) => ({ ...current, [spk.id]: result.spk.poDate || '' }));
      setNotice(`Tanggal PO ${spk.spkNumber || spk.id} berhasil disimpan.`);
    } catch (error) {
      setIndentPoDateErrors((current) => ({ ...current, [spk.id]: error.message }));
    } finally {
      setIndentPoDateSavingId('');
    }
  };

  const openWaybillForSpk = (spk) => {
    setWaybillFocusSpkId(spk.id);
    openPage('Surat Jalan');
  };

  const assignWaybillStock = async (spk, unit) => {
    if (!activeUser.permissions.includes('unitManage')) {
      throw new Error('Akun ini tidak memiliki hak untuk mengganti unit stok pada SPK.');
    }
    if (!isAuthenticated) {
      setSpks((current) => current.map((item) => (
        item.id === spk.id
          ? {
            ...item,
            unitId: unit.id,
            brand: unit.brand,
            model: unit.model,
            specification: unit.specification,
            year: unit.modelYear,
            color: unit.color,
            frameNumber: unit.frameNumber,
            engineNumber: unit.engineNumber,
            pdiStatus: unit.pdiStatus,
            waybillDetails: {
              ...(item.waybillDetails || {}),
              vehicleName: [unit.brand, unit.model, unit.specification].filter(Boolean).join(' '),
              modelYear: String(unit.modelYear || ''),
              color: unit.color,
              frameNumber: unit.frameNumber,
              engineNumber: unit.engineNumber,
            },
          }
          : item
      )));
      setDealerMotorUnits((current) => current.map((item) => (
        item.id === unit.id
          ? { ...item, stockStatus: 'approved_for_delivery' }
          : item.id === spk.unitId ? { ...item, stockStatus: 'available' } : item
      )));
      return;
    }
    const response = await fetch(`/api/dealer-motor/spks/${spk.id}/waybill/assign-stock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ unitId: unit.id }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Unit stok pada SPK tidak dapat diganti.');
    if (result.spk?.id !== spk.id
      || result.spk.unitId !== unit.id
      || result.unit?.id !== unit.id
      || result.releasedUnit?.id !== spk.unitId
      || !Array.isArray(result.movements)) {
      throw new Error('Data unit pengganti dari server tidak valid.');
    }
    setSpks((current) => current.map((item) => (
      item.id === spk.id ? { ...item, ...result.spk } : item
    )));
    setDealerMotorUnits((current) => current.map((item) => (
      item.id === result.unit.id
        ? { ...item, ...result.unit }
        : item.id === result.releasedUnit.id
          ? { ...item, ...result.releasedUnit }
          : item
    )));
    setDealerMotorMovements((current) => [...result.movements, ...current]);
  };

  const saveWaybillDetails = async (spk, waybillDetails) => {
    if (!activeUser.permissions.includes('waybillManage')) {
      throw new Error('Akun ini tidak memiliki hak akses untuk mengelola surat jalan.');
    }
    if (!isAuthenticated) {
      const waybillNumber = spk.waybillNumber || (spk.spkNumber || spk.id).replace(/^SPK-/, 'SJ-');
      setSpks((current) => current.map((item) => (
        item.id === spk.id
          ? {
            ...item,
            waybillDetails,
            frameNumber: waybillDetails.frameNumber,
            engineNumber: waybillDetails.engineNumber,
            waybillNumber,
            waybillIssuedAt: new Date().toISOString(),
            waybillStatus: 'PENDING_APPROVAL',
            deliveryStatus: null,
          }
          : item
      )));
      setDealerMotorUnits((current) => current.map((unit) => (
        unit.id === spk.unitId
          ? {
            ...unit,
            frameNumber: waybillDetails.frameNumber,
            engineNumber: waybillDetails.engineNumber,
          }
          : unit
      )));
      return;
    }
    const isCorrection = spk.waybillStatus === 'PENDING_APPROVAL';
    const response = await fetch(`/api/dealer-motor/spks/${spk.id}/waybill`, {
      method: isCorrection ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ waybillDetails }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || 'Surat jalan tidak dapat disimpan.');
    if (result.spk?.id !== spk.id
      || !result.spk.waybillNumber
      || result.spk.waybillStatus !== 'PENDING_APPROVAL'
      || result.spk.deliveryStatus
      || !result.spk.waybillDetails
      || typeof result.spk.waybillDetails !== 'object') {
      throw new Error('Data surat jalan dari server tidak valid.');
    }
    setSpks((current) => current.map((item) => (
      item.id === spk.id
        ? {
          ...item,
          ...result.spk,
          frameNumber: result.spk.waybillDetails.frameNumber,
          engineNumber: result.spk.waybillDetails.engineNumber,
        }
        : item
    )));
    setDealerMotorUnits((current) => current.map((unit) => (
      unit.id === spk.unitId
        ? {
          ...unit,
          frameNumber: result.spk.waybillDetails.frameNumber,
          engineNumber: result.spk.waybillDetails.engineNumber,
        }
        : unit
    )));
    setNotice(isCorrection
      ? `Koreksi surat jalan ${result.spk.waybillNumber} berhasil disimpan.`
      : `Surat jalan ${result.spk.waybillNumber} menunggu persetujuan ADH.`);
  };

  const reviewWaybill = async (spk, action) => {
    let reason = '';
    if (action === 'reject') {
      const enteredReason = window.prompt('Alasan penolakan Surat Jalan');
      if (enteredReason === null) return;
      reason = enteredReason.trim();
      if (!reason) {
        setNotice('Alasan penolakan Surat Jalan wajib diisi.');
        return;
      }
    }
    if (!isAuthenticated) {
      setSpks((current) => current.map((item) => (
        item.id === spk.id
          ? {
            ...item,
            waybillStatus: action === 'approve' ? 'APPROVED' : 'REJECTED',
            waybillRejectionReason: action === 'reject' ? reason : '',
            deliveryStatus: action === 'approve' && item.pdiStatus === 'completed' ? 'ready' : null,
          }
          : item
      )));
      setNotice(action === 'approve'
        ? `Surat Jalan ${spk.waybillNumber} disetujui ADH.`
        : `Surat Jalan ${spk.waybillNumber} ditolak; Admin dapat mengajukan ulang.`);
      return;
    }
    try {
      const response = await fetch(`/api/dealer-motor/spks/${spk.id}/waybill/review`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, reason }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Keputusan Surat Jalan tidak dapat disimpan.');
      if (!result.spk?.waybillStatus
        || !['APPROVED', 'REJECTED'].includes(result.spk.waybillStatus)) {
        throw new Error('Status approval Surat Jalan dari server tidak valid.');
      }
      setSpks((current) => current.map((item) => (
        item.id === spk.id ? { ...item, ...result.spk } : item
      )));
      setPendingWaybillApprovalCount((current) => Math.max(0, current - 1));
      setNotice(action === 'approve'
        ? `Surat Jalan ${result.spk.waybillNumber} disetujui ADH.`
        : `Surat Jalan ${result.spk.waybillNumber} ditolak; Admin dapat mengajukan ulang.`);
    } catch (error) {
      setNotice(error.message);
    }
  };

  const updatePdi = async (unitId, action, note, identifiers, checklist) => {
    if (!activeUser.permissions.includes('pdiManage')) {
      throw new Error('Akun ini tidak memiliki hak akses PDI.');
    }
    let updatedUnit;
    let pdiResult;
    if (isAuthenticated) {
      const response = await fetch(`/api/dealer-motor/units/${unitId}/pdi`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          note,
          ...(identifiers || {}),
          ...(checklist ? { checklist } : {}),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Status PDI unit tidak dapat diperbarui.');
      if (!result.unit?.id || !['in_progress', 'completed'].includes(result.unit.pdiStatus)) {
        throw new Error('Data status PDI dari server tidak valid.');
      }
      if (action === 'complete' && (!result.unit.frameNumber || !result.unit.engineNumber)) {
        throw new Error('Nomor rangka dan mesin terverifikasi tidak diterima dari server.');
      }
      pdiResult = result;
      updatedUnit = result.unit;
    } else {
      updatedUnit = {
        id: unitId,
        pdiStatus: action === 'start' ? 'in_progress'
          : action === 'complete' ? 'completed'
            : dealerMotorUnits.find((unit) => unit.id === unitId)?.pdiStatus || 'in_progress',
        statusUpdatedAt: new Date().toISOString(),
        ...(checklist ? {
          pdiChecklist: checklist,
          pdiChecklistComplete: checklist.every((item) => item.result === 'yes'),
        } : {}),
      };
    }
    setDealerMotorUnits((current) => current.map((unit) => (
      unit.id === unitId ? { ...unit, ...updatedUnit } : unit
    )));
    setSpks((current) => current.map((item) => (
      item.unitId === unitId
        ? {
          ...item,
          pdiStatus: updatedUnit.pdiStatus,
          ...(pdiResult?.waybillDetails ? {
            waybillDetails: pdiResult.waybillDetails,
            deliveryStatus: pdiResult.deliveryStatus,
          } : {}),
          ...(action === 'complete' ? {
            frameNumber: updatedUnit.frameNumber,
            engineNumber: updatedUnit.engineNumber,
            waybillDetails: {
              ...(pdiResult?.waybillDetails || item.waybillDetails || {}),
              frameNumber: updatedUnit.frameNumber,
              engineNumber: updatedUnit.engineNumber,
            },
          } : {}),
        }
        : item
    )));
    setNotice(action === 'start' ? 'PDI unit dimulai.'
      : action === 'save_checklist' ? 'Checklist PDI Surat Jalan disimpan.'
        : 'PDI unit selesai.');
  };

  const rejectSpk = async (spk) => {
    const permission = spk.status === 'SUBMITTED' ? 'spkVerify' : 'spkApprove';
    if (!activeUser.permissions.includes(permission)) {
      setNotice('Akun ini tidak memiliki hak akses untuk menolak SPK pada tahap ini.');
      return;
    }
    if (!['SUBMITTED', 'APPROVAL SVP'].includes(spk.status)) {
      setNotice(`Status ${spk.spkNumber || spk.id} sudah berubah dan tidak dapat ditolak.`);
      return;
    }
    if (isAuthenticated) {
      try {
        const response = await fetch(`/api/dealer-motor/spks/${spk.id}/reject`, { method: 'PATCH' });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'SPK tidak dapat ditolak.');
        if (result.spk?.status !== 'DITOLAK') throw new Error('Status penolakan SPK dari server tidak valid.');
        setSpks((current) => current.map((item) => (
          item.id === spk.id ? { ...item, status: result.spk.status } : item
        )));
        if (result.spk.unitStatus?.stockStatus) {
          setDealerMotorUnits((current) => current.map((unit) => (
            unit.id === spk.unitId ? { ...unit, ...result.spk.unitStatus } : unit
          )));
        }
        setNotice(`${spk.spkNumber || spk.id} ditolak.`);
        return;
      } catch (error) {
        setNotice(error.message);
        return;
      }
    }
    setSpks((current) => current.map((item) => (
      item.id === spk.id ? { ...item, status: 'DITOLAK' } : item
    )));
    setDealerMotorUnits((current) => current.map((unit) => (
      unit.id === spk.unitId && unit.stockStatus === 'reserved'
        ? { ...unit, stockStatus: 'available', statusUpdatedAt: new Date().toISOString() }
        : unit
    )));
    setNotice(`${spk.spkNumber || spk.id} ditolak.`);
  };

  const editUserAccess = (user) => {
    setAccessDraft({
      ...user,
      permissions: filterPermissionsForRole(user.permissions, user.role, businessType, workspaceModules),
    });
  };

  const saveUserAccess = async () => {
    if (!accessDraft) return;
    if (activeUser.role !== 'OWNER' && ['OWNER', 'PLATFORM_OWNER'].includes(accessDraft.role)) {
      setNotice('Hanya Owner yang dapat mengubah akses akun Owner.');
      return;
    }
    if (activeUser.role !== 'OWNER' && accessDraft.role === 'SUPER ADMIN'
      && users.find((user) => user.id === accessDraft.id)?.role !== 'SUPER ADMIN') {
      setNotice('Hanya Owner yang dapat menetapkan peran Super Admin.');
      return;
    }
    const businessPermissions = filterPermissionsForRole(
      accessDraft.permissions,
      accessDraft.role,
      businessType,
      workspaceModules,
    );
    const savedAccessDraft = accessDraft.role === 'SUPER ADMIN'
      ? {
        ...accessDraft,
        permissions: businessPermissions.filter((permission) => !superAdminRestrictedPermissions.includes(permission)),
      }
      : { ...accessDraft, permissions: businessPermissions };
    if (isAuthenticated && !demoMode) {
      setAccessSaving(true);
      try {
        const response = await fetch(`/api/team/members/${encodeURIComponent(accessDraft.id)}/access`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            role: savedAccessDraft.role,
            permissions: savedAccessDraft.permissions,
            active: savedAccessDraft.active,
          }),
        });
        if (!response.ok) throw new Error(await getApiError(response, 'Pengaturan akses tidak dapat disimpan.'));
        const result = await response.json();
        if (!result.user || result.user.id !== accessDraft.id) {
          throw new Error('Server tidak mengembalikan data pengguna yang diperbarui.');
        }
        setUsers((current) => current.map((user) => (
          user.id === result.user.id ? { ...user, ...result.user } : user
        )));
        setNotice(`Pengaturan akses ${result.user.name} berhasil disimpan.`);
        setAccessDraft(null);
      } catch (error) {
        setNotice(error.message);
      } finally {
        setAccessSaving(false);
      }
      return;
    }
    setUsers((current) => current.map((user) => (
      user.id === accessDraft.id ? savedAccessDraft : user
    )));
    setNotice(`Pengaturan akses ${accessDraft.name} berhasil disimpan.`);
    setAccessDraft(null);
  };

  const setTeamMemberActive = async (user) => {
    if (!['OWNER', 'SUPER ADMIN'].includes(activeUser.role)
      || user.id === activeUser.id
      || ['OWNER', 'PLATFORM_OWNER'].includes(user.role)
      || ['pending', 'rejected'].includes(user.approvalStatus)) {
      setNotice('Akun ini tidak dapat diubah statusnya dari direktori karyawan.');
      return;
    }
    const active = !user.active;
    if (!window.confirm(`${active ? 'Aktifkan' : 'Nonaktifkan'} akun ${user.name}?`)) return;

    const permissions = filterPermissionsForRole(
      user.permissions ?? [],
      user.role,
      businessType,
      workspaceModules,
    ).filter((permission) => user.role !== 'SUPER ADMIN'
      || !superAdminRestrictedPermissions.includes(permission));
    setMemberDecisionBusy(user.id);
    setNotice('');
    try {
      if (isAuthenticated && !demoMode) {
        const response = await fetch(`/api/team/members/${encodeURIComponent(user.id)}/access`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ role: user.role, permissions, active }),
        });
        if (!response.ok) {
          throw new Error(await getApiError(response, 'Status akun tidak dapat diperbarui.'));
        }
        const result = await response.json();
        if (!result.user || result.user.id !== user.id) {
          throw new Error('Server tidak mengembalikan data pengguna yang diperbarui.');
        }
        setUsers((current) => current.map((member) => (
          member.id === result.user.id ? { ...member, ...result.user } : member
        )));
      } else {
        setUsers((current) => current.map((member) => (
          member.id === user.id ? { ...member, active } : member
        )));
      }
      setNotice(`Akun ${user.name} berhasil ${active ? 'diaktifkan' : 'dinonaktifkan'}.`);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setMemberDecisionBusy('');
    }
  };

  const saveSpkVerifier = async (event) => {
    event.preventDefault();
    if (!spkVerifierDraft) {
      setNotice('Pilih akun aktif dengan hak Verifikasi SPK.');
      return;
    }
    setDealerMotorWorkflowSettingsSaving(true);
    try {
      const response = await fetch('/api/dealer-motor/workflow-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ defaultSpkVerifierId: spkVerifierDraft }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Pengaturan verifikator SPK tidak dapat disimpan.');
      if (!result.settings?.defaultSpkVerifierId) {
        throw new Error('Server tidak mengembalikan pengaturan verifikator SPK.');
      }
      setDealerMotorWorkflowSettings(result.settings);
      setNotice(`Verifikator default SPK ditetapkan kepada ${result.settings.defaultSpkVerifierName} (${result.settings.defaultSpkVerifierRole}).`);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setDealerMotorWorkflowSettingsSaving(false);
    }
  };

  const createTeamMember = async (event) => {
    event.preventDefault();
    setNotice('');
    setNewUserSaving(true);
    try {
      const newUserPermissions = filterPermissionsForBusiness(
        rolePermissions[newUserDraft.role] || [],
        businessType,
        workspaceModules,
      );
      if (demoMode || !isAuthenticated) {
        const demoUser = {
          id: `demo-user-${Date.now()}`,
          name: newUserDraft.name.trim(),
          email: newUserDraft.email.trim().toLowerCase(),
          phone: newUserDraft.phone.trim(),
          role: newUserDraft.role,
          permissions: newUserDraft.role === 'SUPER ADMIN'
            ? newUserPermissions.filter((permission) => !superAdminRestrictedPermissions.includes(permission))
            : newUserPermissions,
          active: true,
          approvalStatus: 'approved',
          branchName: workspaceBranches.find((branch) => branch.id === newUserDraft.branchId)?.name || 'Cabang Utama',
        };
        setUsers((current) => [...current, demoUser]);
        setNotice(`Pengguna ${demoUser.name} berhasil dibuat pada pratinjau.`);
      } else {
        const response = await fetch('/api/team/members', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newUserDraft),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Pengguna tidak dapat dibuat.');
        if (!result.user?.id || result.user.email !== newUserDraft.email.trim().toLowerCase()) {
          throw new Error('Data pengguna dari server tidak valid.');
        }
        setUsers((current) => [...current.filter((user) => user.id !== result.user.id), result.user]);
        setNotice(`Pengguna ${result.user.name} berhasil dibuat.`);
      }
      setNewUserDraft({
        name: '',
        email: '',
        phone: '',
        role: 'ADMIN',
        branchId: '',
        password: '',
      });
    } catch (error) {
      setNotice(error.message);
    } finally {
      setNewUserSaving(false);
    }
  };

  const createEmployeeInvite = async (event) => {
    event.preventDefault();
    setNotice('');
    setInviting(true);
    try {
      const response = await fetch('/api/team/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: inviteRole,
          industryRole: industryRole || undefined,
          branchId: inviteBranchId || undefined,
        }),
      });
      if (!response.ok) {
        setNotice(await getApiError(response, 'Link pendaftaran tidak dapat dibuat.'));
        return;
      }
      const result = await response.json();
      if (!result.inviteUrl) {
        setNotice('Server tidak mengembalikan link pendaftaran karyawan.');
        return;
      }
      setInviteUrl(result.inviteUrl);
      setNotice('Link pendaftaran karyawan berhasil dibuat.');
    } catch {
      setNotice('Layanan undangan tidak tersedia. Pastikan server aplikasi sudah terhubung.');
    } finally {
      setInviting(false);
    }
  };

  const decideTeamMember = async (user, decision) => {
    setMemberDecisionBusy(user.id);
    setNotice('');
    try {
      const response = await fetch(`/api/team/members/${user.id}/approval`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      });
      if (!response.ok) throw new Error(await getApiError(response, 'Status pendaftaran tidak dapat diperbarui.'));
      const result = await response.json();
      setUsers((current) => current.map((member) => (
        member.id === result.user.id ? { ...member, ...result.user } : member
      )));
      setNotice(decision === 'approve'
        ? `Pendaftaran ${user.name} disetujui.`
        : `Pendaftaran ${user.name} ditolak.`);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setMemberDecisionBusy('');
    }
  };

  const finishAuthentication = (result, registrationPayload) => {
    const user = {
      ...result.user,
      permissions: Array.isArray(result.user.permissions)
        ? result.user.permissions
        : rolePermissions[result.user.role] ?? [],
      active: true,
    };
    const targetWorkspaceUrl = result.business?.workspaceUrl;
    if (targetWorkspaceUrl
      && ['kelolausaha.store', 'www.kelolausaha.store'].includes(window.location.hostname.toLowerCase())) {
      const target = new URL(targetWorkspaceUrl);
      if (target.hostname !== window.location.hostname.toLowerCase()) {
        window.location.assign(`${target.origin}${window.location.pathname}${window.location.search}${window.location.hash}`);
        return;
      }
    }
    setUsers([user]);
    setActiveUserId(user.id);
    setDealerMotorUnits([]);
    setDealerMotorIntakes([]);
    setDealerMotorMovements([]);
    setSpks([]);
    setBusinessCustomers([]);
    setLaundryOrders([]);
    setWorkspaceBranches([]);
    const businessName = result.business?.name || (user.role === 'PLATFORM_OWNER' ? 'KelolaUsaha.store' : workspaceName);
    const orderWorkspaceKey = result.business?.id || businessName;
    setWorkspaceName(businessName);
    setWorkspaceSlug(result.business?.slug || new URL(targetWorkspaceUrl || window.location.href).hostname.split('.')[0]);
    setBusinessProfile({
      name: businessName,
      address: '',
      phone: '',
      logoUrl: typeof result.business?.themeSettings?.logoUrl === 'string'
        ? result.business.themeSettings.logoUrl
        : '',
      qrisUrl: typeof result.business?.themeSettings?.qrisUrl === 'string'
        ? result.business.themeSettings.qrisUrl
        : '',
      spkBannerUrl: typeof result.business?.themeSettings?.spkBannerUrl === 'string'
        ? result.business.themeSettings.spkBannerUrl
        : '',
    });
    setWorkspaceUrl(targetWorkspaceUrl || '');
    setRestaurantOrderWorkspaceKey(orderWorkspaceKey);
    try {
      const savedOrders = JSON.parse(localStorage.getItem(`ku:restaurant-orders:${orderWorkspaceKey}`) || '[]');
      if (!Array.isArray(savedOrders)) throw new Error('Format data pesanan tidak valid.');
      setRestaurantOrders(savedOrders);
    } catch (error) {
      setNotice(`Pesanan tersimpan tidak dapat dimuat: ${error.message}`);
    }
    setIsAuthenticated(true);
    setNeedsBusinessSetup(user.role === 'OWNER' && !result.business);
    setDemoMode(false);
    setBillingData(user.role === 'OWNER' && result.business?.subscription ? { business: result.business } : null);
    const nextBusinessType = result.business?.type
      || result.business?.businessType
      || registrationPayload?.businessType
      || 'dealer_motor';
    const knownBusinessType = businessTypes[nextBusinessType] ? nextBusinessType : 'dealer_motor';
    setBusinessType(knownBusinessType);
    const activeModules = getWorkspaceModulesForBusiness(
      knownBusinessType,
      result.business?.modules || registrationPayload?.modules,
    );
    setWorkspaceModules(activeModules);
    setWorkspaceModuleDraft(activeModules);
    setPriceItems(priceCatalogs[knownBusinessType]);
    setAuthView(null);
    const defaultPage = user.role === 'PLATFORM_OWNER' ? 'Semua Usaha' : 'Dashboard';
    const requestedPage = pageFromHash();
    const requestedPageAllowed = requestedPage === 'Dashboard'
      ? user.permissions.includes('dashboard')
      : requestedPage === 'Pusat Bantuan'
        ? true
        : getUserMenus(user).some(([label]) => label === requestedPage);
    const landingPage = requestedPage && requestedPageAllowed ? requestedPage : defaultPage;
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/${encodeURIComponent(landingPage)}`);
    setActivePage(landingPage);
  };

  const saveWorkspaceStructure = async () => {
    if (!workspaceModuleDraft.includes('dashboard')) {
      setNotice('Dashboard wajib tetap aktif pada workspace.');
      return;
    }
    if (['dealer_motor', 'dealer_vehicle'].includes(businessType)
      && !workspaceModuleDraft.includes('vehicles')) {
      setNotice('Modul stok kendaraan wajib aktif agar unit dealer dapat ditampilkan.');
      return;
    }
    setWorkspaceModulesSaving(true);
    try {
      if (isAuthenticated) {
        const response = await fetch('/api/operations/modules', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ modules: workspaceModuleDraft }),
        });
        if (!response.ok) {
          setNotice(await getApiError(response, 'Struktur workspace tidak dapat disimpan.'));
          return;
        }
      }
      setWorkspaceModules([...workspaceModuleDraft]);
      setNotice('Struktur workspace berhasil diperbarui.');
    } catch {
      setNotice('Struktur workspace tidak dapat disimpan. Periksa koneksi server.');
    } finally {
      setWorkspaceModulesSaving(false);
    }
  };

  const togglePermission = (permissionId) => {
    if (getRequiredPermissionsForRole(accessDraft?.role, businessType).includes(permissionId)) return;
    setAccessDraft((current) => ({
      ...current,
      permissions: current.permissions.includes(permissionId)
        ? current.permissions.filter((permission) => permission !== permissionId)
        : [...current.permissions, permissionId],
    }));
  };

  const activeUser = users.find((user) => user.id === activeUserId) ?? users[0];
  const role = activeUser.role;
  const openSupport = (ticketId = null) => {
    setSupportName(activeUser.name || '');
    setSupportEmail(activeUser.email || '');
    if (ticketId) {
      setSupportStartNew(false);
      loadSupportConversation(ticketId, activeUser.email || supportEmail)
        .catch((error) => setSupportError(error.message));
    } else {
      setSupportActiveTicket(null);
      setSupportMessages([]);
    }
    setSupportStartNew(false);
    setSupportError('');
    setSupportNotice('');
    setHelpOpen(false);
    openPage('Pusat Bantuan');
  };
  const ownerTrialEnd = activeUser.role === 'OWNER'
    && billingData?.business?.subscription?.status === 'trial'
    ? billingData.business.subscription.trialEndsAt
    : null;
  const ownerTrialCountdown = ownerTrialEnd ? getCountdown(ownerTrialEnd, countdownNow) : null;
  const activeThemeColors = getThemeColors(themeSettings, systemDarkMode);
  const activeDashboardMode = activeThemeColors.mode;
  const activeThemeStyle = {
    '--theme-primary': activeThemeColors.primary,
    '--theme-secondary': activeThemeColors.secondary,
    '--theme-accent': activeThemeColors.accent,
    '--theme-background': activeThemeColors.background,
    '--theme-surface': activeThemeColors.surface,
    '--theme-sidebar': activeThemeColors.sidebar,
    '--theme-header': activeThemeColors.header,
    '--theme-text': activeThemeColors.text,
    '--theme-text-muted': activeThemeColors.textMuted,
    '--theme-border': activeThemeColors.border,
    '--theme-font-family': themeSettings.fontFamily,
    '--theme-font-size': `${themeSettings.fontSize}px`,
    '--theme-font-weight': themeSettings.fontWeight,
    '--theme-title-size': `${themeSettings.titleSize}px`,
    '--theme-menu-font-size': `${themeSettings.menuTextSize}px`,
    '--theme-line-height': themeSettings.lineHeight,
    '--theme-header-height': `${themeSettings.headerHeight}px`,
    '--theme-card-radius': `${themeSettings.cardRadius}px`,
    '--theme-button-radius': `${themeSettings.buttonRadius}px`,
    '--theme-button-height': `${themeSettings.buttonHeight}px`,
    '--theme-button-font-size': `${themeSettings.buttonTextSize}px`,
    '--theme-sidebar-active-radius': `${themeSettings.sidebarActiveRadius}px`,
    '--theme-stat-card-columns': themeSettings.statCardColumns,
    '--theme-content-width': `${themeSettings.contentWidth}px`,
    '--theme-content-padding': `${themeSettings.contentPadding}px`,
    '--theme-component-gap': `${themeSettings.componentGap}px`,
    '--theme-sidebar-icon-size': `${themeSettings.sidebarIconSize}px`,
    '--theme-sidebar-menu-gap': `${themeSettings.sidebarMenuGap}px`,
    '--theme-button-secondary': themeSettings.buttonSecondaryColor,
    '--theme-button-hover': themeSettings.buttonHoverColor || activeThemeColors.primary,
    '--theme-card-padding': `${themeSettings.cardPadding}px`,
    '--printer-thermal-width': printerSettings.paperWidth === '58' ? '48mm' : '76mm',
  };
  const updateThemeDraft = (nextSettings) => {
    themeDraftDirtyRef.current = true;
    setThemeDraft(nextSettings);
    setThemeDraftDirty(true);
  };
  const workspaceLogoUrl = themeSettings.logoUrl || themeSettings.dashboardLogoUrl;
  const receiptSettings = {
    ...defaultThemeSettings.receiptSettings,
    ...themeSettings.receiptSettings,
    logoUrl: workspaceLogoUrl,
  };
  const canManageTheme = activeUser.permissions.includes('themeManage');
  const activeReceiptAccent = receiptAccents.find(({ id }) => id === receiptSettings.accent) || receiptAccents[0];
  const availableAccessModules = accessModules.filter(({ id }) => (
    !platformAccessPermissions.has(id)
    && isPermissionAvailableForBusiness(id, businessType, workspaceModules)
  ));
  const sampleReceiptItems = priceItems.slice(0, 2).map((item) => ({
    ...item,
    quantity: businessType === 'laundry' ? 2 : 1,
  }));
  const sampleReceiptTotal = sampleReceiptItems.reduce((total, item) => total + item.price * item.quantity, 0);
  const sampleReceiptImage = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(createPosReceiptSvg({
    receiptType: businessType,
    receiptNumber: 'POS-20261123-0001',
    customer: 'Ani',
    customerPhone: businessType === 'laundry' ? '0812-3456-7890' : '',
    serviceName: businessType === 'laundry' ? 'Cuci komplit express' : '',
    createdAt: '2026-11-23T09:44:00.000Z',
    dueAt: businessType === 'laundry' ? '2026-11-24' : '',
    cashierName: businessType === 'laundry' ? 'Ayu' : '',
    items: sampleReceiptItems,
    total: sampleReceiptTotal,
    paymentStatus: 'LUNAS',
    paymentMethod: 'Tunai',
  }, workspaceName, receiptSettings).svg)}`;
  const canApproveSpk = ['dealer_motor', 'dealer_vehicle'].includes(businessType)
    && workspaceModules.includes('sales_orders')
    && activeUser.permissions.includes('spkApprove');
  const canVerifySpk = activeUser.permissions.includes('spkVerify')
    && (!isAuthenticated || demoMode
      || activeUser.id === dealerMotorWorkflowSettings?.defaultSpkVerifierId);
  const pendingApprovalCount = spks.filter((item) => item.status === 'APPROVAL SVP').length;
  const pendingWaybillCount = isAuthenticated && !demoMode
    ? pendingWaybillApprovalCount
    : spks.filter((item) => item.waybillStatus === 'PENDING_APPROVAL').length;
  const canApproveWaybill = ['dealer_motor', 'dealer_vehicle'].includes(businessType)
    && activeUser.permissions.includes('waybillApprove');
  const canManagePdi = ['dealer_motor', 'dealer_vehicle'].includes(businessType)
    && workspaceModules.includes('pdi')
    && activeUser.permissions.includes('pdiManage');
  const canReceiveRestaurantOrders = isAuthenticated
    && !demoMode
    && businessType === 'restaurant'
    && workspaceModules.includes('orders')
    && (activeUser.permissions.includes('posAccess')
      || activeUser.permissions.includes('waiterAccess'));
  const waiterPendingStatuses = new Set(['awaiting_waiter', 'waiter_confirmed', 'ready']);
  const pendingWaiterOrderCount = canReceiveRestaurantOrders
    ? restaurantOrders.filter((order) => waiterPendingStatuses.has(order.status)).length
    : 0;
  const pendingCashierOrderCount = canReceiveRestaurantOrders
    ? restaurantOrders.filter((order) => order.status === 'awaiting_cashier'
      || order.orderStatus === 'MENUNGGU APPROVAL KASIR').length
    : 0;
  const pendingRestaurantOrderCount = canReceiveRestaurantOrders
    ? (activeUser.permissions.includes('waiterAccess') ? pendingWaiterOrderCount : 0)
      + (activeUser.permissions.includes('posAccess') ? pendingCashierOrderCount : 0)
    : 0;
  const isWaiterOnly = activeUser.permissions.includes('waiterAccess')
    && !activeUser.permissions.includes('posAccess');
  const canConfirmWaiterOrders = activeUser.permissions.includes('waiterAccess')
    || ['OWNER', 'ADMIN', 'SUPER ADMIN'].includes(activeUser.role);
  const visibleRestaurantOrders = isWaiterOnly
    ? restaurantOrders.filter((order) => waiterPendingStatuses.has(order.status))
    : restaurantOrders;
  const canViewDealerMotorStock = workspaceModules.includes('vehicles')
    && ['unitManage', 'spkCreate', 'pdiManage'].some((permission) => (
      activeUser.permissions.includes(permission)
    ));
  const priorityPdiCount = dealerMotorUnits.filter((unit) => (
    unit.spkNumber && unit.pdiStatus !== 'completed'
  )).length;
  const menus = getMenusForWorkspaceModules(activeUser, workspaceModules, businessType).filter(([label]) => (
    (['dealer_motor', 'dealer_vehicle'].includes(businessType) || !dealerOnlyMenus.has(label))
    && (label !== 'Verifikasi SPK' || canVerifySpk)
    && (label !== 'Pesanan' || businessType === 'restaurant')
    && (label !== 'Layar Dapur' || businessType === 'restaurant')
    && (!['Pengiriman', 'Map Konsumen'].includes(label) || activeUser.role === 'DRIVER')
  )).filter(([label]) => label !== 'Aktivasi' || activeUser.role === 'OWNER')
    .filter(([label]) => !billingData?.business?.subscription
    || billingData.business.subscription.status !== 'expired'
    || ['Aktivasi', 'Dashboard', 'Profil Usaha', 'Pengaturan Nota'].includes(label));
  const newTransactionPage = businessType === 'laundry' ? 'Transaksi Baru' : 'Kasir';
  const isDealerPosWorkspace = workspaceSlug === 'wijaya-abadi-mulia'
    || window.location.hostname.toLowerCase().split('.')[0] === 'wijaya-abadi-mulia';
  const menuSections = [
    { title: 'UTAMA', labels: ['Dashboard'] },
    { title: 'OPERASIONAL', labels: ['Transaksi Baru', 'Kasir', 'Menu Digital', 'Input Pesanan', 'Pesanan', 'Layar Dapur', 'Daftar Harga', 'Transaksi', 'Status Cucian', 'Nota Digital', 'Aktivasi', 'Input SPK', 'SPK', 'Semua SPK', 'SPK Saya', 'Data Inden', 'Pengajuan', 'Follow Up', 'Verifikasi SPK', 'Approval', 'Approval Surat Jalan', 'Kumpulan Surat Jalan', 'Surat Jalan', 'Jadwal Pengiriman', 'Pengiriman', 'Map Konsumen'] },
    { title: 'KEUANGAN', labels: ['Pembukuan'] },
    { title: 'PENGELOLAAN STOK', labels: [stockManagementMenu, ...stockSubmenuItems.map(({ label }) => label)] },
    { title: 'ORGANISASI', labels: ['Semua Unit', 'Unit Dealer', 'Unit & Motor', 'Motor', 'PDI', 'Customer', 'Sales', 'Leasing', 'Dokumen', 'User Management', 'Pengelolaan Akses', 'Log Aktivitas', 'Cabang'] },
    { title: 'KARYAWAN', labels: ['Absensi'] },
    { title: 'LAPORAN', labels: ['Laporan Penjualan', 'Performance', 'Target'] },
    { title: 'PLATFORM', labels: ['Semua Usaha', 'Pusat Bantuan'] },
    { title: 'PENGATURAN', labels: ['Profil Usaha', 'Struktur Workspace', 'Tampilan Dashboard', 'Pengaturan Nota', 'Pengaturan Notifikasi', 'WhatsApp'] },
  ].map((section) => ({
    ...section,
    items: menus.filter(([label]) => section.labels.includes(label)),
  })).filter((section) => section.items.length > 0);
  const workspaceQuickLinks = [
    { page: 'Struktur Workspace', label: 'Struktur Workspace', description: 'Modul dan pengaturan workspace', icon: '☷' },
    { page: 'Profil Usaha', label: 'Pengaturan Usaha', description: 'Nama, alamat, kontak, logo, dan QRIS', icon: '⌂' },
    { page: 'Pengaturan Nota', label: 'Pengaturan POS', description: 'Atur nota, printer thermal, dan koneksi Bluetooth', icon: '▧' },
    { page: 'Tampilan Dashboard', label: 'Tampilan Dashboard', description: 'Tema, warna, dan layout dashboard', icon: '◐' },
    { page: 'Pengaturan Notifikasi', label: 'Pengaturan Notifikasi', description: 'Atur peringatan pesanan untuk akun ini', icon: '♧' },
    { page: newTransactionPage, label: businessType === 'laundry' ? 'Transaksi Baru' : 'Buka POS / Kasir', description: 'Catat penjualan dan transaksi', icon: '＋' },
    { page: 'Stok', label: 'Stok Unit', description: 'Lihat dan kelola stok barang atau unit', icon: '▦' },
    { page: 'User Management', label: 'Pengguna & Tim', description: 'Anggota, undangan, dan peran tim', icon: '♧' },
    { page: 'Pengelolaan Akses', label: 'Hak Akses', description: 'Izin dan akses pengguna', icon: '♙' },
    {
      page: 'Cabang',
      label: isDealerPosWorkspace ? 'Pembuatan POS' : 'Cabang & Lokasi',
      description: isDealerPosWorkspace ? 'Buat dan kelola lokasi POS' : 'Kelola lokasi usaha',
      icon: '⌖',
    },
    { page: 'Aktivasi', label: 'Paket & Aktivasi', description: 'Status dan paket workspace', icon: '◷' },
  ].filter(({ page }) => menus.some(([label]) => label === page));
  const heading = isDealerPosWorkspace && activePage === 'Cabang' ? 'Pembuatan POS' : activePage;
  const visibleSpks = activePage === 'Approval'
    ? spks.filter((item) => item.status === 'APPROVAL SVP')
    : activePage === 'Approval Surat Jalan'
      ? spks.filter((item) => ['PENDING_APPROVAL', 'APPROVED'].includes(item.waybillStatus))
      : activePage === 'Kumpulan Surat Jalan'
        ? spks.filter((item) => item.waybillNumber)
      : activePage === 'Jadwal Pengiriman'
        ? spks.filter((item) => (
          item.waybillStatus === 'APPROVED' && item.deliveryStatus === 'ready' && item.waybillNumber
        ))
      : spks;
  const indentGroups = [...spks
    .filter((item) => item.details?.deliveryOrderStatus === 'INDENT')
    .reduce((groups, item) => {
      const motor = item.motor || item.details?.motor || 'Motor belum dipilih';
      groups.set(motor, [...(groups.get(motor) || []), item]);
      return groups;
    }, new Map())]
    .map(([motor, items]) => [
      motor,
      items.sort((left, right) => String(left.details?.date || '').localeCompare(String(right.details?.date || ''))),
    ])
    .sort(([left], [right]) => left.localeCompare(right, 'id'));

  useEffect(() => {
    if ((!helpOpen && activePage !== 'Pusat Bantuan') || activeUser.role === 'PLATFORM_OWNER') return undefined;
    let cancelled = false;
    fetch('/api/support/contact')
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Email tim support tidak tersedia.');
        if (!result.email) throw new Error('Email tim support belum dikonfigurasi.');
        if (!cancelled) setSupportContactEmail(result.email);
      })
      .catch((error) => {
        if (!cancelled) setSupportError(error.message);
      });
    return () => {
      cancelled = true;
    };
  }, [activePage, activeUser.role, helpOpen]);

  useEffect(() => {
    const isPlatformSupportOwner = isAuthenticated && activeUser.role === 'PLATFORM_OWNER';
    const shouldConnect = !demoMode && (
      activePage === 'Pusat Bantuan'
      || helpOpen
      || (isAuthenticated && !isPlatformSupportOwner)
    );
    const requesterEmail = String(supportEmail || (isAuthenticated ? activeUser.email : '') || '')
      .trim()
      .toLowerCase();
    if (!shouldConnect || (!isPlatformSupportOwner && !requesterEmail)) {
      setSupportRealtimeConnected(false);
      return undefined;
    }

    let cancelled = false;
    const socket = io({
      path: '/api/socket.io',
      withCredentials: true,
    });
    const joinSupport = () => {
      socket.emit(
        'support:join',
        isPlatformSupportOwner ? {} : { email: requesterEmail },
        (result) => {
          if (!cancelled) {
            setSupportRealtimeConnected(Boolean(result?.ok));
            if (!result?.ok) {
              setSupportError(result?.message || 'Koneksi percakapan bantuan ditolak.');
            }
          }
        },
      );
    };
    const refreshConversation = (payload) => {
      const ticketId = String(payload?.ticketId || '');
      if (!ticketId) return;
      if (isPlatformSupportOwner) {
        loadOwnerSupportTickets().catch((error) => {
          if (!cancelled) setSupportError(error.message);
        });
        if (supportOwnerTicket?.id === ticketId) {
          openOwnerSupportTicket(ticketId).catch((error) => {
            if (!cancelled) setSupportError(error.message);
          });
        }
      } else {
        loadSupportTickets(requesterEmail).catch((error) => {
          if (!cancelled) setSupportError(error.message);
        });
        if (supportActiveTicket?.id === ticketId) {
          loadSupportConversation(ticketId, requesterEmail).catch((error) => {
            if (!cancelled) setSupportError(error.message);
          });
        }
      }
    };

    socket.on('connect', () => {
      if (cancelled) return;
      joinSupport();
    });
    socket.on('disconnect', () => {
      if (!cancelled) setSupportRealtimeConnected(false);
    });
    socket.on('connect_error', (error) => {
      if (!cancelled) {
        setSupportRealtimeConnected(false);
        console.error('Koneksi real-time Pusat Bantuan gagal:', error.message);
      }
    });
    socket.on('support:updated', refreshConversation);
    socket.on('support:ticket-created', refreshConversation);

    return () => {
      cancelled = true;
      socket.disconnect();
      setSupportRealtimeConnected(false);
    };
  }, [
    activePage,
    activeUser.email,
    activeUser.role,
    demoMode,
    helpOpen,
    isAuthenticated,
    supportActiveTicket?.id,
    supportEmail,
    supportOwnerTicket?.id,
  ]);

  useEffect(() => {
    if (!isAuthenticated || activeUser.role === 'PLATFORM_OWNER') {
      setSupportUnreadTickets([]);
      return undefined;
    }
    const email = String(supportEmail || activeUser.email || '').trim().toLowerCase();
    if (!email) return undefined;
    let cancelled = false;
    const refreshSupportNotifications = async () => {
      try {
        const response = await fetch(`/api/support/tickets?email=${encodeURIComponent(email)}`);
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Notifikasi bantuan tidak dapat dimuat.');
        if (cancelled) return;
        const unreadTickets = result.tickets.filter((ticket) => Number(ticket.unread_owner_count) > 0
          && !(activePage === 'Pusat Bantuan' && ticket.id === supportActiveTicket?.id));
        setSupportUnreadTickets(unreadTickets);
      } catch (error) {
        if (!cancelled && (helpOpen || activePage === 'Pusat Bantuan')) setSupportError(error.message);
      }
    };
    refreshSupportNotifications();
    const timer = window.setInterval(refreshSupportNotifications, 10000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activePage, activeUser.email, activeUser.role, helpOpen, isAuthenticated, supportActiveTicket?.id, supportEmail]);

  useEffect(() => {
    if (activePage !== 'Pusat Bantuan' || activeUser.role === 'PLATFORM_OWNER'
      || !(supportEmail || activeUser.email)) return undefined;
    let cancelled = false;
    const email = supportEmail || activeUser.email;
    if (!supportEmail) setSupportEmail(email);
    if (!supportName && activeUser.name) setSupportName(activeUser.name);
    const refreshSupportCenter = async () => {
      try {
        const ticketsResponse = await fetch(`/api/support/tickets?email=${encodeURIComponent(email)}`);
        const ticketsResult = await ticketsResponse.json();
        if (!ticketsResponse.ok) throw new Error(ticketsResult.message || 'Daftar percakapan bantuan tidak dapat dimuat.');
        if (cancelled) return;
        setSupportTickets(ticketsResult.tickets);

        const selectedTicket = ticketsResult.tickets.find((ticket) => ticket.id === supportActiveTicket?.id)
          || (!supportStartNew ? ticketsResult.tickets[0] : null);
        if (!selectedTicket) {
          if (!supportStartNew && supportActiveTicket?.id) {
            setSupportActiveTicket(null);
            setSupportMessages([]);
          }
          return;
        }

        const response = await fetch(
          `/api/support/tickets/${selectedTicket.id}?email=${encodeURIComponent(email)}`,
        );
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Percakapan bantuan tidak dapat dimuat.');
        if (!cancelled) {
          setSupportActiveTicket(result.ticket);
          setSupportMessages(result.messages);
          if (isAuthenticated && Number(selectedTicket.unread_owner_count) > 0) {
            await markSupportTicketRead(selectedTicket.id, email);
          }
        }
      } catch (error) {
        if (!cancelled) setSupportError(error.message);
      }
    };
    refreshSupportCenter();
    const timer = window.setInterval(refreshSupportCenter, 10000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activePage, activeUser.email, activeUser.name, activeUser.role, isAuthenticated, supportActiveTicket?.id, supportEmail, supportStartNew, supportName]);

  useEffect(() => {
    const pageIsAllowed = activePage === 'Dashboard'
      ? activeUser.permissions.includes('dashboard')
      : activePage === 'Pusat Bantuan'
        ? true
        : menus.some(([label]) => label === activePage);
    if (!pageIsAllowed) {
      const fallbackPage = menus[0]?.[0] ?? 'Dashboard';
      setActivePage(fallbackPage);
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/${encodeURIComponent(fallbackPage)}`);
    }
  }, [activePage, activeUser, menus]);

  useEffect(() => {
    setInviteRole(activeUser.role === 'OWNER' ? 'SUPER ADMIN' : 'ADMIN');
  }, [activeUser.id, activeUser.role]);

  useEffect(() => {
    if (!inviteBranchId) {
      const primaryBranch = workspaceBranches.find((branch) => branch.isPrimary);
      if (primaryBranch) setInviteBranchId(primaryBranch.id);
    }
  }, [inviteBranchId, workspaceBranches]);

  useEffect(() => {
    if (activeUser.role !== 'OWNER' || !ownerTrialEnd) return undefined;
    const timer = window.setInterval(() => setCountdownNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeUser.role, ownerTrialEnd]);

  useEffect(() => {
    let cancelled = false;
    const restoreSession = async () => {
      try {
        const response = await fetch('/api/auth/session');
        if (response.status === 401) return;
        if (!response.ok) throw new Error(await getApiError(response, 'Sesi akun tidak dapat dipulihkan.'));
        const result = await response.json();
        if (!cancelled) finishAuthentication(result);
      } catch (error) {
        if (!cancelled) setSessionMessage(`Status akun tidak dapat diperiksa: ${error.message}`);
      }
    };
    restoreSession();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated || demoMode) return undefined;
    let cancelled = false;
    const refreshSessionUser = async () => {
      try {
        const response = await fetch('/api/auth/session');
        if (response.status === 401) return;
        if (!response.ok) throw new Error(await getApiError(response, 'Peran akun tidak dapat diperbarui.'));
        const result = await response.json();
        if (!result.user) throw new Error('Data sesi terbaru tidak valid.');
        if (cancelled || result.user.id !== activeUser.id) return;
        const sessionUser = result.user;
        setUsers((current) => current.map((user) => (
          user.id === sessionUser.id
            ? {
              ...user,
              ...sessionUser,
              active: true,
              permissions: filterPermissionsForBusiness(
                Array.isArray(sessionUser.permissions)
                  ? sessionUser.permissions
                  : rolePermissions[sessionUser.role] ?? [],
                businessType,
                workspaceModules,
              ),
            }
            : user
        )));
      } catch (error) {
        if (!cancelled) setNotice(error.message);
      }
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') refreshSessionUser();
    };
    const refreshTimer = window.setInterval(refreshSessionUser, 60000);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [activeUser.id, businessType, demoMode, isAuthenticated, workspaceModules]);

  useEffect(() => {
    if (!isAuthenticated || demoMode || businessType !== 'restaurant'
      || !activeUser.permissions.some((permission) => ['posAccess', 'waiterAccess'].includes(permission))) {
      return undefined;
    }
    let cancelled = false;
    setOrderNotificationSettingsLoading(true);
    setOrderNotificationSettingsError('');
    const loadOrderNotificationSettings = async () => {
      try {
        const response = await fetch('/api/notifications/settings');
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Pengaturan notifikasi tidak dapat dimuat.');
        if (!result.settings || typeof result.settings !== 'object') {
          throw new Error('Data pengaturan notifikasi dari server tidak valid.');
        }
        if (!cancelled) {
          setOrderNotificationSettings(result.settings);
          setOrderNotificationPushAvailable(result.pushAvailable === true);
          setOrderNotificationPublicKey(typeof result.publicKey === 'string' ? result.publicKey : '');
        }
      } catch (error) {
        if (!cancelled) setOrderNotificationSettingsError(error.message);
      } finally {
        if (!cancelled) setOrderNotificationSettingsLoading(false);
      }
    };
    loadOrderNotificationSettings();
    return () => {
      cancelled = true;
    };
  }, [activeUser.id, activeUser.permissions, businessType, demoMode, isAuthenticated]);

  useEffect(() => {
    if (!accountMenuOpen && !accountProfileOpen && !workspaceMenuOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      setAccountMenuOpen(false);
      setAccountProfileOpen(false);
      setWorkspaceMenuOpen(false);
    };
    const closeMenuOutside = (event) => {
      if (event.target instanceof Element && !event.target.closest('.account-menu-shell')) {
        setAccountMenuOpen(false);
      }
    };
    const closeWorkspaceMenuOutside = (event) => {
      if (event.target instanceof Element && !event.target.closest('.workspace-menu-shell')) {
        setWorkspaceMenuOpen(false);
      }
    };
    document.addEventListener('keydown', closeOnEscape);
    if (accountMenuOpen) document.addEventListener('pointerdown', closeMenuOutside);
    if (workspaceMenuOpen) document.addEventListener('pointerdown', closeWorkspaceMenuOutside);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeMenuOutside);
      document.removeEventListener('pointerdown', closeWorkspaceMenuOutside);
    };
  }, [accountMenuOpen, accountProfileOpen, workspaceMenuOpen]);

  useEffect(() => {
    if (!isAuthenticated || demoMode || !['OWNER', 'ADMIN', 'SUPER ADMIN', 'HRD'].includes(activeUser.role)) return undefined;
    let cancelled = false;
    const loadTeamMembers = async () => {
      try {
        const response = await fetch('/api/team/members');
        if (!response.ok) throw new Error(await getApiError(response, 'Daftar anggota workspace tidak dapat dimuat.'));
        const result = await response.json();
        if (!Array.isArray(result.users)) throw new Error('Daftar anggota dari server tidak valid.');
        if (!cancelled) {
          const members = result.users.map((user) => ({
            ...user,
            permissions: filterPermissionsForBusiness(
              Array.isArray(user.permissions) ? user.permissions : rolePermissions[user.role] ?? [],
              businessType,
              workspaceModules,
            ),
          }));
          if (!members.some((user) => user.id === activeUser.id)) {
            members.push({
              ...activeUser,
              permissions: filterPermissionsForBusiness(
                activeUser.permissions,
                businessType,
                workspaceModules,
              ),
            });
          }
          setUsers(members);
        }
      } catch (error) {
        if (!cancelled) setNotice(error.message);
      }
    };
    loadTeamMembers();
    return () => {
      cancelled = true;
    };
  }, [activeUser.id, activeUser.role, businessType, isAuthenticated, demoMode, workspaceModules]);

  useEffect(() => {
    const canReadWorkflowSettings = [
      'spkVerify', 'spkApprove', 'waybillManage', 'waybillApprove',
    ].some((permission) => activeUser.permissions.includes(permission));
    if (!isAuthenticated || demoMode
      || !['dealer_motor', 'dealer_vehicle'].includes(businessType)
      || !canReadWorkflowSettings) {
      setDealerMotorWorkflowSettings(null);
      setDealerMotorWorkflowSettingsLoading(false);
      return undefined;
    }
    let cancelled = false;
    setDealerMotorWorkflowSettingsLoading(true);
    const loadWorkflowSettings = async () => {
      try {
        const response = await fetch('/api/dealer-motor/workflow-settings');
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Pengaturan alur dealer tidak dapat dimuat.');
        if (!result.settings || typeof result.settings !== 'object') {
          throw new Error('Data pengaturan alur dealer dari server tidak valid.');
        }
        if (!cancelled) {
          setDealerMotorWorkflowSettings(result.settings);
          setSpkVerifierDraft(result.settings.defaultSpkVerifierId || '');
        }
      } catch (error) {
        if (!cancelled) setNotice(error.message);
      } finally {
        if (!cancelled) setDealerMotorWorkflowSettingsLoading(false);
      }
    };
    loadWorkflowSettings();
    return () => {
      cancelled = true;
    };
  }, [activeUser.id, activeUser.role, businessType, isAuthenticated, demoMode]);
  useEffect(() => {
    const canReadSalespeople = activeUser.permissions.includes('salesManage')
      || activeUser.permissions.includes('spkCreate');
    if (!isAuthenticated || demoMode || !['dealer_motor', 'dealer_vehicle'].includes(businessType)
      || !canReadSalespeople) {
      setDealerSalespeople([]);
      return undefined;
    }
    let cancelled = false;
    const loadSalespeople = async () => {
      try {
        const response = await fetch('/api/dealer-motor/salespeople');
        if (!response.ok) throw new Error(await getApiError(response, 'Data sales aktif tidak dapat dimuat.'));
        const result = await response.json();
        if (!Array.isArray(result.salespeople)
          || result.salespeople.some((person) => !person.id || !person.name)) {
          throw new Error('Data sales aktif dari server tidak valid.');
        }
        if (!cancelled) setDealerSalespeople(result.salespeople);
      } catch (error) {
        if (!cancelled) setNotice(error.message);
      }
    };
    loadSalespeople();
    return () => {
      cancelled = true;
    };
  }, [activeUser.id, activeUser.permissions, businessType, isAuthenticated, demoMode]);
  useEffect(() => {
    if (!isAuthenticated || needsBusinessSetup) return undefined;
    let cancelled = false;
    const loadAccountData = async () => {
      try {
        const endpoint = activeUser.role === 'PLATFORM_OWNER'
          ? '/api/platform/businesses'
          : activeUser.role === 'OWNER'
            ? '/api/billing/status'
            : '/api/workspace/theme';
        const response = await fetch(endpoint);
        if (!response.ok) throw new Error(await getApiError(response, 'Data aktivasi tidak dapat dimuat.'));
        const data = await response.json();
        if (cancelled) return;
        const loadThemeState = (activeSettings, draft, previous, history, type) => {
          const normalizedActive = normalizeThemeSettings(activeSettings, type);
          setThemeSettings(normalizedActive);
          if (themeLoadedUserRef.current !== activeUser.id || !themeDraftDirtyRef.current) {
            setThemeDraft(normalizeDashboardThemeSettings(draft || normalizedActive));
            setThemeDraftDirty(false);
            themeDraftDirtyRef.current = false;
          }
          setPreviousDashboardTheme(previous
            ? normalizeDashboardThemeSettings(previous)
            : null);
          setDashboardThemeHistory(Array.isArray(history) ? history : []);
          themeLoadedRef.current = true;
          themeLoadedUserRef.current = activeUser.id;
        };
        if (activeUser.role === 'PLATFORM_OWNER') {
          setPlatformData(data);
          setPlatformBranchLimits(Object.fromEntries((data.businesses || [])
            .map((business) => [business.id, business.branch_limit])));
        }
        else if (activeUser.role === 'OWNER') {
          setBillingData(data);
          loadThemeState(
            data.business.themeSettings,
            data.dashboardDraft,
            data.previousDashboardTheme,
            data.dashboardThemeHistory,
            data.business.type,
          );
        } else {
          loadThemeState(
            data.themeSettings,
            data.dashboardDraft,
            data.previousDashboardTheme,
            data.dashboardThemeHistory,
            data.businessType,
          );
        }
        setBillingError('');
      } catch (error) {
        if (!cancelled) setBillingError(error.message);
      }
    };
    loadAccountData();
    const checkingPayment = activeUser.role === 'OWNER'
      && new URLSearchParams(window.location.search).get('payment') === 'check';
    const refreshTimer = window.setInterval(loadAccountData, checkingPayment ? 5000 : 60000);
    const stopPaymentChecks = checkingPayment
      ? window.setTimeout(() => window.clearInterval(refreshTimer), 65000)
      : null;
    return () => {
      cancelled = true;
      window.clearInterval(refreshTimer);
      if (stopPaymentChecks) window.clearTimeout(stopPaymentChecks);
    };
  }, [activeUser.id, activeUser.role, isAuthenticated, needsBusinessSetup]);

  useEffect(() => {
    if (![
      'Profil Usaha', 'Semua SPK', 'SPK Saya', 'Verifikasi SPK',
      'Approval', 'SPK', 'Pengajuan', 'Follow Up',
    ].includes(activePage) || needsBusinessSetup) return undefined;
    let cancelled = false;
    setBusinessProfileError('');
    setBusinessProfileNotice('');

    if (!isAuthenticated) {
      if (demoMode) {
        try {
          const savedProfile = JSON.parse(localStorage.getItem('ku-demo-business-profile') || 'null');
          setBusinessProfile(savedProfile
            && typeof savedProfile.name === 'string'
            && typeof savedProfile.address === 'string'
            && typeof savedProfile.logoUrl === 'string'
            ? {
              ...savedProfile,
              phone: typeof savedProfile.phone === 'string' ? savedProfile.phone : '',
              qrisUrl: typeof savedProfile.qrisUrl === 'string' ? savedProfile.qrisUrl : '',
              spkBannerUrl: typeof savedProfile.spkBannerUrl === 'string' ? savedProfile.spkBannerUrl : '',
            }
            : { name: dealerName, address: '', phone: '', logoUrl: '', qrisUrl: '', spkBannerUrl: '' });
        } catch (error) {
          setBusinessProfileError(`Profil demo tidak dapat dimuat: ${error.message}`);
        }
      }
      return undefined;
    }

    setBusinessProfileLoading(true);
    const loadBusinessProfile = async () => {
      try {
        const response = await fetch('/api/workspace/profile');
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Profil usaha tidak dapat dimuat.');
        const profile = result.profile;
        if (!profile || typeof profile.name !== 'string'
          || typeof profile.address !== 'string' || typeof profile.phone !== 'string'
          || typeof profile.logoUrl !== 'string' || typeof profile.qrisUrl !== 'string') {
          throw new Error('Data profil usaha dari server tidak valid.');
        }
        profile.spkBannerUrl = typeof profile.spkBannerUrl === 'string' ? profile.spkBannerUrl : '';
        if (cancelled) return;
        setBusinessProfile(profile);
        setWorkspaceName(profile.name);
        setThemeSettings((current) => ({
          ...current,
          logoUrl: profile.logoUrl,
          qrisUrl: profile.qrisUrl,
          spkBannerUrl: profile.spkBannerUrl,
        }));
      } catch (error) {
        if (!cancelled) setBusinessProfileError(error.message);
      } finally {
        if (!cancelled) setBusinessProfileLoading(false);
      }
    };
    loadBusinessProfile();
    return () => {
      cancelled = true;
    };
  }, [
    activePage,
    activeUser.id,
    demoMode,
    isAuthenticated,
    needsBusinessSetup,
  ]);

  useEffect(() => {
    if (!isAuthenticated || activeUser.role !== 'PLATFORM_OWNER' || activePage !== 'Pusat Bantuan') return undefined;
    let cancelled = false;
    const loadSupport = async () => {
      try {
        const response = await fetch('/api/platform/support/tickets');
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Daftar bantuan tidak dapat dimuat.');
        if (!cancelled) setSupportOwnerTickets(result.tickets);
        if (supportOwnerTicket?.id) {
          const conversationResponse = await fetch(`/api/platform/support/tickets/${supportOwnerTicket.id}`);
          const conversation = await conversationResponse.json();
          if (!conversationResponse.ok) throw new Error(conversation.message || 'Percakapan bantuan tidak dapat dimuat.');
          if (!cancelled) {
            setSupportOwnerTicket(conversation.ticket);
            setSupportOwnerMessages(conversation.messages);
          }
        }
      } catch (error) {
        if (!cancelled) setSupportError(error.message);
      }
    };
    loadSupport();
    const timer = window.setInterval(loadSupport, 10000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activePage, activeUser.id, activeUser.role, isAuthenticated, supportOwnerTicket?.id]);

  useEffect(() => {
    if (!isAuthenticated || activeUser.role !== 'OWNER') return undefined;
    let cancelled = false;
    const loadFinanceEntries = async () => {
      try {
        const [response, branchesResponse] = await Promise.all([
          fetch('/api/finance/entries'),
          fetch('/api/workspace/operations/branches'),
        ]);
        if (!response.ok) throw new Error(await getApiError(response, 'Pembukuan tidak dapat dimuat.'));
        if (!branchesResponse.ok) throw new Error(await getApiError(branchesResponse, 'Data cabang tidak dapat dimuat.'));
        const [result, branchesResult] = await Promise.all([response.json(), branchesResponse.json()]);
        if (!Array.isArray(result.entries) || !Array.isArray(branchesResult.branches)) {
          throw new Error('Data pembukuan atau cabang dari server tidak valid.');
        }
        if (!cancelled) {
          setFinanceEntries(result.entries);
          setWorkspaceBranches(branchesResult.branches);
          setFinanceBranchId((current) => current || branchesResult.branches.find((branch) => branch.isPrimary)?.id || '');
        }
      } catch (error) {
        if (!cancelled) setNotice(error.message);
      }
    };
    loadFinanceEntries();
    return () => {
      cancelled = true;
    };
  }, [activeUser.id, activeUser.role, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || needsBusinessSetup) return undefined;
    let cancelled = false;
    const loadOperationsCatalog = async () => {
      try {
        const response = await fetch('/api/operations');
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Katalog produk tidak dapat dimuat.');
        if (!Array.isArray(result.products)) throw new Error('Data katalog dari server tidak valid.');
        const movements = Array.isArray(result.inventoryMovements) ? result.inventoryMovements : [];
        const stockMovements = new Map();
        movements.forEach((movement) => {
          const quantity = Number(movement.quantity) || 0;
          const totals = stockMovements.get(movement.productId) || { stockIn: 0, stockOut: 0 };
          if (quantity > 0) totals.stockIn += quantity;
          if (quantity < 0) totals.stockOut += Math.abs(quantity);
          stockMovements.set(movement.productId, totals);
        });
        if (!cancelled) {
          if (Array.isArray(result.customers)) setBusinessCustomers(result.customers);
          if (Array.isArray(result.orders)) {
            setLaundryOrders(result.orders.filter((order) => order.businessType === 'laundry'));
          }
          setPriceItems(result.products.map((product) => ({
            id: product.id,
            name: product.name,
            unit: product.unit,
            category: normalizeRestaurantMenuCategory(product.category),
            price: Number(product.sellingPrice) || 0,
            description: typeof product.details?.menuDescription === 'string' ? product.details.menuDescription : '',
            imageUrl: typeof product.imageUrl === 'string' ? product.imageUrl : '',
            isFavorite: product.details?.menuBadges?.isFavorite === true,
            isBestSeller: product.details?.menuBadges?.isBestSeller === true,
            stock: Number(product.stock) || 0,
            minimumStock: Number(product.minimumStock) || 0,
            stockTracked: Boolean(product.stockTracked),
            stockIn: stockMovements.get(product.id)?.stockIn || 0,
            stockOut: stockMovements.get(product.id)?.stockOut || 0,
          })));
        }
      } catch (error) {
        if (!cancelled) setNotice(error.message);
      }
    };
    loadOperationsCatalog();
    return () => {
      cancelled = true;
    };
  }, [activeUser.id, isAuthenticated, needsBusinessSetup]);

  useEffect(() => {
    if (!isAuthenticated || needsBusinessSetup || businessType !== 'restaurant'
      || !workspaceModules.includes('orders')
      || !activeUser.permissions.some((permission) => ['posAccess', 'waiterAccess', 'kitchenAccess'].includes(permission))) {
      return undefined;
    }
    let cancelled = false;
    let requestPending = false;
    const loadRestaurantOrders = async () => {
      if (requestPending) return;
      requestPending = true;
      try {
        const response = await fetch('/api/operations/restaurant/orders');
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Antrean pesanan tidak dapat dimuat.');
        if (!Array.isArray(result.orders)) throw new Error('Data antrean pesanan dari server tidak valid.');
        const serverOrders = result.orders.map(normalizeRestaurantOrder);
        if (!cancelled) {
          setRestaurantOrdersLastUpdated(new Date());
          setRestaurantOrders((current) => {
            const localOrders = current.filter((order) => !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(order.id || ''));
            return [
              ...serverOrders,
              ...localOrders.filter((order) => !serverOrders.some((serverOrder) => serverOrder.receiptNumber === order.receiptNumber)),
            ];
          });
        }
      } catch (error) {
        if (!cancelled) setNotice(`Antrean pesanan gagal diperbarui: ${error.message}`);
      } finally {
        requestPending = false;
      }
    };
    loadRestaurantOrders();
    const intervalId = window.setInterval(loadRestaurantOrders, activePage === 'Pesanan' ? 10000 : 30000);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [activePage, activeUser.id, activeUser.permissions, businessType, isAuthenticated, needsBusinessSetup, workspaceModules]);

  useEffect(() => {
    if (activePage !== 'Layar Dapur' || businessType !== 'restaurant') return undefined;
    const intervalId = window.setInterval(() => setRestaurantKitchenNow(Date.now()), 1000);
    return () => window.clearInterval(intervalId);
  }, [activePage, businessType]);

  useEffect(() => {
    const canManageBranches = activeUser.permissions.includes('branchManage');
    const canLoadUnits = workspaceModules.includes('vehicles')
      && (activeUser.permissions.includes('unitManage')
        || activeUser.permissions.includes('spkCreate')
        || activeUser.permissions.includes('pdiManage'));
    const canApproveWaybill = activeUser.permissions.includes('waybillApprove');
    const canLoadSpks = workspaceModules.includes('sales_orders')
      || canApproveWaybill
      || activeUser.permissions.includes('waybillManage');
    if (isAuthenticated && !needsBusinessSetup && canLoadUnits) {
      setDealerMotorStockLoading(true);
      setDealerMotorStockError('');
    } else {
      setDealerMotorStockLoading(false);
      setDealerMotorStockError('');
    }
    if (!isAuthenticated || needsBusinessSetup || (!canManageBranches && !canLoadUnits && !canLoadSpks)) return undefined;
    let cancelled = false;
    const loadDealerMotorData = async () => {
      try {
        const requests = [];
        const unitsIndex = canLoadUnits ? requests.length : -1;
        if (canLoadUnits) requests.push(fetch('/api/dealer-motor/units'));
        const needsBranches = canManageBranches || (canLoadUnits
          && (activeUser.permissions.includes('unitManage') || activeUser.permissions.includes('spkCreate')));
        const branchesIndex = needsBranches ? requests.length : -1;
        if (needsBranches) requests.push(fetch('/api/workspace/operations/branches'));
        const spkPermission = !canLoadSpks
          ? ''
          : activePage === 'Kumpulan Surat Jalan'
            && (activeUser.permissions.includes('waybillManage') || activeUser.permissions.includes('waybillApprove'))
            ? 'waybillCollection'
          : activePage === 'Surat Jalan' && activeUser.permissions.includes('waybillManage')
            ? 'waybillManage'
            : activePage === 'Approval Surat Jalan' && activeUser.permissions.includes('waybillApprove')
            ? 'waybillApproval'
            : activePage === 'Verifikasi SPK' && activeUser.permissions.includes('spkVerify')
              ? 'verify'
              : activePage === 'Approval' && activeUser.permissions.includes('spkApprove')
                ? 'approval'
                : activeUser.permissions.includes('spkViewAll')
            ? 'all'
            : activeUser.permissions.includes('spkViewOwn')
              ? 'mine'
              : activePage === 'Approval Surat Jalan' && activeUser.permissions.includes('waybillApprove')
                ? 'waybillApproval'
                : activeUser.permissions.includes('spkVerify')
                ? 'verify'
                : activeUser.permissions.includes('spkApprove')
                  ? 'approval'
                  : activeUser.permissions.includes('waybillApprove')
                    ? 'waybillApproval'
                    : '';
        const spksIndex = spkPermission ? requests.length : -1;
        if (spkPermission) requests.push(fetch(`/api/dealer-motor/spks?scope=${spkPermission}`));
        const waybillApprovalsIndex = canApproveWaybill && spkPermission !== 'waybillApproval'
          ? requests.length
          : -1;
        if (waybillApprovalsIndex >= 0) {
          requests.push(fetch('/api/dealer-motor/spks?scope=waybillApproval'));
        }
        const responses = await Promise.all(requests);
        for (const response of responses) {
          if (!response.ok) throw new Error(await getApiError(response, 'Data stok atau SPK tidak dapat dimuat.'));
        }
        const unitsResult = unitsIndex >= 0 ? await responses[unitsIndex].json() : null;
        const branchesResult = branchesIndex >= 0 ? await responses[branchesIndex].json() : null;
        const spksResult = spksIndex >= 0 ? await responses[spksIndex].json() : null;
        const waybillApprovalsResult = waybillApprovalsIndex >= 0
          ? await responses[waybillApprovalsIndex].json()
          : null;
        if ((unitsResult && (!Array.isArray(unitsResult.units) || !Array.isArray(unitsResult.movements)
          || !Array.isArray(unitsResult.intakes)))
          || (branchesResult && !Array.isArray(branchesResult.branches))
          || (spksResult && !Array.isArray(spksResult.spks))
          || (waybillApprovalsResult && !Array.isArray(waybillApprovalsResult.spks))) {
          throw new Error('Data stok, cabang, atau SPK dari server tidak valid.');
        }
        if (cancelled) return;
        if (unitsResult) {
          setDealerMotorUnits(unitsResult.units);
          setDealerMotorIntakes(unitsResult.intakes);
          setDealerMotorMovements(unitsResult.movements);
          setDealerMotorStockLoading(false);
          setDealerMotorStockError('');
        }
        if (branchesResult) setWorkspaceBranches(branchesResult.branches);
        if (spksResult) {
          setSpks(spksResult.spks);
          if (spkPermission === 'waybillApproval') {
            setPendingWaybillApprovalCount(spksResult.spks.length);
          }
        }
        if (waybillApprovalsResult) {
          setPendingWaybillApprovalCount(waybillApprovalsResult.spks.length);
        }
      } catch (error) {
        if (!cancelled) {
          setNotice(error.message);
          if (canLoadUnits) {
            setDealerMotorStockLoading(false);
            setDealerMotorStockError(error.message);
          }
        }
      }
    };
    loadDealerMotorData();
    return () => {
      cancelled = true;
    };
  }, [activePage, activeUser.id, activeUser.permissions, isAuthenticated, needsBusinessSetup, workspaceModules]);

  useEffect(() => {
    if (!isAuthenticated || activePage !== 'Input SPK') return undefined;
    let cancelled = false;
    setDealerMotorCatalogLoading(true);
    setDealerMotorCatalogError('');
    fetch('/api/dealer-motor/catalog')
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Katalog motor tidak dapat dimuat.');
        if (!Array.isArray(result.products)) throw new Error('Daftar katalog motor tidak valid.');
        if (!cancelled) setDealerMotorCatalog(result.products);
      })
      .catch((error) => {
        if (!cancelled) setDealerMotorCatalogError(error.message);
      })
      .finally(() => {
        if (!cancelled) setDealerMotorCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activePage, activeUser.id, isAuthenticated]);

  useEffect(() => {
    const faviconUrl = themeSettings.dashboardFaviconUrl || themeSettings.faviconUrl;
    if (!faviconUrl) return undefined;
    let favicon = document.querySelector('link[rel~="icon"]');
    if (!favicon) {
      favicon = document.createElement('link');
      favicon.rel = 'icon';
      document.head.appendChild(favicon);
    }
    favicon.href = faviconUrl;
    return undefined;
  }, [themeSettings.dashboardFaviconUrl, themeSettings.faviconUrl]);

  useEffect(() => {
    if (themeSettings.sidebarMode !== 'collapsible') setSidebarCollapsed(false);
  }, [themeSettings.sidebarMode]);

  const beginPackageCheckout = async () => {
    setBillingError('');
    if (activeUser.role !== 'OWNER') {
      setBillingError('Hanya Owner Usaha yang dapat melakukan aktivasi dan pembayaran.');
      return;
    }
    if (!isAuthenticated) {
      setBillingError('Masuk sebagai Owner workspace untuk memulai aktivasi.');
      return;
    }
    setCheckoutBusy(true);
    try {
      const response = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: selectedPlan }),
      });
      if (!response.ok) throw new Error(await getApiError(response, 'Pembayaran tidak dapat dimulai.'));
      const result = await response.json();
      if (!result.redirectUrl) throw new Error('Server tidak mengembalikan halaman pembayaran Midtrans.');
      window.location.assign(result.redirectUrl);
    } catch (error) {
      setBillingError(error.message);
    } finally {
      setCheckoutBusy(false);
    }
  };

  const changeThemeAsset = async (event, assetType, onUploaded, setUploadError = setThemeError) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadError('');
    const extension = file.name.split('.').pop().toLowerCase();
    const acceptedTypes = ['qris', 'spkBanner'].includes(assetType)
      ? ['image/png', 'image/jpeg', 'image/webp']
      : ['image/png', 'image/jpeg', 'image/webp', 'image/x-icon'];
    const acceptedExtensions = ['qris', 'spkBanner'].includes(assetType)
      ? ['png', 'jpg', 'jpeg', 'webp']
      : ['png', 'jpg', 'jpeg', 'webp', 'ico'];
    if ((!acceptedTypes.includes(file.type) && !acceptedExtensions.includes(extension))
      || file.size > 2 * 1024 * 1024) {
      setUploadError(`Pilih ${assetType === 'qris' || assetType === 'spkBanner' ? 'PNG, JPG, atau WebP' : 'PNG, JPG, WebP, atau ICO'} berukuran maksimal 2 MB.`);
      event.target.value = '';
      return;
    }
    if (isAuthenticated) {
      const upload = new FormData();
      upload.append('assetType', assetType);
      upload.append('file', file);
      try {
        const response = await fetch('/api/workspace/assets', { method: 'POST', body: upload });
        if (!response.ok) throw new Error(await getApiError(response, 'File tidak dapat diunggah.'));
        const result = await response.json();
        const themeAssetKey = {
          logo: 'logoUrl',
          qris: 'qrisUrl',
          spkBanner: 'spkBannerUrl',
        }[assetType] || 'faviconUrl';
        setThemeSettings((current) => ({ ...current, [themeAssetKey]: result.url }));
        onUploaded?.(result.url);
      } catch (error) {
        setUploadError(error.message);
      }
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      setThemeSettings((current) => ({
        ...current,
        [{
          logo: 'logoUrl',
          qris: 'qrisUrl',
          spkBanner: 'spkBannerUrl',
        }[assetType] || 'faviconUrl']: url,
      }));
      onUploaded?.(url);
    };
    reader.onerror = () => setUploadError('Pratinjau gambar tidak dapat dibaca.');
    reader.readAsDataURL(file);
  };

  const uploadDashboardThemeAsset = async (event, assetType) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setThemeError('');
    const extension = file.name.split('.').pop().toLowerCase();
    const acceptedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/x-icon'];
    const acceptedExtensions = ['png', 'jpg', 'jpeg', 'webp', 'ico'];
    if ((!acceptedTypes.includes(file.type) && !acceptedExtensions.includes(extension))
      || file.size > 2 * 1024 * 1024) {
      setThemeError('Pilih PNG, JPG, WebP, atau ICO berukuran maksimal 2 MB.');
      event.target.value = '';
      return;
    }
    const key = assetType === 'dashboardLogo' ? 'dashboardLogoUrl' : 'dashboardFaviconUrl';
    const saveAssetToDraft = (url) => {
      themeDraftDirtyRef.current = true;
      setThemeDraft((current) => ({ ...current, [key]: url }));
      setThemeDraftDirty(true);
    };
    if (isAuthenticated) {
      const upload = new FormData();
      upload.append('assetType', assetType === 'dashboardLogo' ? 'logo' : 'favicon');
      upload.append('file', file);
      try {
        const response = await fetch('/api/workspace/assets', { method: 'POST', body: upload });
        if (!response.ok) throw new Error(await getApiError(response, 'Aset dashboard tidak dapat diunggah.'));
        const result = await response.json();
        saveAssetToDraft(result.url);
      } catch (error) {
        setThemeError(error.message);
      }
      return;
    }
    const reader = new FileReader();
    reader.onload = () => saveAssetToDraft(String(reader.result));
    reader.onerror = () => setThemeError('Pratinjau gambar tidak dapat dibaca.');
    reader.readAsDataURL(file);
  };

  const uploadBusinessLogo = async (event) => {
    setBusinessProfileError('');
    setBusinessProfileNotice('');
    setBusinessProfileUploading(true);
    try {
      await changeThemeAsset(
        event,
        'logo',
        (logoUrl) => {
          setBusinessProfile((current) => ({ ...current, logoUrl }));
          setBusinessProfileNotice('Logo diunggah. Simpan profil untuk menerapkan perubahan.');
        },
        setBusinessProfileError,
      );
    } finally {
      setBusinessProfileUploading(false);
    }
  };

  const uploadBusinessQris = async (event) => {
    setBusinessProfileError('');
    setBusinessProfileNotice('');
    setBusinessProfileUploading(true);
    try {
      await changeThemeAsset(
        event,
        'qris',
        (qrisUrl) => {
          setBusinessProfile((current) => ({ ...current, qrisUrl }));
          setBusinessProfileNotice('QRIS diunggah. Simpan profil untuk menerapkan perubahan.');
        },
        setBusinessProfileError,
      );
    } finally {
      setBusinessProfileUploading(false);
    }
  };

  const uploadBusinessSpkBanner = async (event) => {
    setBusinessProfileError('');
    setBusinessProfileNotice('');
    setBusinessProfileUploading(true);
    try {
      await changeThemeAsset(
        event,
        'spkBanner',
        (spkBannerUrl) => {
          setBusinessProfile((current) => ({ ...current, spkBannerUrl }));
          setBusinessProfileNotice('Banner SPK diunggah. Simpan profil untuk menerapkan perubahan.');
        },
        setBusinessProfileError,
      );
    } finally {
      setBusinessProfileUploading(false);
    }
  };

  const saveBusinessProfile = async (event) => {
    event.preventDefault();
    setBusinessProfileError('');
    setBusinessProfileNotice('');
    const profile = {
      name: businessProfile.name.trim(),
      address: businessProfile.address.trim(),
      phone: businessProfile.phone.trim(),
      logoUrl: businessProfile.logoUrl,
      qrisUrl: businessProfile.qrisUrl,
      spkBannerUrl: businessProfile.spkBannerUrl,
    };

    if (!isAuthenticated) {
      if (!demoMode) {
        setBusinessProfileError('Masuk ke workspace untuk menyimpan profil usaha.');
        return;
      }
      try {
        localStorage.setItem('ku-demo-business-profile', JSON.stringify(profile));
        setBusinessProfile(profile);
        setWorkspaceName(profile.name);
        setBusinessProfileNotice('Profil demo tersimpan pada browser ini.');
      } catch {
        setBusinessProfileError('Profil demo tidak dapat disimpan di browser ini.');
      }
      return;
    }

    setBusinessProfileSaving(true);
    try {
      const response = await fetch('/api/workspace/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profile),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Profil usaha tidak dapat disimpan.');
      if (!result.profile || typeof result.profile.name !== 'string'
        || typeof result.profile.address !== 'string' || typeof result.profile.phone !== 'string'
        || typeof result.profile.logoUrl !== 'string' || typeof result.profile.qrisUrl !== 'string'
        || typeof result.profile.spkBannerUrl !== 'string') {
        throw new Error('Data profil usaha dari server tidak valid.');
      }
      setBusinessProfile(result.profile);
      setWorkspaceName(result.profile.name);
      setThemeSettings((current) => ({
        ...current,
        logoUrl: result.profile.logoUrl,
        qrisUrl: result.profile.qrisUrl,
        spkBannerUrl: result.profile.spkBannerUrl,
      }));
      setBillingData((current) => (current?.business
        ? {
          ...current,
          business: {
            ...current.business,
            name: result.profile.name,
            phone: result.profile.phone,
            themeSettings: {
              ...current.business.themeSettings,
              logoUrl: result.profile.logoUrl,
              qrisUrl: result.profile.qrisUrl,
              spkBannerUrl: result.profile.spkBannerUrl,
            },
          },
        }
        : current));
      setBusinessProfileNotice('Profil usaha berhasil disimpan.');
    } catch (error) {
      setBusinessProfileError(error.message);
    } finally {
      setBusinessProfileSaving(false);
    }
  };

  const saveTheme = async (
    successMessage = 'Tampilan dashboard berhasil disimpan untuk perusahaan ini.',
    previewSuccessMessage = 'Tema pratinjau tersimpan pada browser ini.',
  ) => {
    setThemeError('');
    setThemeNotice('');
    if (!isAuthenticated) {
      if (!demoMode) {
        setThemeError('Masuk ke workspace untuk menyimpan pengaturan.');
        return;
      }
      try {
        localStorage.setItem('ku-demo-theme:dealer_motor', JSON.stringify(themeSettings));
        setThemeNotice(previewSuccessMessage);
      } catch {
        setThemeError('Pengaturan pratinjau tidak dapat disimpan di browser ini.');
      }
      return;
    }
    setThemeSaving(true);
    try {
      const response = await fetch('/api/workspace/theme', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(themeSettings),
      });
      if (!response.ok) throw new Error(await getApiError(response, 'Pengaturan tema tidak dapat disimpan.'));
      const result = await response.json();
      setThemeSettings(normalizeThemeSettings(result.themeSettings, businessType));
      setThemeNotice(successMessage);
    } catch (error) {
      setThemeError(error.message);
    } finally {
      setThemeSaving(false);
    }
  };

  const saveThemeDraft = async () => {
    setThemeError('');
    setThemeNotice('');
    setThemeSaving(true);
    try {
      if (!isAuthenticated) {
        if (!demoMode) throw new Error('Masuk ke workspace untuk menyimpan draft tema.');
        localStorage.setItem('ku-demo-theme-state:dealer_motor', JSON.stringify({
          draft: themeDraft,
          previous: previousDashboardTheme,
          history: dashboardThemeHistory,
        }));
        setThemeNotice('Draft tema berhasil disimpan pada browser ini.');
      } else {
        const response = await fetch('/api/workspace/theme/draft', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dashboardDraft: themeDraft }),
        });
        if (!response.ok) throw new Error(await getApiError(response, 'Draft tema tidak dapat disimpan.'));
        const result = await response.json();
        setPreviousDashboardTheme(result.previousDashboardTheme
          ? normalizeDashboardThemeSettings(result.previousDashboardTheme)
          : null);
        setDashboardThemeHistory(Array.isArray(result.dashboardThemeHistory) ? result.dashboardThemeHistory : []);
        setThemeNotice('Draft tema berhasil disimpan untuk perusahaan ini.');
      }
      themeDraftDirtyRef.current = false;
      setThemeDraftDirty(false);
    } catch (error) {
      setThemeError(error.message);
    } finally {
      setThemeSaving(false);
    }
  };

  const applyThemeDraft = async () => {
    setThemeError('');
    setThemeNotice('');
    setThemeSaving(true);
    try {
      if (!isAuthenticated) {
        if (!demoMode) throw new Error('Masuk ke workspace untuk menerapkan tema.');
        const previous = normalizeDashboardThemeSettings(themeSettings);
        const appliedAt = new Date().toISOString();
        const history = [
          { settings: previous, appliedAt },
          ...dashboardThemeHistory,
        ].slice(0, 10);
        const active = normalizeThemeSettings({ ...themeSettings, ...themeDraft }, businessType);
        setThemeSettings(active);
        setPreviousDashboardTheme(previous);
        setDashboardThemeHistory(history);
        setThemeDraft(normalizeDashboardThemeSettings(active));
        localStorage.setItem('ku-demo-theme:dealer_motor', JSON.stringify(active));
        localStorage.setItem('ku-demo-theme-state:dealer_motor', JSON.stringify({
          draft: active,
          previous,
          history,
        }));
      } else {
        const response = await fetch('/api/workspace/theme/apply', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dashboardDraft: themeDraft }),
        });
        if (!response.ok) throw new Error(await getApiError(response, 'Tema dashboard tidak dapat diterapkan.'));
        const result = await response.json();
        setThemeSettings(normalizeThemeSettings(result.themeSettings, businessType));
        setThemeDraft(normalizeDashboardThemeSettings(result.dashboardDraft || result.themeSettings));
        setPreviousDashboardTheme(result.previousDashboardTheme
          ? normalizeDashboardThemeSettings(result.previousDashboardTheme)
          : null);
        setDashboardThemeHistory(Array.isArray(result.dashboardThemeHistory) ? result.dashboardThemeHistory : []);
      }
      themeDraftDirtyRef.current = false;
      setThemeDraftDirty(false);
      setThemeNotice('Tema berhasil diterapkan pada dashboard perusahaan ini.');
    } catch (error) {
      setThemeError(error.message);
    } finally {
      setThemeSaving(false);
    }
  };

  const discardThemeDraft = async () => {
    setThemeError('');
    setThemeNotice('');
    setThemeSaving(true);
    try {
      if (!isAuthenticated) {
        if (!demoMode) throw new Error('Masuk ke workspace untuk membatalkan draft.');
        const draft = normalizeDashboardThemeSettings(themeSettings);
        setThemeDraft(draft);
        localStorage.setItem('ku-demo-theme-state:dealer_motor', JSON.stringify({
          draft,
          previous: previousDashboardTheme,
          history: dashboardThemeHistory,
        }));
      } else {
        const response = await fetch('/api/workspace/theme/draft', { method: 'DELETE' });
        if (!response.ok) throw new Error(await getApiError(response, 'Perubahan draft tidak dapat dibatalkan.'));
        const result = await response.json();
        setThemeDraft(normalizeDashboardThemeSettings(result.dashboardDraft || themeSettings));
      }
      themeDraftDirtyRef.current = false;
      setThemeDraftDirty(false);
      setThemeNotice('Draft dikembalikan ke tema yang sedang aktif.');
    } catch (error) {
      setThemeError(error.message);
    } finally {
      setThemeSaving(false);
    }
  };

  const restorePreviousTheme = async () => {
    setThemeError('');
    setThemeNotice('');
    setThemeSaving(true);
    try {
      if (!isAuthenticated) {
        if (!demoMode) throw new Error('Masuk ke workspace untuk memulihkan tema.');
        if (!previousDashboardTheme) throw new Error('Belum ada tema sebelumnya yang dapat dipulihkan.');
        const active = normalizeDashboardThemeSettings(themeSettings);
        const restored = normalizeThemeSettings({ ...themeSettings, ...previousDashboardTheme }, businessType);
        const history = [{ settings: active, appliedAt: new Date().toISOString() }, ...dashboardThemeHistory].slice(0, 10);
        setThemeSettings(restored);
        setThemeDraft(normalizeDashboardThemeSettings(restored));
        setPreviousDashboardTheme(active);
        setDashboardThemeHistory(history);
        localStorage.setItem('ku-demo-theme:dealer_motor', JSON.stringify(restored));
        localStorage.setItem('ku-demo-theme-state:dealer_motor', JSON.stringify({
          draft: restored,
          previous: active,
          history,
        }));
      } else {
        const response = await fetch('/api/workspace/theme/restore', { method: 'POST' });
        if (!response.ok) throw new Error(await getApiError(response, 'Tema sebelumnya tidak dapat dipulihkan.'));
        const result = await response.json();
        setThemeSettings(normalizeThemeSettings(result.themeSettings, businessType));
        setThemeDraft(normalizeDashboardThemeSettings(result.dashboardDraft || result.themeSettings));
        setPreviousDashboardTheme(result.previousDashboardTheme
          ? normalizeDashboardThemeSettings(result.previousDashboardTheme)
          : null);
        setDashboardThemeHistory(Array.isArray(result.dashboardThemeHistory) ? result.dashboardThemeHistory : []);
      }
      themeDraftDirtyRef.current = false;
      setThemeDraftDirty(false);
      setThemeNotice('Tema sebelumnya berhasil dipulihkan dan diterapkan.');
    } catch (error) {
      setThemeError(error.message);
    } finally {
      setThemeSaving(false);
    }
  };

  const resetThemeDraft = () => updateThemeDraft({ ...defaultDashboardThemeSettings });

  const changeAccountPassword = async (event) => {
    event.preventDefault();
    setProfilePasswordMessage('');
    const form = event.currentTarget;
    const formData = new FormData(form);
    const currentPassword = formData.get('currentPassword');
    const newPassword = formData.get('newPassword');
    const passwordConfirmation = formData.get('passwordConfirmation');
    if (newPassword !== passwordConfirmation) {
      setProfilePasswordMessage('Konfirmasi password baru tidak sama.');
      return;
    }
    if (!isAuthenticated || demoMode) {
      setProfilePasswordMessage('Ganti password tersedia setelah masuk ke akun sebenarnya.');
      return;
    }
    setProfilePasswordBusy(true);
    try {
      const response = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Password tidak dapat diubah.');
      form.reset();
      setProfilePasswordMessage(result.message || 'Password berhasil diubah.');
    } catch (error) {
      setProfilePasswordMessage(error.message);
    } finally {
      setProfilePasswordBusy(false);
    }
  };

  const logoutAccount = async () => {
    setLogoutError('');
    setLoggingOut(true);
    try {
      if (isAuthenticated) {
        const response = await fetch('/api/auth/logout', { method: 'POST' });
        if (!response.ok && response.status !== 401) {
          throw new Error(await getApiError(response, 'Akun tidak dapat keluar.'));
        }
      }

      setIsAuthenticated(false);
      setNeedsBusinessSetup(false);
      setDemoMode(false);
      setUsers(initialUsers);
      setActiveUserId('platform-owner-demo');
      setActivePage('Semua Usaha');
      setBillingData(null);
      setPlatformData(null);
      setWorkspaceName('KelolaUsaha.store');
      setWorkspaceUrl('');
      setWorkspaceSlug('');
      setSpks(initialSpks);
      setDealerMotorUnits([]);
      setDealerMotorIntakes([]);
      setDealerMotorMovements([]);
      setWorkspaceBranches([]);
      setBusinessProfile({
        name: '', address: '', phone: '', logoUrl: '', qrisUrl: '', spkBannerUrl: '',
      });
      setAuthView(isTenantWorkspaceHost() ? 'login' : null);
      setAccountMenuOpen(false);
      setAccountProfileOpen(false);
      setSessionMessage('');
      window.history.replaceState(null, '', window.location.pathname);
    } catch (error) {
      setLogoutError(error.message);
    } finally {
      setLoggingOut(false);
    }
  };

  const publicMenuParams = new URLSearchParams(window.location.search);
  if (publicMenuParams.get('menu') === 'restaurant') {
    return <RestaurantCustomerMenu
      tableNumber={publicMenuParams.get('table') || ''}
      workspaceKey={publicMenuParams.get('workspace') || 'demo'}
    />;
  }

  if (!isAuthenticated && !demoMode && !authView) {
    return <PublicSite
      onLogin={() => setAuthView('login')}
      onRegister={() => setAuthView('register')}
      statusMessage={sessionMessage}
      onPreview={() => {
        setDemoMode(true);
        setActiveUserId('platform-owner-demo');
        setActivePage('Semua Usaha');
        setWorkspaceBranches([{ id: 'preview-branch-primary', name: 'Cabang Utama', isPrimary: true }]);
        try {
          const activeSettings = normalizeThemeSettings(
            JSON.parse(localStorage.getItem('ku-demo-theme:dealer_motor') || '{}'),
          );
          const savedState = JSON.parse(localStorage.getItem('ku-demo-theme-state:dealer_motor') || '{}');
          setThemeSettings(activeSettings);
          setThemeDraft(normalizeDashboardThemeSettings(savedState.draft || activeSettings));
          setPreviousDashboardTheme(savedState.previous
            ? normalizeDashboardThemeSettings(savedState.previous)
            : null);
          setDashboardThemeHistory(Array.isArray(savedState.history) ? savedState.history : []);
          themeDraftDirtyRef.current = false;
          setThemeDraftDirty(false);
        } catch (error) {
          setThemeSettings(defaultThemeSettings);
          setThemeDraft(defaultDashboardThemeSettings);
          setPreviousDashboardTheme(null);
          setDashboardThemeHistory([]);
          setThemeError(`Pengaturan tema demo tidak dapat dibaca: ${error.message}`);
        }
        setPlatformData({
          businesses: [{
            id: 'preview-dealer',
            name: dealerName,
            business_type: 'dealer_motor',
            owner_email: 'owner@dealer-demo.store',
            status: 'trial',
            trial_ends_at: new Date(Date.now() + 20 * 86400000).toISOString(),
            user_count: 5,
            paid_order_count: 0,
            lifetime_revenue: 0,
          }],
          summary: { total: 1, trials: 1, active: 0, paidRevenue: 0 },
          isDemo: true,
        });
      }}
    />;
  }

  if (needsBusinessSetup) {
    return <BusinessSetupScreen onComplete={finishAuthentication} />;
  }

  if (authView) {
    return <AuthScreen mode={authView} onAuthenticated={finishAuthentication} onBack={() => setAuthView(null)} onModeChange={setAuthView} />;
  }

  return (
    <div
      className="app-shell"
      data-dashboard-mode={activeDashboardMode}
      data-layout={themeSettings.layout}
      data-density={themeSettings.density}
      data-sidebar={themeSettings.sidebarMode}
      data-sidebar-collapsed={sidebarCollapsed}
      data-sidebar-content={themeSettings.sidebarContent}
      data-sidebar-icons={themeSettings.sidebarIcons}
      data-logo-position={themeSettings.logoPosition}
      data-header-style={themeSettings.headerStyle}
      data-header-shadow={themeSettings.headerShadow}
      data-header-sticky={themeSettings.headerSticky}
      data-card-style={themeSettings.cardStyle}
      data-button-style={themeSettings.buttonStyle}
      data-card-size={themeSettings.cardSize}
      data-card-shadow={themeSettings.cardShadow}
      data-card-border={themeSettings.cardBorder}
      data-button-outline={themeSettings.buttonOutline}
      data-notifications={themeSettings.showNotifications}
      data-user-profile={themeSettings.showUserProfile}
      data-theme={themeSettings.themeId}
      style={activeThemeStyle}
    >
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">{workspaceLogoUrl
            ? <img alt={`${workspaceName} logo`} src={workspaceLogoUrl} />
            : <span className="brand-initials">{initialsFor(workspaceName)}</span>}</div>
          <div className="brand-copy">
            <strong>{workspaceName}</strong>
            <span>Workspace usaha</span>
          </div>
        </div>

        <div className="workspace-label">WORKSPACE</div>
        {activeUser.role !== 'PLATFORM_OWNER'
          ? <div className="workspace-menu-shell">
            <button
              aria-controls="workspace-settings-menu"
              aria-expanded={workspaceMenuOpen}
              aria-haspopup="menu"
              aria-label="Buka pengaturan workspace"
              className="dealer-switch"
              onClick={() => setWorkspaceMenuOpen((isOpen) => !isOpen)}
              title="Buka menu workspace"
              type="button"
            >
              <span className="dealer-icon">{workspaceLogoUrl
                ? <img alt="" src={workspaceLogoUrl} />
                : workspaceName.charAt(0).toUpperCase()}</span>
              <span className="dealer-copy"><strong>{workspaceName}</strong><small>Workspace aktif</small></span>
              <span className="switch-chevron">{workspaceMenuOpen ? '⌃' : '⌄'}</span>
            </button>
            {workspaceMenuOpen && <div aria-label="Menu pengaturan workspace" className="workspace-settings-menu" id="workspace-settings-menu" role="menu">
              <div className="workspace-settings-menu-heading">
                <span>PENGATURAN WORKSPACE</span>
                <strong>{workspaceName}</strong>
                <small>Pilih bagian workspace yang ingin Anda kelola.</small>
              </div>
              <div className="workspace-settings-menu-items">
                {workspaceQuickLinks.map((item) => <button
                  className={`workspace-settings-menu-item${activePage === item.page ? ' active' : ''}`}
                  key={item.page}
                  onClick={() => openPage(item.page)}
                  role="menuitem"
                  type="button"
                >
                  <span className="workspace-settings-menu-icon" aria-hidden="true">{item.icon}</span>
                  <span><strong>{item.label}</strong><small>{item.description}</small></span>
                  <span className="workspace-settings-menu-arrow" aria-hidden="true">→</span>
                </button>)}
              </div>
            </div>}
          </div>
          : <div className="dealer-switch">
            <span className="dealer-icon">{workspaceLogoUrl
              ? <img alt="" src={workspaceLogoUrl} />
              : workspaceName.charAt(0).toUpperCase()}</span>
            <span className="dealer-copy"><strong>{workspaceName}</strong><small>Workspace aktif</small></span>
            <span className="switch-chevron">⌄</span>
          </div>}

        <div className="nav-label">MENU USAHA</div>
        <nav className="main-nav" aria-label="Menu utama">
          {menuSections.map((section) => (
            <div className="nav-section" key={section.title}>
              <span className="nav-section-label">{section.title}</span>
              {section.items.map(([label, icon]) => {
                if (stockSubmenuLabels.has(label)) return null;
                if (label === stockManagementMenu) {
                  const isStockPage = stockSubmenuLabels.has(activePage) || activePage === 'Stok';
                  return <div className="nav-stock-group" key={label}>
                    <button
                      aria-controls="stock-management-submenu"
                      aria-expanded={stockMenuExpanded}
                      className={`nav-item nav-stock-parent ${isStockPage ? 'active' : ''}`}
                      onClick={() => {
                        setStockMenuExpanded((expanded) => !expanded);
                        if (!isStockPage) openPage('Daftar unit');
                      }}
                      type="button"
                    >
                      <span className="nav-icon" aria-hidden="true">{icon}</span>
                      <span>{label}</span>
                      <span aria-hidden="true" className="nav-stock-chevron">{stockMenuExpanded ? '⌃' : '⌄'}</span>
                    </button>
                    {stockMenuExpanded && <div className="nav-stock-submenu" id="stock-management-submenu">
                      {stockSubmenuItems.filter(({ label: itemLabel }) => (
                        section.items.some(([sectionLabel]) => sectionLabel === itemLabel)
                      )).map((item) => <button
                        aria-current={activePage === item.label ? 'page' : undefined}
                        className={`nav-item nav-stock-subitem ${activePage === item.label ? 'active' : ''}`}
                        key={item.label}
                        onClick={() => {
                          setStockMenuExpanded(true);
                          openPage(item.label);
                        }}
                        type="button"
                      >
                        <span className="nav-icon" aria-hidden="true">{item.icon}</span>
                        <span>{item.label}</span>
                      </button>)}
                    </div>}
                  </div>;
                }
                return <button
                  className={`nav-item ${activePage === label ? 'active' : ''}`}
                  key={label}
                  onClick={() => openPage(label)}
                  type="button"
                >
                  <span className="nav-icon" aria-hidden="true">{icon}</span>
                  <span>{isDealerPosWorkspace && label === 'Cabang' ? 'POS' : businessMenuLabels[businessType]?.[label] || label}</span>
                  {label === 'Approval' && pendingApprovalCount > 0 && <span className="nav-count">{pendingApprovalCount}</span>}
                  {label === 'Approval Surat Jalan' && pendingWaybillCount > 0 && <span className="nav-count">{pendingWaybillCount}</span>}
                  {label === 'PDI' && priorityPdiCount > 0 && <span className="nav-count">{priorityPdiCount}</span>}
                </button>;
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-copyright">© 2026 KelolaUsaha.store · Demo 1 bulan</div>
          <div className="profile">
            <div className="avatar">{initialsFor(activeUser.name)}</div>
            <div className="profile-copy"><strong>{activeUser.name}</strong><span>{role}</span></div>
            <button
              aria-label="Buka profil akun"
              className="profile-menu"
              onClick={() => setAccountProfileOpen(true)}
              type="button"
            >Profil</button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          {themeSettings.logoPosition === 'header' && <div className="topbar-brand">
            <span>{workspaceLogoUrl
              ? <img alt="" src={workspaceLogoUrl} />
              : initialsFor(workspaceName)}</span>
            <strong>{workspaceName}</strong>
          </div>}
          {themeSettings.sidebarMode === 'collapsible' && <button
            aria-label={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
            aria-pressed={sidebarCollapsed}
            className="sidebar-collapse-toggle"
            onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
            type="button"
          >{sidebarCollapsed ? '☰' : '‹'}</button>}
          <div className="breadcrumbs"><span>{activeUser.role === 'PLATFORM_OWNER' ? 'KELOLAUSAHA.STORE' : workspaceName}</span><span className="crumb-divider">/</span><strong>{heading}</strong></div>
          <div className="topbar-actions">
            {!isAuthenticated && demoMode && <button className="preview-exit" onClick={() => setDemoMode(false)} type="button">← Kembali ke website</button>}
            {!isAuthenticated && <div className="auth-nav-links">
              <a href="#masuk" onClick={(event) => {
                event.preventDefault();
                setAuthView('login');
              }}>Masuk</a>
              <a className="auth-nav-register" href="#daftar" onClick={(event) => {
                event.preventDefault();
                setAuthView('register');
              }}>Daftar <span>→</span></a>
            </div>}
            {!isAuthenticated && <label className="role-picker">
              <span>Akun demo</span>
              <select aria-label="Pilih akun demo" onChange={(event) => {
                const nextUser = users.find((user) => user.id === event.target.value);
                setActiveUserId(event.target.value);
                const nextMenus = getUserMenus(nextUser);
                setActivePage(nextMenus.some(([label]) => label === 'Dashboard')
                  ? 'Dashboard'
                  : nextMenus[0]?.[0] ?? 'Dashboard');
              }} value={activeUser.id}>
                {users.map((user) => <option disabled={!user.active} key={user.id} value={user.id}>{user.name} · {user.role}{user.active ? '' : ' (nonaktif)'}</option>)}
              </select>
            </label>}
            {themeSettings.showNotifications && <button
              aria-label={canManagePdi
                ? `Prioritas inspeksi PDI${priorityPdiCount ? `, ${priorityPdiCount} unit ber-SPK` : ''}`
                : canApproveSpk
                ? `Notifikasi persetujuan${pendingApprovalCount ? `, ${pendingApprovalCount} menunggu` : ''}`
                : canApproveWaybill
                  ? `Persetujuan Surat Jalan${pendingWaybillCount ? `, ${pendingWaybillCount} menunggu` : ''}`
                : canReceiveRestaurantOrders
                  ? `Pesanan masuk${pendingRestaurantOrderCount ? `, ${pendingRestaurantOrderCount} perlu ditangani` : ''}`
                : `Notifikasi${unreadBillingNotifications.length ? `, ${unreadBillingNotifications.length} belum dibaca` : ''}`}
              className="icon-button notification-button"
              onClick={() => openPage(canManagePdi
                ? 'PDI'
                : canApproveSpk
                  ? 'Approval'
                  : canApproveWaybill
                    ? 'Approval Surat Jalan'
                      : canReceiveRestaurantOrders
                        ? 'Pesanan'
                    : activeUser.role === 'PLATFORM_OWNER' ? 'Semua Usaha' : activeUser.role === 'OWNER' ? 'Aktivasi' : 'Dashboard')}
              type="button"
            >
              <svg aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" /></svg>
              {canManagePdi
                ? priorityPdiCount > 0 && <span className="notification-count">{priorityPdiCount}</span>
                : canApproveSpk
                ? pendingApprovalCount > 0 && <span className="notification-count">{pendingApprovalCount}</span>
                : canApproveWaybill
                  ? pendingWaybillCount > 0 && <span className="notification-count">{pendingWaybillCount}</span>
                : canReceiveRestaurantOrders
                  ? pendingRestaurantOrderCount > 0 && <span className="notification-count">{pendingRestaurantOrderCount}</span>
                : unreadBillingNotifications.length > 0 && <span className="notification-dot" />}
            </button>}
            <UserManual
                activePage={activePage}
                isAuthenticated={isAuthenticated && !demoMode}
                menus={menus}
            />
            <div className="account-menu-shell">
              <button
                aria-controls="account-menu"
                aria-expanded={accountMenuOpen}
                aria-haspopup="true"
                aria-label="Menu akun"
                className="account-menu-trigger"
                onClick={() => {
                  setLogoutError('');
                  setAccountMenuOpen((open) => !open);
                }}
                type="button"
              >
                <span className="topbar-avatar">{initialsFor(activeUser.name)}</span>
              </button>
              {accountMenuOpen && <div className="account-menu" id="account-menu">
                <div className="account-menu-summary">
                  <strong>{activeUser.name}</strong>
                  <span>{activeUser.email || role}</span>
                </div>
                <button className="account-menu-item" onClick={() => {
                  setAccountMenuOpen(false);
                  setAccountProfileOpen(true);
                }} type="button">Profil Saya</button>
                <button className="account-menu-item account-menu-logout" disabled={loggingOut} onClick={logoutAccount} type="button">
                  {loggingOut ? 'Memproses…' : isAuthenticated ? 'Keluar' : 'Keluar dari demo'}
                </button>
                {logoutError && <p className="account-menu-error" role="alert">{logoutError}</p>}
              </div>}
            </div>
          </div>
        </header>

        {billingData?.business?.subscription?.status === 'expired' && activePage !== 'Aktivasi' ? (
          <section className="content activation-expired">
            <div className="activation-lock">⌛</div>
            <div className="eyebrow">MASA AKTIF BERAKHIR</div>
            <h1>Aktivasi workspace diperlukan</h1>
            <p>Masa demo atau paket usaha <strong>{workspaceName}</strong> telah berakhir. Aktivasi paket untuk membuka kembali modul operasional.</p>
            {activeUser.role === 'OWNER'
              ? <button className="button button-primary" onClick={() => openPage('Aktivasi')} type="button">Pilih paket aktivasi <span>→</span></button>
              : <p className="activation-contact">Hubungi Owner usaha untuk memperpanjang masa aktif.</p>}
          </section>
        ) : activePage === 'Aktivasi' && activeUser.role === 'OWNER' ? (
          <section className="content activation-page">
            <div className="page-heading"><div><div className="eyebrow">WORKSPACE <span>/</span> LANGGANAN</div><h1>Aktivasi &amp; perpanjangan</h1><p>Pilih paket untuk melanjutkan penggunaan workspace {workspaceName}.</p></div></div>
            {billingError && <div className="notice error-notice" role="alert">{billingError}</div>}
            {!isAuthenticated && <div className="notice">Akun demo hanya untuk pratinjau. Masuk dengan akun Owner usaha untuk aktivasi dan pembayaran.</div>}
            {billingData?.business?.subscription && <section className="activation-status-card">
              <div><span className={`activation-status status-${billingData.business.subscription.status}`}>{billingData.business.subscription.status === 'trial' ? 'DEMO AKTIF' : billingData.business.subscription.status.toUpperCase()}</span><h2>{billingData.business.name}</h2><p>{billingData.business.subscription.status === 'trial'
                ? `Masa demo sampai ${new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' }).format(new Date(billingData.business.subscription.trialEndsAt))}`
                : billingData.business.subscription.status === 'lifetime'
                  ? 'Paket Lifetime aktif'
                  : `Aktif sampai ${new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' }).format(new Date(billingData.business.subscription.activeUntil))}`}</p></div>
              {billingData.business.subscription.status !== 'lifetime' && <strong className="activation-days">{daysUntil(billingData.business.subscription.activeUntil || billingData.business.subscription.trialEndsAt)}<small>hari tersisa</small></strong>}
            </section>}
            {billingData?.notifications?.filter((item) => !item.read_at).map((item) => <div className="notice renewal-notice" key={item.id} role="status"><strong>{item.title}</strong><span>{item.body}</span></div>)}
            <div className="section-heading activation-plans-heading"><div><h2>Pilih paket aktivasi</h2><p>Pembayaran diproses dengan aman melalui Midtrans.</p></div></div>
            <div className="activation-plan-grid">
              {activationPlans.map((plan) => <button aria-pressed={selectedPlan === plan.id} className={`activation-plan ${selectedPlan === plan.id ? 'selected' : ''} ${plan.featured ? 'featured' : ''}`} key={plan.id} onClick={() => setSelectedPlan(plan.id)} type="button">
                {plan.featured && <span className="plan-tag">{plan.id === 'lifetime' ? 'SEKALI BAYAR' : 'PALING HEMAT'}</span>}
                <span className="plan-label">{plan.label}</span><strong>{rupiah(plan.amount)}</strong><small>{plan.duration}</small>
              </button>)}
            </div>
            <div className="activation-footer">
              <p>Setelah pembayaran dinyatakan berhasil oleh Midtrans, paket aktif otomatis. Demo berlaku satu bulan sejak workspace dibuat.</p>
              <button className="button button-primary" disabled={checkoutBusy || selectedPlan === 'lifetime' && billingData?.business?.subscription?.status === 'lifetime'} onClick={beginPackageCheckout} type="button">{checkoutBusy ? 'Menghubungkan ke Midtrans…' : `Bayar ${rupiah(activationPlans.find((plan) => plan.id === selectedPlan).amount)} via Midtrans`} <span>→</span></button>
            </div>
            <p className="billing-copyright">© 2026 KelolaUsaha.store. Seluruh hak cipta dilindungi.</p>
          </section>
        ) : activePage === 'Pembukuan' && activeUser.role === 'OWNER' ? (
          <section className="content">
            <div className="page-heading"><div><div className="eyebrow">KEUANGAN <span>/</span> PEMBUKUAN</div><h1>Pembukuan &amp; laba rugi</h1><p>Catatan pemasukan dan pengeluaran usaha hanya dapat dilihat dan dikelola Owner.</p></div></div>
            {notice && <div className="notice" role="status">{notice}</div>}
            <div className="activation-summary-grid finance-summary-grid">
              <article className="stat-card"><div className="stat-top"><span>Total pemasukan</span><span className="stat-icon green">↗</span></div><strong>{rupiah(financeSummary.income)}</strong></article>
              <article className="stat-card"><div className="stat-top"><span>Total pengeluaran</span><span className="stat-icon orange">↘</span></div><strong>{rupiah(financeSummary.expense)}</strong></article>
              <article className="stat-card"><div className="stat-top"><span>Laba / rugi bersih</span><span className={`stat-icon ${financeSummary.profit >= 0 ? 'blue' : 'orange'}`}>Rp</span></div><strong className={financeSummary.profit < 0 ? 'finance-loss' : ''}>{rupiah(financeSummary.profit)}</strong></article>
            </div>
            <form className="finance-entry-form" onSubmit={saveFinanceEntry}>
              <label className="field"><span>Jenis</span><select onChange={(event) => setFinanceDraft((current) => ({ ...current, type: event.target.value }))} value={financeDraft.type}><option value="income">Pemasukan</option><option value="expense">Pengeluaran</option></select></label>
              <label className="field"><span>Cabang</span><select onChange={(event) => setFinanceBranchId(event.target.value)} required value={financeBranchId}>{workspaceBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
              <label className="field"><span>Kategori</span><input onChange={(event) => setFinanceDraft((current) => ({ ...current, category: event.target.value }))} placeholder="Contoh: Penjualan / Sewa" required value={financeDraft.category} /></label>
              <label className="field"><span>Keterangan</span><input onChange={(event) => setFinanceDraft((current) => ({ ...current, description: event.target.value }))} placeholder="Rincian transaksi" required value={financeDraft.description} /></label>
              <label className="field"><span>Tanggal</span><input onChange={(event) => setFinanceDraft((current) => ({ ...current, entryDate: event.target.value }))} required type="date" value={financeDraft.entryDate} /></label>
              <label className="field"><span>Nominal</span><div className="input-prefix"><span>Rp</span><input aria-label="Nominal pembukuan" min="1" onChange={(event) => setFinanceDraft((current) => ({ ...current, amount: event.target.value }))} placeholder="0" required type="number" value={financeDraft.amount} /></div></label>
              <button className="button button-primary" type="submit">Simpan catatan <span>＋</span></button>
            </form>
            <section className="table-card full-table">
              <div className="table-heading"><div><h2>Catatan usaha</h2><p>{financeEntries.length} catatan pemasukan dan pengeluaran</p></div></div>
              <div className="table-scroll"><table><thead><tr><th>TANGGAL</th><th>CABANG</th><th>JENIS</th><th>KATEGORI</th><th>KETERANGAN</th><th>NOMINAL</th></tr></thead><tbody>
                {financeEntries.map((entry) => <tr key={entry.id}><td>{formatLedgerEntryDate(entry.entryDate)}</td><td>{entry.branchName || '—'}</td><td>{entry.type === 'income' ? 'Pemasukan' : 'Pengeluaran'}</td><td>{entry.category}</td><td>{entry.description}</td><td className="amount">{entry.type === 'expense' ? '−' : '+'}{rupiah(entry.amount)}</td></tr>)}
                {!financeEntries.length && <tr><td colSpan="6">Belum ada catatan. Tambahkan pemasukan atau pengeluaran usaha.</td></tr>}
              </tbody></table></div>
            </section>
          </section>
        ) : activePage === 'Pusat Bantuan' && activeUser.role === 'PLATFORM_OWNER' ? (
          <section className="content support-page">
            <div className="page-heading"><div><div className="eyebrow">PLATFORM <span>/</span> BANTUAN</div><h1>Pusat Bantuan</h1><p>Kelola percakapan pengguna dan balas melalui aplikasi serta email.</p></div></div>
            {(supportError || supportNotice) && <div className={`notice ${supportError ? 'error-notice' : ''}`} role={supportError ? 'alert' : 'status'}>{supportError || supportNotice}</div>}
            <div className="support-layout">
              <section className="support-inbox">
                <div className="table-heading"><div><h2>Percakapan</h2><p>{supportOwnerTickets.length} tiket bantuan</p></div></div>
                <div className="support-ticket-list">
                  {supportOwnerTickets.map((ticket) => (
                    <button className={`support-ticket ${supportOwnerTicket?.id === ticket.id ? 'active' : ''}`} key={ticket.id} onClick={() => openOwnerSupportTicket(ticket.id).catch((error) => setSupportError(error.message))} type="button">
                      <div><strong>{ticket.requester_name}</strong><span className={`support-status status-${ticket.status}`}>{ticket.status === 'new' ? 'Baru' : ticket.status === 'processing' ? 'Diproses' : ticket.status === 'waiting_user' ? 'Menunggu Pengguna' : 'Selesai'}</span></div>
                      <p>{ticket.subject}</p><small>{ticket.last_message || 'Belum ada pesan'} · {ticket.message_count} pesan</small>
                    </button>
                  ))}
                  {!supportOwnerTickets.length && <div className="support-empty">Belum ada tiket bantuan.</div>}
                </div>
              </section>
              <section className={`support-conversation${supportOwnerTicket ? '' : ' support-conversation-empty-state'}`}>
                {supportOwnerTicket ? (
                  <>
                    <div className="support-conversation-header"><div><strong>{supportOwnerTicket.ticket_number}</strong><h2>{supportOwnerTicket.subject}</h2><p>{supportOwnerTicket.requester_name} · {supportOwnerTicket.requester_email}</p></div><span aria-live="polite" className={`support-realtime-status${supportRealtimeConnected ? ' connected' : ''}`}>{supportRealtimeConnected ? '● Chat real-time aktif' : '○ Menghubungkan chat...'}</span></div>
                    <div className="support-messages">
                      {supportOwnerMessages.map((message) => <article className={`support-message ${message.sender_type}`} key={message.id}><small>{message.sender_type === 'owner' ? 'Tim Support KelolaUsaha.store' : message.sender_name}</small><p>{message.body}</p><time>{new Intl.DateTimeFormat('id-ID', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(message.created_at))}</time></article>)}
                    </div>
                    <form className="support-reply" onSubmit={replyOwnerSupportTicket}>
                      <label className="field"><span>Status tiket</span><select value={supportOwnerStatus} onChange={(event) => setSupportOwnerStatus(event.target.value)}><option value="new">Baru</option><option value="processing">Diproses</option><option value="waiting_user">Menunggu Pengguna</option><option value="resolved">Selesai</option></select></label>
                      <label className="field"><span>Balasan</span><textarea maxLength="5000" minLength="3" required value={supportOwnerReply} onChange={(event) => setSupportOwnerReply(event.target.value)} placeholder="Tulis balasan untuk pengguna..." /></label>
                      <button className="button button-primary" disabled={supportBusy} type="submit">{supportBusy ? 'Mengirim...' : 'Kirim balasan'} <span>→</span></button>
                    </form>
                  </>
                ) : <div className="support-empty"><h2>Pilih percakapan</h2><p>Pilih tiket untuk melihat riwayat dan membalas pengguna.</p></div>}
              </section>
            </div>
          </section>
        ) : activePage === 'Pusat Bantuan' ? (
          <section className="content support-page">
            <div className="page-heading"><div><div className="eyebrow">BANTUAN <span>/</span> SUPPORT</div><h1>Pusat Bantuan KelolaUsaha</h1><p>Ajukan pertanyaan dan pantau balasan tim support.</p></div></div>
            {(supportError || supportNotice) && <div className={`notice ${supportError ? 'error-notice' : ''}`} role={supportError ? 'alert' : 'status'}>{supportError || supportNotice}</div>}
            <div className="support-layout user-support-layout">
              <aside className="support-compose">
                {!supportActiveTicket ? (
                  <form onSubmit={createSupportTicket}>
                    <h2>Mulai percakapan</h2>
                    <label className="field"><span>Nama</span><input required value={supportName} onChange={(event) => setSupportName(event.target.value)} placeholder="Nama Anda" /></label>
                    <label className="field"><span>Email</span><input required type="email" value={supportEmail} onChange={(event) => setSupportEmail(event.target.value)} placeholder="nama@email.com" /></label>
                    <label className="field"><span>Pertanyaan</span><select value={supportSubject} onChange={(event) => setSupportSubject(event.target.value)}><option>Bagaimana cara mendaftarkan usaha?</option><option>Bagaimana cara mengaktifkan paket?</option><option>Bagaimana cara menambah cabang?</option><option>Bagaimana cara mengelola pengguna?</option><option>Saya mengalami kendala pembayaran.</option><option>Pertanyaan lainnya</option></select></label>
                    <div className="support-prompts">{['Bagaimana cara mendaftarkan usaha?', 'Bagaimana cara mengaktifkan paket?', 'Saya mengalami kendala pembayaran.'].map((prompt) => <button key={prompt} type="button" onClick={() => { setSupportSubject(prompt); setSupportDraft(prompt); }}>{prompt}</button>)}</div>
                    <label className="field"><span>Pesan</span><textarea required minLength="3" maxLength="5000" value={supportDraft} onChange={(event) => setSupportDraft(event.target.value)} placeholder="Tuliskan pesan Anda..." /></label>
                    <button className="button button-primary" disabled={supportBusy} type="submit">{supportBusy ? 'Mengirim...' : 'Kirim pesan'} <span>→</span></button>
                  </form>
                ) : (
                  <>
                    <button className="text-button" type="button" onClick={() => { setSupportActiveTicket(null); setSupportMessages([]); setSupportStartNew(true); }}>← Percakapan baru</button>
                    <div className="support-ticket-summary"><strong>{supportActiveTicket.ticket_number}</strong><span>{supportActiveTicket.status}</span></div>
                  </>
                )}
                <div className="support-history-link">
                  <label className="field"><span>Email untuk riwayat percakapan</span><input type="email" value={supportEmail} onChange={(event) => setSupportEmail(event.target.value)} placeholder="Email Anda" /></label>
                  <button className="button button-quiet" type="button" onClick={() => loadSupportTickets(supportEmail).catch((error) => setSupportError(error.message))}>Muat percakapan</button>
                  {supportTickets.map((ticket) => (
                    <button className="support-history-ticket" key={ticket.id} onClick={() => { setSupportStartNew(false); loadSupportConversation(ticket.id, supportEmail).catch((error) => setSupportError(error.message)); }} type="button">
                      {ticket.ticket_number} · {ticket.subject}
                    </button>
                  ))}
                </div>
              </aside>
              <section className={`support-conversation${supportActiveTicket ? '' : ' support-conversation-empty-state'}`}>
                {supportActiveTicket ? (
                  <>
                    <div className="support-conversation-header"><div><strong>{supportActiveTicket.ticket_number}</strong><h2>{supportActiveTicket.subject}</h2></div><span aria-live="polite" className={`support-realtime-status${supportRealtimeConnected ? ' connected' : ''}`}>{supportRealtimeConnected ? '● Chat real-time aktif' : '○ Menghubungkan chat...'}</span></div>
                    <div className="support-messages">
                      {supportMessages.map((message) => <article className={`support-message ${message.sender_type}`} key={message.id}><small>{message.sender_type === 'owner' ? 'Tim KelolaUsaha.store' : 'Anda'}</small><p>{message.body}</p><time>{new Intl.DateTimeFormat('id-ID', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(message.created_at))}</time></article>)}
                    </div>
                    <form className="support-reply" onSubmit={sendSupportMessage}><label className="field"><span>Tuliskan pesan Anda...</span><textarea required minLength="3" maxLength="5000" value={supportDraft} onChange={(event) => setSupportDraft(event.target.value)} placeholder="Pesan lanjutan..." /></label><button className="button button-primary" disabled={supportBusy} type="submit">Kirim pesan <span>→</span></button></form>
                  </>
                ) : (
                  <div className="support-empty"><span className="support-empty-icon">?</span><h2>Halo! Ada yang bisa kami bantu?</h2><p>Riwayat tiket dan balasan terbaru tampil di sini. Silakan mulai percakapan baru atau pilih tiket dari daftar.</p></div>
                )}
              </section>
            </div>
          </section>
        ) : activePage === 'Semua Usaha' && activeUser.role === 'PLATFORM_OWNER' ? (
          <section className="content">
            <div className="page-heading"><div><div className="eyebrow">PLATFORM <span>/</span> OWNER</div><h1>Rekap semua usaha</h1><p>Pantau workspace, masa demo, aktivasi, dan pembayaran.</p></div></div>
            {platformData?.isDemo && <div className="notice" role="status">Mode pratinjau Owner — data contoh dealer motor, bukan data usaha nyata.</div>}
            {billingError && <div className="notice error-notice" role="alert">{billingError}</div>}
            {notice && <div className="notice" role="status">{notice}</div>}
            <div className="activation-summary-grid">
              <article className={`stat-card stat-${themeSettings.statCardStyle}`}><div className="stat-top"><span>Total usaha</span><span className="stat-icon blue">▥</span></div><strong>{platformData?.summary?.total ?? '—'}</strong></article>
              <article className={`stat-card stat-${themeSettings.statCardStyle}`}><div className="stat-top"><span>Demo aktif</span><span className="stat-icon orange">◷</span></div><strong>{platformData?.summary?.trials ?? '—'}</strong></article>
              <article className={`stat-card stat-${themeSettings.statCardStyle}`}><div className="stat-top"><span>Paket aktif</span><span className="stat-icon green">✓</span></div><strong>{platformData?.summary?.active ?? '—'}</strong></article>
              <article className={`stat-card stat-${themeSettings.statCardStyle}`}><div className="stat-top"><span>Total pembayaran</span><span className="stat-icon purple">Rp</span></div><strong className="owner-revenue">{rupiah(platformData?.summary?.paidRevenue ?? 0)}</strong></article>
            </div>
            <section className="table-card full-table">
              <div className="table-heading"><div><h2>Semua workspace</h2><p>{platformData?.businesses?.length ?? 0} usaha terdaftar</p><small>Pembayaran Midtrans tetap mengaktifkan paket otomatis sesuai pembayaran. Aktivasi manual tidak membuat transaksi pembayaran.</small></div></div>
              <div className="table-scroll"><table><thead><tr><th>NAMA USAHA</th><th>PEMILIK</th><th>JENIS USAHA</th><th>PAKET / STATUS</th><th>MASA AKTIF</th><th>PEMBAYARAN</th><th>PENDAPATAN</th><th>KUOTA CABANG</th><th>AKTIVASI MANUAL</th><th>AKSES USAHA</th></tr></thead><tbody>
                {(platformData?.businesses ?? []).map((business) => <tr key={business.id}>
                  <td><strong>{business.name}</strong><small>{business.user_count} pengguna</small></td><td>{business.owner_email || '—'}</td><td>{business.business_type}</td>
                  <td><span className={`activation-status status-${business.status}`}>{business.status === 'trial' ? 'DEMO' : business.status.toUpperCase()}</span><small>{activationPlans.find((plan) => plan.id === business.plan_id)?.label || 'Uji coba'}</small></td>
                  <td>{business.status === 'lifetime' ? 'Selamanya' : new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(business.active_until || business.trial_ends_at))}</td>
                  <td>{business.paid_order_count}</td><td className="amount">{rupiah(business.lifetime_revenue)}</td>
                  <td><div className="platform-branch-limit"><small>Aktif {business.active_branch_count} · kuota dasar {business.branch_limit} · tambahan {business.addon_branch_count}</small><div><input aria-label={`Batas cabang ${business.name}`} min="3" max="10000" onChange={(event) => setPlatformBranchLimits((current) => ({ ...current, [business.id]: event.target.value }))} type="number" value={platformBranchLimits[business.id] ?? business.branch_limit} /><button className="button button-quiet" disabled={platformBranchLimitSaving === business.id || !isAuthenticated} onClick={() => savePlatformBranchLimit(business)} type="button">{platformBranchLimitSaving === business.id ? '…' : 'Atur'}</button></div></div></td>
                  <td><div className="platform-manual-activation"><select aria-label={`Paket aktivasi manual ${business.name}`} disabled={!isAuthenticated} onChange={(event) => setPlatformManualPlanSelections((current) => ({ ...current, [business.id]: event.target.value }))} value={platformManualPlanSelections[business.id] || 'year_1'}>{activationPlans.map((plan) => <option key={plan.id} value={plan.id}>{plan.label}</option>)}</select><button className="button button-quiet" disabled={!isAuthenticated || platformManualActivationSaving === business.id} onClick={() => manuallyActivatePlatformBusiness(business)} type="button">{platformManualActivationSaving === business.id ? '…' : 'Aktifkan'}</button></div></td>
                  <td>{business.workspace_url ? <a aria-label={`Buka workspace ${business.name}`} href={business.workspace_url} rel="noreferrer" target="_blank">Buka usaha ↗</a> : '—'}</td>
                </tr>)}
                {!platformData?.businesses?.length && <tr><td colSpan="10">{isAuthenticated ? 'Belum ada usaha terdaftar.' : 'Masuk sebagai Owner KelolaUsaha.store untuk melihat data semua usaha.'}</td></tr>}
              </tbody></table></div>
            </section>
            <div className="support-owner-summary">
              <section className="table-card"><div className="table-heading"><div><h2>Aktivitas workspace terbaru</h2><p>{platformData?.activity?.recentBusinesses?.length ?? 0} workspace terbaru</p></div></div><div className="table-scroll"><table><thead><tr><th>USAHA</th><th>JENIS</th><th>WAKTU AKTIVASI</th><th>AKTIF SAMPAI</th><th>AKSES USAHA</th></tr></thead><tbody>{(platformData?.activity?.recentBusinesses ?? []).map((business) => <tr key={business.id}><td><strong>{business.name}</strong></td><td>{business.business_type}</td><td>{formatWorkspaceDateTime(business.activated_at || business.created_at)}</td><td>{business.plan_id === 'lifetime' || business.subscription_status === 'lifetime' ? 'Selamanya' : formatWorkspaceDateTime(business.active_until || business.trial_ends_at)}</td><td>{business.workspace_url ? <a aria-label={`Buka workspace ${business.name}`} href={business.workspace_url} rel="noreferrer" target="_blank">Buka usaha ↗</a> : '—'}</td></tr>)}</tbody></table></div></section>
              <section className="table-card"><div className="table-heading"><div><h2>Pembayaran terbaru</h2><p>{platformData?.activity?.recentPayments?.length ?? 0} transaksi terbaru</p></div></div><div className="table-scroll"><table><thead><tr><th>USAHA</th><th>PAKET</th><th>NILAI</th><th>STATUS</th></tr></thead><tbody>{(platformData?.activity?.recentPayments ?? []).map((payment) => <tr key={payment.id}><td><strong>{payment.business_name}</strong></td><td>{payment.plan_id}</td><td className="amount">{rupiah(payment.amount)}</td><td><span className={`activation-status status-${payment.status}`}>{payment.status}</span></td></tr>)}</tbody></table></div></section>
            </div>
            <p className="billing-copyright">© 2026 KelolaUsaha.store. Data rekap hanya tersedia untuk Owner platform.</p>
          </section>
        ) : activePage === 'WhatsApp' && activeUser.role === 'OWNER'
          && isWhatsAppAvailableForBusiness(businessType) ? (
          <WhatsAppSettings
            branches={workspaceBranches}
            initialBranchId={activeUser.branchId
              || activeUser.branch_id
              || workspaceBranches.find((branch) => branch.isPrimary)?.id
              || ''}
          />
        ) : activePage === 'Pengaturan Notifikasi' ? (
          <section className="content theme-settings-page">
            <div className="page-heading"><div><div className="eyebrow">PENGATURAN <span>/</span> NOTIFIKASI</div><h1>Notifikasi Pesanan</h1><p>Pengaturan ini berlaku untuk akun {activeUser.name} dan tersimpan di workspace {workspaceName}.</p></div></div>
            {orderNotificationSettingsError && <div className="notice error-notice" role="alert">{orderNotificationSettingsError}</div>}
            {orderNotificationSettingsNotice && <div className="notice" role="status">{orderNotificationSettingsNotice}</div>}
            <section className="theme-settings-card">
              <div className="table-heading"><div><h2>Peringatan pesanan masuk</h2><p>Atur pemberitahuan pribadi untuk alur pesanan restoran.</p></div></div>
              {orderNotificationSettingsLoading ? <p className="pos-empty">Memuat pengaturan…</p> : <>
                <div className="access-user-settings">
                  <label className="field"><span>Notifikasi pesanan</span><select
                    aria-label="Notifikasi pesanan"
                    disabled={orderNotificationSettingsSaving}
                    onChange={(event) => updateOrderNotificationSetting('orderNotificationsEnabled', event.target.value === 'on')}
                    value={orderNotificationSettings.orderNotificationsEnabled ? 'on' : 'off'}
                  ><option value="on">Aktif</option><option value="off">Nonaktif</option></select></label>
                  <label className="field"><span>Bunyi notifikasi</span><select
                    aria-label="Bunyi notifikasi"
                    disabled={orderNotificationSettingsSaving || !orderNotificationSettings.orderNotificationsEnabled}
                    onChange={(event) => updateOrderNotificationSetting('soundEnabled', event.target.value === 'on')}
                    value={orderNotificationSettings.soundEnabled ? 'on' : 'off'}
                  ><option value="on">Aktif</option><option value="off">Senyap</option></select></label>
                </div>
                <div className="access-user-settings">
                  <div className="field"><span>Notifikasi saat halaman ditutup</span><p className="field-hint">Kirim notifikasi ke perangkat ini meskipun halaman aplikasi tidak terbuka, selama sesi login akun masih aktif.</p></div>
                  <div>
                    <button
                      className={orderNotificationSettings.desktopPushEnabled ? 'button button-quiet' : 'button button-primary'}
                      disabled={orderNotificationSettingsSaving || !orderNotificationPushAvailable}
                      onClick={() => updateOrderNotificationSetting('desktopPushEnabled', !orderNotificationSettings.desktopPushEnabled)}
                      type="button"
                    >
                      {orderNotificationSettingsSaving
                        ? 'Menyimpan…'
                        : orderNotificationSettings.desktopPushEnabled
                          ? 'Nonaktifkan perangkat ini'
                          : 'Aktifkan di perangkat ini'}
                    </button>
                    <small className="receipt-help-note">
                      {orderNotificationPushAvailable
                        ? `Izin browser: ${typeof Notification === 'undefined' ? 'tidak didukung' : Notification.permission}.`
                        : 'Notifikasi latar belakang belum dikonfigurasi pada server.'}
                    </small>
                  </div>
                </div>
              </>}
            </section>
          </section>
        ) : activePage === 'Profil Usaha' ? (
          <BusinessProfileSettings
            canEdit={['OWNER', 'SUPER ADMIN'].includes(activeUser.role)
              && activeUser.permissions.includes('themeManage')}
            error={businessProfileError}
            loading={businessProfileLoading}
            notice={businessProfileNotice}
            onLogoUpload={uploadBusinessLogo}
            onQrisUpload={uploadBusinessQris}
            onSpkBannerUpload={uploadBusinessSpkBanner}
            onProfileChange={setBusinessProfile}
            onSave={saveBusinessProfile}
            profile={businessProfile}
            saving={businessProfileSaving}
            uploading={businessProfileUploading}
          />
        ) : activePage === 'Tampilan Dashboard' ? (
          <DashboardThemeSettings
            activeSettings={themeSettings}
            businessName={workspaceName}
            canManage={canManageTheme}
            draftSettings={themeDraft}
            draftDirty={themeDraftDirty}
            error={themeError}
            history={dashboardThemeHistory}
            notice={demoMode ? `${themeNotice || 'Pratinjau demo — perubahan disimpan lokal dan tidak mengubah data perusahaan.'}` : themeNotice}
            onApply={applyThemeDraft}
            onAssetUpload={uploadDashboardThemeAsset}
            onChange={updateThemeDraft}
            onDiscard={discardThemeDraft}
            onReset={resetThemeDraft}
            onRestore={restorePreviousTheme}
            onSaveDraft={saveThemeDraft}
            previousSettings={previousDashboardTheme}
            saving={themeSaving}
          />
        ) : activePage === 'Pengaturan Nota' ? (
          <section className="content theme-settings-page receipt-settings-page">
            <div className="page-heading"><div><div className="eyebrow">PENGATURAN <span>/</span> NOTA DIGITAL</div><h1>Studio Nota</h1><p>Atur tampilan nota untuk workspace {workspaceName} · {businessTypes[businessType]?.label || 'Usaha'}.</p></div></div>
            {themeNotice && <div className="notice" role="status">{themeNotice}</div>}
            {themeError && <div className="notice error-notice" role="alert">{themeError}</div>}
            {demoMode && <div className="notice">Pratinjau demo — pengaturan nota disimpan lokal dan tidak mengubah data perusahaan.</div>}
            <div className="receipt-setup-grid">
              <section className="theme-settings-card receipt-setup-controls">
                <div className="table-heading"><div><h2>Gaya nota</h2><p>Pilih format yang cocok dengan cara usaha Anda melayani pelanggan.</p></div></div>
                <div className="receipt-mode-options">
                  {receiptModes.map((mode) => <button
                    aria-pressed={receiptSettings.mode === mode.id}
                    className={`receipt-mode-option ${receiptSettings.mode === mode.id ? 'selected' : ''}`}
                    key={mode.id}
                    onClick={() => setThemeSettings((current) => ({
                      ...current,
                      receiptSettings: { ...current.receiptSettings, mode: mode.id },
                    }))}
                    type="button"
                  >
                    <strong>{mode.name}</strong><small>{mode.description}</small>
                  </button>)}
                </div>
                <div className="receipt-accent-section">
                  <strong>Warna aksen</strong>
                  <div className="receipt-accent-options">
                    {receiptAccents.map((accent) => <button
                      aria-label={`Pilih warna nota ${accent.name}`}
                      aria-pressed={receiptSettings.accent === accent.id}
                      className={`receipt-accent-option ${receiptSettings.accent === accent.id ? 'selected' : ''}`}
                      key={accent.id}
                      onClick={() => setThemeSettings((current) => ({
                        ...current,
                        receiptSettings: { ...current.receiptSettings, accent: accent.id },
                      }))}
                      style={{ '--receipt-accent': accent.color, '--receipt-accent-background': accent.background }}
                      type="button"
                    >
                      <i /><span>{accent.name}</span>
                    </button>)}
                  </div>
                </div>
                <label className="field"><span>Alamat usaha pada nota</span><input
                  maxLength="240"
                  onChange={(event) => setThemeSettings((current) => ({
                    ...current,
                    receiptSettings: { ...current.receiptSettings, storeAddress: event.target.value },
                  }))}
                  placeholder="Contoh: Jl. Melati Raya No. 18, Jakarta"
                  value={receiptSettings.storeAddress}
                /></label>
                <label className="field"><span>Kontak / WhatsApp pada nota</span><input
                  autoComplete="tel"
                  maxLength="32"
                  onChange={(event) => setThemeSettings((current) => ({
                    ...current,
                    receiptSettings: { ...current.receiptSettings, storePhone: event.target.value },
                  }))}
                  placeholder="Contoh: 0812-3456-7890"
                  value={receiptSettings.storePhone}
                /></label>
                <label className="field"><span>Judul nota</span><input
                  maxLength="60"
                  onChange={(event) => setThemeSettings((current) => ({
                    ...current,
                    receiptSettings: { ...current.receiptSettings, title: event.target.value },
                  }))}
                  placeholder="Contoh: NOTA LAUNDRY"
                  value={receiptSettings.title}
                /></label>
                {businessType === 'laundry' && <label className="field"><span>Perhatian pada nota (satu baris per poin)</span><textarea
                  maxLength="500"
                  onChange={(event) => setThemeSettings((current) => ({
                    ...current,
                    receiptSettings: { ...current.receiptSettings, attentionNote: event.target.value },
                  }))}
                  rows="3"
                  value={receiptSettings.attentionNote}
                /></label>}
                <label className="field"><span>Catatan kaki nota</span><textarea
                  maxLength="240"
                  onChange={(event) => setThemeSettings((current) => ({
                    ...current,
                    receiptSettings: { ...current.receiptSettings, footerNote: event.target.value },
                  }))}
                  value={receiptSettings.footerNote}
                /></label>
              </section>
              <section className="theme-settings-card receipt-preview-card">
                <div className="table-heading"><div><h2>Pratinjau langsung</h2><p>Contoh nota sesuai jenis usaha dan pilihan Anda.</p></div></div>
                <div className="receipt-preview-stage">
                  <img
                    alt={`Pratinjau nota ${businessTypes[businessType]?.label || 'usaha'}`}
                    src={sampleReceiptImage}
                  />
                </div>
                <div className="receipt-preview-meta">
                  <span>{receiptModes.find(({ id }) => id === receiptSettings.mode)?.name}</span>
                  <span><i style={{ background: activeReceiptAccent.color }} />{activeReceiptAccent.name}</span>
                </div>
              </section>
            </div>
            <section className="theme-settings-card printer-setup-card">
              <div className="table-heading"><div><h2>Set Up Printer</h2><p>Pengaturan printer tersedia untuk semua jenis usaha dan disimpan khusus di perangkat ini.</p></div></div>
              <div className="printer-setup-options">
                <label className="field"><span>Koneksi printer</span><select
                  aria-label="Koneksi printer"
                  onChange={(event) => updatePrinterSettings({ connection: event.target.value })}
                  value={printerSettings.connection}
                >
                  <option value="system">Printer perangkat (USB / Wi-Fi / jaringan)</option>
                  <option value="bluetooth">Printer Bluetooth</option>
                </select></label>
                <label className="field"><span>Lebar struk thermal</span><select
                  aria-label="Lebar struk thermal"
                  onChange={(event) => updatePrinterSettings({ paperWidth: event.target.value })}
                  value={printerSettings.paperWidth}
                >
                  <option value="58">58 mm</option>
                  <option value="80">80 mm</option>
                </select></label>
              </div>
              {printerSetupError && <p className="notice error-notice" role="alert">{printerSetupError}</p>}
              {printerSetupNotice && <p className="notice" role="status">{printerSetupNotice}</p>}
              {printerSettings.connection === 'bluetooth' ? (
                <div className="printer-bluetooth-guide">
                  <h3>Set Up Printer Bluetooth</h3>
                  <ol>
                    <li>Pasangkan printer melalui pengaturan Bluetooth Windows atau Android.</li>
                    <li>Pasang driver atau layanan cetak dari produsen printer bila diminta.</li>
                    <li>Saat mencetak nota, pilih nama printer Bluetooth di dialog cetak browser.</li>
                  </ol>
                  <p>Printer Bluetooth Classic/SPP perlu dikenali sistem atau driver produsennya. Browser tidak dapat mengirim cetak langsung ke semua model Bluetooth.</p>
                </div>
              ) : (
                <p className="printer-connection-note">Pastikan printer sudah terpasang pada perangkat. Pilih printer tujuan melalui dialog cetak browser saat mencetak nota.</p>
              )}
              <small className="printer-connection-note">Lebar 58 mm memakai area cetak thermal yang sesuai; pilih gaya nota Struk Thermal agar pengaturan lebar diterapkan.</small>
            </section>
            <div className="theme-save-row"><span>Pengaturan ini hanya berlaku untuk usaha {workspaceName}.</span><button className="button button-primary" disabled={themeSaving} onClick={() => saveTheme('Pengaturan nota berhasil disimpan untuk perusahaan ini.', 'Pengaturan nota pratinjau tersimpan pada browser ini.')} type="button">{themeSaving ? 'Menyimpan…' : 'Simpan pengaturan nota'} <span>→</span></button></div>
          </section>
        ) : activePage === 'Menu Digital' ? (
          <section className="content pos-page">
            <div className="page-heading"><div><div className="eyebrow">RESTORAN / KAFE <span>/</span> MENU</div><h1>Menu Digital</h1><p>Buat dan bagikan QR agar pelanggan dapat membuka menu digital usaha Anda.</p></div></div>
            {notice && <div className="notice" role="status">{notice}</div>}
            {['OWNER', 'SUPER ADMIN'].includes(activeUser.role) && <section className="restaurant-qr-panel">
              <div className="table-heading"><div><h2>QR Code Menu Digital</h2><p>Buat satu QR untuk menu umum atau QR per meja dengan nomor meja otomatis.</p></div></div>
              <form className="restaurant-qr-controls" onSubmit={generateRestaurantQrCodes}>
                <label className="field"><span>Pilihan QR</span><select aria-label="Jenis QR menu" onChange={(event) => setRestaurantQrMode(event.target.value)} value={restaurantQrMode}><option value="general">Satu QR menu umum</option><option value="tables">QR untuk setiap meja</option></select></label>
                {restaurantQrMode === 'tables' && <label className="field"><span>Jumlah meja</span><input aria-label="Jumlah meja" max="100" min="1" onChange={(event) => setRestaurantQrTableCount(event.target.value)} required type="number" value={restaurantQrTableCount} /></label>}
                <button className="button button-primary" disabled={restaurantQrBusy} type="submit">{restaurantQrBusy ? 'Membuat QR…' : 'Buat QR Code'} <span>→</span></button>
              </form>
              <p className="restaurant-qr-note">QR membuka tautan menu digital untuk workspace {workspaceName}. QR meja otomatis mengisi nomor meja pada pesanan.</p>
              {restaurantQrCodes.length > 0 && <div className="restaurant-qr-grid">
                {restaurantQrCodes.map((code) => <article className="restaurant-qr-card" key={code.tableNumber || code.url}>
                  <img alt={code.tableNumber ? `QR menu meja ${code.tableNumber}` : 'QR menu umum'} src={code.dataUrl} />
                  <strong>{code.tableNumber ? `Meja ${code.tableNumber}` : 'Menu umum'}</strong>
                  <div className="restaurant-qr-actions">
                    <button className="button button-quiet" disabled={Boolean(restaurantQrDownloadBusy)} onClick={() => downloadRestaurantQrCode(code, 'jpg')} type="button">{restaurantQrDownloadBusy === `${code.tableNumber || 'umum'}-jpg` ? 'Menyiapkan JPG…' : 'Unduh JPG'}</button>
                    <button className="button button-quiet" disabled={Boolean(restaurantQrDownloadBusy)} onClick={() => downloadRestaurantQrCode(code, 'pdf')} type="button">{restaurantQrDownloadBusy === `${code.tableNumber || 'umum'}-pdf` ? 'Menyiapkan PDF…' : 'Unduh PDF'}</button>
                    <a href={code.url} rel="noreferrer" target="_blank">Buka menu</a>
                  </div>
                </article>)}
              </div>}
              <small className="restaurant-qr-demo-note">
                {isServerBackedRestaurantWorkspace
                  ? 'Pesanan QR tersimpan di server, masuk ke antrean waiter, lalu diteruskan ke kasir setelah dikonfirmasi.'
                  : 'Pemesanan QR ini tersimpan lokal di browser demo. Hubungkan workspace ke server untuk menerima pesanan lintas perangkat.'}
              </small>
            </section>}
            {!['OWNER', 'SUPER ADMIN'].includes(activeUser.role) && <section className="table-card receipt-empty">
              <h2>QR Menu Digital</h2>
              <p>QR dikelola oleh Owner workspace. Untuk mencatat pesanan pelanggan secara langsung, buka menu Input Pesanan.</p>
            </section>}
          </section>
        ) : activePage === 'Input Pesanan' ? (
          <section className="content pos-page restaurant-input-page">
            <div className="restaurant-input-hero">
              <div><span className="restaurant-input-eyebrow">RESTORAN / KAFE · OPERASIONAL</span><h1>Input Pesanan</h1><p>Pilih menu, atur jumlah, lalu kirim ke kasir. Semua harga dihitung otomatis.</p></div>
              <div className="restaurant-input-brand">
                {workspaceLogoUrl ? <img alt={`${workspaceName} logo`} src={workspaceLogoUrl} /> : <span aria-hidden="true">{workspaceName.trim().charAt(0).toUpperCase() || 'M'}</span>}
                <strong>{workspaceName}</strong>
              </div>
            </div>
            {notice && <div className="notice" role="status">{notice}</div>}
            <nav aria-label="Halaman daftar menu dan pesanan" className="restaurant-input-steps">
              <button aria-current={restaurantInputStep === 'menu' ? 'step' : undefined} className={restaurantInputStep === 'menu' ? 'active' : ''} onClick={() => setRestaurantInputStep('menu')} type="button">1. Daftar menu</button>
              <button aria-current={restaurantInputStep === 'order' ? 'step' : undefined} className={restaurantInputStep === 'order' ? 'active' : ''} onClick={() => setRestaurantInputStep('order')} type="button">2. Pesanan{restaurantInputItemCount > 0 ? ` (${restaurantInputItemCount})` : ''}</button>
            </nav>
            {restaurantInputStep === 'menu' ? (
              <>
                <div className="restaurant-input-tools">
                  <button aria-expanded={restaurantInputSearchOpen} className="restaurant-input-search-toggle" onClick={() => {
                    setRestaurantInputSearchOpen((open) => !open);
                    if (restaurantInputSearchOpen) setRestaurantInputSearchTerm('');
                  }} type="button"><span aria-hidden="true">⌕</span>{restaurantInputSearchOpen ? 'Tutup pencarian' : 'Cari menu'}</button>
                  {restaurantInputSearchOpen && <input aria-label="Cari menu" autoFocus onChange={(event) => setRestaurantInputSearchTerm(event.target.value)} placeholder="Ketik nama menu..." type="search" value={restaurantInputSearchTerm} />}
                </div>
                <div aria-label="Filter jenis menu" className="restaurant-menu-categories restaurant-input-categories" role="group">
                  <button aria-pressed={restaurantInputMenuCategory === 'all'} className={restaurantInputMenuCategory === 'all' ? 'active' : ''} onClick={() => setRestaurantInputMenuCategory('all')} type="button">Semua menu</button>
                  {restaurantMenuCategories.map((category) => <button aria-pressed={restaurantInputMenuCategory === category} className={restaurantInputMenuCategory === category ? 'active' : ''} key={category} onClick={() => setRestaurantInputMenuCategory(category)} type="button">{category}</button>)}
                  {priceItems.some((item) => !item.category) && <button aria-pressed={restaurantInputMenuCategory === 'uncategorized'} className={restaurantInputMenuCategory === 'uncategorized' ? 'active' : ''} onClick={() => setRestaurantInputMenuCategory('uncategorized')} type="button">Lainnya</button>}
                </div>
                <section className="pos-catalog restaurant-input-catalog">
                  <div className="table-heading"><div><h2>Daftar menu</h2><p>Pilih menu untuk mulai membuat pesanan</p></div>{cart.length > 0 && <button className="restaurant-input-cart-shortcut" onClick={() => setRestaurantInputStep('order')} type="button">Pesanan {restaurantInputItemCount} item · {rupiah(cartTotal)} →</button>}</div>
                <div className="pos-product-grid">
                  {restaurantInputMenuItems.map((item) => (
                    <button className="pos-product" key={item.id} onClick={() => addRestaurantMenuItem(item)} type="button">
                      <img alt="" className="pos-product-image" src={getRestaurantMenuImage(item)} />
                      <span className="restaurant-input-product-badges">
                        {item.isBestSeller && <small className="best-seller">BEST SELLER</small>}
                        {item.isFavorite && <small className="favorite">FAVORIT</small>}
                      </span>
                      <span className="restaurant-input-product-title"><strong>{item.name}</strong><span aria-hidden="true">＋</span></span>
                      <small className="restaurant-input-product-category">{item.category || 'Menu pilihan'}</small>
                      <span className="restaurant-input-product-price">{rupiah(item.price)} <small>/ {item.unit}</small></span>
                    </button>
                  ))}
                  {!priceItems.length && <p className="pos-empty">Menu belum tersedia. Tambahkan produk melalui Daftar Harga.</p>}
                  {!!priceItems.length && !restaurantInputMenuItems.length && <p className="pos-empty">Menu tidak ditemukan. Coba kata kunci lain.</p>}
                </div>
                </section>
              </>
            ) : (
              <form aria-label="Pesanan restoran" className="pos-cart digital-order-form restaurant-input-cart" onSubmit={submitRestaurantOrder}>
                <div className="table-heading restaurant-input-order-heading">
                  <div><h2>Pesanan Anda</h2><p>{cart.length} jenis menu · {restaurantInputItemCount} item</p></div>
                  <div>
                    <button className="text-button" onClick={() => setRestaurantInputStep('menu')} type="button">＋ Tambah pesanan</button>
                    {!!cart.length && <button className="text-button" onClick={() => setCart([])} type="button">Kosongkan</button>}
                  </div>
                </div>
                <div className="pos-cart-items">
                  {cart.map((item) => <div className="pos-cart-row" key={item.id}>
                    <div><strong>{item.name}</strong><small>{rupiah(item.price)} / {item.unit}</small></div>
                    <div className="pos-quantity"><button aria-label={`Kurangi ${item.name}`} onClick={() => updateCartQuantity(item.id, item.quantity - 1)} type="button">−</button><output aria-label={`Jumlah ${item.name}`}>{item.quantity}</output><button aria-label={`Tambah ${item.name}`} onClick={() => updateCartQuantity(item.id, item.quantity + 1)} type="button">+</button></div>
                    <strong className="pos-line-total">{rupiah(item.price * item.quantity)}</strong>
                  </div>)}
                  {!cart.length && <p className="pos-empty">Pilih menu untuk mulai memesan.</p>}
                </div>
                {!!cart.length && <>
                  <div className="pos-customer-fields">
                    <label className="field"><span>Nama pemesan</span><input autoComplete="name" onChange={(event) => setPosCustomer(event.target.value)} placeholder="Nama Anda" required value={posCustomer} /></label>
                    <label className="field"><span>Nomor HP / WhatsApp</span><input autoComplete="tel" onChange={(event) => setPosWhatsApp(event.target.value)} placeholder="08xxxxxxxxxx" required type="tel" value={posWhatsApp} /></label>
                    <label className="field"><span>Nomor meja</span><input aria-label="Nomor meja" onChange={(event) => setPosTableNumber(event.target.value)} placeholder="Contoh: 05" required value={posTableNumber} /></label>
                    <label className="field"><span>Waktu pembayaran</span><select onChange={(event) => setOrderPaymentTiming(event.target.value)} value={orderPaymentTiming}><option>Bayar di awal</option><option>Nanti di kasir</option></select></label>
                    <label className="field"><span>Catatan khusus (opsional)</span><textarea maxLength="500" onChange={(event) => setOrderSpecialNotes(event.target.value)} placeholder="Contoh: tanpa bawang" rows="3" value={orderSpecialNotes} /></label>
                  </div>
                  <div className="pos-total-row"><span>Total pesanan</span><strong>{rupiah(cartTotal)}</strong></div>
                  <button className="button button-primary pos-submit" disabled={restaurantOrderBusyId === 'new-order'} type="submit">{restaurantOrderBusyId === 'new-order' ? 'Mengirim pesanan…' : 'Kirim pesanan ke kasir'} <span>→</span></button>
                  <small className="pos-demo-note">{isAuthenticated ? 'Pesanan tersimpan di workspace dan akan muncul pada antrean kasir.' : 'Pembayaran dikonfirmasi oleh kasir. Pesanan demo tersimpan sementara di sesi ini.'}</small>
                </>}
              </form>
            )}
          </section>
        ) : activePage === 'Layar Dapur' && businessType === 'restaurant' ? (
          <section className="content restaurant-kitchen-page">
            <div className="page-heading restaurant-kitchen-heading">
              <div>
                <div className="eyebrow">RESTORAN / KAFE <span>/</span> OPERASIONAL</div>
                <h1>Layar Dapur</h1>
                <p>Pesanan yang sudah disetujui kasir akan muncul di antrean dapur.</p>
              </div>
              <div className="restaurant-kitchen-refresh">
                <strong>Otomatis diperbarui setiap 30 detik</strong>
                <span>Terakhir diperbarui: {restaurantOrdersLastUpdated
                  ? new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(restaurantOrdersLastUpdated)
                  : 'menunggu data'}</span>
              </div>
            </div>
            {notice && <div className="notice" role="status">{notice}</div>}
            <div className="restaurant-kitchen-columns">
              {restaurantKitchenStages.map((stage) => {
                const stageOrders = restaurantOrders
                  .filter((order) => getRestaurantKitchenStage(order) === stage.status)
                  .sort((left, right) => Date.parse(left.createdAt) - Date.parse(right.createdAt));
                return (
                  <section aria-label={stage.title} className={`restaurant-kitchen-column kitchen-${stage.status}`} key={stage.status}>
                    <header>
                      <h2>{stage.title}</h2>
                      <span>{stageOrders.length}</span>
                    </header>
                    <div className="restaurant-kitchen-tickets">
                      {stageOrders.map((order) => (
                        <article className="restaurant-kitchen-ticket" key={order.receiptNumber}>
                          <div className="restaurant-kitchen-ticket-heading">
                            <strong>{order.receiptNumber}</strong>
                            <span aria-label="Lama pesanan" className="restaurant-kitchen-timer">
                              {formatRestaurantOrderDuration(order.createdAt, restaurantKitchenNow)}
                            </span>
                          </div>
                          <p className="restaurant-kitchen-customer"><strong>Pemesan:</strong> {order.customer || '—'}</p>
                          <h3>Meja {order.tableNumber || '—'}</h3>
                          <ul>
                            {order.items.map((item) => (
                              <li key={item.id}><strong>{item.quantity}×</strong> {item.name}</li>
                            ))}
                          </ul>
                          {order.specialNotes && <p className="restaurant-kitchen-notes"><strong>Catatan:</strong> {order.specialNotes}</p>}
                          {stage.action
                            ? <button
                              className="button button-primary"
                              disabled={restaurantOrderBusyId === order.id}
                              onClick={() => updateRestaurantKitchenStatus(order, stage.nextStatus)}
                              type="button"
                            >
                              {restaurantOrderBusyId === order.id ? 'Memperbarui…' : stage.action}
                            </button>
                            : <span className="restaurant-kitchen-waiter">Menunggu waiter mengambil</span>}
                        </article>
                      ))}
                      {!stageOrders.length && <p className="restaurant-kitchen-empty">Tidak ada pesanan di tahap ini.</p>}
                    </div>
                  </section>
                );
              })}
            </div>
          </section>
        ) : activePage === 'Pesanan' ? (
          <section className="content">
            <div className="page-heading"><div><div className="eyebrow">RESTORAN / KAFE <span>/</span> OPERASIONAL</div><h1>Pesanan</h1><p>Alur pesanan QR: waiter mengonfirmasi ke pelanggan → kirim ke kasir → dapur → diantar.</p></div>{activeUser.permissions.includes('posAccess') && <button className="button button-primary" onClick={() => openPage('Input Pesanan')} type="button">＋ Input pesanan</button>}</div>
            {notice && <div className="notice" role="status">{notice}</div>}
            <div className="restaurant-order-list">
              {visibleRestaurantOrders.map((order) => <article className="restaurant-order-card" key={order.receiptNumber}>
                <div className="restaurant-order-heading">
                  <div><span className="spk-id">{order.receiptNumber}</span><h2>{order.customer} · Meja {order.tableNumber}</h2><p>{order.whatsapp} · {new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(order.createdAt))}</p></div>
                  <div className="restaurant-order-badges"><span className="order-status-badge">{order.orderStatus}</span><span className={`order-payment-badge ${order.paymentStatus === 'LUNAS' ? 'paid' : ''}`}>{order.paymentStatus}</span></div>
                </div>
                <div className="restaurant-order-items">{order.items.map((item) => <span key={item.id}>{item.name} × {item.quantity}</span>)}</div>
                {order.specialNotes && <p className="restaurant-order-note"><strong>Catatan khusus:</strong> {order.specialNotes}</p>}
                <div className="restaurant-order-footer"><span>{order.paymentTiming} · <strong>{rupiah(order.total)}</strong></span><div className="restaurant-order-actions">
                  {order.status === 'awaiting_waiter' && canConfirmWaiterOrders && <button className="button button-primary" disabled={restaurantOrderBusyId === order.id} onClick={() => updateRestaurantWaiterStatus(order, 'waiter_confirmed')} type="button">Konfirmasi ke pelanggan</button>}
                  {order.status === 'waiter_confirmed' && canConfirmWaiterOrders && <button className="button button-primary" disabled={restaurantOrderBusyId === order.id} onClick={() => updateRestaurantWaiterStatus(order, 'awaiting_cashier')} type="button">Kirim ke kasir</button>}
                  {order.orderStatus === 'MENUNGGU APPROVAL KASIR' && <button className="button button-primary" disabled={restaurantOrderBusyId === order.id} onClick={() => approveRestaurantOrder(order)} type="button">Setujui &amp; kirim ke dapur</button>}
                  {order.orderStatus === 'SIAP DIANTAR' && (activeUser.permissions.includes('waiterAccess') || ['OWNER', 'ADMIN', 'SUPER ADMIN'].includes(activeUser.role)) && <button aria-label="Waiter: tandai diantar" className="button button-primary" disabled={restaurantOrderBusyId === order.id} onClick={() => updateRestaurantOrderStatus(order.receiptNumber, 'SELESAI')} type="button">Waiter: tandai diantar</button>}
                  {order.paymentStatus !== 'LUNAS' && activeUser.permissions.includes('posAccess') && <button className="button button-quiet" disabled={restaurantOrderBusyId === order.id} onClick={() => markRestaurantOrderPaid(order.receiptNumber)} type="button">Konfirmasi pembayaran lunas</button>}
                </div></div>
              </article>)}
              {!visibleRestaurantOrders.length && <section className="table-card receipt-empty"><h2>Belum ada pesanan</h2><p>{isWaiterOnly ? 'Pesanan yang perlu dikonfirmasi waiter atau diantar akan muncul di sini.' : 'Pesanan dari Menu Digital akan muncul di antrean ini.'}</p>{activeUser.permissions.includes('posAccess') && <button className="button button-primary" onClick={() => openPage('Input Pesanan')} type="button">Input pesanan <span>→</span></button>}</section>}
            </div>
          </section>
        ) : activePage === 'Status Cucian' && businessType === 'laundry' ? (
          <LaundryOrdersWorkspace
            orders={laundryOrders}
            workspaceName={workspaceName}
            notice={notice}
            busyOrderId={laundryOrderBusyId}
            onAdvanceStatus={advanceLaundryOrder}
            onRecordPayment={recordLaundryPayment}
            onOpenCashier={() => openPage('Kasir')}
            onShareWhatsApp={shareLaundryWhatsApp}
            receiptSettings={receiptSettings}
            receiptAccent={activeReceiptAccent}
          />
        ) : activePage === 'Kasir' && businessType === 'laundry' ? (
          <LaundryCashierWorkspace
            draft={laundryCheckoutPending ? {
              customerName: posCustomer,
              customerPhone: posWhatsApp,
              dueAt: new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' })
                .format(new Date(`${laundryDueDate}T00:00:00`)),
              total: cartTotal,
              weight: Number(laundryWeightKg),
              clothingItems: laundryClothingItems.map((item) => ({
                name: item.name.trim(),
                quantity: Number(item.quantity),
              })),
              items: cart,
            } : null}
            unpaidOrders={laundryOrders.filter((order) => (
              order.paymentTiming !== 'after_completion'
              && !['paid', 'refunded'].includes(order.paymentStatus)
              && !['cancelled', 'returned'].includes(order.status)
            ))}
            notice={notice}
            busyOrderId={laundryOrderBusyId}
            saving={laundryOrderSaving}
            paymentAmount={posAmountPaid}
            paymentMethod={posPaymentMethod}
            onPaymentAmountChange={setPosAmountPaid}
            onPaymentMethodChange={setPosPaymentMethod}
            onSubmitDraft={savePosTransaction}
            onRecordPayment={recordLaundryPayment}
            onStartNew={() => openPage('Transaksi Baru')}
          />
        ) : (activePage === 'Kasir' && businessType !== 'laundry')
          || (activePage === 'Transaksi Baru' && businessType === 'laundry') ? (
          <section className="content pos-page" data-business-type={businessType}>
            <div className="page-heading">
              <div><div className="eyebrow">OPERASIONAL <span>/</span> {businessType === 'laundry' ? 'INPUT PESANAN' : 'POS'}</div><h1>{businessType === 'laundry' ? 'Transaksi Baru' : 'Kasir'}</h1><p>{businessType === 'laundry' ? 'Catat pakaian, berat timbangan, dan layanan sebelum menentukan pembayaran.' : `Catat penjualan ${businessTypes[businessType].label.toLowerCase()} dan siapkan nota untuk pelanggan.`}</p></div>
              {businessType !== 'laundry' && <span className="pos-cashier">Kasir: {activeUser.name}</span>}
            </div>
            {notice && <div className="notice" role="status">{notice}</div>}
            <div className="pos-layout">
              <section className="pos-catalog">
                {businessType === 'laundry' ? (
                  <>
                    <div className="table-heading"><div><span className="laundry-pos-eyebrow">LAYANAN LAUNDRY</span><h2>Pilih paket layanan</h2><p>Tentukan paket dan jumlah sebelum ditambahkan ke transaksi.</p></div></div>
                    <div className="laundry-package-picker">
                      {priceItems.length > 0 ? (
                        <>
                          <div className="laundry-intake-items">
                            <div>
                              <strong>Data pakaian saat diterima</strong>
                              <small>Catat jenis dan jumlah pakaian sebelum cucian diproses.</small>
                            </div>
                            {laundryClothingItems.map((item, index) => (
                              <div className="laundry-intake-item-row" key={index}>
                                <label className="field">
                                  <span>Jenis pakaian {index + 1}</span>
                                  <input
                                    aria-label={`Jenis pakaian ${index + 1}`}
                                    onChange={(event) => updateLaundryClothingItem(index, 'name', event.target.value)}
                                    placeholder="Contoh: Kemeja"
                                    required
                                    value={item.name}
                                  />
                                </label>
                                <label className="field">
                                  <span>Jumlah</span>
                                  <input
                                    aria-label={`Jumlah pakaian ${index + 1}`}
                                    min="1"
                                    onChange={(event) => updateLaundryClothingItem(index, 'quantity', event.target.value)}
                                    required
                                    step="1"
                                    type="number"
                                    value={item.quantity}
                                  />
                                </label>
                                {laundryClothingItems.length > 1 && (
                                  <button
                                    aria-label={`Hapus jenis pakaian ${index + 1}`}
                                    className="text-button"
                                    onClick={() => removeLaundryClothingItem(index)}
                                    type="button"
                                  >
                                    Hapus
                                  </button>
                                )}
                              </div>
                            ))}
                            <button className="text-button" onClick={addLaundryClothingItem} type="button">＋ Tambah jenis pakaian</button>
                          </div>
                          <label className="field">
                            <span>Berat timbangan awal (kg)</span>
                            <input
                              aria-label="Berat timbangan awal"
                              min="0.01"
                              onChange={(event) => updateLaundryWeight(event.target.value)}
                              placeholder="Contoh: 2,5"
                              required
                              step="0.01"
                              type="number"
                              value={laundryWeightKg}
                            />
                          </label>
                          <label className="field">
                            <span>Paket laundry</span>
                            <select
                              aria-label="Pilih paket laundry"
                              onChange={(event) => setSelectedLaundryPackageId(event.target.value)}
                              value={priceItems.some((item) => item.id === selectedLaundryPackageId)
                                ? selectedLaundryPackageId
                                : priceItems[0].id}
                            >
                              {priceItems.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                            </select>
                          </label>
                          {(() => {
                            const selectedPackage = priceItems.find((item) => item.id === selectedLaundryPackageId)
                              || priceItems[0];
                            const isWeightBased = selectedPackage.unit === 'kg';
                            const quantity = Number(isWeightBased ? laundryWeightKg : laundryPackageQuantity) || 0;
                            return (
                              <>
                                <div className="laundry-package-summary">
                                  <span className="laundry-package-icon">✦</span>
                                  <div><small>Harga per {selectedPackage.unit}</small><strong>{rupiah(selectedPackage.price)}</strong></div>
                                  <div className="laundry-package-estimate"><small>Subtotal paket</small><strong>{rupiah(selectedPackage.price * quantity)}</strong></div>
                                </div>
                                <div className="laundry-package-actions">
                                  {isWeightBased ? (
                                    <div className="laundry-weight-reference"><small>Berat harga</small><strong>{quantity.toLocaleString('id-ID', { maximumFractionDigits: 2 })} kg</strong></div>
                                  ) : (
                                    <label className="field">
                                      <span>Jumlah paket ({selectedPackage.unit})</span>
                                      <input
                                        aria-label="Jumlah paket laundry"
                                        min="1"
                                        onChange={(event) => setLaundryPackageQuantity(event.target.value)}
                                        step="1"
                                        type="number"
                                        value={laundryPackageQuantity}
                                      />
                                    </label>
                                  )}
                                  <button className="button button-primary" disabled={quantity <= 0} onClick={addSelectedLaundryPackage} type="button">
                                    Tambah paket <span>＋</span>
                                  </button>
                                </div>
                              </>
                            );
                          })()}
                        </>
                      ) : <p className="pos-empty">Paket belum tersedia. Tambahkan layanan melalui Daftar Harga.</p>}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="table-heading"><div><h2>Produk &amp; jasa</h2><p>Pilih item untuk menambahkannya ke transaksi</p></div></div>
                    <div className="pos-product-grid">
                      {priceItems.map((item) => <button className="pos-product" key={item.id} onClick={() => addToCart(item)} type="button">
                        <span className="pos-product-icon">＋</span><strong>{item.name}</strong><small>{rupiah(item.price)} / {item.unit}</small>
                      </button>)}
                      {priceItems.length === 0 && <p className="pos-empty">Belum ada harga. Tambahkan produk atau jasa melalui menu Daftar Harga.</p>}
                    </div>
                  </>
                )}
              </section>
              <form className="pos-cart" onSubmit={savePosTransaction}>
                <div className="table-heading"><div><h2>Transaksi baru</h2><p>{cart.length} jenis item</p></div><button className="text-button" onClick={() => setCart([])} type="button">Kosongkan</button></div>
                <section className="pos-receipt-settings" aria-label="Pengaturan nota aktif">
                  <div className="pos-receipt-settings-heading"><span>Nota aktif dari pengaturan Owner</span><strong>{receiptModes.find(({ id }) => id === receiptSettings.mode)?.name}</strong></div>
                  <div className="pos-receipt-settings-accent"><i style={{ background: activeReceiptAccent.color }} />Aksen {activeReceiptAccent.name}</div>
                  <small>{receiptSettings.storeAddress || 'Alamat usaha belum ditambahkan pada nota.'}</small>
                  <details className="pos-receipt-settings-details">
                    <summary>Lihat pratinjau nota</summary>
                    <img alt={`Contoh nota ${businessTypes[businessType]?.label || 'usaha'}`} src={sampleReceiptImage} />
                  </details>
                </section>
                <div className="pos-cart-items">
                  {cart.map((item) => <div className="pos-cart-row" key={item.id}>
                    <div><strong>{item.name}</strong><small>{rupiah(item.price)} / {item.unit}</small></div>
                    <div className="pos-quantity"><button aria-label={`Kurangi ${item.name}`} onClick={() => updateCartQuantity(item.id, Number((item.quantity - (businessType === 'laundry' && item.unit === 'kg' ? 0.1 : 1)).toFixed(2)))} type="button">−</button><span>{item.quantity}</span><button aria-label={`Tambah ${item.name}`} onClick={() => updateCartQuantity(item.id, Number((item.quantity + (businessType === 'laundry' && item.unit === 'kg' ? 0.1 : 1)).toFixed(2)))} type="button">+</button></div>
                    <strong className="pos-line-total">{rupiah(item.price * item.quantity)}</strong>
                  </div>)}
                  {cart.length === 0 && <p className="pos-empty">Pilih produk atau jasa untuk mulai membuat transaksi.</p>}
                </div>
                <div className="pos-customer-fields">
                  <label className="field"><span>Nama pelanggan</span><input onChange={(event) => setPosCustomer(event.target.value)} placeholder={businessType === 'laundry' ? 'Nama pelanggan' : 'Pelanggan umum'} required={businessType === 'laundry'} value={posCustomer} /></label>
                  <label className="field"><span>Nomor WhatsApp</span><input autoComplete="tel" onChange={(event) => setPosWhatsApp(event.target.value)} placeholder="08xxxxxxxxxx" required type="tel" value={posWhatsApp} /></label>
                  {businessType === 'laundry' && <label className="field"><span>Estimasi cucian selesai</span><input aria-label="Estimasi cucian selesai" min={getToday()} onChange={(event) => setLaundryDueDate(event.target.value)} required type="date" value={laundryDueDate} /></label>}
                  {businessType === 'laundry' && (
                    <label className="field">
                      <span>Waktu pembayaran</span>
                      <select
                        aria-label="Waktu pembayaran laundry"
                        onChange={(event) => setLaundryPaymentTiming(event.target.value)}
                        value={laundryPaymentTiming}
                      >
                        <option value="immediate">Bayar langsung melalui kasir</option>
                        <option value="after_completion">Bayar setelah proses selesai</option>
                      </select>
                    </label>
                  )}
                  {businessType !== 'laundry' && (
                    <div className="form-grid two-columns">
                      <label className="field"><span>Metode pembayaran</span><select onChange={(event) => setPosPaymentMethod(event.target.value)} value={posPaymentMethod}><option>Tunai</option><option>Transfer</option><option>QRIS</option><option>Kartu</option><option>Hutang</option></select></label>
                      <label className="field"><span>Jumlah dibayar</span><div className="input-prefix"><span>Rp</span><input aria-label="Jumlah dibayar" min="0" onChange={(event) => setPosAmountPaid(event.target.value)} placeholder="0" type="number" value={posAmountPaid} /></div></label>
                    </div>
                  )}
                </div>
                {businessType !== 'laundry' && posPaymentMethod === 'QRIS' && (themeSettings.qrisUrl
                  ? <div className="pos-qris-payment"><img alt={`QRIS pembayaran ${workspaceName}`} src={themeSettings.qrisUrl} /><div><strong>Scan QRIS {workspaceName}</strong><small>Pastikan jumlah pembayaran sesuai total transaksi {rupiah(cartTotal)}.</small></div></div>
                  : <div className="notice" role="status">QRIS usaha belum diunggah. Minta Owner mengunggahnya melalui menu Profil Usaha.</div>)}
                <div className="pos-total-row"><span>Total</span><strong>{rupiah(cartTotal)}</strong></div>
                {businessType !== 'laundry' && <div className="pos-total-row pos-change"><span>Kembalian</span><strong>{rupiah(changeDue)}</strong></div>}
                <button className="button button-primary pos-submit" disabled={!cart.length || laundryOrderSaving} type="submit">
                  {laundryOrderSaving
                    ? 'Menyimpan pesanan…'
                    : businessType === 'laundry'
                      ? laundryPaymentTiming === 'immediate' ? 'Lanjut ke kasir untuk bayar' : 'Simpan & masuk antrean proses'
                      : 'Simpan transaksi & buat nota'}
                  <span>→</span>
                </button>
                <small className="pos-demo-note">Data demo ini tersimpan sementara selama aplikasi dibuka.</small>
              </form>
            </div>
          </section>
        ) : activePage === 'Daftar Harga' ? (
          <section className="content">
            <div className="page-heading"><div><div className="eyebrow">OPERASIONAL <span>/</span> KATALOG</div><h1>Daftar Harga</h1><p>Atur harga produk atau jasa untuk workspace {workspaceName}.</p></div></div>
            {notice && <div className="notice" role="status">{notice}</div>}
            <form className="price-create-form" onSubmit={addPriceItem}>
              <label className="field"><span>Nama produk / jasa</span><input onChange={(event) => setPriceDraft((current) => ({ ...current, name: event.target.value }))} placeholder="Contoh: Cuci komplit reguler" required value={priceDraft.name} /></label>
              <label className="field"><span>Satuan</span><input onChange={(event) => setPriceDraft((current) => ({ ...current, unit: event.target.value }))} placeholder="kg, pcs, layanan" required value={priceDraft.unit} /></label>
              <label className="field"><span>Harga</span><div className="input-prefix"><span>Rp</span><input aria-label="Harga" min="1" onChange={(event) => setPriceDraft((current) => ({ ...current, price: event.target.value }))} placeholder="0" required type="number" value={priceDraft.price} /></div></label>
              <label className="field"><span>Stok awal</span><input aria-label="Stok awal" min="0" onChange={(event) => setPriceDraft((current) => ({ ...current, stock: event.target.value }))} placeholder="0" type="number" value={priceDraft.stock} /></label>
              <label className="field"><span>Stok minimum</span><input aria-label="Stok minimum" min="0" onChange={(event) => setPriceDraft((current) => ({ ...current, minimumStock: event.target.value }))} placeholder="0" type="number" value={priceDraft.minimumStock} /></label>
              <label className="field"><span>Lacak stok</span><select aria-label="Lacak stok" onChange={(event) => setPriceDraft((current) => ({ ...current, stockTracked: event.target.value === 'true' }))} value={String(priceDraft.stockTracked)}><option value="false">Tidak</option><option value="true">Ya</option></select></label>
              {businessType === 'restaurant' && (
                <>
                  <label className="field"><span>Jenis menu</span><select aria-label="Jenis menu" onChange={(event) => setPriceDraft((current) => ({ ...current, category: event.target.value }))} value={priceDraft.category}>
                    {restaurantMenuCategories.map((category) => <option key={category} value={category}>{category}</option>)}
                  </select></label>
                  <label className="field"><span>Keterangan masakan</span><textarea aria-label="Keterangan masakan" maxLength="500" onChange={(event) => setPriceDraft((current) => ({ ...current, description: event.target.value }))} placeholder="Contoh: Gurame segar dibakar dengan bumbu khas." rows="3" value={priceDraft.description} /></label>
                  <div className="restaurant-menu-tag-field">
                    <span>Penanda menu</span>
                    <label><input checked={priceDraft.isFavorite} onChange={(event) => setPriceDraft((current) => ({ ...current, isFavorite: event.target.checked }))} type="checkbox" />Menu favorit</label>
                    <label><input checked={priceDraft.isBestSeller} onChange={(event) => setPriceDraft((current) => ({ ...current, isBestSeller: event.target.checked }))} type="checkbox" />Best seller</label>
                  </div>
                  <label className="field price-image-field"><span>Gambar menu</span><input accept="image/png,image/jpeg,image/webp" aria-label="Gambar menu" onChange={selectPriceImage} type="file" /><small>PNG, JPG, atau WebP · maksimal 2 MB</small></label>
                  {priceDraft.imagePreview && <img className="price-image-preview" alt="Pratinjau gambar menu" src={priceDraft.imagePreview} />}
                </>
              )}
              <button className="button button-primary" disabled={priceSaving} type="submit">{priceSaving ? 'Menyimpan…' : 'Tambah harga'} <span>＋</span></button>
            </form>
            <section className="table-card full-table">
              <div className="table-heading"><div><h2>Produk &amp; jasa aktif</h2><p>{priceItems.length} item dalam katalog</p></div></div>
              <div className="table-scroll"><table><thead><tr>{businessType === 'restaurant' && <><th>GAMBAR</th><th>JENIS MENU</th><th>LABEL MENU</th><th>KETERANGAN</th></>}<th>NAMA</th><th>SATUAN</th><th>HARGA JUAL</th><th>STOK MASUK</th><th>STOK KELUAR</th><th>STOK AKHIR</th></tr></thead><tbody>
                {priceItems.map((item) => <tr key={item.id}>
                  {businessType === 'restaurant' && <td><img className="price-item-thumbnail" alt={item.imageUrl ? `Gambar ${item.name}` : ''} src={getRestaurantMenuImage(item)} /></td>}
                  {businessType === 'restaurant' && <td>{['OWNER', 'SUPER ADMIN'].includes(activeUser.role) ? (
                    <select
                      aria-label={`Jenis menu ${item.name}`}
                      className="price-category-select"
                      disabled={Boolean(priceCategorySavingId)}
                      onChange={(event) => updateRestaurantProductCategory(item, event.target.value)}
                      value={item.category || ''}
                    >
                      {!item.category && <option value="">Belum dikategorikan</option>}
                      {restaurantMenuCategories.map((category) => <option key={category} value={category}>{category}</option>)}
                    </select>
                  ) : item.category || 'Belum dikategorikan'}</td>}
                  {businessType === 'restaurant' && <td><div className="restaurant-menu-badge-controls">
                    {['OWNER', 'SUPER ADMIN'].includes(activeUser.role) ? (
                      <>
                        <label><input aria-label={`Favorit ${item.name}`} checked={Boolean(item.isFavorite)} disabled={Boolean(priceBadgesSavingId)} onChange={(event) => updateRestaurantProductBadges(item, event.target.checked, Boolean(item.isBestSeller))} type="checkbox" />Favorit</label>
                        <label><input aria-label={`Best seller ${item.name}`} checked={Boolean(item.isBestSeller)} disabled={Boolean(priceBadgesSavingId)} onChange={(event) => updateRestaurantProductBadges(item, Boolean(item.isFavorite), event.target.checked)} type="checkbox" />Best seller</label>
                      </>
                    ) : (
                      <>
                        {item.isFavorite && <span>Favorit</span>}
                        {item.isBestSeller && <span>Best seller</span>}
                        {!item.isFavorite && !item.isBestSeller && '—'}
                      </>
                    )}
                  </div></td>}
                  {businessType === 'restaurant' && <td>
                    {['OWNER', 'SUPER ADMIN'].includes(activeUser.role) ? (
                      <div className="restaurant-menu-description-editor">
                        <textarea
                          aria-label={`Keterangan menu ${item.name}`}
                          maxLength="500"
                          onChange={(event) => setPriceDescriptionDrafts((current) => ({ ...current, [item.id]: event.target.value }))}
                          rows="2"
                          value={priceDescriptionDrafts[item.id] ?? item.description ?? ''}
                        />
                        <button className="button button-secondary" disabled={Boolean(priceDescriptionSavingId)} onClick={() => updateRestaurantProductDescription(item)} type="button">
                          {priceDescriptionSavingId === item.id ? 'Menyimpan…' : 'Simpan'}
                        </button>
                      </div>
                    ) : item.description || '—'}
                  </td>}
                  <td><strong>{item.name}</strong></td>
                  <td>{item.unit}</td>
                  <td className="amount">{rupiah(item.price)}</td>
                  <td>{item.stockTracked ? Number(item.stockIn || 0).toLocaleString('id-ID') : '—'}</td>
                  <td>{item.stockTracked ? Number(item.stockOut || 0).toLocaleString('id-ID') : '—'}</td>
                  <td><strong>{item.stockTracked ? Number(item.stock || 0).toLocaleString('id-ID') : 'Tidak dilacak'}</strong></td>
                </tr>)}
                {!priceItems.length && <tr><td colSpan={businessType === 'restaurant' ? '10' : '6'}>Belum ada produk atau jasa.</td></tr>}
              </tbody></table></div>
            </section>
            <p className="pos-demo-note">{isAuthenticated ? 'Produk dan stok dilacak serta tersimpan di database workspace.' : 'Katalog demo ini disimpan sementara di browser dan belum tersinkron ke database.'}</p>
          </section>
        ) : activePage === 'Transaksi' ? (
          <section className="content">
            <div className="page-heading"><div><div className="eyebrow">OPERASIONAL <span>/</span> PENJUALAN</div><h1>Transaksi</h1><p>Riwayat transaksi kasir workspace {workspaceName}.</p></div><button className="button button-primary" onClick={() => openPage(newTransactionPage)} type="button">＋ Transaksi baru</button></div>
            <section className="table-card full-table">
              <div className="table-heading"><div><h2>Riwayat transaksi POS</h2><p>{posTransactions.length} transaksi dalam sesi demo</p></div></div>
              <div className="table-scroll"><table><thead><tr><th>NO. NOTA</th><th>PELANGGAN</th><th>TANGGAL</th><th>METODE</th><th>TOTAL</th><th>STATUS</th></tr></thead><tbody>
                {posTransactions.map((transaction) => <tr key={transaction.receiptNumber}><td><strong className="spk-id">{transaction.receiptNumber}</strong></td><td>{transaction.customer}</td><td>{new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(transaction.createdAt))}</td><td>{transaction.paymentMethod}</td><td className="amount">{rupiah(transaction.total)}</td><td><span className={`status-badge ${transaction.paymentStatus === 'LUNAS' ? 'selesai' : 'submitted'}`}><span />{transaction.paymentStatus}</span></td></tr>)}
                {!posTransactions.length && <tr><td colSpan="6">Belum ada transaksi. Buat transaksi pertama melalui menu {businessType === 'laundry' ? 'Transaksi Baru' : 'Kasir'}.</td></tr>}
              </tbody></table></div>
            </section>
          </section>
        ) : activePage === 'Nota Digital' ? (
          <section className="content">
            <div className="page-heading"><div><div className="eyebrow">OPERASIONAL <span>/</span> NOTA</div><h1>Nota Digital</h1><p>Cetak atau bagikan nota POS dan kwitansi pembelian motor dari SPK.</p></div></div>
            {notice && <div className="notice" role="status">{notice}</div>}
            <div className="receipt-list">
              {motorReceipts.map((receipt) => <article className="motor-receipt" data-printing={printingMotorReceipt === receipt.receiptNumber} key={receipt.receiptNumber}>
                <header className="motor-receipt-header">
                  <div className="motor-receipt-business">
                    {themeSettings.logoUrl
                      ? <img alt="" src={themeSettings.logoUrl} />
                      : <span className="motor-receipt-mark">{initialsFor(workspaceName)}</span>}
                    <strong>{workspaceName}</strong>
                    {(receiptSettings.storeAddress || receiptSettings.storePhone) && <small>{[receiptSettings.storeAddress, receiptSettings.storePhone].filter(Boolean).join(' · ')}</small>}
                  </div>
                  <div className="motor-receipt-title"><h2>KWITANSI</h2><strong>{receipt.receiptNumber}</strong><small>SPK {receipt.spkNumber}</small></div>
                  <div className="motor-receipt-date"><strong>Tgl</strong><span>{receipt.dateLabel}</span><small>No. {receipt.receiptNumber}</small></div>
                </header>
                <div className="motor-receipt-row"><strong>Terima dari</strong><span>:</span><span>{receipt.customer}</span></div>
                <div className="motor-receipt-row motor-receipt-words"><strong>Jumlah uang</strong><span>:</span><em>{terbilangRupiah(receipt.amount)}</em></div>
                <div className="motor-receipt-row"><strong>Untuk pembayaran</strong><span>:</span><span>Sepeda motor {receipt.motor}</span></div>
                <div className="motor-receipt-vehicle">
                  {[
                    ['Type / Jenis', receipt.motor],
                    ['No. Rangka', receipt.frameNumber],
                    ['No. Mesin', receipt.engineNumber],
                    ['Tahun', receipt.year],
                    ['Warna', receipt.color],
                    ['Atas nama STNK', receipt.stnkName],
                    ['Alamat', receipt.address],
                  ].map(([label, value]) => <div className="motor-receipt-row" key={label}><span>{label}</span><span>:</span><span>{value || '—'}</span></div>)}
                </div>
                <div className="motor-receipt-row motor-receipt-note"><strong>Keterangan</strong><span>:</span><span>{receipt.note}</span></div>
                <div className="motor-receipt-footer">
                  <strong className="motor-receipt-amount">{rupiah(receipt.amount)}</strong>
                  <span>{receipt.city}, {receipt.dateLabel}</span>
                </div>
                <div className="motor-receipt-validity">Kwitansi dianggap sah apabila pembayaran telah diterima.</div>
                {receiptSettings.footerNote && <div className="motor-receipt-custom-footer">{receiptSettings.footerNote}</div>}
                <div className="motor-receipt-signature"><span>Pembeli</span><span>Penerima</span></div>
                <div className="receipt-actions">
                  <button className="button button-quiet receipt-print" onClick={() => printMotorReceipt(receipt.receiptNumber)} type="button">Cetak kwitansi</button>
                  {getMotorReceiptWhatsappUrl(receipt)
                    ? <a className="button button-primary receipt-share" href={getMotorReceiptWhatsappUrl(receipt)} rel="noreferrer" target="_blank">Kirim kwitansi via WhatsApp <span>→</span></a>
                    : <p className="receipt-warning" role="status">Nomor WhatsApp tidak valid; kwitansi belum dapat dibagikan.</p>}
                </div>
              </article>)}
              {posTransactions.map((transaction) => <article
                className="pos-receipt"
                data-printing={printingReceipt === transaction.receiptNumber}
                data-receipt-mode={receiptSettings.mode}
                key={transaction.receiptNumber}
                style={{ '--receipt-accent': activeReceiptAccent.color, '--receipt-accent-background': activeReceiptAccent.background }}
              >
                <div className="receipt-heading"><div><span className="receipt-status">{transaction.paymentStatus}</span><h2>{workspaceName}</h2>{receiptSettings.storeAddress && <p className="receipt-business-address">{receiptSettings.storeAddress}</p>}{receiptSettings.storePhone && <p>{receiptSettings.storePhone}</p>}<p>No. Nota: {transaction.receiptNumber}</p></div><span className="receipt-mark">{themeSettings.logoUrl ? <img alt="" src={themeSettings.logoUrl} /> : initialsFor(workspaceName)}</span></div>
                <div className="receipt-customer"><span>Pelanggan</span><strong>{transaction.customer}</strong>{transaction.tableNumber && <small>Meja {transaction.tableNumber} · {transaction.paymentTiming}</small>}<small>{new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(transaction.createdAt))}</small></div>
                {transaction.cashierName && <p className="receipt-cashier">Kasir: {transaction.cashierName}</p>}
                <div className="receipt-lines">{transaction.items.map((item) => <div className="receipt-line" key={item.id}><span>{item.name}<small>{item.quantity} {item.unit} × {rupiah(item.price)}</small></span><strong>{rupiah(item.quantity * item.price)}</strong></div>)}</div>
                <div className="receipt-total"><span>Total pembayaran</span><strong>{rupiah(transaction.total)}</strong></div>
                {transaction.specialNotes && <p className="receipt-special-notes"><strong>Catatan:</strong> {transaction.specialNotes}</p>}
                <p className="receipt-thanks">{receiptSettings.footerNote}</p>
                <div className="receipt-actions">
                  <button className="button button-quiet receipt-print" onClick={() => printPosReceipt(transaction.receiptNumber)} type="button">Cetak nota</button>
                  {getWhatsAppReceiptUrl(transaction)
                    ? <button className="button button-primary receipt-share" onClick={() => sharePosReceipt(transaction)} type="button">Kirim nota asli via WhatsApp <span>→</span></button>
                    : <p className="receipt-warning" role="status">Nomor WhatsApp tidak valid; nota belum dapat dibagikan.</p>}
                </div>
              </article>)}
              {!posTransactions.length && !motorReceipts.length && <section className="table-card receipt-empty"><h2>Belum ada nota</h2><p>Simpan transaksi untuk membuat nota digital dan kwitansi pembelian motor.</p><button className="button button-primary" onClick={() => openPage(newTransactionPage)} type="button">{businessType === 'laundry' ? 'Buat transaksi baru' : 'Buka kasir'} <span>→</span></button></section>}
            </div>
            <p className="pos-demo-note">Kwitansi motor dibuat otomatis saat SPK disubmit. Nota dan transaksi pada demo ini hanya tersedia selama sesi browser.</p>
          </section>
        ) : activePage === 'PDI' || stockSubmenuLabels.has(activePage)
          || ['Stok', 'Semua Unit', 'Unit Dealer', 'Motor', 'Unit & Motor'].includes(activePage) ? (
          <DealerMotorWorkspace
            activeBranchId={activeUser.branchId || activeUser.branch_id}
            branches={workspaceBranches}
            canManage={isAuthenticated && activeUser.permissions.includes('unitManage')}
            canCreateTransfers={isAuthenticated
              && activeUser.permissions.includes('unitManage')
              && activeUser.permissions.includes('waybillManage')}
            canApproveTransfers={isAuthenticated && activeUser.permissions.includes('waybillApprove')}
            canInspectPdi={canManagePdi}
            isDealerPosWorkspace={isDealerPosWorkspace}
            intakes={dealerMotorIntakes}
            movements={dealerMotorMovements}
            notice={notice}
            onUpdatePdi={updatePdi}
            stockSection={stockSubmenuLabels.has(activePage)
              ? activePage
              : ['Stok', 'Semua Unit', 'Unit Dealer', 'Motor', 'Unit & Motor'].includes(activePage)
                ? 'Daftar unit'
                : ''}
            onTransferReceived={(transfer) => {
              const targetBranch = workspaceBranches.find((branch) => branch.id === transfer.toBranchId);
              setDealerMotorUnits((current) => current.map((unit) => (
                unit.id === transfer.unit.id
                  ? {
                    ...unit,
                    branchId: transfer.unit.branchId,
                    branchName: targetBranch?.name || unit.branchName,
                    stockStatus: transfer.unit.stockStatus,
                    statusUpdatedAt: transfer.receivedAt,
                  }
                  : unit
              )));
            }}
            pdiOnly={activePage === 'PDI'}
            onCreate={async (unit) => {
              if (!isAuthenticated) throw new Error('Masuk ke workspace untuk menyimpan stok kendaraan.');
              const response = await fetch('/api/dealer-motor/units', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(unit),
              });
              const result = await response.json();
              if (!response.ok) throw new Error(result.message || 'Unit kendaraan tidak dapat disimpan.');
              if (!result.intake?.id || !result.movement?.id) {
                throw new Error('Data penerimaan stok dari server tidak valid.');
              }
              setDealerMotorIntakes((current) => [result.intake, ...current]);
              setDealerMotorMovements((current) => [result.movement, ...current]);
              setNotice(`${result.intake.quantityReceived} unit berhasil dicatat dan menunggu inspeksi.`);
            }}
            onCreateBulk={async (units) => {
              if (!isAuthenticated) throw new Error('Masuk ke workspace untuk mengimpor stok kendaraan.');
              const response = await fetch('/api/dealer-motor/units/bulk', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ units }),
              });
              const result = await response.json();
              if (!response.ok) throw new Error(result.message || 'Impor stok tidak dapat disimpan.');
              if (!Array.isArray(result.units) || result.units.length !== units.length
                || !Array.isArray(result.movements) || result.movements.length !== units.length) {
                throw new Error('Hasil impor stok dari server tidak valid.');
              }
              setDealerMotorUnits((current) => [...result.units, ...current]);
              setDealerMotorMovements((current) => [...result.movements, ...current]);
              setNotice(`${result.units.length} unit stok berhasil diimpor.`);
            }}
            onCompleteInspection={async (intakeId, identifiers) => {
              const response = await fetch(`/api/dealer-motor/intakes/${intakeId}/units`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(identifiers),
              });
              const result = await response.json();
              if (!response.ok) throw new Error(result.message || 'Identitas unit tidak dapat disimpan.');
              if (!result.unit?.id || !result.movement?.id || !result.intake?.id) {
                throw new Error('Data inspeksi unit dari server tidak valid.');
              }
              setDealerMotorIntakes((current) => current.map((intake) => (
                intake.id === result.intake.id ? { ...intake, ...result.intake } : intake
              )));
              setDealerMotorUnits((current) => [result.unit, ...current]);
              setDealerMotorMovements((current) => [result.movement, ...current]);
              setNotice('Identitas unit tercatat; unit kini tersedia untuk transaksi SPK.');
              return result.intake;
            }}
            onCompleteUnitInspection={async (unitId, identifiers) => {
              const response = await fetch(`/api/dealer-motor/units/${unitId}/inspection`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(identifiers),
              });
              const result = await response.json();
              if (!response.ok) throw new Error(result.message || 'Identitas unit tidak dapat disimpan.');
              if (!result.unit?.id || !result.unit.frameNumber || !result.unit.engineNumber
                || !result.movement?.id) {
                throw new Error('Data inspeksi identitas dari server tidak valid.');
              }
              const changedUnits = [result.unit, ...(result.releasedUnit ? [result.releasedUnit] : [])];
              setDealerMotorUnits((current) => {
                const updated = current.map((unit) => {
                  const changed = changedUnits.find((entry) => entry.id === unit.id);
                  return changed ? { ...unit, ...changed } : unit;
                });
                return [
                  ...changedUnits.filter((changed) => !current.some((unit) => unit.id === changed.id)),
                  ...updated,
                ];
              });
              setSpks((current) => current.map((spk) => (
                result.spk?.id === spk.id
                  ? {
                    ...spk,
                    unitId: result.unit.id,
                    frameNumber: result.unit.frameNumber,
                    engineNumber: result.unit.engineNumber,
                  }
                  : spk.unitId === result.unit.id
                    ? { ...spk, frameNumber: result.unit.frameNumber, engineNumber: result.unit.engineNumber }
                  : spk
              )));
              setMotorReceipts((current) => current.map((receipt) => (
                result.releasedUnit && receipt.unitId === result.releasedUnit.id
                  ? {
                    ...receipt,
                    unitId: result.unit.id,
                    frameNumber: result.unit.frameNumber,
                    engineNumber: result.unit.engineNumber,
                  }
                  : receipt.unitId === result.unit.id
                    ? { ...receipt, frameNumber: result.unit.frameNumber, engineNumber: result.unit.engineNumber }
                  : receipt
              )));
              setDealerMotorMovements((current) => [
                result.movement,
                ...(result.releasedMovement ? [result.releasedMovement] : []),
                ...current,
              ]);
              setNotice(result.reassigned
                ? 'SPK dialihkan ke unit stok yang sesuai dengan nomor rangka dan mesin; unit sebelumnya kembali tersedia.'
                : 'Nomor rangka dan mesin unit berhasil dicatat.');
              return result.unit;
            }}
            spks={spks}
            units={dealerMotorUnits}
          />
        ) : ['Pengiriman', 'Map Konsumen'].includes(activePage) ? (
          <DriverDeliveryWorkspace
            isAuthenticated={isAuthenticated}
            notice={notice}
            view={activePage === 'Map Konsumen' ? 'map' : 'delivery'}
            workspaceName={workspaceName}
          />
        ) : activePage === 'Input SPK' ? (
          <section className="content form-page">
            <div className="page-heading form-heading">
              <div>
                <div className="eyebrow">MANAJEMEN PENJUALAN <span>/</span> SPK BARU</div>
                <h1>Input SPK</h1>
                <p>Isi data konsumen dan transaksi sesuai formulir SPK.</p>
              </div>
              <button className="button button-quiet" onClick={() => openPage('Dashboard')} type="button">← Kembali</button>
            </div>

            <form className="spk-form" onSubmit={(event) => {
              event.preventDefault();
              saveSpk('SUBMITTED');
            }}>
              <div className="form-section">
              <div className="section-title"><span className="section-number">01</span><div><h2>Data Pengajuan SPK</h2><p>Isi sesuai data konsumen dan transaksi</p></div></div>
              <div className="form-grid four-columns">
                <div className="field"><span>STATUS PENGIRIMAN <i>*</i></span><div aria-label="STATUS PENGIRIMAN" className="spk-radio-options" role="radiogroup">{['KIRIM', 'INDENT'].map((option, index) => <label className="spk-radio-option" key={option}><input checked={form.deliveryOrderStatus === option} name="deliveryOrderStatus" onChange={updateSpkDeliveryOrderStatus} required={index === 0} type="radio" value={option} /><span>{option}</span></label>)}</div><small>{form.deliveryOrderStatus === 'INDENT' ? 'Pilih model dari katalog; unit stok dapat ditautkan kemudian.' : 'KIRIM menggunakan unit yang tersedia di stok.'}</small></div>
                <label className="field"><span>Tanggal <i>*</i></span><input name="date" onChange={updateForm} required type="date" value={form.date} /></label>
                <label className="field"><span>Marketing <i>*</i></span>{isDealerSalesRole(activeUser.role)
                  ? <input autoComplete="name" maxLength="120" name="sales" readOnly required value={form.sales} />
                  : <input autoComplete="name" maxLength="120" name="sales" onChange={(event) => {
                    const marketing = event.target.value;
                    const matchedSalesperson = dealerSalespeople.find((person) => (
                      person.name.trim().toLowerCase() === marketing.trim().toLowerCase()
                    ));
                    setForm((current) => ({
                      ...current,
                      sales: marketing,
                      salesUserId: matchedSalesperson?.id || '',
                    }));
                  }} required value={form.sales} />}</label>
                <label className="field"><span>Nama Pemohon <i>*</i></span><input autoComplete="name" maxLength="160" name="customer" onChange={updateForm} placeholder="Nama sesuai KTP" required value={form.customer} /></label>
                <label className="field"><span>Alamat Lengkap <i>*</i></span><input autoComplete="street-address" maxLength="500" name="address" onChange={updateForm} placeholder="Isi sesuai KTP" required value={form.address} /><small>Isi sesuai KTP.</small></label>
                <label className="field"><span>Nama STNK <i>*</i></span><input autoComplete="name" maxLength="160" name="stnkName" onChange={updateForm} placeholder="Isi sesuai KTP" required value={form.stnkName} /><small>Untuk Faktur, STNK &amp; BPKB isi sesuai KTP.</small></label>
                <label className="field"><span>No. Telepon <i>*</i></span><input autoComplete="tel" maxLength="30" name="whatsapp" onChange={updateForm} pattern="[+]?[0-9][0-9 ()-]{7,29}" placeholder="Nomor HP konsumen yang valid" required type="tel" value={form.whatsapp} /><small>Bukan nomor HP mediator atau sales.</small></label>
                <label className="field"><span>Pekerjaan Konsumen <i>*</i></span><input maxLength="120" name="occupation" onChange={updateForm} required value={form.occupation} /></label>
                <label className="field"><span>Social Media <i>*</i></span><input maxLength="200" name="socialMedia" onChange={updateForm} required value={form.socialMedia} /><small>Nama user / ID Facebook, Instagram, Twitter, atau YouTube.</small></label>
                <label className="field"><span>Email <i>*</i></span><input autoComplete="email" maxLength="254" name="email" onChange={updateForm} required type="email" value={form.email} /></label>
                <label className="field"><span>Motor <i>*</i></span><select aria-label="Motor" onChange={(event) => updateSpkMotor(event.target.value)} required value={form.motorKey}><option value="">{form.deliveryOrderStatus === 'INDENT'
                  ? dealerMotorCatalogLoading ? 'Memuat katalog motor…' : indentMotorChoices.length ? 'Pilih model motor' : 'Katalog motor tidak tersedia'
                  : spkMotorChoices.length ? 'Pilih motor dari stok' : 'Belum ada motor tersedia di stok'}</option>{visibleSpkMotorChoices.map((motor) => <option key={motor.key} value={motor.key}>{motor.label}</option>)}</select>{form.deliveryOrderStatus === 'INDENT'
                  ? dealerMotorCatalogError && <small role="alert">{dealerMotorCatalogError}</small>
                  : spkMotorChoices.length === 0 && <small>Tambahkan stok motor berstatus tersedia pada cabang Anda melalui menu Stok, lalu buka kembali form SPK.</small>}</label>
                <label className="field"><span>Warna <i>*</i></span>{selectedIndentProduct?.colors?.length
                  ? <select name="color" onChange={(event) => updateSpkColor(event.target.value)} required value={form.color}>{selectedIndentProduct.colors.map((color) => <option key={color} value={color}>{color}</option>)}</select>
                  : <input maxLength="80" name="color" onChange={(event) => updateSpkColor(event.target.value)} required value={form.color} />}</label>
                <div className="field"><span>Jenis Pembelian <i>*</i></span><small>Diisi sesuai transaksi dengan konsumen ( Tunai atau Kredit )</small><div aria-label="Jenis Pembelian" className="spk-radio-options" role="radiogroup">{['TUNAI', 'FIF', 'ADIRA', 'OTO', 'MCF', 'Mega Finance', 'MUF', 'BCA FINANCE'].map((option, index) => <label className="spk-radio-option" key={option}><input checked={form.purchaseType === option} name="purchaseType" onChange={updateForm} required={index === 0} type="radio" value={option} /><span>{option}</span></label>)}</div></div>
                <label className="field"><span>Program</span><small>isi REG (Jika Tidak Ada Program) &amp; Isi POT TENOR, SCP, DLL (Jika Ada Program)</small><input maxLength="200" name="promo" onChange={updateForm} value={form.promo} /></label>
                <label className="field"><span>Sumber Order</span><small>Diisi dari mana konsumen tersebut (Contoh : Walk in Dealer / ONLINE / Pos A, Pos B, Pos C )</small><input maxLength="200" name="orderSource" onChange={updateForm} value={form.orderSource} /></label>
                <label className="field"><span>Harga OTR <i>*</i></span><input inputMode="numeric" name="otr" onChange={updateForm} required type="text" value={form.otr} /></label>
                <label className="field"><span>DP Pricelist <i>*</i></span><input inputMode="numeric" name="dpPricelist" onChange={updateForm} required type="text" value={form.dpPricelist} /></label>
                <label className="field"><span>Angsuran <i>*</i></span><input inputMode="numeric" name="installment" onChange={updateForm} required type="text" value={form.installment} /></label>
                <label className="field"><span>Tenor <i>*</i></span><input inputMode="numeric" name="tenor" onChange={updateForm} required type="text" value={form.tenor} /></label>
                <label className="field"><span>Diskon <i>*</i></span><input inputMode="numeric" name="discount" onChange={updateForm} required type="text" value={form.discount} /></label>
                <label className="field"><span>Nama Mediator (Nama &amp; No.Tlp Harap Dicantumkan)</span><small>Jika Ada mediator konsumen Cantumkan (Nama &amp; No.Tlp Mediator) tsb</small><input maxLength="200" name="mediatorName" onChange={updateForm} value={form.mediatorName} /></label>
                <label className="field"><span>Biaya Mediator</span><small>Cantumkan Biaya Mediator Konsumen (Jika Ada)</small><input inputMode="numeric" name="mediatorFee" onChange={updateForm} type="text" value={form.mediatorFee} /></label>
                <label className="field"><span>Uang Masuk / DP Bayar <i>*</i></span><small>Uang masuk yang dibayarkan ke Kasir Dealer</small><input inputMode="numeric" name="depositPaid" onChange={updateForm} required type="text" value={form.depositPaid} /></label>
                <label className="field"><span>Uang Tanda Jadi <i>*</i></span><input inputMode="numeric" name="bookingFee" onChange={updateForm} required type="text" value={form.bookingFee} /></label>
                <div className="field"><span>Jenis Pembayaran <i>*</i></span><div aria-label="Jenis Pembayaran" className="spk-radio-options" role="radiogroup">{['Tunai', 'Transfer', 'Debit BCA', 'Cek / Giro'].map((option, index) => <label className="spk-radio-option" key={option}><input checked={form.paymentMethod === option} name="paymentMethod" onChange={updateForm} required={index === 0} type="radio" value={option} /><span>{option}</span></label>)}</div></div>
                <div className="field"><span>Pengiriman Motor <i>*</i></span><small>Motor Dikirim / Diambil Sendiri di Dealer</small><div aria-label="Pengiriman Motor" className="spk-radio-options" role="radiogroup">{['Dikirim', 'Diambil Sendiri'].map((option, index) => <label className="spk-radio-option" key={option}><input checked={form.shippingMethod === option} name="shippingMethod" onChange={updateForm} required={index === 0} type="radio" value={option} /><span>{option}</span></label>)}</div></div>
                <div className="field"><span>Motor Kepemilikan Ke - <i>*</i></span><div aria-label="Motor Kepemilikan Ke -" className="spk-radio-options" role="radiogroup">{['1', '2', 'Lebih Dari 2'].map((option, index) => <label className="spk-radio-option" key={option}><input checked={form.ownershipCount === option} name="ownershipCount" onChange={updateForm} required={index === 0} type="radio" value={option} /><span>{option}</span></label>)}</div></div>
                <label className="field"><span>Keterangan</span><small>Diisi jika ada alamat kirim atau Nominal DP yang diambil di konsumen</small><input maxLength="500" name="notes" onChange={updateForm} value={form.notes} /></label>
              </div>
            </div>

            <div className="form-section documents-section">
              <div className="section-title"><span className="section-number">02</span><div><h2>Dokumen</h2><p>Unggah dokumen pendukung sesuai jenis file yang diterima Google Form.</p></div></div>
              <div className="upload-grid">
                <label className="upload-box"><input accept="application/pdf,image/*" name="ktp" onChange={(event) => updateSpkAttachment('ktpFile', event)} required type="file" /><span className="upload-symbol">↑</span><span><strong>Upload KTP <i>*</i></strong><small>UPLOAD KTP NAMA STNK. PDF, drawing, atau image. Maks 10 MB.</small>{form.ktpFile && <small>{form.ktpFile.name}</small>}</span><span className="upload-action">Pilih file</span></label>
                <label className="upload-box"><input accept="application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/*" name="kk" onChange={(event) => updateSpkAttachment('kkFile', event)} required type="file" /><span className="upload-symbol">↑</span><span><strong>Upload Kartu Keluarga (KK) <i>*</i></strong><small>PDF, document, atau image. Maks 10 MB.</small>{form.kkFile && <small>{form.kkFile.name}</small>}</span><span className="upload-action">Pilih file</span></label>
                <label className="upload-box"><input accept="application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/*" name="poLeasing" onChange={(event) => updateSpkAttachment('poLeasingFile', event)} type="file" /><span className="upload-symbol">↑</span><span><strong>PO Leasing</strong><small>PDF, document, drawing, atau image. Maks 10 MB.</small>{form.poLeasingFile && <small>{form.poLeasingFile.name}</small>}</span><span className="upload-action">Pilih file</span></label>
                <label className="upload-box"><input accept="application/pdf,image/*" name="paymentProof" onChange={(event) => updateSpkAttachment('paymentProofFile', event)} required={form.purchaseType === 'TUNAI'} type="file" /><span className="upload-symbol">↑</span><span><strong>Foto Pembayaran DP / Tanda Jadi</strong><small>Jika Pembelian Tunai WAJIB Upload Tanda Jadi Pembelian. PDF, drawing, atau image. Maks 10 MB.</small>{form.paymentProofFile && <small>{form.paymentProofFile.name}</small>}</span><span className="upload-action">Pilih file</span></label>
                <label className="upload-box"><input accept="application/pdf,image/*" name="mediatorKtp" onChange={(event) => updateSpkAttachment('mediatorKtpFile', event)} type="file" /><span className="upload-symbol">↑</span><span><strong>Upload KTP Mediator</strong><small>PDF, drawing, atau image. Maks 10 MB.</small>{form.mediatorKtpFile && <small>{form.mediatorKtpFile.name}</small>}</span><span className="upload-action">Pilih file</span></label>
                <label className="field"><span>Share Location Alamat Konsumen (ShareLoc)</span><small>Diisi Share Link Lokasi Alamat Konsumen via Google Maps Untuk Mempermudah Pengiriman Motor Oleh Driver</small><input maxLength="1000" name="shareLocation" onChange={updateForm} type="url" value={form.shareLocation} /></label>
              </div>
            </div>

              <div className="form-footer"><span><i>*</i> Wajib diisi untuk submit SPK</span><div><button className="button button-quiet" onClick={() => saveSpk('DRAFT')} type="button">Simpan draft</button><button className="button button-primary" type="submit">Submit SPK <span aria-hidden="true">→</span></button></div></div>
            </form>
          </section>
        ) : activePage === 'Pengelolaan Akses' ? (
          <section className="content">
            <div className="page-heading access-heading">
              <div><div className="eyebrow">ADMINISTRASI <span>/</span> KEAMANAN</div><h1>Pengelolaan Akses</h1><p>Atur hak akses pengguna {workspaceName}. Pilihan mengikuti jenis usaha dan modul aktif pada setup workspace.</p></div>
            </div>
            {notice && <div className="notice" role="status">{notice}</div>}
            <div className="access-summary">
              <div className="access-summary-icon">♙</div>
              <div><strong>Akses per pengguna</strong><p>Hak akses tiap akun dapat disesuaikan satu per satu, terpisah dari peran pengguna.</p></div>
              <span className="access-summary-count">{users.filter((user) => user.active).length} AKTIF</span>
            </div>
            {activeUser.role === 'SUPER ADMIN' && ['dealer_motor', 'dealer_vehicle'].includes(businessType) && <section className="table-card">
              <div className="table-heading"><div><h2>Verifikator default SPK</h2><p>Super Admin memilih satu akun aktif untuk memverifikasi semua SPK sebelum masuk ke tahap approval SPV/OWNER.</p></div></div>
              {dealerMotorWorkflowSettingsLoading
                ? <p className="empty-state" role="status">Memuat pengaturan alur SPK…</p>
                : <form className="invite-form" onSubmit={saveSpkVerifier}>
                  <label className="field"><span>Akun verifikator <i>*</i></span>
                    <select
                      aria-label="Akun verifikator SPK"
                      onChange={(event) => setSpkVerifierDraft(event.target.value)}
                      required
                      value={spkVerifierDraft}
                    >
                      <option value="">Pilih akun dengan hak Verifikasi SPK</option>
                      {users.filter((user) => user.active
                        && user.permissions.includes('spkVerify')).map((user) => (
                        <option key={user.id} value={user.id}>{user.name} · {user.role}</option>
                      ))}
                    </select>
                  </label>
                  <button className="button button-primary" disabled={dealerMotorWorkflowSettingsSaving} type="submit">
                    {dealerMotorWorkflowSettingsSaving ? 'Menyimpan…' : 'Simpan verifikator'}
                  </button>
                </form>}
              {dealerMotorWorkflowSettings?.defaultSpkVerifierName
                && <p className="field-hint">Verifikator saat ini: {dealerMotorWorkflowSettings.defaultSpkVerifierName} · {dealerMotorWorkflowSettings.defaultSpkVerifierRole}</p>}
            </section>}
            <section className="table-card access-table">
              <div className="table-heading"><div><h2>Pengguna &amp; hak akses</h2><p>{users.length} pengguna terdaftar</p></div></div>
              <div className="table-scroll"><table><thead><tr><th>PENGGUNA</th><th>PERAN</th><th>HAK AKSES</th><th>STATUS</th><th /></tr></thead><tbody>
                {users.map((user) => <tr key={user.id}>
                  <td><div className="user-cell"><span className="user-avatar">{user.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span><span><strong>{user.name}</strong><small>{user.email}</small></span></div></td>
                  <td><span className={`role-badge role-${user.role.toLowerCase().replaceAll(' ', '-')}`}>{user.role}</span></td>
                  <td><span className="permission-count">{user.permissions.length} modul diizinkan</span></td>
                  <td><span className={`user-status ${user.active ? 'enabled' : 'disabled'}`}><span />{user.approvalStatus === 'pending' ? 'Menunggu persetujuan' : user.active ? 'Aktif' : 'Nonaktif'}</span></td>
                  <td>{user.id !== activeUser.id && !['OWNER', 'PLATFORM_OWNER'].includes(user.role) && <button aria-label={`Atur akses ${user.name}`} className="button button-quiet access-edit-button" onClick={() => editUserAccess(user)} type="button">Atur akses</button>}</td>
                </tr>)}
                {!users.length && <tr><td colSpan="5">Belum ada pengguna workspace.</td></tr>}
              </tbody></table></div>
            </section>
            {accessDraft && <div className="access-modal-backdrop" onMouseDown={(event) => {
              if (event.target === event.currentTarget) setAccessDraft(null);
            }}>
              <section aria-labelledby="access-modal-title" aria-modal="true" className="access-modal" role="dialog">
                <div className="access-modal-header"><div><div className="eyebrow">PENGATURAN PENGGUNA</div><h2 id="access-modal-title">Atur akses pengguna</h2><p>{accessDraft.name} · {accessDraft.email}</p></div><button aria-label="Tutup pengaturan akses" className="modal-close" onClick={() => setAccessDraft(null)} type="button">×</button></div>
                <div className="access-modal-body">
                  <div className="access-user-settings">
                    <label className="field"><span>Peran pengguna</span><select onChange={(event) => setAccessDraft((current) => ({
                      ...current,
                      role: event.target.value,
                      permissions: filterPermissionsForRole(
                        rolePermissions[event.target.value] || [],
                        event.target.value,
                        businessType,
                        workspaceModules,
                      ),
                    }))} value={accessDraft.role}>{getTeamRoleOptions(businessType, activeUser.role === 'OWNER', accessDraft.role).map((item) => <option key={item}>{item}</option>)}</select></label>
                    <label className="access-active-control"><span><strong>Akun aktif</strong><small>Pengguna dapat mengakses sistem</small></span><input checked={accessDraft.active} onChange={(event) => setAccessDraft((current) => ({ ...current, active: event.target.checked }))} type="checkbox" /><span className="switch-track" /></label>
                  </div>
                  <div className="permission-heading"><div><h3>Hak akses individual</h3><p>Hanya menampilkan hak akses yang sesuai dengan modul aktif pada usaha {businessTypes[businessType]?.label || 'ini'}.</p></div><button className="reset-permissions" onClick={() => setAccessDraft((current) => ({
                    ...current,
                    permissions: filterPermissionsForRole(
                      rolePermissions[current.role] || [],
                      current.role,
                      businessType,
                      workspaceModules,
                    ),
                  }))} type="button">Gunakan akses standar {accessDraft.role}</button></div>
                  <div className="permission-list">{availableAccessModules.map((module) => <label className="permission-row" key={module.id}>
                    <span><strong>{module.label}</strong><small>{module.group}</small></span>
                    <input checked={accessDraft.permissions.includes(module.id)} disabled={getRequiredPermissionsForRole(accessDraft.role, businessType).includes(module.id) || (accessDraft.role === 'SUPER ADMIN' && superAdminRestrictedPermissions.includes(module.id))} onChange={() => togglePermission(module.id)} type="checkbox" />
                    <span className="switch-track" />
                  </label>)}</div>
                </div>
                <div className="access-modal-footer"><button className="button button-quiet" disabled={accessSaving} onClick={() => setAccessDraft(null)} type="button">Batal</button><button className="button button-primary" disabled={accessSaving} onClick={saveUserAccess} type="button">{accessSaving ? 'Menyimpan…' : 'Simpan perubahan'}</button></div>
              </section>
            </div>}
          </section>
        ) : activePage === 'User Management' ? (
          <section className="content">
            <div className="page-heading access-heading">
              <div><div className="eyebrow">WORKSPACE <span>/</span> TIM USAHA</div><h1>Manajemen karyawan</h1><p>{activeUser.role === 'HRD'
                ? 'Direktori karyawan workspace, termasuk peran, status akun, dan cabang penempatan. Pengelolaan akses tetap dilakukan Owner.'
                : ['OWNER', 'ADMIN', 'SUPER ADMIN'].includes(activeUser.role)
                  ? `Buat akun pengguna untuk ${workspaceName}; password hanya disimpan sebagai hash dan tidak dapat dilihat kembali.`
                  : `Bagikan link workspace ${workspaceName} atau buat link pendaftaran khusus berdasarkan peran.`}</p></div>
            </div>
            {notice && <div className="notice" role="status">{notice}</div>}
            {workspaceUrl && <label className="invite-link-field"><span>Link workspace untuk karyawan</span><input aria-label="Link workspace untuk karyawan" readOnly value={workspaceUrl} onFocus={(event) => event.target.select()} /></label>}
            {['OWNER', 'ADMIN', 'SUPER ADMIN'].includes(activeUser.role) && <section className="invite-card">
              <div><span className="invite-card-icon">＋</span><div><h2>Buat akun pengguna</h2><p>Pengguna dapat langsung login menggunakan email dan password yang dibuat di sini.</p></div></div>
              <form className="invite-form create-user-form" onSubmit={createTeamMember}>
                <label className="field"><span>Nama lengkap</span><input autoComplete="name" maxLength={120} onChange={(event) => setNewUserDraft((current) => ({ ...current, name: event.target.value }))} required value={newUserDraft.name} /></label>
                <label className="field"><span>Email</span><input autoComplete="email" onChange={(event) => setNewUserDraft((current) => ({ ...current, email: event.target.value }))} required type="email" value={newUserDraft.email} /></label>
                <label className="field"><span>Nomor HP</span><input autoComplete="tel" maxLength={40} onChange={(event) => setNewUserDraft((current) => ({ ...current, phone: event.target.value }))} type="tel" value={newUserDraft.phone} /></label>
                <label className="field"><span>Password awal (min. 6 karakter, huruf dan angka)</span><input autoComplete="new-password" maxLength={128} minLength={6} onChange={(event) => setNewUserDraft((current) => ({ ...current, password: event.target.value }))} pattern="(?=.*[A-Za-z])(?=.*[0-9]).{6,128}" required type="password" value={newUserDraft.password} /></label>
                <label className="field"><span>Peran pengguna</span><select onChange={(event) => setNewUserDraft((current) => ({ ...current, role: event.target.value }))} value={newUserDraft.role}>{getTeamRoleOptions(businessType, activeUser.role === 'OWNER').map((item) => <option key={item}>{item}</option>)}</select></label>
                <label className="field"><span>Cabang penempatan</span><select onChange={(event) => setNewUserDraft((current) => ({ ...current, branchId: event.target.value }))} value={newUserDraft.branchId}><option value="">Cabang utama otomatis</option>{workspaceBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
                <button className="button button-primary" disabled={newUserSaving} type="submit">{newUserSaving ? 'Membuat akun…' : 'Buat pengguna'} <span>→</span></button>
              </form>
            </section>}
            {['OWNER', 'SUPER ADMIN'].includes(activeUser.role) && <section className="invite-card">
              <div><span className="invite-card-icon">＋</span><div><h2>{activeUser.role === 'OWNER' ? 'Undang Super Admin atau karyawan' : 'Undang karyawan'}</h2><p>{activeUser.role === 'OWNER' ? 'Pendaftaran melalui link peran diverifikasi dengan OTP dan menunggu persetujuan.' : 'Super Admin hanya dapat membuat undangan tim operasional.'}</p></div></div>
              <form className="invite-form" onSubmit={createEmployeeInvite}>
                <label className="field"><span>Peran undangan</span><select aria-label="Peran karyawan" onChange={(event) => setInviteRole(event.target.value)} value={inviteRole}>{getTeamRoleOptions(businessType, activeUser.role === 'OWNER').map((item) => <option key={item}>{item}</option>)}</select></label>
                {inviteRole !== 'SUPER ADMIN' && <label className="field"><span>Peran khusus industri</span><select aria-label="Peran khusus industri" onChange={(event) => setIndustryRole(event.target.value)} value={industryRole}><option value="">Gunakan peran umum</option>{getIndustryRoles(businessType).map((item) => <option key={item} value={item}>{item}</option>)}</select></label>}
                <label className="field"><span>Cabang penempatan</span><select aria-label="Cabang karyawan" onChange={(event) => setInviteBranchId(event.target.value)} value={inviteBranchId}><option value="">Cabang utama otomatis</option>{workspaceBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label>
                <button className="button button-primary" disabled={inviting} type="submit">{inviting ? 'Membuat link…' : 'Buat link pendaftaran'} <span>→</span></button>
              </form>
              {inviteUrl && <label className="invite-link-field"><span>Link pendaftaran karyawan</span><input aria-label="Link pendaftaran karyawan" readOnly value={inviteUrl} onFocus={(event) => event.target.select()} /></label>}
            </section>}
            <section className="table-card access-table">
              <div className="table-heading"><div><h2>Direktori karyawan</h2><p>{users.length} karyawan terdaftar</p></div></div>
              <div className="table-scroll"><table><thead><tr><th>KARYAWAN</th><th>EMAIL</th><th>PERAN</th><th>CABANG</th><th>STATUS</th><th>AKSI</th></tr></thead><tbody>
                {users.map((user) => <tr key={user.id}>
                  <td><div className="user-cell"><span className="user-avatar">{user.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span><strong>{user.name}</strong></div></td>
                  <td>{user.email}</td>
                  <td><span className={`role-badge role-${user.role.toLowerCase().replaceAll(' ', '-')}`}>{user.role}</span></td>
                  <td>{user.branchName || '—'}</td>
                  <td><span className={`user-status ${user.active ? 'enabled' : 'disabled'}`}><span />{user.approvalStatus === 'pending' ? 'Menunggu persetujuan' : user.active ? 'Aktif' : 'Nonaktif'}</span></td>
                  <td>{user.approvalStatus === 'pending' && ['OWNER', 'SUPER ADMIN'].includes(activeUser.role) ? <>
                    <button className="button button-primary" disabled={memberDecisionBusy === user.id} onClick={() => decideTeamMember(user, 'approve')} type="button">Setujui</button>
                    <button className="button button-quiet" disabled={memberDecisionBusy === user.id} onClick={() => decideTeamMember(user, 'reject')} type="button">Tolak</button>
                  </> : ['OWNER', 'SUPER ADMIN'].includes(activeUser.role)
                    && user.id !== activeUser.id
                    && !['OWNER', 'PLATFORM_OWNER'].includes(user.role)
                    && !['pending', 'rejected'].includes(user.approvalStatus)
                    && <button
                      aria-label={`${user.active ? 'Nonaktifkan' : 'Aktifkan'} akun ${user.name}`}
                      className="button button-quiet access-edit-button"
                      disabled={memberDecisionBusy === user.id}
                      onClick={() => setTeamMemberActive(user)}
                      type="button"
                    >{user.active ? 'Nonaktifkan' : 'Aktifkan'}</button>}</td>
                </tr>)}
                {!users.length && <tr><td colSpan="6">Belum ada karyawan terdaftar.</td></tr>}
              </tbody></table></div>
            </section>
            {activePage === 'Approval Surat Jalan' && isAuthenticated
              && activeUser.permissions.includes('waybillApprove')
              && <DealerMotorStockTransfers
                activeBranchId={activeUser.branchId || activeUser.branch_id}
                canApprove
              />}
          </section>
        ) : activePage === 'Cabang' ? (
          <BranchManagement
            businessType={businessType}
            isAuthenticated={isAuthenticated}
            isDealerPosWorkspace={isDealerPosWorkspace}
            role={activeUser.role}
            stockUnits={dealerMotorUnits}
            stockIntakes={dealerMotorIntakes}
            stockSummaryEnabled={canViewDealerMotorStock}
            stockSummaryLoading={dealerMotorStockLoading}
            stockSummaryError={dealerMotorStockError}
          />
        ) : activePage === 'Surat Jalan' ? (
          <DealerWaybillWorkspace
            canAssignStock={activeUser.permissions.includes('unitManage')}
            businessProfile={businessProfile}
            canManage={activeUser.permissions.includes('waybillManage')}
            initialSpkId={waybillFocusSpkId}
            isAuthenticated={isAuthenticated}
            onPrint={printWaybillDocument}
            onAssignStock={assignWaybillStock}
            onSave={saveWaybillDetails}
            printingWaybill={printingWaybill}
            spks={spks}
            stockUnits={dealerMotorUnits}
            workspaceName={workspaceName}
          />
        ) : activePage === 'Absensi' ? (
          <AttendanceWorkspace
            isAuthenticated={isAuthenticated}
            permissions={activeUser.permissions}
            role={activeUser.role}
          />
        ) : activePage === 'Struktur Workspace' ? (
          <section className="content">
            <div className="page-heading">
              <div><div className="eyebrow">WORKSPACE <span>/</span> PENGATURAN</div><h1>Struktur Workspace</h1><p>Aktifkan hanya modul yang dipakai oleh {businessTypes[businessType]?.label || 'usaha'} Anda. Pengaturan ini berlaku untuk seluruh pengguna workspace.</p></div>
              <button className="button button-secondary" onClick={() => openPage('Tampilan Dashboard')} type="button">Pengaturan tema usaha</button>
            </div>
            {notice && <div className="notice" role="status">{notice}</div>}
            <section className="table-card workspace-structure-card">
              <div className="table-heading"><div><h2>Modul usaha</h2><p>{workspaceModuleDraft.length} modul aktif</p></div></div>
              <div className="workspace-module-grid">
                {(businessTypes[businessType]?.modules || []).map(([id, label]) => {
                  const checked = workspaceModuleDraft.includes(id);
                  const required = id === 'dashboard'
                    || (['vehicles', 'pdi', 'delivery'].includes(id)
                      && ['dealer_motor', 'dealer_vehicle'].includes(businessType));
                  return <label className={`workspace-module-option ${checked ? 'is-selected' : ''}`} key={id}>
                    <input
                      checked={checked}
                      disabled={required}
                      onChange={() => {
                        if (required) {
                          setWorkspaceModuleDraft((current) => (
                            current.includes(id) ? current : [...current, id]
                          ));
                          setNotice('Stok unit, PDI, dan pengiriman aktif dan wajib untuk alur dealer.');
                          return;
                        }
                        setWorkspaceModuleDraft((current) => (
                          current.includes(id) ? current.filter((moduleId) => moduleId !== id) : [...current, id]
                        ));
                      }}
                      type="checkbox"
                    />
                    <span><strong>{label}</strong><small>{id === 'dashboard'
                      ? 'Wajib aktif untuk ringkasan workspace.'
                      : required
                        ? 'Aktif dan wajib untuk alur stok, PDI, dan pengiriman dealer.'
                        : 'Tampilkan atau sembunyikan modul ini di navigasi tim.'}</small></span>
                  </label>;
                })}
              </div>
              <div className="workspace-structure-actions">
                <button className="button button-secondary" disabled={workspaceModulesSaving} onClick={() => setWorkspaceModuleDraft([...workspaceModules])} type="button">Batalkan perubahan</button>
                <button className="button button-primary" disabled={workspaceModulesSaving} onClick={saveWorkspaceStructure} type="button">{workspaceModulesSaving ? 'Menyimpan…' : 'Simpan struktur'}</button>
              </div>
            </section>
          </section>
        ) : activePage === 'Dashboard' && isAuthenticated && activeUser.role !== 'PLATFORM_OWNER' ? (
          <IndustryDashboard
            businessType={businessType}
            branches={workspaceBranches}
            units={dealerMotorUnits}
            intakes={dealerMotorIntakes}
            onActivate={() => openPage('Aktivasi')}
            role={activeUser.role}
            stockSummaryEnabled={canViewDealerMotorStock}
            stockSummaryLoading={dealerMotorStockLoading}
            stockSummaryError={dealerMotorStockError}
            trialCountdown={ownerTrialCountdown}
            trialEndsAt={ownerTrialEnd}
            workspaceName={workspaceName}
          />
        ) : activePage === 'Dashboard' ? (
          <section className="content">
            <div className="page-heading dashboard-heading">
              <div><div className="eyebrow">JUMAT, 20 NOVEMBER 2026 <span>•</span> SELAMAT DATANG KEMBALI</div><h1>Dashboard</h1><p>Pantau aktivitas usaha <strong>{workspaceName}</strong> hari ini.</p></div>
              {activeUser.permissions.includes('spkCreate') && <button className="button button-primary" onClick={beginNewSpk} type="button"><span className="plus">+</span> Buat SPK baru</button>}
            </div>

            {activeUser.role === 'OWNER' && ownerTrialCountdown && <section aria-label="Hitung mundur masa demo" className="owner-trial-countdown" role="status">
              <span className="owner-trial-icon">◷</span>
              <div><strong>Demo gratis tersisa</strong><span>{ownerTrialCountdown.days} hari {padCountdown(ownerTrialCountdown.hours)}:{padCountdown(ownerTrialCountdown.minutes)}:{padCountdown(ownerTrialCountdown.seconds)}</span></div>
              <p>Berakhir {new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(ownerTrialEnd))}</p>
              <button className="button button-primary" onClick={() => openPage('Aktivasi')} type="button">Pilih paket <span>→</span></button>
            </section>}

            <div className="overview-banner">
              <div className="banner-emblem">{workspaceLogoUrl
                ? <img alt={`${workspaceName} logo`} src={workspaceLogoUrl} />
                : initialsFor(workspaceName)}</div>
              <div className="banner-copy"><span>WORKSPACE USAHA</span><strong>{workspaceName}</strong><small>Satu dashboard untuk mengelola operasional dan performa tim Anda.</small></div>
              <div className="banner-date"><span>PERIODE AKTIF</span><strong>November 2026</strong><small>Hari ini, 20 November 2026</small></div>
              <div className="banner-decoration">WAM</div>
            </div>

            <div className="section-heading"><div><h2>Ringkasan penjualan</h2><p>Ikhtisar performa dealer bulan ini</p></div><button className="filter-button" type="button">November 2026 <span>⌄</span></button></div>
            <div className="stats-grid">
              <article className={`stat-card stat-${themeSettings.statCardStyle}`}><div className="stat-top"><span>Total SPK</span><span className="stat-icon blue">▤</span></div><strong>{counts.total}</strong><div className="stat-foot"><span className="trend">↗ 12%</span><span>vs. bulan lalu</span></div></article>
              <article className={`stat-card stat-${themeSettings.statCardStyle}`}><div className="stat-top"><span>Menunggu verifikasi</span><span className="stat-icon orange">◷</span></div><strong>{counts.submitted}</strong><div className="stat-foot"><span className="stat-neutral">Perlu ditinjau</span><span>oleh Admin</span></div></article>
              <article className={`stat-card stat-${themeSettings.statCardStyle}`}><div className="stat-top"><span>Menunggu approval</span><span className="stat-icon purple">✓</span></div><strong>{counts.approval}</strong><div className="stat-foot"><span className="stat-neutral">Dalam proses</span><span>oleh SVP</span></div></article>
              <article className={`stat-card stat-${themeSettings.statCardStyle}`}><div className="stat-top"><span>SPK selesai</span><span className="stat-icon green">↗</span></div><strong>{counts.complete}</strong><div className="stat-foot"><span className="trend">↗ 8%</span><span>vs. bulan lalu</span></div></article>
            </div>

            <section className="table-card">
              <div className="table-heading"><div><h2>SPK terbaru</h2><p>Pengajuan penjualan yang terakhir diperbarui</p></div><button className="text-button" onClick={() => openPage('Semua SPK')} type="button">Lihat semua <span>→</span></button></div>
              <div className="table-scroll"><table><thead><tr><th>NOMOR SPK</th><th>CUSTOMER</th><th>KENDARAAN</th><th>SALES</th><th>NILAI OTR</th><th>STATUS</th><th /></tr></thead><tbody>
                {spks.slice(0, 5).map((item) => <tr key={item.id}><td><strong className="spk-id">{item.spkNumber || item.id}</strong><small>{item.date || item.createdDate}</small></td><td><strong>{item.customer}</strong><small>Customer</small></td><td>{item.motor}</td><td>{item.sales}</td><td className="amount">{rupiah(item.amount)}</td><td><span className={`status-badge ${statusClass(item.status)}`}><span />{item.status}</span></td><td><button className="row-menu" aria-label={`Opsi ${item.spkNumber || item.id}`} type="button">···</button></td></tr>)}
              </tbody></table></div>
            </section>

            <div className="dashboard-bottom">
              {activeUser.permissions.includes('spkCreate') && <section className="quick-card"><div><span className="quick-icon">＋</span><div><h3>Buat pengajuan SPK</h3><p>Catat penjualan motor baru dengan cepat.</p></div></div><button onClick={beginNewSpk} type="button">Buat SPK <span>→</span></button></section>}
              <section className="target-card"><div><div><h3>Target penjualan</h3><p>Progress dealer bulan ini</p></div><strong>68%</strong></div><div className="progress-track"><span /></div><small>34 dari 50 unit terjual</small></section>
            </div>
          </section>
        ) : ['Follow Up', 'Pengajuan'].includes(activePage) ? (
          <DealerSpkQueuePage page={activePage} spks={spks} />
        ) : activePage === 'Target' && ['dealer_motor', 'dealer_vehicle'].includes(businessType) ? (
          <DealerTargetsPage
            branches={workspaceBranches}
            canManage={activeUser.permissions.includes('targetManage')}
            isAuthenticated={isAuthenticated}
            spks={spks}
          />
        ) : activePage === 'Laporan Penjualan' && ['dealer_motor', 'dealer_vehicle'].includes(businessType) ? (
          <DealerSalesReportPage
            branches={workspaceBranches}
            canViewAllBranches={activeUser.permissions.includes('branchManage')}
            currentBranchId={workspaceBranches.length === 1 ? workspaceBranches[0].id : ''}
            isAuthenticated={isAuthenticated}
            spks={spks}
          />
        ) : activePage === 'Sales' && ['dealer_motor', 'dealer_vehicle'].includes(businessType) ? (
          <DealerSalesTeamPage spks={spks} />
        ) : activePage === 'Customer' && ['dealer_motor', 'dealer_vehicle'].includes(businessType) ? (
          <DealerCustomersPage
            customers={businessCustomers}
            isAuthenticated={isAuthenticated}
            motorReceipts={motorReceipts}
            onCustomerCreated={(customer) => setBusinessCustomers((current) => {
              const identity = customer.phone?.trim();
              const existingIndex = current.findIndex((item) => identity && item.phone?.trim() === identity);
              if (existingIndex < 0) return [customer, ...current];
              return current.map((item, index) => index === existingIndex ? { ...item, ...customer } : item);
            })}
            spks={spks}
          />
        ) : activePage === 'Data Inden' && ['dealer_motor', 'dealer_vehicle'].includes(businessType) ? (
          <section className="content indent-data-page">
            <div className="page-heading">
              <div>
                <div className="eyebrow">MANAJEMEN DEALER <span>/</span> DATA INDEN</div>
                <h1>Data Inden</h1>
                <p>Daftar pesanan motor inden, dikelompokkan berdasarkan model motor.</p>
              </div>
            </div>
            {notice && <div className="notice" role="status">{notice}</div>}
            {!indentGroups.length
              ? <section className="table-card indent-data-empty">
                <h2>Belum ada data inden</h2>
                <p>SPK dengan status pengiriman INDENT akan otomatis tercatat di menu ini.</p>
              </section>
              : indentGroups.map(([motor, items]) => <section className="table-card full-table indent-data-group" key={motor}>
                <div className="table-heading indent-data-heading">
                  <div>
                    <h2>DATA MOTOR INDEN <strong>{motor}</strong></h2>
                    <p>{items.length} pesanan inden</p>
                  </div>
                </div>
                <div className="table-scroll">
                  <table>
                    <thead><tr>
                      <th>NO.</th>
                      <th>TGL. INDENT</th>
                      <th>TGL. PO</th>
                      <th>NAMA KONSUMEN</th>
                      <th>NAMA MOTOR</th>
                      <th>WARNA</th>
                      <th>TUNAI/LEASING</th>
                      <th>NAMA SALES</th>
                      <th>KETERANGAN</th>
                    </tr></thead>
                    <tbody>
                      {items.map((item, index) => <tr key={item.id}>
                        <td>{index + 1}</td>
                        <td>{formatIndentDate(item.details?.date)}</td>
                        <td>
                          {isAuthenticated && activeUser.permissions.includes('unitManage')
                            ? <div className="indent-po-date-control">
                              <input
                                aria-label={`Tanggal PO ${item.customer}`}
                                onChange={(event) => {
                                  setIndentPoDateDrafts((current) => ({
                                    ...current,
                                    [item.id]: event.target.value,
                                  }));
                                  setIndentPoDateErrors((current) => ({ ...current, [item.id]: '' }));
                                }}
                                type="date"
                                value={indentPoDateDrafts[item.id] ?? item.details?.poDate ?? ''}
                              />
                              <button
                                className="button button-quiet"
                                disabled={indentPoDateSavingId === item.id}
                                onClick={() => void saveIndentPoDate(item)}
                                type="button"
                              >{indentPoDateSavingId === item.id ? 'Menyimpan…' : 'Simpan'}</button>
                              {indentPoDateErrors[item.id] && <small role="alert">{indentPoDateErrors[item.id]}</small>}
                            </div>
                            : formatIndentDate(item.details?.poDate)}
                        </td>
                        <td>{item.customer || '—'}</td>
                        <td>{item.motor || item.details?.motor || motor}</td>
                        <td>{item.color || item.details?.color || '—'}</td>
                        <td>{item.details?.purchaseType || '—'}</td>
                        <td>{item.sales || item.details?.marketing || '—'}</td>
                        <td>{item.details?.notes || item.details?.keterangan || '—'}</td>
                      </tr>)}
                    </tbody>
                  </table>
                </div>
              </section>)}
          </section>
        ) : (
          <section className="content">
            <div className="page-heading"><div><div className="eyebrow">MANAJEMEN DEALER <span>/</span> {heading.toUpperCase()}</div><h1>{heading}</h1><p>{activePage === 'Jadwal Pengiriman' ? 'Atur jadwal unit yang sudah disetujui ADH dan menyelesaikan PDI.' : activePage === 'Kumpulan Surat Jalan' ? 'Pantau status persetujuan, PDI, dan cetak dokumen surat jalan.' : `Kelola data dan aktivitas ${heading.toLowerCase()} Dealer WAM.`}</p></div>{(heading === 'Semua SPK' || heading === 'SPK') && activeUser.permissions.includes('spkCreate') && <button className="button button-primary" onClick={beginNewSpk} type="button"><span className="plus">+</span> Buat SPK baru</button>}</div>
            {notice && <div className="notice" role="status">{notice}</div>}
            <section className={`table-card full-table${activePage === 'Kumpulan Surat Jalan' ? ' waybill-collection-table' : ''}`}>
              <div className="table-heading"><div><h2>{activePage === 'Jadwal Pengiriman' ? 'Unit siap dijadwalkan' : activePage === 'Kumpulan Surat Jalan' ? 'Daftar Surat Jalan' : heading === 'Semua SPK' || heading === 'SPK' ? 'Daftar SPK' : `Data ${heading}`}</h2><p>{activePage === 'Jadwal Pengiriman' ? `${visibleSpks.length} unit menunggu jadwal pengiriman` : activePage === 'Kumpulan Surat Jalan' ? `${visibleSpks.length} surat jalan terdaftar` : `${visibleSpks.length} pengajuan penjualan terdaftar`}</p></div><div className="table-tools"><input aria-label="Cari data" placeholder={activePage === 'Kumpulan Surat Jalan' ? 'Cari nomor surat jalan atau customer...' : 'Cari customer atau nomor SPK...'} /><button className="filter-button" type="button">Semua status <span>⌄</span></button></div></div>
              <div className="table-scroll"><table><thead><tr><th>{activePage === 'Kumpulan Surat Jalan' ? 'NO. SURAT JALAN' : 'NOMOR SPK'}</th><th>CUSTOMER</th><th>KENDARAAN</th><th>SALES</th><th>NILAI OTR</th><th>STATUS</th><th>{activePage === 'Kumpulan Surat Jalan' ? 'DOKUMEN' : 'DOKUMEN / AKSI'}</th></tr></thead><tbody>
                {visibleSpks.map((item) => <tr key={item.id}>
                  <td>
                    <strong className="spk-id">{activePage === 'Kumpulan Surat Jalan' ? item.waybillNumber : item.spkNumber || item.id}</strong>
                    <small>{activePage === 'Kumpulan Surat Jalan' ? `SPK ${item.spkNumber || item.id} · ${item.date || item.createdDate}` : item.date || item.createdDate}</small>
                  </td>
                  <td><strong>{item.customer}</strong><small>{activePage === 'Kumpulan Surat Jalan' ? 'Pelanggan' : 'Customer'}</small></td>
                  <td>{item.motor}{item.details?.deliveryOrderStatus === 'INDENT' && !item.unitId && <small>Menunggu unit stok · {item.color}</small>}</td>
                  <td>{item.sales}</td>
                  <td className="amount">{rupiah(item.amount)}</td>
                  <td>
                    {activePage === 'Kumpulan Surat Jalan'
                      ? <div className="waybill-collection-status-cell">
                        <span className={`waybill-collection-status ${item.waybillStatus === 'APPROVED' ? 'approved' : item.waybillStatus === 'REJECTED' ? 'rejected' : 'pending'}`}>
                          <span />
                          {item.waybillStatus === 'APPROVED' ? 'Disetujui ADH' : item.waybillStatus === 'REJECTED' ? 'Ditolak ADH' : 'Menunggu ADH'}
                        </span>
                        <small>{item.waybillStatus === 'APPROVED'
                          ? item.deliveryStatus === 'ready' ? 'PDI selesai · Siap dikirim' : 'Menunggu PDI'
                          : item.waybillStatus === 'REJECTED' ? item.waybillRejectionReason || 'Perlu diperbaiki' : 'Menunggu persetujuan ADH'}</small>
                      </div>
                      : <span className={`status-badge ${statusClass(item.status)}`}><span />{item.status}</span>}
                  </td>
                  <td className="spk-actions">
                  <div className={`spk-document-actions${activePage === 'Kumpulan Surat Jalan' ? ' waybill-collection-actions' : ''}`}>
                    {activePage === 'Kumpulan Surat Jalan'
                      ? item.waybillStatus === 'APPROVED' && <>
                        <button aria-label={`Cetak surat jalan ${item.waybillNumber}`} className="button button-primary" onClick={() => printWaybillDocument(item)} type="button">Cetak surat jalan</button>
                        {getWaybillWhatsAppUrl(item, workspaceName)
                          && <a aria-label={`Bagikan surat jalan ${item.waybillNumber} via WhatsApp`} className="button button-quiet" href={getWaybillWhatsAppUrl(item, workspaceName)} rel="noreferrer" target="_blank">Bagikan via WhatsApp</a>}
                      </>
                      : <>
                        <button aria-label={`Cetak SPK ${item.spkNumber || item.id}`} className="button button-quiet" onClick={() => printSpkDocument(item)} type="button">Cetak SPK</button>
                        {getSpkWhatsAppUrl(item, workspaceName)
                          ? <a aria-label={`Bagikan SPK ${item.spkNumber || item.id} via WhatsApp`} className="button button-quiet" href={getSpkWhatsAppUrl(item, workspaceName)} rel="noreferrer" target="_blank">Bagikan SPK via WhatsApp</a>
                          : <span className="document-share-unavailable">WhatsApp pelanggan belum tersedia</span>}
                        {item.waybillNumber && item.waybillStatus === 'APPROVED' && <>
                          <button aria-label={`Cetak surat jalan ${item.waybillNumber}`} className="button button-quiet" onClick={() => printWaybillDocument(item)} type="button">Cetak surat jalan</button>
                          {getWaybillWhatsAppUrl(item, workspaceName)
                            ? <a aria-label={`Bagikan surat jalan ${item.waybillNumber} via WhatsApp`} className="button button-quiet" href={getWaybillWhatsAppUrl(item, workspaceName)} rel="noreferrer" target="_blank">Bagikan surat jalan via WhatsApp</a>
                            : <span className="document-share-unavailable">WhatsApp pelanggan belum tersedia</span>}
                        </>}
                      </>}
                  </div>
                  {activeUser.permissions.includes('unitManage')
                    && item.details?.deliveryOrderStatus === 'INDENT'
                    && !item.unitId
                    && ['SUBMITTED', 'APPROVAL SVP', 'DISETUJUI'].includes(item.status)
                    && <div className="spk-stock-assignment">
                      <label className="field">
                        <span>Pilih unit stok untuk INDENT</span>
                        <select
                          aria-label={`Pilih unit stok SPK ${item.spkNumber || item.id}`}
                          onChange={(event) => {
                            setSpkStockAssignmentDrafts((current) => ({
                              ...current,
                              [item.id]: event.target.value,
                            }));
                            setSpkStockAssignmentError((current) => ({ ...current, [item.id]: '' }));
                          }}
                          value={spkStockAssignmentDrafts[item.id] || ''}
                        >
                          <option value="">Pilih unit sesuai model, tahun, dan warna</option>
                          {assignableIndentStock(item).map((unit) => (
                            <option key={unit.id} value={unit.id}>
                              {[unit.model, unit.specification, unit.modelYear, unit.color, unit.frameNumber]
                                .filter(Boolean).join(' · ')}
                            </option>
                          ))}
                        </select>
                      </label>
                      {assignableIndentStock(item).length === 0
                        ? <small>Belum ada unit stok yang cocok pada cabang ini.</small>
                        : <button
                          className="button button-primary"
                          disabled={spkStockAssignmentSavingId === item.id}
                          onClick={() => void assignIndentStock(item)}
                          type="button"
                        >{spkStockAssignmentSavingId === item.id ? 'Menautkan…' : 'Tautkan unit stok'}</button>}
                      {spkStockAssignmentError[item.id] && <small role="alert">{spkStockAssignmentError[item.id]}</small>}
                    </div>}
                  {canVerifySpk && ['SUBMITTED', 'VERIFIKASI ADMIN'].includes(item.status) && <button aria-label={`Verifikasi SPK ${item.spkNumber || item.id}`} className="button button-quiet" onClick={() => verifySpk(item)} type="button">Verifikasi SPK</button>}
                  {canVerifySpk && item.status === 'SUBMITTED' && <button aria-label={`Tolak SPK ${item.spkNumber || item.id}`} className="button button-quiet" onClick={() => rejectSpk(item)} type="button">Tolak SPK</button>}
                  {activeUser.permissions.includes('spkApprove') && item.status === 'APPROVAL SVP' && <button aria-label={`Setujui SPK ${item.spkNumber || item.id}`} className="button button-primary" onClick={() => approveSpk(item)} type="button">Setujui SPK</button>}
                  {activeUser.permissions.includes('spkApprove') && item.status === 'APPROVAL SVP' && <button aria-label={`Tolak SPK ${item.spkNumber || item.id}`} className="button button-quiet" onClick={() => rejectSpk(item)} type="button">Tolak SPK</button>}
                  {activeUser.permissions.includes('waybillApprove') && item.waybillStatus === 'PENDING_APPROVAL' && <>
                    <button className="button button-primary" onClick={() => void reviewWaybill(item, 'approve')} type="button">Setujui Surat Jalan</button>
                    <button className="button button-quiet" onClick={() => void reviewWaybill(item, 'reject')} type="button">Tolak Surat Jalan</button>
                  </>}
                  {activeUser.permissions.includes('waybillManage')
                    && item.status === 'DISETUJUI'
                    && item.unitId
                    && (!item.waybillNumber || ['REJECTED', 'PENDING_APPROVAL'].includes(item.waybillStatus))
                    && <div>
                      <button
                        aria-label={`Kelola surat jalan ${item.spkNumber || item.id}`}
                        className="button button-primary"
                        onClick={() => openWaybillForSpk(item)}
                        type="button"
                      >Kelola surat jalan</button>
                    </div>}
                  {activePage !== 'Kumpulan Surat Jalan' && item.waybillStatus === 'PENDING_APPROVAL' && <small>Menunggu approval ADH</small>}
                  {activePage !== 'Kumpulan Surat Jalan' && item.waybillStatus === 'REJECTED' && <small>Ditolak ADH: {item.waybillRejectionReason}</small>}
                  {activePage !== 'Kumpulan Surat Jalan' && item.waybillStatus === 'APPROVED' && item.deliveryStatus === null && <small>Disetujui ADH · Menunggu PDI</small>}
                  {activePage !== 'Kumpulan Surat Jalan' && item.waybillStatus === 'APPROVED' && item.deliveryStatus === 'ready' && <small>PDI selesai · Siap untuk pengiriman driver</small>}
                  {activeUser.permissions.includes('deliveryScheduleManage')
                    && item.deliveryStatus === 'ready'
                    && item.waybillNumber
                    && <form className="delivery-schedule-form" onSubmit={(event) => {
                      event.preventDefault();
                      void saveDeliverySchedule(item);
                    }}>
                      <label className="field">
                        <span>{item.deliveryScheduledAt ? 'Jadwal pengiriman' : 'Atur jadwal pengiriman'}</span>
                        <input
                          aria-label={`Jadwal pengiriman ${item.spkNumber || item.id}`}
                          min={dateTimeLocalInput(Date.now() + 60000)}
                          onChange={(event) => setDeliveryScheduleDrafts((current) => ({
                            ...current,
                            [item.id]: event.target.value,
                          }))}
                          required
                          type="datetime-local"
                          value={deliveryScheduleDrafts[item.id] ?? dateTimeLocalInput(item.deliveryScheduledAt)}
                        />
                      </label>
                      <button className="button button-quiet" disabled={scheduleSavingId === item.id} type="submit">
                        {scheduleSavingId === item.id ? 'Menyimpan…' : 'Simpan jadwal'}
                      </button>
                    </form>}
                  {item.deliveryScheduleHistory?.length > 0 && <details className="delivery-schedule-history">
                    <summary>Riwayat jadwal ({item.deliveryScheduleHistory.length})</summary>
                    <ol>{item.deliveryScheduleHistory.map((entry, index) => <li key={`${entry.createdAt}-${index}`}>
                      <span>{entry.previousScheduledAt
                        ? `${new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(entry.previousScheduledAt))} → `
                        : 'Jadwal awal → '}
                        {new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(entry.scheduledAt))}
                      </span>
                      <small>{entry.changedByName || 'Pengelola'} · {new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(entry.createdAt))}</small>
                    </li>)}</ol>
                  </details>}
                  {!['SUBMITTED', 'VERIFIKASI ADMIN', 'APPROVAL SVP'].includes(item.status)
                    || (item.status === 'SUBMITTED' && !activeUser.permissions.includes('spkVerify'))
                    || (item.status === 'APPROVAL SVP' && !activeUser.permissions.includes('spkApprove'))
                    ? <span aria-label="Tidak ada tindakan SPK">—</span> : null}
                  <SpkPrintDocument
                    businessProfile={businessProfile}
                    printing={printingSpk === item.id}
                    spk={item}
                    workspaceName={workspaceName}
                  />
                  {item.waybillNumber && <WaybillPrintDocument
                    businessProfile={businessProfile}
                    delivery={item}
                    printing={printingWaybill === item.id}
                    workspaceName={workspaceName}
                  />}
                </td></tr>)}
                {visibleSpks.length === 0 && <tr><td colSpan="7">{activePage === 'Jadwal Pengiriman'
                  ? 'Belum ada unit siap dijadwalkan. Unit akan muncul setelah Surat Jalan disetujui ADH dan PDI selesai.'
                  : 'Tidak ada pengajuan yang menunggu approval.'}</td></tr>}
              </tbody></table></div>
            </section>
          </section>
        )}
      </main>
      <aside aria-label="Operator bantuan" className="support-floating">
        {helpOpen && <div aria-label="Opsi bantuan" className="help-popover" id="help-popover" role="dialog">
          <button aria-label="Tutup bantuan" className="help-popover-close" onClick={() => setHelpOpen(false)} type="button">×</button>
          <strong>Butuh bantuan?</strong>
          {supportUnreadTickets.length > 0 && <section aria-label="Balasan bantuan yang belum dibaca" className="support-reply-notifications">
            <strong>Balasan baru ({unreadSupportMessageCount})</strong>
            {supportUnreadTickets.slice(0, 3).map((ticket) => <button
              className="support-reply-notification"
              key={ticket.id}
              onClick={() => openSupport(ticket.id)}
              type="button"
            >
              <span>{ticket.ticket_number} · {ticket.subject}</span>
              <small>{ticket.latest_owner_message || 'Tim KelolaUsaha membalas percakapan Anda.'}</small>
            </button>)}
          </section>}
          {supportError && <p className="support-notification-error" role="alert">{supportError}</p>}
          <p>Chat langsung dengan tim kami; email menerima notifikasi pesan baru.</p>
          <button className="help-popover-action" onClick={() => openSupport()} type="button">Pusat bantuan <span aria-hidden="true">→</span></button>
          {supportContactEmail && <a className="help-popover-email" href={`mailto:${supportContactEmail}?subject=${encodeURIComponent('Bantuan KelolaUsaha.store')}`}>Email langsung ↗</a>}
        </div>}
        <button
          aria-controls="help-popover"
          aria-expanded={helpOpen}
          aria-label={helpOpen ? 'Tutup bantuan' : `Buka bantuan${unreadSupportMessageCount ? `, ${unreadSupportMessageCount} balasan baru` : ''}`}
          className="support-floating-pill"
          onClick={() => setHelpOpen((current) => !current)}
          type="button"
        >
          <span aria-hidden="true" className="support-operator-avatar">
            <svg viewBox="0 0 48 48">
              <circle cx="24" cy="24" fill="#fff0f2" r="23" />
              <path d="M9 22a15 15 0 0 1 30 0v7h-5v-8a10 10 0 0 0-20 0v8H9z" fill="#bd2635" />
              <path d="M14 21c1-8 5-12 11-12 5 0 9 3 11 9-3-1-6-3-8-6-3 4-7 7-14 9" fill="#51353a" />
              <path d="M14 22c0-6 4-10 10-10s10 4 10 10v5c0 7-4 11-10 11s-10-4-10-11z" fill="#ffd7c7" />
              <path d="M10 22a4 4 0 0 0-4 4v3a4 4 0 0 0 4 4h3V22zm28 0h-3v11h3a4 4 0 0 0 4-4v-3a4 4 0 0 0-4-4" fill="#e24b59" />
              <circle cx="20" cy="25" fill="#4a3435" r="1.2" />
              <circle cx="28" cy="25" fill="#4a3435" r="1.2" />
              <path d="M21 30q3 2 6 0" fill="none" stroke="#a95058" strokeLinecap="round" strokeWidth="1.5" />
              <path d="M39 32c0 4-3 5-6 5" fill="none" stroke="#bd2635" strokeLinecap="round" strokeWidth="2" />
              <circle cx="32" cy="37" fill="#bd2635" r="1.7" />
            </svg>
          </span>
          <span className="support-floating-copy"><strong>Operator bantuan</strong><small>{unreadSupportMessageCount ? `${unreadSupportMessageCount} balasan baru` : 'Siap membantu'}</small></span>
          <span aria-hidden="true" className="support-floating-chevron">{helpOpen ? '×' : '?'}</span>
          {unreadSupportMessageCount > 0 && <span aria-hidden="true" className="support-notification-badge">
            {unreadSupportMessageCount > 9 ? '9+' : unreadSupportMessageCount}
          </span>}
        </button>
      </aside>
      {accountProfileOpen && <div className="access-modal-backdrop" onMouseDown={(event) => {
        if (event.target === event.currentTarget) setAccountProfileOpen(false);
      }}>
        <section aria-labelledby="account-profile-title" aria-modal="true" className="access-modal account-profile-modal" role="dialog">
          <div className="access-modal-header">
            <div>
              <div className="eyebrow">AKUN</div>
              <h2 id="account-profile-title">Profil Saya</h2>
              <p>Informasi akun yang sedang digunakan.</p>
            </div>
            <button aria-label="Tutup profil" className="modal-close" onClick={() => setAccountProfileOpen(false)} type="button">×</button>
          </div>
          <div className="access-modal-body">
            <div className="account-profile-details">
              <div><span>Nama</span><strong>{activeUser.name}</strong></div>
              <div><span>Email</span><strong>{activeUser.email || 'Belum tersedia'}</strong></div>
              <div><span>Peran</span><strong>{role.replaceAll('_', ' ')}</strong></div>
              <div><span>Workspace</span><strong>{workspaceName}</strong></div>
            </div>
            <form className="account-password-form" onSubmit={changeAccountPassword}>
              <h3>Ganti password</h3>
              <p>Password baru minimal 6 karakter dan harus mengandung huruf serta angka. Akun lama yang belum memiliki password dapat mengosongkan password saat ini.</p>
              <label className="auth-field"><span>Password saat ini</span><input autoComplete="current-password" maxLength={128} name="currentPassword" type="password" /></label>
              <label className="auth-field"><span>Password baru (minimal 6 karakter, huruf dan angka)</span><input autoComplete="new-password" maxLength={128} minLength={6} name="newPassword" pattern="(?=.*[A-Za-z])(?=.*[0-9]).{6,128}" required type="password" /></label>
              <label className="auth-field"><span>Ulangi password baru</span><input autoComplete="new-password" maxLength={128} minLength={6} name="passwordConfirmation" pattern="(?=.*[A-Za-z])(?=.*[0-9]).{6,128}" required type="password" /></label>
              {profilePasswordMessage && <div className="auth-message" role="status">{profilePasswordMessage}</div>}
              <button className="button button-primary" disabled={profilePasswordBusy || demoMode} type="submit">{profilePasswordBusy ? 'Menyimpan…' : 'Simpan password'}</button>
            </form>
          </div>
          <div className="access-modal-footer">
            {['OWNER', 'SUPER ADMIN'].includes(activeUser.role)
              && activeUser.permissions.includes('themeManage')
              && <button className="button button-quiet" onClick={() => {
                setAccountProfileOpen(false);
                openPage('Profil Usaha');
              }} type="button">Kelola Profil Usaha</button>}
            <button className="button button-primary" onClick={() => setAccountProfileOpen(false)} type="button">Tutup</button>
          </div>
        </section>
      </div>}
    </div>
  );
}

export { createPosReceiptSvg, getUserMenus, getWorkspaceModulesForBusiness };
export default App;
