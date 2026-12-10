import React, { useEffect, useState } from 'react';
import {
  Check,
  Edit3,
  Globe,
  KeyRound,
  Plus,
  Save,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { SchoolClass, SiteConfig, StaffMember, UserProfile, UserRole } from '../types';
import { apiRequest } from '../utils/api';
import { gradeLabelFa, roleLabelFa, toPersianDigits } from '../utils/jalali';

export function AdminModule({
  classes,
  onRefreshShell,
}: {
  classes: SchoolClass[];
  onRefreshShell: () => Promise<void>;
}) {
  const { profile, refreshProfile } = useAuth();
  const isMainAdmin = profile?.role === 'admin';

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [newUserForm, setNewUserForm] = useState({
    phone: '',
    displayName: '',
    password: '',
    role: 'deputy' as UserRole,
    canEditSite: true,
    gradeLevel: 'all' as '7' | '8' | '9' | 'all',
    subject: '',
  });

  const [editingUserUid, setEditingUserUid] = useState<string | null>(null);
  const [userDraft, setUserDraft] = useState<{
    displayName: string;
    phone: string;
    role: UserRole;
    canEditSite: boolean;
    gradeLevel: '7' | '8' | '9' | 'all';
    status: 'active' | 'inactive';
    newPassword: string;
  }>({
    displayName: '',
    phone: '',
    role: 'student',
    canEditSite: false,
    gradeLevel: '7',
    status: 'active',
    newPassword: '',
  });

  const [classForm, setClassForm] = useState({
    name: '',
    gradeLevel: '7' as '7' | '8' | '9',
    academicYear: '۱۴۰۴-۱۴۰۵',
    capacity: 30,
  });

  async function loadAdminData() {
    try {
      const [uRes, cfgRes] = await Promise.all([
        apiRequest<{ users: UserProfile[] }>('/api/users'),
        apiRequest<{ siteConfig: SiteConfig }>('/api/site-config'),
      ]);
      setUsers(uRes.users || []);
      setSiteConfig(cfgRes.siteConfig);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'خطا در بارگذاری اطلاعات مدیریت');
    }
  }

  useEffect(() => {
    if (!profile?.uid) return;
    loadAdminData();
  }, [profile?.uid]);

  function notify(msg: string) {
    setErrorBanner(null);
    setStatusBanner(msg);
    setTimeout(() => setStatusBanner(null), 4000);
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setErrorBanner(null);
    try {
      await apiRequest('/api/users', {
        method: 'POST',
        body: JSON.stringify(newUserForm),
      });
      setNewUserForm({
        phone: '',
        displayName: '',
        password: '',
        role: 'deputy',
        canEditSite: true,
        gradeLevel: 'all',
        subject: '',
      });
      notify('حساب کاربری جدید با موفقیت ساخته شد.');
      await Promise.all([loadAdminData(), onRefreshShell()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'خطا در ایجاد کاربر');
    }
  }

  function startEditUser(u: UserProfile) {
    setEditingUserUid(u.uid);
    setUserDraft({
      displayName: u.displayName,
      phone: u.phone || '',
      role: u.role,
      canEditSite: Boolean(u.canEditSite),
      gradeLevel: u.gradeLevel,
      status: u.status,
      newPassword: '',
    });
  }

  async function handleSaveUserEdit(uid: string) {
    setErrorBanner(null);
    try {
      await apiRequest(`/api/users/${uid}`, {
        method: 'PUT',
        body: JSON.stringify({
          displayName: userDraft.displayName,
          phone: userDraft.phone,
          role: userDraft.role,
          canEditSite: userDraft.canEditSite,
          gradeLevel: userDraft.gradeLevel,
          status: userDraft.status,
          ...(userDraft.newPassword.trim() ? { newPassword: userDraft.newPassword.trim() } : {}),
        }),
      });
      setEditingUserUid(null);
      notify('مشخصات و دسترسی کاربر با موفقیت به‌روزرسانی شد.');
      await Promise.all([loadAdminData(), onRefreshShell(), refreshProfile()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'خطا در ویرایش کاربر');
    }
  }

  async function handleToggleEditPermission(u: UserProfile) {
    setErrorBanner(null);
    try {
      await apiRequest(`/api/users/${u.uid}`, {
        method: 'PUT',
        body: JSON.stringify({ canEditSite: !u.canEditSite }),
      });
      notify(`دسترسی ویرایش سایت برای «${u.displayName}» تغییر یافت.`);
      await Promise.all([loadAdminData(), onRefreshShell()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'خطا در تغییر مجوز');
    }
  }

  async function handleDeleteUser(uid: string) {
    setErrorBanner(null);
    try {
      await apiRequest(`/api/users/${uid}`, { method: 'DELETE' });
      notify('حساب کاربری حذف شد.');
      await Promise.all([loadAdminData(), onRefreshShell()]);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'خطا در حذف کاربر');
    }
  }

  async function handleCreateClass(e: React.FormEvent) {
    e.preventDefault();
    setErrorBanner(null);
    try {
      await apiRequest('/api/classes', {
        method: 'POST',
        body: JSON.stringify({
          name: classForm.name.trim(),
          gradeLevel: classForm.gradeLevel,
          academicYear: classForm.academicYear,
          capacity: Number(classForm.capacity) || 30,
        }),
      });
      setClassForm((p) => ({ ...p, name: '' }));
      notify('کلاس جدید ایجاد شد.');
      await onRefreshShell();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'خطا در ایجاد کلاس');
    }
  }

  async function handleDeleteClass(id: string) {
    try {
      await apiRequest(`/api/classes/${id}`, { method: 'DELETE' });
      await onRefreshShell();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'خطا در حذف کلاس');
    }
  }

  async function handleSaveSiteConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!siteConfig) return;
    setErrorBanner(null);
    try {
      const res = await apiRequest<{ siteConfig: SiteConfig }>('/api/site-config', {
        method: 'PUT',
        body: JSON.stringify(siteConfig),
      });
      setSiteConfig(res.siteConfig);
      notify('تمامی بخش‌های سایت مدرسه با موفقیت ذخیره و منتشر شد.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'خطا در ذخیره تنظیمات سایت');
    }
  }

  function addStaffMember() {
    if (!siteConfig) return;
    const item: StaffMember = {
      id: `st_${Date.now()}`,
      name: '',
      roleTitle: 'معاون / دبیر',
      subject: '',
    };
    setSiteConfig({ ...siteConfig, staffList: [...(siteConfig.staffList || []), item] });
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white">
          پنل مدیران، معاونان، مجوزها و ویرایش کامل سایت
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
          افزودن چندین مدیر و معاون، اعطای اجازه ویرایش سایت به همکاران، مدیریت کلاس‌ها و ویرایش کل محتوای وب‌سایت
        </p>
      </div>

      {statusBanner && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs text-emerald-800 dark:text-emerald-200">
          {statusBanner}
        </div>
      )}
      {errorBanner && (
        <div className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-lg text-xs text-red-800 dark:text-red-200">
          {errorBanner}
        </div>
      )}

      {/* Add Multiple Admins / Deputies / Teachers / Students */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
        <h3 className="font-bold text-base flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-blue-800" />
          افزودن مدیر، معاون، معلم یا دانش‌آموز با شماره موبایل
        </h3>
        <form onSubmit={handleCreateUser} className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
          <input
            required
            dir="ltr"
            inputMode="tel"
            value={newUserForm.phone}
            onChange={(e) => setNewUserForm((p) => ({ ...p, phone: e.target.value }))}
            placeholder="09123456789"
            className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 font-mono-num text-left"
          />
          <input
            required
            value={newUserForm.displayName}
            onChange={(e) => setNewUserForm((p) => ({ ...p, displayName: e.target.value }))}
            placeholder="نام و نام خانوادگی"
            className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
          />
          <input
            required
            type="password"
            value={newUserForm.password}
            onChange={(e) => setNewUserForm((p) => ({ ...p, password: e.target.value }))}
            placeholder="رمز عبور (حداقل ۴ رقم)"
            className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
          />
          <select
            value={newUserForm.role}
            onChange={(e) => {
              const r = e.target.value as UserRole;
              setNewUserForm((p) => ({
                ...p,
                role: r,
                canEditSite: r === 'admin' || r === 'deputy',
              }));
            }}
            className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
          >
            {isMainAdmin && <option value="admin">مدیر مدرسه</option>}
            <option value="deputy">معاون مدرسه</option>
            <option value="teacher">معلم</option>
            <option value="student">دانش‌آموز</option>
            <option value="parent">ولی دانش‌آموز</option>
          </select>
          <select
            value={newUserForm.gradeLevel}
            onChange={(e) =>
              setNewUserForm((p) => ({ ...p, gradeLevel: e.target.value as '7' | '8' | '9' | 'all' }))
            }
            className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
          >
            <option value="all">همه پایه‌ها</option>
            <option value="7">پایه هفتم</option>
            <option value="8">پایه هشتم</option>
            <option value="9">پایه نهم</option>
          </select>
          <button
            type="submit"
            className="px-4 py-2 bg-blue-800 hover:bg-blue-900 text-white rounded-lg font-semibold flex items-center justify-center gap-1"
          >
            <Plus className="w-4 h-4" />
            <span>ساخت حساب</span>
          </button>

          <label className="sm:col-span-2 lg:col-span-6 flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={newUserForm.canEditSite}
              onChange={(e) => setNewUserForm((p) => ({ ...p, canEditSite: e.target.checked }))}
            />
            <span>اجازه ویرایش مستقیم سایت، برنامه کلاسی، جلسات و اطلاعیه‌ها به این کاربر داده شود</span>
          </label>
        </form>
      </div>

      {/* User & Permission Access Control Table & Mobile Cards */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-base flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-800" />
            فهرست مدیران، معاونان و کاربران ({toPersianDigits(users.length)})
          </h3>
          <Shield className="w-4 h-4 text-slate-400" />
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden space-y-3 text-xs">
          {users.map((u) => {
            const isEditing = editingUserUid === u.uid;
            const lockedAdmin = u.role === 'admin' && !isMainAdmin;

            if (isEditing) {
              return (
                <div
                  key={u.uid}
                  className="p-3.5 rounded-xl border border-blue-300 bg-blue-50/40 dark:bg-blue-950/20 space-y-2.5"
                >
                  <input
                    value={userDraft.displayName}
                    onChange={(e) => setUserDraft((p) => ({ ...p, displayName: e.target.value }))}
                    placeholder="نام و نام خانوادگی"
                    className="w-full px-2.5 py-2 border border-blue-300 rounded-lg bg-white dark:bg-slate-950 text-sm"
                  />
                  <input
                    dir="ltr"
                    inputMode="tel"
                    value={userDraft.phone}
                    onChange={(e) => setUserDraft((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="0912..."
                    className="w-full px-2.5 py-2 border border-blue-300 rounded-lg bg-white dark:bg-slate-950 font-mono-num text-left text-sm"
                  />
                  <input
                    type="password"
                    value={userDraft.newPassword}
                    onChange={(e) => setUserDraft((p) => ({ ...p, newPassword: e.target.value }))}
                    placeholder="رمز عبور جدید (اختیاری)"
                    className="w-full px-2.5 py-2 border border-blue-300 rounded-lg bg-white dark:bg-slate-950 text-sm"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      disabled={lockedAdmin}
                      value={userDraft.role}
                      onChange={(e) => setUserDraft((p) => ({ ...p, role: e.target.value as UserRole }))}
                      className="px-2.5 py-2 border border-blue-300 rounded-lg bg-white dark:bg-slate-950"
                    >
                      {isMainAdmin && <option value="admin">مدیر مدرسه</option>}
                      <option value="deputy">معاون مدرسه</option>
                      <option value="teacher">معلم</option>
                      <option value="student">دانش‌آموز</option>
                      <option value="parent">ولی دانش‌آموز</option>
                    </select>
                    <select
                      value={userDraft.gradeLevel}
                      onChange={(e) =>
                        setUserDraft((p) => ({ ...p, gradeLevel: e.target.value as '7' | '8' | '9' | 'all' }))
                      }
                      className="px-2.5 py-2 border border-blue-300 rounded-lg bg-white dark:bg-slate-950"
                    >
                      <option value="all">همه پایه‌ها</option>
                      <option value="7">هفتم</option>
                      <option value="8">هشتم</option>
                      <option value="9">نهم</option>
                    </select>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer py-1">
                    <input
                      type="checkbox"
                      disabled={userDraft.role === 'admin'}
                      checked={userDraft.role === 'admin' ? true : userDraft.canEditSite}
                      onChange={(e) => setUserDraft((p) => ({ ...p, canEditSite: e.target.checked }))}
                    />
                    <span>اجازه ویرایش مستقیم سایت</span>
                  </label>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleSaveUserEdit(u.uid)}
                      className="flex-1 py-2 bg-emerald-600 text-white rounded-lg font-semibold flex items-center justify-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>ذخیره تغییرات</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingUserUid(null)}
                      className="px-4 py-2 border border-slate-300 rounded-lg"
                    >
                      لغو
                    </button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={u.uid}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-sm text-slate-900 dark:text-white truncate">{u.displayName}</p>
                    <p className="font-mono-num text-slate-500 mt-0.5">
                      {u.phone ? toPersianDigits(u.phone) : u.email || '—'}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-semibold shrink-0">
                    {roleLabelFa(u.role)} · {gradeLabelFa(u.gradeLevel)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={u.role === 'admin' || lockedAdmin}
                    onClick={() => handleToggleEditPermission(u)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border ${
                      u.role === 'admin' || u.canEditSite
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                        : 'bg-slate-50 border-slate-300 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400'
                    }`}
                  >
                    {u.role === 'admin' || u.canEditSite ? 'دارای اجازه ویرایش سایت' : 'بدون اجازه ویرایش سایت'}
                  </button>

                  <div className="flex items-center gap-1.5">
                    {!lockedAdmin && (
                      <button
                        type="button"
                        onClick={() => startEditUser(u)}
                        className="px-2.5 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>ویرایش</span>
                      </button>
                    )}
                    {isMainAdmin && u.uid !== profile?.uid && (
                      <button
                        type="button"
                        onClick={() => handleDeleteUser(u.uid)}
                        title="حذف کاربر"
                        className="p-1.5 border border-red-200 text-red-600 rounded-lg hover:bg-red-50"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full min-w-[680px] text-xs text-right">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2.5 px-3">نام و نام خانوادگی</th>
                <th className="py-2.5 px-3">شماره موبایل / ایمیل</th>
                <th className="py-2.5 px-3">سمت / نقش</th>
                <th className="py-2.5 px-3">پایه</th>
                <th className="py-2.5 px-3">اجازه ویرایش سایت</th>
                <th className="py-2.5 px-3">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => {
                const isEditing = editingUserUid === u.uid;
                const lockedAdmin = u.role === 'admin' && !isMainAdmin;

                if (isEditing) {
                  return (
                    <tr key={u.uid} className="bg-blue-50/40 dark:bg-blue-950/20">
                      <td className="py-2 px-2">
                        <input
                          value={userDraft.displayName}
                          onChange={(e) => setUserDraft((p) => ({ ...p, displayName: e.target.value }))}
                          className="w-full px-2 py-1 border border-blue-300 rounded bg-white dark:bg-slate-950"
                        />
                      </td>
                      <td className="py-2 px-2 space-y-1">
                        <input
                          dir="ltr"
                          value={userDraft.phone}
                          onChange={(e) => setUserDraft((p) => ({ ...p, phone: e.target.value }))}
                          placeholder="0912..."
                          className="w-full px-2 py-1 border border-blue-300 rounded bg-white dark:bg-slate-950 font-mono-num text-left"
                        />
                        <input
                          type="password"
                          value={userDraft.newPassword}
                          onChange={(e) => setUserDraft((p) => ({ ...p, newPassword: e.target.value }))}
                          placeholder="رمز جدید (اختیاری)"
                          className="w-full px-2 py-1 border border-blue-300 rounded bg-white dark:bg-slate-950"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <select
                          disabled={lockedAdmin}
                          value={userDraft.role}
                          onChange={(e) => setUserDraft((p) => ({ ...p, role: e.target.value as UserRole }))}
                          className="px-2 py-1 border border-blue-300 rounded bg-white dark:bg-slate-950"
                        >
                          {isMainAdmin && <option value="admin">مدیر مدرسه</option>}
                          <option value="deputy">معاون مدرسه</option>
                          <option value="teacher">معلم</option>
                          <option value="student">دانش‌آموز</option>
                          <option value="parent">ولی دانش‌آموز</option>
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <select
                          value={userDraft.gradeLevel}
                          onChange={(e) =>
                            setUserDraft((p) => ({ ...p, gradeLevel: e.target.value as '7' | '8' | '9' | 'all' }))
                          }
                          className="px-2 py-1 border border-blue-300 rounded bg-white dark:bg-slate-950"
                        >
                          <option value="all">همه</option>
                          <option value="7">هفتم</option>
                          <option value="8">هشتم</option>
                          <option value="9">نهم</option>
                        </select>
                      </td>
                      <td className="py-2 px-2">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            disabled={userDraft.role === 'admin'}
                            checked={userDraft.role === 'admin' ? true : userDraft.canEditSite}
                            onChange={(e) => setUserDraft((p) => ({ ...p, canEditSite: e.target.checked }))}
                          />
                          <span>مجاز</span>
                        </label>
                      </td>
                      <td className="py-2 px-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleSaveUserEdit(u.uid)}
                            className="px-2.5 py-1 bg-emerald-600 text-white rounded flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>ذخیره</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingUserUid(null)}
                            className="px-2 py-1 border border-slate-300 rounded"
                          >
                            لغو
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr key={u.uid}>
                    <td className="py-2.5 px-3 font-semibold">{u.displayName}</td>
                    <td className="py-2.5 px-3 font-mono-num text-slate-600 dark:text-slate-400">
                      {u.phone ? toPersianDigits(u.phone) : u.email || '—'}
                    </td>
                    <td className="py-2.5 px-3 font-medium">{roleLabelFa(u.role)}</td>
                    <td className="py-2.5 px-3">{gradeLabelFa(u.gradeLevel)}</td>
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        disabled={u.role === 'admin' || lockedAdmin}
                        onClick={() => handleToggleEditPermission(u)}
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold border ${
                          u.role === 'admin' || u.canEditSite
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                            : 'bg-slate-50 border-slate-300 text-slate-600 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-400'
                        }`}
                      >
                        {u.role === 'admin' || u.canEditSite ? 'دارای اجازه ویرایش' : 'بدون اجازه ویرایش'}
                      </button>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5">
                        {!lockedAdmin && (
                          <button
                            type="button"
                            onClick={() => startEditUser(u)}
                            title="ویرایش نام، شماره، نقش یا رمز عبور"
                            className="p-1.5 border border-slate-200 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>ویرایش / رمز</span>
                            <KeyRound className="w-3 h-3 text-slate-400" />
                          </button>
                        )}
                        {isMainAdmin && u.uid !== profile?.uid && (
                          <button
                            type="button"
                            onClick={() => handleDeleteUser(u.uid)}
                            title="حذف کاربر"
                            className="p-1.5 border border-red-200 text-red-600 rounded hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Classes Manager */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-4">
        <h3 className="font-bold text-base">مدیریت پایه‌ها و کلاس‌ها</h3>
        <form onSubmit={handleCreateClass} className="grid sm:grid-cols-4 gap-3 text-xs">
          <input
            required
            value={classForm.name}
            onChange={(e) => setClassForm((p) => ({ ...p, name: e.target.value }))}
            placeholder="نام کلاس (مثلاً: نهم ۲)"
            className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
          />
          <select
            value={classForm.gradeLevel}
            onChange={(e) => setClassForm((p) => ({ ...p, gradeLevel: e.target.value as '7' | '8' | '9' }))}
            className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
          >
            <option value="7">پایه هفتم</option>
            <option value="8">پایه هشتم</option>
            <option value="9">پایه نهم</option>
          </select>
          <input
            type="number"
            min={5}
            max={60}
            value={classForm.capacity}
            onChange={(e) => setClassForm((p) => ({ ...p, capacity: Number(e.target.value) }))}
            className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 font-mono-num"
          />
          <button
            type="submit"
            className="px-4 py-2 bg-blue-800 text-white rounded-lg font-semibold flex items-center justify-center gap-1"
          >
            <Plus className="w-4 h-4" />
            <span>ایجاد کلاس</span>
          </button>
        </form>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {classes.map((c) => (
            <div
              key={c.id}
              className="p-3 border border-slate-200 dark:border-slate-800 rounded-lg flex items-center justify-between gap-2"
            >
              <div>
                <p className="font-bold text-sm">{c.name}</p>
                <p className="text-slate-500 mt-1">
                  {gradeLabelFa(c.gradeLevel)} · ظرفیت {toPersianDigits(c.capacity)} نفر
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteClass(c.id)}
                className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                title="حذف کلاس"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Full Website Content CMS Editor */}
      {siteConfig && (
        <form
          onSubmit={handleSaveSiteConfig}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-6 space-y-5 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <h3 className="font-bold text-base flex items-center gap-2">
              <Globe className="w-4 h-4 text-blue-800" />
              ویرایش کامل محتوای صفحه اول و بخش‌های وب‌سایت
            </h3>
            <button
              type="submit"
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              <span>ذخیره تغییرات سایت</span>
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">نام مدرسه</label>
              <input
                value={siteConfig.schoolName}
                onChange={(e) => setSiteConfig({ ...siteConfig, schoolName: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">زیرعنوان بالای تیتر</label>
              <input
                value={siteConfig.heroKicker}
                onChange={(e) => setSiteConfig({ ...siteConfig, heroKicker: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">تیتر اصلی صفحه اول</label>
              <input
                value={siteConfig.heroTitle}
                onChange={(e) => setSiteConfig({ ...siteConfig, heroTitle: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">توضیحات صفحه اول</label>
              <textarea
                rows={2}
                value={siteConfig.heroSubtitle}
                onChange={(e) => setSiteConfig({ ...siteConfig, heroSubtitle: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">متن درباره مدرسه</label>
              <textarea
                rows={3}
                value={siteConfig.aboutBody}
                onChange={(e) => setSiteConfig({ ...siteConfig, aboutBody: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">شماره تماس مدرسه</label>
              <input
                value={siteConfig.contactPhone}
                onChange={(e) => setSiteConfig({ ...siteConfig, contactPhone: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 dark:text-slate-400 mb-1">نشانی مدرسه</label>
              <input
                value={siteConfig.contactAddress}
                onChange={(e) => setSiteConfig({ ...siteConfig, contactAddress: e.target.value })}
                className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <span className="font-bold text-sm">کادر مدیریت، معاونت و دبیران نمایش‌داده‌شده در سایت</span>
              <button
                type="button"
                onClick={addStaffMember}
                className="px-3 py-1.5 bg-slate-100 dark:bg-slate-800 rounded-lg font-semibold flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>افزودن عضو کادر</span>
              </button>
            </div>
            <div className="space-y-2">
              {(siteConfig.staffList || []).map((st) => (
                <div key={st.id} className="grid sm:grid-cols-4 gap-2 items-center">
                  <input
                    value={st.name}
                    onChange={(e) =>
                      setSiteConfig({
                        ...siteConfig,
                        staffList: siteConfig.staffList.map((x) =>
                          x.id === st.id ? { ...x, name: e.target.value } : x
                        ),
                      })
                    }
                    placeholder="نام و نام خانوادگی"
                    className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                  <input
                    value={st.roleTitle}
                    onChange={(e) =>
                      setSiteConfig({
                        ...siteConfig,
                        staffList: siteConfig.staffList.map((x) =>
                          x.id === st.id ? { ...x, roleTitle: e.target.value } : x
                        ),
                      })
                    }
                    placeholder="سمت (مدیر / معاون / دبیر)"
                    className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                  <input
                    value={st.subject}
                    onChange={(e) =>
                      setSiteConfig({
                        ...siteConfig,
                        staffList: siteConfig.staffList.map((x) =>
                          x.id === st.id ? { ...x, subject: e.target.value } : x
                        ),
                      })
                    }
                    placeholder="درس یا توضیح"
                    className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setSiteConfig({
                        ...siteConfig,
                        staffList: siteConfig.staffList.filter((x) => x.id !== st.id),
                      })
                    }
                    className="px-3 py-1.5 border border-red-200 text-red-600 rounded hover:bg-red-50 flex items-center justify-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
