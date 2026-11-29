"use client";

import React, { useState, useEffect } from "react";
import { useTranslations, useLocale } from "next-intl";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useNotifications } from "@/lib/notification-context";
import { Link, useRouter, usePathname } from "@/i18n/routing";
import {
  Users,
  FileText,
  Video,
  CheckCircle,
  Trophy,
  ArrowRight,
  Plus,
  BarChart2,
  Calendar,
  ChevronDown,
  X,
  ExternalLink,
  Target,
  ShieldCheck,
  Clock,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  Bell,
  Check,
  Globe,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
} from "recharts";

export default function DashboardPage() {
  const { user, logout } = useAuth();
  const { unreadCount } = useNotifications();
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [overviewTab, setOverviewTab] = useState<
    "daily" | "weekly" | "monthly" | "yearly"
  >("monthly");

  // Quick Action Modal states
  const [isAddWorkerOpen, setIsAddWorkerOpen] = useState(false);
  const [isAddNewspaperOpen, setIsAddNewspaperOpen] = useState(false);
  const [isAddFbPageOpen, setIsAddFbPageOpen] = useState(false);

  // Assign Target Modal
  const [targetModalOpen, setTargetModalOpen] = useState(false);
  const [selectedWorker, setSelectedWorker] = useState<any>(null);
  const [newsTargetInput, setNewsTargetInput] = useState(10);
  const [videoTargetInput, setVideoTargetInput] = useState(5);
  const [targetError, setTargetError] = useState<string | null>(null);
  const [isTargetSubmitting, setIsTargetSubmitting] = useState(false);

  // Form states
  const [workerName, setWorkerName] = useState("");
  const [workerEmail, setWorkerEmail] = useState("");
  const [workerPass, setWorkerPass] = useState("Worker@123456");

  const [newspaperName, setNewspaperName] = useState("");
  const [newspaperUrl, setNewspaperUrl] = useState("");

  const [fbPageName, setFbPageName] = useState("");
  const [fbPageUrl, setFbPageUrl] = useState("");
  const [fbPageCat, setFbPageCat] = useState("News & Media");

  const [feedbackMsg, setFeedbackMsg] = useState("");
  const [modalError, setModalError] = useState<string | null>(null);
  const [isModalSubmitting, setIsModalSubmitting] = useState(false);
  const [showUserDropdown, setShowUserDropdown] = useState(false);

  const fetchStats = async () => {
    try {
      const res = await apiRequest("/dashboard/stats");
      if (res.success && res.data) {
        setStats(res.data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, [user]);

  const toggleLanguage = () => {
    const nextLocale = locale === "en" ? "bn" : "en";
    router.replace(pathname, { locale: nextLocale });
  };

  const handleCreateWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setIsModalSubmitting(true);
    try {
      const res = await apiRequest("/users", {
        method: "POST",
        body: JSON.stringify({
          name: workerName,
          email: workerEmail,
          password: workerPass,
          role: "WORKER",
        }),
      });
      if (res.success) {
        setFeedbackMsg("Worker created successfully!");
        setIsAddWorkerOpen(false);
        setWorkerName("");
        setWorkerEmail("");
        fetchStats();
      } else {
        setModalError(res.message || "Failed to create worker");
      }
    } catch (err: any) {
      setModalError(err.message || "An error occurred");
    } finally {
      setIsModalSubmitting(false);
    }
  };

  const handleCreateNewspaper = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setIsModalSubmitting(true);
    try {
      const res = await apiRequest("/newspapers", {
        method: "POST",
        body: JSON.stringify({
          name: newspaperName,
          websiteUrl: newspaperUrl,
        }),
      });
      if (res.success) {
        setFeedbackMsg("Newspaper added successfully!");
        setIsAddNewspaperOpen(false);
        setNewspaperName("");
        setNewspaperUrl("");
        fetchStats();
      } else {
        setModalError(res.message || "Failed to add newspaper");
      }
    } catch (err: any) {
      setModalError(err.message || "An error occurred");
    } finally {
      setIsModalSubmitting(false);
    }
  };

  const handleCreateFbPage = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setIsModalSubmitting(true);
    try {
      const res = await apiRequest("/facebook-pages", {
        method: "POST",
        body: JSON.stringify({
          name: fbPageName,
          pageUrl: fbPageUrl,
          category: fbPageCat,
        }),
      });
      if (res.success) {
        setFeedbackMsg("Facebook Page added successfully!");
        setIsAddFbPageOpen(false);
        setFbPageName("");
        setFbPageUrl("");
        fetchStats();
      } else {
        setModalError(res.message || "Failed to add Facebook page");
      }
    } catch (err: any) {
      setModalError(err.message || "An error occurred");
    } finally {
      setIsModalSubmitting(false);
    }
  };

  const handleAssignTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWorker) return;

    setTargetError(null);
    setIsTargetSubmitting(true);

    try {
      const workerId =
        selectedWorker.workerId || selectedWorker.id || selectedWorker._id;
      const todayDate = new Date().toLocaleDateString("en-CA", {
        timeZone: "Asia/Dhaka",
      });

      const res = await apiRequest("/targets", {
        method: "POST",
        body: JSON.stringify({
          workerId,
          date: todayDate,
          newsTarget: Number(newsTargetInput),
          videoTarget: Number(videoTargetInput),
        }),
      });

      if (res.success) {
        setFeedbackMsg(
          `Daily target updated for ${selectedWorker.name}: ${newsTargetInput} News, ${videoTargetInput} Videos`,
        );
        setTargetModalOpen(false);
        fetchStats();
      } else {
        const errorMsg =
          res.errors
            ?.map(
              (err: any) =>
                `${err.field ? `${err.field}: ` : ""}${err.message}`,
            )
            .join(", ") ||
          res.message ||
          "Failed to assign daily target";
        setTargetError(errorMsg);
      }
    } catch (err: any) {
      setTargetError(err.message || "An error occurred while saving target.");
    } finally {
      setIsTargetSubmitting(false);
    }
  };

  const openTargetModal = (worker: any) => {
    setSelectedWorker(worker);
    setTargetError(null);
    setNewsTargetInput(worker.todayNewsTarget || 10);
    setVideoTargetInput(worker.todayVideoTarget || 5);
    setTargetModalOpen(true);
  };

  // Real baseline statistics (zero-fallback so only real MongoDB data displays)
  const displayStats = stats || {
    totalWorkers: 0,
    activeWorkers: 0,
    todayNews: 0,
    todayVideos: 0,
    totalNews: 0,
    totalVideos: 0,
    totalApproved: 0,
    flaggedCount: 0,
    revokedCount: 0,
    targetCompletionRate: 0,
    publishingTrend: [],
    overviewAnalytics: {
      daily: [],
      weekly: [],
      monthly: [],
      yearly: [],
    },
    newspaperDistribution: [],
    facebookPageDistribution: [],
    topPerformers: [],
    workerPerformanceOverview: [],
    dailyWorkersProgress: [],
    recentActivities: [],
  };

  const isSuperAdmin = user?.role === "SUPER_ADMIN";
  const isManager = user?.role === "MANAGER";
  const isWorker = user?.role === "WORKER";

  // Worker daily list filtering
  const workerDailyList = (displayStats.dailyWorkersProgress || []).filter(
    (w: any) =>
      w.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (w.departmentName || "").toLowerCase().includes(searchTerm.toLowerCase()),
  );

  // Strictly real MongoDB Overview Analytics for Daily, Weekly, Monthly, Yearly
  const overviewChartData: Array<{
    name: string;
    news: number;
    videos: number;
    target: number;
  }> = displayStats.overviewAnalytics?.[overviewTab] || [];

  const overviewTotals = overviewChartData.reduce(
    (acc, item) => ({
      news: acc.news + (item.news || 0),
      videos: acc.videos + (item.videos || 0),
      target: acc.target + (item.target || 0),
    }),
    { news: 0, videos: 0, target: 0 },
  );

  const overviewProduced = overviewTotals.news + overviewTotals.videos;
  const overviewAchievement =
    overviewTotals.target > 0
      ? Math.min(100, Math.round((overviewProduced / overviewTotals.target) * 100))
      : 0;
  const newsSharePct =
    overviewProduced > 0
      ? Math.round((overviewTotals.news / overviewProduced) * 100)
      : 0;
  const videoSharePct =
    overviewProduced > 0
      ? Math.round((overviewTotals.videos / overviewProduced) * 100)
      : 0;
  const targetRemaining = Math.max(overviewTotals.target - overviewProduced, 0);
  const attainmentStatus =
    overviewTotals.target === 0
      ? {
          label: "No target",
          badgeClass: "bg-slate-100 text-slate-600 ring-slate-200/80",
          barClass: "from-slate-300 to-slate-400",
          ringColor: "#94A3B8",
        }
      : overviewAchievement >= 100
        ? {
            label: "Achieved",
            badgeClass: "bg-emerald-50 text-emerald-700 ring-emerald-200/80",
            barClass: "from-emerald-400 to-emerald-600",
            ringColor: "#10B981",
          }
        : overviewAchievement >= 50
          ? {
              label: "On track",
              badgeClass: "bg-blue-50 text-[#3D5AF1] ring-blue-200/80",
              barClass: "from-[#607BFF] to-[#3B55E6]",
              ringColor: "#4E6BFF",
            }
          : {
              label: "In progress",
              badgeClass: "bg-amber-50 text-amber-700 ring-amber-200/80",
              barClass: "from-amber-400 to-orange-500",
              ringColor: "#F59E0B",
            };
  const overviewKpis = [
    {
      key: "news",
      label: "News Published",
      value: overviewTotals.news.toLocaleString(),
      subtext:
        overviewProduced > 0
          ? `${newsSharePct}% of total output`
          : "Published articles",
      badge: overviewProduced > 0 ? `${newsSharePct}% mix` : "Articles",
      progress: newsSharePct,
      icon: FileText,
      accentBar: "from-[#607BFF] to-[#3B55E6]",
      glowBg: "bg-[#4E6BFF]/15",
      cardStyle:
        "from-white via-white to-[#4E6BFF]/[0.05] border-[#4E6BFF]/15 hover:border-[#4E6BFF]/35 hover:shadow-[0_12px_28px_-8px_rgba(78,107,255,0.2)]",
      iconWrap:
        "bg-gradient-to-br from-[#4E6BFF]/15 to-[#4E6BFF]/5 text-[#3D5AF1] ring-1 ring-[#4E6BFF]/20",
      badgeStyle: "bg-[#4E6BFF]/10 text-[#3D5AF1] ring-1 ring-[#4E6BFF]/15",
      valueStyle: "text-slate-900 group-hover:text-[#3D5AF1] transition-colors",
      barFill: "from-[#607BFF] to-[#3B55E6]",
    },
    {
      key: "videos",
      label: "Videos Uploaded",
      value: overviewTotals.videos.toLocaleString(),
      subtext:
        overviewProduced > 0
          ? `${videoSharePct}% of total output`
          : "Video uploads",
      badge: overviewProduced > 0 ? `${videoSharePct}% mix` : "Reels",
      progress: videoSharePct,
      icon: Video,
      accentBar: "from-[#FB5A77] to-[#E11D48]",
      glowBg: "bg-[#F43F5E]/15",
      cardStyle:
        "from-white via-white to-[#F43F5E]/[0.05] border-[#F43F5E]/15 hover:border-[#F43F5E]/35 hover:shadow-[0_12px_28px_-8px_rgba(244,63,94,0.2)]",
      iconWrap:
        "bg-gradient-to-br from-[#F43F5E]/15 to-[#F43F5E]/5 text-[#E11D48] ring-1 ring-[#F43F5E]/20",
      badgeStyle: "bg-[#F43F5E]/10 text-[#E11D48] ring-1 ring-[#F43F5E]/15",
      valueStyle: "text-slate-900 group-hover:text-[#E11D48] transition-colors",
      barFill: "from-[#FB5A77] to-[#E11D48]",
    },
    {
      key: "target",
      label: "Target Goals",
      value: overviewTotals.target.toLocaleString(),
      subtext:
        overviewTotals.target > 0
          ? `${overviewProduced.toLocaleString()} produced so far`
          : "No quota assigned",
      badge:
        overviewTotals.target > 0
          ? targetRemaining === 0
            ? "Fulfilled"
            : `${targetRemaining} left`
          : "Quota",
      progress: overviewTotals.target > 0 ? overviewAchievement : 0,
      icon: Target,
      accentBar: "from-[#A78BFA] to-[#7C3AED]",
      glowBg: "bg-[#8B5CF6]/15",
      cardStyle:
        "from-white via-white to-[#8B5CF6]/[0.05] border-[#8B5CF6]/15 hover:border-[#8B5CF6]/35 hover:shadow-[0_12px_28px_-8px_rgba(139,92,246,0.2)]",
      iconWrap:
        "bg-gradient-to-br from-[#8B5CF6]/15 to-[#8B5CF6]/5 text-[#7C3AED] ring-1 ring-[#8B5CF6]/20",
      badgeStyle: "bg-[#8B5CF6]/10 text-[#7C3AED] ring-1 ring-[#8B5CF6]/15",
      valueStyle: "text-slate-900 group-hover:text-[#7C3AED] transition-colors",
      barFill: "from-[#A78BFA] to-[#7C3AED]",
    },
    {
      key: "attainment",
      label: "Goal Attainment",
      value: `${overviewAchievement}%`,
      subtext:
        overviewTotals.target > 0
          ? `${overviewProduced}/${overviewTotals.target} target met`
          : "Awaiting period target",
      badge: attainmentStatus.label,
      progress: overviewAchievement,
      icon: Trophy,
      accentBar: attainmentStatus.barClass,
      glowBg: "bg-emerald-500/12",
      cardStyle:
        "from-white via-white to-slate-100/70 border-slate-200/80 hover:border-slate-300 hover:shadow-[0_12px_28px_-8px_rgba(15,23,42,0.12)]",
      iconWrap:
        "bg-gradient-to-br from-slate-900/10 to-slate-900/5 text-slate-800 ring-1 ring-slate-900/10",
      badgeStyle: `${attainmentStatus.badgeClass} ring-1`,
      valueStyle: "text-slate-900",
      barFill: attainmentStatus.barClass,
      showRing: true,
    },
  ];
  const hasOverviewActivity =
    overviewProduced > 0 || overviewTotals.target > 0;

  // Active workers list
  const workersProgressList = displayStats.dailyWorkersProgress || [];
  const inProgressWorkers = workersProgressList.slice(0, 4);

  // Dynamic Worker Colors
  const WORKER_COLORS = [
    "#4E6BFF",
    "#F43F5E",
    "#8B5CF6",
    "#10B981",
    "#F59E0B",
    "#06B6D4",
  ];

  // Radial Gauge Data representing each worker's completed work towards targets
  const getWorkerGaugeData = () => {
    if (!workersProgressList || workersProgressList.length === 0) {
      return [{ name: "Pending Target", value: 100, color: "#F1F5F9" }];
    }

    const segments: Array<{ name: string; value: number; color: string }> = [];
    let totalCompleted = 0;
    let totalTarget = 0;

    workersProgressList.forEach((w: any, idx: number) => {
      const completed = (w.todayNewsCount || 0) + (w.todayVideoCount || 0);
      const target = (w.todayNewsTarget || 0) + (w.todayVideoTarget || 0);
      totalCompleted += completed;
      totalTarget += target;

      if (completed > 0) {
        segments.push({
          name: w.name,
          value: completed,
          color: WORKER_COLORS[idx % WORKER_COLORS.length],
        });
      }
    });

    const pending = Math.max(totalTarget - totalCompleted, 0);
    if (segments.length === 0) {
      return [
        {
          name: "Completed",
          value: Math.max(displayStats.targetCompletionRate || 0, 1),
          color: "#4E6BFF",
        },
        {
          name: "Remaining Target",
          value: Math.max(100 - (displayStats.targetCompletionRate || 0), 1),
          color: "#F1F5F9",
        },
      ];
    }

    if (pending > 0) {
      segments.push({
        name: "Remaining Target",
        value: pending,
        color: "#F1F5F9",
      });
    }

    return segments;
  };

  const donutGaugeData = getWorkerGaugeData();

  return (
    <div className="space-y-6 max-w-[1440px] mx-auto pb-16">
      {/* ============================================================== */}
      {/* 1. TASKATI TOP FLOATING CONTROLS BAR                           */}
      {/* ============================================================== */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
        {/* Left: Pill Search Bar */}
        <div className="relative w-full sm:max-w-md">
          <input
            type="text"
            placeholder="Search anything..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-white text-slate-800 placeholder-slate-400 pl-6 pr-11 py-3.5 rounded-full text-xs font-semibold border border-slate-100 shadow-sm outline-none focus:ring-2 focus:ring-[#4E6BFF]/20 focus:border-[#4E6BFF] transition-all"
          />
          <button className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors">
            <Search className="w-4 h-4" />
          </button>
        </div>

        {/* Right Controls: Language Pill, Notification Bell, User Avatar */}
        <div className="flex items-center gap-3 self-end sm:self-auto">
          {/* Language Toggle Pill */}
          <button
            onClick={toggleLanguage}
            className="flex items-center gap-2.5 px-4 py-2.5 bg-white border border-slate-100 rounded-full shadow-sm text-xs font-bold text-slate-700 hover:bg-slate-50 transition-all cursor-pointer"
          >
            <span className="text-base leading-none">
              {locale === "en" ? "🇺🇸" : "🇧🇩"}
            </span>
            <span>{locale === "en" ? "Eng (US)" : "বাংলা"}</span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {/* Notification Bell Button */}
          <Link
            href="/notifications"
            aria-label="Notifications"
            className="w-10 h-10 bg-white border border-slate-100 rounded-full shadow-sm flex items-center justify-center text-slate-700 hover:bg-slate-50 transition-all cursor-pointer relative"
          >
            <Bell className="w-4 h-4 text-slate-700" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#F43F5E] text-white text-[10px] font-extrabold flex items-center justify-center ring-2 ring-white">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </Link>

          {/* User Profile Pill */}
          <div className="relative">
            <button
              onClick={() => setShowUserDropdown(!showUserDropdown)}
              className="flex items-center gap-2.5 pl-1.5 pr-4 py-1.5 bg-white border border-slate-100 rounded-full shadow-sm hover:bg-slate-50 transition-all cursor-pointer"
            >
              <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#4E6BFF] to-[#8B5CF6] text-white font-black flex items-center justify-center text-xs overflow-hidden shadow-sm">
                {user?.name ? user.name.slice(0, 1).toUpperCase() : "A"}
              </div>
              <div className="text-left hidden md:block">
                <p className="text-xs font-bold text-slate-900 leading-tight">
                  {user?.name || "Admin"}
                </p>
                <p className="text-[10px] text-slate-400 font-semibold">
                  {isSuperAdmin
                    ? "Super Admin"
                    : isManager
                      ? "Manager"
                      : "Worker"}
                </p>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {showUserDropdown && (
              <div className="absolute right-0 mt-2 w-48 bg-white rounded-2xl shadow-xl border border-slate-100 py-2 z-50 animate-in fade-in zoom-in-95">
                <div className="px-4 py-2 border-b border-slate-100">
                  <p className="text-xs font-bold text-slate-900">
                    {user?.name}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {user?.email}
                  </p>
                </div>
                {!isWorker && (
                  <Link
                    href="/settings"
                    onClick={() => setShowUserDropdown(false)}
                    className="block px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 font-medium"
                  >
                    Settings
                  </Link>
                )}
                <button
                  onClick={() => {
                    setShowUserDropdown(false);
                    logout();
                  }}
                  className="w-full text-left px-4 py-2 text-xs text-rose-600 hover:bg-rose-50 font-bold cursor-pointer"
                >
                  Sign Out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {feedbackMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-2xl flex items-center justify-between shadow-sm animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>{feedbackMsg}</span>
          </div>
          <button onClick={() => setFeedbackMsg("")}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ============================================================== */}
      {/* 2. MAIN TASKATI GRID LAYOUT (8 COLS LEFT, 4 COLS RIGHT)         */}
      {/* ============================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* ============================================================ */}
        {/* LEFT COLUMN: OVERVIEW, TASKS, METRICS, MONITOR (SPAN 8)      */}
        {/* ============================================================ */}
        <div className="lg:col-span-8 space-y-6">
          {/* CARD 1: OVERVIEW BAR CHART (100% REAL MONGODB DATA) */}
          <div className="relative overflow-hidden bg-white rounded-3xl p-6 md:p-7 border border-slate-200/75 shadow-[0_10px_35px_-12px_rgba(15,23,42,0.07)]">
            <div className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full bg-gradient-to-br from-[#4E6BFF]/10 via-[#8B5CF6]/10 to-transparent blur-3xl" />

            <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <div className="flex items-start gap-3">
                <div className="hidden sm:flex w-10 h-10 rounded-2xl bg-gradient-to-br from-[#4E6BFF]/15 to-[#8B5CF6]/15 border border-[#4E6BFF]/20 items-center justify-center text-[#4E6BFF] shrink-0 mt-0.5 shadow-xs">
                  <BarChart2 className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h3 className="text-lg font-extrabold text-slate-900 tracking-tight">
                      Overview
                    </h3>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50/90 border border-emerald-200/80 text-[10px] font-bold text-emerald-700 shadow-2xs">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      Live • Asia/Dhaka
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Real-time production and target allocation analytics
                  </p>
                </div>
              </div>

              {/* Modern Segmented Timeframe Switcher */}
              <div className="inline-flex items-center p-1 bg-slate-100/90 rounded-2xl border border-slate-200/70 shadow-inner self-start sm:self-auto">
                {(["daily", "weekly", "monthly", "yearly"] as const).map(
                  (tab) => (
                    <button
                      key={tab}
                      onClick={() => setOverviewTab(tab)}
                      className={`capitalize px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer ${
                        overviewTab === tab
                          ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-900/5"
                          : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      {tab}
                    </button>
                  ),
                )}
              </div>
            </div>

            {/* Real Period KPI Summary Strip */}
            <div className="relative grid grid-cols-2 sm:grid-cols-4 gap-3.5 mb-7">
              {overviewKpis.map((kpi) => {
                const Icon = kpi.icon;
                const clampedProgress = Math.max(
                  0,
                  Math.min(100, kpi.progress),
                );
                const radius = 15;
                const circumference = 2 * Math.PI * radius;
                const strokeDashoffset =
                  circumference - (clampedProgress / 100) * circumference;

                return (
                  <div
                    key={kpi.key}
                    className={`group relative overflow-hidden rounded-2xl p-4 bg-gradient-to-br border shadow-[0_2px_12px_rgba(15,23,42,0.03)] transition-all duration-300 hover:-translate-y-0.5 ${kpi.cardStyle}`}
                  >
                    {/* Top gradient accent hairline */}
                    <div
                      className={`absolute inset-x-0 top-0 h-[2.5px] bg-gradient-to-r ${kpi.accentBar} opacity-75 group-hover:opacity-100 transition-opacity`}
                    />
                    {/* Ambient corner glow */}
                    <div
                      className={`pointer-events-none absolute -right-6 -top-6 w-20 h-20 rounded-full blur-2xl opacity-50 group-hover:opacity-90 transition-opacity ${kpi.glowBg}`}
                    />

                    {/* Top row: Icon + Micro-badge */}
                    <div className="relative flex items-center justify-between gap-2">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-300 group-hover:scale-105 ${kpi.iconWrap}`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold tracking-tight whitespace-nowrap ${kpi.badgeStyle}`}
                      >
                        {kpi.badge}
                      </span>
                    </div>

                    {/* Middle: Label, Big Value & Optional Radial Gauge */}
                    <div className="relative mt-3.5 flex items-end justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-slate-500 tracking-tight truncate">
                          {kpi.label}
                        </p>
                        <p
                          className={`text-2xl sm:text-[26px] font-black tracking-tight tabular-nums leading-none mt-1.5 ${kpi.valueStyle}`}
                        >
                          {kpi.value}
                        </p>
                      </div>

                      {kpi.showRing && (
                        <div className="relative w-10 h-10 shrink-0 flex items-center justify-center">
                          <svg
                            className="w-10 h-10 -rotate-90"
                            viewBox="0 0 38 38"
                            aria-hidden="true"
                          >
                            <circle
                              cx="19"
                              cy="19"
                              r={radius}
                              fill="none"
                              stroke="#E2E8F0"
                              strokeWidth="3.5"
                            />
                            <circle
                              cx="19"
                              cy="19"
                              r={radius}
                              fill="none"
                              stroke={attainmentStatus.ringColor}
                              strokeWidth="3.5"
                              strokeLinecap="round"
                              strokeDasharray={circumference}
                              strokeDashoffset={strokeDashoffset}
                              className="transition-all duration-500"
                            />
                          </svg>
                        </div>
                      )}
                    </div>

                    {/* Bottom micro-progress bar & caption */}
                    <div className="relative mt-3.5">
                      <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full bg-gradient-to-r ${kpi.barFill} transition-all duration-500`}
                          style={{
                            width: `${clampedProgress > 0 ? Math.max(clampedProgress, 6) : 0}%`,
                          }}
                        />
                      </div>
                      <p className="text-[10px] font-semibold text-slate-400 mt-1.5 truncate">
                        {kpi.subtext}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Recharts Multi-Color Grouped Bar Chart */}
            <div className="h-64 w-full relative">
              {loading ? (
                <div className="h-full w-full rounded-2xl bg-slate-50 animate-pulse flex items-center justify-center text-xs font-semibold text-slate-400">
                  Loading real analytics...
                </div>
              ) : (
                <>
                  {!hasOverviewActivity && (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center pointer-events-none">
                      <div className="bg-white/90 backdrop-blur-sm border border-slate-200/80 rounded-2xl px-4 py-2.5 shadow-sm text-center">
                        <p className="text-xs font-bold text-slate-700">
                          No submissions or targets recorded for this{" "}
                          {overviewTab} window yet
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Bars update automatically as news, videos, and daily
                          targets are saved.
                        </p>
                      </div>
                    </div>
                  )}
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={overviewChartData}
                      barGap={6}
                      barCategoryGap="22%"
                    >
                      <defs>
                        <linearGradient
                          id="newsBarGrad"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop offset="0%" stopColor="#607BFF" />
                          <stop offset="100%" stopColor="#3B55E6" />
                        </linearGradient>
                        <linearGradient
                          id="videoBarGrad"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop offset="0%" stopColor="#FB5A77" />
                          <stop offset="100%" stopColor="#E11D48" />
                        </linearGradient>
                        <linearGradient
                          id="targetBarGrad"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop offset="0%" stopColor="#A78BFA" />
                          <stop offset="100%" stopColor="#7C3AED" />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="4 4"
                        vertical={false}
                        stroke="#F1F5F9"
                      />
                      <XAxis
                        dataKey="name"
                        stroke="#CBD5E1"
                        fontSize={11}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fill: "#64748B", fontWeight: 600 }}
                      />
                      <YAxis
                        allowDecimals={false}
                        stroke="#CBD5E1"
                        fontSize={11}
                        tickLine={false}
                        axisLine={false}
                        tick={{ fill: "#94A3B8" }}
                      />
                      <Tooltip
                        cursor={{ fill: "#F8FAFC", radius: 8 }}
                        content={({ active, payload, label }) => {
                          if (!active || !payload || payload.length === 0)
                            return null;
                          const newsVal = Number(
                            payload.find((p) => p.dataKey === "news")?.value ||
                              0,
                          );
                          const videoVal = Number(
                            payload.find((p) => p.dataKey === "videos")
                              ?.value || 0,
                          );
                          const targetVal = Number(
                            payload.find((p) => p.dataKey === "target")
                              ?.value || 0,
                          );
                          const pct =
                            targetVal > 0
                              ? Math.min(
                                  100,
                                  Math.round(
                                    ((newsVal + videoVal) / targetVal) * 100,
                                  ),
                                )
                              : null;

                          return (
                            <div className="bg-slate-900/95 backdrop-blur-md text-white rounded-2xl px-4 py-3 shadow-xl border border-white/10 text-xs min-w-[175px]">
                              <div className="flex items-center justify-between gap-3 pb-2 mb-2 border-b border-white/10">
                                <span className="font-extrabold text-white">
                                  {label}
                                </span>
                                {pct !== null && (
                                  <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold text-emerald-300">
                                    {pct}% met
                                  </span>
                                )}
                              </div>
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-4">
                                  <span className="flex items-center gap-1.5 text-slate-300">
                                    <span className="w-2 h-2 rounded-full bg-[#4E6BFF]" />
                                    News Published
                                  </span>
                                  <span className="font-extrabold tabular-nums">
                                    {newsVal}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-4">
                                  <span className="flex items-center gap-1.5 text-slate-300">
                                    <span className="w-2 h-2 rounded-full bg-[#F43F5E]" />
                                    Videos Uploaded
                                  </span>
                                  <span className="font-extrabold tabular-nums">
                                    {videoVal}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-4">
                                  <span className="flex items-center gap-1.5 text-slate-300">
                                    <span className="w-2 h-2 rounded-full bg-[#8B5CF6]" />
                                    Target Goals
                                  </span>
                                  <span className="font-extrabold tabular-nums">
                                    {targetVal}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        }}
                      />
                      <Bar
                        dataKey="news"
                        fill="url(#newsBarGrad)"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={16}
                        name="News Published"
                      />
                      <Bar
                        dataKey="videos"
                        fill="url(#videoBarGrad)"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={16}
                        name="Videos Uploaded"
                      />
                      <Bar
                        dataKey="target"
                        fill="url(#targetBarGrad)"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={16}
                        name="Target Goals"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </>
              )}
            </div>

            {/* Bottom Legend */}
            <div className="flex flex-wrap items-center justify-between gap-3 mt-4 pt-4 border-t border-slate-100 text-xs font-semibold text-slate-600">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200/60">
                  <span className="w-2 h-2 rounded-full bg-[#4E6BFF]" />
                  <span>News Published</span>
                </div>
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200/60">
                  <span className="w-2 h-2 rounded-full bg-[#F43F5E]" />
                  <span>Videos Uploaded</span>
                </div>
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-slate-50 border border-slate-200/60">
                  <span className="w-2 h-2 rounded-full bg-[#8B5CF6]" />
                  <span>Target Goals</span>
                </div>
              </div>
              <span className="text-[11px] text-slate-400 font-medium">
                Source: MongoDB live submissions & daily targets
              </span>
            </div>
          </div>

          {/* CARD 4: MAIN PRODUCTION METRICS (TASKATI MAIN HABITS STYLE) */}
          <div className="mt-8 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-slate-900 text-base tracking-tight">
                Main Production Metrics{" "}
                <span className="text-xs font-normal text-slate-400">
                  (Today)
                </span>
              </h4>
              <Link
                href={isWorker ? "/submissions/news" : "/reports"}
                className="px-3.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold rounded-full transition-colors shadow-xs"
              >
                View All
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {/* Block 1: Deep Navy/Indigo */}
              <div className="bg-gradient-to-br from-[#2D2B75] via-[#242265] to-[#1A184D] text-white rounded-3xl p-5 shadow-lg shadow-indigo-950/15 flex flex-col justify-between h-36 border border-white/5 hover:-translate-y-0.5 transition-transform">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center border border-white/10">
                    <Users className="w-5 h-5 text-white" />
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/10 text-white/90">
                    {isWorker
                      ? "Active"
                      : `${displayStats.activeWorkers ?? displayStats.totalWorkers ?? 0} active`}
                  </span>
                </div>
                <div>
                  <h3 className="text-3xl font-black tracking-tight tabular-nums">
                    {isWorker
                      ? "1"
                      : (displayStats.totalWorkers || 0).toLocaleString()}
                  </h3>
                  <p className="text-[11px] text-white/80 font-semibold mt-0.5 truncate">
                    {isWorker ? "Active Account" : "Total Staff"}
                  </p>
                </div>
              </div>

              {/* Block 2: Vibrant Blue */}
              <div className="bg-gradient-to-br from-[#4E6BFF] via-[#3F5DF7] to-[#2F4EE8] text-white rounded-3xl p-5 shadow-lg shadow-blue-500/20 flex flex-col justify-between h-36 border border-white/5 hover:-translate-y-0.5 transition-transform">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center border border-white/10">
                    <FileText className="w-5 h-5 text-white" />
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/15 text-white/95">
                    {isWorker
                      ? `Target ${displayStats.todayNewsTarget || 0}`
                      : `Total ${(displayStats.totalNews || 0).toLocaleString()}`}
                  </span>
                </div>
                <div>
                  <h3 className="text-3xl font-black tracking-tight tabular-nums">
                    {isWorker
                      ? `${displayStats.todayNewsCount || 0}`
                      : (displayStats.todayNews || 0).toLocaleString()}
                  </h3>
                  <p className="text-[11px] text-white/80 font-semibold mt-0.5 truncate">
                    Today News
                  </p>
                </div>
              </div>

              {/* Block 3: Rich Violet/Purple */}
              <div className="bg-gradient-to-br from-[#8B5CF6] via-[#7C3AED] to-[#6D28D9] text-white rounded-3xl p-5 shadow-lg shadow-purple-500/20 flex flex-col justify-between h-36 border border-white/5 hover:-translate-y-0.5 transition-transform">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center border border-white/10">
                    <Video className="w-5 h-5 text-white" />
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/15 text-white/95">
                    {isWorker
                      ? `Target ${displayStats.todayVideoTarget || 0}`
                      : `Total ${(displayStats.totalVideos || 0).toLocaleString()}`}
                  </span>
                </div>
                <div>
                  <h3 className="text-3xl font-black tracking-tight tabular-nums">
                    {isWorker
                      ? `${displayStats.todayVideoCount || 0}`
                      : (displayStats.todayVideos || 0).toLocaleString()}
                  </h3>
                  <p className="text-[11px] text-white/80 font-semibold mt-0.5 truncate">
                    Today Videos
                  </p>
                </div>
              </div>

              {/* Block 4: Pink / Rose */}
              <div className="bg-gradient-to-br from-[#F43F5E] via-[#E11D48] to-[#BE123C] text-white rounded-3xl p-5 shadow-lg shadow-rose-500/20 flex flex-col justify-between h-36 border border-white/5 hover:-translate-y-0.5 transition-transform">
                <div className="flex items-center justify-between">
                  <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center border border-white/10">
                    <Target className="w-5 h-5 text-white" />
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/15 text-white/95">
                    {displayStats.flaggedCount || 0} flagged
                  </span>
                </div>
                <div>
                  <h3 className="text-3xl font-black tracking-tight tabular-nums">
                    {displayStats.targetCompletionRate || 0}%
                  </h3>
                  <p className="text-[11px] text-white/80 font-semibold mt-0.5 truncate">
                    Target Met
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* CARD 5: WORKER DAILY SUBMISSION & TARGET MONITOR TABLE */}
          {(isSuperAdmin || isManager) && (
            <div className="bg-white rounded-3xl border border-slate-100 shadow-sm overflow-hidden mt-8">
              <div className="p-6 md:p-7 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-[#4E6BFF]/10 text-[#4E6BFF] flex items-center justify-center">
                      <Target className="w-4 h-4" />
                    </div>
                    <h3 className="font-bold text-slate-900 text-base">
                      {isManager
                        ? "Team Daily Target Monitor"
                        : "Worker Daily Submissions & Target Monitor"}
                    </h3>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    Real-time tracking of news articles and video uploads
                    submitted today (Asia/Dhaka)
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setIsAddWorkerOpen(true)}
                    className="px-4 py-2 bg-[#4E6BFF] hover:bg-[#3D5AF1] text-white text-xs font-bold rounded-xl transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Worker</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50/70 text-slate-500 uppercase font-bold border-b border-slate-100 text-[11px] tracking-wider">
                      <th className="py-3.5 px-5">Worker Name</th>
                      <th className="py-3.5 px-4">Department</th>
                      <th className="py-3.5 px-4 text-center">Today's News</th>
                      <th className="py-3.5 px-4 text-center">
                        Today's Videos
                      </th>
                      <th className="py-3.5 px-4 text-center">Daily Target</th>
                      <th className="py-3.5 px-4 text-center">Status</th>
                      <th className="py-3.5 px-5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {workerDailyList.length === 0 ? (
                      <tr>
                        <td
                          colSpan={7}
                          className="py-12 text-center text-slate-400"
                        >
                          <div className="flex flex-col items-center justify-center gap-2">
                            <Users className="w-8 h-8 text-slate-300" />
                            <span className="text-xs font-semibold text-slate-500">
                              {searchTerm
                                ? "No workers found matching your search."
                                : "No workers registered yet."}
                            </span>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      workerDailyList.map((w: any) => {
                        const isAllMet =
                          w.status === "TARGET_MET" ||
                          w.targetCompletionPercentage >= 100;

                        return (
                          <tr
                            key={w.workerId}
                            className="hover:bg-slate-50/60 transition-colors"
                          >
                            {/* Worker Name & Avatar */}
                            <td className="py-3.5 px-5">
                              <div className="flex items-center gap-3">
                                <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#4E6BFF] to-[#8B5CF6] text-white font-bold flex items-center justify-center text-xs shrink-0 shadow-xs">
                                  {w.name
                                    ? w.name.slice(0, 1).toUpperCase()
                                    : "W"}
                                </div>
                                <div>
                                  <p className="font-bold text-slate-900 leading-tight">
                                    {w.name}
                                  </p>
                                  <p className="text-[11px] text-slate-400 mt-0.5">
                                    {w.email}
                                  </p>
                                </div>
                              </div>
                            </td>

                            {/* Department */}
                            <td className="py-3.5 px-4">
                              <span className="px-2.5 py-0.5 bg-slate-100 text-slate-700 font-semibold rounded-md text-[11px]">
                                {w.departmentName || "General Desk"}
                              </span>
                            </td>

                            {/* Today's News */}
                            <td className="py-3.5 px-4 text-center">
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-blue-50/80 border border-blue-100 rounded-lg">
                                <FileText className="w-3.5 h-3.5 text-[#4E6BFF]" />
                                <span className="font-extrabold text-slate-900 text-xs">
                                  {w.todayNewsCount}
                                </span>
                                <span className="text-[11px] text-slate-400">
                                  / {w.todayNewsTarget}
                                </span>
                              </div>
                            </td>

                            {/* Today's Videos */}
                            <td className="py-3.5 px-4 text-center">
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-purple-50/80 border border-purple-100 rounded-lg">
                                <Video className="w-3.5 h-3.5 text-[#8B5CF6]" />
                                <span className="font-extrabold text-slate-900 text-xs">
                                  {w.todayVideoCount}
                                </span>
                                <span className="text-[11px] text-slate-400">
                                  / {w.todayVideoTarget}
                                </span>
                              </div>
                            </td>

                            {/* Progress Bar */}
                            <td className="py-3.5 px-4 text-center">
                              <div className="max-w-[120px] mx-auto">
                                <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 mb-1">
                                  <span>{w.targetCompletionPercentage}%</span>
                                  <span className="text-slate-400 font-normal">
                                    {w.todayNewsCount + w.todayVideoCount}/
                                    {w.todayNewsTarget + w.todayVideoTarget}
                                  </span>
                                </div>
                                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full transition-all duration-300 ${
                                      w.targetCompletionPercentage >= 100
                                        ? "bg-[#10B981]"
                                        : w.targetCompletionPercentage >= 50
                                          ? "bg-[#4E6BFF]"
                                          : "bg-[#F43F5E]"
                                    }`}
                                    style={{
                                      width: `${Math.min(100, w.targetCompletionPercentage)}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            </td>

                            {/* Status */}
                            <td className="py-3.5 px-4 text-center">
                              {isAllMet ? (
                                <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-extrabold rounded-full inline-flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3" />
                                  Target Met
                                </span>
                              ) : (
                                <span className="px-2.5 py-1 bg-blue-50 text-[#4E6BFF] border border-blue-200 text-[10px] font-extrabold rounded-full inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3" />
                                  In Progress
                                </span>
                              )}
                            </td>

                            {/* Actions */}
                            <td className="py-3.5 px-5 text-right">
                              <button
                                onClick={() => openTargetModal(w)}
                                className="px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer"
                              >
                                Assign Target
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* ============================================================ */}
        {/* RIGHT COLUMN: IN PROGRESS & TARGET COMPLETION (SPAN 4)       */}
        {/* ============================================================ */}
        <div className="lg:col-span-4 space-y-6">
          {/* CARD 1: IN PROGRESS (ADMIN & MANAGER ONLY - REAL USER DATA ONLY) */}
          {(isSuperAdmin || isManager) && (
            <div className="bg-white rounded-3xl p-6 md:p-7 border border-slate-100 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-5">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#4E6BFF]" />
                    <h4 className="font-bold text-slate-900 text-base tracking-tight">
                      In Progress
                    </h4>
                  </div>
                  <Link
                    href="/workers"
                    className="px-3.5 py-1 bg-[#4E6BFF] hover:bg-[#3D5AF1] text-white text-[11px] font-bold rounded-full transition-colors shadow-sm"
                  >
                    View all
                  </Link>
                </div>

                {/* Progress items: REAL WORKER SUBMISSIONS ONLY */}
                <div className="space-y-3">
                  {inProgressWorkers.length > 0 ? (
                    inProgressWorkers.map((w: any, index: number) => {
                      const colors = [
                        {
                          pill: "bg-[#4E6BFF] text-white shadow-xs",
                          bar: "bg-[#4E6BFF]",
                        },
                        {
                          pill: "bg-[#F43F5E] text-white shadow-xs",
                          bar: "bg-[#F43F5E]",
                        },
                        {
                          pill: "bg-[#8B5CF6] text-white shadow-xs",
                          bar: "bg-[#8B5CF6]",
                        },
                        {
                          pill: "bg-[#10B981] text-white shadow-xs",
                          bar: "bg-[#10B981]",
                        },
                      ];
                      const c = colors[index % colors.length];

                      return (
                        <div
                          key={w.workerId || index}
                          className="space-y-2 p-3 rounded-2xl bg-slate-50/70 border border-slate-100"
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className={`text-[11px] font-bold px-3 py-0.5 rounded-full ${c.pill}`}
                            >
                              {w.name}
                            </span>
                            <span className="text-xs font-black text-slate-800">
                              {w.targetCompletionPercentage || 0}%
                            </span>
                          </div>

                          {/* Real count of News and Videos posted */}
                          <div className="flex items-center justify-between text-xs font-semibold text-slate-600 pt-0.5">
                            <div className="flex items-center gap-1.5">
                              <FileText className="w-3.5 h-3.5 text-[#4E6BFF]" />
                              <span>
                                News:{" "}
                                <strong className="text-slate-900">
                                  {w.todayNewsCount || 0}
                                </strong>
                                /{w.todayNewsTarget || 0}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Video className="w-3.5 h-3.5 text-[#F43F5E]" />
                              <span>
                                Videos:{" "}
                                <strong className="text-slate-900">
                                  {w.todayVideoCount || 0}
                                </strong>
                                /{w.todayVideoTarget || 0}
                              </span>
                            </div>
                          </div>

                          {/* Progress bar */}
                          <div className="w-full bg-slate-200/70 h-2 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${c.bar} transition-all duration-300 rounded-full`}
                              style={{
                                width: `${Math.min(100, Math.max(0, w.targetCompletionPercentage || 0))}%`,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="py-8 text-center text-slate-400">
                      <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                      <p className="text-xs font-semibold text-slate-600">
                        No active workers registered
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Add workers below to track live submissions.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Taskati Big Blue Button at bottom of card */}
              <button
                onClick={() => setIsAddWorkerOpen(true)}
                className="w-full mt-6 py-3.5 px-4 bg-[#4E6BFF] hover:bg-[#3D5AF1] text-white font-bold rounded-2xl text-xs flex items-center justify-center gap-2 shadow-lg shadow-blue-500/25 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>+ Add New Worker</span>
              </button>
            </div>
          )}

          {/* FOR WORKERS ONLY: QUICK SUBMISSION CARD */}
          {isWorker && (
            <div className="bg-white rounded-3xl p-6 md:p-7 border border-slate-100 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2.5 mb-2">
                  <div className="w-8 h-8 rounded-xl bg-[#4E6BFF]/10 text-[#4E6BFF] flex items-center justify-center">
                    <Target className="w-4 h-4" />
                  </div>
                  <h4 className="font-bold text-slate-900 text-base tracking-tight">
                    Daily Production
                  </h4>
                </div>
                <p className="text-xs text-slate-500 mb-6 leading-relaxed">
                  Submit news articles and video links to meet your daily
                  production target. Valid submissions are auto-verified in real
                  time.
                </p>

                <div className="space-y-3">
                  <Link
                    href="/submissions/news"
                    className="w-full py-3.5 px-4 bg-[#4E6BFF] hover:bg-[#3D5AF1] text-white font-bold text-xs rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-blue-500/20 transition-all text-center"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Submit News Article</span>
                  </Link>

                  <Link
                    href="/submissions/videos"
                    className="w-full py-3.5 px-4 bg-[#8B5CF6] hover:bg-[#7C3AED] text-white font-bold text-xs rounded-2xl flex items-center justify-center gap-2 shadow-lg shadow-purple-500/20 transition-all text-center"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Submit Facebook Video</span>
                  </Link>
                </div>
              </div>
            </div>
          )}

          {/* CARD 2: WORKER TARGET COMPLETION GAUGE & RATES */}
          <div className="bg-white rounded-3xl p-6 md:p-7 border border-slate-100 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h4 className="font-bold text-slate-900 text-base tracking-tight">
                  Target Completion
                </h4>
                <p className="text-[11px] text-slate-400 font-medium">
                  Worker individual completion rate
                </p>
              </div>
              <span className="text-[11px] font-extrabold text-[#4E6BFF] px-2.5 py-1 rounded-full bg-[#4E6BFF]/10">
                Today
              </span>
            </div>

            {/* Radial Donut Gauge */}
            <div className="relative w-52 h-52 mx-auto flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donutGaugeData}
                    innerRadius={66}
                    outerRadius={88}
                    paddingAngle={donutGaugeData.length > 1 ? 3 : 0}
                    cornerRadius={8}
                    startAngle={90}
                    endAngle={-270}
                    dataKey="value"
                    strokeWidth={0}
                  >
                    {donutGaugeData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>

              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-4xl font-black text-slate-900 tracking-tight">
                  {displayStats.targetCompletionRate || 0}%
                </span>
                <span className="text-xs text-slate-400 font-bold mt-1">
                  Average Met
                </span>
              </div>
            </div>

            {/* Bottom Worker Completion List (K Koto % Complete Korse) */}
            <div className="space-y-3.5 mt-6 pt-5 border-t border-slate-100">
              {workersProgressList.length === 0 ? (
                <div className="py-2 text-center text-slate-400 text-xs font-semibold">
                  No workers assigned yet.
                </div>
              ) : (
                workersProgressList.slice(0, 5).map((w: any, idx: number) => {
                  const workerColor = WORKER_COLORS[idx % WORKER_COLORS.length];
                  const totalDone =
                    (w.todayNewsCount || 0) + (w.todayVideoCount || 0);
                  const totalTarget =
                    (w.todayNewsTarget || 0) + (w.todayVideoTarget || 0);

                  return (
                    <div key={w.workerId || idx} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: workerColor }}
                          />
                          <span className="font-bold text-slate-800 truncate">
                            {w.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] text-slate-400 font-medium">
                            {totalDone}/{totalTarget} works
                          </span>
                          <span className="font-extrabold text-slate-900 px-2 py-0.5 rounded-md bg-slate-100 text-[11px]">
                            {w.targetCompletionPercentage || 0}%
                          </span>
                        </div>
                      </div>

                      {/* Mini progress bar for each worker */}
                      <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div
                          className="h-full transition-all duration-300 rounded-full"
                          style={{
                            backgroundColor: workerColor,
                            width: `${Math.min(100, Math.max(0, w.targetCompletionPercentage || 0))}%`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ============================================================== */}
      {/* MODAL: ASSIGN DAILY TARGET                                     */}
      {/* ============================================================== */}
      {targetModalOpen && selectedWorker && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b mb-4">
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  Assign Daily Target
                </h3>
                <p className="text-xs text-slate-500">
                  Worker: {selectedWorker.name}
                </p>
              </div>
              <button onClick={() => setTargetModalOpen(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>

            {targetError && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-xl flex items-center gap-2 mb-3">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                <span>{targetError}</span>
              </div>
            )}

            <form onSubmit={handleAssignTarget} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Daily News Target
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  required
                  value={newsTargetInput}
                  onChange={(e) => setNewsTargetInput(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs outline-none focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                  Daily Facebook Video Target
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  required
                  value={videoTargetInput}
                  onChange={(e) => setVideoTargetInput(Number(e.target.value))}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs outline-none focus:border-[#8B5CF6] focus:ring-2 focus:ring-[#8B5CF6]/20"
                />
              </div>

              <div className="p-3 bg-blue-50/70 border border-blue-100 rounded-xl text-[11px] text-blue-900">
                Target applies to today (Asia/Dhaka timezone). Submissions count
                automatically towards target completion.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTargetModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isTargetSubmitting}
                  className="px-4 py-2 bg-[#4E6BFF] hover:bg-[#3D5AF1] text-white rounded-xl text-xs font-bold shadow-sm disabled:opacity-60 transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <span>
                    {isTargetSubmitting
                      ? "Saving Target..."
                      : "Save Daily Target"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: ADD WORKER                                              */}
      {/* ============================================================== */}
      {isAddWorkerOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b mb-4">
              <h3 className="font-bold text-slate-900 text-base">
                Add New Worker
              </h3>
              <button onClick={() => setIsAddWorkerOpen(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            {modalError && (
              <div className="mb-3 p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleCreateWorker} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={workerName}
                  onChange={(e) => setWorkerName(e.target.value)}
                  placeholder="e.g. Shakil Ahmed"
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs outline-none focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={workerEmail}
                  onChange={(e) => setWorkerEmail(e.target.value)}
                  placeholder="e.g. shakil@newswork.com"
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs outline-none focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Default Password
                </label>
                <input
                  type="text"
                  required
                  value={workerPass}
                  onChange={(e) => setWorkerPass(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs outline-none focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddWorkerOpen(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isModalSubmitting}
                  className="px-4 py-2 bg-[#4E6BFF] hover:bg-[#3D5AF1] text-white rounded-xl text-xs font-bold disabled:opacity-50 transition-colors cursor-pointer shadow-sm"
                >
                  {isModalSubmitting ? "Creating..." : "Create Worker"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: ADD NEWSPAPER                                           */}
      {/* ============================================================== */}
      {isAddNewspaperOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b mb-4">
              <h3 className="font-bold text-slate-900 text-base">
                Add Newspaper (Website)
              </h3>
              <button onClick={() => setIsAddNewspaperOpen(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            {modalError && (
              <div className="mb-3 p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleCreateNewspaper} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Newspaper Name
                </label>
                <input
                  type="text"
                  required
                  value={newspaperName}
                  onChange={(e) => setNewspaperName(e.target.value)}
                  placeholder="e.g. The Financial Express"
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs outline-none focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Website URL
                </label>
                <input
                  type="url"
                  required
                  value={newspaperUrl}
                  onChange={(e) => setNewspaperUrl(e.target.value)}
                  placeholder="https://thefinancialexpress.com.bd"
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs outline-none focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddNewspaperOpen(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isModalSubmitting}
                  className="px-4 py-2 bg-[#4E6BFF] hover:bg-[#3D5AF1] text-white rounded-xl text-xs font-bold disabled:opacity-50 transition-colors cursor-pointer shadow-sm"
                >
                  {isModalSubmitting ? "Adding..." : "Add Newspaper"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: ADD FACEBOOK PAGE                                       */}
      {/* ============================================================== */}
      {isAddFbPageOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between pb-3 border-b mb-4">
              <h3 className="font-bold text-slate-900 text-base">
                Add Facebook Page
              </h3>
              <button onClick={() => setIsAddFbPageOpen(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            {modalError && (
              <div className="mb-3 p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleCreateFbPage} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Page Name
                </label>
                <input
                  type="text"
                  required
                  value={fbPageName}
                  onChange={(e) => setFbPageName(e.target.value)}
                  placeholder="e.g. Channel 24"
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs outline-none focus:border-[#8B5CF6] focus:ring-2 focus:ring-[#8B5CF6]/20"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Facebook Page URL
                </label>
                <input
                  type="url"
                  required
                  value={fbPageUrl}
                  onChange={(e) => setFbPageUrl(e.target.value)}
                  placeholder="https://www.facebook.com/channel24bd"
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs outline-none focus:border-[#8B5CF6] focus:ring-2 focus:ring-[#8B5CF6]/20"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                  Category
                </label>
                <select
                  value={fbPageCat}
                  onChange={(e) => setFbPageCat(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-xl text-xs outline-none focus:border-[#8B5CF6] focus:ring-2 focus:ring-[#8B5CF6]/20"
                >
                  <option value="News & Media">News & Media</option>
                  <option value="Broadcasting">Broadcasting</option>
                  <option value="Television">Television</option>
                  <option value="Digital Agency">Digital Agency</option>
                </select>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddFbPageOpen(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold hover:bg-slate-50 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isModalSubmitting}
                  className="px-4 py-2 bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-xl text-xs font-bold disabled:opacity-50 transition-colors cursor-pointer shadow-sm"
                >
                  {isModalSubmitting ? "Adding..." : "Add Facebook Page"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
