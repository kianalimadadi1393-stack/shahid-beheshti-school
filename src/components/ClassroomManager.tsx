import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Clock,
  ClipboardList,
  Edit3,
  Play,
  Plus,
  Square,
  Trash2,
  Video,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AttendanceRecord, LiveSession, SchoolClass } from '../types';
import { apiRequest } from '../utils/api';
import { getShortJalaliDate, gradeLabelFa, roleLabelFa, toPersianDigits } from '../utils/jalali';

interface ClassroomManagerProps {
  classes: SchoolClass[];
  onJoinSession: (session: LiveSession) => void;
}

export function ClassroomManager({ classes, onJoinSession }: ClassroomManagerProps) {
  const { profile, effectiveRole, canEditSite } = useAuth();
  const canManage =
    effectiveRole === 'teacher' ||
    effectiveRole === 'admin' ||
    effectiveRole === 'deputy' ||
    canEditSite;

  const [sessions, setSessions] = useState<LiveSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreator, setShowCreator] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedAttendanceSession, setSelectedAttendanceSession] = useState<LiveSession | null>(null);
  const [attendanceRows, setAttendanceRows] = useState<AttendanceRecord[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    title: '',
    subject: 'ریاضی',
    gradeLevel: '7' as '7' | '8' | '9',
    classId: '',
    teacherName: profile?.displayName || '',
    scheduledJalali: getShortJalaliDate(),
    scheduledTime: '۰۹:۰۰',
    durationMinutes: 45,
    allowStudentMic: false,
    allowStudentCam: false,
    allowChat: true,
  });

  async function loadSessions() {
    try {
      const res = await apiRequest<{ sessions: LiveSession[] }>('/api/sessions');
      setSessions(res.sessions || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در بارگذاری جلسات');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!profile?.uid) return;
    loadSessions();
  }, [profile?.uid]);

  function startEdit(s: LiveSession) {
    setEditingId(s.id);
    setForm({
      title: s.title,
      subject: s.subject,
      gradeLevel: s.gradeLevel,
      classId: s.classId || '',
      teacherName: s.teacherName || profile?.displayName || '',
      scheduledJalali: s.scheduledJalali,
      scheduledTime: s.scheduledTime,
      durationMinutes: s.durationMinutes,
      allowStudentMic: s.allowStudentMic,
      allowStudentCam: s.allowStudentCam,
      allowChat: s.allowChat,
    });
    setShowCreator(true);
  }

  async function handleSubmitSession(e: React.FormEvent) {
    e.preventDefault();
    if (!profile?.uid || !canManage) return;
    setErrorMsg(null);
    try {
      if (editingId) {
        await apiRequest(`/api/sessions/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify({
            ...form,
            title: form.title.trim(),
            subject: form.subject.trim(),
            durationMinutes: Number(form.durationMinutes) || 45,
          }),
        });
      } else {
        await apiRequest('/api/sessions', {
          method: 'POST',
          body: JSON.stringify({
            ...form,
            title: form.title.trim(),
            subject: form.subject.trim(),
            teacherName: form.teacherName.trim() || profile.displayName,
            durationMinutes: Number(form.durationMinutes) || 45,
            status: 'live',
          }),
        });
      }
      setShowCreator(false);
      setEditingId(null);
      setForm((p) => ({ ...p, title: '' }));
      await loadSessions();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در ذخیره جلسه');
    }
  }

  async function handleUpdateStatus(session: LiveSession, status: 'scheduled' | 'live' | 'ended') {
    try {
      await apiRequest(`/api/sessions/${session.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      await loadSessions();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در تغییر وضعیت جلسه');
    }
  }

  async function handleDeleteSession(id: string) {
    try {
      await apiRequest(`/api/sessions/${id}`, { method: 'DELETE' });
      await loadSessions();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'خطا در حذف جلسه');
    }
  }

  async function handleViewAttendance(session: LiveSession) {
    setSelectedAttendanceSession(session);
    try {
      const res = await apiRequest<{ attendance: AttendanceRecord[] }>(
        `/api/sessions/${session.id}/attendance`
      );
      setAttendanceRows(res.attendance || []);
    } catch {
      setAttendanceRows([]);
    }
  }

  const visibleSessions = sessions.filter((s) => {
    if (effectiveRole === 'student' && profile?.gradeLevel && profile.gradeLevel !== 'all') {
      return s.gradeLevel === profile.gradeLevel;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">کلاس‌های آنلاین و جلسات زنده</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            ورود به محیط کلاس آنلاین با تماس صوتی و تصویری، تخته هوشمند، اشتراک صفحه و چت زنده
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setForm((p) => ({
                ...p,
                title: '',
                teacherName: profile?.displayName || '',
              }));
              setShowCreator((v) => !v);
            }}
            className="px-4 py-2.5 bg-blue-800 hover:bg-blue-900 text-white text-sm font-semibold rounded-lg flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>ایجاد کلاس آنلاین جدید</span>
          </button>
        )}
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
          {errorMsg}
        </div>
      )}

      {showCreator && canManage && (
        <form
          onSubmit={handleSubmitSession}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
        >
          <h3 className="font-bold text-slate-900 dark:text-white">
            {editingId ? 'ویرایش جلسه آنلاین' : 'تعریف و زمان‌بندی جلسه آنلاین'}
          </h3>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                عنوان جلسه
              </label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="مثلاً: ریاضی هفتم - فصل جبر و معادله"
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                نام درس
              </label>
              <input
                required
                value={form.subject}
                onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                پایه تحصیلی
              </label>
              <select
                value={form.gradeLevel}
                onChange={(e) => setForm((p) => ({ ...p, gradeLevel: e.target.value as '7' | '8' | '9' }))}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                <option value="7">پایه هفتم</option>
                <option value="8">پایه هشتم</option>
                <option value="9">پایه نهم</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                کلاس (اختیاری)
              </label>
              <select
                value={form.classId}
                onChange={(e) => setForm((p) => ({ ...p, classId: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                <option value="">همه کلاس‌های پایه</option>
                {classes
                  .filter((c) => c.gradeLevel === form.gradeLevel)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                نام مدرس
              </label>
              <input
                value={form.teacherName}
                onChange={(e) => setForm((p) => ({ ...p, teacherName: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  تاریخ
                </label>
                <input
                  required
                  value={form.scheduledJalali}
                  onChange={(e) => setForm((p) => ({ ...p, scheduledJalali: e.target.value }))}
                  className="w-full px-2 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 font-mono-num text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  ساعت
                </label>
                <input
                  required
                  value={form.scheduledTime}
                  onChange={(e) => setForm((p) => ({ ...p, scheduledTime: e.target.value }))}
                  className="w-full px-2 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 font-mono-num text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  مدت
                </label>
                <input
                  type="number"
                  min={10}
                  max={180}
                  value={form.durationMinutes}
                  onChange={(e) => setForm((p) => ({ ...p, durationMinutes: Number(e.target.value) }))}
                  className="w-full px-2 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 font-mono-num text-xs"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-700 dark:text-slate-300 pt-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.allowStudentMic}
                onChange={(e) => setForm((p) => ({ ...p, allowStudentMic: e.target.checked }))}
              />
              <span>میکروفون دانش‌آموزان در بدو ورود آزاد باشد</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.allowStudentCam}
                onChange={(e) => setForm((p) => ({ ...p, allowStudentCam: e.target.checked }))}
              />
              <span>دوربین دانش‌آموزان مجاز باشد</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.allowChat}
                onChange={(e) => setForm((p) => ({ ...p, allowChat: e.target.checked }))}
              />
              <span>چت کلاس فعال باشد</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setShowCreator(false);
                setEditingId(null);
              }}
              className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              انصراف
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold bg-blue-800 hover:bg-blue-900 text-white rounded-lg"
            >
              {editingId ? 'ذخیره تغییرات جلسه' : 'ثبت و آماده‌سازی کلاس'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500">
          در حال بارگذاری کلاس‌ها...
        </div>
      ) : visibleSessions.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
          <Video className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            هنوز کلاس آنلاینی ایجاد نشده است.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-5">
          {visibleSessions.map((session) => (
            <div
              key={session.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex items-center gap-2">
                    <span>{session.subject}</span>
                    <span aria-hidden="true">·</span>
                    <span>{gradeLabelFa(session.gradeLevel)}</span>
                  </div>
                  <span
                    className={`font-semibold ${
                      session.status === 'live'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : session.status === 'ended'
                        ? 'text-slate-500'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {session.status === 'live'
                      ? 'در حال برگزاری'
                      : session.status === 'ended'
                      ? 'پایان‌یافته'
                      : 'زمان‌بندی‌شده'}
                  </span>
                </div>

                <h3 className="text-base font-bold text-slate-900 dark:text-white">{session.title}</h3>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400 pt-1">
                  <span>مدرس: {session.teacherName}</span>
                  <span className="flex items-center gap-1 tabular-nums">
                    <Calendar className="w-3.5 h-3.5" />
                    {toPersianDigits(session.scheduledJalali)}
                  </span>
                  <span className="flex items-center gap-1 tabular-nums">
                    <Clock className="w-3.5 h-3.5" />
                    {toPersianDigits(session.scheduledTime)} ({toPersianDigits(session.durationMinutes)} دقیقه)
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => onJoinSession(session)}
                  className="px-4 py-2 bg-blue-800 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
                >
                  <Video className="w-4 h-4" />
                  <span>{session.status === 'live' ? 'ورود به کلاس آنلاین' : 'ورود / پیش‌نمایش اتاق'}</span>
                </button>

                {canManage && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {session.status !== 'live' ? (
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(session, 'live')}
                        className="px-2.5 py-1.5 border border-emerald-700 text-emerald-700 dark:text-emerald-400 rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/40 flex items-center gap-1"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>شروع</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(session, 'ended')}
                        className="px-2.5 py-1.5 border border-red-700 text-red-700 dark:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-1"
                      >
                        <Square className="w-3.5 h-3.5" />
                        <span>پایان</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleViewAttendance(session)}
                      className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1"
                    >
                      <ClipboardList className="w-3.5 h-3.5" />
                      <span>حضور و غیاب</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(session)}
                      title="ویرایش جلسه"
                      className="p-1.5 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSession(session.id)}
                      title="حذف جلسه"
                      className="p-1.5 border border-red-200 text-red-600 rounded-lg hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedAttendanceSession && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-2xl w-full max-h-[92dvh] overflow-y-auto p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-slate-900 dark:text-white">
                  گزارش حضور و غیاب — {selectedAttendanceSession.title}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ثبت خودکار ورود، خروج و مدت حضور شرکت‌کنندگان
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAttendanceSession(null)}
                className="text-sm text-slate-500 hover:text-slate-900"
              >
                بستن
              </button>
            </div>

            {attendanceRows.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">
                هنوز ورودی برای این جلسه ثبت نشده است.
              </p>
            ) : (
              <div className="overflow-x-auto max-h-96">
                <table className="w-full min-w-[460px] text-xs text-right">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 px-3">نام کاربر</th>
                      <th className="py-2 px-3">نقش</th>
                      <th className="py-2 px-3">ساعت ورود</th>
                      <th className="py-2 px-3">ساعت خروج</th>
                      <th className="py-2 px-3">مدت حضور</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {attendanceRows.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2.5 px-3 font-medium">{row.userName}</td>
                        <td className="py-2.5 px-3">{roleLabelFa(row.role)}</td>
                        <td className="py-2.5 px-3 font-mono-num">{row.joinedAtLabel}</td>
                        <td className="py-2.5 px-3 font-mono-num">{row.leftAtLabel || 'حاضر'}</td>
                        <td className="py-2.5 px-3 font-mono-num">
                          {toPersianDigits(Math.max(1, Math.round(row.durationSeconds / 60)))} دقیقه
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
