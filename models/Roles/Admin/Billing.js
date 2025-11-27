// models/Roles/Admin/Billing.js
const mongoose = require('mongoose');

/**
 * Line items support TWO shapes:
 *  1) MANUAL (the current frontend + routes use this)
 *     { source:'manual', description, quantity, rate, amount? }
 *
 *  2) CATALOG (future/optional; derived from Case.therapy_plan snapshots)
 *     {
 *       source:'catalog', kind:'subtherapy'|'test',
 *       therapyId, refId, refModel:'SubTherapy'|'TherapyTest',
 *       name?, description?, unit:'session'|'package'|'test',
 *       quantity, rate, amount?, ...extras
 *     }
 *
 * In both cases we keep (quantity, rate, amount). `amount` auto-computes if absent.
 */

const lineItemSchema = new mongoose.Schema(
  {
    // ------ common ------
    source: { type: String, enum: ['catalog', 'manual'], default: 'manual' },

    description: { type: String, trim: true }, // REQUIRED for manual; optional for catalog (falls back to name)
    quantity: { type: Number, min: 1 },
    rate: { type: Number, min: 0 },
    amount: { type: Number, min: 0 }, // auto = quantity * rate

    // ------ catalog-only (optional for manual) ------
    kind: { type: String, enum: ['subtherapy', 'test'] }, // when source='catalog'
    therapyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Therapy' },
    refId: { type: mongoose.Schema.Types.ObjectId }, // SubTherapy or TherapyTest id
    refModel: { type: String, enum: ['SubTherapy', 'TherapyTest'] },
    name: { type: String, trim: true }, // pretty label snapshot

    // For catalog we freeze the chosen unit; for manual we default 'session'
    unit: { type: String, enum: ['session', 'package', 'test'] },

    // Optional per-item discount/tax knobs (kept simple; API can ignore)
    item_discount_percent: { type: Number, min: 0, default: 0 },
    item_discount_amount: { type: Number, min: 0, default: 0 }, // if percent set, we fill this

    tax_percent_override: { type: Number, min: 0 }, // if set, use this instead of bill-level tax
    tax_inclusive: { type: Boolean, default: false },

    // Convenience copies (don’t drive logic)
    duration_mins: { type: Number, min: 1 },
    sessions_per_package: { type: Number, min: 1 },
    notes: { type: String, trim: true },
  },
  { _id: true }
);

// Keep `amount` coherent; fill per-item discount amount from percent if needed.
// Enforce conditional required fields based on `source`.
lineItemSchema.pre('validate', function (next) {
  const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

  const src = this.source || 'manual';

  // Compute amount if missing
  const q = Number(this.quantity || 0);
  const r = Number(this.rate || 0);
  if ((this.amount === undefined || this.amount === null) && q >= 0 && r >= 0) {
    this.amount = round2(q * r);
  }

  // Compute per-item discount amount from percent if needed
  if (
    (this.item_discount_amount === undefined || this.item_discount_amount === null) &&
    Number(this.item_discount_percent || 0) > 0
  ) {
    const base = Number(this.amount || 0);
    this.item_discount_amount = round2((base * Number(this.item_discount_percent)) / 100);
  }

  if (src === 'catalog') {
    // required for catalog rows
    if (!this.kind) return next(new Error("Catalog item: 'kind' is required."));
    if (!this.therapyId) return next(new Error("Catalog item: 'therapyId' is required."));
    if (!this.refId) return next(new Error("Catalog item: 'refId' is required."));
    if (!this.refModel) return next(new Error("Catalog item: 'refModel' is required."));
    if (!this.unit) return next(new Error("Catalog item: 'unit' is required."));

    // name or description should exist for display; fall back if needed
    if (!this.description && this.name) {
      this.description = this.name;
    }
    if (!this.description) {
      return next(new Error("Catalog item: either 'name' or 'description' is required."));
    }

    // sanity on unit vs kind
    if (this.kind === 'test' && this.unit !== 'test') {
      return next(new Error("Catalog item: tests must use unit 'test'."));
    }
    if (this.kind === 'subtherapy' && this.unit === 'test') {
      return next(new Error("Catalog item: sub-therapies use 'session' or 'package', not 'test'."));
    }
  } else {
    // MANUAL item: keep it simple (description, quantity, rate)
    if (!this.description || !String(this.description).trim()) {
      return next(new Error("Manual item: 'description' is required."));
    }
    if (!(Number(this.quantity) > 0)) {
      return next(new Error("Manual item: 'quantity' must be > 0."));
    }
    if (!(Number(this.rate) >= 0)) {
      return next(new Error("Manual item: 'rate' must be >= 0."));
    }
    // default unit for manual if absent
    if (!this.unit) this.unit = 'session';
  }

  return next();
});

