const User = require("../models/User");
const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const Grade = require("../models/Grade");
const Lecture = require("../models/Lecture");
const Attendance = require("../models/Attendance");
const asyncHandler = require("../utils/asyncHandler");
const { getAttendanceRate, getCourseProgress } = require("../services/progress.service");

// every handler resolves the parent's child first — a parent can only ever see childId's data
async function requireChild(req, res) {
  const child = await User.findById(req.user.childId);
  if (!child) res.status(404).json({ message: "Linked student not found" });
  return child;
}

const getDashboard = asyncHandler(async (req, res) => {
  const child = await requireChild(req, res);
  if (!child) return;

  const [attendance, progress, nextLecture] = await Promise.all([
    getAttendanceRate(child._id),
    getCourseProgress(child._id),
    Lecture.findOne({ groupId: child.groupId, date: { $gte: new Date() } }).sort("date"),
  ]);

  res.json({
    childName: `${child.firstName} ${child.lastName}`,
    courseId: child.courseId,
    attendance,
    progress,
    nextLecture,
  });
});

const getAttendance = asyncHandler(async (req, res) => {
  const child = await requireChild(req, res);
  if (!child) return;

  res.json(await Attendance.find({ studentId: child._id }).populate("lectureId"));
});

const getAssignments = asyncHandler(async (req, res) => {
  const child = await requireChild(req, res);
  if (!child) return;

  const assignments = await Assignment.find({ groupId: child.groupId }).sort("dueDate");
  const submissions = await Submission.find({ studentId: child._id });
  const bySubmission = new Map(submissions.map((s) => [String(s.assignmentId), s]));

  res.json(assignments.map((a) => ({ ...a.toObject(), submission: bySubmission.get(String(a._id)) || null })));
});

const getGrades = asyncHandler(async (req, res) => {
  const child = await requireChild(req, res);
  if (!child) return;

  const [submissions, grades] = await Promise.all([
    Submission.find({ studentId: child._id, status: { $ne: "pending" } }).populate("assignmentId"),
    Grade.find({ studentId: child._id }),
  ]);

  const scores = [...submissions.map((s) => s.score), ...grades.map((g) => g.score)].filter((s) => s != null);
  const average = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;

  res.json({ submissions, grades, average: Math.round(average * 100) / 100 });
});

module.exports = { getDashboard, getAttendance, getAssignments, getGrades };
