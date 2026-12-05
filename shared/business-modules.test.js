import { describe, expect, test } from 'vitest';
import {
  businessTypes,
  filterPermissionsForBusiness,
  filterPermissionsForRole,
  getRequiredPermissionsForRole,
  isPermissionAvailableForBusiness,
  isWhatsAppAvailableForBusiness,
} from './business-modules.js';

describe('business access permissions', () => {
  test.each([
    ['laundry', true],
    ['retail', true],
    ['restaurant', true],
    ['salon', true],
    ['services', true],
    ['dealer_motor', false],
    ['dealer_vehicle', false],
    ['workshop', false],
    ['printing', false],
  ])('limits WhatsApp access for %s', (businessType, available) => {
    expect(isWhatsAppAvailableForBusiness(businessType)).toBe(available);
  });

  test('limits access options to modules enabled for the selected business', () => {
    expect(filterPermissionsForBusiness([
      'dashboard',
      'customerManage',
      'unitManage',
      'attendanceView',
      'receiptsView',
    ], 'laundry', ['dashboard', 'customers', 'employees'])).toEqual([
      'dashboard',
      'customerManage',
      'attendanceView',
    ]);
  });

  test('does not re-enable permissions when a workspace has no enabled optional modules', () => {
    expect(isPermissionAvailableForBusiness('receiptsView', 'laundry', [])).toBe(false);
    expect(isPermissionAvailableForBusiness('dashboard', 'laundry', [])).toBe(false);
  });

  test.each(Object.keys(businessTypes))('keeps attendance available when employee management is disabled for %s', (businessType) => {
    expect(filterPermissionsForBusiness(
      ['attendanceView', 'attendanceManage'],
      businessType,
      ['dashboard'],
    )).toEqual(['attendanceView', 'attendanceManage']);
  });

  test.each(Object.keys(businessTypes))('keeps cashier permissions aligned for %s', (businessType) => {
    const enabledModules = businessTypes[businessType].modules.map(([id]) => id);
    const filtered = filterPermissionsForBusiness([
      'dashboard',
      'posAccess',
      'priceManage',
      'transactionsView',
      'receiptsView',
      'attendanceView',
    ], businessType, enabledModules);
    expect(filtered).toContain('dashboard');
    expect(filtered).toContain('attendanceView');
    if (enabledModules.includes('pos')) {
      expect(filtered).toEqual([
        'dashboard',
        'posAccess',
        'priceManage',
        'transactionsView',
        'receiptsView',
        'attendanceView',
      ]);
    } else {
      expect(filtered).not.toContain('posAccess');
      expect(filtered).not.toContain('priceManage');
      expect(filtered).not.toContain('transactionsView');
      expect(filtered).not.toContain('receiptsView');
    }
  });

  test('exposes PDI and delivery permissions for dealer workspaces', () => {
    for (const businessType of ['dealer_motor', 'dealer_vehicle']) {
      const modules = businessTypes[businessType].modules.map(([id]) => id);
      expect(modules).toContain('pdi');
      expect(modules).toContain('delivery');
      expect(filterPermissionsForBusiness(['pdiManage', 'waybillManage'], businessType, modules))
        .toEqual(['pdiManage', 'waybillManage']);
    }
  });

  test('preserves mandatory dealer approvals when saved modules predate delivery', () => {
    for (const businessType of ['dealer_motor', 'dealer_vehicle']) {
      expect(filterPermissionsForBusiness(
        ['waybillApprove'],
        businessType,
        ['dashboard'],
      )).toEqual(['waybillApprove']);
    }
  });

  test('limits waiter access to restaurant order workspaces', () => {
    expect(filterPermissionsForBusiness(['waiterAccess'], 'restaurant', ['orders']))
      .toEqual(['waiterAccess']);
    expect(filterPermissionsForBusiness(['waiterAccess'], 'restaurant', []))
      .toEqual([]);
    expect(filterPermissionsForBusiness(['waiterAccess'], 'laundry', ['orders']))
      .toEqual([]);
  });

  test('restores required ADH and PDI permissions when stored permissions are empty', () => {
    for (const businessType of ['dealer_motor', 'dealer_vehicle']) {
      expect(filterPermissionsForRole([], 'ADH', businessType, ['dashboard']))
      .toEqual(['dashboard', 'waybillApprove', 'attendanceView']);
      expect(filterPermissionsForRole([], 'PDI', businessType, ['dashboard']))
      .toEqual(['dashboard', 'pdiManage', 'attendanceView']);
      expect(getRequiredPermissionsForRole('ADH', businessType))
      .toEqual(['dashboard', 'waybillApprove', 'attendanceView']);
      expect(getRequiredPermissionsForRole('PDI', businessType))
      .toEqual(['dashboard', 'pdiManage', 'attendanceView']);
    }
    expect(filterPermissionsForRole([], 'ADH', 'retail', ['dashboard'])).toEqual([]);
    expect(getRequiredPermissionsForRole('ADMIN', 'dealer_motor')).toEqual([]);
  });
});
