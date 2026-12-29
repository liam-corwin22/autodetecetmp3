import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  LayoutDashboard,
  FileText,
  Sliders,
  Megaphone,
  BookOpen,
  Shield,
  LogOut,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Loader2,
  ArrowLeft,
  Save,
  Lock,
  Check,
  Pencil,
} from 'lucide-react';
import type {
  AdminAuthStatus,
  AdminCmsData,
  CmsAd,
  CmsAdPlacement,
  CmsAdStyle,
  CmsArticle,
  CmsFeatureFlags,
  CmsPage,
  CmsSiteMeta,
} from '../types';
import { formatBytes } from '../lib/format';
import { readJsonResponse } from '../lib/http';
import { slugifyText } from '../lib/content';
import { AdCard } from './AdSlot';
import { RichContent } from './RichContent';

interface AdminViewProps {
  token: string | null;
  onTokenChange: (token: string | null) => void;
  onCmsUpdated: () => Promise<void>;
  onBackToApp: () => void;
  onToast: (text: string, tone?: 'info' | 'error') => void;
}

type AdminTab = 'overview' | 'pages' | 'features' | 'ads' | 'articles' | 'security';

const ADMIN_TABS: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'pages', label: 'Pages', icon: FileText },
  { id: 'features', label: 'Features', icon: Sliders },
  { id: 'ads', label: 'Ads', icon: Megaphone },
  { id: 'articles', label: 'Articles', icon: BookOpen },
  { id: 'security', label: 'Security', icon: Shield },
];

const PLACEMENT_OPTIONS: Array<{ value: CmsAdPlacement; label: string }> = [
  { value: 'home_top', label: 'Home — Below Search Deck' },
  { value: 'home_mid', label: 'Home — Bottom of Search View' },
  { value: 'articles_top', label: 'Articles — Top Banner' },
  { value: 'footer_banner', label: 'Site-wide — Above Footer' },
];

const STYLE_OPTIONS: Array<{ value: CmsAdStyle; label: string }> = [
  { value: 'card', label: 'Standard Card' },
  { value: 'subtle', label: 'Subtle Surface' },
  { value: 'accent', label: 'Highlighted Accent' },
];

const FEATURE_ITEMS: Array<{ key: keyof CmsFeatureFlags; title: string; description: string }> = [
  {
    key: 'batchSearch',
    title: 'Multi-Line Search',
    description: 'Show the Single / Multi-Line switch in the hero search deck.',
  },
  {
    key: 'localConverter',
    title: 'Local File Converter',
    description: 'Show the Convert File tab and upload-to-MP3 converter.',
  },
  {
    key: 'zipDownloads',
    title: 'ZIP Archive Downloads',
    description: 'Enable Download All ZIP and Download Selected ZIP in Library and Queue.',
  },
  {
    key: 'localPlayer',
    title: 'Play Local File Button',
    description: 'Allow visitors to pick a local audio or video file for instant playback.',
  },
  {
    key: 'articlesSection',
    title: 'Articles & Guides Section',
    description: 'Show the Articles tab in the top navigation and publish articles publicly.',
  },
  {
    key: 'adsEnabled',
    title: 'Display Ads Master Switch',
    description: 'Show or hide all enabled sponsored banner placements across the site.',
  },
  {
    key: 'showAnnouncement',
    title: 'Top Announcement Banner',
    description: 'Display your custom announcement message beneath the header bar.',
  },
];

const inputClass =
  'w-full h-10 px-3 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-[#F1F3F6] placeholder-slate-400 dark:placeholder-[#6B7485] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316] transition-colors';

const textareaClass =
  'w-full px-3 py-2.5 rounded-lg bg-[#F7F8FA] dark:bg-[#0C0F14] border border-slate-200 dark:border-white/[0.1] text-sm text-slate-900 dark:text-[#F1F3F6] placeholder-slate-400 dark:placeholder-[#6B7485] focus:outline-none focus:border-[#C2410C] dark:focus:border-[#F97316] leading-relaxed transition-colors resize-y';

const labelClass = 'block text-xs font-medium text-slate-700 dark:text-[#CBD5E1] mb-1.5';

function placementLabel(val: CmsAdPlacement): string {
  return PLACEMENT_OPTIONS.find((p) => p.value === val)?.label || val;
}

