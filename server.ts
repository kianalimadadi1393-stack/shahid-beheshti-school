import 'dotenv/config';
import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '20mb' }));

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'school-db.json');
const SESSION_KEY_FILE = path.resolve(DATA_DIR, '.session-key');

if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

function loadOrCreateSigningKey(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) return envSecret;
  try {
    if (fs.existsSync(SESSION_KEY_FILE)) {
      const existing = fs.readFileSync(SESSION_KEY_FILE, 'utf-8').trim();
      if (existing.length >= 32) return existing;
    }
  } catch {
    // Fall through to generation
  }
  const generated = crypto.randomBytes(32).toString('hex');
  try {
    fs.writeFileSync(SESSION_KEY_FILE, generated, { encoding: 'utf-8', mode: 0o600 });
  } catch {
    // Ignore disk write failure
  }
  return generated;
}

const SESSION_SIGNING_KEY = loadOrCreateSigningKey();

// ============================================================================
// Persistent School Store (Atomic JSON persistence in ./data/school-db.json)
// ============================================================================

type Role = 'admin' | 'deputy' | 'teacher' | 'student' | 'parent';

interface StoredUser {
  uid: string;
  phone: string;
  email: string;
  displayName: string;
  role: Role;
  canEditSite: boolean;
  studentCode: string;
  gradeLevel: '7' | '8' | '9' | 'all';
  classId: string;
  subject: string;
  linkedStudentUid: string;
  status: 'active' | 'inactive';
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
  updatedAt: string;
}

interface SiteConfig {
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
  staffList: Array<{ id: string; name: string; roleTitle: string; subject: string }>;
}

interface SchoolDatabase {
  users: StoredUser[];
  siteConfig: SiteConfig;
  classes: Array<Record<string, unknown>>;
  courses: Array<Record<string, unknown>>;
  liveSessions: Array<Record<string, unknown>>;
  attendance: Array<Record<string, unknown>>;
  assignments: Array<Record<string, unknown>>;
  submissions: Array<Record<string, unknown>>;
  exams: Array<Record<string, unknown>>;
  attempts: Array<Record<string, unknown>>;
  grades: Array<Record<string, unknown>>;
  announcements: Array<Record<string, unknown>>;
  libraryItems: Array<Record<string, unknown>>;
  calendarEvents: Array<Record<string, unknown>>;
  parentMessages: Array<Record<string, unknown>>;
}

function getShortJalaliToday(): string {
  return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Tehran',
  }).format(new Date());
}

function createInitialDb(): SchoolDatabase {
  const today = getShortJalaliToday();
  return {
    users: [],
    siteConfig: {
      schoolName: 'مدرسه هوشمند شهید بهشتی گرمسار',
      heroKicker: 'دوره اول متوسطه · شهرستان گرمسار',
      heroTitle: 'مدرسه آنلاین و سامانه جامع آموزش هوشمند شهید بهشتی گرمسار',
      heroSubtitle:
        'محیط یکپارچه تدریس زنده، کلاس آنلاین صوتی و تصویری با تخته هوشمند هم‌زمان، برگزاری آزمون‌های تستی و تشریحی، برنامه کلاسی و کارنامه تحصیلی برای پایه‌های هفتم، هشتم و نهم.',
      aboutTitle: 'درباره دبیرستان دوره اول متوسطه شهید بهشتی گرمسار',
      aboutBody:
        'دبیرستان شهید بهشتی دوره اول متوسطه گرمسار با هدف ارتقای کیفیت آموزش حضوری و مجازی، سامانه یکپارچه مدرسه هوشمند را راه‌اندازی کرده است. مدیر، معاونان و همکاران دارای دسترسی می‌توانند تمامی بخش‌های سایت، اخبار و برنامه کلاسی را مستقیماً مدیریت و ویرایش کنند.',
      grade7Desc: 'ورود به دوره اول متوسطه با تمرکز بر پایه‌گذاری ریاضی، علوم تجربی و مهارت‌های پژوهش.',
      grade8Desc: 'تعمیم یادگیری آزمایشگاهی، کاروفناوری، زبان انگلیسی و آزمون‌های تحلیلی آنلاین.',
      grade9Desc: 'آماده‌سازی جامع برای هدایت تحصیلی و امتحانات هماهنگ پایان دوره اول متوسطه.',
      contactPhone: 'قابل ویرایش توسط مدیر در پنل یا حالت ویرایش سایت',
      contactAddress: 'گرمسار — دبیرستان دوره اول متوسطه شهید بهشتی',
      contactHours: 'شنبه تا چهارشنبه · ۰۷:۳۰ تا ۱۴:۰۰',
      gallery1Title: 'کلاس‌های هوشمند و تدریس تعاملی',
      gallery1Desc: 'بهره‌گیری از تخته تعاملی، ارائه فایل‌های درسی و ثبت حضور خودکار در جلسات آنلاین.',
      gallery2Title: 'آزمایشگاه علوم و کارگاه رایانه',
      gallery2Desc: 'اجرای آزمایش‌های علوم تجربی، کار با میکروسکوپ و پروژه‌های کاروفناوری دوره اول متوسطه.',
      gallery3Title: 'کتابخانه دیجیتال و بانک جزوات',
      gallery3Desc: 'دسترسی دسته‌بندی‌شده به جزوات معلمان، کتاب‌های درسی و نمونه‌سؤالات امتحانی پایه‌های هفتم تا نهم.',
      staffList: [
        { id: 'st-1', name: 'کادر مدیریت و معاونت مدرسه', roleTitle: 'مدیر و معاونان', subject: 'قابل ویرایش در پنل مدیریت' },
      ],
    },
    classes: [
      {
        id: 'cls-7-1',
        name: 'هفتم ۱ (شهید فهمیده)',
        gradeLevel: '7',
        academicYear: '۱۴۰۴-۱۴۰۵',
        homeroomTeacherUid: '',
        capacity: 30,
        createdBy: 'system',
      },
      {
        id: 'cls-8-1',
        name: 'هشتم ۱ (ابن‌سینا)',
        gradeLevel: '8',
        academicYear: '۱۴۰۴-۱۴۰۵',
        homeroomTeacherUid: '',
        capacity: 30,
        createdBy: 'system',
      },
      {
        id: 'cls-9-1',
        name: 'نهم ۱ (شهید بهشتی)',
        gradeLevel: '9',
        academicYear: '۱۴۰۴-۱۴۰۵',
        homeroomTeacherUid: '',
        capacity: 30,
        createdBy: 'system',
      },
    ],
    courses: [
      {
        id: 'crs-1',
        title: 'ریاضی هفتم',
        subject: 'ریاضی',
        gradeLevel: '7',
        classId: 'cls-7-1',
        teacherUid: '',
        teacherName: 'دبیر ریاضی',
        dayOfWeek: 'شنبه',
        timeRange: '۰۸:۰۰ تا ۰۹:۱۵',
        weeklyHours: 4,
        scheduleSlot: 'شنبه ۰۸:۰۰ تا ۰۹:۱۵',
      },
      {
        id: 'crs-2',
        title: 'علوم تجربی هشتم',
        subject: 'علوم تجربی',
        gradeLevel: '8',
        classId: 'cls-8-1',
        teacherUid: '',
        teacherName: 'دبیر علوم',
        dayOfWeek: 'یکشنبه',
        timeRange: '۰۹:۳۰ تا ۱۰:۴۵',
        weeklyHours: 3,
        scheduleSlot: 'یکشنبه ۰۹:۳۰ تا ۱۰:۴۵',
      },
    ],
    liveSessions: [
      {
        id: 'live-sample-1',
        title: 'کلاس آنلاین نمونه — ریاضی هفتم',
        subject: 'ریاضی',
        gradeLevel: '7',
        classId: 'cls-7-1',
        teacherUid: '',
        teacherName: 'مدرس کلاس',
        scheduledJalali: today,
        scheduledTime: '۱۰:۰۰',
        durationMinutes: 45,
        status: 'live',
        allowStudentMic: false,
        allowStudentCam: false,
        allowChat: true,
      },
    ],
    attendance: [],
    assignments: [],
    submissions: [],
    exams: [],
    attempts: [],
    grades: [],
    announcements: [
      {
        id: 'ann-welcome',
        title: 'راه‌اندازی سامانه هوشمند و ورود آسان با شماره موبایل',
        body: 'دانش‌آموزان، معلمان، معاونان و اولیای گرامی می‌توانند از طریق شماره موبایل و نام و نام خانوادگی وارد سامانه شوند و از کلاس آنلاین زنده و برنامه کلاسی استفاده کنند.',
        category: 'آموزشی',
        audience: 'all',
        isPublished: true,
        authorUid: 'system',
        authorName: 'مدیریت مدرسه',
        jalaliDate: today,
      },
    ],
    libraryItems: [],
    calendarEvents: [
      {
        id: 'cal-1',
        title: 'آغاز ارزشیابی مستمر نیم‌سال',
        jalaliDate: today,
        timeLabel: '۰۸:۳۰',
        type: 'امتحان',
        gradeLevel: 'all',
        description: 'برنامه امتحانات پایه‌های هفتم، هشتم و نهم',
        createdBy: 'system',
      },
    ],
    parentMessages: [],
  };
}

