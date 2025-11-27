// routes/admin.js (excerpt)
const express = require("express");
const authenticateUser = require("../../../middleware/authMiddleware");
const router = express.Router();
router.use(authenticateUser);
const { default: mongoose } = require("mongoose");
const crypto = require("crypto");
const { v4: uuidv4 } = require("uuid");
const { toWords } = require("number-to-words");
const { google } = require("googleapis");
const razorpay = require("../../../utils/razorpay");
const Case = require("../../../models/Roles/Admin/Case");
const Billing = require("../../../models/Roles/Admin/Billing");
const Transaction = require("../../../models/Roles/Admin/Transaction");
const Invoice = require("../../../models/Roles/Admin/Invoice");
const Therapy = require("../../../models/Roles/Admin/Therapy");
const SubTherapy = require("../../../models/Roles/Admin/SubTherapy");
const TherapyTest = require("../../../models/Roles/Admin/TherapyTest");
const { normalizeBill } = require("../../../utils/normalizeBill"); // keep if you like
const credentials = require("../../../utils/hotelbooking-app-1d34f-ed108df66382.json");
const oauth2Client = require("../../../utils/googleAuth");
const {
  sendMeetingScheduledMail,
} = require("../../../utils/Email/sendMeetingScheduledMail");
const checkEmailExists = require("../../../utils/checkEmailExists");
const Role = require("../../../models/Role");
const SubRole = require("../../../models/Roles/Admin/SubRolesPermissions/SubRole");
const Invite = require("../../../models/Roles/Admin/Invite");
const ScheduledMeeting = require("../../../models/Roles/Admin/ScheduledMeeting");
const { sendInviteMail } = require("../../../utils/Email/sendInviteMail");
const CaseSubTherapyAssignment = require("../../../models/Roles/Admin/CaseAssignments/CaseSubTherapyAssignment");
const CaseTestAssignment = require("../../../models/Roles/Admin/CaseAssignments/CaseTestAssignment");
const Therapist = require("../../../models/Roles/Therapist/Therapist");
const Assistant = require("../../../models/Roles/Assistant/Assistant");

// const oauth2Client = require("../../utils/googleAuth"); // Adjust path if needed

const SCOPES = ["https://www.googleapis.com/auth/calendar"];
const googleAuth = new google.auth.GoogleAuth({
  credentials,
  scopes: SCOPES,
});

// ********************************************************************** Helper Variables Start *********************************************
// Near the top of routes/admin.js:
const PID_REGEX = /^PID-\d{2}-[A-Z0-9]{6}$/;
const INR = "INR";
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// ********************************************************************** Helper Variables End *********************************************

// ********************************************************************** Helper Functioons Start *********************************************

const asStr = (id) => String(id);
const isObjId = (v) => mongoose.Types.ObjectId.isValid(v);

// 🔹 Time string validate: "HH:MM" (24-hour)
const isValidTimeStr = (s) =>
  typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

const timeToMinutes = (s) => {
  if (!isValidTimeStr(s)) return null;
  const [h, m] = s.split(":").map(Number);
  return h * 60 + m;
};

// 🔹 Safe date parse
const parseDateOrNull = (v) => {
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
};

// Build a FINAL-invoice snapshot from a Billing doc.
// Works with your current Billing.line_items { description, quantity, rate, amount }.
function buildFinalInvoiceSnapshotFromBill(bill) {
  const line_items = (bill.line_items || []).map((li) => ({
    // Minimal snapshot that still prints great on invoice PDFs
    name: String(li.description || "").trim(),
    description: String(li.description || "").trim(),
    hsn: "9993",
    unit: "session", // default; you can enrich later
    quantity: Number(li.quantity || 0),
    rate: Number(li.rate || 0),
    amount: Number(li.amount || 0),

    // optional pricing fields (default 0)
    item_discount_percent: 0,
    item_discount_amount: 0,
    tax_inclusive: false,
  }));

  const summary = {
    subtotal: Number(bill?.summary?.subtotal || 0),
    tax_percent: Number(bill?.summary?.tax_percent || 0),
    tax_amount: Number(bill?.summary?.tax_amount || 0),
    discount_percent: Number(bill?.summary?.discount_percent || 0),
    discount_amount: Number(bill?.summary?.discount_amount || 0),
    rounding_adjustment: Number(bill?.summary?.rounding_adjustment || 0),
    grand_total: Number(bill?.summary?.grand_total ?? bill?.total_amount ?? 0),
    currency: INR,
  };

  return { line_items, summary };
}

async function recomputeAndUpdateBillPaymentStatus(billingId) {
  const paidTxns = await Transaction.find({
    billingId,
    status: "success",
  }).lean();
  const paidAmount = round2(
    paidTxns.reduce((s, t) => s + Number(t.amount || 0), 0)
  );

  const billing = await Billing.findById(billingId);
  if (!billing) return null;

  const total = Number(billing.total_amount || 0);
  let payment_status = "pending";
  if (paidAmount <= 0) payment_status = "pending";
  else if (paidAmount < total) payment_status = "partial";
  else payment_status = "paid";

  billing.paid_amount = paidAmount;
  billing.payment_status = payment_status;
  await billing.save();
  return await Billing.findById(billingId).lean();
}

function ensureNotOverpaying(billingDoc, amountToPay) {
  const remaining = round2(
    Number(billingDoc.total_amount) - Number(billingDoc.paid_amount || 0)
  );
  if (amountToPay > remaining) {
    throw new Error(
      `Payment amount exceeds remaining due. Remaining: ${remaining}`
    );
  }
}

/* ---------------- helpers: amount in words (Indian system) ---------------- */
function _belowThousand(n) {
  const ones = [
    "",
    "One",
    "Two",
    "Three",
    "Four",
    "Five",
    "Six",
    "Seven",
    "Eight",
    "Nine",
    "Ten",
    "Eleven",
    "Twelve",
    "Thirteen",
    "Fourteen",
    "Fifteen",
    "Sixteen",
    "Seventeen",
    "Eighteen",
    "Nineteen",
  ];
  const tens = [
    "",
    "",
    "Twenty",
    "Thirty",
    "Forty",
    "Fifty",
    "Sixty",
    "Seventy",
    "Eighty",
    "Ninety",
  ];
  let s = "";
  if (n >= 100) {
    s += ones[Math.floor(n / 100)] + " Hundred ";
    n %= 100;
  }
  if (n >= 20) {
    s += tens[Math.floor(n / 10)] + " ";
    n %= 10;
  }
  if (n > 0) s += ones[n] + " ";
  return s.trim();
}
function numberToWordsIN(n) {
  n = Math.round(Number(n) || 0);
  if (n === 0) return "Zero";
  let s = "";
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore) s += _belowThousand(crore) + " Crore ";
  if (lakh) s += _belowThousand(lakh) + " Lakh ";
  if (thousand) s += _belowThousand(thousand) + " Thousand ";
  if (n) s += _belowThousand(n);
  return s.trim();
}
function amountInWordsINR(n) {
  const rupees = Math.floor(Number(n) || 0);
  const paise = Math.round(((Number(n) || 0) - rupees) * 100);
  let out = `${numberToWordsIN(rupees)} Rupees`;
  if (paise) out += ` and ${numberToWordsIN(paise)} Paise`;
  return out + " Only";
}

// Helper: generate unique P.ID like "PID-25-10A3F2"
async function generateUniquePid() {
  for (let i = 0; i < 5; i++) {
    const yy = new Date().getFullYear().toString().slice(-2);
    const rand = crypto.randomBytes(3).toString("hex").toUpperCase(); // 6 hex chars
    const pid = `PID-${yy}-${rand}`;
    const exists = await Case.exists({ p_id: pid });
    if (!exists) return pid;
  }
  throw new Error("Failed to generate unique P.ID");
}

// ----- Helper: build snapshot from client payload (validates ownership/links) -----
async function buildCaseTherapyPlanSnapshot(payload, adminId) {
  if (!Array.isArray(payload) || payload.length === 0) return [];

  // Collect IDs (dedup)
  const therapyIds = new Set();
  const subIds = new Set();
  const testIds = new Set();

  for (const t of payload) {
    if (t?.therapyId && isObjId(t.therapyId))
      therapyIds.add(asStr(t.therapyId));
    if (Array.isArray(t?.subTherapy)) {
      for (const s of t.subTherapy)
        if (s?.subTherapyId && isObjId(s.subTherapyId))
          subIds.add(asStr(s.subTherapyId));
    }
    if (Array.isArray(t?.tests)) {
      for (const x of t.tests)
        if (x?.testId && isObjId(x.testId)) testIds.add(asStr(x.testId));
    }
  }

  // Fetch catalogs in batch (scoped to admin)
  const [therapyDocs, subDocs, testDocs] = await Promise.all([
    Therapy.find({ _id: { $in: [...therapyIds] }, adminId }).lean(),
    SubTherapy.find({ _id: { $in: [...subIds] }, adminId }).lean(),
    TherapyTest.find({ _id: { $in: [...testIds] }, adminId }).lean(),
  ]);

  const tMap = Object.fromEntries(therapyDocs.map((d) => [asStr(d._id), d]));
  const sMap = Object.fromEntries(subDocs.map((d) => [asStr(d._id), d]));
  const ttMap = Object.fromEntries(testDocs.map((d) => [asStr(d._id), d]));

  // Validate therapy ids
  for (const t of payload) {
    if (!t?.therapyId || !tMap[asStr(t.therapyId)]) {
      throw new Error(
        `Therapy not found or not owned: ${t?.therapyId || "(missing)"}`
      );
    }
  }

  // Build snapshot
  const out = [];
  for (const t of payload) {
    const tDoc = tMap[asStr(t.therapyId)];

    // Sub-therapies snapshot
    const subSnap = [];
    if (Array.isArray(t.subTherapy)) {
      for (const s of t.subTherapy) {
        const sDoc = sMap[asStr(s.subTherapyId)];
        if (!sDoc)
          throw new Error(`SubTherapy not found for id: ${s?.subTherapyId}`);
        if (asStr(sDoc.therapyId) !== asStr(tDoc._id)) {
          throw new Error(
            `SubTherapy ${sDoc._id} does not belong to Therapy ${tDoc._id}`
          );
        }
        subSnap.push({
          subTherapyId: sDoc._id,
          name: sDoc.name,
          duration_mins: sDoc.duration_mins ?? undefined,
          price_per_session: Number(sDoc.price_per_session || 0),
          price_per_package: Number(sDoc.price_per_package || 0),
          default_sessions_per_package: Number(
            sDoc.default_sessions_per_package || 1
          ),
          flags: {
            pricePerSession: !!s.pricePerSession,
            pricePerPackage: !!s.pricePerPackage,
          },
        });
      }
    }

    // Tests snapshot (optional)
    const testsEnabled = !!t.therapyTestsEnabled;
    const testsSnap = [];
    if (testsEnabled && Array.isArray(t.tests)) {
      for (const x of t.tests) {
        const td = ttMap[asStr(x.testId)];
        if (!td) throw new Error(`Test not found for id: ${x?.testId}`);
        if (asStr(td.therapyId) !== asStr(tDoc._id)) {
          throw new Error(
            `Test ${td._id} does not belong to Therapy ${tDoc._id}`
          );
        }
        testsSnap.push({
          testId: td._id,
          name: td.name,
          duration_mins: td.duration_mins ?? undefined,
          price_per_test: Number(td.price_per_test),
        });
      }
    }

    out.push({
      therapyId: tDoc._id,
      therapy_name: tDoc.name,
      subTherapy: subSnap,
      therapyTestsEnabled: testsEnabled,
      tests: testsSnap,
      // snapshot_at: will default; per-block timestamps will be added by schema
    });
  }

  return out;
}

const sanitize = (s) => (typeof s === "string" ? s.trim() : s);
const toPosInt = (n, def) => {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : def;
};
const toNonNegNum = (n, def = 0) => {
  const v = Number(n);
  return Number.isFinite(v) && v >= 0 ? v : def;
};
const dupKeyMsg = (err, fallback = "Duplicate key") =>
  err?.code === 11000
    ? "Already exists for this admin (unique name constraint)."
    : err?.message || fallback;

