const express = require("express");
const { register, login, me } = require("../controllers/auth.controller");
const protect = require("../middleware/auth.middleware");
const authorize = require("../middleware/role.middleware");

const router = express.Router();

router.post("/login", login);
router.post("/register", protect, authorize("admin"), register);
router.get("/me", protect, me);

module.exports = router;