function loadDb(): SchoolDatabase {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<SchoolDatabase>;
      const base = createInitialDb();
      return {
        ...base,
        ...parsed,
        siteConfig: { ...base.siteConfig, ...(parsed.siteConfig || {}) },
      };
    }
  } catch (err) {
    console.error('Failed to read DB file, starting fresh:', err);
  }
  const initial = createInitialDb();
  saveDb(initial);
  return initial;
}

function saveDb(data: SchoolDatabase) {
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmp, DB_FILE);
}

const store: SchoolDatabase = loadDb();

// ============================================================================
// Password Hashing, Phone Normalization & Token Security
// ============================================================================

function normalizePhone(raw: string): string {
  const mapFa: Record<string, string> = {
    '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
    '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
    '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
    '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  };
  const ascii = String(raw || '')
    .trim()
    .replace(/[۰-۹٠-٩]/g, (c) => mapFa[c] || c)
    .replace(/[\s\-()]/g, '');
  if (ascii.startsWith('+98')) return `0${ascii.slice(3)}`;
  if (ascii.startsWith('98') && ascii.length === 12) return `0${ascii.slice(2)}`;
  return ascii;
}

function isValidIranPhone(phone: string): boolean {
  return /^09\d{9}$/.test(phone);
}

function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const useSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, useSalt, 64).toString('hex');
  return { hash: derived, salt: useSalt };
}

function verifyPassword(password: string, hash: string, salt: string): boolean {
  if (!hash || !salt) return false;
  const candidate = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, 'hex');
  if (candidate.length !== stored.length) return false;
  return crypto.timingSafeEqual(candidate, stored);
}

function signSessionToken(uid: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(payload).digest('base64url');
  return `sb.${payload}.${sig}`;
}

function verifySessionToken(token: string): string | null {
  if (!token.startsWith('sb.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as {
      uid: string;
      exp: number;
    };
    if (!parsed.uid || parsed.exp < Date.now()) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

function toPublicUser(u: StoredUser) {
  const { passwordHash: _h, passwordSalt: _s, ...rest } = u;
  return rest;
}

function parseCookieToken(cookieHeader: string | undefined): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name === 'sb_session') {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function setSessionCookie(req: express.Request, res: express.Response, token: string) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie('sb_session', token, {
    httpOnly: true,
    path: '/',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
  });
}

function clearSessionCookie(req: express.Request, res: express.Response) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.clearCookie('sb_session', {
    httpOnly: true,
    path: '/',
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
  });
}

function getBearerToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return parseCookieToken(req.headers.cookie);
}

async function resolveAuthUser(token: string | null): Promise<StoredUser | null> {
  if (!token) return null;
  const localUid = verifySessionToken(token);
  if (!localUid) return null;
  const found = store.users.find((u) => u.uid === localUid && u.status === 'active');
  return found || null;
}

function canEditSite(u: StoredUser): boolean {
  return u.role === 'admin' || u.role === 'deputy' || u.canEditSite === true;
}

function canManageEducation(u: StoredUser): boolean {
  return u.role === 'admin' || u.role === 'deputy' || u.role === 'teacher' || u.canEditSite === true;
}

function canManageAdminOrDeputy(u: StoredUser): boolean {
  return u.role === 'admin' || u.role === 'deputy' || u.canEditSite === true;
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
}

// Middleware to require authenticated user
async function requireAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const user = await resolveAuthUser(getBearerToken(req));
  if (!user) {
    res.status(401).json({ error: 'احراز هویت الزامی است. لطفاً وارد شوید.' });
    return;
  }
  (req as express.Request & { authUser: StoredUser }).authUser = user;
  next();
}

function getReqUser(req: express.Request): StoredUser {
  return (req as express.Request & { authUser: StoredUser }).authUser;
}

// ============================================================================
// Auth Routes (Phone + Full Name + Password & First-Run Admin Claim)
// ============================================================================

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'shahid-beheshti-smart-school', activeRooms: rooms.size });
});

app.get('/api/auth/bootstrap-status', (_req, res) => {
  const hasAdmin = store.users.some((u) => u.role === 'admin');
  const envPasscodeConfigured = Boolean(process.env.ADMIN_PASSCODE?.trim());
  res.json({
    needsAdminClaim: !hasAdmin && !envPasscodeConfigured,
    envPasscodeConfigured,
    hasAdmin,
  });
});

app.post('/api/auth/claim-admin', (req, res) => {
  const hasAdmin = store.users.some((u) => u.role === 'admin');
  const envPasscodeConfigured = Boolean(process.env.ADMIN_PASSCODE?.trim());
  if (hasAdmin || envPasscodeConfigured) {
    res.status(403).json({ error: 'مدیر اصلی قبلاً ثبت شده است. از بخش ورود استفاده کنید.' });
    return;
  }

  const { phone, displayName, password } = req.body as {
    phone?: string;
    displayName?: string;
    password?: string;
  };
  const cleanPhone = normalizePhone(phone || '');
  const cleanName = String(displayName || '').trim();
  const cleanPass = String(password || '');

  if (!isValidIranPhone(cleanPhone)) {
    res.status(400).json({ error: 'شماره موبایل معتبر وارد کنید (مثلاً 09123456789).' });
    return;
  }
  if (cleanName.length < 2) {
    res.status(400).json({ error: 'نام و نام خانوادگی را وارد کنید.' });
    return;
  }
  if (cleanPass.length < 4) {
    res.status(400).json({ error: 'رمز عبور باید حداقل ۴ کاراکتر باشد.' });
    return;
  }

  const { hash, salt } = hashPassword(cleanPass);
  const now = new Date().toISOString();
  const uid = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const adminUser: StoredUser = {
    uid,
    phone: cleanPhone,
    email: '',
    displayName: cleanName,
    role: 'admin',
    canEditSite: true,
    studentCode: '',
    gradeLevel: 'all',
    classId: '',
    subject: 'مدیریت مدرسه',
    linkedStudentUid: '',
    status: 'active',
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: now,
    updatedAt: now,
  };
  store.users.push(adminUser);
  saveDb(store);

  const token = signSessionToken(uid);
  setSessionCookie(req, res, token);
  res.json({ token, user: toPublicUser(adminUser) });
});

app.post('/api/auth/register', (req, res) => {
  const { phone, displayName, password, role, gradeLevel } = req.body as {
    phone?: string;
    displayName?: string;
    password?: string;
    role?: string;
    gradeLevel?: string;
  };

  const cleanPhone = normalizePhone(phone || '');
  const cleanName = String(displayName || '').trim();
  const cleanPass = String(password || '');

  if (!isValidIranPhone(cleanPhone)) {
    res.status(400).json({ error: 'شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود.' });
    return;
  }
  if (cleanName.length < 2) {
    res.status(400).json({ error: 'نام و نام خانوادگی را به‌درستی وارد کنید.' });
    return;
  }
  if (cleanPass.length < 4) {
    res.status(400).json({ error: 'رمز عبور حداقل ۴ کاراکتر باشد.' });
    return;
  }

  if (store.users.some((u) => u.phone === cleanPhone)) {
    res.status(409).json({ error: 'این شماره موبایل قبلاً ثبت شده است. لطفاً وارد شوید.' });
    return;
  }

  // Self-registration only allows student or parent (admins/deputies/teachers are assigned by Admin)
  const safeRole: Role = role === 'parent' ? 'parent' : 'student';
  const safeGrade = gradeLevel === '8' || gradeLevel === '9' ? gradeLevel : '7';

  const { hash, salt } = hashPassword(cleanPass);
  const now = new Date().toISOString();
  const uid = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;

  const newUser: StoredUser = {
    uid,
    phone: cleanPhone,
    email: '',
    displayName: cleanName,
    role: safeRole,
    canEditSite: false,
    studentCode: safeRole === 'student' ? `SB-${cleanPhone.slice(-4)}` : '',
    gradeLevel: safeRole === 'parent' ? 'all' : safeGrade,
    classId: '',
    subject: '',
    linkedStudentUid: '',
    status: 'active',
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: now,
    updatedAt: now,
  };
  store.users.push(newUser);
  saveDb(store);

  const token = signSessionToken(uid);
  setSessionCookie(req, res, token);
  res.json({ token, user: toPublicUser(newUser) });
});

