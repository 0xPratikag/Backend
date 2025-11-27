// utils/normalizeBill.js
const normalizeBill = (b) => {
  const items = (b.line_items && b.line_items.length)
    ? b.line_items
    : (b.services || []).map(s => ({
        description: s.name,
        quantity: 1,
        rate: s.cost,
        amount: s.cost,
      }));

  const subtotal = items.reduce((sum, li) => sum + (Number(li.amount) || 0), 0);

  const summary = b.summary || {
    subtotal,
    tax_percent: 0,
    tax_amount: 0,
    discount_percent: 0,
    discount_amount: 0,
    grand_total: typeof b.total_amount === 'number' ? b.total_amount : subtotal,
  };

  return {
    ...b,
    line_items: items,
    summary,
    total_amount: summary.grand_total,
  };
};

module.exports = { normalizeBill };
