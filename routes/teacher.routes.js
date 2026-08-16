const express = require("express");
const protect = require("../middleware/auth.middleware");
const authorize = require("../middleware/role.middleware");
const ctrl = require("../controllers/teacher.controller");

const router = express.Router();

router.use(protect, authorize("teacher"));

router.get("/dashboard", ctrl.getDashboard);
router.get("/groups", ctrl.listGroups);
router.get("/groups/:groupId/students", ctrl.getGroupStudents);
router.get("/groups/:groupId/lectures", ctrl.listGroupLectures);
router.post("/groups/:groupId/lectures", ctrl.createLecture);

router.post("/attendance", ctrl.markAttendance);

router.get("/assignments", ctrl.listAssignments);
router.post("/assignments", ctrl.createAssignment);
router.get("/submissions/pending", ctrl.listPendingSubmissions);
router.get("/assignments/:assignmentId/roster", ctrl.getAssignmentRoster);
router.get("/assignments/:assignmentId/submissions", ctrl.listSubmissions);
router.put("/assignments/:assignmentId/submissions/:submissionId", ctrl.gradeSubmission);

module.exports = router;