app.post('/api/auth/login', (req, res) => {
  const { phone, displayName, password } = req.body as {
    phone?: string;
    displayName?: string;
    password?: string;
  };
  const cleanPhone = normalizePhone(phone || '');
  const cleanPass = String(password || '');

  if (!isValidIranPhone(cleanPhone)) {
    res.status(400).json({ error: 'شماره موبایل معتبر وارد کنید (مثلاً 09123456789).' });
    return;
  }

  // Check ADMIN_PASSCODE override if configured in env
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  let user = store.users.find((u) => u.phone === cleanPhone);

  if (!user && envPasscode && cleanPass === envPasscode) {
    const cleanName = String(displayName || '').trim() || 'مدیر مدرسه';
    const { hash, salt } = hashPassword(cleanPass);
    const now = new Date().toISOString();
    user = {
      uid: `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      phone: cleanPhone,
      email: '',
      displayName: cleanName,
      role: 'admin',
      canEditSite: true,
      studentCode: '',
      gradeLevel: 'all',
      classId: '',
      subject: 'مدیریت مدرسه',
      linkedStudentUid: '',
      status: 'active',
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: now,
      updatedAt: now,
    };
    store.users.push(user);
    saveDb(store);
  }

  if (!user) {
    res.status(401).json({ error: 'حسابی با این شماره یافت نشد. از تب «ثبت‌نام سریع» استفاده کنید.' });
    return;
  }

  if (user.status !== 'active') {
    res.status(403).json({ error: 'حساب کاربری شما غیرفعال شده است.' });
    return;
  }

  const envAdminPassMatch = user.role === 'admin' && envPasscode && cleanPass === envPasscode;
  if (!envAdminPassMatch && !verifyPassword(cleanPass, user.passwordHash, user.passwordSalt)) {
    res.status(401).json({ error: 'رمز عبور اشتباه است.' });
    return;
  }

  // Optionally update displayName if provided on login
  if (displayName && displayName.trim().length >= 2 && displayName.trim() !== user.displayName) {
    user.displayName = displayName.trim().slice(0, 100);
    user.updatedAt = new Date().toISOString();
    saveDb(store);
  }

  const token = signSessionToken(user.uid);
  setSessionCookie(req, res, token);
  res.json({ token, user: toPublicUser(user) });
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const user = getReqUser(req);
  const token = signSessionToken(user.uid);
  res.json({ user: toPublicUser(user), token });
});

// ============================================================================
// Site Content CMS (Public GET, Admin/Deputy/Permitted PUT)
// ============================================================================

app.get('/api/site-config', (_req, res) => {
  res.json({ siteConfig: store.siteConfig });
});

app.put('/api/site-config', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canEditSite(actor)) {
    res.status(403).json({ error: 'شما مجوز ویرایش محتوای سایت را ندارید.' });
    return;
  }
  const body = req.body as Partial<SiteConfig>;
  store.siteConfig = {
    ...store.siteConfig,
    ...body,
    staffList: Array.isArray(body.staffList) ? body.staffList.slice(0, 50) : store.siteConfig.staffList,
  };
  saveDb(store);
  res.json({ siteConfig: store.siteConfig });
});

// ============================================================================
// Users, Admins, Deputies & Edit Permission Management
// ============================================================================

app.get('/api/directory', requireAuth, (_req, res) => {
  const members = store.users.map((u) => ({
    uid: u.uid,
    phone: u.phone,
    displayName: u.displayName,
    role: u.role,
    canEditSite: u.canEditSite,
    gradeLevel: u.gradeLevel,
    classId: u.classId,
    subject: u.subject,
    status: u.status,
  }));
  res.json({ directory: members });
});

app.get('/api/users', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageAdminOrDeputy(actor)) {
    res.status(403).json({ error: 'دسترسی فقط برای مدیر و معاون مجاز است.' });
    return;
  }
  res.json({ users: store.users.map(toPublicUser) });
});

app.post('/api/users', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageAdminOrDeputy(actor)) {
    res.status(403).json({ error: 'شما مجوز افزودن کاربر را ندارید.' });
    return;
  }
  const { phone, displayName, password, role, canEditSite: grantEdit, gradeLevel, subject, linkedStudentUid } =
    req.body as {
      phone?: string;
      displayName?: string;
      password?: string;
      role?: Role;
      canEditSite?: boolean;
      gradeLevel?: '7' | '8' | '9' | 'all';
      subject?: string;
      linkedStudentUid?: string;
    };

  const cleanPhone = normalizePhone(phone || '');
  const cleanName = String(displayName || '').trim();
  const cleanPass = String(password || '');

  if (!isValidIranPhone(cleanPhone)) {
    res.status(400).json({ error: 'شماره موبایل معتبر وارد کنید (۱۱ رقم با ۰۹).' });
    return;
  }
  if (cleanName.length < 2 || cleanPass.length < 4) {
    res.status(400).json({ error: 'نام و رمز عبور (حداقل ۴ کاراکتر) الزامی است.' });
    return;
  }
  if (store.users.some((u) => u.phone === cleanPhone)) {
    res.status(409).json({ error: 'این شماره موبایل قبلاً ثبت شده است.' });
    return;
  }

  const targetRole: Role =
    role === 'admin' || role === 'deputy' || role === 'teacher' || role === 'parent' ? role : 'student';

  // Only an admin can create another admin
  if (targetRole === 'admin' && actor.role !== 'admin') {
    res.status(403).json({ error: 'فقط مدیر اصلی می‌تواند مدیر جدید اضافه کند.' });
    return;
  }

  const { hash, salt } = hashPassword(cleanPass);
  const now = new Date().toISOString();
  const newUser: StoredUser = {
    uid: `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
    phone: cleanPhone,
    email: '',
    displayName: cleanName,
    role: targetRole,
    canEditSite: targetRole === 'admin' ? true : Boolean(grantEdit || targetRole === 'deputy'),
    studentCode: targetRole === 'student' ? `SB-${cleanPhone.slice(-4)}` : '',
    gradeLevel: gradeLevel || (targetRole === 'student' ? '7' : 'all'),
    classId: '',
    subject: String(subject || '').slice(0, 80),
    linkedStudentUid: String(linkedStudentUid || ''),
    status: 'active',
    passwordHash: hash,
    passwordSalt: salt,
    createdAt: now,
    updatedAt: now,
  };
  store.users.push(newUser);
  saveDb(store);
  res.json({ user: toPublicUser(newUser) });
});

app.put('/api/users/:uid', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageAdminOrDeputy(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  const target = store.users.find((u) => u.uid === req.params.uid);
  if (!target) {
    res.status(404).json({ error: 'کاربر یافت نشد.' });
    return;
  }

  const { displayName, phone, role, canEditSite: grantEdit, gradeLevel, classId, subject, linkedStudentUid, status, newPassword } =
    req.body as Partial<StoredUser> & { newPassword?: string };

  if ((target.role === 'admin' || role === 'admin') && actor.role !== 'admin') {
    res.status(403).json({ error: 'فقط مدیر اصلی می‌تواند حساب مدیران را تغییر دهد.' });
    return;
  }

  if (typeof displayName === 'string' && displayName.trim().length >= 2) {
    target.displayName = displayName.trim().slice(0, 100);
  }
  if (typeof phone === 'string' && phone.trim()) {
    const cleanPhone = normalizePhone(phone);
    if (!isValidIranPhone(cleanPhone)) {
      res.status(400).json({ error: 'شماره موبایل نامعتبر است.' });
      return;
    }
    if (store.users.some((u) => u.phone === cleanPhone && u.uid !== target.uid)) {
      res.status(409).json({ error: 'این شماره قبلاً برای کاربر دیگری ثبت شده است.' });
      return;
    }
    target.phone = cleanPhone;
  }
  if (role && ['admin', 'deputy', 'teacher', 'student', 'parent'].includes(role)) {
    target.role = role;
  }
  if (typeof grantEdit === 'boolean') {
    target.canEditSite = target.role === 'admin' ? true : grantEdit;
  }
  if (gradeLevel && ['7', '8', '9', 'all'].includes(gradeLevel)) {
    target.gradeLevel = gradeLevel;
  }
  if (typeof classId === 'string') target.classId = classId;
  if (typeof subject === 'string') target.subject = subject;
  if (typeof linkedStudentUid === 'string') target.linkedStudentUid = linkedStudentUid;
  if (status === 'active' || status === 'inactive') target.status = status;
  if (typeof newPassword === 'string' && newPassword.trim().length >= 4) {
    const { hash, salt } = hashPassword(newPassword.trim());
    target.passwordHash = hash;
    target.passwordSalt = salt;
  }

  target.updatedAt = new Date().toISOString();
  saveDb(store);
  res.json({ user: toPublicUser(target) });
});

app.delete('/api/users/:uid', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (actor.role !== 'admin') {
    res.status(403).json({ error: 'فقط مدیر اصلی می‌تواند کاربر را حذف کند.' });
    return;
  }
  if (actor.uid === req.params.uid) {
    res.status(400).json({ error: 'نمی‌توانید حساب خودتان را حذف کنید.' });
    return;
  }
  store.users = store.users.filter((u) => u.uid !== req.params.uid);
  saveDb(store);
  res.json({ ok: true });
});

// ============================================================================
// Classes & Weekly Schedule (برنامه کلاسی — Full Create/Edit/Delete)
// ============================================================================

app.get('/api/classes', requireAuth, (_req, res) => {
  res.json({ classes: store.classes });
});

app.post('/api/classes', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageAdminOrDeputy(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  const item = {
    id: `cls_${crypto.randomUUID().slice(0, 8)}`,
    name: String(req.body.name || '').trim(),
    gradeLevel: req.body.gradeLevel || '7',
    academicYear: String(req.body.academicYear || '۱۴۰۴-۱۴۰۵'),
    homeroomTeacherUid: String(req.body.homeroomTeacherUid || actor.uid),
    capacity: Number(req.body.capacity) || 30,
    createdBy: actor.uid,
  };
  store.classes.push(item);
  saveDb(store);
  res.json({ item });
});

app.delete('/api/classes/:id', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageAdminOrDeputy(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  store.classes = store.classes.filter((c) => c.id !== req.params.id);
  saveDb(store);
  res.json({ ok: true });
});

app.get('/api/courses', requireAuth, (_req, res) => {
  res.json({ courses: store.courses });
});

