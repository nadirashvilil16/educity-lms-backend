const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const userSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ["admin", "teacher", "student", "parent"], required: true },
    firstName: { type: String, required: true },
    lastName: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    phone: String,
    password: { type: String, required: true, select: false },
    avatarUrl: String,
    region: String,
    birthDate: Date,

    // student-only
    age: Number,
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: "Course" },
    groupId: { type: mongoose.Schema.Types.ObjectId, ref: "Group" },
    startDate: Date,
    status: { type: String, enum: ["active", "paused", "dropped"], default: "active" },
    parentId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },

    // teacher-only
    courseIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Course" }],
    groupIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "Group" }],

    // parent-only
    childId: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

userSchema.pre("save", async function (next) {
  if (!this.isModified("password")) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

userSchema.methods.comparePassword = function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

module.exports = mongoose.model("User", userSchema);
