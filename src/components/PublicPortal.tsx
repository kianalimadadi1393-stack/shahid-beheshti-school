import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Edit3,
  GraduationCap,
  Layers,
  LogIn,
  MonitorPlay,
  Phone,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Announcement, CalendarEvent, SiteConfig, StaffMember } from '../types';
import { apiRequest } from '../utils/api';
import { getTodayJalaliParts, roleLabelFa, toPersianDigits } from '../utils/jalali';

type PublicSection = 'home' | 'about' | 'curriculum' | 'announcements' | 'guide' | 'contact';
type AuthModalTab = 'login' | 'register' | 'claim';

interface PublicPortalProps {
  onEnterWorkspace: () => void;
}

const DEFAULT_SITE_CONFIG: SiteConfig = {
  schoolName: 'مدرسه هوشمند شهید بهشتی گرمسار',
  heroKicker: 'دوره اول متوسطه · شهرستان گرمسار',
  heroTitle: 'مدرسه آنلاین و سامانه جامع آموزش هوشمند شهید بهشتی گرمسار',
  heroSubtitle:
    'محیط یکپارچه تدریس زنده، کلاس آنلاین صوتی و تصویری با تخته هوشمند هم‌زمان، برگزاری آزمون‌های تستی و تشریحی، برنامه کلاسی و کارنامه تحصیلی برای پایه‌های هفتم، هشتم و نهم.',
  aboutTitle: 'درباره دبیرستان دوره اول متوسطه شهید بهشتی گرمسار',
  aboutBody:
    'دبیرستان شهید بهشتی دوره اول متوسطه گرمسار با هدف ارتقای کیفیت آموزش حضوری و مجازی، سامانه یکپارچه مدرسه هوشمند را راه‌اندازی کرده است.',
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
  staffList: [],
};

