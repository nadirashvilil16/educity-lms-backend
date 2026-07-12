const mongoose = require("mongoose");

const groupSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    studentIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    schedule: [
      {
        day: String, // e.g. "Monday"
        startTime: String, // "18:00"
        endTime: String, // "20:00"
      },
    ],
  },
  { timestamps: true }
);

module.exports = mongoose.model("Group", groupSchema);
