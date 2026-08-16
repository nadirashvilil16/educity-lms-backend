const mongoose = require("mongoose");

// a student can be enrolled in more than one course/group at once;
// User.courseId/groupId stay as a legacy "primary enrollment" fallback for old data
const enrollmentSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
    groupId: { type: mongoose.Schema.Types.ObjectId, ref: "Group", required: true },
    startDate: Date,
    status: { type: String, enum: ["active", "paused", "dropped"], default: "active" },
  },
  { timestamps: true }
);

enrollmentSchema.index({ studentId: 1, groupId: 1 }, { unique: true });

module.exports = mongoose.model("Enrollment", enrollmentSchema);
