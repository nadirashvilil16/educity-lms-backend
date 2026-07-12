const Group = require("../models/Group");
const Lecture = require("../models/Lecture");
const Attendance = require("../models/Attendance");
const Assignment = require("../models/Assignment");
const Submission = require("../models/Submission");
const asyncHandler = require("../utils/asyncHandler");
const { notify, notifyMany } = require("../services/notification.service");

const getDashboard = asyncHandler(async (req, res) => {
  const groups = await Group.find({ teacherId: req.user._id }).populate("studentIds courseId");
  const assignments = await Assignment.find({ teacherId: req.user._id, groupId: { $in: groups.map((g) => g._id) } });
  res.json({ groups, assignments });
});

const listGroups = asyncHandler(async (req, res) => {
  res.json(await Group.find({ teacherId: req.user._id }).populate("studentIds courseId"));
});

const getGroupStudents = asyncHandler(async (req, res) => {
  const group = await Group.findOne({ _id: req.params.groupId, teacherId: req.user._id }).populate("studentIds");
  if (!group) return res.status(404).json({ message: "Group not found" });
  res.json(group.studentIds);
});

const listGroupLectures = asyncHandler(async (req, res) => {
  const group = await Group.findOne({ _id: req.params.groupId, teacherId: req.user._id });
  if (!group) return res.status(404).json({ message: "Group not found" });
  res.json(await Lecture.find({ groupId: group._id }).sort("date"));
});

const createLecture = asyncHandler(async (req, res) => {
  const group = await Group.findOne({ _id: req.params.groupId, teacherId: req.user._id });
  if (!group) return res.status(404).json({ message: "Group not found" });

  const order = await Lecture.countDocuments({ groupId: group._id });
  const lecture = await Lecture.create({ groupId: group._id, date: req.body.date, title: req.body.title, order });
  res.status(201).json(lecture);
});

// one click: present/absent for a student on a given lecture
const markAttendance = asyncHandler(async (req, res) => {
  const { lectureId, studentId, status } = req.body;

  const lecture = await Lecture.findById(lectureId);
  const group = await Group.findOne({ _id: lecture?.groupId, teacherId: req.user._id });
  if (!lecture || !group) return res.status(404).json({ message: "Lecture not found in your groups" });

  const attendance = await Attendance.findOneAndUpdate(
    { lectureId, studentId },
    { groupId: group._id, status, markedBy: req.user._id },
    { upsert: true, new: true }
  );

  if (!lecture.isCompleted) {
    lecture.isCompleted = true;
    await lecture.save();
  }

  await notify(studentId, "attendance_marked", `თქვენ მოინიშნეთ როგორც "${status}" ${lecture.title || "ლექციაზე"}`, lectureId);

  res.json(attendance);
});

const listAssignments = asyncHandler(async (req, res) => {
  res.json(await Assignment.find({ teacherId: req.user._id }).populate("groupId"));
});

const createAssignment = asyncHandler(async (req, res) => {
  const group = await Group.findOne({ _id: req.body.groupId, teacherId: req.user._id }).populate("studentIds");
  if (!group) return res.status(404).json({ message: "Group not found in your groups" });

  const assignment = await Assignment.create({ ...req.body, teacherId: req.user._id });

  await notifyMany(
    group.studentIds.map((s) => s._id),
    "new_assignment",
    `ახალი დავალება: ${assignment.title}`,
    assignment._id
  );

  res.status(201).json(assignment);
});

const listSubmissions = asyncHandler(async (req, res) => {
  const assignment = await Assignment.findOne({ _id: req.params.assignmentId, teacherId: req.user._id });
  if (!assignment) return res.status(404).json({ message: "Assignment not found in your groups" });

  res.json(await Submission.find({ assignmentId: assignment._id }).populate("studentId"));
});

// accepted -> requires score in body; rejected -> auto score 0
const gradeSubmission = asyncHandler(async (req, res) => {
  const { status, score } = req.body;
  const assignment = await Assignment.findOne({ _id: req.params.assignmentId, teacherId: req.user._id });
  if (!assignment) return res.status(404).json({ message: "Assignment not found in your groups" });

  const finalScore = status === "rejected" ? 0 : score;

  const submission = await Submission.findOneAndUpdate(
    { _id: req.params.submissionId, assignmentId: assignment._id },
    { status, score: finalScore },
    { new: true }
  );
  if (!submission) return res.status(404).json({ message: "Submission not found" });

  await notify(submission.studentId, "new_grade", `შეფასდა დავალება: ${assignment.title}`, assignment._id);

  res.json(submission);
});

module.exports = {
  getDashboard,
  listGroups,
  getGroupStudents,
  listGroupLectures,
  createLecture,
  markAttendance,
  listAssignments,
  createAssignment,
  listSubmissions,
  gradeSubmission,
};