app.post('/api/courses', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  const dayOfWeek = String(req.body.dayOfWeek || 'شنبه').trim();
  const timeRange = String(req.body.timeRange || '۰۸:۰۰ تا ۰۹:۱۵').trim();
  const scheduleSlot = String(req.body.scheduleSlot || `${dayOfWeek} ${timeRange}`).trim();
  const item = {
    id: `crs_${crypto.randomUUID().slice(0, 8)}`,
    title: String(req.body.title || '').trim(),
    subject: String(req.body.subject || 'ریاضی'),
    gradeLevel: req.body.gradeLevel || '7',
    classId: String(req.body.classId || ''),
    teacherUid: String(req.body.teacherUid || actor.uid),
    teacherName: String(req.body.teacherName || actor.displayName),
    dayOfWeek,
    timeRange,
    weeklyHours: Number(req.body.weeklyHours) || 2,
    scheduleSlot,
  };
  store.courses.push(item);
  saveDb(store);
  res.json({ item });
});

app.put('/api/courses/:id', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  const idx = store.courses.findIndex((c) => c.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'ردیف برنامه کلاسی یافت نشد.' });
    return;
  }
  const prev = store.courses[idx];
  const dayOfWeek = String(req.body.dayOfWeek ?? prev.dayOfWeek ?? 'شنبه');
  const timeRange = String(req.body.timeRange ?? prev.timeRange ?? '');
  const scheduleSlot = String(req.body.scheduleSlot ?? `${dayOfWeek} ${timeRange}`).trim();
  store.courses[idx] = {
    ...prev,
    title: String(req.body.title ?? prev.title),
    subject: String(req.body.subject ?? prev.subject),
    gradeLevel: req.body.gradeLevel ?? prev.gradeLevel,
    classId: String(req.body.classId ?? prev.classId ?? ''),
    teacherName: String(req.body.teacherName ?? prev.teacherName),
    dayOfWeek,
    timeRange,
    weeklyHours: Number(req.body.weeklyHours ?? prev.weeklyHours),
    scheduleSlot,
  };
  saveDb(store);
  res.json({ item: store.courses[idx] });
});

app.delete('/api/courses/:id', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  store.courses = store.courses.filter((c) => c.id !== req.params.id);
  saveDb(store);
  res.json({ ok: true });
});

// ============================================================================
// Live Sessions & Attendance
// ============================================================================

app.get('/api/sessions', requireAuth, (_req, res) => {
  res.json({ sessions: store.liveSessions });
});

app.post('/api/sessions', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  const item = {
    id: `ses_${crypto.randomUUID().slice(0, 8)}`,
    title: String(req.body.title || '').trim(),
    subject: String(req.body.subject || 'ریاضی'),
    gradeLevel: req.body.gradeLevel || '7',
    classId: String(req.body.classId || ''),
    teacherUid: actor.uid,
    teacherName: String(req.body.teacherName || actor.displayName),
    scheduledJalali: String(req.body.scheduledJalali || getShortJalaliToday()),
    scheduledTime: String(req.body.scheduledTime || '۰۹:۰۰'),
    durationMinutes: Number(req.body.durationMinutes) || 45,
    status: req.body.status || 'live',
    allowStudentMic: Boolean(req.body.allowStudentMic),
    allowStudentCam: Boolean(req.body.allowStudentCam),
    allowChat: req.body.allowChat !== false,
  };
  store.liveSessions.unshift(item);
  saveDb(store);
  res.json({ item });
});

app.put('/api/sessions/:id', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  const idx = store.liveSessions.findIndex((s) => s.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'جلسه یافت نشد.' });
    return;
  }
  store.liveSessions[idx] = { ...store.liveSessions[idx], ...req.body, id: req.params.id };
  saveDb(store);
  res.json({ item: store.liveSessions[idx] });
});

app.delete('/api/sessions/:id', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  store.liveSessions = store.liveSessions.filter((s) => s.id !== req.params.id);
  saveDb(store);
  res.json({ ok: true });
});

app.get('/api/sessions/:sessionId/attendance', requireAuth, (req, res) => {
  const sessionId = sanitizeId(String(req.params.sessionId || ''));
  const room = rooms.get(sessionId);
  const persisted = store.attendance.filter((a) => a.sessionId === sessionId);
  const liveEntries = room
    ? room.attendance.map((a) => ({
        id: a.id,
        sessionId,
        userUid: a.uid,
        userName: a.displayName,
        role: a.role,
        joinedAtLabel: a.joinedAt,
        leftAtLabel: a.leftAt || 'حاضر',
        durationSeconds: a.durationSeconds,
        status: a.leftAt ? 'left' : 'present',
      }))
    : [];
  const merged = [...liveEntries, ...persisted.filter((p) => !liveEntries.some((l) => l.id === p.id))];
  res.json({ attendance: merged });
});

// ============================================================================
// Assignments & Submissions
// ============================================================================

app.get('/api/assignments', requireAuth, (_req, res) => {
  res.json({ assignments: store.assignments });
});

app.post('/api/assignments', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  const item = {
    id: `asg_${crypto.randomUUID().slice(0, 8)}`,
    title: String(req.body.title || '').trim(),
    subject: String(req.body.subject || 'ریاضی'),
    gradeLevel: req.body.gradeLevel || '7',
    classId: String(req.body.classId || ''),
    teacherUid: actor.uid,
    teacherName: actor.displayName,
    description: String(req.body.description || ''),
    dueDateJalali: String(req.body.dueDateJalali || getShortJalaliToday()),
    maxScore: Number(req.body.maxScore) || 20,
    status: 'active',
  };
  store.assignments.unshift(item);
  saveDb(store);
  res.json({ item });
});

app.delete('/api/assignments/:id', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  store.assignments = store.assignments.filter((a) => a.id !== req.params.id);
  saveDb(store);
  res.json({ ok: true });
});

app.get('/api/assignments/:id/submissions', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  const all = store.submissions.filter((s) => s.assignmentId === req.params.id);
  if (canManageEducation(actor)) {
    res.json({ submissions: all });
  } else {
    res.json({ submissions: all.filter((s) => s.studentUid === actor.uid) });
  }
});

app.post('/api/assignments/:id/submissions', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  const assignmentId = req.params.id;
  const idx = store.submissions.findIndex(
    (s) => s.assignmentId === assignmentId && s.studentUid === actor.uid
  );
  const record = {
    id: `${assignmentId}_${actor.uid}`,
    assignmentId,
    studentUid: actor.uid,
    studentName: actor.displayName,
    answerText: String(req.body.answerText || ''),
    attachmentName: String(req.body.attachmentName || ''),
    score: idx >= 0 ? (store.submissions[idx].score as number) : -1,
    feedback: idx >= 0 ? (store.submissions[idx].feedback as string) : '',
    status: 'submitted',
  };
  if (idx >= 0) store.submissions[idx] = record;
  else store.submissions.push(record);
  saveDb(store);
  res.json({ submission: record });
});

app.put('/api/assignments/:id/submissions/:studentUid', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  const idx = store.submissions.findIndex(
    (s) => s.assignmentId === req.params.id && s.studentUid === req.params.studentUid
  );
  if (idx === -1) {
    res.status(404).json({ error: 'پاسخ یافت نشد.' });
    return;
  }
  store.submissions[idx] = {
    ...store.submissions[idx],
    score: Number(req.body.score ?? 0),
    feedback: String(req.body.feedback || ''),
    status: 'graded',
  };
  saveDb(store);
  res.json({ submission: store.submissions[idx] });
});

// ============================================================================
// Exams & Attempts
// ============================================================================

app.get('/api/exams', requireAuth, (_req, res) => {
  res.json({ exams: store.exams });
});

app.post('/api/exams', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  const item = {
    id: `exm_${crypto.randomUUID().slice(0, 8)}`,
    title: String(req.body.title || '').trim(),
    subject: String(req.body.subject || 'ریاضی'),
    gradeLevel: req.body.gradeLevel || '7',
    classId: String(req.body.classId || ''),
    teacherUid: actor.uid,
    teacherName: actor.displayName,
    startJalali: String(req.body.startJalali || getShortJalaliToday()),
    durationMinutes: Number(req.body.durationMinutes) || 30,
    totalScore: Number(req.body.totalScore) || 20,
    shuffleQuestions: Boolean(req.body.shuffleQuestions),
    status: 'published',
    questions: Array.isArray(req.body.questions) ? req.body.questions : [],
  };
  store.exams.unshift(item);
  saveDb(store);
  res.json({ item });
});

app.delete('/api/exams/:id', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  store.exams = store.exams.filter((e) => e.id !== req.params.id);
  saveDb(store);
  res.json({ ok: true });
});

app.get('/api/exams/:id/attempts', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  const all = store.attempts.filter((a) => a.examId === req.params.id);
  if (canManageEducation(actor)) {
    res.json({ attempts: all });
  } else {
    res.json({ attempts: all.filter((a) => a.studentUid === actor.uid) });
  }
});

