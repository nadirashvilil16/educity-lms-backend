const Course = require("../models/Course");
const Group = require("../models/Group");
const Enrollment = require("../models/Enrollment");

// resolves which course/group to use for a student: an explicit groupId (must be
// one of their real enrollments), else their first active enrollment, else a
// fallback to the legacy single courseId/groupId fields on the User doc itself.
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

module.exports = { resolveEnrollment, idOf };
