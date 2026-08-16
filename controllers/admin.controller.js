const User = require("../models/User");
const Course = require("../models/Course");
const Group = require("../models/Group");
const Attendance = require("../models/Attendance");
const Lecture = require("../models/Lecture");
const Submission = require("../models/Submission");
const asyncHandler = require("../utils/asyncHandler");
const { getAttendanceRate } = require("../services/progress.service");
const { resolveEnrollment, idOf } = require("../services/enrollment.service");

// ---- dashboard ----

// a student counts as "problematic" if they've missed more than half of the
// lectures held so far on their (first/default) course
const PROBLEM_ATTENDANCE_THRESHOLD = 50;

async function countProblematicStudents(students) {
  const flags = await Promise.all(
    students.map(async (student) => {
      const enrollment = await resolveEnrollment(student, null);
      const rate = await getAttendanceRate(student._id, idOf(enrollment?.groupId));
      return rate.held > 0 && rate.percentage < PROBLEM_ATTENDANCE_THRESHOLD;
    })
  );
  return flags.filter(Boolean).length;
}

const getDashboard = asyncHandler(async (req, res) => {
  const [students, activeCourses, activeGroups] = await Promise.all([
    User.find({ role: "student", status: "active" }),
    Course.countDocuments(),
    Group.countDocuments(),
  ]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const [todayAttendance, problematicStudents] = await Promise.all([
    Attendance.find({ createdAt: { $gte: today, $lt: tomorrow } }),
    countProblematicStudents(students),
  ]);
  const present = todayAttendance.filter((a) => a.status === "present").length;
  const todayAttendancePct = todayAttendance.length ? Math.round((present / todayAttendance.length) * 100) : 0;

  res.json({ activeStudents: students.length, activeCourses, activeGroups, todayAttendancePct, problematicStudents });
});

// derived from existing collections' timestamps — no separate activity-log model
const getRecentActivity = asyncHandler(async (req, res) => {
  const [newStudents, uploads, graded, absences] = await Promise.all([
    User.find({ role: "student" }).sort("-createdAt").limit(10).select("firstName lastName createdAt"),
    Submission.find().sort("-createdAt").limit(10).populate("studentId", "firstName lastName").populate("assignmentId", "title"),
    Submission.find({ status: { $ne: "pending" } }).sort("-updatedAt").limit(10).populate("studentId", "firstName lastName").populate("assignmentId", "title"),
    Attendance.find({ status: "absent" }).sort("-createdAt").limit(10).populate("studentId", "firstName lastName"),
  ]);

  const studentName = (u) => (u ? `${u.firstName} ${u.lastName}` : "სტუდენტი");

  const events = [
    ...newStudents.map((s) => ({ type: "new_student", message: `ახალი სტუდენტი დაემატა: ${studentName(s)}`, at: s.createdAt })),
    ...uploads.map((s) => ({ type: "assignment_uploaded", message: `${studentName(s.studentId)} ატვირთა დავალება: ${s.assignmentId?.title || "დავალება"}`, at: s.createdAt })),
    ...graded.map((s) => ({ type: "grade_added", message: `ლექტორმა შეაფასა დავალება: ${s.assignmentId?.title || "დავალება"} (${studentName(s.studentId)})`, at: s.updatedAt })),
    ...absences.map((a) => ({ type: "absence", message: `დაფიქსირდა გაცდენა: ${studentName(a.studentId)}`, at: a.createdAt })),
  ];

  events.sort((a, b) => new Date(b.at) - new Date(a.at));
  res.json(events.slice(0, 20));
});

const getAttendanceOverview = asyncHandler(async (req, res) => {
  const { date, courseId, groupId, teacherId } = req.query;
  const match = {};

  if (groupId) match.groupId = groupId;
  if (date) {
    const start = new Date(date);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    match.createdAt = { $gte: start, $lt: end };
  }

  let records = await Attendance.find(match).populate("studentId groupId");
  if (courseId) records = records.filter((r) => String(r.groupId?.courseId) === courseId);
  if (teacherId) records = records.filter((r) => String(r.groupId?.teacherId) === teacherId);

  res.json(records);
});

// ---- students ----

const listStudents = asyncHandler(async (req, res) => {
  res.json(await User.find({ role: "student" }).select("-password"));
});

const createStudent = asyncHandler(async (req, res) => {
  const student = await User.create({ ...req.body, role: "student" });
  res.status(201).json(student);
});

const updateStudent = asyncHandler(async (req, res) => {
  const student = await User.findOneAndUpdate({ _id: req.params.id, role: "student" }, req.body, { new: true });
  res.json(student);
});

const deleteStudent = asyncHandler(async (req, res) => {
  await User.deleteOne({ _id: req.params.id, role: "student" });
  res.status(204).end();
});

// ---- parents ----

const listParents = asyncHandler(async (req, res) => {
  res.json(await User.find({ role: "parent" }).select("-password").populate("childId"));
});

// link/unlink a parent to a student: pass studentId to link, null/omit to unlink
const linkParent = asyncHandler(async (req, res) => {
  const { studentId } = req.body;
  const parent = await User.findOne({ _id: req.params.id, role: "parent" });
  if (!parent) return res.status(404).json({ message: "Parent not found" });

  if (studentId) {
    const student = await User.findOne({ _id: studentId, role: "student" });
    if (!student) return res.status(404).json({ message: "Student not found" });
    student.parentId = parent._id;
    await student.save();
  } else if (parent.childId) {
    await User.updateOne({ _id: parent.childId, role: "student" }, { $unset: { parentId: 1 } });
  }

  parent.childId = studentId || undefined;
  await parent.save();

  res.json(await User.findById(parent._id).select("-password").populate("childId"));
});

// ---- teachers ----

const listTeachers = asyncHandler(async (req, res) => {
  res.json(await User.find({ role: "teacher" }).select("-password"));
});

const createTeacher = asyncHandler(async (req, res) => {
  const teacher = await User.create({ ...req.body, role: "teacher" });
  res.status(201).json(teacher);
});

const updateTeacher = asyncHandler(async (req, res) => {
  const teacher = await User.findOneAndUpdate({ _id: req.params.id, role: "teacher" }, req.body, { new: true });
  res.json(teacher);
});

const deleteTeacher = asyncHandler(async (req, res) => {
  await User.deleteOne({ _id: req.params.id, role: "teacher" });
  res.status(204).end();
});

// ---- courses ----

const listCourses = asyncHandler(async (req, res) => res.json(await Course.find().populate("teacherId")));
const createCourse = asyncHandler(async (req, res) => res.status(201).json(await Course.create(req.body)));
const updateCourse = asyncHandler(async (req, res) =>
  res.json(await Course.findByIdAndUpdate(req.params.id, req.body, { new: true }))
);
const deleteCourse = asyncHandler(async (req, res) => {
  await Course.findByIdAndDelete(req.params.id);
  res.status(204).end();
});

// ---- groups ----

const listGroups = asyncHandler(async (req, res) =>
  res.json(await Group.find().populate("courseId teacherId studentIds"))
);
const createGroup = asyncHandler(async (req, res) => res.status(201).json(await Group.create(req.body)));
const updateGroup = asyncHandler(async (req, res) =>
  res.json(await Group.findByIdAndUpdate(req.params.id, req.body, { new: true }))
);
const deleteGroup = asyncHandler(async (req, res) => {
  await Group.findByIdAndDelete(req.params.id);
  res.status(204).end();
});

module.exports = {
  getDashboard,
  getRecentActivity,
  getAttendanceOverview,
  listStudents,
  createStudent,
  updateStudent,
  deleteStudent,
  listParents,
  linkParent,
  listTeachers,
  createTeacher,
  updateTeacher,
  deleteTeacher,
  listCourses,
  createCourse,
  updateCourse,
  deleteCourse,
  listGroups,
  createGroup,
  updateGroup,
  deleteGroup,
};
