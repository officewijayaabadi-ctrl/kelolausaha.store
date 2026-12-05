import { expect, test } from 'vitest';
import { getIndustryWorkflow, nextIndustryStatus } from './industry-workflows.js';

test('restaurant orders require waiter confirmation before cashier approval and kitchen processing', () => {
  const workflow = getIndustryWorkflow('restaurant');

  expect(workflow.statuses).toEqual(expect.arrayContaining([
    ['awaiting_waiter', 'Menunggu validasi waiter'],
    ['waiter_confirmed', 'Dikonfirmasi waiter'],
    ['queued', 'Dalam antrean dapur'],
    ['in_kitchen', 'Diproses dapur'],
    ['ready', 'Siap diantar'],
  ]));
  expect(nextIndustryStatus('restaurant', 'awaiting_waiter')).toBe('waiter_confirmed');
  expect(nextIndustryStatus('restaurant', 'waiter_confirmed')).toBe('awaiting_cashier');
  expect(nextIndustryStatus('restaurant', 'awaiting_cashier')).toBe('queued');
  expect(nextIndustryStatus('restaurant', 'queued')).toBe('in_kitchen');
  expect(nextIndustryStatus('restaurant', 'in_kitchen')).toBe('ready');
});