export function PublicPortal({ onEnterWorkspace }: PublicPortalProps) {
  const {
    profile,
    canEditSite,
    needsAdminClaim,
    authLoading,
    authError,
    clearAuthError,
    claimAdmin,
    loginWithPhone,
    registerWithPhone,
    signInWithGoogle,
  } = useAuth();

  const [section, setSection] = useState<PublicSection>('home');
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [editMode, setEditMode] = useState(false);
  const [draftConfig, setDraftConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [savingSite, setSavingSite] = useState(false);
  const [siteSavedMsg, setSiteSavedMsg] = useState<string | null>(null);

  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [contactSubmitted, setContactSubmitted] = useState(false);
  const [contactForm, setContactForm] = useState({ name: '', phone: '', message: '' });

  // Auth modal state
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authTab, setAuthTab] = useState<AuthModalTab>(needsAdminClaim ? 'claim' : 'login');
  const [phoneInput, setPhoneInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [regRole, setRegRole] = useState<'student' | 'parent'>('student');
  const [regGrade, setRegGrade] = useState<'7' | '8' | '9'>('7');

  const today = getTodayJalaliParts();

  useEffect(() => {
    if (needsAdminClaim) {
      setAuthTab('claim');
    } else if (authTab === 'claim') {
      setAuthTab('login');
    }
  }, [needsAdminClaim]);

  useEffect(() => {
    let active = true;
    async function loadPublicContent() {
      try {
        const [cfgRes, annRes, calRes] = await Promise.all([
          apiRequest<{ siteConfig: SiteConfig }>('/api/site-config'),
          apiRequest<{ announcements: Announcement[] }>('/api/announcements'),
          apiRequest<{ events: CalendarEvent[] }>('/api/calendar'),
        ]);
        if (!active) return;
        if (cfgRes.siteConfig) {
          setSiteConfig(cfgRes.siteConfig);
          setDraftConfig(cfgRes.siteConfig);
        }
        setAnnouncements(
          (annRes.announcements || []).filter((a) => a.isPublished && a.audience === 'all')
        );
        setEvents(calRes.events || []);
      } catch {
        // Keep safe defaults
      }
    }
    loadPublicContent();
    return () => {
      active = false;
    };
  }, []);

  const handlePrimaryAuthOrEnter = () => {
    if (profile) {
      onEnterWorkspace();
    } else {
      clearAuthError();
      setAuthTab(needsAdminClaim ? 'claim' : 'login');
      setAuthModalOpen(true);
    }
  };

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      if (authTab === 'claim') {
        await claimAdmin({
          phone: phoneInput,
          displayName: nameInput,
          password: passwordInput,
        });
      } else if (authTab === 'register') {
        await registerWithPhone({
          phone: phoneInput,
          displayName: nameInput,
          password: passwordInput,
          role: regRole,
          gradeLevel: regGrade,
        });
      } else {
        await loginWithPhone({
          phone: phoneInput,
          displayName: nameInput.trim() || undefined,
          password: passwordInput,
        });
      }
      setAuthModalOpen(false);
      onEnterWorkspace();
    } catch {
      // Error surfaced in authError
    }
  }

  async function handleSaveSiteConfig() {
    setSavingSite(true);
    setSiteSavedMsg(null);
    try {
      const res = await apiRequest<{ siteConfig: SiteConfig }>('/api/site-config', {
        method: 'PUT',
        body: JSON.stringify(draftConfig),
      });
      setSiteConfig(res.siteConfig);
      setDraftConfig(res.siteConfig);
      setEditMode(false);
      setSiteSavedMsg('تغییرات محتوای سایت با موفقیت ذخیره و منتشر شد.');
      setTimeout(() => setSiteSavedMsg(null), 4000);
    } catch (err) {
      setSiteSavedMsg(err instanceof Error ? err.message : 'خطا در ذخیره محتوای سایت');
    } finally {
      setSavingSite(false);
    }
  }

  function addStaffRow() {
    const newRow: StaffMember = {
      id: `st_${Date.now()}`,
      name: '',
      roleTitle: 'معاون / دبیر',
      subject: '',
    };
    setDraftConfig((p) => ({ ...p, staffList: [...(p.staffList || []), newRow] }));
  }

  function updateStaffRow(id: string, field: keyof StaffMember, value: string) {
    setDraftConfig((p) => ({
      ...p,
      staffList: (p.staffList || []).map((st) => (st.id === id ? { ...st, [field]: value } : st)),
    }));
  }

  function removeStaffRow(id: string) {
    setDraftConfig((p) => ({
      ...p,
      staffList: (p.staffList || []).filter((st) => st.id !== id),
    }));
  }

  const activeConfig = editMode ? draftConfig : siteConfig;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-8">
          <button
            type="button"
            onClick={() => setSection('home')}
            className="text-sm sm:text-base md:text-lg font-extrabold tracking-tight text-slate-900 truncate max-w-[175px] sm:max-w-none shrink-0 hover:text-blue-800 transition-colors"
          >
            {activeConfig.schoolName}
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            {(
              [
                ['about', 'درباره مدرسه و کادر'],
                ['curriculum', 'برنامه آموزشی'],
                ['announcements', 'اطلاعیه‌ها'],
                ['guide', 'راهنمای سامانه'],
                ['contact', 'ارتباط با ما'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSection(key)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  section === key
                    ? 'border-blue-800 text-slate-900'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="shrink-0 flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrimaryAuthOrEnter}
              disabled={authLoading}
              className="px-3 py-2 text-xs sm:px-4 sm:py-2 sm:text-sm font-semibold bg-blue-800 text-white rounded-lg hover:bg-blue-900 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 sm:gap-2 disabled:opacity-60"
            >
              <LogIn className="w-4 h-4" />
              <span>
                {profile
                  ? 'ورود به پنل'
                  : needsAdminClaim
                  ? 'راه‌اندازی مدیر'
                  : 'ورود / ثبت‌نام'}
              </span>
            </button>
          </div>
        </div>

        {/* Mobile Sub-nav */}
        <div className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium text-slate-600">
          {(
            [
              ['home', 'صفحه اصلی'],
              ['about', 'درباره مدرسه'],
              ['curriculum', 'برنامه آموزشی'],
              ['announcements', 'اطلاعیه‌ها'],
              ['guide', 'راهنما'],
              ['contact', 'تماس'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setSection(key)}
              className={`whitespace-nowrap shrink-0 py-1 ${
                section === key ? 'text-blue-800 font-bold' : ''
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {/* Inline Site Editor Toolbar for Admin / Deputy / Permitted Users */}
      {profile && canEditSite && (
        <div className="bg-slate-900 text-white border-b border-slate-800 px-3 sm:px-6 py-2.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 text-xs">
            <div className="flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                شما با دسترسی <strong>{roleLabelFa(profile.role)}</strong> و مجوز ویرایش مستقیم سایت وارد شده‌اید.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              {!editMode ? (
                <button
                  type="button"
                  onClick={() => {
                    setDraftConfig(siteConfig);
                    setEditMode(true);
                  }}
                  className="px-3.5 py-1.5 bg-blue-700 hover:bg-blue-600 text-white font-semibold rounded-lg flex items-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>ویرایش مستقیم محتوای همین صفحه</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={savingSite}
                    onClick={handleSaveSiteConfig}
                    className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg flex items-center gap-1.5 disabled:opacity-60"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingSite ? 'در حال ذخیره...' : 'ذخیره تغییرات سایت'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftConfig(siteConfig);
                      setEditMode(false);
                    }}
                    className="px-3 py-1.5 border border-slate-600 text-slate-200 rounded-lg hover:bg-slate-800"
                  >
                    انصراف
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onEnterWorkspace}
                className="px-3 py-1.5 border border-slate-600 text-slate-200 rounded-lg hover:bg-slate-800"
              >
                پنل مدیریت و برنامه کلاسی
              </button>
            </div>
          </div>
        </div>
      )}

      {siteSavedMsg && (
        <div className="bg-emerald-50 border-b border-emerald-200 px-6 py-2.5 text-xs text-emerald-800 text-center font-medium">
          {siteSavedMsg}
        </div>
      )}

      <main className="flex-1">
        {section === 'home' && (
          <>
            {/* Hero Section */}
            <section className="bg-white border-b border-slate-200">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 lg:py-16 grid lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
                  <div className="space-y-4">
                    {editMode ? (
                      <div className="space-y-3 bg-blue-50/60 border border-blue-200 rounded-xl p-4">
                        <label className="block text-xs font-bold text-blue-900">نام مدرسه در بالای سایت</label>
                        <input
                          value={draftConfig.schoolName}
                          onChange={(e) => setDraftConfig((p) => ({ ...p, schoolName: e.target.value }))}
                          className="w-full px-3 py-2 text-sm border border-blue-300 rounded-lg bg-white"
                        />
                        <label className="block text-xs font-bold text-blue-900">زیرعنوان بالای تیتر</label>
                        <input
                          value={draftConfig.heroKicker}
                          onChange={(e) => setDraftConfig((p) => ({ ...p, heroKicker: e.target.value }))}
                          className="w-full px-3 py-1.5 text-xs border border-blue-300 rounded-lg bg-white"
                        />
                        <label className="block text-xs font-bold text-blue-900">تیتر اصلی صفحه</label>
                        <input
                          value={draftConfig.heroTitle}
                          onChange={(e) => setDraftConfig((p) => ({ ...p, heroTitle: e.target.value }))}
                          className="w-full px-3 py-2 text-base font-bold border border-blue-300 rounded-lg bg-white"
                        />
                        <label className="block text-xs font-bold text-blue-900">توضیحات معرفی</label>
                        <textarea
                          rows={3}
                          value={draftConfig.heroSubtitle}
                          onChange={(e) => setDraftConfig((p) => ({ ...p, heroSubtitle: e.target.value }))}
                          className="w-full px-3 py-2 text-sm border border-blue-300 rounded-lg bg-white"
                        />
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span>{activeConfig.heroKicker}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {today.weekday} {today.formatted}
                          </span>
                        </div>

                        <h1
                          className="text-3xl lg:text-5xl font-extrabold text-slate-900 leading-tight"
                          style={{ textWrap: 'balance' }}
                        >
                          {activeConfig.heroTitle}
                        </h1>

                        <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
                          {activeConfig.heroSubtitle}
                        </p>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={handlePrimaryAuthOrEnter}
                      className="w-full sm:w-auto justify-center px-5 py-3 bg-blue-800 text-white text-sm sm:text-base font-semibold rounded-lg hover:bg-blue-900 transition-colors flex items-center gap-2 whitespace-nowrap shrink-0"
                    >
                      <Video className="w-4 h-4" />
                      <span>
                        {profile
                          ? 'ورود به کلاس آنلاین و داشبورد'
                          : needsAdminClaim
                          ? 'راه‌اندازی مدیر و ورود به سامانه'
                          : 'ورود آسان با شماره موبایل'}
                      </span>
                      <ArrowLeft className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setSection('guide')}
                      className="w-full sm:w-auto justify-center px-5 py-3 border border-slate-300 text-slate-700 text-sm sm:text-base font-medium rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      راهنمای اتصال و کلاس آنلاین
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <div className="h-full min-h-[280px] lg:min-h-[380px] rounded-xl overflow-hidden border border-slate-200 bg-slate-900 relative">
                    <img
                      src="/src/assets/images/hero_beheshti_school_1796890157086.jpg"
                      alt="ساختمان و محوطه مدرسه شهید بهشتی گرمسار"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
                    <div className="absolute bottom-4 right-4 left-4 text-white flex items-end justify-between gap-4">
                      <div>
                        <p className="text-sm font-semibold">پایه‌های هفتم، هشتم و نهم</p>
                        <p className="text-xs text-slate-200 mt-0.5">
                          ورود سریع با شماره موبایل و نام و نام خانوادگی · کلاس آنلاین زنده
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Quick Capabilities Strip */}
            <section className="max-w-7xl mx-auto px-6 py-12">
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
                  <MonitorPlay className="w-6 h-6 text-blue-800" />
                  <h3 className="text-base font-bold text-slate-900">کلاس آنلاین زنده</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    ارتباط صوتی و تصویری WebRTC، اشتراک‌گذاری صفحه، درخواست صحبت و تطبیق کیفیت با اینترنت ایران.
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
                  <Layers className="w-6 h-6 text-blue-800" />
                  <h3 className="text-base font-bold text-slate-900">تخته هوشمند هم‌زمان</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    قلم دیجیتال، رسم اشکال هندسی، افزودن متن، چندصفحه‌ای، خروجی تصویر و همگام‌سازی لحظه‌ای.
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
                  <CheckCircle2 className="w-6 h-6 text-blue-800" />
                  <h3 className="text-base font-bold text-slate-900">برنامه کلاسی و آزمون</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    ویرایش کامل برنامه هفتگی، آزمون‌های تستی و تشریحی با تصحیح خودکار و صدور کارنامه.
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
                  <ShieldCheck className="w-6 h-6 text-blue-800" />
                  <h3 className="text-base font-bold text-slate-900">مدیریت چندمدیر و معاون</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    تعریف چندین مدیر و معاون و اعطای دسترسی ویرایش مستقیم سایت و برنامه کلاسی به افراد مجاز.
                  </p>
                </div>
              </div>
            </section>

            {/* Gallery & Facilities */}
            <section className="max-w-7xl mx-auto px-6 py-8">
              <div className="flex items-end justify-between mb-6">
                <div>
                  <h2 className="text-2xl font-bold text-slate-900">فضاهای آموزشی و هوشمند</h2>
                  <p className="text-sm text-slate-600 mt-1">
                    امکانات یادگیری حضوری و مجازی {activeConfig.schoolName}
                  </p>
                </div>
              </div>
              <div className="grid md:grid-cols-3 gap-6">
                {[
                  {
                    img: '/src/assets/images/classroom_smart_board_1796890155814.jpg',
                    alt: 'کلاس‌های مجهز به تخته هوشمند',
                    titleKey: 'gallery1Title' as const,
                    descKey: 'gallery1Desc' as const,
                  },
                  {
                    img: '/src/assets/images/science_lab_beheshti_1796890156697.jpg',
                    alt: 'آزمایشگاه علوم و فناوری',
                    titleKey: 'gallery2Title' as const,
                    descKey: 'gallery2Desc' as const,
                  },
                  {
                    img: '/src/assets/images/library_study_hall_1796890156836.jpg',
                    alt: 'کتابخانه و مخزن دیجیتال جزوات',
                    titleKey: 'gallery3Title' as const,
                    descKey: 'gallery3Desc' as const,
                  },
                ].map((card) => (
                  <article key={card.titleKey} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="aspect-[4/3] bg-slate-100">
                      <img
                        src={card.img}
                        alt={card.alt}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-5 space-y-2">
                      {editMode ? (
                        <>
                          <input
                            value={draftConfig[card.titleKey]}
                            onChange={(e) =>
                              setDraftConfig((p) => ({ ...p, [card.titleKey]: e.target.value }))
                            }
                            className="w-full px-2.5 py-1.5 text-sm font-bold border border-blue-300 rounded-lg"
                          />
                          <textarea
                            rows={2}
                            value={draftConfig[card.descKey]}
                            onChange={(e) =>
                              setDraftConfig((p) => ({ ...p, [card.descKey]: e.target.value }))
                            }
                            className="w-full px-2.5 py-1.5 text-xs border border-blue-300 rounded-lg"
                          />
                        </>
                      ) : (
                        <>
                          <h3 className="font-bold text-slate-900">{activeConfig[card.titleKey]}</h3>
                          <p className="text-sm text-slate-600 leading-relaxed">
                            {activeConfig[card.descKey]}
                          </p>
                        </>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>

            {/* Announcements & Calendar Preview */}
            <section className="max-w-7xl mx-auto px-6 py-10 grid lg:grid-cols-12 gap-8">
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <h2 className="text-xl font-bold text-slate-900">اطلاعیه‌ها و اخبار مدرسه</h2>
                  <button
                    type="button"
                    onClick={() => setSection('announcements')}
                    className="text-sm font-medium text-blue-800 hover:underline whitespace-nowrap shrink-0"
                  >
                    مشاهده همه
                  </button>
                </div>

                {announcements.length === 0 ? (
                  <div className="py-8 text-center text-sm text-slate-500">
                    هنوز اطلاعیه عمومی منتشر نشده است.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {announcements.slice(0, 4).map((item) => (
                      <div key={item.id} className="py-4 first:pt-0 last:pb-0">
                        <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                          <span>{item.category}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{toPersianDigits(item.jalaliDate)}</span>
                        </div>
                        <h3 className="font-bold text-slate-900 text-base">{item.title}</h3>
                        <p className="text-sm text-slate-600 mt-1 line-clamp-2">{item.body}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <h2 className="text-xl font-bold text-slate-900">تقویم رویدادها و امتحانات</h2>
                  <Calendar className="w-5 h-5 text-slate-400" />
                </div>

                {events.length === 0 ? (
                  <div className="py-8 text-center text-sm text-slate-500">
                    رویدادی در تقویم عمومی ثبت نشده است.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {events.slice(0, 5).map((ev) => (
                      <div key={ev.id} className="py-3 flex items-start justify-between gap-4">
                        <div>
                          <p className="font-semibold text-sm text-slate-900">{ev.title}</p>
                          <p className="text-xs text-slate-500 mt-0.5">{ev.type}</p>
                        </div>
                        <div className="text-left shrink-0 text-xs font-mono-num text-blue-800">
                          <div>{toPersianDigits(ev.jalaliDate)}</div>
                          <div className="text-slate-500">{toPersianDigits(ev.timeLabel)}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </>
        )}

        {section === 'about' && (
          <section className="max-w-5xl mx-auto px-6 py-12 space-y-8">
            <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-5">
              {editMode ? (
                <div className="space-y-3">
                  <label className="block text-xs font-bold text-blue-900">عنوان معرفی مدرسه</label>
                  <input
                    value={draftConfig.aboutTitle}
                    onChange={(e) => setDraftConfig((p) => ({ ...p, aboutTitle: e.target.value }))}
                    className="w-full px-3 py-2 text-xl font-bold border border-blue-300 rounded-lg"
                  />
                  <label className="block text-xs font-bold text-blue-900">متن معرفی</label>
                  <textarea
                    rows={4}
                    value={draftConfig.aboutBody}
                    onChange={(e) => setDraftConfig((p) => ({ ...p, aboutBody: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-blue-300 rounded-lg"
                  />
                </div>
              ) : (
                <>
                  <h1 className="text-3xl font-extrabold text-slate-900">{activeConfig.aboutTitle}</h1>
                  <p className="text-slate-600 leading-loose">{activeConfig.aboutBody}</p>
                </>
              )}

              <div className="grid sm:grid-cols-3 gap-6 pt-4 border-t border-slate-100">
                <div>
                  <h3 className="font-bold text-slate-900 flex items-center gap-2">
                    <GraduationCap className="w-5 h-5 text-blue-800" />
                    پایه هفتم
                  </h3>
                  {editMode ? (
                    <textarea
                      rows={2}
                      value={draftConfig.grade7Desc}
                      onChange={(e) => setDraftConfig((p) => ({ ...p, grade7Desc: e.target.value }))}
                      className="w-full mt-2 px-2.5 py-1.5 text-xs border border-blue-300 rounded-lg"
                    />
                  ) : (
                    <p className="text-sm text-slate-600 mt-1">{activeConfig.grade7Desc}</p>
                  )}
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 flex items-center gap-2">
                    <BookOpen className="w-5 h-5 text-blue-800" />
                    پایه هشتم
                  </h3>
                  {editMode ? (
                    <textarea
                      rows={2}
                      value={draftConfig.grade8Desc}
                      onChange={(e) => setDraftConfig((p) => ({ ...p, grade8Desc: e.target.value }))}
                      className="w-full mt-2 px-2.5 py-1.5 text-xs border border-blue-300 rounded-lg"
                    />
                  ) : (
                    <p className="text-sm text-slate-600 mt-1">{activeConfig.grade8Desc}</p>
                  )}
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 flex items-center gap-2">
                    <Users className="w-5 h-5 text-blue-800" />
                    پایه نهم
                  </h3>
                  {editMode ? (
                    <textarea
                      rows={2}
                      value={draftConfig.grade9Desc}
                      onChange={(e) => setDraftConfig((p) => ({ ...p, grade9Desc: e.target.value }))}
                      className="w-full mt-2 px-2.5 py-1.5 text-xs border border-blue-300 rounded-lg"
                    />
                  ) : (
                    <p className="text-sm text-slate-600 mt-1">{activeConfig.grade9Desc}</p>
                  )}
                </div>
              </div>

              {/* Staff List Editable Section */}
              <div className="pt-6 border-t border-slate-100 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-lg text-slate-900">کادر مدیریت، معاونت و دبیران</h2>
                  {editMode && (
                    <button
                      type="button"
                      onClick={addStaffRow}
                      className="px-3 py-1.5 text-xs bg-blue-800 text-white rounded-lg flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>افزودن عضو کادر</span>
                    </button>
                  )}
                </div>
                <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4">
                  {(activeConfig.staffList || []).map((st) => (
                    <div key={st.id} className="p-4 border border-slate-200 rounded-xl bg-slate-50 space-y-2">
                      {editMode ? (
                        <>
                          <input
                            value={st.name}
                            onChange={(e) => updateStaffRow(st.id, 'name', e.target.value)}
                            placeholder="نام و نام خانوادگی"
                            className="w-full px-2.5 py-1.5 text-xs border border-blue-300 rounded bg-white"
                          />
                          <input
                            value={st.roleTitle}
                            onChange={(e) => updateStaffRow(st.id, 'roleTitle', e.target.value)}
                            placeholder="سمت (مدیر / معاون / دبیر)"
                            className="w-full px-2.5 py-1.5 text-xs border border-blue-300 rounded bg-white"
                          />
                          <div className="flex items-center gap-2">
                            <input
                              value={st.subject}
                              onChange={(e) => updateStaffRow(st.id, 'subject', e.target.value)}
                              placeholder="توضیح یا درس تخصصی"
                              className="flex-1 px-2.5 py-1.5 text-xs border border-blue-300 rounded bg-white"
                            />
                            <button
                              type="button"
                              onClick={() => removeStaffRow(st.id)}
                              className="p-1.5 text-red-600 hover:bg-red-50 rounded"
                              title="حذف"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <p className="font-bold text-sm text-slate-900">{st.name || 'کادر مدرسه'}</p>
                          <p className="text-xs font-semibold text-blue-800">{st.roleTitle}</p>
                          <p className="text-xs text-slate-500">{st.subject}</p>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        {section === 'curriculum' && (
          <section className="max-w-5xl mx-auto px-6 py-12 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-extrabold text-slate-900">ساختار دروس و برنامه آموزشی</h1>
                  <p className="text-sm text-slate-600 mt-1">
                    مدیر، معاونان و معلمان می‌توانند برنامه هفتگی دقیق هر کلاس را از بخش «برنامه هفتگی» ویرایش و منتشر کنند.
                  </p>
                </div>
                {profile && (
                  <button
                    type="button"
                    onClick={onEnterWorkspace}
                    className="px-4 py-2 bg-blue-800 text-white text-xs font-semibold rounded-lg"
                  >
                    مشاهده و ویرایش برنامه کلاسی در پنل
                  </button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-3 px-4 font-semibold">عنوان درس</th>
                      <th className="py-3 px-4 font-semibold">پایه‌های تحت پوشش</th>
                      <th className="py-3 px-4 font-semibold">نوع آموزش</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[
                      ['ریاضی', 'هفتم، هشتم، نهم', 'کلاس آنلاین + تخته هوشمند + آزمون'],
                      ['علوم تجربی', 'هفتم، هشتم، نهم', 'تدریس زنده + آزمایشگاه + جزوه'],
                      ['ادبیات فارسی و نگارش', 'هفتم، هشتم، نهم', 'تدریس زنده + تکلیف تشریحی'],
                      ['زبان انگلیسی', 'هفتم، هشتم، نهم', 'مکالمه صوتی آنلاین + آزمون'],
                      ['عربی و قرآن', 'هفتم، هشتم، نهم', 'تدریس زنده + تمرین تعاملی'],
                      ['مطالعات اجتماعی و تفکر', 'هفتم، هشتم، نهم', 'ارائه اسلاید + پروژه'],
                    ].map(([title, grades, mode]) => (
                      <tr key={title} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-semibold text-slate-900">{title}</td>
                        <td className="py-3 px-4 text-slate-600">{grades}</td>
                        <td className="py-3 px-4 text-slate-600">{mode}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {section === 'announcements' && (
          <section className="max-w-5xl mx-auto px-6 py-12 space-y-6">
            <h1 className="text-2xl font-extrabold text-slate-900">آرشیو اخبار و اطلاعیه‌ها</h1>
            {announcements.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-slate-500 text-sm">
                اطلاعیه عمومی فعالی ثبت نشده است.
              </div>
            ) : (
              <div className="space-y-4">
                {announcements.map((item) => (
                  <article key={item.id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span>{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{toPersianDigits(item.jalaliDate)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.authorName}</span>
                    </div>
                    <h2 className="text-lg font-bold text-slate-900">{item.title}</h2>
                    <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">{item.body}</p>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {section === 'guide' && (
          <section className="max-w-5xl mx-auto px-6 py-12 space-y-6">
            <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-6">
              <h1 className="text-2xl font-extrabold text-slate-900">
                راهنمای ورود با شماره موبایل و کلاس آنلاین
              </h1>
              <div className="grid md:grid-cols-2 gap-6 text-sm text-slate-700 leading-relaxed">
                <div className="space-y-2">
                  <h3 className="font-bold text-slate-900">۱. ورود آسان با شماره موبایل و نام</h3>
                  <p>
                    روی «ورود با شماره موبایل» کلیک کنید و با شماره ۱۱ رقمی (مثلاً ۰۹۱۲۳۴۵۶۷۸۹)، نام و نام خانوادگی و رمز عبور وارد شوید. بدون نیاز به فیلترشکن یا ایمیل!
                  </p>
                </div>
                <div className="space-y-2">
                  <h3 className="font-bold text-slate-900">۲. چند مدیر، معاون و مجوز ویرایش</h3>
                  <p>
                    مدیر مدرسه می‌تواند چندین مدیر و معاون تعریف کند و برای هر همکار تیک «اجازه ویرایش سایت» را فعال سازد تا محتوای سایت و برنامه کلاسی را ویرایش کنند.
                  </p>
                </div>
                <div className="space-y-2">
                  <h3 className="font-bold text-slate-900">۳. ورود به کلاس آنلاین و اجازه صحبت</h3>
                  <p>
                    در پنل کاربری وارد بخش «کلاس‌های آنلاین» شوید. دانش‌آموزان می‌توانند «درخواست صحبت» ارسال کنند تا پس از تأیید معلم، میکروفون آن‌ها فعال شود.
                  </p>
                </div>
                <div className="space-y-2">
                  <h3 className="font-bold text-slate-900">۴. سازگاری با اینترنت ایران</h3>
                  <p>
                    کیفیت تصویر داخل کلاس روی «۲۴۰p کم‌مصرف» یا «فقط صوتی» قابل تنظیم است و با قطع موقت اینترنت، سامانه به‌صورت خودکار متصل می‌شود.
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}

        {section === 'contact' && (
          <section className="max-w-4xl mx-auto px-6 py-12">
            <div className="bg-white border border-slate-200 rounded-xl p-8 grid md:grid-cols-2 gap-8">
              <div className="space-y-4">
                <h1 className="text-2xl font-extrabold text-slate-900">ارتباط با مدرسه</h1>
                {editMode ? (
                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="block font-bold text-blue-900 mb-1">شماره تماس مدرسه</label>
                      <input
                        value={draftConfig.contactPhone}
                        onChange={(e) => setDraftConfig((p) => ({ ...p, contactPhone: e.target.value }))}
                        className="w-full px-3 py-2 border border-blue-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-blue-900 mb-1">نشانی مدرسه</label>
                      <input
                        value={draftConfig.contactAddress}
                        onChange={(e) => setDraftConfig((p) => ({ ...p, contactAddress: e.target.value }))}
                        className="w-full px-3 py-2 border border-blue-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-blue-900 mb-1">ساعات پاسخگویی</label>
                      <input
                        value={draftConfig.contactHours}
                        onChange={(e) => setDraftConfig((p) => ({ ...p, contactHours: e.target.value }))}
                        className="w-full px-3 py-2 border border-blue-300 rounded-lg"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3 text-sm text-slate-700 pt-2">
                    <div className="flex items-center gap-2">
                      <Phone className="w-4 h-4 text-blue-800 shrink-0" />
                      <span className="font-mono-num">{activeConfig.contactPhone}</span>
                    </div>
                    <p className="text-slate-600">{activeConfig.contactAddress}</p>
                    <p className="text-xs text-slate-500">{activeConfig.contactHours}</p>
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setContactSubmitted(true);
                }}
                className="space-y-4"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">نام و نام خانوادگی</label>
                  <input
                    required
                    value={contactForm.name}
                    onChange={(e) => setContactForm((p) => ({ ...p, name: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    placeholder="مثلاً: علی محمدی"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">شماره تماس</label>
                  <input
                    required
                    value={contactForm.phone}
                    onChange={(e) => setContactForm((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-num"
                    placeholder="09120000000"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">متن پیام</label>
                  <textarea
                    required
                    rows={3}
                    value={contactForm.message}
                    onChange={(e) => setContactForm((p) => ({ ...p, message: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    placeholder="پیام یا پرسش خود را بنویسید..."
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2.5 bg-blue-800 text-white text-sm font-semibold rounded-lg hover:bg-blue-900"
                >
                  ارسال پیام
                </button>
                {contactSubmitted && (
                  <p className="text-xs text-emerald-700 font-medium">
                    پیام شما ثبت شد. برای پیگیری مستمر، از پنل کاربری اقدام کنید.
                  </p>
                )}
              </form>
            </div>
          </section>
        )}
      </main>

      <footer className="bg-slate-900 text-slate-300 border-t border-slate-800 mt-auto">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <p>© ۱۴۰۴-۱۴۰۵ {activeConfig.schoolName}</p>
          <div className="flex items-center gap-6">
            <button type="button" onClick={() => setSection('guide')} className="hover:text-white">
              راهنمای سامانه
            </button>
            <button type="button" onClick={() => setSection('announcements')} className="hover:text-white">
              اطلاعیه‌ها
            </button>
            <button type="button" onClick={() => setSection('contact')} className="hover:text-white">
              تماس با مدرسه
            </button>
          </div>
        </div>
      </footer>

      {/* Easy Phone + Full Name Login / Registration / First-Run Admin Claim Modal */}
      {authModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full max-h-[92dvh] overflow-y-auto p-4 sm:p-6 space-y-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">
                  {authTab === 'claim'
                    ? 'راه‌اندازی مدیر اصلی مدرسه'
                    : authTab === 'register'
                    ? 'ثبت‌نام سریع با شماره موبایل'
                    : 'ورود آسان به سامانه مدرسه'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  بدون نیاز به ایمیل — با شماره موبایل و نام و نام خانوادگی
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!needsAdminClaim && (
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    clearAuthError();
                    setAuthTab('login');
                  }}
                  className={`py-2 rounded-md ${
                    authTab === 'login' ? 'bg-white text-blue-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  ورود به حساب
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearAuthError();
                    setAuthTab('register');
                  }}
                  className={`py-2 rounded-md ${
                    authTab === 'register' ? 'bg-white text-blue-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  ثبت‌نام جدید
                </button>
              </div>
            )}

            {needsAdminClaim && (
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900 leading-relaxed">
                اولین مدیر اصلی مدرسه هستید؟ با وارد کردن شماره موبایل، نام و نام خانوادگی و یک رمز عبور دلخواه، پنل مدیریت و ویرایش کل سایت را فعال کنید.
              </div>
            )}

            {authError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800">
                {authError}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3.5 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  شماره موبایل (۱۱ رقم)
                </label>
                <input
                  required
                  dir="ltr"
                  inputMode="tel"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="09123456789"
                  className="w-full px-3 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg font-mono-num text-left focus:outline-none focus:ring-2 focus:ring-blue-800"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  نام و نام خانوادگی {authTab === 'login' ? '(در صورت تغییر یا ورود مدیر)' : ''}
                </label>
                <input
                  required={authTab !== 'login'}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="مثلاً: کیان علی‌مددی"
                  className="w-full px-3 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  رمز عبور (حداقل ۴ کاراکتر)
                </label>
                <input
                  required
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="رمز عبور خود را وارد کنید"
                  className="w-full px-3 py-2.5 text-base sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-800"
                />
              </div>

              {authTab === 'register' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">نوع حساب</label>
                    <select
                      value={regRole}
                      onChange={(e) => setRegRole(e.target.value as 'student' | 'parent')}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="student">دانش‌آموز</option>
                      <option value="parent">ولی دانش‌آموز</option>
                    </select>
                  </div>
                  {regRole === 'student' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">پایه تحصیلی</label>
                      <select
                        value={regGrade}
                        onChange={(e) => setRegGrade(e.target.value as '7' | '8' | '9')}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="7">پایه هفتم</option>
                        <option value="8">پایه هشتم</option>
                        <option value="9">پایه نهم</option>
                      </select>
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-2.5 bg-blue-800 hover:bg-blue-900 text-white font-semibold rounded-lg flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <Check className="w-4 h-4" />
                <span>
                  {authLoading
                    ? 'لطفاً صبر کنید...'
                    : authTab === 'claim'
                    ? 'ثبت مدیر اصلی و ورود به سامانه'
                    : authTab === 'register'
                    ? 'ساخت حساب و ورود'
                    : 'ورود به سامانه'}
                </span>
              </button>
            </form>

            <div className="pt-3 border-t border-slate-100 text-center">
              <button
                type="button"
                disabled={authLoading}
                onClick={async () => {
                  const user = await signInWithGoogle();
                  if (user) {
                    setAuthModalOpen(false);
                    onEnterWorkspace();
                  }
                }}
                className="text-xs text-slate-500 hover:text-blue-800 underline"
              >
                ورود با حساب گوگل (اختیاری)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