app.post('/api/exams/:id/attempts', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  const examId = req.params.id;
  if (store.attempts.some((a) => a.examId === examId && a.studentUid === actor.uid)) {
    res.status(409).json({ error: 'شما قبلاً در این آزمون شرکت کرده‌اید.' });
    return;
  }
  const attempt = {
    id: `${examId}_${actor.uid}`,
    examId,
    studentUid: actor.uid,
    studentName: actor.displayName,
    answers: Array.isArray(req.body.answers) ? req.body.answers : [],
    autoScore: Number(req.body.autoScore) || 0,
    manualScore: 0,
    totalScore: Number(req.body.autoScore) || 0,
    status: req.body.status === 'graded' ? 'graded' : 'submitted',
  };
  store.attempts.push(attempt);
  saveDb(store);
  res.json({ attempt });
});

app.put('/api/exams/:id/attempts/:studentUid', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  const idx = store.attempts.findIndex(
    (a) => a.examId === req.params.id && a.studentUid === req.params.studentUid
  );
  if (idx === -1) {
    res.status(404).json({ error: 'نتیجه یافت نشد.' });
    return;
  }
  const manualScore = Number(req.body.manualScore || 0);
  const autoScore = Number(store.attempts[idx].autoScore || 0);
  store.attempts[idx] = {
    ...store.attempts[idx],
    manualScore,
    totalScore: autoScore + manualScore,
    status: 'graded',
  };
  saveDb(store);
  res.json({ attempt: store.attempts[idx] });
});

// ============================================================================
// Grades, Announcements, Calendar, Library & Parent Messages
// ============================================================================

app.get('/api/grades', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (canManageEducation(actor)) {
    res.json({ grades: store.grades });
  } else {
    const targetUid = actor.role === 'parent' && actor.linkedStudentUid ? actor.linkedStudentUid : actor.uid;
    res.json({ grades: store.grades.filter((g) => g.studentUid === targetUid) });
  }
});

app.post('/api/grades', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  const item = {
    id: `grd_${crypto.randomUUID().slice(0, 8)}`,
    studentUid: String(req.body.studentUid || actor.uid),
    studentName: String(req.body.studentName || 'دانش‌آموز'),
    subject: String(req.body.subject || 'ریاضی'),
    gradeLevel: req.body.gradeLevel || '7',
    classId: String(req.body.classId || ''),
    teacherUid: actor.uid,
    term: String(req.body.term || 'نوبت اول'),
    continuousScore: Number(req.body.continuousScore) || 0,
    examScore: Number(req.body.examScore) || 0,
    finalScore: Number(req.body.finalScore) || 0,
    notes: String(req.body.notes || ''),
  };
  store.grades.unshift(item);
  saveDb(store);
  res.json({ item });
});

app.delete('/api/grades/:id', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  store.grades = store.grades.filter((g) => g.id !== req.params.id);
  saveDb(store);
  res.json({ ok: true });
});

app.get('/api/announcements', (_req, res) => {
  res.json({ announcements: store.announcements });
});

app.post('/api/announcements', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  const item = {
    id: `ann_${crypto.randomUUID().slice(0, 8)}`,
    title: String(req.body.title || '').trim(),
    body: String(req.body.body || '').trim(),
    category: String(req.body.category || 'آموزشی'),
    audience: req.body.audience || 'all',
    isPublished: true,
    authorUid: actor.uid,
    authorName: actor.displayName,
    jalaliDate: String(req.body.jalaliDate || getShortJalaliToday()),
  };
  store.announcements.unshift(item);
  saveDb(store);
  res.json({ item });
});

app.delete('/api/announcements/:id', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  store.announcements = store.announcements.filter((a) => a.id !== req.params.id);
  saveDb(store);
  res.json({ ok: true });
});

app.get('/api/calendar', (_req, res) => {
  res.json({ events: store.calendarEvents });
});

app.post('/api/calendar', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  const item = {
    id: `cal_${crypto.randomUUID().slice(0, 8)}`,
    title: String(req.body.title || '').trim(),
    jalaliDate: String(req.body.jalaliDate || getShortJalaliToday()),
    timeLabel: String(req.body.timeLabel || '۰۸:۳۰'),
    type: String(req.body.type || 'رویداد'),
    gradeLevel: req.body.gradeLevel || 'all',
    description: String(req.body.description || ''),
    createdBy: actor.uid,
  };
  store.calendarEvents.unshift(item);
  saveDb(store);
  res.json({ item });
});

app.delete('/api/calendar/:id', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  store.calendarEvents = store.calendarEvents.filter((c) => c.id !== req.params.id);
  saveDb(store);
  res.json({ ok: true });
});

app.get('/api/library', requireAuth, (_req, res) => {
  res.json({ items: store.libraryItems });
});

app.post('/api/library', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  const item = {
    id: `lib_${crypto.randomUUID().slice(0, 8)}`,
    title: String(req.body.title || '').trim(),
    subject: String(req.body.subject || 'ریاضی'),
    gradeLevel: req.body.gradeLevel || '7',
    category: String(req.body.category || 'جزوه'),
    description: String(req.body.description || ''),
    fileName: String(req.body.fileName || ''),
    fileUrl: String(req.body.fileUrl || ''),
    uploaderUid: actor.uid,
    uploaderName: actor.displayName,
  };
  store.libraryItems.unshift(item);
  saveDb(store);
  res.json({ item });
});

app.delete('/api/library/:id', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  store.libraryItems = store.libraryItems.filter((l) => l.id !== req.params.id);
  saveDb(store);
  res.json({ ok: true });
});

app.get('/api/parent-messages', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (canManageEducation(actor)) {
    res.json({ messages: store.parentMessages });
  } else {
    res.json({ messages: store.parentMessages.filter((m) => m.parentUid === actor.uid) });
  }
});

app.post('/api/parent-messages', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  const item = {
    id: `pm_${crypto.randomUUID().slice(0, 8)}`,
    parentUid: actor.uid,
    parentName: actor.displayName,
    studentUid: actor.linkedStudentUid || '',
    subject: String(req.body.subject || '').trim(),
    body: String(req.body.body || '').trim(),
    replyText: '',
    status: 'open',
  };
  store.parentMessages.unshift(item);
  saveDb(store);
  res.json({ item });
});

app.put('/api/parent-messages/:id', requireAuth, (req, res) => {
  const actor = getReqUser(req);
  if (!canManageEducation(actor)) {
    res.status(403).json({ error: 'دسترسی غیرمجاز.' });
    return;
  }
  const idx = store.parentMessages.findIndex((m) => m.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'پیام یافت نشد.' });
    return;
  }
  store.parentMessages[idx] = {
    ...store.parentMessages[idx],
    replyText: String(req.body.replyText || ''),
    status: 'replied',
  };
  saveDb(store);
  res.json({ item: store.parentMessages[idx] });
});

// ============================================================================
// ICE Config & Secure File Upload/Download
// ============================================================================

app.get('/api/ice-config', (_req, res) => {
  const customStun = process.env.STUN_URL?.trim();
  const iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = customStun
    ? customStun.split(',').map((u) => ({ urls: u.trim() })).filter((s) => s.urls)
    : [
        { urls: 'stun:stun.cloudflare.com:3478' },
        { urls: 'stun:stun.nextcloud.com:443' },
      ];
  const turnUrl = process.env.TURN_URL?.trim();
  const turnUser = process.env.TURN_USERNAME?.trim();
  const turnCred = process.env.TURN_CREDENTIAL?.trim();
  if (turnUrl) {
    iceServers.push({
      urls: turnUrl,
      ...(turnUser ? { username: turnUser } : {}),
      ...(turnCred ? { credential: turnCred } : {}),
    });
  }
  res.json({ iceServers, turnConfigured: Boolean(turnUrl) });
});

app.post('/api/files/upload', requireAuth, async (req, res) => {
  try {
    const actor = getReqUser(req);
    const { fileName, mimeType, base64Data, sessionId, uploaderName } = req.body as {
      fileName?: string;
      mimeType?: string;
      base64Data?: string;
      sessionId?: string;
      uploaderName?: string;
    };

    if (!fileName || !base64Data || typeof fileName !== 'string' || typeof base64Data !== 'string') {
      res.status(400).json({ error: 'اطلاعات فایل ناقص است.' });
      return;
    }

    const allowedExtensions = ['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.txt', '.docx', '.pptx', '.webm', '.mp4'];
    const ext = path.extname(fileName).toLowerCase();
    if (!allowedExtensions.includes(ext)) {
      res.status(400).json({ error: 'فرمت فایل مجاز نیست.' });
      return;
    }

    const rawBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buffer = Buffer.from(rawBase64, 'base64');
    if (buffer.length > 15 * 1024 * 1024) {
      res.status(413).json({ error: 'حداکثر حجم فایل ۱۵ مگابایت است.' });
      return;
    }

    const fileId = crypto.randomUUID();
    const safeDiskName = `${fileId}${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, safeDiskName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'مسیر فایل نامعتبر است.' });
      return;
    }

    await fs.promises.writeFile(targetPath, buffer);
    const cleanDisplayName = fileName.replace(/[<>:"/\\|?*]/g, '_').slice(0, 140);
    const fileUrl = `/api/files/download/${safeDiskName}?name=${encodeURIComponent(cleanDisplayName)}`;

    if (sessionId) {
      const cleanSessionId = sanitizeId(sessionId);
      if (cleanSessionId) {
        const room = getOrCreateRoom(cleanSessionId);
        const isHostActor =
          actor.role === 'teacher' || actor.role === 'admin' || actor.role === 'deputy';
        const peerAllowed = Array.from(room.peers.values()).some(
          (p) => p.uid === actor.uid && p.uploadApproved
        );
        if (!isHostActor && !room.settings.allowStudentUpload && !peerAllowed) {
          res.status(403).json({ error: 'آپلود عکس یا فایل در کلاس فقط با اجازه مدرس مجاز است.' });
          return;
        }
        const sessionFile: SessionFile = {
          id: fileId,
          name: cleanDisplayName,
          sizeBytes: buffer.length,
          mimeType: typeof mimeType === 'string' ? mimeType.slice(0, 100) : 'application/octet-stream',
          url: fileUrl,
          uploaderName: typeof uploaderName === 'string' ? uploaderName.slice(0, 120) : actor.displayName,
          uploadedAt: formatTehranClock(),
        };
        room.files.unshift(sessionFile);
        broadcastRoom(room, { type: 'file:added', file: sessionFile });
      }
    }

    res.json({ id: fileId, name: cleanDisplayName, sizeBytes: buffer.length, url: fileUrl });
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ error: 'خطا در ذخیره‌سازی فایل.' });
  }
});

app.get('/api/files/download/:diskName', (req, res) => {
  try {
    const rawDiskName = path.basename(String(req.params.diskName || ''));
    if (!/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(rawDiskName)) {
      res.status(400).json({ error: 'نام فایل نامعتبر است.' });
      return;
    }
    const targetPath = path.resolve(UPLOADS_DIR, rawDiskName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'فایل یافت نشد.' });
      return;
    }
    const requestedName = typeof req.query.name === 'string' ? req.query.name : rawDiskName;
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(requestedName)}`);
    res.sendFile(targetPath);
  } catch {
    res.status(500).json({ error: 'خطا در دریافت فایل.' });
  }
});

