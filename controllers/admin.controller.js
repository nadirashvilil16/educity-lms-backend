const User = require("../models/User");
const Course = require("../models/Course");
const Group = require("../models/Group");
const Attendance = require("../models/Attendance");
const Lecture = require("../models/Lecture");
const Submission = require("../models/Submission");
const Assignment = require("../models/Assignment");
const Grade = require("../models/Grade");
const Enrollment = require("../models/Enrollment");
const asyncHandler = require("../utils/asyncHandler");
const { getAttendanceRate, getCourseProgress } = require("../services/progress.service");
const { resolveEnrollment, idOf } = require("../services/enrollment.service");
const calculateAge = require("../utils/calculateAge");

// ---- dashboard ----

// a student counts as "problematic" if they've missed more than half of the
// lectures held so far on ANY of their courses (not just their first one)
const PROBLEM_ATTENDANCE_THRESHOLD = 50;

async function countProblematicStudents(students) {
  const flags = await Promise.all(
    students.map(async (student) => {
      const enrollments = await Enrollment.find({ studentId: student._id, status: "active" });
      const list = enrollments.length ? enrollments : [await resolveEnrollment(student, null)].filter(Boolean);
      if (!list.length) return false;

      const rates = await Promise.all(list.map((e) => getAttendanceRate(student._id, idOf(e.groupId))));
      return rates.some((rate) => rate.held > 0 && rate.percentage < PROBLEM_ATTENDANCE_THRESHOLD);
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
    User.find({ role: "student" }).sort("-createdAt").limit(30).select("firstName lastName createdAt"),
    Submission.find().sort("-createdAt").limit(30).populate("studentId", "firstName lastName").populate("assignmentId", "title"),
    Submission.find({ status: { $ne: "pending" } }).sort("-updatedAt").limit(30).populate("studentId", "firstName lastName").populate("assignmentId", "title"),
    Attendance.find({ status: "absent" }).sort("-createdAt").limit(30).populate("studentId", "firstName lastName"),
  ]);

  const studentName = (u) => (u ? `${u.firstName} ${u.lastName}` : "სტუდენტი");

  const events = [
    ...newStudents.map((s) => ({ type: "new_student", message: `ახალი სტუდენტი დაემატა: ${studentName(s)}`, at: s.createdAt })),
    ...uploads.map((s) => ({ type: "assignment_uploaded", message: `${studentName(s.studentId)} ატვირთა დავალება: ${s.assignmentId?.title || "დავალება"}`, at: s.createdAt })),
    ...graded.map((s) => ({ type: "grade_added", message: `ლექტორმა შეაფასა დავალება: ${s.assignmentId?.title || "დავალება"} (${studentName(s.studentId)})`, at: s.updatedAt })),
    ...absences.map((a) => ({ type: "absence", message: `დაფიქსირდა გაცდენა: ${studentName(a.studentId)}`, at: a.createdAt })),
  ];

  events.sort((a, b) => new Date(b.at) - new Date(a.at));
  res.json(events.slice(0, 60));
});

