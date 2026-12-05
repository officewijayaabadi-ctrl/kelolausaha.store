import express from 'express';
import { afterEach, expect, test, vi } from 'vitest';
import { createPublicOperationsRouter } from './operations.js';

let server;

afterEach(async () => {
  if (!server) return;
  await new Promise((resolve) => server.close(resolve));
  server = undefined;
});

test('serves active restaurant products with their uploaded image URLs', async () => {
  const companyId = '11111111-1111-4111-8111-111111111111';
  const pool = {
    query: vi.fn(async (sql) => {
      if (sql.includes('FROM companies c WHERE c.id = $1')) {
        return {
          rowCount: 1,
          rows: [{
            id: companyId,
            name: 'Kafe Sentosa',
            business_type: 'restaurant',
            plan_id: 'lifetime',
            subscription_status: 'active',
            logoUrl: `/uploads/${companyId}/logo.png`,
            branch_id: '22222222-2222-4222-8222-222222222222',
          }],
        };
      }
      if (sql.includes('FROM business_products')) {
        return {
          rowCount: 1,
          rows: [{
            id: '33333333-3333-4333-8333-333333333333',
            name: 'Kopi Susu',
            category: 'Minuman',
            unit: 'gelas',
            price: 18000,
            imageUrl: `/uploads/${companyId}/kopi.jpg`,
            description: 'Kopi dengan gula aren.',
            isFavorite: true,
            isBestSeller: false,
          }],
        };
      }
      throw new Error(`Unexpected query: ${sql}`);
    }),
  };
  const app = express();
  app.use('/api/public', createPublicOperationsRouter({ pool }));
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/public/restaurant/${companyId}/menu`);
  const result = await response.json();

  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(result.company.name).toBe('Kafe Sentosa');
  expect(result.company.logoUrl).toBe(`/uploads/${companyId}/logo.png`);
  expect(result.products).toMatchObject([{
    name: 'Kopi Susu',
    price: 18000,
    imageUrl: `/uploads/${companyId}/kopi.jpg`,
    description: 'Kopi dengan gula aren.',
  }]);
  expect(result.products[0]).toMatchObject({ isFavorite: true, isBestSeller: false });
  expect(pool.query.mock.calls[1][0]).toContain('image_url AS "imageUrl"');
  expect(pool.query.mock.calls[1][0]).toContain("details #>> '{menuBadges,isFavorite}'");
  expect(pool.query.mock.calls[1][0]).toContain("details #>> '{menuDescription}'");
});