export function AdminView({ token, onTokenChange, onCmsUpdated, onBackToApp, onToast }: AdminViewProps) {
  const [authStatus, setAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [cms, setCms] = useState<AdminCmsData | null>(null);
  const [loadingCms, setLoadingCms] = useState(false);
  const [saving, setSaving] = useState(false);

  // Pages editor state
  const [selectedPageId, setSelectedPageId] = useState<string>('about');
  const [creatingPage, setCreatingPage] = useState(false);
  const [pagePreview, setPagePreview] = useState(false);
  const [pageDraft, setPageDraft] = useState({
    id: '',
    label: '',
    title: '',
    summary: '',
    body: '',
    showInFooter: true,
    isBuiltIn: false,
  });

  // Features & siteMeta state
  const [featuresDraft, setFeaturesDraft] = useState<CmsFeatureFlags | null>(null);
  const [metaDraft, setMetaDraft] = useState<CmsSiteMeta | null>(null);

  // Ads editor state
  const [editingAdId, setEditingAdId] = useState<string | 'new' | null>(null);
  const [adDraft, setAdDraft] = useState({
    title: '',
    description: '',
    ctaText: 'Learn more',
    targetUrl: '',
    imageUrl: '',
    label: 'Sponsored',
    placement: 'home_top' as CmsAdPlacement,
    style: 'card' as CmsAdStyle,
    enabled: true,
  });

  // Articles editor state
  const [editingArticleId, setEditingArticleId] = useState<string | 'new' | null>(null);
  const [articlePreview, setArticlePreview] = useState(false);
  const [articleDraft, setArticleDraft] = useState({
    title: '',
    slug: '',
    category: 'Audio Guides',
    excerpt: '',
    body: '',
    coverImageUrl: '',
    author: 'Editorial Team',
    readTime: '3 min read',
    published: true,
    featured: false,
  });

  // Change password state
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmNewPw, setConfirmNewPw] = useState('');

  const authHeaders = useCallback(
    (overrideToken?: string): HeadersInit => {
      const active = overrideToken ?? token;
      return active
        ? { 'Content-Type': 'application/json', Authorization: `Bearer ${active}` }
        : { 'Content-Type': 'application/json' };
    },
    [token]
  );

  const syncDraftsFromCms = useCallback(
    (data: AdminCmsData, keepSelectedPage = true) => {
      setCms(data);
      setFeaturesDraft({ ...data.features });
      setMetaDraft({ ...data.siteMeta });
      if (!creatingPage) {
        const match = keepSelectedPage
          ? data.pages.find((p) => p.id === selectedPageId) || data.pages[0]
          : data.pages[0];
        if (match) {
          setSelectedPageId(match.id);
          setPageDraft({
            id: match.id,
            label: match.label,
            title: match.title,
            summary: match.summary,
            body: match.body,
            showInFooter: match.showInFooter,
            isBuiltIn: Boolean(match.isBuiltIn),
          });
        }
      }
    },
    [creatingPage, selectedPageId]
  );

  const loadAdminCms = useCallback(
    async (activeToken: string) => {
      setLoadingCms(true);
      try {
        const res = await fetch('/api/admin/cms', {
          headers: { Authorization: `Bearer ${activeToken}` },
        });
        if (res.status === 401) {
          onTokenChange(null);
          setCms(null);
          setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : prev));
          return;
        }
        const data = await readJsonResponse<AdminCmsData>(res, 'Could not load admin data.');
        syncDraftsFromCms(data);
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Failed to load admin data.', 'error');
      } finally {
        setLoadingCms(false);
      }
    },
    [onTokenChange, onToast, syncDraftsFromCms]
  );

  const checkAuthStatus = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch('/api/admin/auth/status', { headers });
      const status = await readJsonResponse<AdminAuthStatus>(res, 'Could not check admin status.');
      setAuthStatus(status);
      if (status.authenticated && token) {
        await loadAdminCms(token);
      } else if (!status.authenticated && token) {
        onTokenChange(null);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not connect to admin API.');
    } finally {
      setAuthLoading(false);
    }
  }, [token, loadAdminCms, onTokenChange]);

  useEffect(() => {
    void checkAuthStatus();
    // Only re-run when component mounts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!authStatus) return;
    setAuthError(null);

    if (authStatus.mode === 'setup') {
      if (passwordInput.length < 8) {
        setAuthError('Choose a password with at least 8 characters.');
        return;
      }
      if (passwordInput !== confirmPasswordInput) {
        setAuthError('Passwords do not match.');
        return;
      }
    } else if (!passwordInput) {
      setAuthError('Enter your admin password.');
      return;
    }

    setAuthSubmitting(true);
    try {
      const endpoint = authStatus.mode === 'setup' ? '/api/admin/auth/setup' : '/api/admin/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });
      const data = await readJsonResponse<{ token: string; mode: 'env' | 'local' }>(
        res,
        authStatus.mode === 'setup' ? 'Could not create admin password.' : 'Sign-in failed.'
      );
      setPasswordInput('');
      setConfirmPasswordInput('');
      onTokenChange(data.token);
      setAuthStatus({ configured: true, mode: data.mode, authenticated: true });
      await loadAdminCms(data.token);
      onToast(authStatus.mode === 'setup' ? 'Admin password created and signed in.' : 'Signed in to Admin.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      try {
        await fetch('/api/admin/auth/logout', { method: 'POST', headers: authHeaders() });
      } catch {
        // Ignore network errors on logout
      }
    }
    onTokenChange(null);
    setCms(null);
    setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : prev));
    onToast('Signed out of Admin.');
  };

  const apiMutate = async (url: string, method: 'POST' | 'PUT' | 'DELETE', payload?: unknown, successMsg?: string) => {
    if (!token) return false;
    setSaving(true);
    try {
      const res = await fetch(url, {
        method,
        headers: authHeaders(),
        body: payload !== undefined ? JSON.stringify(payload) : undefined,
      });
      if (res.status === 401) {
        onTokenChange(null);
        setAuthStatus((prev) => (prev ? { ...prev, authenticated: false } : prev));
        onToast('Your admin session expired. Please sign in again.', 'error');
        return false;
      }
      const data = await readJsonResponse<AdminCmsData>(res, 'Could not save changes.');
      setCms(data);
      setFeaturesDraft({ ...data.features });
      setMetaDraft({ ...data.siteMeta });
      await onCmsUpdated();
      if (successMsg) onToast(successMsg);
      return data;
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save changes.', 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };

  /* ---- Pages handlers ---- */
  const selectPage = (page: CmsPage) => {
    setCreatingPage(false);
    setPagePreview(false);
    setSelectedPageId(page.id);
    setPageDraft({
      id: page.id,
      label: page.label,
      title: page.title,
      summary: page.summary,
      body: page.body,
      showInFooter: page.showInFooter,
      isBuiltIn: Boolean(page.isBuiltIn),
    });
  };

  const startNewPage = () => {
    setCreatingPage(true);
    setPagePreview(false);
    setPageDraft({
      id: '',
      label: '',
      title: '',
      summary: '',
      body: '## Overview\nWrite plain-text content here.\n\n- Add bullet points with a leading dash',
      showInFooter: true,
      isBuiltIn: false,
    });
  };

  const handleSavePage = async (e: FormEvent) => {
    e.preventDefault();
    if (creatingPage) {
      const slug = slugifyText(pageDraft.id || pageDraft.label);
      const data = await apiMutate(
        '/api/admin/pages',
        'POST',
        {
          id: slug,
          label: pageDraft.label.trim(),
          title: pageDraft.title.trim() || pageDraft.label.trim(),
          summary: pageDraft.summary.trim(),
          body: pageDraft.body,
          showInFooter: pageDraft.showInFooter,
        },
        'Page created.'
      );
      if (data) {
        setCreatingPage(false);
        const created = data.pages.find((p) => p.id === slug);
        if (created) selectPage(created);
      }
    } else {
      const data = await apiMutate(
        `/api/admin/pages/${encodeURIComponent(selectedPageId)}`,
        'PUT',
        {
          label: pageDraft.label.trim(),
          title: pageDraft.title.trim(),
          summary: pageDraft.summary.trim(),
          body: pageDraft.body,
          showInFooter: pageDraft.showInFooter,
        },
        'Page updated.'
      );
      if (data) {
        const updated = data.pages.find((p) => p.id === selectedPageId);
        if (updated) selectPage(updated);
      }
    }
  };

  const handleDeletePage = async (pageId: string) => {
    const data = await apiMutate(`/api/admin/pages/${encodeURIComponent(pageId)}`, 'DELETE', undefined, 'Page deleted.');
    if (data && data.pages.length > 0) {
      selectPage(data.pages[0]);
    }
  };

  /* ---- Features & Site Meta handlers ---- */
  const handleSaveFeatures = async () => {
    if (!featuresDraft || !metaDraft) return;
    const fRes = await apiMutate('/api/admin/features', 'PUT', featuresDraft);
    if (!fRes) return;
    await apiMutate('/api/admin/site-meta', 'PUT', metaDraft, 'Features and site settings saved.');
  };

  const handleToggleFeatureImmediate = async (key: keyof CmsFeatureFlags) => {
    if (!featuresDraft) return;
    const next = { ...featuresDraft, [key]: !featuresDraft[key] };
    setFeaturesDraft(next);
    await apiMutate('/api/admin/features', 'PUT', next, 'Feature setting updated.');
  };

  /* ---- Ads handlers ---- */
  const startNewAd = () => {
    setEditingAdId('new');
    setAdDraft({
      title: '',
      description: '',
      ctaText: 'Learn more',
      targetUrl: '',
      imageUrl: '',
      label: 'Sponsored',
      placement: 'home_top',
      style: 'card',
      enabled: true,
    });
  };

  const startEditAd = (ad: CmsAd) => {
    setEditingAdId(ad.id);
    setAdDraft({
      title: ad.title,
      description: ad.description,
      ctaText: ad.ctaText,
      targetUrl: ad.targetUrl,
      imageUrl: ad.imageUrl,
      label: ad.label,
      placement: ad.placement,
      style: ad.style,
      enabled: ad.enabled,
    });
  };

  const handleSaveAd = async (e: FormEvent) => {
    e.preventDefault();
    if (!adDraft.title.trim()) {
      onToast('Enter a title for the ad unit.', 'error');
      return;
    }
    const ok =
      editingAdId === 'new'
        ? await apiMutate('/api/admin/ads', 'POST', adDraft, 'Ad unit created.')
        : await apiMutate(`/api/admin/ads/${encodeURIComponent(String(editingAdId))}`, 'PUT', adDraft, 'Ad unit updated.');
    if (ok) setEditingAdId(null);
  };

  const handleToggleAdEnabled = async (ad: CmsAd) => {
    await apiMutate(`/api/admin/ads/${encodeURIComponent(ad.id)}`, 'PUT', { enabled: !ad.enabled }, ad.enabled ? 'Ad paused.' : 'Ad enabled.');
  };

  const handleDeleteAd = async (adId: string) => {
    const ok = await apiMutate(`/api/admin/ads/${encodeURIComponent(adId)}`, 'DELETE', undefined, 'Ad deleted.');
    if (ok && editingAdId === adId) setEditingAdId(null);
  };

  /* ---- Articles handlers ---- */
  const startNewArticle = () => {
    setEditingArticleId('new');
    setArticlePreview(false);
    setArticleDraft({
      title: '',
      slug: '',
      category: 'Audio Guides',
      excerpt: '',
      body: '## Introduction\nWrite your article in plain text.\n\n## Key Takeaways\n- First point\n- Second point',
      coverImageUrl: '',
      author: 'Editorial Team',
      readTime: '3 min read',
      published: true,
      featured: false,
    });
  };

  const startEditArticle = (article: CmsArticle) => {
    setEditingArticleId(article.id);
    setArticlePreview(false);
    setArticleDraft({
      title: article.title,
      slug: article.slug,
      category: article.category,
      excerpt: article.excerpt,
      body: article.body,
      coverImageUrl: article.coverImageUrl,
      author: article.author,
      readTime: article.readTime,
      published: article.published,
      featured: article.featured,
    });
  };

  const handleSaveArticle = async (e: FormEvent) => {
    e.preventDefault();
    if (!articleDraft.title.trim()) {
      onToast('Enter a title for the article.', 'error');
      return;
    }
    const ok =
      editingArticleId === 'new'
        ? await apiMutate('/api/admin/articles', 'POST', articleDraft, 'Article created.')
        : await apiMutate(
            `/api/admin/articles/${encodeURIComponent(String(editingArticleId))}`,
            'PUT',
            articleDraft,
            'Article updated.'
          );
    if (ok) setEditingArticleId(null);
  };

  const handleToggleArticlePublished = async (article: CmsArticle) => {
    await apiMutate(
      `/api/admin/articles/${encodeURIComponent(article.id)}`,
      'PUT',
      { published: !article.published },
      article.published ? 'Moved to drafts.' : 'Article published.'
    );
  };

  const handleDeleteArticle = async (articleId: string) => {
    const ok = await apiMutate(`/api/admin/articles/${encodeURIComponent(articleId)}`, 'DELETE', undefined, 'Article deleted.');
    if (ok && editingArticleId === articleId) setEditingArticleId(null);
  };

  /* ---- Change Password ---- */
  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPw.length < 8) {
      onToast('New password must be at least 8 characters.', 'error');
      return;
    }
    if (newPw !== confirmNewPw) {
      onToast('New passwords do not match.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/admin/auth/password', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ currentPassword: currentPw, newPassword: newPw }),
      });
      await readJsonResponse<{ ok: boolean }>(res, 'Could not update password.');
      setCurrentPw('');
      setNewPw('');
      setConfirmNewPw('');
      onToast('Admin password updated.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not update password.', 'error');
    } finally {
      setSaving(false);
    }
  };

  /* ==================== Auth Screens ==================== */

  if (authLoading) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 flex flex-col items-center gap-3 text-slate-500 dark:text-[#98A2B3]">
        <Loader2 className="w-6 h-6 animate-spin text-[#C2410C] dark:text-[#F97316]" />
        <span className="text-sm">Loading admin console...</span>
      </div>
    );
  }

  if (!token || !authStatus?.authenticated) {
    const isSetup = authStatus?.mode === 'setup';
    return (
      <div className="max-w-md mx-auto px-4 py-14 sm:py-20 space-y-6">
        <button
          type="button"
          onClick={onBackToApp}
          className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to app</span>
        </button>

        <div className="rounded-2xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-white/[0.06] text-[#C2410C] dark:text-[#FB923C] flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-[#F1F3F6]">
              {isSetup ? 'Set Up Admin Access' : 'Admin Sign In'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-[#98A2B3] leading-relaxed">
              {isSetup
                ? 'Create the administrator password for managing pages, features, ads, and articles. This password is stored hashed on the server and can only be claimed once.'
                : 'Enter your administrator password to manage website pages, features, ads, and articles.'}
            </p>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label htmlFor="admin-password" className={labelClass}>
                {isSetup ? 'Create Admin Password' : 'Admin Password'}
              </label>
              <input
                id="admin-password"
                type="password"
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder={isSetup ? 'At least 8 characters' : 'Enter password'}
                className={inputClass}
              />
            </div>

            {isSetup && (
              <div>
                <label htmlFor="admin-password-confirm" className={labelClass}>
                  Confirm Password
                </label>
                <input
                  id="admin-password-confirm"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPasswordInput}
                  onChange={(e) => setConfirmPasswordInput(e.target.value)}
                  placeholder="Re-enter password"
                  className={inputClass}
                />
              </div>
            )}

            {authError && (
              <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 dark:bg-red-500/10 dark:border-red-500/25 dark:text-red-200">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full h-10 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {authSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{isSetup ? 'Create Password & Enter Admin' : 'Sign In'}</span>
            </button>
          </form>

          {isSetup && (
            <p className="text-xs text-slate-500 dark:text-[#6B7485] leading-relaxed">
              For production deployments, you can also set the <code className="font-mono-tabular">ADMIN_PASSWORD</code> environment variable, which always overrides this saved password.
            </p>
          )}
        </div>
      </div>
    );
  }

  /* ==================== Authenticated Admin Console ==================== */

  return (
    <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 items-start">
        {/* Sidebar navigation */}
        <aside className="w-full lg:w-[230px] shrink-0 space-y-4 lg:sticky lg:top-6">
          <div className="flex items-center justify-between lg:block space-y-0 lg:space-y-1">
            <div>
              <button
                type="button"
                onClick={onBackToApp}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-[#98A2B3] dark:hover:text-white transition-colors cursor-pointer mb-2"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to site</span>
              </button>
              <h1 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-[#F1F3F6]">
                Admin Console
              </h1>
            </div>

            <button
              type="button"
              onClick={() => void handleLogout()}
              className="lg:hidden inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] dark:text-[#CBD5E1] text-xs font-medium cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>

          <nav
            aria-label="Admin sections"
            className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0"
          >
            {ADMIN_TABS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex items-center gap-2.5 h-9 px-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer text-left ${
                    active
                      ? 'bg-white text-slate-900 border border-slate-200 dark:bg-white/[0.1] dark:border-white/[0.1] dark:text-white'
                      : 'text-slate-600 border border-transparent hover:text-slate-900 hover:bg-slate-100 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#C2410C] dark:text-[#F97316]' : ''}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="hidden lg:inline-flex items-center gap-2 w-full h-9 px-3 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </aside>

        {/* Main Content Viewport */}
        <div className="flex-1 min-w-0 w-full space-y-6">
          {loadingCms || !cms ? (
            <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] p-12 flex items-center justify-center gap-3 text-slate-500 dark:text-[#98A2B3]">
              <Loader2 className="w-5 h-5 animate-spin text-[#C2410C] dark:text-[#F97316]" />
              <span className="text-sm">Loading website settings...</span>
            </div>
          ) : (
            <>
              {/* ===== OVERVIEW TAB ===== */}
              {tab === 'overview' && (
                <div className="space-y-6">
                  <div className="border-b border-slate-200 dark:border-white/[0.07] pb-4">
                    <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-[#F1F3F6]">
                      Site Overview
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-[#98A2B3] mt-1">
                      Manage pages, features, sponsored banners, and published articles in one place.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                    {[
                      { label: 'Managed Pages', value: String(cms.stats.pagesCount), sub: 'Footer & info pages' },
                      {
                        label: 'Published Articles',
                        value: String(cms.stats.publishedArticlesCount),
                        sub: `${cms.stats.draftArticlesCount} drafts`,
                      },
                      {
                        label: 'Active Ads',
                        value: String(cms.stats.activeAdsCount),
                        sub: `${cms.stats.totalAdsCount} total placements`,
                      },
                      {
                        label: 'Enabled Features',
                        value: `${cms.stats.enabledFeaturesCount}/${cms.stats.totalFeaturesCount}`,
                        sub: 'Live site switches',
                      },
                      {
                        label: 'Saved MP3 Tracks',
                        value: String(cms.stats.libraryTracksCount),
                        sub: formatBytes(cms.stats.libraryBytes),
                      },
                      {
                        label: 'Admin Auth',
                        value: cms.authMode === 'env' ? 'Env Secret' : 'Password',
                        sub: 'Session in memory',
                      },
                    ].map((stat) => (
                      <div
                        key={stat.label}
                        className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] p-5 space-y-1"
                      >
                        <div className="text-xs text-slate-500 dark:text-[#98A2B3]">{stat.label}</div>
                        <div className="font-display text-2xl font-semibold text-slate-900 dark:text-[#F1F3F6] font-mono-tabular">
                          {stat.value}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-[#6B7485] font-mono-tabular">{stat.sub}</div>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] p-5 space-y-4">
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F1F3F6]">
                      Quick Actions
                    </h3>
                    <div className="flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setTab('articles');
                          startNewArticle();
                        }}
                        className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>New Article</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTab('ads');
                          startNewAd();
                        }}
                        className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] dark:text-[#F1F3F6] text-xs font-medium transition-colors cursor-pointer"
                      >
                        <Megaphone className="w-3.5 h-3.5" />
                        <span>Create Ad Banner</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTab('pages')}
                        className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] dark:text-[#F1F3F6] text-xs font-medium transition-colors cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Edit Legal Pages</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setTab('features')}
                        className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] dark:text-[#F1F3F6] text-xs font-medium transition-colors cursor-pointer"
                      >
                        <Sliders className="w-3.5 h-3.5" />
                        <span>Manage Features</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ===== PAGES TAB ===== */}
              {tab === 'pages' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/[0.07] pb-4">
                    <div>
                      <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-[#F1F3F6]">
                        Pages
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-[#98A2B3] mt-0.5">
                        Edit legal and informational pages or add custom pages to the footer.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={startNewPage}
                      className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Page</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-[240px_1fr] gap-5 items-start">
                    <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden">
                      {cms.pages.map((p) => {
                        const active = !creatingPage && selectedPageId === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => selectPage(p)}
                            className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                              active
                                ? 'bg-orange-50/70 dark:bg-[#F97316]/[0.1]'
                                : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                            }`}
                          >
                            <div className="text-sm font-medium text-slate-900 dark:text-[#F1F3F6] truncate">
                              {p.label}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-[#6B7485] flex items-center gap-1.5 mt-0.5">
                              <span>{p.isBuiltIn ? 'Built-in' : 'Custom'}</span>
                              {!p.showInFooter && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>Hidden</span>
                                </>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <form
                      onSubmit={handleSavePage}
                      className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-white/[0.06]">
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F1F3F6]">
                          {creatingPage ? 'Create Custom Page' : `Edit: ${pageDraft.label}`}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setPagePreview((v) => !v)}
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/[0.07] dark:hover:bg-white/[0.12] dark:text-[#CBD5E1] text-xs font-medium cursor-pointer"
                        >
                          {pagePreview ? <Pencil className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          <span>{pagePreview ? 'Edit Text' : 'Preview'}</span>
                        </button>
                      </div>

                      {pagePreview ? (
                        <div className="space-y-4 py-2">
                          <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-[#F1F3F6]">
                            {pageDraft.title || 'Untitled Page'}
                          </h1>
                          {pageDraft.summary && (
                            <p className="text-sm text-slate-600 dark:text-[#98A2B3] max-w-[70ch]">
                              {pageDraft.summary}
                            </p>
                          )}
                          <RichContent body={pageDraft.body} />
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label htmlFor="page-label" className={labelClass}>Footer Link Label</label>
                              <input
                                id="page-label"
                                type="text"
                                required
                                value={pageDraft.label}
                                onChange={(e) => setPageDraft((d) => ({ ...d, label: e.target.value }))}
                                placeholder="e.g. FAQ"
                                className={inputClass}
                              />
                            </div>
                            <div>
                              <label htmlFor="page-slug" className={labelClass}>Page Slug</label>
                              <input
                                id="page-slug"
                                type="text"
                                disabled={!creatingPage}
                                value={creatingPage ? pageDraft.id : selectedPageId}
                                onChange={(e) => setPageDraft((d) => ({ ...d, id: e.target.value }))}
                                placeholder="auto-from-label"
                                className={`${inputClass} font-mono-tabular disabled:opacity-60`}
                              />
                            </div>
                          </div>

                          <div>
                            <label htmlFor="page-title" className={labelClass}>Page Title</label>
                            <input
                              id="page-title"
                              type="text"
                              required
                              value={pageDraft.title}
                              onChange={(e) => setPageDraft((d) => ({ ...d, title: e.target.value }))}
                              className={inputClass}
                            />
                          </div>

                          <div>
                            <label htmlFor="page-summary" className={labelClass}>Short Summary</label>
                            <input
                              id="page-summary"
                              type="text"
                              value={pageDraft.summary}
                              onChange={(e) => setPageDraft((d) => ({ ...d, summary: e.target.value }))}
                              placeholder="Shown beneath the page title"
                              className={inputClass}
                            />
                          </div>

                          <div>
                            <label htmlFor="page-body" className={labelClass}>
                              Page Content <span className="font-normal text-slate-500 dark:text-[#6B7485]">(use ## for headings, - for bullets)</span>
                            </label>
                            <textarea
                              id="page-body"
                              rows={14}
                              value={pageDraft.body}
                              onChange={(e) => setPageDraft((d) => ({ ...d, body: e.target.value }))}
                              className={`${textareaClass} font-mono-tabular text-xs sm:text-sm`}
                            />
                          </div>

                          <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 dark:text-[#CBD5E1] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={pageDraft.showInFooter}
                              onChange={(e) => setPageDraft((d) => ({ ...d, showInFooter: e.target.checked }))}
                              className="w-4 h-4 rounded accent-[#C2410C] dark:accent-[#F97316]"
                            />
                            <span>Show link in site footer</span>
                          </label>
                        </>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                        <div>
                          {!creatingPage && !pageDraft.isBuiltIn && (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleDeletePage(selectedPageId)}
                              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete Page</span>
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          {creatingPage && (
                            <button
                              type="button"
                              onClick={() => {
                                setCreatingPage(false);
                                const first = cms.pages[0];
                                if (first) selectPage(first);
                              }}
                              className="h-9 px-4 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-[#98A2B3] dark:hover:bg-white/[0.06] cursor-pointer"
                            >
                              Cancel
                            </button>
                          )}
                          <button
                            type="submit"
                            disabled={saving}
                            className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold disabled:opacity-60 cursor-pointer"
                          >
                            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                            <span>{creatingPage ? 'Create Page' : 'Save Page'}</span>
                          </button>
                        </div>
                      </div>
                    </form>
                  </div>
                </div>
              )}

              {/* ===== FEATURES & SITE SETTINGS TAB ===== */}
              {tab === 'features' && featuresDraft && metaDraft && (
                <div className="space-y-6">
                  <div className="border-b border-slate-200 dark:border-white/[0.07] pb-4">
                    <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-[#F1F3F6]">
                      Features &amp; Site Settings
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-[#98A2B3] mt-0.5">
                      Turn website features on or off instantly and customize homepage text.
                    </p>
                  </div>

                  <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden">
                    {FEATURE_ITEMS.map((item) => {
                      const enabled = featuresDraft[item.key];
                      return (
                        <div
                          key={item.key}
                          className="flex items-center justify-between gap-4 px-5 py-4"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 dark:text-[#F1F3F6]">
                              {item.title}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-[#98A2B3] mt-0.5">
                              {item.description}
                            </p>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={enabled}
                            aria-label={item.title}
                            disabled={saving}
                            onClick={() => void handleToggleFeatureImmediate(item.key)}
                            className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer disabled:opacity-60 ${
                              enabled ? 'bg-[#C2410C] dark:bg-[#F97316]' : 'bg-slate-300 dark:bg-white/[0.15]'
                            }`}
                          >
                            <span
                              className={`block w-4.5 h-4.5 rounded-full bg-white shadow-xs transition-transform duration-150 ${
                                enabled ? 'translate-x-5.5' : 'translate-x-1'
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-4">
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F1F3F6]">
                      Homepage &amp; General Copy
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="meta-site-name" className={labelClass}>Site Name</label>
                        <input
                          id="meta-site-name"
                          type="text"
                          value={metaDraft.siteName}
                          onChange={(e) => setMetaDraft((m) => (m ? { ...m, siteName: e.target.value } : m))}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label htmlFor="meta-contact-email" className={labelClass}>Contact Email (shown on legal pages)</label>
                        <input
                          id="meta-contact-email"
                          type="email"
                          value={metaDraft.contactEmail}
                          onChange={(e) => setMetaDraft((m) => (m ? { ...m, contactEmail: e.target.value } : m))}
                          placeholder="admin@example.com"
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="meta-hero-title" className={labelClass}>Hero Headline</label>
                      <input
                        id="meta-hero-title"
                        type="text"
                        value={metaDraft.heroTitle}
                        onChange={(e) => setMetaDraft((m) => (m ? { ...m, heroTitle: e.target.value } : m))}
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label htmlFor="meta-hero-subtitle" className={labelClass}>Hero Description</label>
                      <textarea
                        id="meta-hero-subtitle"
                        rows={2}
                        value={metaDraft.heroSubtitle}
                        onChange={(e) => setMetaDraft((m) => (m ? { ...m, heroSubtitle: e.target.value } : m))}
                        className={textareaClass}
                      />
                    </div>

                    <div>
                      <label htmlFor="meta-announcement" className={labelClass}>Announcement Banner Text</label>
                      <input
                        id="meta-announcement"
                        type="text"
                        value={metaDraft.announcementText}
                        onChange={(e) => setMetaDraft((m) => (m ? { ...m, announcementText: e.target.value } : m))}
                        placeholder="Optional message shown when Top Announcement Banner is turned on"
                        className={inputClass}
                      />
                    </div>

                    <div className="flex justify-end pt-2">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSaveFeatures()}
                        className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold disabled:opacity-60 cursor-pointer"
                      >
                        {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                        <span>Save Settings</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ===== ADS TAB ===== */}
              {tab === 'ads' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/[0.07] pb-4">
                    <div>
                      <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-[#F1F3F6]">
                        Ads &amp; Sponsored Banners
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-[#98A2B3] mt-0.5">
                        Create clean, safe sponsored banner cards and choose where they appear on the site.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={startNewAd}
                      className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Ad Banner</span>
                    </button>
                  </div>

                  {!cms.features.adsEnabled && (
                    <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 dark:bg-amber-500/10 dark:border-amber-500/25 dark:text-amber-200 flex items-center justify-between gap-3">
                      <span>The global Display Ads switch is currently turned off.</span>
                      <button
                        type="button"
                        onClick={() => void handleToggleFeatureImmediate('adsEnabled')}
                        className="font-semibold underline cursor-pointer shrink-0"
                      >
                        Turn on
                      </button>
                    </div>
                  )}

                  {editingAdId !== null && (
                    <form
                      onSubmit={handleSaveAd}
                      className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-5"
                    >
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F1F3F6]">
                        {editingAdId === 'new' ? 'Create Ad Banner' : 'Edit Ad Banner'}
                      </h3>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label htmlFor="ad-title" className={labelClass}>Headline</label>
                          <input
                            id="ad-title"
                            type="text"
                            required
                            value={adDraft.title}
                            onChange={(e) => setAdDraft((d) => ({ ...d, title: e.target.value }))}
                            placeholder="Short, clear headline"
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label htmlFor="ad-label" className={labelClass}>Disclosure Label</label>
                          <input
                            id="ad-label"
                            type="text"
                            value={adDraft.label}
                            onChange={(e) => setAdDraft((d) => ({ ...d, label: e.target.value }))}
                            placeholder="Sponsored"
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="ad-desc" className={labelClass}>Description</label>
                        <input
                          id="ad-desc"
                          type="text"
                          value={adDraft.description}
                          onChange={(e) => setAdDraft((d) => ({ ...d, description: e.target.value }))}
                          placeholder="Brief 1-sentence description"
                          className={inputClass}
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label htmlFor="ad-url" className={labelClass}>Target URL (https://)</label>
                          <input
                            id="ad-url"
                            type="url"
                            value={adDraft.targetUrl}
                            onChange={(e) => setAdDraft((d) => ({ ...d, targetUrl: e.target.value }))}
                            placeholder="https://example.com"
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label htmlFor="ad-cta" className={labelClass}>Button Text</label>
                          <input
                            id="ad-cta"
                            type="text"
                            value={adDraft.ctaText}
                            onChange={(e) => setAdDraft((d) => ({ ...d, ctaText: e.target.value }))}
                            placeholder="Learn more"
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                          <label htmlFor="ad-placement" className={labelClass}>Placement</label>
                          <select
                            id="ad-placement"
                            value={adDraft.placement}
                            onChange={(e) => setAdDraft((d) => ({ ...d, placement: e.target.value as CmsAdPlacement }))}
                            className={inputClass}
                          >
                            {PLACEMENT_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="ad-style" className={labelClass}>Banner Style</label>
                          <select
                            id="ad-style"
                            value={adDraft.style}
                            onChange={(e) => setAdDraft((d) => ({ ...d, style: e.target.value as CmsAdStyle }))}
                            className={inputClass}
                          >
                            {STYLE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label htmlFor="ad-image" className={labelClass}>Image URL (optional)</label>
                          <input
                            id="ad-image"
                            type="url"
                            value={adDraft.imageUrl}
                            onChange={(e) => setAdDraft((d) => ({ ...d, imageUrl: e.target.value }))}
                            placeholder="https://..."
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 dark:text-[#CBD5E1] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={adDraft.enabled}
                          onChange={(e) => setAdDraft((d) => ({ ...d, enabled: e.target.checked }))}
                          className="w-4 h-4 rounded accent-[#C2410C] dark:accent-[#F97316]"
                        />
                        <span>Active and visible to visitors</span>
                      </label>

                      <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-white/[0.06]">
                        <div className="text-xs font-medium text-slate-500 dark:text-[#6B7485]">Live Preview</div>
                        <AdCard
                          ad={{
                            id: 'preview',
                            title: adDraft.title || 'Your Banner Headline',
                            description: adDraft.description || 'Your banner description appears here.',
                            ctaText: adDraft.ctaText || 'Learn more',
                            targetUrl: adDraft.targetUrl,
                            imageUrl: adDraft.imageUrl,
                            label: adDraft.label || 'Sponsored',
                            placement: adDraft.placement,
                            style: adDraft.style,
                            enabled: true,
                            createdAt: '',
                            updatedAt: '',
                          }}
                          compact={adDraft.placement === 'footer_banner'}
                        />
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingAdId(null)}
                          className="h-9 px-4 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-[#98A2B3] dark:hover:bg-white/[0.06] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={saving}
                          className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold disabled:opacity-60 cursor-pointer"
                        >
                          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                          <span>Save Banner</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {cms.ads.length === 0 ? (
                    <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] px-6 py-12 text-center space-y-2">
                      <Megaphone className="w-6 h-6 text-slate-400 dark:text-[#6B7485] mx-auto" />
                      <div className="font-display text-base font-medium text-slate-900 dark:text-[#F1F3F6]">
                        No ad banners yet
                      </div>
                      <p className="text-sm text-slate-600 dark:text-[#98A2B3]">
                        Add your first sponsored banner to display it on the home page, articles page, or footer.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden">
                      {cms.ads.map((ad) => (
                        <div
                          key={ad.id}
                          className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-sm font-semibold text-slate-900 dark:text-[#F1F3F6] truncate">
                              {ad.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-[#98A2B3] flex flex-wrap items-center gap-2">
                              <span>{placementLabel(ad.placement)}</span>
                              <span aria-hidden="true">·</span>
                              <span className={ad.enabled ? 'text-emerald-700 dark:text-emerald-400 font-medium' : ''}>
                                {ad.enabled ? 'Active' : 'Paused'}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleToggleAdEnabled(ad)}
                              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/[0.07] dark:hover:bg-white/[0.12] dark:text-[#CBD5E1] text-xs font-medium cursor-pointer"
                            >
                              {ad.enabled ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                              <span>{ad.enabled ? 'Pause' : 'Enable'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditAd(ad)}
                              className="h-8 w-8 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.07] inline-flex items-center justify-center cursor-pointer"
                              aria-label={`Edit ${ad.title}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteAd(ad.id)}
                              className="h-8 w-8 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 dark:text-[#98A2B3] dark:hover:text-red-400 dark:hover:bg-red-500/10 inline-flex items-center justify-center cursor-pointer"
                              aria-label={`Delete ${ad.title}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ===== ARTICLES TAB ===== */}
              {tab === 'articles' && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/[0.07] pb-4">
                    <div>
                      <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-[#F1F3F6]">
                        Articles
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-[#98A2B3] mt-0.5">
                        Write, publish, or save drafts for guides and updates shown in the Articles section.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={startNewArticle}
                      className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Article</span>
                    </button>
                  </div>

                  {editingArticleId !== null && (
                    <form
                      onSubmit={handleSaveArticle}
                      className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-4"
                    >
                      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-white/[0.06]">
                        <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F1F3F6]">
                          {editingArticleId === 'new' ? 'Write New Article' : 'Edit Article'}
                        </h3>
                        <button
                          type="button"
                          onClick={() => setArticlePreview((v) => !v)}
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/[0.07] dark:hover:bg-white/[0.12] dark:text-[#CBD5E1] text-xs font-medium cursor-pointer"
                        >
                          {articlePreview ? <Pencil className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          <span>{articlePreview ? 'Edit Text' : 'Preview'}</span>
                        </button>
                      </div>

                      {articlePreview ? (
                        <div className="space-y-4 py-2">
                          <h1 className="font-display text-2xl font-semibold text-slate-900 dark:text-[#F1F3F6]">
                            {articleDraft.title || 'Untitled Article'}
                          </h1>
                          {articleDraft.excerpt && (
                            <p className="text-sm text-slate-600 dark:text-[#98A2B3] max-w-[70ch]">
                              {articleDraft.excerpt}
                            </p>
                          )}
                          <RichContent body={articleDraft.body} />
                        </div>
                      ) : (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <label htmlFor="art-title" className={labelClass}>Title</label>
                              <input
                                id="art-title"
                                type="text"
                                required
                                value={articleDraft.title}
                                onChange={(e) => setArticleDraft((d) => ({ ...d, title: e.target.value }))}
                                className={inputClass}
                              />
                            </div>
                            <div>
                              <label htmlFor="art-slug" className={labelClass}>URL Slug (optional)</label>
                              <input
                                id="art-slug"
                                type="text"
                                value={articleDraft.slug}
                                onChange={(e) => setArticleDraft((d) => ({ ...d, slug: e.target.value }))}
                                placeholder="auto-from-title"
                                className={`${inputClass} font-mono-tabular`}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div>
                              <label htmlFor="art-category" className={labelClass}>Category</label>
                              <input
                                id="art-category"
                                type="text"
                                value={articleDraft.category}
                                onChange={(e) => setArticleDraft((d) => ({ ...d, category: e.target.value }))}
                                className={inputClass}
                              />
                            </div>
                            <div>
                              <label htmlFor="art-author" className={labelClass}>Author</label>
                              <input
                                id="art-author"
                                type="text"
                                value={articleDraft.author}
                                onChange={(e) => setArticleDraft((d) => ({ ...d, author: e.target.value }))}
                                className={inputClass}
                              />
                            </div>
                            <div>
                              <label htmlFor="art-readtime" className={labelClass}>Read Time</label>
                              <input
                                id="art-readtime"
                                type="text"
                                value={articleDraft.readTime}
                                onChange={(e) => setArticleDraft((d) => ({ ...d, readTime: e.target.value }))}
                                placeholder="3 min read"
                                className={inputClass}
                              />
                            </div>
                          </div>

                          <div>
                            <label htmlFor="art-cover" className={labelClass}>Cover Image URL (optional, https://)</label>
                            <input
                              id="art-cover"
                              type="url"
                              value={articleDraft.coverImageUrl}
                              onChange={(e) => setArticleDraft((d) => ({ ...d, coverImageUrl: e.target.value }))}
                              placeholder="https://..."
                              className={inputClass}
                            />
                          </div>

                          <div>
                            <label htmlFor="art-excerpt" className={labelClass}>Excerpt</label>
                            <input
                              id="art-excerpt"
                              type="text"
                              value={articleDraft.excerpt}
                              onChange={(e) => setArticleDraft((d) => ({ ...d, excerpt: e.target.value }))}
                              placeholder="Short summary shown on article cards"
                              className={inputClass}
                            />
                          </div>

                          <div>
                            <label htmlFor="art-body" className={labelClass}>
                              Content <span className="font-normal text-slate-500 dark:text-[#6B7485]">(use ## for headings, - for bullets)</span>
                            </label>
                            <textarea
                              id="art-body"
                              rows={12}
                              value={articleDraft.body}
                              onChange={(e) => setArticleDraft((d) => ({ ...d, body: e.target.value }))}
                              className={`${textareaClass} font-mono-tabular text-xs sm:text-sm`}
                            />
                          </div>

                          <div className="flex flex-wrap gap-6">
                            <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 dark:text-[#CBD5E1] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={articleDraft.published}
                                onChange={(e) => setArticleDraft((d) => ({ ...d, published: e.target.checked }))}
                                className="w-4 h-4 rounded accent-[#C2410C] dark:accent-[#F97316]"
                              />
                              <span>Published</span>
                            </label>
                            <label className="inline-flex items-center gap-2.5 text-sm text-slate-700 dark:text-[#CBD5E1] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={articleDraft.featured}
                                onChange={(e) => setArticleDraft((d) => ({ ...d, featured: e.target.checked }))}
                                className="w-4 h-4 rounded accent-[#C2410C] dark:accent-[#F97316]"
                              />
                              <span>Featured at top</span>
                            </label>
                          </div>
                        </>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-white/[0.06]">
                        <button
                          type="button"
                          onClick={() => setEditingArticleId(null)}
                          className="h-9 px-4 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-[#98A2B3] dark:hover:bg-white/[0.06] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={saving}
                          className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold disabled:opacity-60 cursor-pointer"
                        >
                          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                          <span>Save Article</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {cms.articles.length === 0 ? (
                    <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] px-6 py-12 text-center space-y-2">
                      <BookOpen className="w-6 h-6 text-slate-400 dark:text-[#6B7485] mx-auto" />
                      <div className="font-display text-base font-medium text-slate-900 dark:text-[#F1F3F6]">
                        No articles yet
                      </div>
                      <p className="text-sm text-slate-600 dark:text-[#98A2B3]">
                        Write your first guide or announcement for visitors.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] divide-y divide-slate-100 dark:divide-white/[0.06] overflow-hidden">
                      {cms.articles.map((article) => (
                        <div
                          key={article.id}
                          className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-sm font-semibold text-slate-900 dark:text-[#F1F3F6] truncate">
                              {article.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-[#98A2B3] flex flex-wrap items-center gap-2">
                              <span>{article.category}</span>
                              <span aria-hidden="true">·</span>
                              <span className={article.published ? 'text-emerald-700 dark:text-emerald-400 font-medium' : ''}>
                                {article.published ? 'Published' : 'Draft'}
                              </span>
                              {article.featured && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-[#C2410C] dark:text-[#FB923C] font-medium">Featured</span>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => void handleToggleArticlePublished(article)}
                              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-white/[0.07] dark:hover:bg-white/[0.12] dark:text-[#CBD5E1] text-xs font-medium cursor-pointer"
                            >
                              {article.published ? <EyeOff className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
                              <span>{article.published ? 'Unpublish' : 'Publish'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => startEditArticle(article)}
                              className="h-8 w-8 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-[#98A2B3] dark:hover:text-white dark:hover:bg-white/[0.07] inline-flex items-center justify-center cursor-pointer"
                              aria-label={`Edit ${article.title}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteArticle(article.id)}
                              className="h-8 w-8 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 dark:text-[#98A2B3] dark:hover:text-red-400 dark:hover:bg-red-500/10 inline-flex items-center justify-center cursor-pointer"
                              aria-label={`Delete ${article.title}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ===== SECURITY TAB ===== */}
              {tab === 'security' && (
                <div className="space-y-6 max-w-xl">
                  <div className="border-b border-slate-200 dark:border-white/[0.07] pb-4">
                    <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-[#F1F3F6]">
                      Security &amp; Access
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-[#98A2B3] mt-0.5">
                      Manage administrator sign-in credentials and session security.
                    </p>
                  </div>

                  <div className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] p-5 space-y-3">
                    <div className="text-sm font-semibold text-slate-900 dark:text-[#F1F3F6]">
                      Active Authentication Mode
                    </div>
                    <p className="text-sm text-slate-600 dark:text-[#98A2B3] leading-relaxed">
                      {cms.authMode === 'env'
                        ? 'Your admin login is controlled by the ADMIN_PASSWORD server environment variable. Update it in your hosting settings and restart the server to rotate your password.'
                        : 'Your admin password is stored as a salted hash on the server. Sessions stay strictly in memory and expire automatically after inactivity or page reload.'}
                    </p>
                  </div>

                  {cms.authMode === 'local' && (
                    <form
                      onSubmit={handleChangePassword}
                      className="rounded-xl bg-white dark:bg-[#13171F] border border-slate-200 dark:border-white/[0.08] p-5 sm:p-6 space-y-4"
                    >
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F1F3F6]">
                        Change Password
                      </h3>
                      <div>
                        <label htmlFor="sec-cur" className={labelClass}>Current Password</label>
                        <input
                          id="sec-cur"
                          type="password"
                          autoComplete="current-password"
                          required
                          value={currentPw}
                          onChange={(e) => setCurrentPw(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label htmlFor="sec-new" className={labelClass}>New Password</label>
                        <input
                          id="sec-new"
                          type="password"
                          autoComplete="new-password"
                          required
                          value={newPw}
                          onChange={(e) => setNewPw(e.target.value)}
                          placeholder="At least 8 characters"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label htmlFor="sec-confirm" className={labelClass}>Confirm New Password</label>
                        <input
                          id="sec-confirm"
                          type="password"
                          autoComplete="new-password"
                          required
                          value={confirmNewPw}
                          onChange={(e) => setConfirmNewPw(e.target.value)}
                          className={inputClass}
                        />
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={saving}
                          className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white dark:bg-[#F97316] dark:hover:bg-[#FB923C] dark:text-[#0C0F14] text-xs font-semibold disabled:opacity-60 cursor-pointer"
                        >
                          {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>Update Password</span>
                        </button>
                      </div>
                    </form>
                  )}

                  <div>
                    <button
                      type="button"
                      onClick={() => void handleLogout()}
                      className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-900 dark:bg-white/[0.08] dark:hover:bg-white/[0.14] dark:text-[#F1F3F6] text-xs font-medium cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
