// one-off: node scripts/migrateEnrollments.js
// backfills an Enrollment doc for every student that still only has the
// legacy single User.courseId/groupId set, so multi-course code paths have
// real data to work with. Safe to re-run (skips students who already have one).
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");
const Enrollment = require("../models/Enrollment");

async function migrate() {
  await connectDB();

  const students = await User.find({ role: "student", courseId: { $ne: null }, groupId: { $ne: null } });
  let created = 0;

  for (const student of students) {
    const exists = await Enrollment.findOne({ studentId: student._id, groupId: student.groupId });
    if (exists) continue;

    await Enrollment.create({
      studentId: student._id,
      courseId: student.courseId,
      groupId: student.groupId,
      startDate: student.startDate,
      status: student.status || "active",
    });
    created++;
  }

  console.log(`Migrated ${created} enrollment(s) from ${students.length} student(s) checked.`);
  await mongoose.disconnect();
}

migrate().catch((err) => {
  console.error(err);
  process.exit(1);
});
