// models/Roles/Admin/Invoice.js
const mongoose = require('mongoose');

// Snapshot of billed items (mirrors the Billing line item essentials)
const lineItemSnapshotSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['subtherapy', 'test'], required: true },
    therapyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Therapy', required: true },
    refId: { type: mongoose.Schema.Types.ObjectId, required: true }, // SubTherapy or TherapyTest
    refModel: { type: String, enum: ['SubTherapy', 'TherapyTest'], required: true },

    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    hsn: { type: String, trim: true, default: '9993' },

    unit: { type: String, enum: ['session', 'package', 'test'], required: true },
    quantity: { type: Number, required: true, min: 1 },
    rate: { type: Number, required: true, min: 0 },
    amount: { type: Number, required: true, min: 0 }, // pre-discount

    item_discount_percent: { type: Number, min: 0, default: 0 },
    item_discount_amount:  { type: Number, min: 0, default: 0 },
    tax_percent_override:  { type: Number, min: 0 },
    tax_inclusive:         { type: Boolean, default: false },

    // convenience copies
    duration_mins: { type: Number, min: 1 },
    sessions_per_package: { type: Number, min: 1 },
    notes: { type: String, trim: true },
  },
  { _id: false }
);

const summarySnapshotSchema = new mongoose.Schema(
  {
    subtotal:            { type: Number, required: true, min: 0 },
    tax_percent:         { type: Number, required: true, min: 0, default: 0 },
    tax_amount:          { type: Number, required: true, min: 0 },
    discount_percent:    { type: Number, required: true, min: 0, default: 0 },
    discount_amount:     { type: Number, required: true, min: 0 },
    rounding_adjustment: { type: Number, required: true, default: 0 },
    grand_total:         { type: Number, required: true, min: 0 },
    currency:            { type: String, default: 'INR' },
  },
  { _id: false }
);

const invoiceSchema = new mongoose.Schema(
  {
    billId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Billing', required: true, index: true },
    caseId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Case', required: true, index: true },
    adminId:  { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true, index: true },

    // null for final invoice; set for receipts
    transactionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Transaction', default: null, index: true },

    // display / numbering
    invoiceNumber: { type: String, required: true, unique: true, trim: true },

    // 'receipt' (per payment) or 'final' (once fully paid)
    kind: { type: String, enum: ['receipt', 'final'], required: true, index: true },

    // —— Back-compat block (optional). Kept so older UIs don't break.
    services: [
      {
        name: { type: String, required: true, trim: true },
        cost: { type: Number, required: true, min: 0 },
      },
    ],

    // —— New canonical snapshots
    line_items: [lineItemSnapshotSchema],     // required for 'final', optional for 'receipt'
    summary:    summarySnapshotSchema,        // required for 'final'; for 'receipt' you may omit

    // amounts
    // For 'final': totalAmount mirrors summary.grand_total
    // For 'receipt': totalAmount = receipt_amount
    totalAmount:    { type: Number, required: true, min: 0 },
    receipt_amount: { type: Number, min: 0 }, // only for kind='receipt'

    currency: { type: String, default: 'INR' },

    notes:  { type: String, trim: true },
    status: { type: String, enum: ['paid'], default: 'paid' }, // unchanged
  },
  { timestamps: true }
);

// One final invoice per bill
invoiceSchema.index(
  { billId: 1, kind: 1 },
  { unique: true, partialFilterExpression: { kind: 'final' } }
);

// Safety: keep totalAmount coherent with kind
invoiceSchema.pre('validate', function (next) {
  if (this.kind === 'final') {
    if (!this.summary) return next(new Error('Final invoice requires a summary snapshot.'));
    if (!this.summary.grand_total && this.summary.grand_total !== 0) {
      return next(new Error('Final invoice summary must have grand_total.'));
    }
    this.totalAmount = this.summary.grand_total;
    // Encourage snapshot of items too (not strictly required if you prefer minimal invoices)
    if (!this.line_items || this.line_items.length === 0) {
      return next(new Error('Final invoice should include line_items snapshot.'));
    }
  } else if (this.kind === 'receipt') {
    if (!this.transactionId) {
      return next(new Error('Receipt invoice must reference a transaction.'));
    }
    if (!this.receipt_amount && this.receipt_amount !== 0) {
      return next(new Error('Receipt invoice requires receipt_amount.'));
    }
    this.totalAmount = this.receipt_amount;
  }
  next();
});

module.exports = mongoose.model('Invoice', invoiceSchema);
