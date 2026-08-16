const User = require("../models/User");
const Course = require("../models/Course");
const Group = require("../models/Group");
const Attendance = require("../models/Attendance");
const Lecture = require("../models/Lecture");
const asyncHandler = require("../utils/asyncHandler");

// ---- dashboard ----

const getDashboard = asyncHandler(async (req, res) => {
  const [activeStudents, activeCourses, activeGroups] = await Promise.all([
    User.countDocuments({ role: "student", status: "active" }),
    Course.countDocuments(),
    Group.countDocuments(),
  ]);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const todayAttendance = await Attendance.find({ createdAt: { $gte: today, $lt: tomorrow } });
  const present = todayAttendance.filter((a) => a.status === "present").length;
  const todayAttendancePct = todayAttendance.length ? Math.round((present / todayAttendance.length) * 100) : 0;

  res.json({ activeStudents, activeCourses, activeGroups, todayAttendancePct });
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