// ============================================================================
// Real-Time WebSocket Classroom State & Signaling
// ============================================================================

interface PeerClient {
  ws: WebSocket;
  peerId: string;
  uid: string;
  displayName: string;
  role: Role;
  sessionId: string;
  micEnabled: boolean;
  camEnabled: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  speakApproved: boolean;
  drawApproved: boolean;
  uploadApproved: boolean;
  connectionQuality: 'good' | 'fair' | 'poor';
  joinedAt: number;
  isAlive: boolean;
}

interface WhiteboardElement {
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

interface WhiteboardPage {
  id: string;
  background: 'blank' | 'grid' | 'lined';
  backgroundImageUrl?: string | null;
  backgroundTitle?: string;
  elements: WhiteboardElement[];
}

interface SharedStageMedia {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  kind: 'image' | 'pdf';
}

interface ChatMessage {
  id: string;
  senderUid: string;
  senderName: string;
  senderRole: string;
  text: string;
  timestamp: string;
  isPinned: boolean;
}

interface PollState {
  id: string;
  question: string;
  options: { id: string; label: string; votes: number }[];
  voterUids: string[];
  isOpen: boolean;
}

interface SessionFile {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  url: string;
  uploaderName: string;
  uploadedAt: string;
}

interface AttendanceLogEntry {
  id: string;
  uid: string;
  displayName: string;
  role: string;
  joinedAt: string;
  leftAt: string | null;
  durationSeconds: number;
}

interface RoomState {
  sessionId: string;
  peers: Map<string, PeerClient>;
  pages: WhiteboardPage[];
  activePageIndex: number;
  stageMode: 'whiteboard' | 'video' | 'document';
  activeDocument: SharedStageMedia | null;
  chat: ChatMessage[];
  poll: PollState | null;
  files: SessionFile[];
  attendance: AttendanceLogEntry[];
  settings: {
    allowStudentMic: boolean;
    allowStudentCam: boolean;
    allowStudentDraw: boolean;
    allowStudentUpload: boolean;
    allowChat: boolean;
    isLocked: boolean;
    teacherNotice: string;
    timerEndAt: number | null;
    isRecording: boolean;
  };
}

const rooms = new Map<string, RoomState>();

function getOrCreateRoom(sessionId: string): RoomState {
  let room = rooms.get(sessionId);
  if (!room) {
    const storedSession = store.liveSessions.find((s) => s.id === sessionId) as
      | { allowStudentMic?: boolean; allowStudentCam?: boolean; allowChat?: boolean }
      | undefined;
    room = {
      sessionId,
      peers: new Map(),
      pages: [{ id: 'page-1', background: 'grid', backgroundImageUrl: null, elements: [] }],
      activePageIndex: 0,
      stageMode: 'video',
      activeDocument: null,
      chat: [],
      poll: null,
      files: [],
      attendance: [],
      settings: {
        allowStudentMic: Boolean(storedSession?.allowStudentMic),
        allowStudentCam: Boolean(storedSession?.allowStudentCam),
        allowStudentDraw: false,
        allowStudentUpload: false,
        allowChat: storedSession?.allowChat !== false,
        isLocked: false,
        teacherNotice: '',
        timerEndAt: null,
        isRecording: false,
      },
    };
    rooms.set(sessionId, room);
  }
  return room;
}

function serializeParticipants(room: RoomState) {
  return Array.from(room.peers.values()).map((p) => ({
    peerId: p.peerId,
    uid: p.uid,
    displayName: p.displayName,
    role: p.role,
    micEnabled: p.micEnabled,
    camEnabled: p.camEnabled,
    screenSharing: p.screenSharing,
    handRaised: p.handRaised,
    speakApproved: p.speakApproved,
    drawApproved: p.drawApproved,
    uploadApproved: p.uploadApproved,
    connectionQuality: p.connectionQuality,
    joinedAt: p.joinedAt,
  }));
}

function broadcastRoom(room: RoomState, payload: unknown, excludePeerId?: string) {
  const msg = JSON.stringify(payload);
  for (const peer of room.peers.values()) {
    if (excludePeerId && peer.peerId === excludePeerId) continue;
    if (peer.ws.readyState === WebSocket.OPEN) {
      peer.ws.send(msg);
    }
  }
}

function formatTehranClock(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('fa-IR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'Asia/Tehran',
  }).format(date);
}

