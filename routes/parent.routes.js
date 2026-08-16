const express = require("express");
const protect = require("../middleware/auth.middleware");
const authorize = require("../middleware/role.middleware");
const ctrl = require("../controllers/parent.controller");

const router = express.Router();

router.use(protect, authorize("parent"));

router.get("/enrollments", ctrl.listEnrollments);
router.get("/dashboard", ctrl.getDashboard);
router.get("/attendance", ctrl.getAttendance);
router.get("/assignments", ctrl.getAssignments);
router.get("/grades", ctrl.getGrades);

module.exports = router;
