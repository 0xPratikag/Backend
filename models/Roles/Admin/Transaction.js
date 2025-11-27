// models/Roles/Admin/Transaction.js
const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema(
  {
    billingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Billing', required: true, index: true },
    caseId:    { type: mongoose.Schema.Types.ObjectId, ref: 'Case', required: true },
    adminId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },

    // money
    amount:   { type: Number, required: true, min: 0.01 },
    currency: { type: String, default: 'INR' },

    // mode/provider
    paymentMode: { type: String, enum: ['online', 'offline'], required: true },
    provider:    { type: String, trim: true }, // e.g. razorpay, cash, bank-transfer

    // online gateway fields
    transactionId: { type: String, trim: true, index: true }, // gateway txn id
    responseData:  { type: mongoose.Schema.Types.Mixed },     // raw payloads (order, verify, etc.)
    captured_at:   { type: Date },                            // when provider marked it captured

    // offline helper fields (keep responseData for slips if you want)
    offline_ref: {
      instrument:  { type: String, enum: ['cash', 'upi', 'card', 'bank-transfer', 'cheque', 'other'], default: 'cash' },
      reference_no:{ type: String, trim: true }, // UTR/Cheque#/Ref#
      received_by: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    },

    // fees / net (optional; fill from webhook)
    fee_amount: { type: Number, min: 0, default: 0 },
    net_amount: { type: Number, min: 0 }, // amount - fees

    // lifecycle
    status: { type: String, enum: ['initiated', 'success', 'failed'], default: 'initiated', index: true },
    failed_reason: { type: String, trim: true },
    failed_at: { type: Date },

    // reconciliation
    is_reconciled: { type: Boolean, default: false, index: true },
    reconciled_at: { type: Date },

    // links / notes
    notes: { type: String, trim: true },

    // pointer to per-payment receipt invoice (if you generate one)
    receipt_invoice_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
  },
  { timestamps: true }
);

transactionSchema.index({ adminId: 1, billingId: 1, createdAt: -1 });

module.exports = mongoose.model('Transaction', transactionSchema);
