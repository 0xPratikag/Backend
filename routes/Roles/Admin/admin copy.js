const express = require("express");
const authenticateUser = require("../../../middleware/authMiddleware");
const router = express.Router();
// 🔒 Auth required for all routes
router.use(authenticateUser);
const { toWords } = require("number-to-words");
const Case = require("../../../models/Roles/Admin/Case");
const Service = require("../../../models/Roles/Admin/Service");
const Invite = require("../../../models/Roles/Admin/Invite");
const { google } = require("googleapis");
const Billing = require("../../../models/Roles/Admin/Billing");
const Transaction = require("../../../models/Roles/Admin/Transaction");
const Invoice = require("../../../models/Roles/Admin/Invoice");
const crypto = require("crypto");
const razorpay = require("../../../utils/razorpay");
const { v4: uuidv4 } = require("uuid");
const { default: mongoose } = require("mongoose");
const SubRole = require("../../../models/Roles/Admin/SubRolesPermissions/SubRole");
const Role = require("../../../models/Role");
const { sendInviteMail } = require("../../../utils/Email/sendInviteMail");
const ScheduledMeeting = require("../../../models/Roles/Admin/ScheduledMeeting");
// inside your admin router file
const { normalizeBill } = require("../../../utils/normalizeBill");

const authClient = require("../../../utils/googleAuth"); // ✅ import auth client
// Load service account credentials
// from admin.js
const credentials = require("../../../utils/hotelbooking-app-1d34f-ed108df66382.json");
const oauth2Client = require("../../../utils/googleAuth");
const {
  sendMeetingScheduledMail,
} = require("../../../utils/Email/sendMeetingScheduledMail");

const checkEmailExists = require("../../../utils/checkEmailExists");

// const oauth2Client = require("../../utils/googleAuth"); // Adjust path if needed

