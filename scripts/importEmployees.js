// scripts/importEmployees.js
const mongoose = require("mongoose");
const xlsx = require("xlsx");
const path = require("path");

const Employee = require("../models/Employee");

// apna Mongo URI yaha daalo
const MONGO_URI = "mongodb://127.0.0.1:27017/myClinic";

async function main() {
  await mongoose.connect(MONGO_URI);
  console.log("Mongo connected");

  // Excel file ka path
  const filePath = path.join(__dirname, "../data/employees.xlsx"); 
  const workbook = xlsx.readFile(filePath);
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];

  const rows = xlsx.utils.sheet_to_json(sheet);

  // Decide karo machineEmpId ka pattern:
  // Example: 1001 se start karein
  let nextId = 1001;

  const employeesToInsert = rows.map((row, index) => {
    const empId = nextId + index;

    return {
      serialNo: row["Sl No."],
      name: row["Name of the employee"],
      designation: row["Designation"],
      location: row["Location"],
      machineEmpId: empId,
    };
  });

  // Optional: dekh lo pehle se koi employee hai?
  const existingCount = await Employee.countDocuments();
  if (existingCount > 0) {
    console.warn("⚠️ Warning: Employees already exist in DB. Aborting to avoid duplicates.");
    process.exit(1);
  }

  await Employee.insertMany(employeesToInsert);
  console.log("✅ Employees inserted:", employeesToInsert.length);

  // Console pe quickly mapping dikha do (for giving to machine company)
  console.table(
    employeesToInsert.map((e) => ({
      machineEmpId: e.machineEmpId,
      name: e.name,
      designation: e.designation,
      location: e.location,
    }))
  );

  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
