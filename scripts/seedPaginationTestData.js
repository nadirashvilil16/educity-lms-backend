// local dev only: node scripts/seedPaginationTestData.js
// creates >10 records of every kind (students, teachers, parents, courses, groups)
// so the admin panel's pagination can actually be exercised across multiple pages.
// also pads one specific group's roster and adds >10 assignments dated to match one
// of its lectures, so the attendance drill-down's dual (students/assignments) paging
// on a single lecture page has something to page through too.
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");
const Course = require("../models/Course");
const Group = require("../models/Group");
const Lecture = require("../models/Lecture");
const Assignment = require("../models/Assignment");
const Enrollment = require("../models/Enrollment");

const COUNT = 12;
// the group/lecture referenced directly in admin testing (educity-lms-admin dev data)
const TARGET_GROUP_ID = "6a81ba3ac8212c7a13fc7586";
const TARGET_LECTURE_ID = "6a81ba3ac8212c7a13fc759d";

async function upsertUser(data) {
  let user = await User.findOne({ email: data.email });
  if (!user) user = await User.create(data);
  return user;
}

async function seed() {
  await connectDB();

  // ---- students ----
  const students = [];
  for (let i = 1; i <= COUNT; i++) {
    const n = String(i).padStart(2, "0");
    students.push(
      await upsertUser({
        role: "student",
        firstName: `ტესტსტუდენტი${n}`,
        lastName: `გვარი${n}`,
        email: `test.student${n}@educity.ge`,
        password: "password123",
        region: "თბილისი",
        birthDate: new Date(2000, 0, i),
        status: "active",
      })
    );
  }
  console.log(`students: ${students.length} ensured`);

  // ---- teachers ----
  const teachers = [];
  for (let i = 1; i <= COUNT; i++) {
    const n = String(i).padStart(2, "0");
    teachers.push(
      await upsertUser({
        role: "teacher",
        firstName: `ტესტლექტორი${n}`,
        lastName: `გვარი${n}`,
        email: `test.teacher${n}@educity.ge`,
        password: "password123",
        region: "თბილისი",
      })
    );
  }
  console.log(`teachers: ${teachers.length} ensured`);

  // ---- courses + groups (1:1, so both lists get >10 rows) ----
  const groups = [];
  for (let i = 1; i <= COUNT; i++) {
    const n = String(i).padStart(2, "0");
    let course = await Course.findOne({ name: `ტესტკურსი ${n}` });
    if (!course) {
      course = await Course.create({
        name: `ტესტკურსი ${n}`,
        description: "სატესტო კურსი გვერდების ტესტირებისთვის",
        durationWeeks: 8,
        totalLectures: 16,
      });
    }
    let group = await Group.findOne({ name: `ტესტჯგუფი ${n}`, courseId: course._id });
    if (!group) {
      group = await Group.create({ name: `ტესტჯგუფი ${n}`, courseId: course._id, teacherId: teachers[i - 1]._id });
    }
    groups.push(group);
  }
  console.log(`courses+groups: ${groups.length} ensured`);

  // ---- parents: a few linked, most unlinked (to test the unlinked-first sort) ----
  const LINKED_COUNT = 3;
  for (let i = 1; i <= COUNT; i++) {
    const n = String(i).padStart(2, "0");
    const linkedChild = i <= LINKED_COUNT ? students[i - 1] : null;
    const parent = await upsertUser({
      role: "parent",
      firstName: `ტესტმშობელი${n}`,
      lastName: `გვარი${n}`,
      email: `test.parent${n}@educity.ge`,
      password: "password123",
      childId: linkedChild?._id,
    });
    if (linkedChild && String(parent.childId) !== String(linkedChild._id)) {
      parent.childId = linkedChild._id;
      await parent.save();
    }
    if (linkedChild) {
      await User.updateOne({ _id: linkedChild._id }, { parentId: parent._id });
    }
  }
  console.log(`parents: ${COUNT} ensured (${LINKED_COUNT} linked, ${COUNT - LINKED_COUNT} unlinked)`);

  // ---- pad the target group's roster past 10 students (for lecture-detail pagination) ----
  const targetGroup = await Group.findById(TARGET_GROUP_ID);
  if (targetGroup) {
    const toEnroll = students.slice(0, COUNT);
    await Promise.all(
      toEnroll.map((s) =>
        Enrollment.updateOne(
          { studentId: s._id, groupId: targetGroup._id },
          { studentId: s._id, courseId: targetGroup.courseId, groupId: targetGroup._id, status: "active" },
          { upsert: true }
        )
      )
    );
    await Group.updateOne({ _id: targetGroup._id }, { $addToSet: { studentIds: { $each: toEnroll.map((s) => s._id) } } });
    console.log(`target group ${TARGET_GROUP_ID}: roster padded with ${toEnroll.length} students`);
  } else {
    console.log(`target group ${TARGET_GROUP_ID} not found — skipping roster padding`);
  }

  // ---- >10 assignments on the target lecture's exact day (for assignments pagination) ----
  const targetLecture = await Lecture.findById(TARGET_LECTURE_ID);
  if (targetGroup && targetLecture) {
    const dayStart = new Date(targetLecture.date);
    dayStart.setHours(0, 0, 0, 0);
    const stampWithinDay = new Date(dayStart.getTime() + 10 * 60 * 60 * 1000); // 10:00 local, same day

    const existing = await Assignment.countDocuments({ groupId: targetGroup._id, createdAt: { $gte: dayStart, $lt: new Date(dayStart.getTime() + 86400000) } });
    const teacherId = targetGroup.teacherId || teachers[0]._id;
    const toCreate = Math.max(0, COUNT + 1 - existing);
    for (let i = 0; i < toCreate; i++) {
      const n = String(i + 1).padStart(2, "0");
      const assignment = await Assignment.create({
        groupId: targetGroup._id,
        teacherId,
        title: `სატესტო დავალება ${n}`,
        description: "სატესტო დავალება გვერდების ტესტირებისთვის",
        dueDate: new Date(targetLecture.date.getTime() + 7 * 86400000),
      });
      // Mongoose's timestamps plugin silently strips createdAt from update payloads
      // (it only allows setting it on insert) — go through the raw collection instead
      await Assignment.collection.updateOne({ _id: assignment._id }, { $set: { createdAt: stampWithinDay } });
    }
    console.log(`assignments on lecture ${TARGET_LECTURE_ID}'s day: ${toCreate} created (${existing} already existed)`);
  } else {
    console.log(`target lecture ${TARGET_LECTURE_ID} not found — skipping assignment seeding`);
  }

  console.log("Pagination test data seed complete.");
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
