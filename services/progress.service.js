const Attendance = require("../models/Attendance");
const Lecture = require("../models/Lecture");
const Course = require("../models/Course");
const User = require("../models/User");

// present lectures / lectures held so far for the student's group
async function getAttendanceRate(studentId) {
  const student = await User.findById(studentId);
  if (!student?.groupId) return { attended: 0, held: 0, percentage: 0 };

  const held = await Lecture.countDocuments({ groupId: student.groupId, isCompleted: true });
  const attended = await Attendance.countDocuments({ studentId, status: "present" });

  return { attended, held, percentage: held ? Math.round((attended / held) * 100) : 0 };
}

// completed lectures / totalLectures on the course
async function getCourseProgress(studentId) {
  const student = await User.findById(studentId);
  if (!student?.courseId || !student?.groupId) return { completed: 0, total: 0, percentage: 0 };

  const course = await Course.findById(student.courseId);
  const completed = await Lecture.countDocuments({ groupId: student.groupId, isCompleted: true });
  const total = course?.totalLectures || 0;

  return { completed, total, percentage: total ? Math.round((completed / total) * 100) : 0 };
}

module.exports = { getAttendanceRate, getCourseProgress };
