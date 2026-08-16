const User = require("../models/User");
const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const Grade = require("../models/Grade");
const Lecture = require("../models/Lecture");
const Course = require("../models/Course");
const Group = require("../models/Group");
const Task = require("../models/Task");
const Enrollment = require("../models/Enrollment");
const asyncHandler = require("../utils/asyncHandler");
const { getAttendanceRate, getCourseProgress } = require("../services/progress.service");

// a student can now be enrolled in more than one course; every endpoint that
// used to read student.courseId/groupId directly resolves the relevant
// enrollment instead (?groupId= to pick one, otherwise the first active one).
// legacy students without any Enrollment doc fall back to their single
// courseId/groupId fields so nothing breaks pre-migration.
async function resolveEnrollment(student, requestedGroupId) {
  if (requestedGroupId) {
    return Enrollment.findOne({ studentId: student._id, groupId: requestedGroupId }).populate("courseId groupId");
  }

  const enrollment = await Enrollment.findOne({ studentId: student._id, status: "active" })
    .sort("createdAt")
    .populate("courseId groupId");
  if (enrollment) return enrollment;

  if (student.courseId && student.groupId) {
    const [course, group] = await Promise.all([
      Course.findById(student.courseId).select("name"),
      Group.findById(student.groupId).select("name"),
    ]);
    if (course && group) return { courseId: course, groupId: group, startDate: student.startDate, status: student.status };
  }

  return null;
}

function idOf(value) {
  return value?._id || value || null;
}

const listEnrollments = asyncHandler(async (req, res) => {
  let enrollments = await Enrollment.find({ studentId: req.user._id }).populate("courseId groupId").sort("createdAt");

  if (!enrollments.length) {
    const legacy = await resolveEnrollment(req.user, null);
    if (legacy) enrollments = [{ _id: "legacy", ...legacy }];
  }

  res.json(
    enrollments.map((e) => ({
      _id: e._id,
      courseId: idOf(e.courseId),
      courseName: e.courseId?.name || null,
      groupId: idOf(e.groupId),
      groupName: e.groupId?.name || null,
    }))
  );
});

const getDashboard = asyncHandler(async (req, res) => {
  const student = req.user;
  const now = new Date();

  const enrollment = await resolveEnrollment(student, req.query.groupId);
  if (req.query.groupId && !enrollment) return res.status(403).json({ message: "ეს ჯგუფი თქვენზე არ არის რეგისტრირებული" });

  const courseId = idOf(enrollment?.courseId);
  const groupId = idOf(enrollment?.groupId);

  const [attendance, progress, lectures, nextLecture, previousLecture] = await Promise.all([
    getAttendanceRate(student._id, groupId),
    getCourseProgress(student._id, courseId, groupId),
    groupId ? Lecture.find({ groupId }).sort("date") : [],
    groupId ? Lecture.findOne({ groupId, date: { $gte: now } }).sort("date") : null,
    groupId ? Lecture.findOne({ groupId, date: { $lt: now } }).sort("-date") : null,
  ]);

  res.json({
    firstName: student.firstName,
    lastName: student.lastName,
    avatarUrl: student.avatarUrl,
    courseId,
    groupId,
    courseName: enrollment?.courseId?.name || null,
    groupName: enrollment?.groupId?.name || null,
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
  const enrollment = await resolveEnrollment(req.user, req.query.groupId);
  if (req.query.groupId && !enrollment) return res.status(403).json({ message: "ეს ჯგუფი თქვენზე არ არის რეგისტრირებული" });
  const groupId = idOf(enrollment?.groupId);

  const assignments = groupId ? await Assignment.find({ groupId }).sort("dueDate") : [];
  const submissions = await Submission.find({ studentId: req.user._id });

  const bySubmission = new Map(submissions.map((s) => [String(s.assignmentId), s]));
  res.json(assignments.map((a) => ({ ...a.toObject(), submission: bySubmission.get(String(a._id)) || null })));
});

const submitAssignment = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findById(req.params.id);
  if (!assignment) return res.status(404).json({ message: "Assignment not found" });

  const isEnrolled = await Enrollment.exists({ studentId: req.user._id, groupId: assignment.groupId });
  const isLegacyMatch = String(req.user.groupId) === String(assignment.groupId);
  if (!isEnrolled && !isLegacyMatch) return res.status(404).json({ message: "Assignment not found" });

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
  const enrollment = await resolveEnrollment(req.user, req.query.groupId);
  res.json(await getAttendanceRate(req.user._id, idOf(enrollment?.groupId)));
});

const getGrades = asyncHandler(async (req, res) => {
  const enrollment = await resolveEnrollment(req.user, req.query.groupId);
  if (req.query.groupId && !enrollment) return res.status(403).json({ message: "ეს ჯგუფი თქვენზე არ არის რეგისტრირებული" });
  const groupId = idOf(enrollment?.groupId);
  const courseId = idOf(enrollment?.courseId);

  const groupAssignmentIds = groupId ? (await Assignment.find({ groupId }).select("_id")).map((a) => a._id) : [];

  const [submissions, grades] = await Promise.all([
    Submission.find({ studentId: req.user._id, status: { $ne: "pending" }, assignmentId: { $in: groupAssignmentIds } }).populate("assignmentId"),
    courseId ? Grade.find({ studentId: req.user._id, courseId }) : [],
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
  listEnrollments,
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
