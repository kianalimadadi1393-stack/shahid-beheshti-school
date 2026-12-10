# Security Specification & Payload-First TDD — Shahid Beheshti Smart School

## 1. Data Invariants
1. **Identity & Role Integrity**: A newly registered user in `/users/{uid}` can only self-register with `role == 'student'` and `uid == request.auth.uid`. Only an existing admin (`isAdmin()`) may promote a user to `'teacher'`, `'parent'`, or `'admin'`.
2. **PII Isolation**: `/users/{uid}` contains email and student codes and is readable only by the owner (`uid == request.auth.uid`) or an admin (`isAdmin()`). Non-PII roster info lives in `/directory/{uid}`.
3. **Master Gate on Subcollections**: `/liveSessions/{sessionId}/attendance/{recordId}`, `/assignments/{assignmentId}/submissions/{studentUid}`, and `/exams/{examId}/attempts/{studentUid}` validate parent existence via `exists(...)`.
4. **Teacher/Admin Authority**: Only verified teachers (`isTeacher()`) or admins (`isAdmin()`) can create/update live sessions, assignments, exams, or grades, and `teacherUid` must match `request.auth.uid` (unless `isAdmin()`).
5. **Student Ownership on Submissions & Attempts**: A student can only create/update their own submission (`studentUid == request.auth.uid`) or exam attempt (`studentUid == request.auth.uid`) and cannot self-assign `score` or `status: 'graded'`.
6. **Parent Data Isolation**: Parents can only list/read parentMessages where `resource.data.parentUid == request.auth.uid` and grades/attendance of their linked student (`linkedStudentUid`).
7. **Temporal Integrity**: All `createdAt` fields must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on create and update.

## 2. The "Dirty Dozen" Attack Payloads (Must Return PERMISSION_DENIED)
1. **Self-Privilege Escalation**: Student registers `/users/{uid}` with `role: "admin"`.
2. **Shadow Field Injection**: User creates `/users/{uid}` with extra field `isSuperUser: true`.
3. **ID Poisoning**: Client writes `/classes/abc...1500chars` (exceeding 128 chars or invalid chars).
4. **Email Spoofing**: Token with admin email `kianalimadadi1393@gmail.com` where `email_verified == false`.
5. **PII Blanket Read**: Student attempts `get(/users/{otherUid})` or `list(/users)`.
6. **Student Self-Grading**: Student updates `/assignments/{id}/submissions/{uid}` modifying `score` or `status: "graded"`.
7. **Orphaned Submission**: Student creates submission under non-existent `/assignments/missing-id/submissions/{uid}`.
8. **Blanket List Scrape**: Unauthenticated user queries `/announcements` without `isPublished == true && audience == 'all'`.
9. **Teacher Impersonation**: Student creates `/liveSessions/{id}` with `teacherUid` set to a teacher's UID.
10. **Immutable Timestamp Tampering**: Client updates `/assignments/{id}` and alters `createdAt`.
11. **Unbounded Array Poisoning**: Teacher creates `/exams/{id}` with `questions` list size > 50 or non-list type.
12. **Cross-Parent Message Read**: Parent A lists `/parentMessages` without filtering `parentUid == request.auth.uid`.
