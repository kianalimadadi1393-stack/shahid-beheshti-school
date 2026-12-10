import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, FileCheck2, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Exam, ExamAttempt, ExamQuestion, QuestionType } from '../types';
import { apiRequest } from '../utils/api';
import { formatDurationPersian, getShortJalaliDate, gradeLabelFa, toPersianDigits } from '../utils/jalali';

export function ExamsModule() {
  const { profile, effectiveRole, canEditSite } = useAuth();
  const canManage =
    effectiveRole === 'teacher' ||
    effectiveRole === 'admin' ||
    effectiveRole === 'deputy' ||
    canEditSite;

  const [exams, setExams] = useState<Exam[]>([]);
  const [showCreator, setShowCreator] = useState(false);
  const [activeExam, setActiveExam] = useState<Exam | null>(null);
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [myAttempt, setMyAttempt] = useState<ExamAttempt | null>(null);
  const [answersMap, setAnswersMap] = useState<Record<string, string>>({});
  const [remainingSec, setRemainingSec] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [examForm, setExamForm] = useState({
    title: '',
    subject: 'ریاضی',
    gradeLevel: '7' as '7' | '8' | '9',
    startJalali: getShortJalaliDate(),
    durationMinutes: 30,
    shuffleQuestions: false,
  });

  const [questionsDraft, setQuestionsDraft] = useState<ExamQuestion[]>([
    {
      id: 'q1',
      type: 'mcq',
      prompt: '',
      options: ['', '', '', ''],
      correctAnswer: '0',
      points: 5,
    },
  ]);

  async function loadExams() {
    try {
      const res = await apiRequest<{ exams: Exam[] }>('/api/exams');
      setExams(res.exams || []);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    if (!profile?.uid) return;
    loadExams();
  }, [profile?.uid]);

  useEffect(() => {
    if (!activeExam || canManage || myAttempt || remainingSec <= 0) return;
    const timer = setInterval(() => {
      setRemainingSec((s) => {
        if (s <= 1) {
          clearInterval(timer);
          handleSubmitExam();
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [activeExam, canManage, myAttempt, remainingSec]);

  async function openExam(exam: Exam) {
    setActiveExam(exam);
    setStatusMessage(null);
    setAnswersMap({});
    if (!profile?.uid) return;

    try {
      const res = await apiRequest<{ attempts: ExamAttempt[] }>(`/api/exams/${exam.id}/attempts`);
      const list = res.attempts || [];
      if (canManage) {
        setAttempts(list);
      } else {
        const existingAttempt = list[0] || null;
        setMyAttempt(existingAttempt);
        if (!existingAttempt) {
          setRemainingSec(exam.durationMinutes * 60);
        }
      }
    } catch {
      // ignore
    }
  }

  async function handleCreateExam(e: React.FormEvent) {
    e.preventDefault();
    if (!profile?.uid || !canManage) return;
    const totalScore = questionsDraft.reduce((s, q) => s + (Number(q.points) || 1), 0);
    try {
      await apiRequest('/api/exams', {
        method: 'POST',
        body: JSON.stringify({
          title: examForm.title.trim(),
          subject: examForm.subject,
          gradeLevel: examForm.gradeLevel,
          startJalali: examForm.startJalali,
          durationMinutes: Number(examForm.durationMinutes) || 30,
          totalScore,
          shuffleQuestions: examForm.shuffleQuestions,
          questions: questionsDraft.map((q, idx) => ({
            ...q,
            id: `q${idx + 1}`,
            prompt: q.prompt.trim(),
            points: Number(q.points) || 1,
          })),
        }),
      });
      setShowCreator(false);
      setExamForm((p) => ({ ...p, title: '' }));
      setQuestionsDraft([
        { id: 'q1', type: 'mcq', prompt: '', options: ['', '', '', ''], correctAnswer: '0', points: 5 },
      ]);
      await loadExams();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'خطا در ایجاد آزمون');
    }
  }

  async function handleDeleteExam(id: string) {
    try {
      await apiRequest(`/api/exams/${id}`, { method: 'DELETE' });
      if (activeExam?.id === id) setActiveExam(null);
      await loadExams();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'خطا در حذف آزمون');
    }
  }

  async function handleSubmitExam() {
    if (!profile?.uid || !activeExam || myAttempt) return;
    let autoScore = 0;
    let hasEssay = false;

    const answerList = activeExam.questions.map((q) => {
      const ans = (answersMap[q.id] || '').trim();
      if (q.type === 'mcq' || q.type === 'true_false' || q.type === 'short') {
        if (ans.toLowerCase() === q.correctAnswer.trim().toLowerCase()) {
          autoScore += q.points;
        }
      } else {
        hasEssay = true;
      }
      return { questionId: q.id, answer: ans };
    });

    try {
      await apiRequest(`/api/exams/${activeExam.id}/attempts`, {
        method: 'POST',
        body: JSON.stringify({
          answers: answerList,
          autoScore,
          status: hasEssay ? 'submitted' : 'graded',
        }),
      });
      setStatusMessage(
        hasEssay
          ? `آزمون ثبت شد. نمره بخش تستی: ${toPersianDigits(autoScore)} (سؤالات تشریحی پس از تصحیح معلم افزوده می‌شود).`
          : `آزمون با موفقیت ثبت و تصحیح خودکار شد. نمره نهایی: ${toPersianDigits(autoScore)} از ${toPersianDigits(activeExam.totalScore)}`
      );
      openExam(activeExam);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'خطا در ثبت آزمون');
    }
  }

  async function handleGradeManualAttempt(attempt: ExamAttempt, manualScore: number) {
    if (!activeExam || !canManage) return;
    try {
      await apiRequest(`/api/exams/${activeExam.id}/attempts/${attempt.studentUid}`, {
        method: 'PUT',
        body: JSON.stringify({ manualScore }),
      });
      setStatusMessage('نمره بخش تشریحی با موفقیت ثبت شد.');
      openExam(activeExam);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'خطا در ثبت نمره تشریحی');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">سامانه آزمون آنلاین</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            آزمون‌های چهارگزینه‌ای، صحیح و غلط، پاسخ کوتاه و تشریحی با زمان‌سنج و تصحیح خودکار
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => setShowCreator((v) => !v)}
            className="px-4 py-2.5 bg-blue-800 hover:bg-blue-900 text-white text-sm font-semibold rounded-lg flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>ساخت آزمون جدید</span>
          </button>
        )}
      </div>

      {showCreator && canManage && (
        <form
          onSubmit={handleCreateExam}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5 text-sm"
        >
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                عنوان آزمون
              </label>
              <input
                required
                value={examForm.title}
                onChange={(e) => setExamForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="مثلاً: آزمون مستمر فصل اول علوم"
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                درس
              </label>
              <select
                value={examForm.subject}
                onChange={(e) => setExamForm((p) => ({ ...p, subject: e.target.value }))}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                {['ریاضی', 'علوم تجربی', 'ادبیات فارسی', 'عربی', 'انگلیسی', 'مطالعات اجتماعی'].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                پایه و مدت (دقیقه)
              </label>
              <div className="flex gap-2">
                <select
                  value={examForm.gradeLevel}
                  onChange={(e) => setExamForm((p) => ({ ...p, gradeLevel: e.target.value as '7' | '8' | '9' }))}
                  className="flex-1 px-2 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                >
                  <option value="7">هفتم</option>
                  <option value="8">هشتم</option>
                  <option value="9">نهم</option>
                </select>
                <input
                  type="number"
                  min={5}
                  max={180}
                  value={examForm.durationMinutes}
                  onChange={(e) => setExamForm((p) => ({ ...p, durationMinutes: Number(e.target.value) }))}
                  className="w-20 px-2 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 font-mono-num"
                />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-bold">سؤالات آزمون</h4>
              <button
                type="button"
                onClick={() =>
                  setQuestionsDraft((prev) => [
                    ...prev,
                    {
                      id: `q${prev.length + 1}`,
                      type: 'mcq',
                      prompt: '',
                      options: ['', '', '', ''],
                      correctAnswer: '0',
                      points: 5,
                    },
                  ])
                }
                className="px-3 py-1.5 text-xs bg-slate-100 dark:bg-slate-800 rounded-lg font-semibold"
              >
                + افزودن سؤال
              </button>
            </div>

            {questionsDraft.map((q, qIdx) => (
              <div
                key={q.id}
                className="p-4 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3 bg-slate-50 dark:bg-slate-950"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-xs">سؤال {toPersianDigits(qIdx + 1)}</span>
                  <div className="flex items-center gap-2">
                    <select
                      value={q.type}
                      onChange={(e) => {
                        const type = e.target.value as QuestionType;
                        setQuestionsDraft((prev) =>
                          prev.map((item, idx) =>
                            idx === qIdx
                              ? {
                                  ...item,
                                  type,
                                  options:
                                    type === 'true_false'
                                      ? ['صحیح', 'غلط']
                                      : type === 'mcq'
                                      ? ['', '', '', '']
                                      : [],
                                  correctAnswer: type === 'true_false' ? 'صحیح' : '0',
                                }
                              : item
                          )
                        );
                      }}
                      className="px-2 py-1 text-xs border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                    >
                      <option value="mcq">چهارگزینه‌ای</option>
                      <option value="true_false">صحیح و غلط</option>
                      <option value="short">پاسخ کوتاه</option>
                      <option value="essay">تشریحی</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={q.points}
                      onChange={(e) =>
                        setQuestionsDraft((prev) =>
                          prev.map((item, idx) =>
                            idx === qIdx ? { ...item, points: Number(e.target.value) } : item
                          )
                        )
                      }
                      className="w-16 px-2 py-1 text-xs border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 font-mono-num"
                      title="بارم"
                    />
                    {questionsDraft.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setQuestionsDraft((prev) => prev.filter((_, idx) => idx !== qIdx))
                        }
                        className="text-red-600 hover:text-red-800"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <input
                  required
                  value={q.prompt}
                  onChange={(e) =>
                    setQuestionsDraft((prev) =>
                      prev.map((item, idx) =>
                        idx === qIdx ? { ...item, prompt: e.target.value } : item
                      )
                    )
                  }
                  placeholder="صورت سؤال را بنویسید..."
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900 text-xs"
                />

                {q.type === 'mcq' && (
                  <div className="grid sm:grid-cols-2 gap-2">
                    {q.options.map((opt, optIdx) => (
                      <div key={optIdx} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name={`correct-${q.id}`}
                          checked={q.correctAnswer === String(optIdx)}
                          onChange={() =>
                            setQuestionsDraft((prev) =>
                              prev.map((item, idx) =>
                                idx === qIdx ? { ...item, correctAnswer: String(optIdx) } : item
                              )
                            )
                          }
                        />
                        <input
                          required
                          value={opt}
                          onChange={(e) =>
                            setQuestionsDraft((prev) =>
                              prev.map((item, idx) => {
                                if (idx !== qIdx) return item;
                                const nextOpts = [...item.options];
                                nextOpts[optIdx] = e.target.value;
                                return { ...item, options: nextOpts };
                              })
                            )
                          }
                          placeholder={`گزینه ${toPersianDigits(optIdx + 1)}`}
                          className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {q.type === 'true_false' && (
                  <div className="flex items-center gap-4 text-xs">
                    <span>پاسخ صحیح:</span>
                    {['صحیح', 'غلط'].map((val) => (
                      <label key={val} className="flex items-center gap-1.5">
                        <input
                          type="radio"
                          name={`tf-${q.id}`}
                          checked={q.correctAnswer === val}
                          onChange={() =>
                            setQuestionsDraft((prev) =>
                              prev.map((item, idx) =>
                                idx === qIdx ? { ...item, correctAnswer: val } : item
                              )
                            )
                          }
                        />
                        <span>{val}</span>
                      </label>
                    ))}
                  </div>
                )}

                {q.type === 'short' && (
                  <input
                    required
                    value={q.correctAnswer}
                    onChange={(e) =>
                      setQuestionsDraft((prev) =>
                        prev.map((item, idx) =>
                          idx === qIdx ? { ...item, correctAnswer: e.target.value } : item
                        )
                      )
                    }
                    placeholder="کلید پاسخ دقیق برای تصحیح خودکار..."
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
                  />
                )}
              </div>
            ))}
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
              انتشار آزمون
            </button>
          </div>
        </form>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-3">
          {exams.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500">
              آزمون فعالی ثبت نشده است.
            </div>
          ) : (
            exams.map((ex) => (
              <div
                key={ex.id}
                className={`p-4 rounded-xl border transition-colors ${
                  activeExam?.id === ex.id
                    ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-700'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                  <span>{ex.subject} · {gradeLabelFa(ex.gradeLevel)}</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num">{toPersianDigits(ex.durationMinutes)} دقیقه</span>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => handleDeleteExam(ex.id)}
                        className="text-red-600 hover:text-red-800"
                        title="حذف آزمون"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openExam(ex)}
                  className="w-full text-right"
                >
                  <p className="font-bold text-sm text-slate-900 dark:text-white">{ex.title}</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {toPersianDigits(ex.questions.length)} سؤال · نمره کل: {toPersianDigits(ex.totalScore)}
                  </p>
                </button>
              </div>
            ))
          )}
        </div>

        <div className="lg:col-span-8">
          {!activeExam ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
              <FileCheck2 className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              یک آزمون را از فهرست انتخاب کنید.
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">{activeExam.title}</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    {activeExam.subject} · مدرس: {activeExam.teacherName} · بارم کل:{' '}
                    {toPersianDigits(activeExam.totalScore)}
                  </p>
                </div>
                {!canManage && !myAttempt && (
                  <div className="px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs font-mono-num flex items-center gap-1.5">
                    <Clock className="w-4 h-4" />
                    <span>زمان باقی‌مانده: {formatDurationPersian(remainingSec)}</span>
                  </div>
                )}
              </div>

              {statusMessage && (
                <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
                  {statusMessage}
                </div>
              )}

              {canManage ? (
                <div className="space-y-4">
                  <h4 className="font-bold text-sm">نتایج و تصحیح پاسخ‌های دانش‌آموزان ({toPersianDigits(attempts.length)})</h4>
                  {attempts.length === 0 ? (
                    <p className="text-xs text-slate-500">هنوز دانش‌آموزی در این آزمون شرکت نکرده است.</p>
                  ) : (
                    attempts.map((att) => (
                      <div
                        key={att.studentUid}
                        className="p-4 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-sm">{att.studentName}</span>
                          <span className="font-mono-num font-semibold text-blue-800 dark:text-blue-300">
                            نمره تستی: {toPersianDigits(att.autoScore)} · کل: {toPersianDigits(att.totalScore)}
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {activeExam.questions.map((q, idx) => {
                            const ans = att.answers.find((a) => a.questionId === q.id)?.answer || '—';
                            return (
                              <div key={q.id} className="bg-slate-50 dark:bg-slate-950 p-2 rounded">
                                <span className="font-semibold">سؤال {toPersianDigits(idx + 1)}:</span> {ans}
                              </div>
                            );
                          })}
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                          <input
                            type="number"
                            min={0}
                            max={activeExam.totalScore}
                            defaultValue={att.manualScore}
                            id={`manual-${att.studentUid}`}
                            className="w-28 px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono-num"
                            placeholder="نمره تشریحی"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const input = document.getElementById(
                                `manual-${att.studentUid}`
                              ) as HTMLInputElement | null;
                              handleGradeManualAttempt(att, Number(input?.value || 0));
                            }}
                            className="px-3 py-1.5 bg-blue-800 text-white rounded font-semibold"
                          >
                            ثبت نمره تشریحی
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : myAttempt ? (
                <div className="p-6 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2 text-sm">
                  <div className="flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="w-5 h-5" />
                    <span>پاسخ‌نامه شما قبلاً ثبت شده است.</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    نمره خودکار: {toPersianDigits(myAttempt.autoScore)} · نمره تشریحی:{' '}
                    {toPersianDigits(myAttempt.manualScore)} · نمره کل:{' '}
                    {toPersianDigits(myAttempt.totalScore)} از {toPersianDigits(activeExam.totalScore)}
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {activeExam.questions.map((q, idx) => (
                    <div
                      key={q.id}
                      className="p-4 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3 text-sm"
                    >
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span>سؤال {toPersianDigits(idx + 1)}</span>
                        <span>{toPersianDigits(q.points)} نمره</span>
                      </div>
                      <p className="font-semibold text-slate-900 dark:text-white">{q.prompt}</p>

                      {(q.type === 'mcq' || q.type === 'true_false') && (
                        <div className="space-y-2">
                          {q.options.map((opt, optIdx) => {
                            const val = q.type === 'mcq' ? String(optIdx) : opt;
                            return (
                              <label
                                key={optIdx}
                                className="flex items-center gap-2.5 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                <input
                                  type="radio"
                                  name={`ans-${q.id}`}
                                  checked={answersMap[q.id] === val}
                                  onChange={() =>
                                    setAnswersMap((prev) => ({ ...prev, [q.id]: val }))
                                  }
                                />
                                <span className="text-xs">{opt}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}

                      {(q.type === 'short' || q.type === 'essay') && (
                        <textarea
                          rows={q.type === 'essay' ? 4 : 2}
                          value={answersMap[q.id] || ''}
                          onChange={(e) =>
                            setAnswersMap((prev) => ({ ...prev, [q.id]: e.target.value }))
                          }
                          placeholder="پاسخ خود را بنویسید..."
                          className="w-full px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                        />
                      )}
                    </div>
                  ))}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleSubmitExam}
                      className="px-6 py-2.5 bg-blue-800 hover:bg-blue-900 text-white text-sm font-semibold rounded-lg"
                    >
                      ثبت نهایی و پایان آزمون
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