const SCOPES = ["https://www.googleapis.com/auth/calendar"];
const googleAuth = new google.auth.GoogleAuth({
  credentials,
  scopes: SCOPES,
});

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
    const pendingBills = await Billing.countDocuments({ adminId, payment_status: "pending" });
    const partialBills = await Billing.countDocuments({ adminId, payment_status: "partial" });
    const paidBills = await Billing.countDocuments({ adminId, payment_status: "paid" });

    // Recent Transactions (last 5)
    const recentTransactions = await Transaction.find({ adminId })
      .populate("billingId", "bill_date total_amount")
      .populate("caseId", "p_id patient_name")
      .sort({ createdAt: -1 })
      .limit(5);

    // Revenue per month (last 6 months)
    const revenueStats = await Transaction.aggregate([
      { $match: { adminId: new mongoose.Types.ObjectId(adminId), status: "success" } },
      {
        $group: {
          _id: { month: { $month: "$createdAt" }, year: { $year: "$createdAt" } },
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

const numberToWords = (amount) => {
  return toWords(amount).replace(/\b\w/g, (c) => c.toUpperCase());
};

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

    const results = await Case.find(filter).sort({ createdAt: -1 }).limit(50).lean();
    res.status(200).json(results);
  } catch (err) {
    console.error("search-cases error:", err);
    res.status(500).json({ error: err.message });
  }
});



router.post("/create-cases", async (req, res) => {
  const adminId = req.user.id;

  try {
    const {
      patient_name,
      patient_phone,
      patient_phone_alt, // ⬅️ NEW
      gender,
      dob,
      age,
      joining_date,
      grant_app_access,
      address,
      case_type,           // now optional
      description,
      therapies = [],
      conditions = [],
      other_details = {},
    } = req.body;

    // Basic validation (case_type removed)
    if (!patient_name || !patient_phone || !dob  || !joining_date) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    // Generate unique Patient ID
    const p_id = await generateUniquePid();

    const caseData = {
      p_id, // ⬅️ persist
      patient_name,
      patient_phone,
      patient_phone_alt, // ⬅️ persist
      gender,
      dob,
      age,
      joining_date,
      grant_app_access: !!grant_app_access,
      address,
      case_type, // optional
      description,
      therapies,
      conditions,
      other_details,
      adminId,
      created_by: req.user._id,
    };

    const createdCase = await Case.create(caseData);
    res.status(201).json(createdCase);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});


router.get("/view-cases", async (req, res) => {
  try {
    const cases = await Case.find().sort({ createdAt: -1 }); // newest first
    res.status(200).json(cases);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/view-case/:id", async (req, res) => {
  try {
    const caseData = await Case.findById(req.params.id);
    if (!caseData) return res.status(404).json({ error: "Case not found" });
    res.json(caseData);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ✅ Update Case API
router.patch("/update-case/:id", async (req, res) => {
  try {
    const { id } = req.params;

    const updateFields = {
      ...req.body,
      updatedAt: new Date(),
    };

    const updatedCase = await Case.findByIdAndUpdate(id, updateFields, {
      new: true,
      runValidators: true,
    });

    if (!updatedCase) {
      return res.status(404).json({ error: "Case not found" });
    }

    res.status(200).json(updatedCase);
  } catch (err) {
    console.error("Update case error:", err);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
// Generate Bill API
router.post('/bills', async (req, res) => {
  try {
    const {
      case_id,
      bill_date,
      due_date = null,
      items = [],
      summary = {},
      notes = ''
    } = req.body || {};

    if (!case_id)    return res.status(400).json({ message: 'case_id is required' });
    if (!bill_date)  return res.status(400).json({ message: 'bill_date is required' });
    if (!Array.isArray(items) || items.length === 0)
      return res.status(400).json({ message: 'At least one line item is required' });

    const parsedBillDate = new Date(bill_date);
    const parsedDueDate  = due_date ? new Date(due_date) : null;
    if (parsedDueDate && parsedDueDate < parsedBillDate) {
      return res.status(400).json({ message: 'due_date cannot be before bill_date' });
    }

    // Sanitize & recompute on the server
    const line_items = items.map((i) => {
      const description = String(i.description || '').trim();
      const quantity = Number(i.quantity) || 0;
      const rate = Number(i.rate) || 0;
      const amount = round2(quantity * rate);
      if (!description || quantity <= 0 || rate < 0) {
        throw new Error('Each item needs a description, quantity > 0, and a non-negative rate');
      }
      return { description, quantity, rate, amount };
    });

    const subtotal = round2(line_items.reduce((s, li) => s + li.amount, 0));
    const tax_percent = Number(summary.tax_percent) || 0;
    const discount_percent = Number(summary.discount_percent) || 0;
    const tax_amount = round2((subtotal * tax_percent) / 100);
    const discount_amount = round2((subtotal * discount_percent) / 100);
    const grand_total = round2(Math.max(0, subtotal + tax_amount - discount_amount));

    const doc = await Billing.create({
      adminId: req.user.id,
      caseId: case_id,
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
      // payment_status defaults to 'pending'
    });

    return res.status(201).json({ bill_id: doc._id });
  } catch (err) {
    console.error('Create bill error:', err);
    const msg = err?.message || 'Failed to create bill';
    return res.status(400).json({ message: msg });
  }
});

// GET: /view-bills
router.get("/view-bills", async (req, res) => {
  try {
    const billsRaw = await Billing.find({ adminId: req.user.id })
      .populate("caseId")
      .populate("adminId")
      .lean();

    const bills = billsRaw.map(normalizeBill);
    res.status(200).json(bills);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// GET: /view-bill/:id
router.get("/view-bill/:id", async (req, res) => {
  try {
    const billRaw = await Billing.findById(req.params.id)
      .populate("caseId")
      .populate("adminId")
      .lean();

    if (!billRaw) return res.status(404).json({ message: "Bill not found" });

    const bill = normalizeBill(billRaw);
    res.status(200).json(bill);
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
      services:  (billing.line_items || []).map(li => ({ name: li.description, cost: li.amount })),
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
      services: (billing.line_items || []).map(li => ({ name: li.description, cost: li.amount })),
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
    .populate("billingId" , "_id bill_date patient_name")
    .populate("caseId" , "p_id" )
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
.populate("billingId" , "_id bill_date patient_name")
    .populate("caseId" , "p_id" );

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

module.exports = router;