async function startServer() {
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws/classroom' });

  wss.on('connection', (ws, req) => {
    let currentPeer: PeerClient | null = null;
    const cookieToken = parseCookieToken(req.headers.cookie);

    ws.on('pong', () => {
      if (currentPeer) currentPeer.isAlive = true;
    });

    ws.on('message', async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString());
        if (!msg || typeof msg.type !== 'string') return;

        if (msg.type === 'room:join') {
          const { token, sessionId, displayName, role } = msg as {
            token?: string;
            sessionId?: string;
            displayName?: string;
            role?: Role;
          };
          const authToken = token || cookieToken;
          if (!authToken || !sessionId) {
            ws.send(JSON.stringify({ type: 'room:error', message: 'اطلاعات ورود به کلاس ناقص است.' }));
            return;
          }

          const authUser = await resolveAuthUser(authToken);
          if (!authUser) {
            ws.send(JSON.stringify({ type: 'room:error', message: 'نشست کاربری معتبر نیست.' }));
            return;
          }

          const cleanSessionId = sanitizeId(sessionId);
          if (!cleanSessionId) {
            ws.send(JSON.stringify({ type: 'room:error', message: 'شناسه کلاس نامعتبر است.' }));
            return;
          }

          const room = getOrCreateRoom(cleanSessionId);
          const effectiveRole: Role =
            authUser.role === 'admin' && role ? role : authUser.role;
          const isHost =
            effectiveRole === 'teacher' || effectiveRole === 'admin' || effectiveRole === 'deputy';

          if (room.settings.isLocked && !isHost) {
            ws.send(JSON.stringify({ type: 'room:error', message: 'ورود به این کلاس توسط مدرس قفل شده است.' }));
            return;
          }

          const peerId = `${authUser.uid}_${crypto.randomBytes(4).toString('hex')}`;
          const safeName = (typeof displayName === 'string' && displayName.trim()
            ? displayName.trim()
            : authUser.displayName
          ).slice(0, 80);

          const peer: PeerClient = {
            ws,
            peerId,
            uid: authUser.uid,
            displayName: safeName,
            role: effectiveRole,
            sessionId: cleanSessionId,
            micEnabled: false,
            camEnabled: false,
            screenSharing: false,
            handRaised: false,
            speakApproved: isHost,
            drawApproved: isHost,
            uploadApproved: isHost,
            connectionQuality: 'good',
            joinedAt: Date.now(),
            isAlive: true,
          };

          currentPeer = peer;
          room.peers.set(peerId, peer);

          const attEntry: AttendanceLogEntry = {
            id: peerId,
            uid: authUser.uid,
            displayName: safeName,
            role: effectiveRole,
            joinedAt: formatTehranClock(),
            leftAt: null,
            durationSeconds: 0,
          };
          room.attendance.push(attEntry);

          ws.send(
            JSON.stringify({
              type: 'room:init',
              selfPeerId: peerId,
              participants: serializeParticipants(room),
              whiteboard: { pages: room.pages, activePageIndex: room.activePageIndex },
              stage: { stageMode: room.stageMode, activeDocument: room.activeDocument },
              chat: room.chat,
              poll: room.poll,
              files: room.files,
              settings: room.settings,
              attendance: room.attendance,
            })
          );

          broadcastRoom(
            room,
            {
              type: 'peer:joined',
              participant: {
                peerId: peer.peerId,
                uid: peer.uid,
                displayName: peer.displayName,
                role: peer.role,
                micEnabled: peer.micEnabled,
                camEnabled: peer.camEnabled,
                screenSharing: peer.screenSharing,
                handRaised: peer.handRaised,
                speakApproved: peer.speakApproved,
                drawApproved: peer.drawApproved,
                uploadApproved: peer.uploadApproved,
                connectionQuality: peer.connectionQuality,
                joinedAt: peer.joinedAt,
              },
              attendance: room.attendance,
            },
            peerId
          );
          return;
        }

        if (!currentPeer) return;
        const room = rooms.get(currentPeer.sessionId);
        if (!room) return;
        const isHost =
          currentPeer.role === 'teacher' ||
          currentPeer.role === 'admin' ||
          currentPeer.role === 'deputy';

        if (msg.type === 'rtc:offer' || msg.type === 'rtc:answer' || msg.type === 'rtc:ice') {
          const targetPeer = typeof msg.targetPeerId === 'string' ? room.peers.get(msg.targetPeerId) : undefined;
          if (targetPeer && targetPeer.ws.readyState === WebSocket.OPEN) {
            targetPeer.ws.send(
              JSON.stringify({ type: msg.type, fromPeerId: currentPeer.peerId, payload: msg.payload })
            );
          }
          return;
        }

        if (msg.type === 'media:audio') {
          const allowedMic = isHost || currentPeer.speakApproved || room.settings.allowStudentMic;
          if (!allowedMic || (!currentPeer.micEnabled && !(isHost && currentPeer.screenSharing))) return;
          if (typeof msg.pcmBase64 !== 'string' || msg.pcmBase64.length === 0 || msg.pcmBase64.length > 32768) {
            return;
          }
          const sampleRate = typeof msg.sampleRate === 'number' && msg.sampleRate >= 8000 && msg.sampleRate <= 48000
            ? msg.sampleRate
            : 16000;
          const targetIds = Array.isArray(msg.targetPeerIds)
            ? (msg.targetPeerIds as unknown[]).filter((id): id is string => typeof id === 'string')
            : [];
          const out = JSON.stringify({
            type: 'media:audio',
            fromPeerId: currentPeer.peerId,
            pcmBase64: msg.pcmBase64,
            sampleRate,
          });
          for (const targetId of targetIds) {
            if (targetId === currentPeer.peerId) continue;
            const target = room.peers.get(targetId);
            if (target && target.ws.readyState === WebSocket.OPEN) {
              target.ws.send(out);
            }
          }
          return;
        }

        if (msg.type === 'media:video') {
          const allowedCam = isHost || currentPeer.speakApproved || room.settings.allowStudentCam;
          if (!allowedCam || (!currentPeer.camEnabled && !(isHost && currentPeer.screenSharing))) return;
          if (
            typeof msg.dataUrl !== 'string' ||
            !msg.dataUrl.startsWith('data:image/jpeg;base64,') ||
            msg.dataUrl.length > 220000
          ) {
            return;
          }
          const targetIds = Array.isArray(msg.targetPeerIds)
            ? (msg.targetPeerIds as unknown[]).filter((id): id is string => typeof id === 'string')
            : [];
          const out = JSON.stringify({
            type: 'media:video',
            fromPeerId: currentPeer.peerId,
            dataUrl: msg.dataUrl,
            isScreen: Boolean(isHost && currentPeer.screenSharing),
          });
          for (const targetId of targetIds) {
            if (targetId === currentPeer.peerId) continue;
            const target = room.peers.get(targetId);
            if (target && target.ws.readyState === WebSocket.OPEN) {
              target.ws.send(out);
            }
          }
          return;
        }

        if (msg.type === 'media:update') {
          if (typeof msg.micEnabled === 'boolean') {
            if (!msg.micEnabled || isHost || currentPeer.speakApproved || room.settings.allowStudentMic) {
              currentPeer.micEnabled = msg.micEnabled;
            }
          }
          if (typeof msg.camEnabled === 'boolean') {
            if (!msg.camEnabled || isHost || currentPeer.speakApproved || room.settings.allowStudentCam) {
              currentPeer.camEnabled = msg.camEnabled;
            }
          }
          if (typeof msg.screenSharing === 'boolean' && (!msg.screenSharing || isHost)) {
            currentPeer.screenSharing = msg.screenSharing;
            if (msg.screenSharing) {
              room.stageMode = 'video';
              broadcastRoom(room, {
                type: 'stage:sync',
                stage: { stageMode: room.stageMode, activeDocument: room.activeDocument },
              });
            }
          }
          if (typeof msg.handRaised === 'boolean') currentPeer.handRaised = msg.handRaised;

          broadcastRoom(room, {
            type: 'peer:updated',
            participant: {
              peerId: currentPeer.peerId,
              uid: currentPeer.uid,
              displayName: currentPeer.displayName,
              role: currentPeer.role,
              micEnabled: currentPeer.micEnabled,
              camEnabled: currentPeer.camEnabled,
              screenSharing: currentPeer.screenSharing,
              handRaised: currentPeer.handRaised,
              speakApproved: currentPeer.speakApproved,
              drawApproved: currentPeer.drawApproved,
              uploadApproved: currentPeer.uploadApproved,
              connectionQuality: currentPeer.connectionQuality,
              joinedAt: currentPeer.joinedAt,
            },
          });
          return;
        }

        if (msg.type === 'mod:action' && isHost) {
          const { action, targetPeerId, value } = msg as {
            action?: string;
            targetPeerId?: string;
            value?: unknown;
          };
          if (action === 'approve_speak' && targetPeerId) {
            const target = room.peers.get(targetPeerId);
            if (target) {
              target.speakApproved = true;
              target.handRaised = false;
              broadcastRoom(room, { type: 'participants:sync', participants: serializeParticipants(room) });
            }
          } else if (action === 'revoke_speak' && targetPeerId) {
            const target = room.peers.get(targetPeerId);
            if (target) {
              target.speakApproved = false;
              target.micEnabled = false;
              target.camEnabled = false;
              broadcastRoom(room, { type: 'participants:sync', participants: serializeParticipants(room) });
            }
          } else if (action === 'approve_draw' && targetPeerId) {
            const target = room.peers.get(targetPeerId);
            if (target) {
              target.drawApproved = true;
              broadcastRoom(room, { type: 'participants:sync', participants: serializeParticipants(room) });
            }
          } else if (action === 'revoke_draw' && targetPeerId) {
            const target = room.peers.get(targetPeerId);
            if (target) {
              target.drawApproved = false;
              broadcastRoom(room, { type: 'participants:sync', participants: serializeParticipants(room) });
            }
          } else if (action === 'approve_upload' && targetPeerId) {
            const target = room.peers.get(targetPeerId);
            if (target) {
              target.uploadApproved = true;
              broadcastRoom(room, { type: 'participants:sync', participants: serializeParticipants(room) });
            }
          } else if (action === 'revoke_upload' && targetPeerId) {
            const target = room.peers.get(targetPeerId);
            if (target) {
              target.uploadApproved = false;
              broadcastRoom(room, { type: 'participants:sync', participants: serializeParticipants(room) });
            }
          } else if (action === 'mute_all') {
            for (const p of room.peers.values()) {
              if (p.role === 'student' || p.role === 'parent') p.micEnabled = false;
            }
            broadcastRoom(room, { type: 'participants:sync', participants: serializeParticipants(room) });
          } else if (action === 'kick_peer' && targetPeerId) {
            const target = room.peers.get(targetPeerId);
            if (target && target.peerId !== currentPeer.peerId) {
              target.ws.send(JSON.stringify({ type: 'room:kicked', message: 'شما توسط مدرس از کلاس خارج شدید.' }));
              target.ws.close();
            }
          } else if (action === 'update_settings' && value && typeof value === 'object') {
            const v = value as Partial<RoomState['settings']>;
            let syncPeersNeeded = false;
            if (typeof v.allowStudentMic === 'boolean') {
              room.settings.allowStudentMic = v.allowStudentMic;
              if (!v.allowStudentMic) {
                for (const p of room.peers.values()) {
                  if ((p.role === 'student' || p.role === 'parent') && !p.speakApproved && p.micEnabled) {
                    p.micEnabled = false;
                    syncPeersNeeded = true;
                  }
                }
              }
            }
            if (typeof v.allowStudentCam === 'boolean') {
              room.settings.allowStudentCam = v.allowStudentCam;
              if (!v.allowStudentCam) {
                for (const p of room.peers.values()) {
                  if ((p.role === 'student' || p.role === 'parent') && !p.speakApproved && p.camEnabled) {
                    p.camEnabled = false;
                    syncPeersNeeded = true;
                  }
                }
              }
            }
            if (typeof v.allowStudentDraw === 'boolean') room.settings.allowStudentDraw = v.allowStudentDraw;
            if (typeof v.allowStudentUpload === 'boolean') room.settings.allowStudentUpload = v.allowStudentUpload;
            if (typeof v.allowChat === 'boolean') room.settings.allowChat = v.allowChat;
            if (typeof v.isLocked === 'boolean') room.settings.isLocked = v.isLocked;
            if (typeof v.teacherNotice === 'string') room.settings.teacherNotice = v.teacherNotice.slice(0, 300);
            if (v.timerEndAt === null || typeof v.timerEndAt === 'number') room.settings.timerEndAt = v.timerEndAt;
            if (typeof v.isRecording === 'boolean') room.settings.isRecording = v.isRecording;
            broadcastRoom(room, { type: 'settings:updated', settings: room.settings });
            if (syncPeersNeeded) {
              broadcastRoom(room, { type: 'participants:sync', participants: serializeParticipants(room) });
            }
          }
          return;
        }

        if (msg.type === 'chat:send') {
          if (!room.settings.allowChat && !isHost) return;
          const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 800) : '';
          if (!text) return;
          const chatItem: ChatMessage = {
            id: crypto.randomUUID(),
            senderUid: currentPeer.uid,
            senderName: currentPeer.displayName,
            senderRole: currentPeer.role,
            text,
            timestamp: formatTehranClock(),
            isPinned: false,
          };
          room.chat.push(chatItem);
          if (room.chat.length > 200) room.chat.shift();
          broadcastRoom(room, { type: 'chat:new', message: chatItem });
          return;
        }

        if (msg.type === 'chat:moderate' && isHost) {
          const { action, messageId } = msg as { action?: string; messageId?: string };
          if (action === 'delete' && messageId) {
            room.chat = room.chat.filter((m) => m.id !== messageId);
            broadcastRoom(room, { type: 'chat:sync', chat: room.chat });
          } else if (action === 'pin' && messageId) {
            room.chat = room.chat.map((m) => (m.id === messageId ? { ...m, isPinned: !m.isPinned } : m));
            broadcastRoom(room, { type: 'chat:sync', chat: room.chat });
          } else if (action === 'clear') {
            room.chat = [];
            broadcastRoom(room, { type: 'chat:sync', chat: room.chat });
          }
          return;
        }

        if (msg.type === 'stage:set' && isHost) {
          const nextMode = msg.stageMode;
          if (nextMode === 'whiteboard' || nextMode === 'video' || nextMode === 'document') {
            room.stageMode = nextMode;
          }
          if (msg.activeDocument === null) {
            room.activeDocument = null;
          } else if (msg.activeDocument && typeof msg.activeDocument === 'object') {
            const doc = msg.activeDocument as Partial<SharedStageMedia>;
            if (typeof doc.url === 'string' && typeof doc.name === 'string') {
              room.activeDocument = {
                id: String(doc.id || crypto.randomUUID()).slice(0, 80),
                name: String(doc.name).slice(0, 140),
                url: String(doc.url).slice(0, 400),
                mimeType: String(doc.mimeType || 'application/octet-stream').slice(0, 100),
                kind: doc.kind === 'pdf' ? 'pdf' : 'image',
              };
            }
          }
          broadcastRoom(room, {
            type: 'stage:sync',
            stage: { stageMode: room.stageMode, activeDocument: room.activeDocument },
          });
          return;
        }

        if (msg.type === 'wb:op') {
          const canDraw = isHost || currentPeer.drawApproved || room.settings.allowStudentDraw;
          if (!canDraw) return;
          const peerUid = currentPeer.uid;
          const { op, pageIndex } = msg as { op?: string; pageIndex?: number };
          const idx = typeof pageIndex === 'number' && room.pages[pageIndex] ? pageIndex : room.activePageIndex;
          const page = room.pages[idx];
          if (!page) return;

          if (op === 'add' && msg.element && typeof msg.element.id === 'string') {
            const el = { ...(msg.element as WhiteboardElement), authorUid: peerUid };
            if (!page.elements.some((ex) => ex.id === el.id)) page.elements.push(el);
          } else if (op === 'update' && msg.element && typeof msg.element.id === 'string') {
            const el = msg.element as WhiteboardElement;
            page.elements = page.elements.map((item) => {
              if (item.id !== el.id) return item;
              if (!isHost && item.authorUid !== peerUid) return item;
              return { ...el, authorUid: item.authorUid };
            });
          } else if (op === 'remove' && typeof msg.elementId === 'string') {
            page.elements = page.elements.filter((item) => {
              if (item.id !== msg.elementId) return true;
              return !isHost && item.authorUid !== peerUid;
            });
          } else if (op === 'clear' && isHost) {
            page.elements = [];
          } else if (
            op === 'bg' &&
            isHost &&
            (msg.background === 'blank' || msg.background === 'grid' || msg.background === 'lined')
          ) {
            page.background = msg.background;
          } else if (op === 'set_bg_image' && typeof msg.imageUrl === 'string' && isHost) {
            const targetUrl = msg.imageUrl.slice(0, 400);
            const title = typeof msg.title === 'string' ? msg.title.slice(0, 140) : '';
            if (page.backgroundImageUrl || page.elements.length > 0) {
              if (room.pages.length < 20) {
                room.pages.push({
                  id: `page-${room.pages.length + 1}`,
                  background: 'blank',
                  backgroundImageUrl: targetUrl,
                  backgroundTitle: title,
                  elements: [],
                });
                room.activePageIndex = room.pages.length - 1;
              } else {
                page.background = 'blank';
                page.backgroundImageUrl = targetUrl;
                page.backgroundTitle = title;
                page.elements = [];
              }
            } else {
              page.background = 'blank';
              page.backgroundImageUrl = targetUrl;
              page.backgroundTitle = title;
            }
            room.stageMode = 'whiteboard';
            broadcastRoom(room, {
              type: 'wb:sync',
              whiteboard: { pages: room.pages, activePageIndex: room.activePageIndex },
            });
            broadcastRoom(room, {
              type: 'stage:sync',
              stage: { stageMode: room.stageMode, activeDocument: room.activeDocument },
            });
            return;
          } else if (op === 'clear_bg_image' && isHost) {
            page.backgroundImageUrl = null;
            page.backgroundTitle = '';
          } else if (op === 'page_add' && isHost && room.pages.length < 20) {
            room.pages.push({ id: `page-${room.pages.length + 1}`, background: 'grid', backgroundImageUrl: null, elements: [] });
            room.activePageIndex = room.pages.length - 1;
          } else if (op === 'page_select' && isHost && typeof msg.targetIndex === 'number' && room.pages[msg.targetIndex]) {
            room.activePageIndex = msg.targetIndex;
          } else if (op === 'sync_page' && isHost && Array.isArray(msg.elements)) {
            page.elements = msg.elements.slice(0, 1000);
          } else {
            return;
          }

          broadcastRoom(
            room,
            { type: 'wb:sync', whiteboard: { pages: room.pages, activePageIndex: room.activePageIndex } },
            currentPeer.peerId
          );
          return;
        }

        if (msg.type === 'poll:create' && isHost) {
          const { question, options } = msg as { question?: string; options?: string[] };
          if (!question || !Array.isArray(options) || options.length < 2) return;
          room.poll = {
            id: crypto.randomUUID(),
            question: question.slice(0, 200),
            options: options.slice(0, 6).map((label, idx) => ({
              id: `opt-${idx}`,
              label: String(label).slice(0, 100),
              votes: 0,
            })),
            voterUids: [],
            isOpen: true,
          };
          broadcastRoom(room, { type: 'poll:updated', poll: room.poll });
          return;
        }

        if (msg.type === 'poll:vote') {
          if (!room.poll || !room.poll.isOpen || room.poll.voterUids.includes(currentPeer.uid)) return;
          const opt = room.poll.options.find((o) => o.id === String(msg.optionId || ''));
          if (!opt) return;
          opt.votes += 1;
          room.poll.voterUids.push(currentPeer.uid);
          broadcastRoom(room, { type: 'poll:updated', poll: room.poll });
          return;
        }

        if (msg.type === 'poll:close' && isHost && room.poll) {
          room.poll.isOpen = false;
          broadcastRoom(room, { type: 'poll:updated', poll: room.poll });
        }
      } catch (err) {
        console.error('WS message error:', err);
      }
    });

    ws.on('close', () => {
      if (!currentPeer) return;
      const room = rooms.get(currentPeer.sessionId);
      if (!room) return;
      room.peers.delete(currentPeer.peerId);
      const durationSec = Math.max(1, Math.round((Date.now() - currentPeer.joinedAt) / 1000));
      const att = room.attendance.find((a) => a.id === currentPeer?.peerId);
      if (att) {
        att.leftAt = formatTehranClock();
        att.durationSeconds = durationSec;
        store.attendance.unshift({
          id: att.id,
          sessionId: currentPeer.sessionId,
          userUid: currentPeer.uid,
          userName: currentPeer.displayName,
          role: currentPeer.role,
          joinedAtLabel: att.joinedAt,
          leftAtLabel: att.leftAt,
          durationSeconds: durationSec,
          status: 'left',
        });
        saveDb(store);
      }
      broadcastRoom(room, { type: 'peer:left', peerId: currentPeer.peerId, attendance: room.attendance });
    });
  });

  const heartbeat = setInterval(() => {
    for (const room of rooms.values()) {
      for (const peer of room.peers.values()) {
        if (!peer.isAlive) {
          peer.ws.terminate();
          continue;
        }
        peer.isAlive = false;
        peer.ws.ping();
      }
    }
  }, 25000);
  wss.on('close', () => clearInterval(heartbeat));

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Shahid Beheshti Smart School Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
