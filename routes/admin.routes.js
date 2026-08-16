const express = require("express");
const protect = require("../middleware/auth.middleware");
const authorize = require("../middleware/role.middleware");
const ctrl = require("../controllers/admin.controller");

const router = express.Router();

router.use(protect, authorize("admin"));

router.get("/dashboard", ctrl.getDashboard);
router.get("/activity", ctrl.getRecentActivity);
router.get("/attendance", ctrl.getAttendanceOverview);

router.get("/students", ctrl.listStudents);
router.post("/students", ctrl.createStudent);
router.put("/students/:id", ctrl.updateStudent);
router.delete("/students/:id", ctrl.deleteStudent);

router.get("/parents", ctrl.listParents);
router.put("/parents/:id/link", ctrl.linkParent);

router.get("/teachers", ctrl.listTeachers);
router.post("/teachers", ctrl.createTeacher);
router.put("/teachers/:id", ctrl.updateTeacher);
router.delete("/teachers/:id", ctrl.deleteTeacher);

router.get("/courses", ctrl.listCourses);
router.post("/courses", ctrl.createCourse);
router.put("/courses/:id", ctrl.updateCourse);
router.delete("/courses/:id", ctrl.deleteCourse);

router.get("/groups", ctrl.listGroups);
router.post("/groups", ctrl.createGroup);
router.put("/groups/:id", ctrl.updateGroup);
router.delete("/groups/:id", ctrl.deleteGroup);

module.exports = router;
