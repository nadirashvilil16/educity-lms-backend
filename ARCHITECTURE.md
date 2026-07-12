# EduCity LMS — Architecture

## Roles
`admin`, `teacher`, `student`, `parent` — single `User` collection, distinguished by `role`. One login endpoint; client redirects by role.

## Data model

```
User
  role: admin | teacher | student | parent
  firstName, lastName, email, phone, password (hashed), avatarUrl
  # student-only
  age, courseId, groupId, startDate, status (active|paused|dropped)
  parentId -> User(parent)
  # teacher-only
  courseIds: [Course], groupIds: [Group]
  # parent-only
  childId -> User(student)

Course
  name, description, durationWeeks, totalLectures, teacherId -> User

Group
  name, courseId -> Course, teacherId -> User
  studentIds: [User], schedule: [{ day, startTime, endTime }]

Lecture
  groupId -> Group, date, title, order, isCompleted

Attendance
  lectureId -> Lecture, groupId -> Group, studentId -> User
  status: present | absent, markedBy -> User(teacher), markedAt

Assignment
  groupId -> Group, teacherId -> User
  title, description, dueDate

Submission
  assignmentId -> Assignment, studentId -> User
  fileUrl, submittedAt
  status: pending | accepted | rejected
  score (0 if rejected, entered by teacher if accepted)

Grade
  studentId -> User, courseId -> Course, title, score, createdBy -> User(teacher), createdAt
  # ad-hoc points a teacher awards outside of assignments

Notification
  userId -> User, type, message, relatedId, isRead, createdAt
```

## Derived metrics (services/progress.service.js)
- **Attendance %** = present lectures / total held lectures for the student's group.
- **Course progress %** = completed lectures / totalLectures (Course).
- **Assignment score** = sum(Submission.score) / count over group's assignments; also exposed per-assignment.

## Bootstrap
There's no public UI to create an admin (the landing page only offers student/teacher/parent).
Run `npm run seed:admin` once (reads `ADMIN_EMAIL`/`ADMIN_PASSWORD` from `.env`) to create the first admin account.

## Role-based access (middleware/role.middleware.js)
- `admin` — full CRUD on Students/Teachers/Courses/Groups, read-only attendance analytics across everything.
- `teacher` — CRUD only within own `groupIds`/`courseIds` (ownership check in controller).
- `student` — read-only on own record (`req.user.id`).
- `parent` — read-only on `childId`'s record only.

## API map

```
POST   /api/auth/login
POST   /api/auth/register            public — role must be student|teacher|parent
GET    /api/auth/me                  any authenticated

GET    /api/admin/dashboard          admin
GET    /api/admin/attendance         admin  ?date&courseId&groupId&teacherId
CRUD   /api/admin/students           admin
CRUD   /api/admin/teachers           admin
CRUD   /api/admin/courses            admin
CRUD   /api/admin/groups             admin

GET    /api/teacher/dashboard        teacher
GET    /api/teacher/groups           teacher
GET    /api/teacher/groups/:id/students   teacher
GET    /api/teacher/groups/:id/lectures   teacher
POST   /api/teacher/groups/:id/lectures   teacher  { date, title }
POST   /api/teacher/attendance       teacher   { lectureId, studentId, status }
GET    /api/teacher/assignments      teacher
POST   /api/teacher/assignments      teacher
GET    /api/teacher/assignments/:assignmentId/submissions   teacher
PUT    /api/teacher/assignments/:assignmentId/submissions/:submissionId   teacher  { status, score }

GET    /api/student/dashboard        student
GET    /api/student/assignments      student
POST   /api/student/assignments/:id/submit   student  (multipart file)
GET    /api/student/attendance       student
GET    /api/student/grades           student

GET    /api/parent/dashboard         parent
GET    /api/parent/attendance        parent
GET    /api/parent/assignments       parent
GET    /api/parent/grades            parent

GET    /api/notifications            any authenticated
PUT    /api/notifications/:id/read   any authenticated
```

## Branching (per team workflow guide)
- `main` — stable/demo only, PR-only from `develop`.
- `develop` — integration branch.
- `backend/*` — this repo's feature branches (e.g. `backend/attendance-api`).
- `feature/*` — cross-repo integration branches when frontend+backend land together.
