// seeds/seedEmployees.js
require("dotenv").config();
const mongoose = require("mongoose");
const path = require("path");
const xlsx = require("xlsx");

const Employee = require("../models/Employee");
const Role = require("../models/Role");

// Mongo URI
const MONGODB_URI =
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/myClinic";

// Excel file ka path
const EXCEL_PATH = path.join(__dirname, "../data/employees.xlsx");

// machineEmpId start value
const BASE_MACHINE_ID = 1001;

// LOCATION -> "JN" (Jagjivan Nagar -> JN)
function makeLocationCode(location) {
  if (!location) return "XX";

  const cleaned = String(location)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, "");

  const words = cleaned.split(/\s+/).filter(Boolean);

  if (words.length === 0) return "XX";
  if (words.length === 1) {
    // Single word: JAMTARA -> JA
    return words[0].slice(0, 2);
  }

  // Multiple words: Jagjivan Nagar -> JN
  return words[0][0] + words[1][0];
}

// Final EMP ID: EMP + locCode + uniqueNumber  -> e.g. EMPJN1003
function buildEmployeeId({ location, uniqueNumber }) {
  const locCode = makeLocationCode(location); // JN
  const unique = String(uniqueNumber);        // 1003
  return `EMP${locCode}${unique}`;            // EMPJN1003
}

// Excel "Designation" -> Role.name mapping
const DESIGNATION_ROLE_MAP = {
  principal: "principal",
  teacher: "teacher",
  admin: "admin",
  accountant: "accountant",
  "assit therapist": "assistant_therapist",
  "assistant therapist": "assistant_therapist",
  cleaner: "cleaner",
  "clinical psychologist": "clinical_psychologist",
  gardner: "gardener",
  gardener: "gardener",
  guard: "guard",
  hr: "hr",
  "house keeping": "house_keeping",
  "night guard": "night_guard",
  "occupational therapist": "occupational_therapist",
  physiotherapist: "physiotherapist",
  "project manager": "project_manager",
  psyotherapist: "psychotherapist",
  psychotherapist: "psychotherapist",
  sbi: "sbi",
  "speech therapist": "speech_therapist",
  "sports teacher": "sports_teacher",
  supervisor: "supervisor",
};

function mapDesignationToRoleName(designation) {
  if (!designation) return null;
  const key = String(designation).trim().toLowerCase();
  return DESIGNATION_ROLE_MAP[key] || null;
}

async function seedEmployees() {
  try {
    console.log("📦 Reading Excel from:", EXCEL_PATH);

    const workbook = xlsx.readFile(EXCEL_PATH);

    // just debug ke liye, dekhne ko konsa sheet name hai:
    console.log("📑 SheetNames:", workbook.SheetNames);

    const sheetName = workbook.SheetNames[0];
    if (!sheetName) {
      console.error("⚠️ No sheet found in Excel file");
      process.exit(1);
    }

    const sheet = workbook.Sheets[sheetName];
    const rows = xlsx.utils.sheet_to_json(sheet); // [{ Sl No., Name of the employee, Designation, Location }, ...]

    if (!rows.length) {
      console.log("⚠️ Excel file empty ya parse nahi ho paayi");
      return process.exit(0);
    }

    console.log("🔗 Connecting MongoDB...");
    await mongoose.connect(MONGODB_URI);
    console.log("✅ Mongo connected:", MONGODB_URI);

    // Pehle se existing employees hatao (safe kyunki abhi blank hai)
    await Employee.deleteMany({});
    console.log("🧹 Cleared Employee collection");

    // Excel se jitne unique designation hain unke Role fetch karne ke liye set banaao
    const roleKeysSet = new Set();
    rows.forEach((row) => {
      const roleKey = mapDesignationToRoleName(row["Designation"]);
      if (roleKey) roleKeysSet.add(roleKey);
    });

    const roleKeys = Array.from(roleKeysSet);
    console.log("🔍 Role keys from designations:", roleKeys);

    // DB se existing roles nikaalo
    const roles = await Role.find({ name: { $in: roleKeys } });
    const roleMap = {};
    roles.forEach((r) => {
      roleMap[r.name] = r._id;
    });

    console.log("✅ Found roles in DB:", Object.keys(roleMap));

    // Ab Employee docs banao
    const employeesToInsert = rows.map((row, index) => {
      const name = row["Name of the employee"];
      const designation = row["Designation"];
      const location = row["Location"];

      const machineEmpId = BASE_MACHINE_ID + index; // 1001, 1002, ...

      const EmployeId = buildEmployeeId({
        location,
        uniqueNumber: machineEmpId,
      }); // e.g. EMPJN1003

      const roleKey = mapDesignationToRoleName(designation);
      const roleId = roleKey ? roleMap[roleKey] : undefined;

      return {
        EmployeId,
        name,
        location,
        machineEmpId,
        role: roleId,
      };
    });

    const created = await Employee.insertMany(employeesToInsert);

    console.log(`✅ Inserted ${created.length} employees`);
    created.slice(0, 5).forEach((e) => {
      console.log(
        `- ${e.EmployeId} (${e.name}) | machineEmpId=${e.machineEmpId}`
      );
    });

    await mongoose.disconnect();
    console.log("🔌 Disconnected from MongoDB");
    process.exit(0);
  } catch (err) {
    console.error("❌ Error seeding employees:", err);
    process.exit(1);
  }
}

seedEmployees();
