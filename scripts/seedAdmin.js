// one-off bootstrap: node scripts/seedAdmin.js
// creates the first admin account from env vars, since public /auth/register only allows student/teacher/parent
require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");

async function seedAdmin() {
  const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_FIRST_NAME, ADMIN_LAST_NAME } = process.env;

  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD env vars before running this script");
  }

  await connectDB();

  const exists = await User.findOne({ email: ADMIN_EMAIL });
  if (exists) {
    console.log(`Admin ${ADMIN_EMAIL} already exists, skipping`);
  } else {
    await User.create({
      role: "admin",
      firstName: ADMIN_FIRST_NAME || "Admin",
      lastName: ADMIN_LAST_NAME || "User",
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
    });
    console.log(`Admin ${ADMIN_EMAIL} created`);
  }

  await mongoose.disconnect();
}

seedAdmin().catch((err) => {
  console.error(err);
  process.exit(1);
});
