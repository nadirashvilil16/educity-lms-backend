const User = require("../models/User");
const generateToken = require("../utils/generateToken");
const asyncHandler = require("../utils/asyncHandler");
const calculateAge = require("../utils/calculateAge");

const pick = require("../utils/pickFields");

const SELF_REGISTERABLE_ROLES = ["student", "teacher", "parent"];
// public signup from the landing page — admin accounts are seeded separately (see scripts/seedAdmin.js)
// age is derived from birthDate, not entered directly
const REGISTER_FIELDS = {
  student: [
    "email",
    "password",
    "firstName",
    "lastName",
    "phone",
    "region",
    "birthDate",
  ],
  teacher: [
    "email",
    "password",
    "firstName",
    "lastName",
    "phone",
    "region",
    "birthDate",
  ],
  parent: [
    "email",
    "password",
    "firstName",
    "lastName",
    "phone",
    "region",
    "birthDate",
  ],
};

const register = asyncHandler(async (req, res) => {
  const { email, role } = req.body;

  if (!SELF_REGISTERABLE_ROLES.includes(role)) {
    return res.status(400).json({ message: "Invalid role" });
  }

  const exists = await User.findOne({ email });
  if (exists) return res.status(409).json({ message: "Email already in use" });

  const allowedFields = REGISTER_FIELDS[role];
  const safeData = pick(req.body, allowedFields);
  if (role === "student" && safeData.birthDate) {
    safeData.age = calculateAge(safeData.birthDate);
  }

  const user = await User.create({ ...safeData, role });
  const token = generateToken(user);

  res.status(201).json({
    token,
    user: {
      id: user._id,
      role: user.role,
      firstName: user.firstName,
      lastName: user.lastName,
    },
  });
});

const login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  const user = await User.findOne({ email }).select("+password");
  if (!user || !(await user.comparePassword(password))) {
    return res.status(401).json({ message: "Invalid email or password" });
  }

  const token = generateToken(user);
  res.json({
    token,
    user: {
      id: user._id,
      role: user.role,
      firstName: user.firstName,
      lastName: user.lastName,
    },
  });
});

const me = asyncHandler(async (req, res) => {
  res.json(req.user);
});

module.exports = { register, login, me };
