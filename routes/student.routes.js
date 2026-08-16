const express = require("express");
const multer = require("multer");
const protect = require("../middleware/auth.middleware");
const authorize = require("../middleware/role.middleware");
const ctrl = require("../controllers/student.controller");

const upload = multer({ dest: "uploads/" });
const router = express.Router();

router.use(protect, authorize("student"));

router.get("/enrollments", ctrl.listEnrollments);
router.get("/dashboard", ctrl.getDashboard);
router.patch("/profile", upload.single("avatar"), ctrl.updateProfile);
router.get("/assignments", ctrl.listAssignments);
router.post("/assignments/:id/submit", upload.single("file"), ctrl.submitAssignment);
router.get("/attendance", ctrl.getAttendance);
router.get("/grades", ctrl.getGrades);

router.get("/tasks", ctrl.listTasks);
router.post("/tasks", ctrl.createTask);
router.patch("/tasks/:id", ctrl.updateTask);
router.delete("/tasks/:id", ctrl.deleteTask);

module.exports = router;