const rxFromQ = (q) => {
  if (!q) return null;
  return new RegExp(String(q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
};

/* --------------------------- pagination & filtering -------------------------- */
function paginate(req) {
  const page = toPosInt(req.query.page, 1);
  const limit = Math.min(toPosInt(req.query.limit, 20), 100);
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

// ********************************************************************** Helper Functioons End *********************************************

// ✅ NEW: Verify P.ID availability (global)
router.get("/cases/verify-pid", async (req, res) => {
  try {
    const raw = String(req.query.p_id || "")
      .trim()
      .toUpperCase();
    if (!raw)
      return res
        .status(400)
        .json({ available: false, message: "p_id is required" });

    if (!PID_REGEX.test(raw)) {
      return res.status(400).json({
        available: false,
        message: "Invalid format. Expected: PID-YY-XXXXXX (6 letters/digits)",
      });
    }

    const exists = await Case.exists({ p_id: raw });
    if (exists)
      return res.json({ available: false, message: "P.ID already in use" });

    return res.json({ available: true, message: "P.ID available" });
  } catch (err) {
    return res
      .status(500)
      .json({ available: false, message: err.message || "Server error" });
  }
});

// NEW: Get (or 404) the single bill for a case
router.get("/cases/:caseId/bill", async (req, res) => {
  try {
    const bill = await Billing.findOne({
      adminId: req.user.id,
      caseId: req.params.caseId,
    })
      .populate("caseId")
      .lean();
    if (!bill)
      return res.status(404).json({ message: "No bill for this case" });
    return res.json(bill);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// NEW: Create or replace the bill for a case (idempotent)
// - If payments exist, you cannot reduce total below paid amount.
router.put("/cases/:caseId/bill", async (req, res) => {
  try {
    const adminId = req.user.id;
    const caseId = req.params.caseId;
    const {
      bill_date,
      due_date = null,
      items = [],
      summary = {},
      notes = "",
    } = req.body || {};

    if (!bill_date)
      return res.status(400).json({ message: "bill_date is required" });
    if (!Array.isArray(items) || items.length === 0)
      return res
        .status(400)
        .json({ message: "At least one line item is required" });

    const parsedBillDate = new Date(bill_date);
    const parsedDueDate = due_date ? new Date(due_date) : null;
    if (parsedDueDate && parsedDueDate < parsedBillDate) {
      return res
        .status(400)
        .json({ message: "due_date cannot be before bill_date" });
    }

    const line_items = items.map((i) => {
      const description = String(i.description || "").trim();
      const quantity = Number(i.quantity) || 0;
      const rate = Number(i.rate) || 0;
      const amount = round2(quantity * rate);
      if (!description || quantity <= 0 || rate < 0) {
        throw new Error(
          "Each item needs a description, quantity > 0, and a non-negative rate"
        );
      }
      return { description, quantity, rate, amount };
    });

    const subtotal = round2(line_items.reduce((s, li) => s + li.amount, 0));
    const tax_percent = Number(summary.tax_percent) || 0;
    const discount_percent = Number(summary.discount_percent) || 0;
    const tax_amount = round2((subtotal * tax_percent) / 100);
    const discount_amount = round2((subtotal * discount_percent) / 100);
    const grand_total = round2(
      Math.max(0, subtotal + tax_amount - discount_amount)
    );

    // Upsert logic with guard against lowering below paid
    const existing = await Billing.findOne({ adminId, caseId });

    if (existing) {
      // cannot reduce total below already paid
      const paid = Number(existing.paid_amount || 0);
      if (grand_total < paid) {
        return res.status(400).json({
          message: `New total (${grand_total}) cannot be less than already paid (${paid}).`,
        });
      }

      existing.bill_date = parsedBillDate;
      existing.due_date = parsedDueDate;
      existing.line_items = line_items;
      existing.summary = {
        subtotal,
        tax_percent,
        tax_amount,
        discount_percent,
        discount_amount,
        grand_total,
      };
      existing.total_amount = grand_total;
      existing.notes = notes;

      await existing.save();
      return res.status(200).json({ bill_id: existing._id, updated: true });
    }

    // create new
    const bill = await Billing.create({
      adminId,
      caseId,
      bill_date: parsedBillDate,
      due_date: parsedDueDate,
      line_items,
      summary: {
        subtotal,
        tax_percent,
        tax_amount,
        discount_percent,
        discount_amount,
        grand_total,
      },
      total_amount: grand_total,
      notes,
      payment_status: "pending",
      paid_amount: 0,
    });

    return res.status(201).json({ bill_id: bill._id, created: true });
  } catch (err) {
    console.error("Put bill error:", err);
    const msg = err?.message || "Failed to create/update bill";
    return res.status(400).json({ message: msg });
  }
});

// Keep older GETs if you like
router.get("/view-bills", async (req, res) => {
  try {
    const raws = await Billing.find({ adminId: req.user.id })
      .populate("caseId adminId")
      .lean();
    const bills = raws.map(normalizeBill);
    res.json(bills);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/view-bill/:id", async (req, res) => {
  try {
    const raw = await Billing.findById(req.params.id)
      .populate("caseId adminId")
      .lean();
    if (!raw) return res.status(404).json({ message: "Bill not found" });
    const bill = normalizeBill(raw);
    res.json(bill);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 🔒 (BREAKING-CHANGE) Harden your old POST /bills to prevent duplicates
router.post("/bills", async (req, res) => {
  const { case_id } = req.body || {};
  if (!case_id) return res.status(400).json({ message: "case_id is required" });
  const existing = await Billing.findOne({
    adminId: req.user.id,
    caseId: case_id,
  });
  if (existing) {
    return res.status(409).json({
      message:
        "A bill already exists for this case. Use PUT /cases/:caseId/bill to update.",
      bill_id: existing._id,
    });
  }
  return res
    .status(400)
    .json({
      message: "Use PUT /cases/:caseId/bill to create the single bill.",
    });
});

// ===============================
// PAYMENTS
// ===============================

// POST /bills/:billId/payments/offline  (REPLACE)
router.post("/bills/:billId/payments/offline", async (req, res) => {
  try {
    const {
      amount,
      provider,
      notes,
      instrument = "cash",
      reference_no,
      received_by,
    } = req.body || {};
    const billId = req.params.billId;

    if (!(Number(amount) > 0))
      return res.status(400).json({ error: "amount must be > 0" });

    const billing = await Billing.findById(billId);
    if (!billing)
      return res.status(404).json({ error: "Billing record not found" });

    // refresh + guard overpay
    const freshBefore = await recomputeAndUpdateBillPaymentStatus(billing._id);
    ensureNotOverpaying(freshBefore, Number(amount));

    // create txn (uses updated Transaction model)
    const txn = await Transaction.create({
      billingId: billing._id,
      caseId: billing.caseId,
      adminId: req.user.id,
      amount: Number(amount),
      currency: "INR",
      paymentMode: "offline",
      provider: provider || "Cash",
      status: "success",
      notes,
      offline_ref: {
        instrument, // 'cash' | 'upi' | 'card' | ...
        reference_no: reference_no || undefined,
        received_by: received_by || undefined,
      },
    });

    // update bill amounts/status
    const freshAfter = await recomputeAndUpdateBillPaymentStatus(billing._id);

    // issue RECEIPT invoice (updated fields)
    const receipt = await Invoice.create({
      billId: billing._id,
      caseId: billing.caseId,
      transactionId: txn._id,
      adminId: req.user.id,
      // keep legacy services so existing PDFs/UI still work
      services: (billing.line_items || []).map((li) => ({
        name: li.description,
        cost: li.amount,
      })),
      // new fields
      kind: "receipt",
      currency: "INR",
      receipt_amount: Number(amount),
      totalAmount: Number(amount), // mirrors receipt_amount
      notes,
      invoiceNumber: `INV-${uuidv4()}`,
      status: "paid",
    });

    // back-link on transaction
    await Transaction.findByIdAndUpdate(txn._id, {
      receipt_invoice_id: receipt._id,
    });

    // auto-create FINAL invoice if fully paid
    let finalInvoice = null;
    if (freshAfter.payment_status === "paid" && !freshAfter.final_invoice_id) {
      const { line_items, summary } =
        buildFinalInvoiceSnapshotFromBill(billing);
      finalInvoice = await Invoice.create({
        billId: billing._id,
        caseId: billing.caseId,
        transactionId: null,
        adminId: req.user.id,
        // legacy services for back-compat
        services: (billing.line_items || []).map((li) => ({
          name: li.description,
          cost: li.amount,
        })),
        // new canonical snapshots
        line_items,
        summary,
        currency: "INR",
        totalAmount: summary.grand_total, // will be validated
        notes: billing.notes,
        invoiceNumber: `INV-FINAL-${uuidv4()}`,
        kind: "final",
        status: "paid",
      });
      await Billing.findByIdAndUpdate(billing._id, {
        final_invoice_id: finalInvoice._id,
      });
    }

    return res.status(201).json({
      transaction: txn,
      receipt,
      finalInvoice,
      billing: await Billing.findById(billing._id).lean(),
    });
  } catch (err) {
    console.error("offline payment error:", err);
    return res
      .status(400)
      .json({ error: err.message || "Failed to record payment" });
  }
});

// Razorpay initiate
router.post("/bills/:billId/payments/online/initiate", async (req, res) => {
  try {
    const { amount } = req.body || {};
    if (!amount) return res.status(400).json({ error: "amount is required" });

    const billing = await Billing.findById(req.params.billId);
    if (!billing) return res.status(404).json({ error: "Billing not found" });

    // recompute to prevent overpay at initiate-time too
    await recomputeAndUpdateBillPaymentStatus(billing._id);
    const remaining = round2(
      Number(billing.total_amount) - Number(billing.paid_amount || 0)
    );
    if (amount > remaining) {
      return res
        .status(400)
        .json({ error: `Amount exceeds remaining due (${remaining})` });
    }

    const order = await razorpay.orders.create({
      amount: Math.round(Number(amount) * 100),
      currency: "INR",
      receipt: `rcpt_${billing._id}`,
    });

    res.json({
      orderId: order.id,
      currency: order.currency,
      amount: order.amount,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /bills/:billId/payments/online/verify  (REPLACE)
router.post("/bills/:billId/payments/online/verify", async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      amount,
      provider,
      notes,
    } = req.body || {};

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ error: "Missing Razorpay fields" });
    }
    if (!(Number(amount) > 0))
      return res.status(400).json({ error: "amount must be > 0" });

    const billId = req.params.billId;
    const billing = await Billing.findById(billId);
    if (!billing) return res.status(404).json({ error: "Billing not found" });

    const generated_signature = crypto
      .createHmac("sha256", process.env.RAZORPAY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");
    if (generated_signature !== razorpay_signature) {
      return res.status(400).json({ error: "Invalid payment signature" });
    }

    // refresh + guard overpay
    const freshBefore = await recomputeAndUpdateBillPaymentStatus(billing._id);
    ensureNotOverpaying(freshBefore, Number(amount));

    // create txn
    const txn = await Transaction.create({
      billingId: billing._id,
      caseId: billing.caseId,
      adminId: req.user.id,
      amount: Number(amount),
      currency: "INR",
      paymentMode: "online",
      provider: provider || "razorpay",
      transactionId: razorpay_payment_id,
      responseData: {
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
      },
      status: "success",
      notes,
      captured_at: new Date(),
    });

    // update bill after payment
    const freshAfter = await recomputeAndUpdateBillPaymentStatus(billing._id);

    // issue receipt
    const receipt = await Invoice.create({
      billId: billing._id,
      caseId: billing.caseId,
      transactionId: txn._id,
      adminId: req.user.id,
      services: (billing.line_items || []).map((li) => ({
        name: li.description,
        cost: li.amount,
      })),
      kind: "receipt",
      currency: "INR",
      receipt_amount: Number(amount),
      totalAmount: Number(amount),
      notes,
      invoiceNumber: `INV-${uuidv4()}`,
      status: "paid",
    });

    await Transaction.findByIdAndUpdate(txn._id, {
      receipt_invoice_id: receipt._id,
    });

    // final invoice if now fully paid
    let finalInvoice = null;
    if (freshAfter.payment_status === "paid" && !freshAfter.final_invoice_id) {
      const { line_items, summary } =
        buildFinalInvoiceSnapshotFromBill(billing);
      finalInvoice = await Invoice.create({
        billId: billing._id,
        caseId: billing.caseId,
        transactionId: null,
        adminId: req.user.id,
        services: (billing.line_items || []).map((li) => ({
          name: li.description,
          cost: li.amount,
        })),
        line_items,
        summary,
        currency: "INR",
        totalAmount: summary.grand_total,
        notes: billing.notes,
        invoiceNumber: `INV-FINAL-${uuidv4()}`,
        kind: "final",
        status: "paid",
      });
      await Billing.findByIdAndUpdate(billing._id, {
        final_invoice_id: finalInvoice._id,
      });
    }

    return res.status(201).json({
      success: true,
      transaction: txn,
      receipt,
      finalInvoice,
      billing: await Billing.findById(billing._id).lean(),
    });
  } catch (err) {
    console.error("online verify error:", err);
    return res
      .status(400)
      .json({ error: err.message || "Payment verification failed" });
  }
});

// ===============================
// INVOICES (Receipts & Final)
// ===============================

/* ---------- EXISTING: by-transaction (fixed) ---------- */

router.get("/invoice/by-transaction/:transactionId", async (req, res) => {
  try {
    const { transactionId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(transactionId)) {
      return res.status(400).json({ error: "Invalid transaction ID" });
    }

    const txn = await Transaction.findById(transactionId).lean();
    if (!txn) return res.status(404).json({ error: "Transaction not found" });

    const [receipt, billing, patient] = await Promise.all([
      Invoice.findOne({ transactionId, kind: "receipt" }).lean(),
      Billing.findById(txn.billingId).lean(),
      Case.findById(txn.caseId).lean(),
    ]);

    if (!receipt || !billing || !patient) {
      return res.status(404).json({ error: "Invoice data not found" });
    }

    res.status(200).json({
      clinic: {
        name: "INDIA THERAPY CENTRE",
        address: "JAGJIWAN NAGAR, NEAR CENTRAL HOSPITAL, DHANBAD",
        gstin: "20CVFPA0387L1ZU",
        stateName: "Jharkhand",
        stateCode: "20",
        email: "indiatherapycentre@gmail.com",
      },
      invoice: {
        number: receipt.invoiceNumber,
        date: new Date(receipt.createdAt).toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
        kind: receipt.kind, // 'receipt'
        status: receipt.status,
        notes: receipt.notes || null,
        totalAmount: receipt.totalAmount, // = receipt.receipt_amount
        amountInWords: amountInWordsINR(receipt.totalAmount),
        services: (receipt.services || []).map((s) => ({
          name: s.name,
          cost: s.cost,
          hsn: "9993",
          gstRate: 0,
        })),
      },
      transaction: {
        paymentMode: txn.paymentMode,
        provider: txn.provider || "N/A",
        amount: txn.amount,
        internalTransactionId: txn.transactionId || txn._id.toString(),
        status: txn.status,
      },
      billing: {
        paymentStatus: billing.payment_status,
        services: (billing.line_items || []).map((li) => ({
          name: li.description,
          cost: li.amount,
        })),
        notes: billing.notes || null,
      },
      patient: {
        name: patient.patient_name,
        phone: patient.patient_phone || "N/A",
        caseType: patient.case_type,
        caseId: patient._id.toString(),
        p_id: patient.p_id || undefined,
        placeOfSupply: "Jharkhand",
        stateName: "Jharkhand",
        stateCode: "20",
      },
      bank: {
        accountHolder: "INDIA THERAPY CENTRE",
        bankName: "BANK OF BARODA",
        accountNumber: "94950200001445",
        branch: "SARAIDHELA",
        ifsc: "BARB0DBDBAD",
      },
      declaration:
        "We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.",
      jurisdiction: "DHANBAD",
      signature: "for INDIA THERAPY CENTRE",
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get("/invoice/by-case/:caseId", async (req, res) => {
  try {
    const { caseId } = req.params;
    const { billingId } = req.query;

    if (!mongoose.Types.ObjectId.isValid(caseId)) {
      return res.status(400).json({ error: "Invalid case ID" });
    }

    const patient = await Case.findById(caseId).lean();
    if (!patient) return res.status(404).json({ error: "Case not found" });

    let billing = null;
    if (billingId && mongoose.Types.ObjectId.isValid(billingId)) {
      billing = await Billing.findOne({ _id: billingId, caseId }).lean();
    }
    if (!billing) {
      // Pick the most recently updated billing for the case
      billing = await Billing.findOne({ caseId })
        .sort({ updatedAt: -1, createdAt: -1 })
        .lean();
    }
    if (!billing)
      return res.status(404).json({ error: "No billing found for case" });

    // Totals (prefer billing.summary.grand_total)
    const li = Array.isArray(billing.line_items) ? billing.line_items : [];
    const subtotal = li.reduce((s, it) => s + (Number(it.amount) || 0), 0);
    let overall = Number(
      billing?.summary?.grand_total ?? billing?.total_amount ?? subtotal
    );

    // Paid to date (prefer field, else sum successful txns for this billing)
    let paid = Number(billing?.paid_amount || 0);
    if (!paid) {
      const txns = await Transaction.find({
        billingId: billing._id,
        status: "success",
      }).lean();
      paid = txns.reduce((s, t) => s + (Number(t.amount) || 0), 0);
    }
    const due = Math.max(0, overall - paid);

    // Try to locate an existing receipt for the latest success txn
    const latestTxn = await Transaction.findOne({
      billingId: billing._id,
      status: "success",
    })
      .sort({ createdAt: -1 })
      .lean();

    let receipt = null;
    if (latestTxn) {
      receipt = await Invoice.findOne({
        transactionId: latestTxn._id,
        kind: "receipt",
      }).lean();
    }

    // Compose invoice meta (existing or synthesized)
    const invoiceNumber =
      receipt?.invoiceNumber ||
      `ITC-${String(billing._id).slice(-6).toUpperCase()}`;
    const invoiceDate = new Date(receipt?.createdAt || Date.now());
    const invoiceServices =
      receipt?.services && receipt.services.length
        ? receipt.services.map((s) => ({
            name: s.name,
            cost: s.cost,
            hsn: "9993",
            gstRate: 0,
          }))
        : li.map((s) => ({
            name: s.description,
            cost: Number(s.amount || 0),
            hsn: "9993",
            gstRate: 0,
          }));

    return res.status(200).json({
      clinic: {
        name: "INDIA THERAPY CENTRE",
        address: "JAGJIWAN NAGAR, NEAR CENTRAL HOSPITAL, DHANBAD",
        gstin: "20CVFPA0387L1ZU",
        stateName: "Jharkhand",
        stateCode: "20",
        email: "indiatherapycentre@gmail.com",
      },
      invoice: {
        number: invoiceNumber,
        date: invoiceDate.toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
        kind: "receipt",
        status: latestTxn?.status || (paid > 0 ? "success" : "pending"),
        notes: billing?.notes || null,
        totalAmount: overall, // overall (grand total)
        amountInWords: amountInWordsINR(overall), // words for overall
        services: invoiceServices,
      },
      // Provide the live financial snapshot the PDF will show prominently
      billing: {
        billingId: billing._id.toString(),
        overallTotal: overall,
        paidTotal: paid,
        dueTotal: due,
      },
      transaction: latestTxn
        ? {
            paymentMode: latestTxn.paymentMode,
            provider: latestTxn.provider || "N/A",
            amount: latestTxn.amount,
            internalTransactionId:
              latestTxn.transactionId || latestTxn._id.toString(),
            status: latestTxn.status,
          }
        : null,
      patient: {
        name: patient.patient_name,
        phone: patient.patient_phone || "N/A",
        caseType: patient.case_type,
        caseId: patient._id.toString(),
        p_id: patient.p_id || undefined,
        placeOfSupply: "Jharkhand",
        stateName: "Jharkhand",
        stateCode: "20",
      },
      bank: {
        accountHolder: "INDIA THERAPY CENTRE",
        bankName: "BANK OF BARODA",
        accountNumber: "94950200001445",
        branch: "SARAIDHELA",
        ifsc: "BARB0DBDBAD",
      },
      declaration:
        "We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.",
      jurisdiction: "DHANBAD",
      signature: "for INDIA THERAPY CENTRE",
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// NEW: final invoice by bill (once fully paid)
router.get("/invoice/final/by-bill/:billId", async (req, res) => {
  try {
    const bill = await Billing.findById(req.params.billId).lean();
    if (!bill) return res.status(404).json({ error: "Bill not found" });
    if (bill.payment_status !== "paid") {
      return res.status(400).json({ error: "Bill not fully paid yet" });
    }
    const invoice = await Invoice.findOne({
      billId: bill._id,
      kind: "final",
    }).lean();
    if (!invoice)
      return res
        .status(404)
        .json({
          error: "Final invoice not generated (should have been auto-created)",
        });
    return res.json(invoice);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// ********************** End ***************************

// GET /api/admin/dashboard
router.get("/dashboard", async (req, res) => {
  try {
    const adminId = req.user.id;

    // Total Cases
    const totalCases = await Case.countDocuments({ adminId });

    // Total Bills
    const totalBills = await Billing.countDocuments({ adminId });

    // Total Transactions & Revenue
    const transactions = await Transaction.find({ adminId, status: "success" });
    const totalRevenue = transactions.reduce((sum, t) => sum + t.amount, 0);

    // Pending vs Paid Bills
    const pendingBills = await Billing.countDocuments({
      adminId,
      payment_status: "pending",
    });
    const partialBills = await Billing.countDocuments({
      adminId,
      payment_status: "partial",
    });
    const paidBills = await Billing.countDocuments({
      adminId,
      payment_status: "paid",
    });

    // Recent Transactions (last 5)
    const recentTransactions = await Transaction.find({ adminId })
      .populate("billingId", "bill_date total_amount")
      .populate("caseId", "p_id patient_name")
      .sort({ createdAt: -1 })
      .limit(5);

    // Revenue per month (last 6 months)
    const revenueStats = await Transaction.aggregate([
      {
        $match: {
          adminId: new mongoose.Types.ObjectId(adminId),
          status: "success",
        },
      },
      {
        $group: {
          _id: {
            month: { $month: "$createdAt" },
            year: { $year: "$createdAt" },
          },
          total: { $sum: "$amount" },
        },
      },
      { $sort: { "_id.year": -1, "_id.month": -1 } },
      { $limit: 6 },
    ]);

    res.status(200).json({
      totalCases,
      totalBills,
      totalRevenue,
      bills: {
        pending: pendingBills,
        partial: partialBills,
        paid: paidBills,
      },
      recentTransactions,
      revenueStats,
    });
  } catch (err) {
    console.error("Dashboard error:", err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/meet/generate

router.post("/generateGoogleMeet", async (req, res) => {
  try {
    const { title, description, startTime, endTime } = req.body;

    if (!startTime || !endTime) {
      return res.status(400).json({
        success: false,
        message: "Start time and End time are required",
      });
    }

    const calendar = google.calendar({ version: "v3", auth: oauth2Client });

    const event = {
      summary: title || "New Meeting",
      description: description || "Google Meet meeting",
      start: {
        dateTime: new Date(startTime).toISOString(),
        timeZone: "Asia/Kolkata",
      },
      end: {
        dateTime: new Date(endTime).toISOString(),
        timeZone: "Asia/Kolkata",
      },
      conferenceData: {
        createRequest: {
          requestId: Date.now().toString(),
          conferenceSolutionKey: { type: "hangoutsMeet" },
        },
      },
    };

    const response = await calendar.events.insert({
      calendarId: "primary",
      resource: event,
      conferenceDataVersion: 1,
    });

    return res.json({
      success: true,
      meetLink: response.data?.hangoutLink,
      eventId: response.data?.id,
    });
  } catch (err) {
    console.error("Google Meet API Error:", err);
    res.status(500).json({
      success: false,
      message: "Failed to generate Meet",
      error: err,
    });
  }
});

router.get("/modules/access", async (req, res) => {
  try {
    const { role, subrole } = req.user; // 🔑 populated by auth middleware

    if (!subrole) {
      const foundRole = await Role.findOne({ name: role });
      if (!foundRole) {
        return res.status(404).json({ error: "Role not found" });
      }

      // 3️⃣ Send response and stop execution
      return res.status(200).json({
        role,
        modules: foundRole.permissions,
      });
    }

    // 1️⃣ Find subrole in DB
    const foundSubrole = await SubRole.findOne({ name: subrole });
    if (!foundSubrole) {
      return res.status(404).json({ error: "Subrole not found" });
    }

    // 2️⃣ Get only subrole permissions
    const subrolePermissions = foundSubrole.permissions || [];

    // 3️⃣ Send response
    res.status(200).json({
      role,
      subrole,
      modules: subrolePermissions,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* 
------------------------------------
1. Create Case
------------------------------------
*/

// 🔎 Search cases by q: matches P.ID, name, primary/alt phone
router.get("/search-cases", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    const filter = { adminId: req.user.id };

    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [
        { p_id: rx },
        { patient_name: rx },
        { patient_phone: rx },
        { patient_phone_alt: rx },
      ];
    }

    const results = await Case.find(filter)
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.status(200).json(results);
  } catch (err) {
    console.error("search-cases error:", err);
    res.status(500).json({ error: err.message });
  }
});

// **************** jklm *************

// ---- GET /view-case/:id (used by frontend) ----
router.get("/view-case/:id", async (req, res) => {
  try {
    const adminId = req.user.id;
    const { id } = req.params;
    if (!isObjId(id)) return res.status(400).json({ error: "Invalid case id" });

    const doc = await Case.findOne({ _id: id, adminId }).lean();
    if (!doc) return res.status(404).json({ error: "Case not found" });
    return res.json(doc);
  } catch (err) {
    console.error("view-case error:", err);
    return res.status(500).json({ error: "Failed to fetch case" });
  }
});

// ---- POST /create-cases ----
router.post("/create-cases", async (req, res) => {
  const adminId = req.user.id;

  try {
    const {
      patient_name,
      patient_phone,
      patient_phone_alt,
      gender,
      dob,
      age,
      joining_date,
      grant_app_access,
      address,
      case_type,
      description,
      therapies = [],
      conditions = [],
      other_details = {},

      // Accept plan in either key
      therapy_plan: therapyPlanInputA,
      therapyPlan: therapyPlanInputB,

      // ✅ NEW: optional, from frontend
      p_id: pIdFromClient,
    } = req.body || {};

    // Basic validation
    if (!patient_name || !patient_phone || !dob || !joining_date) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    const parsedDOB = new Date(dob);
    const parsedJoin = new Date(joining_date);
    if (isNaN(parsedDOB.getTime()) || isNaN(parsedJoin.getTime())) {
      return res
        .status(400)
        .json({ error: "Invalid date(s) for dob/joining_date" });
    }
    if (parsedJoin < parsedDOB) {
      return res
        .status(400)
        .json({ error: "joining_date cannot be before dob" });
    }

    // Snapshot (if client sent plan)
    const therapyPlanInput = Array.isArray(therapyPlanInputA)
      ? therapyPlanInputA
      : Array.isArray(therapyPlanInputB)
      ? therapyPlanInputB
      : [];

    let therapy_plan = [];
    if (therapyPlanInput.length) {
      therapy_plan = await buildCaseTherapyPlanSnapshot(
        therapyPlanInput,
        adminId
      );
    }

    const selected_therapies = [
      ...new Set(therapy_plan.map((t) => t.therapyId)),
    ];

    // ✅ NEW: Choose p_id (client-supplied or auto-generate)
    let p_id;
    if (pIdFromClient && String(pIdFromClient).trim()) {
      const candidate = String(pIdFromClient).trim().toUpperCase();
      if (!PID_REGEX.test(candidate)) {
        return res
          .status(400)
          .json({ error: "Invalid p_id format. Expected PID-YY-XXXXXX" });
      }
      const exists = await Case.exists({ p_id: candidate });
      if (exists) return res.status(409).json({ error: "p_id already exists" });
      p_id = candidate;
    } else {
      p_id = await generateUniquePid();
    }

    const caseData = {
      adminId,
      p_id,
      patient_name,
      patient_phone,
      patient_phone_alt,
      gender,
      dob: parsedDOB,
      age,
      joining_date: parsedJoin,
      grant_app_access: !!grant_app_access,
      address,
      case_type,
      description,
      therapies,
      conditions,
      other_details,
      created_by: req.user._id,
      selected_therapies,
      therapy_plan,
    };

    const createdCase = await Case.create(caseData);
    return res.status(201).json(createdCase);
  } catch (err) {
    console.error("create-cases error:", err);
    return res
      .status(400)
      .json({ error: err.message || "Failed to create case" });
  }
});

// ---- PATCH /update-case/:id ----
router.patch("/update-case/:id", async (req, res) => {
  const adminId = req.user.id;
  const { id } = req.params;

  if (!isObjId(id)) return res.status(400).json({ error: "Invalid case id" });

  try {
    const {
      patient_name,
      patient_phone,
      patient_phone_alt,
      gender,
      dob,
      age,
      joining_date,
      grant_app_access,
      address,
      case_type, // optional
      description,
      therapies = [],
      conditions = [],
      other_details = {},

      // Accept plan in either key
      therapy_plan: therapyPlanInputA,
      therapyPlan: therapyPlanInputB,
    } = req.body || {};

    const caseDoc = await Case.findOne({ _id: id, adminId });
    if (!caseDoc) return res.status(404).json({ error: "Case not found" });

    // Basic validations if fields present
    if (dob) {
      const d = new Date(dob);
      if (isNaN(d.getTime()))
        return res.status(400).json({ error: "Invalid dob" });
      caseDoc.dob = d;
    }
    if (joining_date) {
      const j = new Date(joining_date);
      if (isNaN(j.getTime()))
        return res.status(400).json({ error: "Invalid joining_date" });
      if (caseDoc.dob && j < caseDoc.dob)
        return res
          .status(400)
          .json({ error: "joining_date cannot be before dob" });
      caseDoc.joining_date = j;
    }

    // Apply primitives if provided
    if (patient_name !== undefined) caseDoc.patient_name = patient_name;
    if (patient_phone !== undefined) caseDoc.patient_phone = patient_phone;
    if (patient_phone_alt !== undefined)
      caseDoc.patient_phone_alt = patient_phone_alt;
    if (gender !== undefined) caseDoc.gender = gender;
    if (age !== undefined) caseDoc.age = age;
    if (grant_app_access !== undefined)
      caseDoc.grant_app_access = !!grant_app_access;
    if (address !== undefined) caseDoc.address = address;
    if (case_type !== undefined) caseDoc.case_type = case_type;
    if (description !== undefined) caseDoc.description = description;
    if (therapies !== undefined) caseDoc.therapies = therapies;
    if (conditions !== undefined) caseDoc.conditions = conditions;
    if (other_details !== undefined) caseDoc.other_details = other_details;

    // Snapshot update (if client sent plan)
    const therapyPlanInput = Array.isArray(therapyPlanInputA)
      ? therapyPlanInputA
      : Array.isArray(therapyPlanInputB)
      ? therapyPlanInputB
      : null;

    if (Array.isArray(therapyPlanInput)) {
      const therapy_plan = await buildCaseTherapyPlanSnapshot(
        therapyPlanInput,
        adminId
      );
      caseDoc.therapy_plan = therapy_plan;
      caseDoc.selected_therapies = [
        ...new Set(therapy_plan.map((t) => t.therapyId)),
      ];
      caseDoc.markModified("therapy_plan"); // ensure subdoc timestamps update
    }

    const saved = await caseDoc.save();
    return res.json(saved);
  } catch (err) {
    console.error("update-case error:", err);
    return res
      .status(400)
      .json({ error: err.message || "Failed to update case" });
  }
});

// ***************** jklm end ***************

router.get("/view-cases", async (req, res) => {
  try {
    const cases = await Case.find().sort({ createdAt: -1 }); // newest first
    res.status(200).json(cases);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Offline Payment
router.post("/offline-payment", async (req, res) => {
  try {
    const { billingId, amount, payment_mode, provider, notes } = req.body;
    const adminId = req.user.id;

    const billing = await Billing.findById(billingId);
    if (!billing)
      return res.status(404).json({ error: "Billing record not found" });

    // Create transaction
    const transaction = await Transaction.create({
      billingId,
      caseId: billing.caseId,
      adminId,
      amount,
      paymentMode: payment_mode,
      provider,
      status: "success",
      notes,
    });

    // Update billing payment status
    const updatedTotal = billing.total_amount;
    const paidTransactions = await Transaction.find({
      billingId,
      status: "success",
    });
    const paidAmount = paidTransactions.reduce((sum, t) => sum + t.amount, 0);

    const payment_status =
      paidAmount === updatedTotal
        ? "paid"
        : paidAmount > 0
        ? "partial"
        : "pending";

    billing.payment_status = payment_status;
    await billing.save();

    // Generate invoice
    const invoice = await Invoice.create({
      caseId: billing.caseId,
      transactionId: transaction._id,
      adminId,
      services: (billing.line_items || []).map((li) => ({
        name: li.description,
        cost: li.amount,
      })),
      totalAmount: amount,
      notes,
      invoiceNumber: `INV-${uuidv4()}`,
    });

    res.status(201).json({ transaction, invoice, billing });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/online-payment/initiate", async (req, res) => {
  try {
    const { billingId, amount } = req.body;
    const billing = await Billing.findById(billingId);
    if (!billing) return res.status(404).json({ error: "Billing not found" });

    const options = {
      amount: amount * 100, // amount in paisa
      currency: "INR",
      receipt: `rcpt_${billingId}`,
    };

    const order = await razorpay.orders.create(options);

    res.status(200).json({
      orderId: order.id,
      currency: order.currency,
      amount: order.amount,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/online-payment/verify", async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      billingId,
      amount,
      provider,
      notes,
    } = req.body;

    const generated_signature = crypto
      .createHmac("sha256", process.env.RAZORPAY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    if (generated_signature !== razorpay_signature) {
      return res.status(400).json({ error: "Invalid payment signature" });
    }

    const billing = await Billing.findById(billingId);
    if (!billing) return res.status(404).json({ error: "Billing not found" });

    const transaction = await Transaction.create({
      billingId,
      caseId: billing.caseId,
      adminId: req.user.id,
      amount,
      paymentMode: "online",
      provider,
      transactionId: razorpay_payment_id,
      responseData: {
        razorpay_order_id,
        razorpay_payment_id,
        razorpay_signature,
      },
      status: "success",
      notes,
    });

    // Update billing payment status
    const paidTransactions = await Transaction.find({
      billingId,
      status: "success",
    });
    const paidAmount = paidTransactions.reduce((sum, t) => sum + t.amount, 0);

    billing.payment_status =
      paidAmount === billing.total_amount
        ? "paid"
        : paidAmount > 0
        ? "partial"
        : "pending";
    await billing.save();

    // Create invoice
    const invoice = await Invoice.create({
      caseId: billing.caseId,
      transactionId: transaction._id,
      adminId: req.user.id,
      services: (billing.line_items || []).map((li) => ({
        name: li.description,
        cost: li.amount,
      })),
      totalAmount: amount,
      notes,
      invoiceNumber: `INV-${uuidv4()}`,
    });

    res.status(201).json({ success: true, transaction, invoice, billing });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Get all transaction history for a particular admin
router.get("/transactions", async (req, res) => {
  try {
    const adminId = req.user.id;

    // Validate adminId
    if (!mongoose.Types.ObjectId.isValid(adminId)) {
      return res.status(400).json({ error: "Invalid admin ID" });
    }

    // Find all transactions made by the admin
    const transactions = await Transaction.find({ adminId })
      .populate("billingId", "_id bill_date patient_name")
      .populate("caseId", "p_id")
      .sort({
        createdAt: -1,
      });

    res.status(200).json({
      count: transactions.length,
      transactions,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/admin/transactions/:id
router.get("/transactions/:id", async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ error: "Invalid transaction ID" });
  }

  try {
    const transaction = await Transaction.findById(id)
      .populate("billingId", "_id bill_date patient_name")
      .populate("caseId", "p_id");

    if (!transaction) {
      return res.status(404).json({ error: "Transaction not found" });
    }

    res.status(200).json({ transaction });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/admin/invoice/slip/:transactionId
router.get("/invoice/by-transaction/:transactionId", async (req, res) => {
  const { transactionId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(transactionId)) {
    return res.status(400).json({ error: "Invalid transaction ID" });
  }

  try {
    const invoice = await Invoice.findOne({ transactionId }).lean();
    const transaction = await Transaction.findById(transactionId).lean();
    const billing = await Billing.findById(transaction.billingId).lean();
    const patient = await Case.findById(transaction.caseId).lean();

    if (!invoice || !transaction || !billing || !patient) {
      return res.status(404).json({ error: "Invoice data not found" });
    }

    res.status(200).json({
      clinic: {
        name: "INDIA THERAPY CENTRE",
        address: "JAGJIWAN NAGAR, NEAR CENTRAL HOSPITAL, DHANBAD",
        gstin: "20CVFPA0387L1ZU",
        stateName: "Jharkhand",
        stateCode: "20",
        email: "indiatherapycentre@gmail.com",
      },
      invoice: {
        number: invoice.invoiceNumber,
        date: new Date(invoice.createdAt).toLocaleDateString("en-IN", {
          day: "2-digit",
          month: "short",
          year: "numeric",
        }),
        status: invoice.status,
        notes: invoice.notes || null,
        totalAmount: invoice.totalAmount,
        amountInWords: `INR ${numberToWords(invoice.totalAmount)} Only`,
        services: invoice.services.map((s) => ({
          name: s.name,
          cost: s.cost,
          hsn: "9993", // Assuming standard HSN code for physiotherapy
          gstRate: 0, // You can change if needed
        })),
        validity: {
          from: new Date(invoice.createdAt).toLocaleDateString("en-IN"),
          to: new Date(
            new Date(invoice.createdAt).getTime() + 30 * 86400000
          ).toLocaleDateString("en-IN"), // +30 days
        },
      },
      transaction: {
        paymentMode: transaction.paymentMode,
        provider: transaction.provider || "N/A",
        amount: transaction.amount,
        internalTransactionId: transaction.transactionId || transaction._id,
        status: transaction.status,
      },
      billing: {
        paymentStatus: billing.payment_status,
        services: (billing.line_items || []).map((li) => ({
          name: li.description,
          cost: li.amount,
        })),
        notes: billing.notes || null,
      },
      patient: {
        name: patient.patient_name,
        phone: patient.patient_phone || "N/A",
        caseType: patient.case_type,
        caseId: patient._id.toString(),
        placeOfSupply: "Jharkhand",
        stateName: "Jharkhand",
        stateCode: "20",
      },
      bank: {
        accountHolder: "INDIA THERAPY CENTRE",
        bankName: "BANK OF BARODA",
        accountNumber: "94950200001445",
        branch: "SARAIDHELA",
        ifsc: "BARB0DBDBAD",
      },
      declaration:
        "We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.",
      jurisdiction: "DHANBAD",
      signature: "for INDIA THERAPY CENTRE",
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* 
------------------------------------
2. Create Billing for a Case
------------------------------------
*/
router.post("/billing", async (req, res) => {
  try {
    const { caseId, totalAmount, services } = req.body;

    const billing = await Billing.create({
      caseId,
      totalAmount,
      services,
      adminId: req.user._id,
    });

    res.status(201).json(billing);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* 
------------------------------------
3. Create Transaction (Online or Offline)
------------------------------------
*/
router.post("/transaction", async (req, res) => {
  try {
    const { billingId, amount, payment_mode, provider, notes } = req.body;

    const billing = await Billing.findById(billingId);
    if (!billing) return res.status(404).json({ error: "Billing not found" });

    const transaction = await Transaction.create({
      billingId,
      amount,
      payment_mode,
      provider,
      notes,
      adminId: req.user._id,
    });

    // Optional: update billing status (e.g., paid partially/fully)

    res.status(201).json(transaction);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* 
------------------------------------
4. Generate Invoice after Transaction
------------------------------------
*/
router.post("/invoice", async (req, res) => {
  try {
    const { caseId, billingId, transactionId } = req.body;

    const invoice = await Invoice.create({
      caseId,
      billingId,
      transactionId,
      adminId: req.user._id,
    });

    res.status(201).json(invoice);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* 
------------------------------------
5. Get All Cases for Admin
------------------------------------
*/
router.get("/cases", async (req, res) => {
  try {
    const cases = await Case.find({ adminId: req.user._id }).populate(
      "assigned_to"
    );
    res.json(cases);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* 
------------------------------------
6. Get Billings by Admin
------------------------------------
*/
router.get("/billings", async (req, res) => {
  try {
    const billings = await Billing.find({ adminId: req.user._id }).populate(
      "caseId"
    );
    res.json(billings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* 
------------------------------------
7. Get Transactions by Admin
------------------------------------
*/
router.get("/transactions", async (req, res) => {
  try {
    const transactions = await Transaction.find({
      adminId: req.user._id,
    }).populate("billingId");
    res.json(transactions);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/* 
------------------------------------
8. Get Invoices by Admin
------------------------------------
*/

router.get("/invoices", async (req, res) => {
  try {
    const invoices = await Invoice.find({ adminId: req.user._id })
      .populate("caseId")
      .populate("billingId")
      .populate("transactionId");
    res.json(invoices);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// *************************** Invite *****************************

router.post("/invite", async (req, res) => {
  try {
    let { email, subrole, inviterId, inviterRole, isMainAdmin } = req.body;

    // Basic validations
    if (!email || !subrole || !inviterId) {
      return res
        .status(400)
        .json({ success: false, message: "Missing required fields" });
    }

    // Normalize email once
    email = String(email).trim().toLowerCase();

    // ✅ 1) Block inviting emails that already exist in any role
    const exists = await checkEmailExists(email);
    if (exists.exists) {
      return res.status(400).json({
        success: false,
        message: `Email already exists as ${exists.role}`,
      });
    }

    // ✅ 2) Optionally prevent duplicate active invites for the same email+subrole
    // If your Invite schema has `expiresAt` (Date) managed by TTL index or manual expiry check:
    const now = new Date();
    const existingInvite = await Invite.findOne({
      email,
      subroleId: subrole,
      // if you store expiresAt: { $gt: now }
    });

    if (existingInvite) {
      // You can either reject, or re-send the same link.
      // Here we choose to resend the invite link using the *existing* token.
      const rawTokenForResend = existingInvite.rawTokenPlaintext; // Only if you store plaintext (usually you don't). Otherwise, regenerate.
      if (!rawTokenForResend) {
        // If you only store hashed token, you can regenerate a new token and update the invite.
        const newRawToken = crypto.randomBytes(32).toString("hex");
        const newHashedToken = crypto
          .createHash("sha256")
          .update(newRawToken)
          .digest("hex");

        existingInvite.token = newHashedToken;
        // existingInvite.expiresAt = add 24h if you keep explicit expiry field
        await existingInvite.save();

        const inviteLink = `${process.env.FRONTEND_URL}/Accept-invitation/${newRawToken}`;
        await sendInviteMail(email, inviteLink, inviterRole);

        return res.status(200).json({
          success: true,
          message: "Existing invite refreshed and re-sent",
        });
      } else {
        const inviteLink = `${process.env.FRONTEND_URL}/Accept-invitation/${rawTokenForResend}`;
        await sendInviteMail(email, inviteLink, inviterRole);
        return res.status(200).json({
          success: true,
          message: "Invite re-sent",
        });
      }
    }

    // 3️⃣ Generate secure token
    const rawToken = crypto.randomBytes(32).toString("hex");

    // 4️⃣ Hash token before saving
    const hashedToken = crypto
      .createHash("sha256")
      .update(rawToken)
      .digest("hex");

    // 5️⃣ Save invite (24h expiry via TTL index or your schema logic)
    const invite = new Invite({
      email,
      subroleId: subrole,
      invitedBy: {
        isInvitedByAdmin: !!isMainAdmin,
        adminId: isMainAdmin ? inviterId : null,
        inviteeId: !isMainAdmin ? inviterId : null,
      },
      token: hashedToken,
      // expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) // if you use explicit expiry
    });

    await invite.save();

    // 6️⃣ Send invite email with the RAW token
    const inviteLink = `${process.env.FRONTEND_URL}/Accept-invitation/${rawToken}`;
    await sendInviteMail(email, inviteLink, inviterRole);

    return res
      .status(201)
      .json({ success: true, message: "Invite sent successfully" });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
});

// ✅ Get all invites
router.get("/invites", async (req, res) => {
  try {
    const invites = await Invite.find()
      .populate("subroleId", "name") // populate subrole if needed
      .populate("invitedBy.adminId", "name email") // populate admin details
      .populate("invitedBy.inviteeId", "name email"); // populate invitee details

    res.status(200).json({ success: true, invites });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE invite by ID
router.delete("/invites/:id", async (req, res) => {
  try {
    const { id } = req.params;

    // 1️⃣ Check if invite exists
    const invite = await Invite.findById(id);
    if (!invite) {
      return res
        .status(404)
        .json({ success: false, message: "Invite not found" });
    }

    // 2️⃣ Delete invite
    await Invite.findByIdAndDelete(id);

    res
      .status(200)
      .json({ success: true, message: "Invite deleted successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 📌 Get All SubRoles
router.get("/getSubRoles", async (req, res) => {
  try {
    const subroles = await SubRole.find()
      .populate({
        path: "admin_id",
        select:
          "Branch_name branch_email branch_phone role superAdminId isActive createdAt",
      })
      .lean();

    res.json(subroles);
  } catch (err) {
    console.error("Error fetching subroles:", err);
    res.status(500).json({ message: "Server Error" });
  }
});

// ************************************************ Invitation ***********************************************************

// 🔹 CREATE a meeting
router.post("/createMeeting", async (req, res) => {
  try {
    const meeting = new ScheduledMeeting(req.body);
    await meeting.save();

    // Fetch participant emails
    const participants = await Invite.find({
      _id: { $in: meeting.participants },
    });
    const emails = participants.map((p) => p.email);

    // Send email to all participants
    if (emails.length > 0) {
      await sendMeetingScheduledMail(emails, meeting);
    }

    res.status(201).json({ success: true, data: meeting });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// 🔹 READ all meetings
router.get("/getmeetings", async (req, res) => {
  try {
    const meetings = await ScheduledMeeting.find()
      .populate({
        path: "organizer",
        select: "branch_email Branch_name", // only name & email
      })
      .populate({
        path: "participants",
        select: "name email",
      });

    res.json({ success: true, data: meetings });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 🔹 READ single meeting by ID
router.get("/getMeeting/:id", async (req, res) => {
  try {
    const meeting = await ScheduledMeeting.findById(req.params.id)
      .populate("organizer")
      .populate("participants");
    if (!meeting) {
      return res
        .status(404)
        .json({ success: false, message: "Meeting not found" });
    }
    res.json({ success: true, data: meeting });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// 🔹 UPDATE meeting by ID
router.put("/updateMeeting/:id", async (req, res) => {
  try {
    const meeting = await ScheduledMeeting.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true, runValidators: true }
    );
    if (!meeting) {
      return res
        .status(404)
        .json({ success: false, message: "Meeting not found" });
    }
    res.json({ success: true, data: meeting });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// 🔹 DELETE meeting by ID
router.delete("/deleteMeeting/:id", async (req, res) => {
  try {
    const meeting = await ScheduledMeeting.findByIdAndDelete(req.params.id);
    if (!meeting) {
      return res
        .status(404)
        .json({ success: false, message: "Meeting not found" });
    }
    res.json({ success: true, message: "Meeting deleted successfully" });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

/* ================================= THERAPY ================================ */

/** CREATE - POST /api/admin/therapies */
router.post("/therapies", async (req, res) => {
  try {
    const adminId = req.user.id;
    const name = sanitize(req.body?.name);
    if (!name) return res.status(400).json({ error: "name is required" });

    const doc = await Therapy.create({
      adminId,
      name,
      description: sanitize(req.body?.description),
      isActive: req.body?.isActive !== undefined ? !!req.body.isActive : true,
      createdBy: req.user.id,
    });
    res.status(201).json(doc);
  } catch (err) {
    return res
      .status(400)
      .json({ error: dupKeyMsg(err, "Failed to create therapy") });
  }
});

/** LIST - GET /api/admin/therapies?q=&isActive=&page=&limit= */
router.get("/therapies", async (req, res) => {
  try {
    const adminId = req.user.id;
    const { page, limit, skip } = paginate(req);
    const q = rxFromQ(req.query.q);
    const filter = { adminId };
    if (q) filter.name = q;
    if (req.query.isActive === "true") filter.isActive = true;
    if (req.query.isActive === "false") filter.isActive = false;

    const [items, total] = await Promise.all([
      Therapy.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(),
      Therapy.countDocuments(filter),
    ]);

    res.json({
      items,
      page,
      limit,
      total,
      hasMore: skip + items.length < total,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/** READ - GET /api/admin/therapies/:id */
router.get("/therapies/:id", async (req, res) => {
  try {
    const doc = await Therapy.findOne({
      _id: req.params.id,
      adminId: req.user.id,
    }).lean();
    if (!doc) return res.status(404).json({ error: "Therapy not found" });
    res.json(doc);
  } catch (err) {
    res.status(400).json({ error: "Invalid ID" });
  }
});

/** UPDATE - PATCH /api/admin/therapies/:id */
router.patch("/therapies/:id", async (req, res) => {
  try {
    const update = {};
    if (req.body.name !== undefined) update.name = sanitize(req.body.name);
    if (req.body.description !== undefined)
      update.description = sanitize(req.body.description);
    if (req.body.isActive !== undefined) update.isActive = !!req.body.isActive;

    const doc = await Therapy.findOneAndUpdate(
      { _id: req.params.id, adminId: req.user.id },
      update,
      { new: true, runValidators: true }
    );
    if (!doc) return res.status(404).json({ error: "Therapy not found" });
    res.json(doc);
  } catch (err) {
    res.status(400).json({ error: dupKeyMsg(err, "Failed to update therapy") });
  }
});

/** DELETE - DELETE /api/admin/therapies/:id?force=true|false
 *  Soft delete by default (isActive=false). Pass force=true for hard delete.
 */
router.delete("/therapies/:id", async (req, res) => {
  try {
    const adminId = req.user.id;
    const force = String(req.query.force || "") === "true";

    if (force) {
      const del = await Therapy.deleteOne({ _id: req.params.id, adminId });
      if (!del?.deletedCount)
        return res.status(404).json({ error: "Therapy not found" });
      // also (optionally) cascade delete children
      await Promise.all([
        SubTherapy.deleteMany({ adminId, therapyId: req.params.id }),
        TherapyTest.deleteMany({ adminId, therapyId: req.params.id }),
      ]);
      return res.json({ success: true });
    }

    const doc = await Therapy.findOneAndUpdate(
      { _id: req.params.id, adminId },
      { isActive: false },
      { new: true }
    );
    if (!doc) return res.status(404).json({ error: "Therapy not found" });
    res.json({ success: true, data: doc });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/** TOGGLE ACTIVE - PATCH /api/admin/therapies/:id/toggle */
router.patch("/therapies/:id/toggle", async (req, res) => {
  try {
    const doc = await Therapy.findOne({
      _id: req.params.id,
      adminId: req.user.id,
    });
    if (!doc) return res.status(404).json({ error: "Therapy not found" });
    doc.isActive = !doc.isActive;
    await doc.save();
    res.json({ success: true, data: doc });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/* =============================== SUBTHERAPY =============================== */

/** CREATE - POST /api/admin/therapies/:therapyId/subtherapies */
router.post("/therapies/:therapyId/subtherapies", async (req, res) => {
  try {
    const adminId = req.user.id;
    // Verify therapy belongs to admin
    const parent = await Therapy.findOne({
      _id: req.params.therapyId,
      adminId,
    });
    if (!parent) return res.status(404).json({ error: "Therapy not found" });

    const payload = {
      adminId,
      therapyId: parent._id,
      name: sanitize(req.body?.name),
      duration_mins: toPosInt(req.body?.duration_mins, undefined),
      unit_kind: req.body?.unit_kind === "package" ? "package" : "session",
      price_per_session: toNonNegNum(req.body?.price_per_session, 0),
      price_per_package: toNonNegNum(req.body?.price_per_package, 0),
      default_sessions_per_package: toPosInt(
        req.body?.default_sessions_per_package,
        1
      ),
      hsn: sanitize(req.body?.hsn) || "9993",
      notes: sanitize(req.body?.notes),
      isActive: req.body?.isActive !== undefined ? !!req.body.isActive : true,
      createdBy: req.user.id,
    };
    if (!payload.name)
      return res.status(400).json({ error: "name is required" });

    const doc = await SubTherapy.create(payload);
    res.status(201).json(doc);
  } catch (err) {
    res
      .status(400)
      .json({ error: dupKeyMsg(err, "Failed to create sub-therapy") });
  }
});

/** LIST - GET /api/admin/therapies/:therapyId/subtherapies?q=&isActive=&page=&limit= */
router.get("/therapies/:therapyId/subtherapies", async (req, res) => {
  try {
    const adminId = req.user.id;
    const { page, limit, skip } = paginate(req);
    const q = rxFromQ(req.query.q);

    // ensure therapy exists for admin (and avoid leaking ids)
    const parent = await Therapy.exists({ _id: req.params.therapyId, adminId });
    if (!parent) return res.status(404).json({ error: "Therapy not found" });

    const filter = { adminId, therapyId: req.params.therapyId };
    if (q) filter.name = q;
    if (req.query.isActive === "true") filter.isActive = true;
    if (req.query.isActive === "false") filter.isActive = false;

    const [items, total] = await Promise.all([
      SubTherapy.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(),
      SubTherapy.countDocuments(filter),
    ]);

    res.json({
      items,
      page,
      limit,
      total,
      hasMore: skip + items.length < total,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/** READ - GET /api/admin/subtherapies/:id */
router.get("/subtherapies/:id", async (req, res) => {
  try {
    const doc = await SubTherapy.findOne({
      _id: req.params.id,
      adminId: req.user.id,
    }).lean();
    if (!doc) return res.status(404).json({ error: "Sub-therapy not found" });
    res.json(doc);
  } catch (err) {
    res.status(400).json({ error: "Invalid ID" });
  }
});

/** UPDATE - PATCH /api/admin/subtherapies/:id */
router.patch("/subtherapies/:id", async (req, res) => {
  try {
    const update = {};
    if (req.body.name !== undefined) update.name = sanitize(req.body.name);
    if (req.body.duration_mins !== undefined)
      update.duration_mins = toPosInt(req.body.duration_mins, undefined);
    if (req.body.price_per_session !== undefined)
      update.price_per_session = toNonNegNum(req.body.price_per_session, 0);
    if (req.body.price_per_package !== undefined)
      update.price_per_package = toNonNegNum(req.body.price_per_package, 0);
    if (req.body.default_sessions_per_package !== undefined)
      update.default_sessions_per_package = toPosInt(
        req.body.default_sessions_per_package,
        1
      );
    if (req.body.notes !== undefined) update.notes = sanitize(req.body.notes);
    if (req.body.isActive !== undefined) update.isActive = !!req.body.isActive;

    const doc = await SubTherapy.findOneAndUpdate(
      { _id: req.params.id, adminId: req.user.id },
      update,
      { new: true, runValidators: true }
    );
    if (!doc) return res.status(404).json({ error: "Sub-therapy not found" });
    res.json(doc);
  } catch (err) {
    res
      .status(400)
      .json({ error: dupKeyMsg(err, "Failed to update sub-therapy") });
  }
});

/** DELETE - DELETE /api/admin/subtherapies/:id?force=true|false */
router.delete("/subtherapies/:id", async (req, res) => {
  try {
    const adminId = req.user.id;
    const force = String(req.query.force || "") === "true";
    if (force) {
      const del = await SubTherapy.deleteOne({ _id: req.params.id, adminId });
      if (!del?.deletedCount)
        return res.status(404).json({ error: "Sub-therapy not found" });
      return res.json({ success: true });
    }
    const doc = await SubTherapy.findOneAndUpdate(
      { _id: req.params.id, adminId },
      { isActive: false },
      { new: true }
    );
    if (!doc) return res.status(404).json({ error: "Sub-therapy not found" });
    res.json({ success: true, data: doc });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/* ================================ TESTS ================================== */

/** CREATE - POST /api/admin/therapies/:therapyId/tests */
router.post("/therapies/:therapyId/tests", async (req, res) => {
  try {
    const adminId = req.user.id;
    // Verify therapy belongs to admin
    const parent = await Therapy.findOne({
      _id: req.params.therapyId,
      adminId,
    });
    if (!parent) return res.status(404).json({ error: "Therapy not found" });

    const payload = {
      adminId,
      therapyId: parent._id,
      name: sanitize(req.body?.name),
      duration_mins: toPosInt(req.body?.duration_mins, undefined),
      price_per_test: toNonNegNum(req.body?.price_per_test, undefined),
      isActive: req.body?.isActive !== undefined ? !!req.body.isActive : true,
      createdBy: req.user.id,
    };
    if (!payload.name)
      return res.status(400).json({ error: "name is required" });
    if (payload.price_per_test === undefined)
      return res.status(400).json({ error: "price_per_test is required" });

    const doc = await TherapyTest.create(payload);
    res.status(201).json(doc);
  } catch (err) {
    res.status(400).json({ error: dupKeyMsg(err, "Failed to create test") });
  }
});

/** LIST - GET /api/admin/therapies/:therapyId/tests?q=&isActive=&page=&limit= */
router.get("/therapies/:therapyId/tests", async (req, res) => {
  try {
    const adminId = req.user.id;
    const { page, limit, skip } = paginate(req);
    const q = rxFromQ(req.query.q);

    const parent = await Therapy.exists({ _id: req.params.therapyId, adminId });
    if (!parent) return res.status(404).json({ error: "Therapy not found" });

    const filter = { adminId, therapyId: req.params.therapyId };
    if (q) filter.name = q;
    if (req.query.isActive === "true") filter.isActive = true;
    if (req.query.isActive === "false") filter.isActive = false;

    const [items, total] = await Promise.all([
      TherapyTest.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(),
      TherapyTest.countDocuments(filter),
    ]);

    res.json({
      items,
      page,
      limit,
      total,
      hasMore: skip + items.length < total,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/** READ - GET /api/admin/tests/:id */
router.get("/tests/:id", async (req, res) => {
  try {
    const doc = await TherapyTest.findOne({
      _id: req.params.id,
      adminId: req.user.id,
    }).lean();
    if (!doc) return res.status(404).json({ error: "Test not found" });
    res.json(doc);
  } catch (err) {
    res.status(400).json({ error: "Invalid ID" });
  }
});

/** UPDATE - PATCH /api/admin/tests/:id */
router.patch("/tests/:id", async (req, res) => {
  try {
    const update = {};
    if (req.body.name !== undefined) update.name = sanitize(req.body.name);
    if (req.body.duration_mins !== undefined)
      update.duration_mins = toPosInt(req.body.duration_mins, undefined);
    if (req.body.price_per_test !== undefined)
      update.price_per_test = toNonNegNum(req.body.price_per_test, 0);
    if (req.body.isActive !== undefined) update.isActive = !!req.body.isActive;

    const doc = await TherapyTest.findOneAndUpdate(
      { _id: req.params.id, adminId: req.user.id },
      update,
      { new: true, runValidators: true }
    );
    if (!doc) return res.status(404).json({ error: "Test not found" });
    res.json(doc);
  } catch (err) {
    res.status(400).json({ error: dupKeyMsg(err, "Failed to update test") });
  }
});

/** DELETE - DELETE /api/admin/tests/:id?force=true|false */
router.delete("/tests/:id", async (req, res) => {
  try {
    const adminId = req.user.id;
    const force = String(req.query.force || "") === "true";
    if (force) {
      const del = await TherapyTest.deleteOne({ _id: req.params.id, adminId });
      if (!del?.deletedCount)
        return res.status(404).json({ error: "Test not found" });
      return res.json({ success: true });
    }
    const doc = await TherapyTest.findOneAndUpdate(
      { _id: req.params.id, adminId },
      { isActive: false },
      { new: true }
    );
    if (!doc) return res.status(404).json({ error: "Test not found" });
    res.json({ success: true, data: doc });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});
// ******************* Admin Therapy Operation End ***********************************

// ===============================
// CASE → THERAPY → SUBTHERAPY ASSIGNMENTS
// ===============================

// GET current assignments for a given case+therapy+subTherapy
router.get(
  "/cases/:caseId/therapies/:therapyId/subtherapies/:subTherapyId/assignments",
  async (req, res) => {
    try {
      const adminId = req.user.id;
      const { caseId, therapyId, subTherapyId } = req.params;

      if (![caseId, therapyId, subTherapyId].every(isObjId)) {
        return res.status(400).json({ error: "Invalid id(s)" });
      }

      // Ensure case belongs to this admin
      const caseDoc = await Case.findOne({ _id: caseId, adminId }).lean();
      if (!caseDoc) return res.status(404).json({ error: "Case not found" });

      // Ensure therapy & sub-therapy are valid & belong to this admin
      const therapy = await Therapy.findOne({ _id: therapyId, adminId }).lean();
      if (!therapy) return res.status(404).json({ error: "Therapy not found" });

      const sub = await SubTherapy.findOne({
        _id: subTherapyId,
        therapyId,
        adminId,
      }).lean();
      if (!sub) {
        return res
          .status(404)
          .json({ error: "Sub-therapy not found for this therapy/admin" });
      }

      const doc = await CaseSubTherapyAssignment.findOne({
        caseId,
        therapyId,
        subTherapyId,
      }).lean();

      // Frontend ke liye easy bana do: agar doc nahi hai to bhi empty structure return karo
      if (!doc) {
        return res.json({
          caseId,
          therapyId,
          therapy_name: therapy.name,
          subTherapyId,
          subTherapy_name: sub.name,
          therapists: [],
        });
      }

      return res.json(doc);
    } catch (err) {
      console.error("get sub-therapy assignments error:", err);
      return res.status(500).json({ error: err.message || "Server error" });
    }
  }
);

// PUT: create/update full therapist+assistant slots for a sub-therapy
router.put(
  "/cases/:caseId/therapies/:therapyId/subtherapies/:subTherapyId/assignments",
  async (req, res) => {
    try {
      const adminId = req.user.id;
      const { caseId, therapyId, subTherapyId } = req.params;

      if (![caseId, therapyId, subTherapyId].every(isObjId)) {
        return res.status(400).json({ error: "Invalid id(s)" });
      }

      // Ownership checks
      const caseDoc = await Case.findOne({ _id: caseId, adminId }).lean();
      if (!caseDoc) return res.status(404).json({ error: "Case not found" });

      const therapy = await Therapy.findOne({ _id: therapyId, adminId }).lean();
      if (!therapy) return res.status(404).json({ error: "Therapy not found" });

      const sub = await SubTherapy.findOne({
        _id: subTherapyId,
        therapyId,
        adminId,
      }).lean();
      if (!sub) {
        return res
          .status(404)
          .json({ error: "Sub-therapy not found for this therapy/admin" });
      }

      const therapistsInput = Array.isArray(req.body.therapists)
        ? req.body.therapists
        : [];

      // At least empty array allowed (clear assignments)
      const sanitizedTherapists = [];

      for (const t of therapistsInput) {
        if (!t?.therapistId || !isObjId(t.therapistId)) {
          return res
            .status(400)
            .json({ error: "therapistId is required and must be valid" });
        }

        const date = parseDateOrNull(t.date);
        if (!date) {
          return res.status(400).json({ error: "Invalid or missing date" });
        }

        if (!isValidTimeStr(t.from_time) || !isValidTimeStr(t.to_time)) {
          return res
            .status(400)
            .json({ error: "Invalid from_time/to_time (expected HH:MM)" });
        }
        const fromM = timeToMinutes(t.from_time);
        const toM = timeToMinutes(t.to_time);
        if (fromM >= toM) {
          return res.status(400).json({
            error: "from_time must be strictly before to_time for therapist",
          });
        }

        const therapistSlot = {
          therapistId: t.therapistId,
          therapist_name: t.therapist_name || undefined, // optional snapshot from frontend
          date,
          from_time: t.from_time,
          to_time: t.to_time,
          isPrimary: !!t.isPrimary,
          isActive: t.isActive !== undefined ? !!t.isActive : true,
          notes: t.notes || "",
          assistants: [],
        };

        // Assistants
        if (Array.isArray(t.assistants)) {
          for (const a of t.assistants) {
            if (!a?.assistantId || !isObjId(a.assistantId)) {
              return res.status(400).json({
                error: "assistantId is required and must be valid",
              });
            }

            const aDate = parseDateOrNull(a.date);
            if (!aDate) {
              return res.status(400).json({
                error:
                  "Invalid or missing date for assistant (use same date as therapist)",
              });
            }

            if (!isValidTimeStr(a.from_time) || !isValidTimeStr(a.to_time)) {
              return res.status(400).json({
                error:
                  "Invalid from_time/to_time for assistant (expected HH:MM)",
              });
            }
            const aFromM = timeToMinutes(a.from_time);
            const aToM = timeToMinutes(a.to_time);
            if (aFromM >= aToM) {
              return res.status(400).json({
                error: "assistant from_time must be strictly before to_time",
              });
            }

            therapistSlot.assistants.push({
              assistantId: a.assistantId,
              assistant_name: a.assistant_name || undefined,
              date: aDate,
              from_time: a.from_time,
              to_time: a.to_time,
              notes: a.notes || "",
              isActive: a.isActive !== undefined ? !!a.isActive : true,
            });
          }
        }

        sanitizedTherapists.push(therapistSlot);
      }

      // Optional: ensure max 1 primary therapist
      const primaryIndexes = sanitizedTherapists
        .map((t, idx) => (t.isPrimary ? idx : -1))
        .filter((i) => i >= 0);
      if (primaryIndexes.length > 1) {
        // keep first as primary, others false
        primaryIndexes.slice(1).forEach((idx) => {
          sanitizedTherapists[idx].isPrimary = false;
        });
      }

      // Upsert doc
      let doc = await CaseSubTherapyAssignment.findOne({
        caseId,
        therapyId,
        subTherapyId,
      });

      if (!doc) {
        doc = await CaseSubTherapyAssignment.create({
          caseId,
          therapyId,
          therapy_name: therapy.name,
          subTherapyId,
          subTherapy_name: sub.name,
          therapists: sanitizedTherapists,
        });
        return res.status(201).json({ created: true, data: doc });
      }

      doc.therapy_name = therapy.name; // snapshot refresh
      doc.subTherapy_name = sub.name;
      doc.therapists = sanitizedTherapists;
      await doc.save();

      return res.status(200).json({ updated: true, data: doc });
    } catch (err) {
      console.error("put sub-therapy assignments error:", err);
      return res.status(400).json({
        error: err.message || "Failed to save sub-therapy assignments",
      });
    }
  }
);

// ===============================
// CASE → THERAPY → TEST ASSIGNMENTS
// ===============================

// GET current assignments for a given case+therapy+test
router.get(
  "/cases/:caseId/therapies/:therapyId/tests/:testId/assignments",
  async (req, res) => {
    try {
      const adminId = req.user.id;
      const { caseId, therapyId, testId } = req.params;

      if (![caseId, therapyId, testId].every(isObjId)) {
        return res.status(400).json({ error: "Invalid id(s)" });
      }

      const caseDoc = await Case.findOne({ _id: caseId, adminId }).lean();
      if (!caseDoc) return res.status(404).json({ error: "Case not found" });

      const therapy = await Therapy.findOne({ _id: therapyId, adminId }).lean();
      if (!therapy) return res.status(404).json({ error: "Therapy not found" });

      const test = await TherapyTest.findOne({
        _id: testId,
        therapyId,
        adminId,
      }).lean();
      if (!test) {
        return res
          .status(404)
          .json({ error: "Test not found for this therapy/admin" });
      }

      const doc = await CaseTestAssignment.findOne({
        caseId,
        therapyId,
        testId,
      }).lean();

      if (!doc) {
        return res.json({
          caseId,
          therapyId,
          therapy_name: therapy.name,
          testId,
          test_name: test.name,
          therapists: [],
        });
      }

      return res.json(doc);
    } catch (err) {
      console.error("get test assignments error:", err);
      return res.status(500).json({ error: err.message || "Server error" });
    }
  }
);

// PUT: create/update full therapist+assistant slots for a test
router.put(
  "/cases/:caseId/therapies/:therapyId/tests/:testId/assignments",
  async (req, res) => {
    try {
      const adminId = req.user.id;
      const { caseId, therapyId, testId } = req.params;

      if (![caseId, therapyId, testId].every(isObjId)) {
        return res.status(400).json({ error: "Invalid id(s)" });
      }

      const caseDoc = await Case.findOne({ _id: caseId, adminId }).lean();
      if (!caseDoc) return res.status(404).json({ error: "Case not found" });

      const therapy = await Therapy.findOne({ _id: therapyId, adminId }).lean();
      if (!therapy) return res.status(404).json({ error: "Therapy not found" });

      const test = await TherapyTest.findOne({
        _id: testId,
        therapyId,
        adminId,
      }).lean();
      if (!test) {
        return res
          .status(404)
          .json({ error: "Test not found for this therapy/admin" });
      }

      const therapistsInput = Array.isArray(req.body.therapists)
        ? req.body.therapists
        : [];

      const sanitizedTherapists = [];

      for (const t of therapistsInput) {
        if (!t?.therapistId || !isObjId(t.therapistId)) {
          return res
            .status(400)
            .json({ error: "therapistId is required and must be valid" });
        }

        const date = parseDateOrNull(t.date);
        if (!date) {
          return res.status(400).json({ error: "Invalid or missing date" });
        }

        if (!isValidTimeStr(t.from_time) || !isValidTimeStr(t.to_time)) {
          return res
            .status(400)
            .json({ error: "Invalid from_time/to_time (expected HH:MM)" });
        }
        const fromM = timeToMinutes(t.from_time);
        const toM = timeToMinutes(t.to_time);
        if (fromM >= toM) {
          return res.status(400).json({
            error: "from_time must be strictly before to_time for therapist",
          });
        }

        const therapistSlot = {
          therapistId: t.therapistId,
          therapist_name: t.therapist_name || undefined,
          date,
          from_time: t.from_time,
          to_time: t.to_time,
          isPrimary: !!t.isPrimary,
          isActive: t.isActive !== undefined ? !!t.isActive : true,
          notes: t.notes || "",
          assistants: [],
        };

        if (Array.isArray(t.assistants)) {
          for (const a of t.assistants) {
            if (!a?.assistantId || !isObjId(a.assistantId)) {
              return res.status(400).json({
                error: "assistantId is required and must be valid",
              });
            }

            const aDate = parseDateOrNull(a.date);
            if (!aDate) {
              return res.status(400).json({
                error:
                  "Invalid or missing date for assistant (use same date as therapist)",
              });
            }

            if (!isValidTimeStr(a.from_time) || !isValidTimeStr(a.to_time)) {
              return res.status(400).json({
                error:
                  "Invalid from_time/to_time for assistant (expected HH:MM)",
              });
            }
            const aFromM = timeToMinutes(a.from_time);
            const aToM = timeToMinutes(a.to_time);
            if (aFromM >= aToM) {
              return res.status(400).json({
                error: "assistant from_time must be strictly before to_time",
              });
            }

            therapistSlot.assistants.push({
              assistantId: a.assistantId,
              assistant_name: a.assistant_name || undefined,
              date: aDate,
              from_time: a.from_time,
              to_time: a.to_time,
              notes: a.notes || "",
              isActive: a.isActive !== undefined ? !!a.isActive : true,
            });
          }
        }

        sanitizedTherapists.push(therapistSlot);
      }

      const primaryIndexes = sanitizedTherapists
        .map((t, idx) => (t.isPrimary ? idx : -1))
        .filter((i) => i >= 0);
      if (primaryIndexes.length > 1) {
        primaryIndexes.slice(1).forEach((idx) => {
          sanitizedTherapists[idx].isPrimary = false;
        });
      }

      let doc = await CaseTestAssignment.findOne({
        caseId,
        therapyId,
        testId,
      });

      if (!doc) {
        doc = await CaseTestAssignment.create({
          caseId,
          therapyId,
          therapy_name: therapy.name,
          testId,
          test_name: test.name,
          therapists: sanitizedTherapists,
        });
        return res.status(201).json({ created: true, data: doc });
      }

      doc.therapy_name = therapy.name;
      doc.test_name = test.name;
      doc.therapists = sanitizedTherapists;
      await doc.save();

      return res.status(200).json({ updated: true, data: doc });
    } catch (err) {
      console.error("put test assignments error:", err);
      return res.status(400).json({
        error: err.message || "Failed to save test assignments",
      });
    }
  }
);


// ===============================
// CASE → THERAPY SUMMARY (THERAPISTS & ASSISTANTS)
// GET /api/admin/cases/:caseId/therapies/:therapyId/assignment-summary
// ===============================
router.get(
  "/cases/:caseId/therapies/:therapyId/assignment-summary",
  async (req, res) => {
    try {
      const adminId = req.user.id;
      const { caseId, therapyId } = req.params;

      if (![caseId, therapyId].every(isObjId)) {
        return res.status(400).json({ error: "Invalid id(s)" });
      }

      // ✅ Ownership + basic data
      const [caseDoc, therapyDoc] = await Promise.all([
        Case.findOne({ _id: caseId, adminId }).lean(),
        Therapy.findOne({ _id: therapyId, adminId }).lean(),
      ]);

      if (!caseDoc)
        return res.status(404).json({ error: "Case not found for this admin" });
      if (!therapyDoc)
        return res
          .status(404)
          .json({ error: "Therapy not found for this admin" });

      // ✅ All sub-therapy & test assignments for this case+therapy
      const [subAssigns, testAssigns] = await Promise.all([
        CaseSubTherapyAssignment.find({ caseId, therapyId }).lean(),
        CaseTestAssignment.find({ caseId, therapyId }).lean(),
      ]);

      // ---- helpers ----
      const toYMD = (v) => {
        if (!v) return null;
        const d = new Date(v);
        if (isNaN(d.getTime())) return null;
        return d.toISOString().slice(0, 10);
      };

      const therapistMap = new Map(); // therapistId -> { ...global summary... }
      const subMap = new Map(); // subTherapyId -> {subTherapyId, subTherapy_name, therapistsMap}
      const testMap = new Map(); // testId -> {testId, test_name, therapistsMap}
      const assistantIdSet = new Set(); // all assistants used under this therapy

      // ================== SUB-THERAPY ASSIGNMENTS ==================
      for (const doc of subAssigns) {
        if (!doc || !doc.subTherapyId) continue;
        const subKey = String(doc.subTherapyId);

        let subRec = subMap.get(subKey);
        if (!subRec) {
          subRec = {
            subTherapyId: subKey,
            subTherapy_name: doc.subTherapy_name || "",
            therapistsMap: new Map(), // therapistId -> { therapistId, therapist_name, slotsCount, assistantIds:Set }
          };
          subMap.set(subKey, subRec);
        }

        for (const t of doc.therapists || []) {
          if (!t || !t.therapistId) continue;
          const therapistId = String(t.therapistId);

          // 🔹 Global therapist aggregator
          let glbTh = therapistMap.get(therapistId);
          if (!glbTh) {
            glbTh = {
              therapistId,
              therapist_name: t.therapist_name || "",
              therapist_email: "",
              therapist_phone: "",
              totalSlots: 0,
              subTherapySlots: 0,
              testSlots: 0,
              assistantsMap: new Map(), // assistantId -> {assistantId,...}
              slots: [], // [{kind,targetId,target_name,date,from_time,to_time,assistants[]}]
            };
            therapistMap.set(therapistId, glbTh);
          } else if (!glbTh.therapist_name && t.therapist_name) {
            glbTh.therapist_name = t.therapist_name;
          }

          // 🔹 Per-subTherapy therapist aggregator
          let subTh = subRec.therapistsMap.get(therapistId);
          if (!subTh) {
            subTh = {
              therapistId,
              therapist_name: t.therapist_name || "",
              slotsCount: 0,
              assistantIds: new Set(),
            };
            subRec.therapistsMap.set(therapistId, subTh);
          } else if (!subTh.therapist_name && t.therapist_name) {
            subTh.therapist_name = t.therapist_name;
          }

          const slotAssistants = [];

          if (Array.isArray(t.assistants)) {
            for (const a of t.assistants) {
              if (!a || !a.assistantId) continue;
              const assistantId = String(a.assistantId);
              assistantIdSet.add(assistantId);
              subTh.assistantIds.add(assistantId);

              // global per-therapist assistant aggregations
              let glbAs = glbTh.assistantsMap.get(assistantId);
              if (!glbAs) {
                glbAs = {
                  assistantId,
                  assistant_name: a.assistant_name || "",
                  assistant_email: "",
                  assistant_phone: "",
                  totalSlots: 0,
                  subTherapySlots: 0,
                  testSlots: 0,
                };
                glbTh.assistantsMap.set(assistantId, glbAs);
              } else if (!glbAs.assistant_name && a.assistant_name) {
                glbAs.assistant_name = a.assistant_name;
              }

              glbAs.totalSlots++;
              glbAs.subTherapySlots++;

              slotAssistants.push({
                assistantId,
                assistant_name: a.assistant_name || "",
              });
            }
          }

          // 🔹 Increment counters + push slot
          subTh.slotsCount++;
          glbTh.totalSlots++;
          glbTh.subTherapySlots++;

          glbTh.slots.push({
            kind: "subtherapy",
            targetId: subKey,
            target_name: doc.subTherapy_name || "",
            date: toYMD(t.date),
            from_time: t.from_time,
            to_time: t.to_time,
            assistants: slotAssistants,
          });
        }
      }

      // ================== TEST ASSIGNMENTS ==================
      for (const doc of testAssigns) {
        if (!doc || !doc.testId) continue;
        const testKey = String(doc.testId);

        let testRec = testMap.get(testKey);
        if (!testRec) {
          testRec = {
            testId: testKey,
            test_name: doc.test_name || "",
            therapistsMap: new Map(), // therapistId -> { therapistId, therapist_name, slotsCount, assistantIds:Set }
          };
          testMap.set(testKey, testRec);
        }

        for (const t of doc.therapists || []) {
          if (!t || !t.therapistId) continue;
          const therapistId = String(t.therapistId);

          // 🔹 Global therapist aggregator
          let glbTh = therapistMap.get(therapistId);
          if (!glbTh) {
            glbTh = {
              therapistId,
              therapist_name: t.therapist_name || "",
              therapist_email: "",
              therapist_phone: "",
              totalSlots: 0,
              subTherapySlots: 0,
              testSlots: 0,
              assistantsMap: new Map(),
              slots: [],
            };
            therapistMap.set(therapistId, glbTh);
          } else if (!glbTh.therapist_name && t.therapist_name) {
            glbTh.therapist_name = t.therapist_name;
          }

          // 🔹 Per-test therapist aggregator
          let testTh = testRec.therapistsMap.get(therapistId);
          if (!testTh) {
            testTh = {
              therapistId,
              therapist_name: t.therapist_name || "",
              slotsCount: 0,
              assistantIds: new Set(),
            };
            testRec.therapistsMap.set(therapistId, testTh);
          } else if (!testTh.therapist_name && t.therapist_name) {
            testTh.therapist_name = t.therapist_name;
          }

          const slotAssistants = [];

          if (Array.isArray(t.assistants)) {
            for (const a of t.assistants) {
              if (!a || !a.assistantId) continue;
              const assistantId = String(a.assistantId);
              assistantIdSet.add(assistantId);
              testTh.assistantIds.add(assistantId);

              let glbAs = glbTh.assistantsMap.get(assistantId);
              if (!glbAs) {
                glbAs = {
                  assistantId,
                  assistant_name: a.assistant_name || "",
                  assistant_email: "",
                  assistant_phone: "",
                  totalSlots: 0,
                  subTherapySlots: 0,
                  testSlots: 0,
                };
                glbTh.assistantsMap.set(assistantId, glbAs);
              } else if (!glbAs.assistant_name && a.assistant_name) {
                glbAs.assistant_name = a.assistant_name;
              }

              glbAs.totalSlots++;
              glbAs.testSlots++;

              slotAssistants.push({
                assistantId,
                assistant_name: a.assistant_name || "",
              });
            }
          }

          testTh.slotsCount++;
          glbTh.totalSlots++;
          glbTh.testSlots++;

          glbTh.slots.push({
            kind: "test",
            targetId: testKey,
            target_name: doc.test_name || "",
            date: toYMD(t.date),
            from_time: t.from_time,
            to_time: t.to_time,
            assistants: slotAssistants,
          });
        }
      }

      // ================== ENRICH THERAPIST & ASSISTANT DATA FROM MASTER TABLES ==================
      const therapistIdsArr = [...therapistMap.keys()];
      const assistantIdsArr = [...assistantIdSet];

      const [therapistDocs, assistantDocs] = await Promise.all([
        therapistIdsArr.length
          ? Therapist.find({
              _id: { $in: therapistIdsArr },
              branch: adminId,
            })
              .select("_id name email phone")
              .lean()
          : [],
        assistantIdsArr.length
          ? Assistant.find({
              _id: { $in: assistantIdsArr },
              branch: adminId,
            })
              .select("_id name email phone")
              .lean()
          : [],
      ]);

      const therapistInfoMap = new Map(
        therapistDocs.map((d) => [String(d._id), d])
      );
      const assistantInfoMap = new Map(
        assistantDocs.map((d) => [String(d._id), d])
      );

      // Patch global structures
      therapistMap.forEach((th) => {
        const tInfo = therapistInfoMap.get(th.therapistId);
        if (tInfo) {
          if (!th.therapist_name) th.therapist_name = tInfo.name;
          th.therapist_email = tInfo.email;
          th.therapist_phone = tInfo.phone;
        }

        th.assistantsMap.forEach((as) => {
          const aInfo = assistantInfoMap.get(as.assistantId);
          if (aInfo) {
            if (!as.assistant_name) as.assistant_name = aInfo.name;
            as.assistant_email = aInfo.email;
            as.assistant_phone = aInfo.phone;
          }
        });

        th.slots.forEach((slot) => {
          slot.assistants = (slot.assistants || []).map((a) => {
            const aInfo = assistantInfoMap.get(a.assistantId);
            return {
              assistantId: a.assistantId,
              assistant_name: a.assistant_name || aInfo?.name || "",
            };
          });
        });
      });

      // ================== BUILD FINAL JSON ==================
      const therapists = [];
      let totalSlots = 0;

      therapistMap.forEach((th) => {
        const assistants = [...th.assistantsMap.values()].map((a) => ({
          assistantId: a.assistantId,
          assistant_name: a.assistant_name,
          assistant_email: a.assistant_email,
          assistant_phone: a.assistant_phone,
          totalSlots: a.totalSlots,
          subTherapySlots: a.subTherapySlots,
          testSlots: a.testSlots,
        }));

        const out = {
          therapistId: th.therapistId,
          therapist_name: th.therapist_name,
          therapist_email: th.therapist_email,
          therapist_phone: th.therapist_phone,
          totalSlots: th.totalSlots,
          subTherapySlots: th.subTherapySlots,
          testSlots: th.testSlots,
          assistantsCount: assistants.length,
          assistants,
          slots: th.slots,
        };

        totalSlots += th.totalSlots;
        therapists.push(out);
      });

      const subTherapies = [...subMap.values()].map((s) => {
        const therapistsArr = [];
        const assistantIdsLocal = new Set();

        s.therapistsMap.forEach((th) => {
          therapistsArr.push({
            therapistId: th.therapistId,
            therapist_name: th.therapist_name,
            slotsCount: th.slotsCount,
            assistantsCount: th.assistantIds.size,
          });
          th.assistantIds.forEach((id) => assistantIdsLocal.add(id));
        });

        return {
          subTherapyId: s.subTherapyId,
          subTherapy_name: s.subTherapy_name,
          therapistsCount: therapistsArr.length,
          assistantsCount: assistantIdsLocal.size,
          therapists: therapistsArr,
        };
      });

      const tests = [...testMap.values()].map((tRec) => {
        const therapistsArr = [];
        const assistantIdsLocal = new Set();

        tRec.therapistsMap.forEach((th) => {
          therapistsArr.push({
            therapistId: th.therapistId,
            therapist_name: th.therapist_name,
            slotsCount: th.slotsCount,
            assistantsCount: th.assistantIds.size,
          });
          th.assistantIds.forEach((id) => assistantIdsLocal.add(id));
        });

        return {
          testId: tRec.testId,
          test_name: tRec.test_name,
          therapistsCount: therapistsArr.length,
          assistantsCount: assistantIdsLocal.size,
          therapists: therapistsArr,
        };
      });

      const uniqueAssistants = assistantIdsArr.map((id) => {
        const aInfo = assistantInfoMap.get(id);
        return {
          assistantId: id,
          assistant_name: aInfo?.name || "",
          assistant_email: aInfo?.email || "",
          assistant_phone: aInfo?.phone || "",
        };
      });

      return res.json({
        case: {
          id: String(caseDoc._id),
          p_id: caseDoc.p_id,
          patient_name: caseDoc.patient_name,
          patient_phone: caseDoc.patient_phone,
          case_type: caseDoc.case_type,
        },
        therapy: {
          id: String(therapyDoc._id),
          name: therapyDoc.name,
          description: therapyDoc.description || "",
        },
        totals: {
          therapists: therapists.length,
          assistants: uniqueAssistants.length,
          subTherapies: subTherapies.length,
          tests: tests.length,
          slots: totalSlots,
        },
        therapists,
        subTherapies,
        tests,
        assistants: uniqueAssistants,
      });
    } catch (err) {
      console.error(
        "GET /cases/:caseId/therapies/:therapyId/assignment-summary error:",
        err
      );
      return res
        .status(500)
        .json({ error: err.message || "Failed to build assignment summary" });
    }
  }
);




// ===============================
// STAFF: THERAPISTS (with optional time-slot availability)
// GET /api/admin/therapists
// - Simple list:        /therapists
// - Slot-based filter:  /therapists?date=YYYY-MM-DD&from_time=HH:MM&to_time=HH:MM&q=abc
// ===============================
router.get("/therapists", async (req, res) => {
  try {
    const adminId = req.user.id;
    const { date, from_time, to_time, q } = req.query;
    const hasSlot = date && from_time && to_time;

    const filter = { branch: adminId };
    const rx = rxFromQ(q);
    if (rx) {
      filter.$or = [{ name: rx }, { email: rx }, { phone: rx }];
    }

    // 🔹 If no slot info → behave like simple list (all branch therapists)
    if (!hasSlot) {
      const therapists = await Therapist.find(filter)
        .select("_id name email phone specialization")
        .sort({ name: 1 })
        .lean();

      return res.status(200).json({
        items: therapists,
        filteredBySlot: false,
      });
    }

    // 🔹 Slot-based availability logic
    const slotDate = parseDateOrNull(date);
    if (!slotDate) {
      return res
        .status(400)
        .json({ error: "Invalid date. Use YYYY-MM-DD format." });
    }
    if (!isValidTimeStr(from_time) || !isValidTimeStr(to_time)) {
      return res.status(400).json({
        error: "Invalid from_time/to_time. Expected HH:MM (24-hour).",
      });
    }

    const fromM = timeToMinutes(from_time);
    const toM = timeToMinutes(to_time);
    if (fromM >= toM) {
      return res
        .status(400)
        .json({ error: "from_time must be strictly before to_time" });
    }

    const dayStart = new Date(slotDate);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(slotDate);
    dayEnd.setHours(23, 59, 59, 999);

    // 🔹 Find all cases of this admin
    const caseDocs = await Case.find({ adminId })
      .select("_id")
      .lean();
    if (!caseDocs.length) {
      // no cases → no assignments → everyone is free
      const therapists = await Therapist.find(filter)
        .select("_id name email phone specialization")
        .sort({ name: 1 })
        .lean();

      return res.status(200).json({
        items: therapists,
        filteredBySlot: true,
        slot: { date, from_time, to_time },
      });
    }

    const caseIds = caseDocs.map((c) => c._id);

    // 🔹 Fetch all assignments for this admin's cases on this date
    const [subAssigns, testAssigns] = await Promise.all([
      CaseSubTherapyAssignment.find({
        caseId: { $in: caseIds },
        "therapists.date": { $gte: dayStart, $lte: dayEnd },
      })
        .select("therapists")
        .lean(),
      CaseTestAssignment.find({
        caseId: { $in: caseIds },
        "therapists.date": { $gte: dayStart, $lte: dayEnd },
      })
        .select("therapists")
        .lean(),
    ]);

    const busyTherapistIds = new Set();

    const markBusyTherapists = (docs) => {
      for (const doc of docs) {
        for (const t of doc.therapists || []) {
          if (!t || !t.therapistId || t.isActive === false) continue;
          if (!t.date) continue;

          const tDate = new Date(t.date);
          if (tDate < dayStart || tDate > dayEnd) continue;

          if (!isValidTimeStr(t.from_time) || !isValidTimeStr(t.to_time))
            continue;

          const tFrom = timeToMinutes(t.from_time);
          const tTo = timeToMinutes(t.to_time);
          if (tFrom >= tTo) continue;

          // Overlap check: new [fromM,toM) with existing [tFrom,tTo)
          const overlaps = fromM < tTo && tFrom < toM;
          if (overlaps) {
            busyTherapistIds.add(String(t.therapistId));
          }
        }
      }
    };

    markBusyTherapists(subAssigns);
    markBusyTherapists(testAssigns);

    const therapistQuery = { ...filter };
    if (busyTherapistIds.size) {
      therapistQuery._id = { $nin: [...busyTherapistIds] };
    }

    const availableTherapists = await Therapist.find(therapistQuery)
      .select("_id name email phone specialization")
      .sort({ name: 1 })
      .lean();

    return res.status(200).json({
      items: availableTherapists,
      filteredBySlot: true,
      busyCount: busyTherapistIds.size,
      slot: { date, from_time, to_time },
    });
  } catch (err) {
    console.error("GET /api/admin/therapists error:", err);
    return res
      .status(500)
      .json({ error: err.message || "Failed to fetch therapists" });
  }
});



// ===============================
// STAFF: ASSISTANTS (with optional time-slot availability)
// GET /api/admin/assistants
// - Simple list:        /assistants
// - Slot-based filter:  /assistants?date=YYYY-MM-DD&from_time=HH:MM&to_time=HH:MM&q=abc
// ===============================
router.get("/assistants", async (req, res) => {
  try {
    const adminId = req.user.id;
    const { date, from_time, to_time, q } = req.query;
    const hasSlot = date && from_time && to_time;

    const filter = { branch: adminId };
    const rx = rxFromQ(q);
    if (rx) {
      filter.$or = [{ name: rx }, { email: rx }, { phone: rx }];
    }

    // 🔹 No slot → simple list
    if (!hasSlot) {
      const assistants = await Assistant.find(filter)
        .select("_id name email phone")
        .sort({ name: 1 })
        .lean();

      return res.status(200).json({
        items: assistants,
        filteredBySlot: false,
      });
    }

    // 🔹 Slot-based availability
    const slotDate = parseDateOrNull(date);
    if (!slotDate) {
      return res
        .status(400)
        .json({ error: "Invalid date. Use YYYY-MM-DD format." });
    }
    if (!isValidTimeStr(from_time) || !isValidTimeStr(to_time)) {
      return res.status(400).json({
        error: "Invalid from_time/to_time. Expected HH:MM (24-hour).",
      });
    }

    const fromM = timeToMinutes(from_time);
    const toM = timeToMinutes(to_time);
    if (fromM >= toM) {
      return res
        .status(400)
        .json({ error: "from_time must be strictly before to_time" });
    }

    const dayStart = new Date(slotDate);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(slotDate);
    dayEnd.setHours(23, 59, 59, 999);

    // 🔹 All cases belonging to this admin
    const caseDocs = await Case.find({ adminId })
      .select("_id")
      .lean();
    if (!caseDocs.length) {
      const assistants = await Assistant.find(filter)
        .select("_id name email phone")
        .sort({ name: 1 })
        .lean();

      return res.status(200).json({
        items: assistants,
        filteredBySlot: true,
        slot: { date, from_time, to_time },
      });
    }

    const caseIds = caseDocs.map((c) => c._id);

    // 🔹 Fetch assignments for this date (sub-therapy + test)
    const [subAssigns, testAssigns] = await Promise.all([
      CaseSubTherapyAssignment.find({
        caseId: { $in: caseIds },
        "therapists.assistants.date": { $gte: dayStart, $lte: dayEnd },
      })
        .select("therapists")
        .lean(),
      CaseTestAssignment.find({
        caseId: { $in: caseIds },
        "therapists.assistants.date": { $gte: dayStart, $lte: dayEnd },
      })
        .select("therapists")
        .lean(),
    ]);

    const busyAssistantIds = new Set();

    const markBusyAssistants = (docs) => {
      for (const doc of docs) {
        for (const t of doc.therapists || []) {
          for (const a of t.assistants || []) {
            if (!a || !a.assistantId || a.isActive === false) continue;
            if (!a.date) continue;

            const aDate = new Date(a.date);
            if (aDate < dayStart || aDate > dayEnd) continue;

            if (!isValidTimeStr(a.from_time) || !isValidTimeStr(a.to_time))
              continue;

            const aFrom = timeToMinutes(a.from_time);
            const aTo = timeToMinutes(a.to_time);
            if (aFrom >= aTo) continue;

            const overlaps = fromM < aTo && aFrom < toM;
            if (overlaps) {
              busyAssistantIds.add(String(a.assistantId));
            }
          }
        }
      }
    };

    markBusyAssistants(subAssigns);
    markBusyAssistants(testAssigns);

    const assistantQuery = { ...filter };
    if (busyAssistantIds.size) {
      assistantQuery._id = { $nin: [...busyAssistantIds] };
    }

    const availableAssistants = await Assistant.find(assistantQuery)
      .select("_id name email phone")
      .sort({ name: 1 })
      .lean();

    return res.status(200).json({
      items: availableAssistants,
      filteredBySlot: true,
      busyCount: busyAssistantIds.size,
      slot: { date, from_time, to_time },
    });
  } catch (err) {
    console.error("GET /api/admin/assistants error:", err);
    return res
      .status(500)
      .json({ error: err.message || "Failed to fetch assistants" });
  }
});


// ===============================
// FLATTENED ASSIGNMENTS LIST (for AssignmentList.jsx)
// GET /api/admin/assignments
// ===============================
router.get("/assignments", async (req, res) => {
  try {
    const adminId = req.user.id;
    const { q, type = "all", therapistId, upcoming = "true" } = req.query;
    const { page, limit, skip } = paginate(req); // uses the helper you already defined

    // 1️⃣ Find all relevant cases for this admin (with search)
    const rx = rxFromQ(q);
    const caseFilter = { adminId };

    if (rx) {
      caseFilter.$or = [
        { p_id: rx },
        { patient_name: rx },
        { patient_phone: rx },
        { patient_phone_alt: rx },
      ];
    }

    const caseDocs = await Case.find(caseFilter)
      .select("_id p_id patient_name patient_phone case_type")
      .lean();

    if (!caseDocs.length) {
      return res.json({
        items: [],
        page,
        limit,
        total: 0,
        hasMore: false,
      });
    }

    const caseMap = Object.fromEntries(
      caseDocs.map((c) => [String(c._id), c])
    );
    const caseIds = Object.keys(caseMap).map((id) => new mongoose.Types.ObjectId(id));

    // 2️⃣ Build base filters for assignments
    const kindFilter = String(type || "all"); // all | subtherapy | test
    const therapistIdStr = therapistId ? String(therapistId) : "";
    const therapistObjIdValid =
      therapistIdStr && mongoose.Types.ObjectId.isValid(therapistIdStr);
    const therapistObjId = therapistObjIdValid
      ? new mongoose.Types.ObjectId(therapistIdStr)
      : null;

    const queries = [];

    if (kindFilter === "all" || kindFilter === "subtherapy") {
      const f = { caseId: { $in: caseIds } };
      if (therapistObjId) {
        f["therapists.therapistId"] = therapistObjId;
      }
      queries.push(
        CaseSubTherapyAssignment.find(f)
          .select(
            "caseId therapyId therapy_name subTherapyId subTherapy_name therapists"
          )
          .lean()
          .then((docs) => docs.map((d) => ({ ...d, __kind: "subtherapy" })))
      );
    }

    if (kindFilter === "all" || kindFilter === "test") {
      const f = { caseId: { $in: caseIds } };
      if (therapistObjId) {
        f["therapists.therapistId"] = therapistObjId;
      }
      queries.push(
        CaseTestAssignment.find(f)
          .select("caseId therapyId therapy_name testId test_name therapists")
          .lean()
          .then((docs) => docs.map((d) => ({ ...d, __kind: "test" })))
      );
    }

    const nested = await Promise.all(queries);
    const assignmentDocs = nested.flat();

    // 3️⃣ Flatten to row-wise "slots"
    const upcomingOnly = String(upcoming) !== "false"; // default true
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const rows = [];

    for (const doc of assignmentDocs) {
      const kind = doc.__kind; // "subtherapy" | "test"
      const caseInfo = caseMap[String(doc.caseId)];
      if (!caseInfo) continue;

      const targetId =
        kind === "subtherapy" ? doc.subTherapyId : doc.testId;
      const target_name =
        kind === "subtherapy" ? doc.subTherapy_name : doc.test_name;

      for (const t of doc.therapists || []) {
        if (!t || !t.therapistId) continue;

        // Extra safety filter by therapist (even if therapistId not valid ObjectId)
        if (therapistIdStr && String(t.therapistId) !== therapistIdStr) {
          continue;
        }

        const d = t.date ? new Date(t.date) : null;
        if (!d || isNaN(d.getTime())) continue;

        if (upcomingOnly) {
          const d0 = new Date(d);
          d0.setHours(0, 0, 0, 0);
          if (d0 < today) continue;
        }

        const dateStr = d.toISOString().slice(0, 10);

        rows.push({
          // identifiers for frontend
          assignmentId: String(doc._id),
          kind,
          caseId: String(doc.caseId),
          therapyId: String(doc.therapyId),
          targetId: String(targetId),

          // slot timing
          date: dateStr,
          from_time: t.from_time,
          to_time: t.to_time,

          // therapist info
          therapistId: String(t.therapistId),
          therapist_name: t.therapist_name || "",
          isPrimary: !!t.isPrimary,
          isActive: t.isActive !== false,

          // assistants
          assistants_count: Array.isArray(t.assistants)
            ? t.assistants.length
            : 0,

          // case snapshot
          case_p_id: caseInfo.p_id || "",
          case_patient_name: caseInfo.patient_name || "",
          case_phone: caseInfo.patient_phone || "",
          case_type: caseInfo.case_type || "",

          // therapy / target snapshot
          therapy_name: doc.therapy_name || "",
          target_name: target_name || "",
        });
      }
    }

    // 4️⃣ Sort by date + from_time (ascending)
    rows.sort((a, b) => {
      if (a.date === b.date) {
        if (a.from_time === b.from_time) return 0;
        return a.from_time < b.from_time ? -1 : 1;
      }
      return a.date < b.date ? -1 : 1;
    });

    // 5️⃣ Paginate in-memory
    const total = rows.length;
    const paged = rows.slice(skip, skip + limit);

    return res.json({
      items: paged,
      page,
      limit,
      total,
      hasMore: skip + paged.length < total,
    });
  } catch (err) {
    console.error("GET /assignments error:", err);
    return res
      .status(500)
      .json({ error: err.message || "Failed to load assignments list" });
  }
});



module.exports = router;
