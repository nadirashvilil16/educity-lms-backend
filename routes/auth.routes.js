const express = require("express");
const { register, login, me } = require("../controllers/auth.controller");
const protect = require("../middleware/auth.middleware");

const router = express.Router();

router.post("/login", login);
router.post("/register", register);
router.get("/me", protect, me);

module.exports = router;