function dayRange(dateStr) {
  const start = dateStr ? new Date(dateStr) : new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

// level 1: every group matching the filters, with an attendance summary for one specific date
// (defaults to today) — "attended" = students marked present in any lecture held that day,
// "missed" = the rest of the roster, whether or not a lecture was even held
const getGroupsAttendanceOverview = asyncHandler(async (req, res) => {
  const { date, courseId, groupId, teacherId } = req.query;
  const { end } = dayRange(date); // upper bound: end of the selected day (default today)

  const match = {};
  if (courseId) match.courseId = courseId;
  if (groupId) match._id = groupId;
  if (teacherId) match.teacherId = teacherId;

  const groups = await Group.find(match).populate("courseId teacherId studentIds");

  const overview = await Promise.all(
    groups.map(async (g) => {
      const total = g.studentIds.length;
      // the group's most recently held lecture on or before the selected date — not
      // literally "held that exact day", since most groups don't meet every single day
      const lastLecture = await Lecture.findOne({ groupId: g._id, date: { $lt: end } }).sort("-date");

      let attended = 0;
      if (lastLecture) {
        attended = await Attendance.countDocuments({ lectureId: lastLecture._id, status: "present" });
      }

      return {
        _id: g._id,
        name: g.name,
        courseId: idOf(g.courseId),
        courseName: g.courseId?.name || null,
        teacherId: idOf(g.teacherId),
        teacherName: g.teacherId ? `${g.teacherId.firstName} ${g.teacherId.lastName}` : null,
        total,
        attended,
        missed: total - attended,
        hasLecture: !!lastLecture,
        lastLectureDate: lastLecture?.date || null,
      };
    })
  );

  res.json(overview);
});

// level 2: every lecture (day) held for one group, each with its own attendance summary
const getGroupLectures = asyncHandler(async (req, res) => {
  const group = await Group.findById(req.params.groupId).populate("studentIds");
  if (!group) return res.status(404).json({ message: "Group not found" });

  const lectures = await Lecture.find({ groupId: group._id });
  const total = group.studentIds.length;

  const withStats = await Promise.all(
    lectures.map(async (l) => {
      const attended = await Attendance.countDocuments({ lectureId: l._id, status: "present" });
      return { _id: l._id, date: l.date, title: l.title, topic: l.topic, isCompleted: l.isCompleted, total, attended, missed: total - attended };
    })
  );

  // not-yet-held lectures first (soonest upcoming first), then held ones (most recent first)
  withStats.sort((a, b) => {
    if (a.isCompleted !== b.isCompleted) return a.isCompleted ? 1 : -1;
    return a.isCompleted ? new Date(b.date) - new Date(a.date) : new Date(a.date) - new Date(b.date);
  });

  res.json({ group: { _id: group._id, name: group.name }, lectures: withStats });
});

// level 3: one lecture's full roster (present/absent per student) plus whatever
// assignments the teacher gave that same day, with per-student submission status
const getLectureDetail = asyncHandler(async (req, res) => {
  const group = await Group.findOne({ _id: req.params.groupId }).populate("studentIds");
  if (!group) return res.status(404).json({ message: "Group not found" });

  const lecture = await Lecture.findOne({ _id: req.params.lectureId, groupId: group._id });
  if (!lecture) return res.status(404).json({ message: "Lecture not found" });

  const attendance = await Attendance.find({ lectureId: lecture._id });
  const statusByStudent = new Map(attendance.map((a) => [String(a.studentId), a.status]));

  const students = group.studentIds.map((s) => ({
    student: { _id: s._id, firstName: s.firstName, lastName: s.lastName },
    status: statusByStudent.get(String(s._id)) || null,
  }));

  const { start, end } = dayRange(lecture.date);
  const assignments = await Assignment.find({ groupId: group._id, createdAt: { $gte: start, $lt: end } });
  const submissions = await Submission.find({ assignmentId: { $in: assignments.map((a) => a._id) } });
  const submissionKey = (assignmentId, studentId) => `${assignmentId}:${studentId}`;
  const submissionMap = new Map(submissions.map((sub) => [submissionKey(sub.assignmentId, sub.studentId), sub]));

  const assignmentsWithSubmissions = assignments.map((a) => ({
    _id: a._id,
    title: a.title,
    description: a.description,
    dueDate: a.dueDate,
    submissions: group.studentIds.map((s) => {
      const sub = submissionMap.get(submissionKey(String(a._id), String(s._id)));
      return { student: { _id: s._id, firstName: s.firstName, lastName: s.lastName }, submitted: !!sub, submission: sub || null };
    }),
  }));

  res.json({ lecture, students, assignments: assignmentsWithSubmissions });
});

// ---- students ----

// normalizes body.enrollments (or a single courseId/groupId pair) into a
// clean [{courseId, groupId}] list, dropping anything incomplete
function extractEnrollmentList(body) {
  const { enrollments, courseId, groupId } = body;
  if (Array.isArray(enrollments) && enrollments.length) {
    return enrollments.filter((e) => e.courseId && e.groupId);
  }
  return courseId && groupId ? [{ courseId, groupId }] : [];
}

async function syncEnrollments(student, list) {
  if (!list.length) return;
  await Promise.all(
    list.map((e) =>
      Enrollment.updateOne(
        { studentId: student._id, groupId: e.groupId },
        { studentId: student._id, courseId: e.courseId, groupId: e.groupId, startDate: student.startDate, status: "active" },
        { upsert: true }
      )
    )
  );
  await Group.updateMany({ _id: { $in: list.map((e) => e.groupId) } }, { $addToSet: { studentIds: student._id } });
}

const listStudents = asyncHandler(async (req, res) => {
  const students = await User.find({ role: "student" }).select("-password");
  const enrollments = await Enrollment.find({ studentId: { $in: students.map((s) => s._id) } }).populate("courseId groupId");
  const byStudent = new Map();
  enrollments.forEach((e) => {
    const key = String(e.studentId);
    if (!byStudent.has(key)) byStudent.set(key, []);
    byStudent.get(key).push({ courseId: idOf(e.courseId), courseName: e.courseId?.name, groupId: idOf(e.groupId), groupName: e.groupId?.name });
  });

  res.json(students.map((s) => ({ ...s.toObject(), enrollments: byStudent.get(String(s._id)) || [] })));
});

const createStudent = asyncHandler(async (req, res) => {
  const list = extractEnrollmentList(req.body);
  const { enrollments, courseId, groupId, age, ...rest } = req.body;
  if (rest.birthDate) rest.age = calculateAge(rest.birthDate);

  const student = await User.create({ ...rest, role: "student", courseId: list[0]?.courseId, groupId: list[0]?.groupId });
  await syncEnrollments(student, list);

  res.status(201).json(student);
});

const updateStudent = asyncHandler(async (req, res) => {
  const { enrollments, age, ...rest } = req.body;
  if (rest.birthDate) rest.age = calculateAge(rest.birthDate);
  const student = await User.findOneAndUpdate({ _id: req.params.id, role: "student" }, rest, { new: true });
  if (!student) return res.status(404).json({ message: "Student not found" });

  const list = extractEnrollmentList(req.body);
  if (list.length) await syncEnrollments(student, list);

  res.json(student);
});

const deleteStudent = asyncHandler(async (req, res) => {
  await User.deleteOne({ _id: req.params.id, role: "student" });
  await Enrollment.deleteMany({ studentId: req.params.id });
  res.status(204).end();
});

const addStudentEnrollment = asyncHandler(async (req, res) => {
  const student = await User.findOne({ _id: req.params.id, role: "student" });
  if (!student) return res.status(404).json({ message: "Student not found" });
  if (!req.body.courseId || !req.body.groupId) return res.status(400).json({ message: "courseId and groupId are required" });

  await syncEnrollments(student, [{ courseId: req.body.courseId, groupId: req.body.groupId }]);
  res.status(201).json(await Enrollment.find({ studentId: student._id }).populate("courseId groupId"));
});

const removeStudentEnrollment = asyncHandler(async (req, res) => {
  const enrollment = await Enrollment.findOneAndDelete({ _id: req.params.enrollmentId, studentId: req.params.id });
  if (!enrollment) return res.status(404).json({ message: "Enrollment not found" });
  await Group.updateOne({ _id: enrollment.groupId }, { $pull: { studentIds: req.params.id } });
  res.json({ message: "Deleted" });
});

// full profile: personal + every enrollment (with per-course attendance/progress) + grades + assignments
const getStudentProfile = asyncHandler(async (req, res) => {
  const student = await User.findOne({ _id: req.params.id, role: "student" }).select("-password");
  if (!student) return res.status(404).json({ message: "Student not found" });

  let enrollments = await Enrollment.find({ studentId: student._id }).populate("courseId groupId");
  if (!enrollments.length) {
    const legacy = await resolveEnrollment(student, null);
    if (legacy) enrollments = [{ _id: "legacy", ...legacy }];
  }

  const enrollmentStats = await Promise.all(
    enrollments.map(async (e) => {
      const courseId = idOf(e.courseId);
      const groupId = idOf(e.groupId);
      const [attendance, progress] = await Promise.all([
        getAttendanceRate(student._id, groupId),
        getCourseProgress(student._id, courseId, groupId),
      ]);
      return {
        _id: e._id,
        courseId,
        courseName: e.courseId?.name || null,
        groupId,
        groupName: e.groupId?.name || null,
        attendance,
        progress,
      };
    })
  );

  const groupIds = enrollments.map((e) => idOf(e.groupId)).filter(Boolean);
  const [assignments, submissions, grades] = await Promise.all([
    Assignment.find({ groupId: { $in: groupIds } }).sort("dueDate"),
    Submission.find({ studentId: student._id }).populate("assignmentId"),
    Grade.find({ studentId: student._id }),
  ]);
  const bySubmission = new Map(submissions.map((s) => [String(s.assignmentId?._id || s.assignmentId), s]));
  const scores = [...submissions.map((s) => s.score), ...grades.map((g) => g.score)].filter((s) => s != null);
  const averageGrade = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100 : 0;

  res.json({
    student,
    enrollments: enrollmentStats,
    assignments: assignments.map((a) => ({ ...a.toObject(), submission: bySubmission.get(String(a._id)) || null })),
    grades,
    averageGrade,
  });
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
  const { age, ...rest } = req.body;
  if (rest.birthDate) rest.age = calculateAge(rest.birthDate);
  const teacher = await User.create({ ...rest, role: "teacher" });
  res.status(201).json(teacher);
});

const updateTeacher = asyncHandler(async (req, res) => {
  const { age, ...rest } = req.body;
  if (rest.birthDate) rest.age = calculateAge(rest.birthDate);
  const teacher = await User.findOneAndUpdate({ _id: req.params.id, role: "teacher" }, rest, { new: true });
  res.json(teacher);
});

const deleteTeacher = asyncHandler(async (req, res) => {
  await User.deleteOne({ _id: req.params.id, role: "teacher" });
  await Group.updateMany({ teacherId: req.params.id }, { $unset: { teacherId: 1 } });
  res.status(204).end();
});

// full profile: personal info + assigned groups (with course + held-lecture counts)
const getTeacherProfile = asyncHandler(async (req, res) => {
  const teacher = await User.findOne({ _id: req.params.id, role: "teacher" }).select("-password");
  if (!teacher) return res.status(404).json({ message: "Teacher not found" });

  const groups = await Group.find({ teacherId: teacher._id }).populate("courseId studentIds");
  const groupStats = await Promise.all(
    groups.map(async (g) => ({
      _id: g._id,
      name: g.name,
      courseId: idOf(g.courseId),
      courseName: g.courseId?.name || null,
      studentCount: g.studentIds.length,
      heldLectures: await Lecture.countDocuments({ groupId: g._id, isCompleted: true }),
    }))
  );

  const courseMap = new Map();
  groupStats.forEach((g) => {
    if (g.courseId && !courseMap.has(g.courseId)) courseMap.set(g.courseId, { _id: g.courseId, name: g.courseName });
  });

  res.json({
    teacher,
    groups: groupStats,
    courses: [...courseMap.values()],
    totalHeldLectures: groupStats.reduce((sum, g) => sum + g.heldLectures, 0),
  });
});

// assign this teacher to an already-existing group (sets Group.teacherId)
const assignTeacherGroup = asyncHandler(async (req, res) => {
  const teacher = await User.findOne({ _id: req.params.id, role: "teacher" });
  if (!teacher) return res.status(404).json({ message: "Teacher not found" });
  if (!req.body.groupId) return res.status(400).json({ message: "groupId is required" });

  const group = await Group.findByIdAndUpdate(req.body.groupId, { teacherId: teacher._id }, { new: true }).populate("courseId");
  if (!group) return res.status(404).json({ message: "Group not found" });

  res.status(201).json(group);
});

const removeTeacherGroup = asyncHandler(async (req, res) => {
  const group = await Group.findOneAndUpdate(
    { _id: req.params.groupId, teacherId: req.params.id },
    { $unset: { teacherId: 1 } },
    { new: true }
  );
  if (!group) return res.status(404).json({ message: "Group not found" });
  res.json({ message: "Unassigned" });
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
  getGroupsAttendanceOverview,
  getGroupLectures,
  getLectureDetail,
  listStudents,
  createStudent,
  updateStudent,
  deleteStudent,
  addStudentEnrollment,
  removeStudentEnrollment,
  getStudentProfile,
  listParents,
  linkParent,
  listTeachers,
  createTeacher,
  updateTeacher,
  deleteTeacher,
  getTeacherProfile,
  assignTeacherGroup,
  removeTeacherGroup,
  listCourses,
  createCourse,
  updateCourse,
  deleteCourse,
  listGroups,
  createGroup,
  updateGroup,
  deleteGroup,
};
