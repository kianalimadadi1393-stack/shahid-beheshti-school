import React, { useEffect, useState } from 'react';
import { BookOpen, Download, Megaphone, MessageCircle, Plus, Search, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Announcement, LibraryItem, ParentMessage } from '../types';
import { apiRequest, getAuthToken } from '../utils/api';
import { getShortJalaliDate, gradeLabelFa, toPersianDigits } from '../utils/jalali';

export function LibraryAndComms({
  mode,
}: {
  mode: 'library' | 'announcements' | 'parent_comms';
}) {
  const { profile, effectiveRole, canEditSite } = useAuth();
  const canManage =
    effectiveRole === 'teacher' ||
    effectiveRole === 'admin' ||
    effectiveRole === 'deputy' ||
    canEditSite;

  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>([]);
  const [libSearch, setLibSearch] = useState('');
  const [libGrade, setLibGrade] = useState('all');
  const [libSubject, setLibSubject] = useState('all');
  const [libForm, setLibForm] = useState({
    title: '',
    subject: 'ریاضی',
    gradeLevel: '7' as '7' | '8' | '9' | 'all',
    category: 'جزوه',
    description: '',
    fileName: '',
    fileUrl: '',
  });

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [annForm, setAnnForm] = useState({
    title: '',
    body: '',
    category: 'آموزشی',
    audience: 'all' as 'all' | 'students' | 'teachers' | 'parents',
  });

  const [parentMessages, setParentMessages] = useState<ParentMessage[]>([]);
  const [pmForm, setPmForm] = useState({ subject: '', body: '' });
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  async function loadCurrentMode() {
    try {
      if (mode === 'library') {
        const res = await apiRequest<{ items: LibraryItem[] }>('/api/library');
        setLibraryItems(res.items || []);
      } else if (mode === 'announcements') {
        const res = await apiRequest<{ announcements: Announcement[] }>('/api/announcements');
        setAnnouncements(res.announcements || []);
      } else {
        const res = await apiRequest<{ messages: ParentMessage[] }>('/api/parent-messages');
        setParentMessages(res.messages || []);
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    if (!profile?.uid) return;
    loadCurrentMode();
  }, [profile?.uid, mode]);

  async function handleLibraryFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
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
        setLibForm((p) => ({ ...p, fileName: data.name, fileUrl: data.url }));
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSaveLibraryItem(e: React.FormEvent) {
    e.preventDefault();
    if (!profile?.uid || !canManage || !libForm.fileUrl) return;
    try {
      await apiRequest('/api/library', {
        method: 'POST',
        body: JSON.stringify({
          title: libForm.title.trim(),
          subject: libForm.subject,
          gradeLevel: libForm.gradeLevel,
          category: libForm.category,
          description: libForm.description.trim(),
          fileName: libForm.fileName,
          fileUrl: libForm.fileUrl,
        }),
      });
      setLibForm((p) => ({ ...p, title: '', description: '', fileName: '', fileUrl: '' }));
      await loadCurrentMode();
    } catch {
      // ignore
    }
  }

  async function handleDeleteLibraryItem(id: string) {
    try {
      await apiRequest(`/api/library/${id}`, { method: 'DELETE' });
      await loadCurrentMode();
    } catch {
      // ignore
    }
  }

  async function handlePublishAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    if (!profile?.uid || !canManage) return;
    try {
      await apiRequest('/api/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title: annForm.title.trim(),
          body: annForm.body.trim(),
          category: annForm.category,
          audience: annForm.audience,
          jalaliDate: getShortJalaliDate(),
        }),
      });
      setAnnForm({ title: '', body: '', category: 'آموزشی', audience: 'all' });
      await loadCurrentMode();
    } catch {
      // ignore
    }
  }

  async function handleDeleteAnnouncement(id: string) {
    try {
      await apiRequest(`/api/announcements/${id}`, { method: 'DELETE' });
      await loadCurrentMode();
    } catch {
      // ignore
    }
  }

  async function handleSendParentMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!profile?.uid) return;
    try {
      await apiRequest('/api/parent-messages', {
        method: 'POST',
        body: JSON.stringify({
          subject: pmForm.subject.trim(),
          body: pmForm.body.trim(),
        }),
      });
      setPmForm({ subject: '', body: '' });
      await loadCurrentMode();
    } catch {
      // ignore
    }
  }

  async function handleReplyParentMessage(msgId: string) {
    const reply = (replyDrafts[msgId] || '').trim();
    if (!reply || !canManage) return;
    try {
      await apiRequest(`/api/parent-messages/${msgId}`, {
        method: 'PUT',
        body: JSON.stringify({ replyText: reply }),
      });
      await loadCurrentMode();
    } catch {
      // ignore
    }
  }

  if (mode === 'library') {
    const filtered = libraryItems.filter((item) => {
      if (libGrade !== 'all' && item.gradeLevel !== libGrade && item.gradeLevel !== 'all') return false;
      if (libSubject !== 'all' && item.subject !== libSubject) return false;
      if (libSearch.trim() && !item.title.includes(libSearch.trim())) return false;
      return true;
    });

    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">کتابخانه دیجیتال و آرشیو جزوات</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            مخزن فایل‌های PDF، کتاب‌های درسی، جزوات و نمونه‌سؤالات امتحانی
          </p>
        </div>

        {canManage && (
          <form
            onSubmit={handleSaveLibraryItem}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 text-xs"
          >
            <h3 className="font-bold text-sm">افزودن منبع آموزشی به کتابخانه</h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <input
                required
                value={libForm.title}
                onChange={(e) => setLibForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="عنوان جزوه یا کتاب..."
                className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
              <select
                value={libForm.subject}
                onChange={(e) => setLibForm((p) => ({ ...p, subject: e.target.value }))}
                className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                {['ریاضی', 'علوم تجربی', 'ادبیات فارسی', 'عربی', 'انگلیسی', 'مطالعات اجتماعی', 'قرآن', 'سایر دروس'].map(
                  (s) => (
                    <option key={s} value={s}>{s}</option>
                  )
                )}
              </select>
              <select
                value={libForm.gradeLevel}
                onChange={(e) => setLibForm((p) => ({ ...p, gradeLevel: e.target.value as '7' | '8' | '9' | 'all' }))}
                className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                <option value="7">پایه هفتم</option>
                <option value="8">پایه هشتم</option>
                <option value="9">پایه نهم</option>
                <option value="all">همه پایه‌ها</option>
              </select>
              <select
                value={libForm.category}
                onChange={(e) => setLibForm((p) => ({ ...p, category: e.target.value }))}
                className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                <option value="جزوه">جزوه</option>
                <option value="کتاب درسی">کتاب درسی</option>
                <option value="نمونه سؤال">نمونه سؤال</option>
                <option value="ارائه">ارائه کلاسی</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5">
                <input type="file" className="hidden" onChange={handleLibraryFileUpload} />
                <Upload className="w-4 h-4" />
                <span>{libForm.fileName || 'انتخاب و آپلود فایل PDF / اسلاید'}</span>
              </label>
              <button
                type="submit"
                disabled={!libForm.fileUrl}
                className="px-5 py-2 bg-blue-800 text-white rounded-lg font-semibold disabled:opacity-40"
              >
                ثبت در کتابخانه
              </button>
            </div>
          </form>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-2.5" />
            <input
              value={libSearch}
              onChange={(e) => setLibSearch(e.target.value)}
              placeholder="جستجو در عنوان منابع..."
              className="w-full pr-9 pl-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
            />
          </div>
          <select
            value={libGrade}
            onChange={(e) => setLibGrade(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
          >
            <option value="all">همه پایه‌ها</option>
            <option value="7">هفتم</option>
            <option value="8">هشتم</option>
            <option value="9">نهم</option>
          </select>
          <select
            value={libSubject}
            onChange={(e) => setLibSubject(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
          >
            <option value="all">همه دروس</option>
            {['ریاضی', 'علوم تجربی', 'ادبیات فارسی', 'عربی', 'انگلیسی', 'مطالعات اجتماعی', 'قرآن'].map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>

        {filtered.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center text-sm text-slate-500">
            <BookOpen className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            منبعی مطابق با فیلتر انتخابی یافت نشد.
          </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map((item) => (
              <div
                key={item.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                    <span>
                      {item.category} · {item.subject} · {gradeLabelFa(item.gradeLevel)}
                    </span>
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => handleDeleteLibraryItem(item.id)}
                        className="text-red-600 hover:text-red-800"
                        title="حذف منبع"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <h3 className="font-bold text-sm text-slate-900 dark:text-white">{item.title}</h3>
                  <p className="text-xs text-slate-500 mt-1">بارگذاری: {item.uploaderName}</p>
                </div>
                <a
                  href={item.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-blue-800 hover:text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>دانلود ({item.fileName})</span>
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (mode === 'announcements') {
    return (
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">اطلاعیه‌ها و پیام‌های مدرسه</h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            انتشار اخبار، بخشنامه‌ها و یادآوری‌های آموزشی روی وب‌سایت و پنل‌ها
          </p>
        </div>

        {canManage && (
          <form
            onSubmit={handlePublishAnnouncement}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 text-xs"
          >
            <h3 className="font-bold text-sm flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-blue-800" />
              ارسال اطلاعیه جدید
            </h3>
            <div className="grid sm:grid-cols-3 gap-3">
              <input
                required
                value={annForm.title}
                onChange={(e) => setAnnForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="عنوان اطلاعیه..."
                className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
              <select
                value={annForm.category}
                onChange={(e) => setAnnForm((p) => ({ ...p, category: e.target.value }))}
                className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                <option value="عمومی">عمومی</option>
                <option value="آموزشی">آموزشی</option>
                <option value="امتحانات">امتحانات</option>
                <option value="فوری">فوری</option>
              </select>
              <select
                value={annForm.audience}
                onChange={(e) =>
                  setAnnForm((p) => ({
                    ...p,
                    audience: e.target.value as 'all' | 'students' | 'teachers' | 'parents',
                  }))
                }
                className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                <option value="all">همه کاربران و سایت عمومی</option>
                <option value="students">فقط دانش‌آموزان</option>
                <option value="teachers">فقط معلمان</option>
                <option value="parents">فقط اولیا</option>
              </select>
            </div>
            <textarea
              required
              rows={3}
              value={annForm.body}
              onChange={(e) => setAnnForm((p) => ({ ...p, body: e.target.value }))}
              placeholder="متن کامل اطلاعیه..."
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
            <div className="flex justify-end">
              <button type="submit" className="px-5 py-2 bg-blue-800 text-white rounded-lg font-semibold">
                انتشار اطلاعیه
              </button>
            </div>
          </form>
        )}

        <div className="space-y-3">
          {announcements.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500">
              <Megaphone className="w-7 h-7 text-slate-400 mx-auto mb-2" />
              اطلاعیه‌ای ثبت نشده است.
            </div>
          ) : (
            announcements.map((a) => (
              <div
                key={a.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2"
              >
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>
                    {a.category} · {toPersianDigits(a.jalaliDate)} · {a.authorName}
                  </span>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => handleDeleteAnnouncement(a.id)}
                      className="text-red-600 hover:text-red-800"
                      title="حذف اطلاعیه"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <h3 className="font-bold text-base text-slate-900 dark:text-white">{a.title}</h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                  {a.body}
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">ارتباط رسمی اولیا و مدرسه</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
          ارسال پیام مستقیم به مدیریت و کادر آموزشی و پیگیری پاسخ‌ها
        </p>
      </div>

      {!canManage && (
        <form
          onSubmit={handleSendParentMessage}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-3 text-xs"
        >
          <input
            required
            value={pmForm.subject}
            onChange={(e) => setPmForm((p) => ({ ...p, subject: e.target.value }))}
            placeholder="موضوع پیام..."
            className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
          />
          <textarea
            required
            rows={3}
            value={pmForm.body}
            onChange={(e) => setPmForm((p) => ({ ...p, body: e.target.value }))}
            placeholder="متن پیام یا درخواست مشاوره..."
            className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
          />
          <div className="flex justify-end">
            <button type="submit" className="px-5 py-2 bg-blue-800 text-white rounded-lg font-semibold">
              ارسال پیام به مدرسه
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {parentMessages.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center text-sm text-slate-500">
            <MessageCircle className="w-7 h-7 text-slate-400 mx-auto mb-2" />
            پیامی ثبت نشده است.
          </div>
        ) : (
          parentMessages.map((pm) => (
            <div
              key={pm.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3 text-sm"
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>فرستنده: {pm.parentName}</span>
                <span>{pm.status === 'replied' ? 'پاسخ‌داده‌شده' : 'در انتظار پاسخ'}</span>
              </div>
              <h4 className="font-bold">{pm.subject}</h4>
              <p className="text-slate-600 dark:text-slate-300 text-xs leading-relaxed">{pm.body}</p>
              {pm.replyText ? (
                <div className="p-3 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 text-xs">
                  <span className="font-bold">پاسخ مدرسه: </span>
                  {pm.replyText}
                </div>
              ) : (
                canManage && (
                  <div className="flex gap-2 pt-1 text-xs">
                    <input
                      value={replyDrafts[pm.id] || ''}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [pm.id]: e.target.value }))
                      }
                      placeholder="پاسخ مدیریت/معلم..."
                      className="flex-1 px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      onClick={() => handleReplyParentMessage(pm.id)}
                      className="px-4 py-1.5 bg-blue-800 text-white rounded-lg font-semibold"
                    >
                      ثبت پاسخ
                    </button>
                  </div>
                )
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
