invoice.js// server/routes/invoice.js
const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();

const Invoice = require("../models/Invoice");
const Transaction = require("../models/Transaction");
const Billing = require("../models/Billing");
const Case = require("../models/Case");

/* ---------- helpers ---------- */
// Indian number words (crore/lakh/thousand/hundred)
function _belowThousand(n) {
  const ones = [
    "", "One","Two","Three","Four","Five","Six","Seven","Eight","Nine",
    "Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"
  ];
  const tens = ["", "", "Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];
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
  const crore = Math.floor(n / 10000000); n %= 10000000;
  const lakh = Math.floor(n / 100000); n %= 100000;
  const thousand = Math.floor(n / 1000); n %= 1000;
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

/* ---------- EXISTING: by-transaction (fixed) ---------- */
router.get("/invoice/by-transaction/:transactionId", async (req, res) => {
  try {
    const { transactionId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(transactionId)) {
      return res.status(400).json({ error: "Invalid transaction ID" });
    }

    const receipt = await Invoice.findOne({ transactionId, kind: "receipt" }).lean();
    const txn = await Transaction.findById(transactionId).lean();
    if (!receipt || !txn) return res.status(404).json({ error: "Receipt not found" });

    const billing = await Billing.findById(txn.billingId).lean();
    const patient = await Case.findById(txn.caseId).lean();
    if (!billing || !patient) return res.status(404).json({ error: "Data not found" });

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
        date: new Date(receipt.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }),
        kind: receipt.kind, // 'receipt'
        status: receipt.status,
        notes: receipt.notes || null,
        totalAmount: receipt.totalAmount,
        amountInWords: amountInWordsINR(receipt.totalAmount),
        services: (receipt.services || []).map(s => ({
          name: s.name,
          cost: s.cost,
          hsn: "9993",
          gstRate: 0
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
        services: (billing.line_items || []).map(li => ({ name: li.description, cost: li.amount })),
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
      declaration: "We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.",
      jurisdiction: "DHANBAD",
      signature: "for INDIA THERAPY CENTRE",
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

/* ---------- NEW: by-case (latest successful txn for the case) ---------- */
router.get("/invoice/by-case/:caseId", async (req, res) => {
  try {
    const { caseId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(caseId)) {
      return res.status(400).json({ error: "Invalid case ID" });
    }

    // latest successful transaction for this case
    const txn = await Transaction.findOne({ caseId, status: "success" })
      .sort({ createdAt: -1 })
      .lean();
    if (!txn) return res.status(404).json({ error: "No successful transaction found for this case" });

    // optional: you could accept ?billingId=:id to force a billing
    const billing = await Billing.findById(txn.billingId).lean();
    const patient = await Case.findById(caseId).lean();
    if (!billing || !patient) return res.status(404).json({ error: "Data not found" });

    // prefer stored receipt; else synthesize from txn/billing
    let receipt = await Invoice.findOne({ transactionId: txn._id, kind: "receipt" }).lean();
    if (!receipt) {
      const total = Number(txn.amount || billing?.summary?.grand_total || 0);
      receipt = {
        invoiceNumber: `ITC-${String(txn._id).slice(-6).toUpperCase()}`,
        createdAt: txn.createdAt,
        kind: "receipt",
        status: txn.status,
        notes: billing?.notes || null,
        totalAmount: total,
        services: (billing.line_items || []).map(li => ({ name: li.description, cost: Number(li.amount || 0) })),
      };
    }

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
        number: receipt.invoiceNumber,
        date: new Date(receipt.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }),
        kind: receipt.kind,
        status: receipt.status,
        notes: receipt.notes || null,
        totalAmount: receipt.totalAmount,
        amountInWords: amountInWordsINR(receipt.totalAmount),
        services: (receipt.services || []).map(s => ({ name: s.name, cost: s.cost, hsn: "9993", gstRate: 0 })),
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
        services: (billing.line_items || []).map(li => ({ name: li.description, cost: li.amount })),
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
      declaration: "We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.",
      jurisdiction: "DHANBAD",
      signature: "for INDIA THERAPY CENTRE",
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
