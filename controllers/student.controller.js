const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const Grade = require("../models/Grade");
const Lecture = require("../models/Lecture");
const asyncHandler = require("../utils/asyncHandler");
const { getAttendanceRate, getCourseProgress } = require("../services/progress.service");

const getDashboard = asyncHandler(async (req, res) => {
  const student = req.user;
  const [attendance, progress, nextLecture] = await Promise.all([
    getAttendanceRate(student._id),
    getCourseProgress(student._id),
    Lecture.findOne({ groupId: student.groupId, date: { $gte: new Date() } }).sort("date"),
  ]);

  res.json({
    firstName: student.firstName,
    lastName: student.lastName,
    avatarUrl: student.avatarUrl,
    courseId: student.courseId,
    groupId: student.groupId,
    attendance,
    progress,
    nextLecture,
  });
});

const listAssignments = asyncHandler(async (req, res) => {
  const assignments = await Assignment.find({ groupId: req.user.groupId }).sort("dueDate");
  const submissions = await Submission.find({ studentId: req.user._id });

  const bySubmission = new Map(submissions.map((s) => [String(s.assignmentId), s]));
  res.json(assignments.map((a) => ({ ...a.toObject(), submission: bySubmission.get(String(a._id)) || null })));
});

const submitAssignment = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findOne({ _id: req.params.id, groupId: req.user.groupId });
  if (!assignment) return res.status(404).json({ message: "Assignment not found" });

  const fileUrl = req.file ? `/uploads/${req.file.filename}` : req.body.fileUrl;

  const submission = await Submission.findOneAndUpdate(
    { assignmentId: assignment._id, studentId: req.user._id },
    { fileUrl, submittedAt: new Date(), status: "pending" },
    { upsert: true, new: true }
  );

  res.status(201).json(submission);
});

const getAttendance = asyncHandler(async (req, res) => {
  res.json(await getAttendanceRate(req.user._id));
});

const getGrades = asyncHandler(async (req, res) => {
  const [submissions, grades] = await Promise.all([
    Submission.find({ studentId: req.user._id, status: { $ne: "pending" } }).populate("assignmentId"),
    Grade.find({ studentId: req.user._id }),
  ]);

  const scores = [...submissions.map((s) => s.score), ...grades.map((g) => g.score)].filter((s) => s != null);
  const average = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;

  res.json({ submissions, grades, average: Math.round(average * 100) / 100 });
});

module.exports = { getDashboard, listAssignments, submitAssignment, getAttendance, getGrades };
