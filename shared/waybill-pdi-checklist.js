export const WAYBILL_PDI_CHECKLIST_ITEMS = [
  { id: 'motorcycle', label: 'Sepeda Motor', quantity: 1 },
  { id: 'ignitionKeys', label: 'Kunci kontak', quantity: 2 },
  { id: 'mirrors', label: 'Spion', quantity: 2 },
  { id: 'helmet', label: 'Helm', quantity: 1 },
  { id: 'plateHolder', label: 'Plat holder', quantity: 1 },
  { id: 'serviceBook', label: 'Buku Service', quantity: 1 },
];

const checklistResultValues = new Set(['yes', 'no']);

export function normalizeWaybillPdiChecklist(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const expectedIds = new Set(WAYBILL_PDI_CHECKLIST_ITEMS.map(({ id }) => id));
  const inputIds = Object.keys(input);
  if (inputIds.length !== expectedIds.size || inputIds.some((id) => !expectedIds.has(id))) {
    return null;
  }
  const checklist = WAYBILL_PDI_CHECKLIST_ITEMS.map((item) => {
    const result = input[item.id];
    return checklistResultValues.has(result) ? { ...item, result } : null;
  });
  return checklist.some((item) => item === null) ? null : checklist;
}

export function getWaybillPdiChecklistAnswers(value) {
  const answers = Object.fromEntries(WAYBILL_PDI_CHECKLIST_ITEMS.map(({ id }) => [id, '']));
  if (Array.isArray(value)) {
    for (const entry of value) {
      if (entry && checklistResultValues.has(entry.result) && answers[entry.id] !== undefined) {
        answers[entry.id] = entry.result;
      }
    }
  } else if (value && typeof value === 'object') {
    for (const { id } of WAYBILL_PDI_CHECKLIST_ITEMS) {
      if (checklistResultValues.has(value[id])) answers[id] = value[id];
    }
  }
  return answers;
}

export function isWaybillPdiChecklistComplete(value) {
  const normalized = normalizeWaybillPdiChecklist(getWaybillPdiChecklistAnswers(value));
  return Boolean(normalized && normalized.every((item) => item.result === 'yes'));
}
