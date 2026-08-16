// local dev only: node scripts/seedStudentDemo.js
// creates a teacher, course, group, student, lectures, attendance, and an assignment
// so the student dashboard has real data to render instead of the empty state.
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");
const Course = require("../models/Course");
const Group = require("../models/Group");
const Lecture = require("../models/Lecture");
const Attendance = require("../models/Attendance");
const Assignment = require("../models/Assignment");

const DAY = 24 * 60 * 60 * 1000;

async function upsertUser(data) {
  let user = await User.findOne({ email: data.email });
  if (!user) user = await User.create(data);
  return user;
}

async function seed() {
  await connectDB();

  const teacher = await upsertUser({
    role: "teacher",
    firstName: "გიორგი",
    lastName: "მელაძე",
    email: "teacher.demo@educity.ge",
    password: "password123",
  });

  let course = await Course.findOne({ name: "UI/UX დიზაინი" });
  if (!course) {
    course = await Course.create({
      name: "UI/UX დიზაინი",
      description: "აპლიკაციებისა და ვებ-გვერდების ინტერფეისის დიზაინი",
      durationWeeks: 12,
      totalLectures: 24,
      teacherId: teacher._id,
    });
  }

  let group = await Group.findOne({ name: "მეორე", courseId: course._id });
  if (!group) {
    group = await Group.create({
      name: "მეორე",
      courseId: course._id,
      teacherId: teacher._id,
      schedule: [{ day: "Monday", startTime: "18:00", endTime: "20:00" }],
    });
  }

  const student = await upsertUser({
    role: "student",
    firstName: "ანა",
    lastName: "ახმეტელი",
    email: "student.demo@educity.ge",
    password: "password123",
    courseId: course._id,
    groupId: group._id,
    status: "active",
    startDate: new Date(Date.now() - 100 * DAY),
  });

  if (!group.studentIds.some((id) => String(id) === String(student._id))) {
    group.studentIds.push(student._id);
    await group.save();
  }

  const existingLectures = await Lecture.countDocuments({ groupId: group._id });
  if (existingLectures === 0) {
    const lectures = [];
    // 16 completed lectures over the past ~8 weeks
    for (let i = 16; i >= 1; i--) {
      lectures.push({
        groupId: group._id,
        date: new Date(Date.now() - i * 3.5 * DAY),
        title: `ლექცია ${17 - i}`,
        order: 17 - i,
        isCompleted: true,
      });
    }
    // 3 upcoming lectures
    const upcomingTopics = ["აპლიკაციის ინტერფეისი დიზაინი", "დიზაინ სისტემები", "პროტოტიპირება"];
    for (let i = 0; i < 3; i++) {
      lectures.push({
        groupId: group._id,
        date: new Date(Date.now() + (i * 3.5 + 2) * DAY),
        title: "UI/UX დიზაინი",
        topic: upcomingTopics[i],
        order: 17 + i,
        isCompleted: false,
      });
    }
    const created = await Lecture.insertMany(lectures);

    const completedLectures = created.filter((l) => l.isCompleted);
    const attendanceDocs = completedLectures.map((lecture, index) => ({
      lectureId: lecture._id,
      groupId: group._id,
      studentId: student._id,
      status: index % 6 === 5 ? "absent" : "present", // ~87% attendance
      markedBy: teacher._id,
    }));
    await Attendance.insertMany(attendanceDocs);
  }

  const existingAssignments = await Assignment.countDocuments({ groupId: group._id });
  if (existingAssignments === 0) {
    await Assignment.create([
      {
        groupId: group._id,
        teacherId: teacher._id,
        title: "dashboard UX wireframe",
        description: "შექმენით სტუდენტის დემო-გვერდის სტრუქტურა",
        dueDate: new Date(Date.now() + 5 * DAY),
      },
      {
        groupId: group._id,
        teacherId: teacher._id,
        title: "Color Palette & Typography",
        description: "შეარჩიეთ ფერთა პალიტრა და ტიპოგრაფია პროექტისთვის",
        dueDate: new Date(Date.now() - 3 * DAY),
      },
    ]);
  }

  console.log("Seed complete. Log in as:");
  console.log("  student.demo@educity.ge / password123");

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
