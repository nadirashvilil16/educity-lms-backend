const User = require("../models/User");
const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const Grade = require("../models/Grade");
const Lecture = require("../models/Lecture");
const Attendance = require("../models/Attendance");
const Enrollment = require("../models/Enrollment");
const asyncHandler = require("../utils/asyncHandler");
const { getAttendanceRate, getCourseProgress } = require("../services/progress.service");
const { resolveEnrollment, idOf } = require("../services/enrollment.service");

// every handler resolves the parent's child first — a parent can only ever see childId's data
async function requireChild(req, res) {
  const child = await User.findById(req.user.childId);
  if (!child) res.status(404).json({ message: "Linked student not found" });
  return child;
}

const listEnrollments = asyncHandler(async (req, res) => {
  const child = await requireChild(req, res);
  if (!child) return;

  let enrollments = await Enrollment.find({ studentId: child._id }).populate("courseId groupId").sort("createdAt");
  if (!enrollments.length) {
    const legacy = await resolveEnrollment(child, null);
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
  const child = await requireChild(req, res);
  if (!child) return;

  const enrollment = await resolveEnrollment(child, req.query.groupId);
  if (req.query.groupId && !enrollment) return res.status(403).json({ message: "ეს ჯგუფი შვილზე არ არის რეგისტრირებული" });

  const courseId = idOf(enrollment?.courseId);
  const groupId = idOf(enrollment?.groupId);

  const [attendance, progress, nextLecture, lectures] = await Promise.all([
    getAttendanceRate(child._id, groupId),
    getCourseProgress(child._id, courseId, groupId),
    groupId ? Lecture.findOne({ groupId, date: { $gte: new Date() } }).sort("date") : null,
    groupId ? Lecture.find({ groupId }).sort("date") : [],
  ]);

  res.json({
    childName: `${child.firstName} ${child.lastName}`,
    courseId,
    groupId,
    courseName: enrollment?.courseId?.name || null,
    groupName: enrollment?.groupId?.name || null,
    lectures,
    attendance,
    progress,
    nextLecture,
  });
});

const getAttendance = asyncHandler(async (req, res) => {
  const child = await requireChild(req, res);
  if (!child) return;

  const enrollment = await resolveEnrollment(child, req.query.groupId);
  if (req.query.groupId && !enrollment) return res.status(403).json({ message: "ეს ჯგუფი შვილზე არ არის რეგისტრირებული" });
  const groupId = idOf(enrollment?.groupId);

  const match = { studentId: child._id };
  if (groupId) match.groupId = groupId;
  res.json(await Attendance.find(match).populate("lectureId"));
});

const getAssignments = asyncHandler(async (req, res) => {
  const child = await requireChild(req, res);
  if (!child) return;

  const enrollment = await resolveEnrollment(child, req.query.groupId);
  if (req.query.groupId && !enrollment) return res.status(403).json({ message: "ეს ჯგუფი შვილზე არ არის რეგისტრირებული" });
  const groupId = idOf(enrollment?.groupId);

  const assignments = groupId ? await Assignment.find({ groupId }).sort("dueDate") : [];
  const submissions = await Submission.find({ studentId: child._id });
  const bySubmission = new Map(submissions.map((s) => [String(s.assignmentId), s]));

  res.json(assignments.map((a) => ({ ...a.toObject(), submission: bySubmission.get(String(a._id)) || null })));
});

const getGrades = asyncHandler(async (req, res) => {
  const child = await requireChild(req, res);
  if (!child) return;

  const enrollment = await resolveEnrollment(child, req.query.groupId);
  if (req.query.groupId && !enrollment) return res.status(403).json({ message: "ეს ჯგუფი შვილზე არ არის რეგისტრირებული" });
  const groupId = idOf(enrollment?.groupId);
  const courseId = idOf(enrollment?.courseId);

  const groupAssignmentIds = groupId ? (await Assignment.find({ groupId }).select("_id")).map((a) => a._id) : [];

  const [submissions, grades] = await Promise.all([
    Submission.find({ studentId: child._id, status: { $ne: "pending" }, assignmentId: { $in: groupAssignmentIds } }).populate("assignmentId"),
    courseId ? Grade.find({ studentId: child._id, courseId }) : [],
  ]);

  const scores = [...submissions.map((s) => s.score), ...grades.map((g) => g.score)].filter((s) => s != null);
  const average = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;

  res.json({ submissions, grades, average: Math.round(average * 100) / 100 });
});

module.exports = { listEnrollments, getDashboard, getAttendance, getAssignments, getGrades };