const summarySchema = new mongoose.Schema(
  {
    subtotal: { type: Number, required: true, min: 0 },
    tax_percent: { type: Number, required: true, min: 0, default: 0 }, // bill-level GST %
    tax_amount: { type: Number, required: true, min: 0 },
    discount_percent: { type: Number, required: true, min: 0, default: 0 }, // bill-level %
    discount_amount: { type: Number, required: true, min: 0 }, // rupee value actually applied
    rounding_adjustment: { type: Number, required: true, default: 0 }, // nearest-rupee rounding if you want
    grand_total: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
  },
  { _id: false }
);

const billingSchema = new mongoose.Schema(
  {
    adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true, index: true },
    caseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Case', required: true, index: true },

    bill_date: { type: Date, required: true },
    due_date: { type: Date },

    // Manual or catalog-derived items
    line_items: {
      type: [lineItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'At least one line item is required.',
      },
      required: true,
    },

    // Computed & stored by your service
    summary: { type: summarySchema, required: true },

    // Duplicate for back-compat with older code
    total_amount: { type: Number, required: true, min: 0 },

    payment_status: {
      type: String,
      enum: ['paid', 'partial', 'pending', 'failed'],
      default: 'pending',
      index: true,
    },

    // Denorms
    paid_amount: { type: Number, default: 0, min: 0 },

    // Audit/meta
    notes: { type: String, trim: true },
    final_invoice_id: { type: mongoose.Schema.Types.ObjectId, ref: 'Invoice', default: null },
    generated_from_catalog_at: { type: Date }, // when copied from case snapshot (optional)
    is_void: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// 🧷 Enforce single bill per (admin, case)
billingSchema.index({ adminId: 1, caseId: 1 }, { unique: true });
billingSchema.index({ adminId: 1, bill_date: -1 });
billingSchema.index({ adminId: 1, payment_status: 1 });

/** ------------------------ Helper: recompute summary ------------------------
 * Use this after setting line_items & bill-level tax/discount values.
 * NOTE: per-item discounts are applied BEFORE bill-level discount.
 */
billingSchema.methods.recomputeSummaryFromLines = function (opts = {}) {
  const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

  const items = Array.isArray(this.line_items) ? this.line_items : [];

  // Base = amount - per-item discount
  const itemNetSum = items.reduce((acc, it) => {
    const base = Number(it.amount || 0);
    const perItemDisc = Number(it.item_discount_amount || 0);
    return acc + Math.max(0, base - perItemDisc);
  }, 0);

  const tax_percent = opts.tax_percent ?? this.summary?.tax_percent ?? 0;
  const discount_percent = opts.discount_percent ?? this.summary?.discount_percent ?? 0;
  const discount_amount_manual = opts.discount_amount ?? 0; // absolute rupee off (optional)
  const rounding_adjustment = opts.rounding_adjustment ?? this.summary?.rounding_adjustment ?? 0;

  const subtotal = round2(itemNetSum);
  const pctDisc = round2((subtotal * Number(discount_percent || 0)) / 100);
  const discount_amount = round2(pctDisc + Number(discount_amount_manual || 0));

  const taxable = Math.max(0, subtotal - discount_amount);
  const tax_amount = round2((taxable * Number(tax_percent || 0)) / 100);

  const grand_total = round2(taxable + tax_amount + Number(rounding_adjustment || 0));

  this.summary = {
    subtotal,
    tax_percent: Number(tax_percent || 0),
    tax_amount,
    discount_percent: Number(discount_percent || 0),
    discount_amount,
    rounding_adjustment: Number(rounding_adjustment || 0),
    grand_total,
    currency: this.summary?.currency || 'INR',
  };
  this.total_amount = grand_total;

  return this.summary;
};

module.exports = mongoose.model('Billing', billingSchema);
