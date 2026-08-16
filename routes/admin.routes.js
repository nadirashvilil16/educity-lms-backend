const express = require("express");
const protect = require("../middleware/auth.middleware");
const authorize = require("../middleware/role.middleware");
const ctrl = require("../controllers/admin.controller");

const router = express.Router();

router.use(protect, authorize("admin"));

router.get("/dashboard", ctrl.getDashboard);
router.get("/activity", ctrl.getRecentActivity);
router.get("/attendance/groups", ctrl.getGroupsAttendanceOverview);
router.get("/attendance/groups/:groupId/lectures", ctrl.getGroupLectures);
router.get("/attendance/groups/:groupId/lectures/:lectureId", ctrl.getLectureDetail);

router.get("/students", ctrl.listStudents);
router.post("/students", ctrl.createStudent);
router.get("/students/:id", ctrl.getStudentProfile);
router.put("/students/:id", ctrl.updateStudent);
router.delete("/students/:id", ctrl.deleteStudent);
router.post("/students/:id/enrollments", ctrl.addStudentEnrollment);
router.delete("/students/:id/enrollments/:enrollmentId", ctrl.removeStudentEnrollment);

router.get("/parents", ctrl.listParents);
router.put("/parents/:id/link", ctrl.linkParent);

router.get("/teachers", ctrl.listTeachers);
router.post("/teachers", ctrl.createTeacher);
router.get("/teachers/:id", ctrl.getTeacherProfile);
router.put("/teachers/:id", ctrl.updateTeacher);
router.delete("/teachers/:id", ctrl.deleteTeacher);
router.post("/teachers/:id/groups", ctrl.assignTeacherGroup);
router.delete("/teachers/:id/groups/:groupId", ctrl.removeTeacherGroup);

router.get("/courses", ctrl.listCourses);
router.post("/courses", ctrl.createCourse);
router.put("/courses/:id", ctrl.updateCourse);
router.delete("/courses/:id", ctrl.deleteCourse);

router.get("/groups", ctrl.listGroups);
router.post("/groups", ctrl.createGroup);
router.put("/groups/:id", ctrl.updateGroup);
router.delete("/groups/:id", ctrl.deleteGroup);

module.exports = router;
