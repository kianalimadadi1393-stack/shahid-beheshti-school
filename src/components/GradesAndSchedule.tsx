import React, { useEffect, useState } from 'react';
import { AlertTriangle, Calendar, Check, Edit3, Plus, Printer, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  CalendarEvent,
  Course,
  DirectoryMember,
  GradeRecord,
  SchoolClass,
} from '../types';
import { apiRequest } from '../utils/api';
import { getShortJalaliDate, gradeLabelFa, toPersianDigits } from '../utils/jalali';

const WEEKDAYS_FA = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنج‌شنبه'];

export function GradesAndSchedule({
  mode,
  directory,
  classes,
}: {
  mode: 'grades' | 'schedule';
  directory: DirectoryMember[];
  classes: SchoolClass[];
}) {
  const { profile, effectiveRole, canEditSite } = useAuth();
  const canManage =
    effectiveRole === 'teacher' ||
    effectiveRole === 'admin' ||
    effectiveRole === 'deputy' ||
    canEditSite;

  const [grades, setGrades] = useState<GradeRecord[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [termFilter, setTermFilter] = useState('نوبت اول');
  const [gradeFilter, setGradeFilter] = useState<'all' | '7' | '8' | '9'>('all');

  const [gradeForm, setGradeForm] = useState({
    studentUid: '',
    subject: 'ریاضی',
    gradeLevel: '7' as '7' | '8' | '9',
    term: 'نوبت اول',
    continuousScore: 18,
    examScore: 17,
    notes: '',
  });

  const [courseForm, setCourseForm] = useState({
    title: '',
    subject: 'ریاضی',
    gradeLevel: '7' as '7' | '8' | '9',
    classId: '',
    teacherName: profile?.displayName || '',
    dayOfWeek: 'شنبه',
    timeRange: '۰۸:۰۰ تا ۰۹:۱۵',
    weeklyHours: 4,
  });

  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [editCourseDraft, setEditCourseDraft] = useState({
    title: '',
    subject: '',
    gradeLevel: '7' as '7' | '8' | '9',
    classId: '',
    teacherName: '',
    dayOfWeek: 'شنبه',
    timeRange: '',
    weeklyHours: 2,
  });

  const [eventForm, setEventForm] = useState({
    title: '',
    jalaliDate: getShortJalaliDate(),
    timeLabel: '۰۹:۰۰',
    type: 'امتحان',
    gradeLevel: 'all' as '7' | '8' | '9' | 'all',
    description: '',
  });

  const [conflictWarning, setConflictWarning] = useState<string | null>(null);

  async function loadAllData() {
    try {
      const [gRes, cRes, eRes] = await Promise.all([
        apiRequest<{ grades: GradeRecord[] }>('/api/grades'),
        apiRequest<{ courses: Course[] }>('/api/courses'),
        apiRequest<{ events: CalendarEvent[] }>('/api/calendar'),
      ]);
      setGrades(gRes.grades || []);
      setCourses(cRes.courses || []);
      setEvents(eRes.events || []);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    if (!profile?.uid) return;
    loadAllData();
  }, [profile?.uid]);

  const studentsList = directory.filter((m) => m.role === 'student');

  async function handleSaveGrade(e: React.FormEvent) {
    e.preventDefault();
    if (!profile?.uid || !canManage) return;
    const student =
      studentsList.find((s) => s.uid === gradeForm.studentUid) || {
        uid: profile.uid,
        displayName: profile.displayName || 'دانش‌آموز',
      };
    const cont = Number(gradeForm.continuousScore);
    const exam = Number(gradeForm.examScore);
    const finalScore = Number(((cont + exam * 2) / 3).toFixed(2));
    try {
      await apiRequest('/api/grades', {
        method: 'POST',
        body: JSON.stringify({
          studentUid: student.uid,
          studentName: student.displayName,
          subject: gradeForm.subject,
          gradeLevel: gradeForm.gradeLevel,
          term: gradeForm.term,
          continuousScore: cont,
          examScore: exam,
          finalScore,
          notes: gradeForm.notes.trim(),
        }),
      });
      setGradeForm((p) => ({ ...p, notes: '' }));
      await loadAllData();
    } catch (err) {
      setConflictWarning(err instanceof Error ? err.message : 'خطا در ثبت نمره');
    }
  }

  async function handleDeleteGrade(id: string) {
    try {
      await apiRequest(`/api/grades/${id}`, { method: 'DELETE' });
      await loadAllData();
    } catch {
      // ignore
    }
  }

  async function handleAddCourse(e: React.FormEvent) {
    e.preventDefault();
    if (!profile?.uid || !canManage) return;
    const slotText = `${courseForm.dayOfWeek} ${courseForm.timeRange}`.trim();
    const conflict = courses.find(
      (c) =>
        c.gradeLevel === courseForm.gradeLevel &&
        c.classId === courseForm.classId &&
        c.scheduleSlot.trim() === slotText
    );
    if (conflict) {
      setConflictWarning(
        `هشدار تداخل زمانی: در بازه «${slotText}» درس «${conflict.title}» قبلاً ثبت شده است.`
      );
      return;
    }
    setConflictWarning(null);
    try {
      await apiRequest('/api/courses', {
        method: 'POST',
        body: JSON.stringify({
          title: courseForm.title.trim(),
          subject: courseForm.subject.trim() || courseForm.title.trim(),
          gradeLevel: courseForm.gradeLevel,
          classId: courseForm.classId || '',
          teacherName: courseForm.teacherName.trim() || profile.displayName,
          dayOfWeek: courseForm.dayOfWeek,
          timeRange: courseForm.timeRange.trim(),
          weeklyHours: Number(courseForm.weeklyHours) || 2,
          scheduleSlot: slotText,
        }),
      });
      setCourseForm((p) => ({ ...p, title: '' }));
      await loadAllData();
    } catch (err) {
      setConflictWarning(err instanceof Error ? err.message : 'خطا در ثبت برنامه کلاسی');
    }
  }

  function startEditCourse(c: Course) {
    setEditingCourseId(c.id);
    setEditCourseDraft({
      title: c.title,
      subject: c.subject,
      gradeLevel: c.gradeLevel,
      classId: c.classId || '',
      teacherName: c.teacherName || '',
      dayOfWeek: c.dayOfWeek || 'شنبه',
      timeRange: c.timeRange || c.scheduleSlot || '',
      weeklyHours: c.weeklyHours || 2,
    });
  }

  async function handleUpdateCourse(id: string) {
    try {
      const slotText = `${editCourseDraft.dayOfWeek} ${editCourseDraft.timeRange}`.trim();
      await apiRequest(`/api/courses/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...editCourseDraft,
          scheduleSlot: slotText,
        }),
      });
      setEditingCourseId(null);
      await loadAllData();
    } catch (err) {
      setConflictWarning(err instanceof Error ? err.message : 'خطا در ویرایش برنامه کلاسی');
    }
  }

  async function handleDeleteCourse(id: string) {
    try {
      await apiRequest(`/api/courses/${id}`, { method: 'DELETE' });
      await loadAllData();
    } catch (err) {
      setConflictWarning(err instanceof Error ? err.message : 'خطا در حذف ردیف برنامه کلاسی');
    }
  }

  async function handleAddEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!profile?.uid || !canManage) return;
    try {
      await apiRequest('/api/calendar', {
        method: 'POST',
        body: JSON.stringify({
          title: eventForm.title.trim(),
          jalaliDate: eventForm.jalaliDate.trim(),
          timeLabel: eventForm.timeLabel.trim(),
          type: eventForm.type,
          gradeLevel: eventForm.gradeLevel,
          description: eventForm.description.trim(),
        }),
      });
      setEventForm((p) => ({ ...p, title: '', description: '' }));
      await loadAllData();
    } catch (err) {
      setConflictWarning(err instanceof Error ? err.message : 'خطا در ثبت رویداد');
    }
  }

  async function handleDeleteEvent(id: string) {
    try {
      await apiRequest(`/api/calendar/${id}`, { method: 'DELETE' });
      await loadAllData();
    } catch {
      // ignore
    }
  }

  if (mode === 'grades') {
    const filteredGrades = grades.filter((g) => g.term === termFilter);
    const avg =
      filteredGrades.length > 0
        ? (
            filteredGrades.reduce((s, g) => s + g.finalScore, 0) / filteredGrades.length
          ).toFixed(2)
        : '—';

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 no-print">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">دفتر نمرات و کارنامه تحصیلی</h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
              ثبت نمرات مستمر و امتحانی و صدور کارنامه دوره‌ای با امکان چاپ PDF
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={termFilter}
              onChange={(e) => setTermFilter(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            >
              <option value="نوبت اول">کارنامه نوبت اول</option>
              <option value="نوبت دوم">کارنامه نوبت دوم</option>
            </select>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 bg-blue-800 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              <span>چاپ / خروجی PDF کارنامه</span>
            </button>
          </div>
        </div>

        {canManage && (
          <form
            onSubmit={handleSaveGrade}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 text-sm no-print"
          >
            <h3 className="font-bold">ثبت نمره جدید در دفتر نمرات</h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <select
                value={gradeForm.studentUid}
                onChange={(e) => setGradeForm((p) => ({ ...p, studentUid: e.target.value }))}
                className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-xs"
              >
                <option value="">انتخاب دانش‌آموز...</option>
                {studentsList.map((s) => (
                  <option key={s.uid} value={s.uid}>
                    {s.displayName} ({gradeLabelFa(s.gradeLevel)})
                  </option>
                ))}
              </select>
              <select
                value={gradeForm.subject}
                onChange={(e) => setGradeForm((p) => ({ ...p, subject: e.target.value }))}
                className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-xs"
              >
                {['ریاضی', 'علوم تجربی', 'ادبیات فارسی', 'عربی', 'انگلیسی', 'مطالعات اجتماعی', 'قرآن'].map(
                  (sub) => (
                    <option key={sub} value={sub}>{sub}</option>
                  )
                )}
              </select>
              <input
                type="number"
                step="0.25"
                min={0}
                max={20}
                value={gradeForm.continuousScore}
                onChange={(e) => setGradeForm((p) => ({ ...p, continuousScore: Number(e.target.value) }))}
                placeholder="نمره مستمر"
                className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-xs font-mono-num"
              />
              <input
                type="number"
                step="0.25"
                min={0}
                max={20}
                value={gradeForm.examScore}
                onChange={(e) => setGradeForm((p) => ({ ...p, examScore: Number(e.target.value) }))}
                placeholder="نمره پایانی"
                className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-xs font-mono-num"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-blue-800 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg"
              >
                ثبت نمره
              </button>
            </div>
          </form>
        )}

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <h3 className="font-bold text-base">کارنامه رسمی مدرسه شهید بهشتی گرمسار</h3>
              <p className="text-xs text-slate-500 mt-0.5">{termFilter} · سال تحصیلی ۱۴۰۴-۱۴۰۵</p>
            </div>
            <div className="text-left">
              <span className="text-xs text-slate-500">میانگین نمرات: </span>
              <span className="text-lg font-extrabold text-blue-800 dark:text-blue-400 font-mono-num">
                {avg === '—' ? avg : toPersianDigits(avg)}
              </span>
            </div>
          </div>

          {filteredGrades.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              هنوز نمره‌ای برای {termFilter} ثبت نشده است.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-sm text-right">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 text-xs">
                    <th className="py-2.5 px-3">نام دانش‌آموز</th>
                    <th className="py-2.5 px-3">درس</th>
                    <th className="py-2.5 px-3">پایه</th>
                    <th className="py-2.5 px-3">مستمر (۲۰)</th>
                    <th className="py-2.5 px-3">امتحانی (۲۰)</th>
                    <th className="py-2.5 px-3">نمره نهایی</th>
                    {canManage && <th className="py-2.5 px-3 no-print">حذف</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredGrades.map((g) => (
                    <tr key={g.id}>
                      <td className="py-3 px-3 font-medium">{g.studentName}</td>
                      <td className="py-3 px-3">{g.subject}</td>
                      <td className="py-3 px-3">{gradeLabelFa(g.gradeLevel)}</td>
                      <td className="py-3 px-3 font-mono-num">{toPersianDigits(g.continuousScore)}</td>
                      <td className="py-3 px-3 font-mono-num">{toPersianDigits(g.examScore)}</td>
                      <td className="py-3 px-3 font-mono-num font-bold text-blue-800 dark:text-blue-300">
                        {toPersianDigits(g.finalScore)}
                      </td>
                      {canManage && (
                        <td className="py-3 px-3 no-print">
                          <button
                            type="button"
                            onClick={() => handleDeleteGrade(g.id)}
                            className="text-red-600 hover:text-red-800"
                            title="حذف نمره"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  const visibleCourses = courses.filter(
    (c) => gradeFilter === 'all' || c.gradeLevel === gradeFilter
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            برنامه کلاسی هفتگی و تقویم آموزشی شمسی
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            ویرایش کامل روزها، ساعات، دروس و مدرسان برنامه کلاسی و تقویم امتحانات
          </p>
        </div>

        <select
          value={gradeFilter}
          onChange={(e) => setGradeFilter(e.target.value as 'all' | '7' | '8' | '9')}
          className="px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
        >
          <option value="all">همه پایه‌ها</option>
          <option value="7">فقط پایه هفتم</option>
          <option value="8">فقط پایه هشتم</option>
          <option value="9">فقط پایه نهم</option>
        </select>
      </div>

      {conflictWarning && (
        <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-lg text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{conflictWarning}</span>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
          <h3 className="font-bold text-base">برنامه هفتگی دروس (قابل افزودن، ویرایش و حذف)</h3>

          {canManage && (
            <form
              onSubmit={handleAddCourse}
              className="grid sm:grid-cols-2 lg:grid-cols-6 gap-2 text-xs pb-4 border-b border-slate-100 dark:border-slate-800"
            >
              <input
                required
                value={courseForm.title}
                onChange={(e) => setCourseForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="عنوان درس (مثلاً ریاضی)"
                className="lg:col-span-2 px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
              <select
                value={courseForm.gradeLevel}
                onChange={(e) => setCourseForm((p) => ({ ...p, gradeLevel: e.target.value as '7' | '8' | '9' }))}
                className="px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                <option value="7">هفتم</option>
                <option value="8">هشتم</option>
                <option value="9">نهم</option>
              </select>
              <select
                value={courseForm.dayOfWeek}
                onChange={(e) => setCourseForm((p) => ({ ...p, dayOfWeek: e.target.value }))}
                className="px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                {WEEKDAYS_FA.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <input
                required
                value={courseForm.timeRange}
                onChange={(e) => setCourseForm((p) => ({ ...p, timeRange: e.target.value }))}
                placeholder="۰۸:۰۰ تا ۰۹:۱۵"
                className="px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 font-mono-num"
              />
              <button
                type="submit"
                className="px-3 py-2 bg-blue-800 text-white rounded-lg font-semibold flex items-center justify-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن</span>
              </button>
              <select
                value={courseForm.classId}
                onChange={(e) => setCourseForm((p) => ({ ...p, classId: e.target.value }))}
                className="sm:col-span-1 lg:col-span-3 px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                <option value="">همه کلاس‌های پایه</option>
                {classes
                  .filter((c) => c.gradeLevel === courseForm.gradeLevel)
                  .map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
              </select>
              <input
                value={courseForm.teacherName}
                onChange={(e) => setCourseForm((p) => ({ ...p, teacherName: e.target.value }))}
                placeholder="نام دبیر درس..."
                className="sm:col-span-1 lg:col-span-3 px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
            </form>
          )}

          {visibleCourses.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">برنامه هفتگی ثبت نشده است.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {visibleCourses.map((c) => {
                const className = classes.find((cl) => cl.id === c.classId)?.name;
                if (editingCourseId === c.id && canManage) {
                  return (
                    <div key={c.id} className="py-3 space-y-2 bg-blue-50/40 dark:bg-blue-950/20 px-3 rounded-lg">
                      <div className="grid sm:grid-cols-4 gap-2 text-xs">
                        <input
                          value={editCourseDraft.title}
                          onChange={(e) => setEditCourseDraft((p) => ({ ...p, title: e.target.value }))}
                          placeholder="عنوان درس"
                          className="px-2.5 py-1.5 border border-blue-300 rounded bg-white dark:bg-slate-950"
                        />
                        <select
                          value={editCourseDraft.gradeLevel}
                          onChange={(e) =>
                            setEditCourseDraft((p) => ({ ...p, gradeLevel: e.target.value as '7' | '8' | '9' }))
                          }
                          className="px-2.5 py-1.5 border border-blue-300 rounded bg-white dark:bg-slate-950"
                        >
                          <option value="7">هفتم</option>
                          <option value="8">هشتم</option>
                          <option value="9">نهم</option>
                        </select>
                        <select
                          value={editCourseDraft.dayOfWeek}
                          onChange={(e) => setEditCourseDraft((p) => ({ ...p, dayOfWeek: e.target.value }))}
                          className="px-2.5 py-1.5 border border-blue-300 rounded bg-white dark:bg-slate-950"
                        >
                          {WEEKDAYS_FA.map((d) => (
                            <option key={d} value={d}>{d}</option>
                          ))}
                        </select>
                        <input
                          value={editCourseDraft.timeRange}
                          onChange={(e) => setEditCourseDraft((p) => ({ ...p, timeRange: e.target.value }))}
                          placeholder="ساعت برگزاری"
                          className="px-2.5 py-1.5 border border-blue-300 rounded bg-white dark:bg-slate-950 font-mono-num"
                        />
                      </div>
                      <div className="grid sm:grid-cols-4 gap-2 text-xs items-center">
                        <select
                          value={editCourseDraft.classId}
                          onChange={(e) => setEditCourseDraft((p) => ({ ...p, classId: e.target.value }))}
                          className="px-2.5 py-1.5 border border-blue-300 rounded bg-white dark:bg-slate-950"
                        >
                          <option value="">همه کلاس‌ها</option>
                          {classes
                            .filter((cl) => cl.gradeLevel === editCourseDraft.gradeLevel)
                            .map((cl) => (
                              <option key={cl.id} value={cl.id}>{cl.name}</option>
                            ))}
                        </select>
                        <input
                          value={editCourseDraft.teacherName}
                          onChange={(e) => setEditCourseDraft((p) => ({ ...p, teacherName: e.target.value }))}
                          placeholder="نام دبیر"
                          className="sm:col-span-2 px-2.5 py-1.5 border border-blue-300 rounded bg-white dark:bg-slate-950"
                        />
                        <div className="flex items-center gap-1.5 justify-end">
                          <button
                            type="button"
                            onClick={() => handleUpdateCourse(c.id)}
                            className="px-3 py-1.5 bg-emerald-600 text-white rounded flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>ذخیره</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingCourseId(null)}
                            className="p-1.5 border border-slate-300 rounded"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={c.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-4">
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white">{c.title}</p>
                      <p className="text-xs text-slate-500">
                        {gradeLabelFa(c.gradeLevel)}
                        {className ? ` (${className})` : ''} · مدرس: {c.teacherName}
                      </p>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                      <span className="text-xs font-medium text-blue-800 dark:text-blue-300 font-mono-num">
                        {toPersianDigits(c.scheduleSlot || `${c.dayOfWeek} ${c.timeRange}`)}
                      </span>
                      {canManage && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditCourse(c)}
                            title="ویرایش ردیف"
                            className="p-1.5 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCourse(c.id)}
                            title="حذف ردیف"
                            className="p-1.5 border border-red-200 text-red-600 rounded hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-base">تقویم امتحانات و رویدادها</h3>
            <Calendar className="w-4 h-4 text-slate-400" />
          </div>

          {canManage && (
            <form onSubmit={handleAddEvent} className="space-y-2 text-xs pb-3 border-b border-slate-100 dark:border-slate-800">
              <input
                required
                value={eventForm.title}
                onChange={(e) => setEventForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="عنوان رویداد یا امتحان..."
                className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  required
                  value={eventForm.jalaliDate}
                  onChange={(e) => setEventForm((p) => ({ ...p, jalaliDate: e.target.value }))}
                  className="px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 font-mono-num"
                />
                <input
                  required
                  value={eventForm.timeLabel}
                  onChange={(e) => setEventForm((p) => ({ ...p, timeLabel: e.target.value }))}
                  className="px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 font-mono-num"
                />
                <select
                  value={eventForm.type}
                  onChange={(e) => setEventForm((p) => ({ ...p, type: e.target.value }))}
                  className="px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                >
                  <option value="امتحان">امتحان</option>
                  <option value="کلاس آنلاین">کلاس آنلاین</option>
                  <option value="رویداد">رویداد</option>
                  <option value="تعطیل">تعطیل</option>
                </select>
              </div>
              <button
                type="submit"
                className="w-full py-2 bg-blue-800 text-white rounded-lg font-semibold"
              >
                ثبت در تقویم شمسی
              </button>
            </form>
          )}

          {events.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">رویدادی ثبت نشده است.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {events.map((ev) => (
                <div key={ev.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white text-sm">{ev.title}</p>
                    <p className="text-slate-500 mt-0.5">{ev.type}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="text-left font-mono-num text-blue-800 dark:text-blue-300">
                      <div>{toPersianDigits(ev.jalaliDate)}</div>
                      <div className="text-slate-500">{toPersianDigits(ev.timeLabel)}</div>
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => handleDeleteEvent(ev.id)}
                        className="text-red-600 hover:text-red-800 p-1"
                        title="حذف رویداد"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
