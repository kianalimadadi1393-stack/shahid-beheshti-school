export type UserRole = 'admin' | 'deputy' | 'teacher' | 'student' | 'parent';
export type GradeLevel = '7' | '8' | '9';

export interface UserProfile {
  uid: string;
  phone: string;
  email: string;
  displayName: string;
  role: UserRole;
  canEditSite: boolean;
  studentCode: string;
  gradeLevel: '7' | '8' | '9' | 'all';
  classId: string;
  subject: string;
  linkedStudentUid: string;
  status: 'active' | 'inactive';
  createdAt?: string;
  updatedAt?: string;
}

export interface DirectoryMember {
  uid: string;
  phone: string;
  displayName: string;
  role: UserRole;
  canEditSite: boolean;
  gradeLevel: '7' | '8' | '9' | 'all';
  classId: string;
  subject: string;
  status: 'active' | 'inactive';
}

export interface StaffMember {
  id: string;
  name: string;
  roleTitle: string;
  subject: string;
}

export interface SiteConfig {
  schoolName: string;
  heroKicker: string;
  heroTitle: string;
  heroSubtitle: string;
  aboutTitle: string;
  aboutBody: string;
  grade7Desc: string;
  grade8Desc: string;
  grade9Desc: string;
  contactPhone: string;
  contactAddress: string;
  contactHours: string;
  gallery1Title: string;
  gallery1Desc: string;
  gallery2Title: string;
  gallery2Desc: string;
  gallery3Title: string;
  gallery3Desc: string;
  staffList: StaffMember[];
}

export interface SchoolClass {
  id: string;
  name: string;
  gradeLevel: GradeLevel;
  academicYear: string;
  homeroomTeacherUid: string;
  capacity: number;
  createdBy: string;
}

export interface Course {
  id: string;
  title: string;
  subject: string;
  gradeLevel: GradeLevel;
  classId: string;
  teacherUid: string;
  teacherName: string;
  dayOfWeek: string;
  timeRange: string;
  weeklyHours: number;
  scheduleSlot: string;
}

export interface LiveSession {
  id: string;
  title: string;
  subject: string;
  gradeLevel: GradeLevel;
  classId: string;
  teacherUid: string;
  teacherName: string;
  scheduledJalali: string;
  scheduledTime: string;
  durationMinutes: number;
  status: 'scheduled' | 'live' | 'ended';
  allowStudentMic: boolean;
  allowStudentCam: boolean;
  allowChat: boolean;
}

export interface AttendanceRecord {
  id: string;
  sessionId: string;
  userUid: string;
  userName: string;
  role: UserRole;
  joinedAtLabel: string;
  leftAtLabel: string;
  durationSeconds: number;
  status: 'present' | 'late' | 'left';
}

export interface Assignment {
  id: string;
  title: string;
  subject: string;
  gradeLevel: GradeLevel;
  classId: string;
  teacherUid: string;
  teacherName: string;
  description: string;
  dueDateJalali: string;
  maxScore: number;
  status: 'active' | 'closed';
}

export interface Submission {
  id: string;
  assignmentId: string;
  studentUid: string;
  studentName: string;
  answerText: string;
  attachmentName: string;
  score: number;
  feedback: string;
  status: 'submitted' | 'graded';
}

export type QuestionType = 'mcq' | 'true_false' | 'short' | 'essay' | 'multi_select';

export interface ExamQuestion {
  id: string;
  type: QuestionType;
  prompt: string;
  options: string[];
  correctAnswer: string;
  points: number;
}

export interface Exam {
  id: string;
  title: string;
  subject: string;
  gradeLevel: GradeLevel;
  classId: string;
  teacherUid: string;
  teacherName: string;
  startJalali: string;
  durationMinutes: number;
  totalScore: number;
  shuffleQuestions: boolean;
  status: 'published' | 'closed';
  questions: ExamQuestion[];
}

export interface ExamAnswerItem {
  questionId: string;
  answer: string;
}

export interface ExamAttempt {
  id: string;
  examId: string;
  studentUid: string;
  studentName: string;
  answers: ExamAnswerItem[];
  autoScore: number;
  manualScore: number;
  totalScore: number;
  status: 'submitted' | 'graded';
}

export interface GradeRecord {
  id: string;
  studentUid: string;
  studentName: string;
  subject: string;
  gradeLevel: GradeLevel;
  classId: string;
  teacherUid: string;
  term: string;
  continuousScore: number;
  examScore: number;
  finalScore: number;
  notes: string;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  category: string;
  audience: 'all' | 'students' | 'teachers' | 'parents';
  isPublished: boolean;
  authorUid: string;
  authorName: string;
  jalaliDate: string;
}

export interface LibraryItem {
  id: string;
  title: string;
  subject: string;
  gradeLevel: '7' | '8' | '9' | 'all';
  category: string;
  description: string;
  fileName: string;
  fileUrl: string;
  uploaderUid: string;
  uploaderName: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  jalaliDate: string;
  timeLabel: string;
  type: string;
  gradeLevel: '7' | '8' | '9' | 'all';
  description: string;
  createdBy: string;
}

export interface ParentMessage {
  id: string;
  parentUid: string;
  parentName: string;
  studentUid: string;
  subject: string;
  body: string;
  replyText: string;
  status: 'open' | 'replied';
}

export interface ClassroomParticipant {
  peerId: string;
  uid: string;
  displayName: string;
  role: UserRole;
  micEnabled: boolean;
  camEnabled: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  speakApproved: boolean;
  drawApproved: boolean;
  uploadApproved: boolean;
  connectionQuality: 'good' | 'fair' | 'poor';
  joinedAt: number;
}

export interface WhiteboardElement {
  id: string;
  type: 'path' | 'line' | 'rect' | 'circle' | 'arrow' | 'text';
  points?: { x: number; y: number }[];
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  text?: string;
  color: string;
  strokeWidth: number;
  fontSize?: number;
  authorUid: string;
}

export interface WhiteboardPage {
  id: string;
  background: 'blank' | 'grid' | 'lined';
  backgroundImageUrl?: string | null;
  backgroundTitle?: string;
  elements: WhiteboardElement[];
}

export type StageMode = 'whiteboard' | 'video' | 'document';

export interface SharedStageMedia {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  kind: 'image' | 'pdf';
}

export interface ClassroomChatMessage {
  id: string;
  senderUid: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  timestamp: string;
  isPinned: boolean;
}

export interface ClassroomPoll {
  id: string;
  question: string;
  options: { id: string; label: string; votes: number }[];
  voterUids: string[];
  isOpen: boolean;
}

export interface RoomSettings {
  allowStudentMic: boolean;
  allowStudentCam: boolean;
  allowStudentDraw: boolean;
  allowStudentUpload: boolean;
  allowChat: boolean;
  isLocked: boolean;
  teacherNotice: string;
  timerEndAt: number | null;
  isRecording: boolean;
}

export interface UploadedSessionFile {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  url: string;
  uploaderName: string;
  uploadedAt: string;
}
