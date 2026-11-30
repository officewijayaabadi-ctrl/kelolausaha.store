export const dealerSalesRoles = [
  'SALES',
  'SALES COUNTER',
  'MARKETING',
  'DIGITAL MARKETING',
  'SALES POS',
];

export function isDealerSalesRole(role) {
  return dealerSalesRoles.includes(role);
}
