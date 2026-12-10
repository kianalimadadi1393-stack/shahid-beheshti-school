import React, { useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, FileText, Plus, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Assignment, Submission } from '../types';
import { apiRequest, getAuthToken } from '../utils/api';
import { getShortJalaliDate, gradeLabelFa, toPersianDigits } from '../utils/jalali';

export function AssignmentsModule() {
  const { profile, effectiveRole, canEditSite } = useAuth();
  const canManage =
    effectiveRole === 'teacher' ||
    effectiveRole === 'admin' ||
    effectiveRole === 'deputy' ||
    canEditSite;

  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [selectedAssignment, setSelectedAssignment] = useState<Assignment | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [mySubmission, setMySubmission] = useState<Submission | null>(null);
  const [showCreator, setShowCreator] = useState(false);

  const [form, setForm] = useState({
    title: '',
    subject: 'ریاضی',
    gradeLevel: '7' as '7' | '8' | '9',
    description: '',
    dueDateJalali: getShortJalaliDate(),
    maxScore: 20,
  });

  const [answerText, setAnswerText] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [gradeDrafts, setGradeDrafts] = useState<Record<string, { score: string; feedback: string }>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  async function loadAssignments() {
    try {
      const res = await apiRequest<{ assignments: Assignment[] }>('/api/assignments');
      setAssignments(res.assignments || []);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    if (!profile?.uid) return;
    loadAssignments();
  }, [profile?.uid]);

  async function openAssignment(a: Assignment) {
    setSelectedAssignment(a);
    setStatusMessage(null);
    if (!profile?.uid) return;

    try {
      const res = await apiRequest<{ submissions: Submission[] }>(
        `/api/assignments/${a.id}/submissions`
      );
      const list = res.submissions || [];
      if (canManage) {
        setSubmissions(list);
        const drafts: Record<string, { score: string; feedback: string }> = {};
        list.forEach((s) => {
          drafts[s.studentUid] = {
            score: s.score >= 0 ? String(s.score) : '',
            feedback: s.feedback || '',
          };
        });
        setGradeDrafts(drafts);
      } else {
        const mine = list[0] || null;
        setMySubmission(mine);
        setAnswerText(mine?.answerText || '');
        setAttachmentName(mine?.attachmentName || '');
      }
    } catch {
      // ignore
    }
  }

  async function handleCreateAssignment(e: React.FormEvent) {
    e.preventDefault();
    if (!profile?.uid || !canManage) return;
    try {
      await apiRequest('/api/assignments', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title.trim(),
          subject: form.subject,
          gradeLevel: form.gradeLevel,
          description: form.description.trim(),
          dueDateJalali: form.dueDateJalali,
          maxScore: Number(form.maxScore) || 20,
        }),
      });
      setShowCreator(false);
      setForm((p) => ({ ...p, title: '', description: '' }));
      await loadAssignments();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'خطا در ایجاد تکلیف');
    }
  }

  async function handleDeleteAssignment(id: string) {
    try {
      await apiRequest(`/api/assignments/${id}`, { method: 'DELETE' });
      if (selectedAssignment?.id === id) setSelectedAssignment(null);
      await loadAssignments();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'خطا در حذف تکلیف');
    }
  }

  async function handleUploadAttachment(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !profile?.uid) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const token = getAuthToken();
      const res = await fetch('/api/files/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type,
          base64Data: reader.result,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setAttachmentName(`${data.name} (${data.url})`);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmitAnswer(e: React.FormEvent) {
    e.preventDefault();
    if (!profile?.uid || !selectedAssignment) return;
    try {
      await apiRequest(`/api/assignments/${selectedAssignment.id}/submissions`, {
        method: 'POST',
        body: JSON.stringify({
          answerText: answerText.trim(),
          attachmentName,
        }),
      });
      setStatusMessage('پاسخ تکلیف با موفقیت ثبت و برای معلم ارسال شد.');
      openAssignment(selectedAssignment);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'خطا در ارسال پاسخ');
    }
  }

  async function handleGradeSubmission(studentUid: string) {
    if (!selectedAssignment || !canManage) return;
    const draft = gradeDrafts[studentUid];
    if (!draft) return;
    const numericScore = Number(draft.score);
    if (Number.isNaN(numericScore) || numericScore < 0 || numericScore > selectedAssignment.maxScore) {
      setStatusMessage(`نمره باید بین ۰ تا ${toPersianDigits(selectedAssignment.maxScore)} باشد.`);
      return;
    }
    try {
      await apiRequest(`/api/assignments/${selectedAssignment.id}/submissions/${studentUid}`, {
        method: 'PUT',
        body: JSON.stringify({
          score: numericScore,
          feedback: draft.feedback.trim(),
        }),
      });
      setStatusMessage('نمره و بازخورد با موفقیت ثبت شد.');
      openAssignment(selectedAssignment);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'خطا در ثبت نمره');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">سامانه تکالیف درسی</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            تعریف تکالیف، ارسال پاسخ و فایل دانش‌آموزان، تصحیح و ارائه بازخورد
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowCreator((v) => !v)}
            className="px-4 py-2.5 bg-blue-800 hover:bg-blue-900 text-white text-sm font-semibold rounded-lg flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>تعریف تکلیف جدید</span>
          </button>
        )}
      </div>

      {showCreator && canManage && (
        <form
          onSubmit={handleCreateAssignment}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 text-sm"
        >
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                عنوان تکلیف
              </label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="مثلاً: حل تمرین صفحه ۴۲ کتاب ریاضی"
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                درس
              </label>
              <select
                value={form.subject}
                onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                {['ریاضی', 'علوم تجربی', 'ادبیات فارسی', 'عربی', 'انگلیسی', 'مطالعات اجتماعی'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                پایه
              </label>
              <select
                value={form.gradeLevel}
                onChange={(e) => setForm((p) => ({ ...p, gradeLevel: e.target.value as '7' | '8' | '9' }))}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                <option value="7">هفتم</option>
                <option value="8">هشتم</option>
                <option value="9">نهم</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
              شرح تکلیف
            </label>
            <textarea
              required
              rows={3}
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              placeholder="توضیحات، شماره صفحات یا نکات تحویل..."
            />
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                مهلت تحویل (شمسی)
              </label>
              <input
                required
                value={form.dueDateJalali}
                onChange={(e) => setForm((p) => ({ ...p, dueDateJalali: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                بارم تکلیف
              </label>
              <input
                type="number"
                min={1}
                max={100}
                value={form.maxScore}
                onChange={(e) => setForm((p) => ({ ...p, maxScore: Number(e.target.value) }))}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 font-mono-num"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreator(false)}
              className="px-4 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              انصراف
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold bg-blue-800 text-white rounded-lg"
            >
              انتشار تکلیف
            </button>
          </div>
        </form>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-3">
          {assignments.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500">
              تکلیفی تعریف نشده است.
            </div>
          ) : (
            assignments.map((a) => (
              <div
                key={a.id}
                className={`p-4 rounded-xl border transition-colors ${
                  selectedAssignment?.id === a.id
                    ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-700'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                  <span>{a.subject} · {gradeLabelFa(a.gradeLevel)}</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num">مهلت: {toPersianDigits(a.dueDateJalali)}</span>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => handleDeleteAssignment(a.id)}
                        className="text-red-600 hover:text-red-800"
                        title="حذف تکلیف"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openAssignment(a)}
                  className="w-full text-right"
                >
                  <p className="font-bold text-slate-900 dark:text-white text-sm">{a.title}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 line-clamp-2">
                    {a.description}
                  </p>
                </button>
              </div>
            ))
          )}
        </div>

        <div className="lg:col-span-7">
          {!selectedAssignment ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
              <FileText className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              یک تکلیف را از فهرست انتخاب کنید تا جزئیات و ارسال پاسخ نمایش داده شود.
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
              <div className="border-b border-slate-100 dark:border-slate-800 pb-4">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>{selectedAssignment.subject}</span>
                  <span>·</span>
                  <span>مدرس: {selectedAssignment.teacherName}</span>
                  <span>·</span>
                  <span>بارم: {toPersianDigits(selectedAssignment.maxScore)}</span>
                </div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-1">
                  {selectedAssignment.title}
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed whitespace-pre-line">
                  {selectedAssignment.description}
                </p>
              </div>

              {statusMessage && (
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
                  {statusMessage}
                </div>
              )}

              {canManage ? (
                <div className="space-y-4">
                  <h4 className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4 text-blue-800" />
                    پاسخ‌های ارسالی دانش‌آموزان ({toPersianDigits(submissions.length)})
                  </h4>
                  {submissions.length === 0 ? (
                    <p className="text-xs text-slate-500">هنوز پاسخی ارسال نشده است.</p>
                  ) : (
                    <div className="space-y-3">
                      {submissions.map((sub) => (
                        <div
                          key={sub.studentUid}
                          className="p-4 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-sm">{sub.studentName}</span>
                            <span
                              className={
                                sub.status === 'graded'
                                  ? 'text-emerald-700 font-semibold'
                                  : 'text-amber-700 font-semibold'
                              }
                            >
                              {sub.status === 'graded'
                                ? `نمره‌دهی‌شده (${toPersianDigits(sub.score)})`
                                : 'در انتظار تصحیح'}
                            </span>
                          </div>
                          <p className="text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 p-3 rounded">
                            {sub.answerText}
                          </p>
                          {sub.attachmentName && (
                            <p className="text-blue-700 dark:text-blue-400">
                              فایل ضمیمه: {sub.attachmentName}
                            </p>
                          )}
                          <div className="grid sm:grid-cols-4 gap-2 pt-1">
                            <input
                              type="number"
                              min={0}
                              max={selectedAssignment.maxScore}
                              placeholder="نمره"
                              value={gradeDrafts[sub.studentUid]?.score ?? ''}
                              onChange={(e) =>
                                setGradeDrafts((prev) => ({
                                  ...prev,
                                  [sub.studentUid]: {
                                    ...prev[sub.studentUid],
                                    score: e.target.value,
                                  },
                                }))
                              }
                              className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono-num"
                            />
                            <input
                              placeholder="بازخورد معلم..."
                              value={gradeDrafts[sub.studentUid]?.feedback ?? ''}
                              onChange={(e) =>
                                setGradeDrafts((prev) => ({
                                  ...prev,
                                  [sub.studentUid]: {
                                    ...prev[sub.studentUid],
                                    feedback: e.target.value,
                                  },
                                }))
                              }
                              className="sm:col-span-2 px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                            />
                            <button
                              type="button"
                              onClick={() => handleGradeSubmission(sub.studentUid)}
                              className="px-3 py-1.5 bg-blue-800 text-white rounded font-semibold"
                            >
                              ثبت نمره
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSubmitAnswer} className="space-y-4 text-sm">
                  {mySubmission?.status === 'graded' && (
                    <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 space-y-1">
                      <p className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        نمره شما: {toPersianDigits(mySubmission.score)} از{' '}
                        {toPersianDigits(selectedAssignment.maxScore)}
                      </p>
                      {mySubmission.feedback && (
                        <p className="text-xs text-emerald-800 dark:text-emerald-300">
                          بازخورد معلم: {mySubmission.feedback}
                        </p>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      پاسخ متنی تکلیف
                    </label>
                    <textarea
                      required
                      rows={4}
                      disabled={mySubmission?.status === 'graded'}
                      value={answerText}
                      onChange={(e) => setAnswerText(e.target.value)}
                      placeholder="پاسخ خود را بنویسید..."
                      className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5">
                      <input type="file" className="hidden" onChange={handleUploadAttachment} />
                      <Upload className="w-4 h-4" />
                      <span>{attachmentName ? `فایل پیوست: ${attachmentName.split(' (')[0]}` : 'پیوست فایل PDF یا تصویر'}</span>
                    </label>

                    {mySubmission?.status !== 'graded' && (
                      <button
                        type="submit"
                        className="px-5 py-2 bg-blue-800 hover:bg-blue-900 text-white text-xs font-semibold rounded-lg"
                      >
                        {mySubmission ? 'به‌روزرسانی پاسخ' : 'ارسال تکلیف'}
                      </button>
                    )}
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
