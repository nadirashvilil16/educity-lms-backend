const User = require("../models/User");
const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const Grade = require("../models/Grade");
const Lecture = require("../models/Lecture");
const Course = require("../models/Course");
const Group = require("../models/Group");
const Task = require("../models/Task");
const asyncHandler = require("../utils/asyncHandler");
const { getAttendanceRate, getCourseProgress } = require("../services/progress.service");

const getDashboard = asyncHandler(async (req, res) => {
  const student = req.user;
  const now = new Date();

  const [attendance, progress, course, group, lectures, nextLecture, previousLecture] = await Promise.all([
    getAttendanceRate(student._id),
    getCourseProgress(student._id),
    student.courseId ? Course.findById(student.courseId).select("name") : null,
    student.groupId ? Group.findById(student.groupId).select("name") : null,
    student.groupId ? Lecture.find({ groupId: student.groupId }).sort("date") : [],
    student.groupId ? Lecture.findOne({ groupId: student.groupId, date: { $gte: now } }).sort("date") : null,
    student.groupId ? Lecture.findOne({ groupId: student.groupId, date: { $lt: now } }).sort("-date") : null,
  ]);

  res.json({
    firstName: student.firstName,
    lastName: student.lastName,
    avatarUrl: student.avatarUrl,
    courseId: student.courseId,
    groupId: student.groupId,
    courseName: course?.name || null,
    groupName: group?.name || null,
    attendance,
    progress,
    nextLecture,
    previousLecture,
    lectures,
  });
});

const updateProfile = asyncHandler(async (req, res) => {
  const update = {};
  if (req.body.firstName) update.firstName = req.body.firstName;
  if (req.body.lastName) update.lastName = req.body.lastName;
  if (req.file) update.avatarUrl = `/uploads/${req.file.filename}`;

  const student = await User.findByIdAndUpdate(req.user._id, update, { new: true });
  res.json({ firstName: student.firstName, lastName: student.lastName, avatarUrl: student.avatarUrl });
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
  if (assignment.dueDate < new Date()) return res.status(400).json({ message: "ჩაბარების ვადა ამოწურულია" });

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

const listTasks = asyncHandler(async (req, res) => {
  res.json(await Task.find({ studentId: req.user._id }).sort("-createdAt"));
});

const createTask = asyncHandler(async (req, res) => {
  const task = await Task.create({ studentId: req.user._id, title: req.body.title });
  res.status(201).json(task);
});

const updateTask = asyncHandler(async (req, res) => {
  const update = {};
  if (typeof req.body.title === "string") update.title = req.body.title;
  if (typeof req.body.completed === "boolean") update.completed = req.body.completed;
  if (typeof req.body.starred === "boolean") update.starred = req.body.starred;

  const task = await Task.findOneAndUpdate({ _id: req.params.id, studentId: req.user._id }, update, { new: true });
  if (!task) return res.status(404).json({ message: "Task not found" });
  res.json(task);
});

const deleteTask = asyncHandler(async (req, res) => {
  const task = await Task.findOneAndDelete({ _id: req.params.id, studentId: req.user._id });
  if (!task) return res.status(404).json({ message: "Task not found" });
  res.json({ message: "Deleted" });
});

module.exports = {
  getDashboard,
  updateProfile,
  listAssignments,
  submitAssignment,
  getAttendance,
  getGrades,
  listTasks,
  createTask,
  updateTask,
  deleteTask,
};
