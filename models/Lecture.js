const mongoose = require("mongoose");

const lectureSchema = new mongoose.Schema(
  {
    groupId: { type: mongoose.Schema.Types.ObjectId, ref: "Group", required: true },
    date: { type: Date, required: true },
    title: String,
    topic: String,
    order: Number, // position in the course, used for progress calc
    isCompleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Lecture", lectureSchema);
