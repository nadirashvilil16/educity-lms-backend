// local dev only: node scripts/cleanupPaginationTestData.js
// reverses everything scripts/seedPaginationTestData.js created.
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");
const Course = require("../models/Course");
const Group = require("../models/Group");
const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const Enrollment = require("../models/Enrollment");

const TARGET_GROUP_ID = "6a81ba3ac8212c7a13fc7586";

async function cleanup() {
  await connectDB();

  const students = await User.find({ role: "student", email: /^test\.student\d+@educity\.ge$/ });
  const teachers = await User.find({ role: "teacher", email: /^test\.teacher\d+@educity\.ge$/ });
  const parents = await User.find({ role: "parent", email: /^test\.parent\d+@educity\.ge$/ });

  const studentIds = students.map((s) => s._id);

  // undo the roster-padding on the target group
  await Group.updateOne({ _id: TARGET_GROUP_ID }, { $pull: { studentIds: { $in: studentIds } } });
  await Enrollment.deleteMany({ studentId: { $in: studentIds } });

  // the >10 assignments seeded onto the target group's lecture day
  const assignmentResult = await Assignment.deleteMany({ title: /^სატესტო დავალება/ });
  await Submission.deleteMany({ studentId: { $in: studentIds } });

  const testCourses = await Course.find({ name: /^ტესტკურსი \d+$/ });
  const testGroups = await Group.find({ name: /^ტესტჯგუფი \d+$/ });

  await Group.deleteMany({ _id: { $in: testGroups.map((g) => g._id) } });
  await Course.deleteMany({ _id: { $in: testCourses.map((c) => c._id) } });

  await User.deleteMany({ _id: { $in: parents.map((p) => p._id) } });
  await User.deleteMany({ _id: { $in: teachers.map((t) => t._id) } });
  await User.deleteMany({ _id: { $in: studentIds } });

  console.log(`Deleted: ${students.length} students, ${teachers.length} teachers, ${parents.length} parents, ${testCourses.length} courses, ${testGroups.length} groups, ${assignmentResult.deletedCount} assignments.`);
  console.log("Cleanup complete.");

  await mongoose.disconnect();
}

cleanup().catch((err) => {
  console.error(err);
  process.exit(1);
});
