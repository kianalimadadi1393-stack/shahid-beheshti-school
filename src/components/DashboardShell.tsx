import React, { useEffect, useState } from 'react';
import {
  Award,
  BookOpen,
  Calendar,
  ClipboardCheck,
  Edit3,
  FileCheck2,
  Home,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  MessageCircle,
  Moon,
  Shield,
  Sun,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { DirectoryMember, LiveSession, SchoolClass, UserRole } from '../types';
import { apiRequest } from '../utils/api';
import { getTodayJalaliParts, gradeLabelFa, roleLabelFa, toPersianDigits } from '../utils/jalali';
import { OnlineClassroom } from './OnlineClassroom';
import { ClassroomManager } from './ClassroomManager';
import { AssignmentsModule } from './AssignmentsModule';
import { ExamsModule } from './ExamsModule';
import { GradesAndSchedule } from './GradesAndSchedule';
import { LibraryAndComms } from './LibraryAndComms';
import { AdminModule } from './AdminModule';

type NavTab =
  | 'overview'
  | 'classroom'
  | 'assignments'
  | 'exams'
  | 'grades'
  | 'schedule'
  | 'library'
  | 'announcements'
  | 'parent_comms'
  | 'admin';

export function DashboardShell({ onBackToPublic }: { onBackToPublic: () => void }) {
  const { profile, effectiveRole, canEditSite, previewRole, setPreviewRole, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [activeSession, setActiveSession] = useState<LiveSession | null>(null);
  const [darkMode, setDarkMode] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [directory, setDirectory] = useState<DirectoryMember[]>([]);
  const [liveSessions, setLiveSessions] = useState<LiveSession[]>([]);
  const today = getTodayJalaliParts();

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  async function refreshShellData() {
    if (!profile?.uid) return;
    try {
      const [clsRes, dirRes, sesRes] = await Promise.all([
        apiRequest<{ classes: SchoolClass[] }>('/api/classes'),
        apiRequest<{ directory: DirectoryMember[] }>('/api/directory'),
        apiRequest<{ sessions: LiveSession[] }>('/api/sessions'),
      ]);
      setClasses(clsRes.classes || []);
      setDirectory(dirRes.directory || []);
      setLiveSessions(sesRes.sessions || []);
    } catch {
      // ignore transient error
    }
  }

  useEffect(() => {
    refreshShellData();
  }, [profile?.uid]);

  if (activeSession) {
    return (
      <OnlineClassroom
        session={activeSession}
        onExit={() => setActiveSession(null)}
      />
    );
  }

  const canAccessAdminPanel =
    effectiveRole === 'admin' || effectiveRole === 'deputy' || canEditSite;

  const navItems: {
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible?: boolean;
  }[] = [
    { id: 'overview', label: 'داشبورد کلی', icon: LayoutDashboard },
    { id: 'classroom', label: 'کلاس‌های آنلاین', icon: Video },
    { id: 'schedule', label: 'برنامه کلاسی و تقویم', icon: Calendar },
    { id: 'assignments', label: 'تکالیف درسی', icon: ClipboardCheck },
    { id: 'exams', label: 'آزمون‌های آنلاین', icon: FileCheck2 },
    { id: 'grades', label: 'دفتر نمرات و کارنامه', icon: Award },
    { id: 'library', label: 'کتابخانه دیجیتال', icon: BookOpen },
    { id: 'announcements', label: 'اطلاعیه‌ها', icon: Megaphone },
    { id: 'parent_comms', label: 'ارتباط اولیا با مدرسه', icon: MessageCircle },
    {
      id: 'admin',
      label: 'مدیران، دسترسی‌ها و ویرایش سایت',
      icon: Shield,
      visible: canAccessAdminPanel,
    },
  ];

  const visibleNav = navItems.filter((item) => item.visible !== false);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex relative">
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`${
          mobileMenuOpen ? 'fixed inset-y-0 right-0 z-50 flex shadow-xl' : 'hidden'
        } lg:static lg:flex w-64 bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 flex-col shrink-0`}
      >
        <div className="h-16 px-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <span className="font-extrabold text-sm text-slate-900 dark:text-white whitespace-nowrap">
            شهید بهشتی گرمسار
          </span>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden text-slate-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full px-3 py-2.5 rounded-lg text-xs font-semibold flex items-center gap-2.5 transition-colors ${
                  activeTab === item.id
                    ? 'bg-blue-800 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
          <button
            type="button"
            onClick={onBackToPublic}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
          >
            <Home className="w-4 h-4" />
            <span>{canEditSite ? 'مشاهده و ویرایش صفحه اصلی سایت' : 'وب‌سایت عمومی مدرسه'}</span>
          </button>
          <button
            type="button"
            onClick={logout}
            className="w-full px-3 py-2 rounded-lg text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>خروج امن از حساب</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 shrink-0 no-print">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              aria-label="منو"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">
                {profile?.displayName || 'کاربر'}
              </p>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                {roleLabelFa(effectiveRole)} · {gradeLabelFa(profile?.gradeLevel || 'all')} · {today.formatted}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {profile?.role === 'admin' && (
              <select
                value={previewRole || 'admin'}
                onChange={(e) => {
                  const val = e.target.value as UserRole;
                  setPreviewRole(val === 'admin' ? null : val);
                  if (val !== 'admin' && val !== 'deputy' && activeTab === 'admin') {
                    setActiveTab('overview');
                  }
                }}
                title="نمای کاربری"
                className="max-w-[105px] sm:max-w-none px-2 sm:px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                <option value="admin">نمای مدیر</option>
                <option value="deputy">نمای معاون</option>
                <option value="teacher">نمای معلم</option>
                <option value="student">نمای دانش‌آموز</option>
                <option value="parent">نمای اولیا</option>
              </select>
            )}

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              title="تغییر پوسته روشن/تاریک"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-3 sm:p-6 max-w-7xl w-full mx-auto">
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                    خوش آمدید، {profile?.displayName}
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
                    {today.weekday} {today.formatted} — سامانه هوشمند مدرسه شهید بهشتی گرمسار
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  {canEditSite && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('schedule')}
                      className="px-4 py-2.5 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold rounded-lg flex items-center gap-1.5"
                    >
                      <Edit3 className="w-4 h-4" />
                      <span>ویرایش برنامه کلاسی</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveTab('classroom')}
                    className="px-5 py-2.5 bg-blue-800 hover:bg-blue-900 text-white text-sm font-semibold rounded-lg flex items-center gap-2"
                  >
                    <Video className="w-4 h-4" />
                    <span>مشاهده و ورود به کلاس‌های آنلاین</span>
                  </button>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <p className="text-xs text-slate-500">کلاس‌های آنلاین فعال / زمان‌بندی‌شده</p>
                  <p className="text-2xl font-extrabold mt-2 font-mono-num">
                    {toPersianDigits(liveSessions.length)}
                  </p>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <p className="text-xs text-slate-500">تعداد کل کلاس‌های مدرسه</p>
                  <p className="text-2xl font-extrabold mt-2 font-mono-num">
                    {toPersianDigits(classes.length)}
                  </p>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <p className="text-xs text-slate-500">اعضای ثبت‌شده سامانه</p>
                  <p className="text-2xl font-extrabold mt-2 font-mono-num">
                    {toPersianDigits(directory.length)}
                  </p>
                </div>
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
                  <p className="text-xs text-slate-500">نقش کاربری فعال</p>
                  <p className="text-xl font-bold mt-2 text-blue-800 dark:text-blue-400">
                    {roleLabelFa(effectiveRole)}
                  </p>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-base">جلسات آنلاین امروز</h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('classroom')}
                    className="text-xs text-blue-800 dark:text-blue-400 font-semibold hover:underline"
                  >
                    مدیریت و مشاهده همه
                  </button>
                </div>
                {liveSessions.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    در حال حاضر جلسه آنلاینی ثبت نشده است.
                  </p>
                ) : (
                  <div className="grid md:grid-cols-2 gap-4">
                    {liveSessions.slice(0, 4).map((s) => (
                      <div
                        key={s.id}
                        className="p-4 border border-slate-200 dark:border-slate-800 rounded-xl flex items-center justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-sm truncate">{s.title}</p>
                          <p className="text-xs text-slate-500 mt-1">
                            {s.subject} · مدرس: {s.teacherName} · {toPersianDigits(s.scheduledTime)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveSession(s)}
                          className="px-3.5 py-2 bg-blue-800 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg shrink-0"
                        >
                          ورود به کلاس
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'classroom' && (
            <ClassroomManager
              classes={classes}
              onJoinSession={(session) => setActiveSession(session)}
            />
          )}
          {activeTab === 'assignments' && <AssignmentsModule />}
          {activeTab === 'exams' && <ExamsModule />}
          {activeTab === 'grades' && (
            <GradesAndSchedule mode="grades" directory={directory} classes={classes} />
          )}
          {activeTab === 'schedule' && (
            <GradesAndSchedule mode="schedule" directory={directory} classes={classes} />
          )}
          {activeTab === 'library' && <LibraryAndComms mode="library" />}
          {activeTab === 'announcements' && <LibraryAndComms mode="announcements" />}
          {activeTab === 'parent_comms' && <LibraryAndComms mode="parent_comms" />}
          {activeTab === 'admin' && canAccessAdminPanel && (
            <AdminModule classes={classes} onRefreshShell={refreshShellData} />
          )}
        </main>
      </div>
    </div>
  );
}
