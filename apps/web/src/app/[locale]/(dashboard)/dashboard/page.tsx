"use client";

import React, { useState, useEffect } from "react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Link } from "@/i18n/routing";
import { formatDateInBangladesh } from "@newswork/shared";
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
  X,
  ExternalLink,
  Target,
  ShieldCheck,
  Clock,
  ChevronLeft,
  ChevronRight,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  Check,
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

const IN_PROGRESS_COLORS = [
  {
    gradient: "from-[#343182] via-[#29266F] to-[#191747]",
    glow: "bg-indigo-200/20",
  },
  {
    gradient: "from-[#5574FF] via-[#3F5DF7] to-[#2D49D8]",
    glow: "bg-sky-200/20",
  },
  {
    gradient: "from-[#9865FF] via-[#7C3AED] to-[#6424D3]",
    glow: "bg-fuchsia-200/20",
  },
  {
    gradient: "from-[#FB4568] via-[#E11D48] to-[#BE123C]",
    glow: "bg-rose-200/20",
  },
] as const;

const WORKER_MONITOR_COLORS = [
  {
    row: "from-[#343182] via-[#29266F] to-[#191747]",
    avatar: "from-white/25 to-white/10",
    progress: "bg-white",
  },
  {
    row: "from-[#5574FF] via-[#3F5DF7] to-[#2D49D8]",
    avatar: "from-white/25 to-white/10",
    progress: "bg-white",
  },
  {
    row: "from-[#9865FF] via-[#7C3AED] to-[#6424D3]",
    avatar: "from-white/25 to-white/10",
    progress: "bg-white",
  },
  {
    row: "from-[#FB4568] via-[#E11D48] to-[#BE123C]",
    avatar: "from-white/25 to-white/10",
    progress: "bg-white",
  },
] as const;

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth();

  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [statsReloadKey, setStatsReloadKey] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [inProgressPage, setInProgressPage] = useState(0);
  const [workerMonitorPage, setWorkerMonitorPage] = useState(0);
  const [targetCompletionPage, setTargetCompletionPage] = useState(0);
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

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      return;
    }

    let active = true;
    const fetchStats = async () => {
      try {
        const res = await apiRequest("/dashboard/stats");
        if (active && res.success && res.data) {
          setStats(res.data);
        }
      } catch (err) {
        if (active) console.error(err);
      } finally {
        if (active) setLoading(false);
      }
    };

    void fetchStats();
    return () => {
      active = false;
    };
  }, [authLoading, statsReloadKey, user?.id]);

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
        setStatsReloadKey((key) => key + 1);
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
        setStatsReloadKey((key) => key + 1);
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
        setStatsReloadKey((key) => key + 1);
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
      const todayDate = formatDateInBangladesh();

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
        setStatsReloadKey((key) => key + 1);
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
  const topPerformers = displayStats.topPerformers || [];
  const dailyTargetTotal = isWorker
    ? (Number(displayStats.todayNewsTarget) || 0) +
      (Number(displayStats.todayVideoTarget) || 0)
    : (displayStats.dailyWorkersProgress || []).reduce(
        (total: number, worker: any) =>
          total +
          (Number(worker.todayNewsTarget) || 0) +
          (Number(worker.todayVideoTarget) || 0),
        0,
      );
  const hasDailyTargets = dailyTargetTotal > 0;

  // Worker daily list filtering
  const workerDailyList = (displayStats.dailyWorkersProgress || []).filter(
    (w: any) =>
      w.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (w.departmentName || "").toLowerCase().includes(searchTerm.toLowerCase()),
  );
  const workerMonitorPageSize = 4;
  const workerMonitorPageCount = Math.ceil(
    workerDailyList.length / workerMonitorPageSize,
  );
  const currentWorkerMonitorPage = Math.min(
    workerMonitorPage,
    Math.max(workerMonitorPageCount - 1, 0),
  );
  const paginatedWorkerDailyList = workerDailyList.slice(
    currentWorkerMonitorPage * workerMonitorPageSize,
    (currentWorkerMonitorPage + 1) * workerMonitorPageSize,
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
  const attainmentLabel =
    overviewTotals.target === 0
      ? "No quota"
      : overviewAchievement >= 100
        ? "Achieved"
        : overviewAchievement >= 50
          ? "On track"
          : "In progress";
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
      cardGradient:
        "from-[#4E6BFF] via-[#3F5DF7] to-[#2F4EE8] shadow-blue-500/20",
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
      cardGradient:
        "from-[#F43F5E] via-[#E11D48] to-[#BE123C] shadow-rose-500/20",
    },
    {
      key: "target",
      label: "Target Goals",
      value: overviewTotals.target.toLocaleString(),
      subtext:
        overviewTotals.target > 0
          ? `${overviewProduced.toLocaleString()} produced`
          : "No quota assigned",
      badge:
        overviewTotals.target > 0
          ? targetRemaining === 0
            ? "Fulfilled"
            : `${targetRemaining} left`
          : "Quota",
      progress: overviewTotals.target > 0 ? overviewAchievement : 0,
      icon: Target,
      cardGradient:
        "from-[#8B5CF6] via-[#7C3AED] to-[#6D28D9] shadow-purple-500/20",
    },
    {
      key: "attainment",
      label: "Goal Attainment",
      value: `${overviewAchievement}%`,
      subtext:
        overviewTotals.target > 0
          ? `${overviewProduced}/${overviewTotals.target} target met`
          : "Awaiting period target",
      badge: attainmentLabel,
      progress: overviewAchievement,
      icon: Trophy,
      cardGradient:
        overviewTotals.target > 0 && overviewAchievement >= 100
          ? "from-[#10B981] via-[#059669] to-[#047857] shadow-emerald-500/20"
          : "from-[#2D2B75] via-[#242265] to-[#1A184D] shadow-indigo-950/20",
      showRing: true,
    },
  ];
  const hasOverviewActivity =
    overviewProduced > 0 || overviewTotals.target > 0;

  // Active workers list
  const workersProgressList = displayStats.dailyWorkersProgress || [];
  const workerProgressEntries =
    isWorker && workersProgressList.length === 0
      ? [
          {
            workerId: "current-worker",
            name: user?.name || "You",
            todayNewsCount: displayStats.todayNewsCount,
            todayNewsTarget: displayStats.todayNewsTarget,
            todayVideoCount: displayStats.todayVideoCount,
            todayVideoTarget: displayStats.todayVideoTarget,
          },
        ]
      : workersProgressList;
  const targetProgressSummary = workerProgressEntries.reduce(
    (summary: { completed: number; target: number }, worker: any) => {
      const newsTarget = Math.max(0, Number(worker.todayNewsTarget) || 0);
      const videoTarget = Math.max(0, Number(worker.todayVideoTarget) || 0);
      const target = newsTarget + videoTarget;
      const completed =
        target > 0
          ? Math.max(0, Number(worker.todayNewsCount) || 0) +
            Math.max(0, Number(worker.todayVideoCount) || 0)
          : 0;

      return {
        completed: summary.completed + completed,
        target: summary.target + target,
      };
    },
    { completed: 0, target: 0 },
  );
  const hasCompletionTargets = targetProgressSummary.target > 0;
  const averageTargetCompletion = hasCompletionTargets
    ? Math.min(
        100,
        Math.round(
          (targetProgressSummary.completed / targetProgressSummary.target) *
            100,
        ),
      )
    : null;
  const targetCompletionPageSize = 3;
  const targetCompletionPageCount = Math.ceil(
    workerProgressEntries.length / targetCompletionPageSize,
  );
  const currentTargetCompletionPage = Math.min(
    targetCompletionPage,
    Math.max(targetCompletionPageCount - 1, 0),
  );
  const paginatedTargetCompletionWorkers = workerProgressEntries.slice(
    currentTargetCompletionPage * targetCompletionPageSize,
    (currentTargetCompletionPage + 1) * targetCompletionPageSize,
  );
  const inProgressPageSize = 4;
  const inProgressPageCount = Math.ceil(
    workersProgressList.length / inProgressPageSize,
  );
  const currentInProgressPage = Math.min(
    inProgressPage,
    Math.max(inProgressPageCount - 1, 0),
  );
  const inProgressWorkers = workersProgressList.slice(
    currentInProgressPage * inProgressPageSize,
    (currentInProgressPage + 1) * inProgressPageSize,
  );

  // Dynamic Worker Colors
  const WORKER_COLORS = [
    "#343182",
    "#5574FF",
    "#9865FF",
    "#E11D48",
  ];

  // Radial Gauge Data representing each worker's completed work towards targets
  const getWorkerGaugeData = () => {
    if (!hasCompletionTargets) {
      return [{ name: "No targets assigned", value: 100, color: "#CBD5E1" }];
    }

    const segments: Array<{ name: string; value: number; color: string }> = [];
    let totalCompleted = 0;
    let totalTarget = 0;

    workerProgressEntries.forEach((w: any, idx: number) => {
      const target =
        (Number(w.todayNewsTarget) || 0) +
        (Number(w.todayVideoTarget) || 0);
      if (target <= 0) return;

      const completed =
        (Number(w.todayNewsCount) || 0) +
        (Number(w.todayVideoCount) || 0);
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
      return [{ name: "Remaining Target", value: totalTarget, color: "#CBD5E1" }];
    }

    if (pending > 0) {
      segments.push({
        name: "Remaining Target",
        value: pending,
        color: "#CBD5E1",
      });
    }

    return segments;
  };

  const donutGaugeData = getWorkerGaugeData();

  return (
    <div className="space-y-5 max-w-[1600px] mx-auto pb-16">
      <section className="relative isolate overflow-hidden rounded-[28px] bg-gradient-to-br from-[#101735] via-[#1B2860] to-[#3556E8] px-6 py-7 text-white shadow-[0_24px_70px_-34px_rgba(27,40,96,0.65)] sm:px-8 sm:py-8">
        <div className="pointer-events-none absolute -right-20 -top-32 h-72 w-72 rounded-full bg-[#90A2FF]/20 blur-3xl" />
        <div className="pointer-events-none absolute bottom-[-120px] right-[22%] h-56 w-56 rounded-full bg-[#7C3AED]/20 blur-3xl" />
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-indigo-100 backdrop-blur">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              Newsroom intelligence
            </div>
            <h1 className="mt-4 text-2xl font-black tracking-tight sm:text-3xl">
              Welcome back, {user?.name || "Admin"}
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-indigo-100/80">
              A clear view of your team&apos;s publishing output, daily targets,
              and newsroom momentum.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-xs font-semibold text-white/90 backdrop-blur">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-300 opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-300" />
              </span>
              Live overview
            </span>
            {isWorker ? (
              <Link
                href="/submissions/news?submit=1"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#233578] shadow-lg shadow-slate-950/10 transition hover:bg-indigo-50"
              >
                <Plus className="h-4 w-4" />
                Submit work
              </Link>
            ) : (
              <button
                onClick={() => setIsAddWorkerOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#233578] shadow-lg shadow-slate-950/10 transition hover:bg-indigo-50"
              >
                <Plus className="h-4 w-4" />
                Add a worker
              </button>
            )}
          </div>
        </div>
      </section>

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

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="contents">
          {/* CARD 1: OVERVIEW BAR CHART (100% REAL MONGODB DATA) */}
          <div className="relative overflow-hidden bg-white/95 rounded-[28px] p-5 md:p-7 border border-white shadow-[0_20px_60px_-34px_rgba(15,23,42,0.24)] ring-1 ring-slate-200/70 order-1 xl:order-none xl:col-span-8 xl:row-start-1">
            <div className="pointer-events-none absolute -top-24 -right-24 w-64 h-64 rounded-full bg-gradient-to-br from-[#4E6BFF]/10 via-[#8B5CF6]/10 to-transparent blur-3xl" />

            <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <div className="flex items-start gap-3">
                <div className="hidden sm:flex w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 items-center justify-center text-[#4E6BFF] shrink-0 mt-0.5">
                  <BarChart2 className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h3 className="text-lg font-extrabold text-slate-900 tracking-tight">
                      Production overview
                    </h3>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-[10px] font-bold text-emerald-700">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      Live • Asia/Dhaka
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Production output and target allocation across your team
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
            <div className="relative grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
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
                    className={`group relative overflow-hidden bg-gradient-to-br ${kpi.cardGradient} text-white rounded-[24px] p-3.5 sm:p-4 shadow-lg border border-white/15 flex flex-col justify-between min-h-[128px] hover:-translate-y-1 hover:shadow-xl transition-all duration-300`}
                  >
                    {/* Subtle ambient glass highlights */}
                    <div className="pointer-events-none absolute -right-6 -top-6 w-24 h-24 rounded-full bg-white/15 blur-xl group-hover:bg-white/20 transition-colors" />
                    <div className="pointer-events-none absolute -left-6 -bottom-8 w-20 h-20 rounded-full bg-black/10 blur-xl" />

                    {/* Top row: Frosted Icon + Status Pill */}
                    <div className="relative flex items-center justify-between gap-2">
                      <div className="w-9 h-9 rounded-[14px] bg-white/15 backdrop-blur-md flex items-center justify-center border border-white/15 shrink-0 transition-transform duration-300 group-hover:scale-105">
                        <Icon className="w-[18px] h-[18px] text-white" />
                      </div>
                      <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-white/15 backdrop-blur-sm text-white/95 border border-white/10 whitespace-nowrap">
                        {kpi.badge}
                      </span>
                    </div>

                    {/* Middle: Big Tabular Figure, Label & Optional Radial Ring */}
                    <div className="relative mt-3.5 flex items-end justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-2xl sm:text-3xl font-black tracking-tight tabular-nums leading-none text-white">
                          {kpi.value}
                        </h3>
                        <p className="text-[11px] text-white/85 font-semibold mt-1.5 truncate">
                          {kpi.label}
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
                              stroke="rgba(255,255,255,0.22)"
                              strokeWidth="3.5"
                            />
                            <circle
                              cx="19"
                              cy="19"
                              r={radius}
                              fill="none"
                              stroke="#FFFFFF"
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

                    {/* Bottom micro-progress bar & subtext */}
                    <div className="relative mt-3">
                      <div className="h-1.5 w-full rounded-full bg-white/20 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-white transition-all duration-500"
                          style={{
                            width: `${clampedProgress > 0 ? Math.max(clampedProgress, 6) : 0}%`,
                          }}
                        />
                      </div>
                      <p className="text-[10px] font-medium text-white/75 mt-1.5 truncate">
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

          {/* Today's production summary */}
          {!isWorker && (
          <div className="mt-0 space-y-4 order-2 xl:order-none xl:col-span-12 xl:row-start-2">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-extrabold text-slate-900 text-[17px] tracking-tight">
                  Main Production Metrics{" "}
                  <span className="text-xs font-semibold text-slate-400">
                    (Today)
                  </span>
                </h4>
              </div>
              <Link
                href={isWorker ? "/submissions/news" : "/reports"}
                className="px-3.5 py-2 bg-white hover:bg-indigo-50/70 border border-slate-200/80 hover:border-indigo-200 text-slate-700 text-xs font-bold rounded-xl transition-all shadow-sm"
              >
                View All
              </Link>
            </div>

            <div className={`grid grid-cols-2 gap-3.5 ${isWorker ? "sm:grid-cols-2" : "sm:grid-cols-4"}`}>
              {!isWorker && (
              <div className="group relative isolate overflow-hidden bg-gradient-to-br from-[#343182] via-[#29266F] to-[#191747] text-white rounded-[24px] p-4 sm:p-5 shadow-[0_16px_30px_-18px_rgba(35,32,104,0.55)] ring-1 ring-white/15 flex flex-col justify-between min-h-[136px] hover:-translate-y-1 hover:shadow-[0_22px_38px_-18px_rgba(35,32,104,0.6)] transition-all duration-200">
                <div className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-indigo-300/20 blur-2xl transition-colors group-hover:bg-indigo-200/25" />
                <div className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-white/45 to-transparent" />
                <div className="relative flex items-center justify-between gap-2">
                  <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center border border-white/15 shadow-inner">
                    <Users className="w-[18px] h-[18px] text-white" />
                  </div>
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-white/15 text-white/95 border border-white/10 backdrop-blur-sm">
                    {isWorker
                      ? "Active"
                      : `${displayStats.activeWorkers ?? displayStats.totalWorkers ?? 0} active`}
                  </span>
                </div>
                <div className="relative">
                  <p className="text-[11px] text-white/75 font-semibold truncate">
                    {isWorker ? "Active Account" : "Total Staff"}
                  </p>
                  <h3 className="text-[34px] font-black tracking-[-0.04em] tabular-nums text-white leading-none mt-1">
                    {isWorker
                      ? "1"
                      : (displayStats.totalWorkers || 0).toLocaleString()}
                  </h3>
                </div>
              </div>
              )}

              <div className="group relative isolate overflow-hidden bg-gradient-to-br from-[#5574FF] via-[#3F5DF7] to-[#2D49D8] text-white rounded-[24px] p-4 sm:p-5 shadow-[0_16px_30px_-18px_rgba(63,93,247,0.55)] ring-1 ring-white/20 flex flex-col justify-between min-h-[136px] hover:-translate-y-1 hover:shadow-[0_22px_38px_-18px_rgba(63,93,247,0.6)] transition-all duration-200">
                <div className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-sky-200/20 blur-2xl transition-colors group-hover:bg-sky-100/25" />
                <div className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-white/55 to-transparent" />
                <div className="relative flex items-center justify-between gap-2">
                  <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center border border-white/20 shadow-inner">
                    <FileText className="w-[18px] h-[18px] text-white" />
                  </div>
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-white/15 text-white/95 border border-white/10 backdrop-blur-sm">
                    {isWorker
                      ? `Target ${displayStats.todayNewsTarget || 0}`
                      : `All-time ${(displayStats.totalNews || 0).toLocaleString()}`}
                  </span>
                </div>
                <div className="relative">
                  <p className="text-[11px] text-white/80 font-semibold truncate">
                    Today News
                  </p>
                  <h3 className="text-[34px] font-black tracking-[-0.04em] tabular-nums text-white leading-none mt-1">
                    {isWorker
                      ? `${displayStats.todayNewsCount || 0}`
                      : (displayStats.todayNews || 0).toLocaleString()}
                  </h3>
                </div>
              </div>

              <div className="group relative isolate overflow-hidden bg-gradient-to-br from-[#9865FF] via-[#7C3AED] to-[#6424D3] text-white rounded-[24px] p-4 sm:p-5 shadow-[0_16px_30px_-18px_rgba(124,58,237,0.55)] ring-1 ring-white/20 flex flex-col justify-between min-h-[136px] hover:-translate-y-1 hover:shadow-[0_22px_38px_-18px_rgba(124,58,237,0.6)] transition-all duration-200">
                <div className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-fuchsia-200/20 blur-2xl transition-colors group-hover:bg-fuchsia-100/25" />
                <div className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-white/55 to-transparent" />
                <div className="relative flex items-center justify-between gap-2">
                  <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center border border-white/20 shadow-inner">
                    <Video className="w-[18px] h-[18px] text-white" />
                  </div>
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-white/15 text-white/95 border border-white/10 backdrop-blur-sm">
                    {isWorker
                      ? `Target ${displayStats.todayVideoTarget || 0}`
                      : `All-time ${(displayStats.totalVideos || 0).toLocaleString()}`}
                  </span>
                </div>
                <div className="relative">
                  <p className="text-[11px] text-white/80 font-semibold truncate">
                    Today Videos
                  </p>
                  <h3 className="text-[34px] font-black tracking-[-0.04em] tabular-nums text-white leading-none mt-1">
                    {isWorker
                      ? `${displayStats.todayVideoCount || 0}`
                      : (displayStats.todayVideos || 0).toLocaleString()}
                  </h3>
                </div>
              </div>

              {!isWorker && (
              <div className="group relative isolate overflow-hidden bg-gradient-to-br from-[#FB4568] via-[#E11D48] to-[#BE123C] text-white rounded-[24px] p-4 sm:p-5 shadow-[0_16px_30px_-18px_rgba(225,29,72,0.5)] ring-1 ring-white/20 flex flex-col justify-between min-h-[136px] hover:-translate-y-1 hover:shadow-[0_22px_38px_-18px_rgba(225,29,72,0.58)] transition-all duration-200">
                <div className="pointer-events-none absolute -right-8 -top-10 h-28 w-28 rounded-full bg-rose-200/20 blur-2xl transition-colors group-hover:bg-rose-100/25" />
                <div className="pointer-events-none absolute inset-x-5 top-0 h-px bg-gradient-to-r from-transparent via-white/55 to-transparent" />
                <div className="relative flex items-center justify-between gap-2">
                  <div className="w-10 h-10 rounded-2xl bg-white/15 backdrop-blur-md flex items-center justify-center border border-white/20 shadow-inner">
                    <Target className="w-[18px] h-[18px] text-white" />
                  </div>
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-white/15 text-white/95 border border-white/10 backdrop-blur-sm">
                    {displayStats.flaggedCount || 0} flagged
                  </span>
                </div>
                <div className="relative">
                  <p className="text-[11px] text-white/80 font-semibold truncate">
                    {hasDailyTargets ? "Target Met" : "No daily target"}
                  </p>
                  <h3 className="text-[34px] font-black tracking-[-0.04em] tabular-nums text-white leading-none mt-1">
                    {hasDailyTargets
                      ? `${displayStats.targetCompletionRate || 0}%`
                      : "N/A"}
                  </h3>
                </div>
              </div>
              )}
            </div>
          </div>
          )}

          {/* CARD 5: WORKER DAILY SUBMISSION & TARGET MONITOR TABLE */}
          {(isSuperAdmin || isManager) && (
            <div className="bg-white/95 rounded-[26px] border border-white shadow-[0_18px_52px_-34px_rgba(15,23,42,0.24)] ring-1 ring-slate-200/70 overflow-hidden mt-1 order-5 xl:order-none xl:col-span-8 xl:row-start-3">
              <div className="p-5 md:p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-indigo-50 text-[#4E6BFF] border border-indigo-100 flex items-center justify-center">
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

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative w-full sm:w-56">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="search"
                      placeholder="Search workers..."
                      value={searchTerm}
                      onChange={(e) => {
                        setSearchTerm(e.target.value);
                        setWorkerMonitorPage(0);
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50/80 py-2.5 pl-9 pr-3 text-xs font-medium text-slate-700 outline-none transition focus:border-indigo-300 focus:bg-white focus:ring-4 focus:ring-indigo-500/10"
                    />
                  </div>
                  <button
                    onClick={() => setIsAddWorkerOpen(true)}
                    className="px-4 py-2.5 bg-gradient-to-r from-[#4E6BFF] to-[#6D5DFB] hover:brightness-105 text-white text-xs font-bold rounded-xl transition-all shadow-md shadow-indigo-500/20 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Worker</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-separate border-spacing-x-0 border-spacing-y-2 text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50/80 text-slate-500 uppercase font-bold border-b border-slate-100 text-[10px] tracking-[0.12em]">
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
                  <tbody>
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
                      paginatedWorkerDailyList.map((w: any, index: number) => {
                        const workerIndex =
                          currentWorkerMonitorPage * workerMonitorPageSize +
                          index;
                        const color =
                          WORKER_MONITOR_COLORS[
                            workerIndex % WORKER_MONITOR_COLORS.length
                          ];
                        const hasDailyTarget =
                          Number(w.todayNewsTarget || 0) +
                            Number(w.todayVideoTarget || 0) >
                          0;
                        const completion = hasDailyTarget
                          ? Math.min(
                              100,
                              Math.max(
                                0,
                                Number(w.targetCompletionPercentage) || 0,
                              ),
                            )
                          : 0;
                        const isAllMet =
                          hasDailyTarget &&
                          (w.status === "TARGET_MET" || completion >= 100);

                        return (
                          <tr
                            key={w.workerId}
                            className={`bg-gradient-to-r text-white shadow-sm transition hover:brightness-110 ${color.row}`}
                          >
                            {/* Worker Name & Avatar */}
                            <td className="rounded-l-xl py-3.5 px-5">
                              <div className="flex items-center gap-3">
                                <div
                                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/25 bg-gradient-to-br text-xs font-bold text-white shadow-sm ${color.avatar}`}
                                >
                                  {w.name
                                    ? w.name.slice(0, 1).toUpperCase()
                                    : "W"}
                                </div>
                                <div>
                                  <p className="font-bold leading-tight text-white">
                                    {w.name}
                                  </p>
                                  <p className="mt-0.5 text-[11px] text-white/75">
                                    {w.email}
                                  </p>
                                </div>
                              </div>
                            </td>

                            {/* Department */}
                            <td className="py-3.5 px-4">
                              <span className="rounded-md border border-white/25 bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white">
                                {w.departmentName || "General Desk"}
                              </span>
                            </td>

                            {/* Today's News */}
                            <td className="py-3.5 px-4 text-center">
                              <div className="mx-auto inline-flex min-w-[72px] flex-col items-center rounded-xl border border-white/25 bg-white/15 px-3 py-1.5 shadow-sm">
                                <span className="text-base font-black leading-none tabular-nums text-white">
                                  {w.todayNewsCount}
                                </span>
                                <span className="mt-1 text-[10px] font-semibold leading-none text-white/75">
                                  of {w.todayNewsTarget}
                                </span>
                              </div>
                            </td>

                            {/* Today's Videos */}
                            <td className="py-3.5 px-4 text-center">
                              <div className="mx-auto inline-flex min-w-[72px] flex-col items-center rounded-xl border border-white/25 bg-white/15 px-3 py-1.5 shadow-sm">
                                <span className="text-base font-black leading-none tabular-nums text-white">
                                  {w.todayVideoCount}
                                </span>
                                <span className="mt-1 text-[10px] font-semibold leading-none text-white/75">
                                  of {w.todayVideoTarget}
                                </span>
                              </div>
                            </td>

                            {/* Progress Bar */}
                            <td className="py-3.5 px-4 text-center">
                              <div className="mx-auto max-w-[120px]">
                                {hasDailyTarget ? (
                                  <>
                                    <div className="mb-1 flex items-center justify-between text-[11px] font-bold text-white">
                                      <span>{completion}%</span>
                                      <span className="font-normal text-white/75">
                                        {Number(w.todayNewsCount || 0) +
                                          Number(w.todayVideoCount || 0)}
                                        /{Number(w.todayNewsTarget || 0) +
                                          Number(w.todayVideoTarget || 0)}
                                      </span>
                                    </div>
                                    <div className="h-2 w-full overflow-hidden rounded-full bg-black/20">
                                      <div
                                        className={`h-full rounded-full transition-all duration-300 ${color.progress}`}
                                        style={{ width: `${completion}%` }}
                                      />
                                    </div>
                                  </>
                                ) : (
                                  <span className="inline-flex rounded-full border border-white/25 bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white/90">
                                    No target
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Status */}
                            <td className="py-3.5 px-4 text-center">
                              {!hasDailyTarget ? (
                                <span className="inline-flex items-center rounded-full border border-white/25 bg-white/15 px-2.5 py-1 text-[10px] font-bold text-white">
                                  Not assigned
                                </span>
                              ) : isAllMet ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-extrabold text-emerald-700">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Target Met
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-[10px] font-extrabold text-blue-700">
                                  <Clock className="h-3 w-3" />
                                  In Progress
                                </span>
                              )}
                            </td>

                            {/* Actions */}
                            <td className="rounded-r-xl py-3.5 px-5 text-right">
                              <button
                                onClick={() => openTargetModal(w)}
                                className="cursor-pointer rounded-lg border border-white/80 bg-white/80 px-3 py-2 text-[11px] font-bold text-slate-700 transition-colors hover:bg-white"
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
              {workerMonitorPageCount > 1 && (
                <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3">
                  <span className="text-[11px] font-medium text-slate-500">
                    Showing{" "}
                    {currentWorkerMonitorPage * workerMonitorPageSize + 1}-
                    {Math.min(
                      (currentWorkerMonitorPage + 1) * workerMonitorPageSize,
                      workerDailyList.length,
                    )}{" "}
                    of {workerDailyList.length}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      aria-label="Previous worker monitor page"
                      onClick={() =>
                        setWorkerMonitorPage(currentWorkerMonitorPage - 1)
                      }
                      disabled={currentWorkerMonitorPage === 0}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="min-w-10 text-center text-[11px] font-bold text-slate-600">
                      {currentWorkerMonitorPage + 1}/{workerMonitorPageCount}
                    </span>
                    <button
                      type="button"
                      aria-label="Next worker monitor page"
                      onClick={() =>
                        setWorkerMonitorPage(currentWorkerMonitorPage + 1)
                      }
                      disabled={
                        currentWorkerMonitorPage >= workerMonitorPageCount - 1
                      }
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="contents">
          {/* CARD 1: IN PROGRESS (ADMIN & MANAGER ONLY - REAL USER DATA ONLY) */}
          {(isSuperAdmin || isManager) && (
            <div className="bg-white/95 rounded-[26px] p-5 md:p-6 border border-white shadow-[0_18px_52px_-34px_rgba(15,23,42,0.24)] ring-1 ring-slate-200/70 flex flex-col justify-between order-3 xl:order-none xl:col-span-4 xl:row-start-1">
              <div>
                <div className="flex items-center justify-between mb-5">
                  <div className="flex items-center gap-2">
                    <span className="w-9 h-9 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center">
                      <Clock className="w-4 h-4 text-[#4E6BFF]" />
                    </span>
                    <h4 className="font-extrabold text-slate-900 text-base tracking-tight">
                      In Progress
                    </h4>
                  </div>
                  <Link
                    href="/workers"
                    className="px-3 py-2 bg-indigo-50 hover:bg-indigo-100 text-[#3D50BD] text-[11px] font-bold rounded-xl transition-colors"
                  >
                    View all
                  </Link>
                </div>

                {/* Progress items: REAL WORKER SUBMISSIONS ONLY */}
                <div className="space-y-3">
                  {inProgressWorkers.length > 0 ? (
                    inProgressWorkers.map((w: any, index: number) => {
                      const color = IN_PROGRESS_COLORS[
                        index % IN_PROGRESS_COLORS.length
                      ];
                      const hasDailyTarget =
                        Number(w.todayNewsTarget || 0) +
                          Number(w.todayVideoTarget || 0) >
                        0;
                      const completion = hasDailyTarget
                        ? Math.min(
                            100,
                            Math.max(
                              0,
                              Number(w.targetCompletionPercentage) || 0,
                            ),
                          )
                        : 0;
                      return (
                        <div
                          key={w.workerId || index}
                          className={`group relative isolate overflow-hidden rounded-[20px] bg-gradient-to-br p-3.5 text-white shadow-[0_10px_24px_-16px_rgba(15,23,42,0.6)] ring-1 ring-white/15 transition-all duration-200 hover:-translate-y-0.5 ${color.gradient}`}
                        >
                          <div
                            className={`pointer-events-none absolute -right-5 -top-6 h-20 w-20 rounded-full blur-2xl ${color.glow}`}
                          />
                          <div className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/45 to-transparent" />
                          <div className="relative space-y-3">
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span
                                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/20 bg-white/15 text-xs font-bold text-white shadow-inner backdrop-blur-md"
                                >
                                  {w.name?.charAt(0)?.toUpperCase() || "W"}
                                </span>
                                <span className="truncate text-sm font-semibold text-white">
                                  {w.name}
                                </span>
                              </div>
                              {hasDailyTarget ? (
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2 py-1 text-xs font-semibold tabular-nums text-white">
                                  {completion}%
                                  <span className="text-[10px] font-medium text-white/70">
                                    done
                                  </span>
                                </span>
                              ) : (
                                <span className="shrink-0 rounded-full border border-white/15 bg-white/10 px-2 py-1 text-[10px] font-medium text-white/75">
                                  No target
                                </span>
                              )}
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div className="min-w-0 rounded-xl border border-white/10 bg-white/10 px-2.5 py-2">
                                <div className="flex items-center gap-1.5 text-[10px] font-medium text-white/75">
                                  <FileText className="h-3.5 w-3.5 shrink-0" />
                                  <span>News</span>
                                </div>
                                <div className="mt-1 text-sm font-bold tabular-nums text-white">
                                  {w.todayNewsCount || 0}
                                  <span className="ml-1 text-xs font-medium text-white/65">
                                    / {w.todayNewsTarget || 0}
                                  </span>
                                </div>
                              </div>
                              <div className="min-w-0 rounded-xl border border-white/10 bg-white/10 px-2.5 py-2">
                                <div className="flex items-center gap-1.5 text-[10px] font-medium text-white/75">
                                  <Video className="h-3.5 w-3.5 shrink-0" />
                                  <span>Videos</span>
                                </div>
                                <div className="mt-1 text-sm font-bold tabular-nums text-white">
                                  {w.todayVideoCount || 0}
                                  <span className="ml-1 text-xs font-medium text-white/65">
                                    / {w.todayVideoTarget || 0}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {hasDailyTarget && (
                              <div
                                role="progressbar"
                                aria-label={`${w.name} daily target completion`}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-valuenow={completion}
                                className="h-1.5 w-full overflow-hidden rounded-full bg-white/20"
                              >
                                <div
                                  className="h-full rounded-full bg-white/90 transition-[width] duration-300"
                                  style={{ width: `${completion}%` }}
                                />
                              </div>
                            )}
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
                        Worker progress will appear here once they are active.
                      </p>
                    </div>
                  )}
                </div>
                {inProgressPageCount > 1 && (
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                    <span className="text-xs font-medium text-slate-500">
                      Showing {currentInProgressPage * inProgressPageSize + 1}-
                      {Math.min(
                        (currentInProgressPage + 1) * inProgressPageSize,
                        workersProgressList.length,
                      )}{" "}
                      of {workersProgressList.length}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label="Previous page"
                        onClick={() =>
                          setInProgressPage(currentInProgressPage - 1)
                        }
                        disabled={currentInProgressPage === 0}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Next page"
                        onClick={() =>
                          setInProgressPage(currentInProgressPage + 1)
                        }
                        disabled={
                          currentInProgressPage >= inProgressPageCount - 1
                        }
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

            </div>
          )}

          {/* FOR WORKERS ONLY: QUICK SUBMISSION CARD */}
          {isWorker && (
            <div className="order-3 flex flex-col gap-5 xl:order-none xl:col-span-4 xl:row-start-1">
              <div className="relative isolate h-fit self-start overflow-hidden rounded-[26px] border border-indigo-100 bg-gradient-to-br from-white via-white to-indigo-50/80 p-5 shadow-[0_20px_50px_-32px_rgba(63,93,247,0.35)] ring-1 ring-white md:p-6">
                <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-indigo-200/35 blur-3xl" />
                <div className="relative">
                  <div className="mb-2 flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-[#5574FF] to-[#343182] text-white shadow-lg shadow-indigo-500/25">
                      <Target className="h-[18px] w-[18px]" />
                    </div>
                    <div>
                      <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-indigo-500">
                        Worker tools
                      </p>
                      <h4 className="text-base font-extrabold tracking-tight text-slate-900">
                        Daily Production
                      </h4>
                    </div>
                  </div>
                  <p className="mb-5 text-xs leading-relaxed text-slate-500">
                    Submit news articles and video links to meet your daily
                    production target. Valid submissions are auto-verified in real
                    time.
                  </p>

                  <div className="space-y-3">
                    <Link
                      href="/submissions/news?submit=1"
                      className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#5574FF] to-[#3D5AF1] px-4 py-3.5 text-center text-xs font-bold text-white shadow-lg shadow-blue-500/25 transition-all hover:-translate-y-0.5 hover:shadow-xl hover:shadow-blue-500/30 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blue-200"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Submit News Article</span>
                    </Link>

                    <Link
                      href="/submissions/videos"
                      className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#9865FF] to-[#6424D3] px-4 py-3.5 text-center text-xs font-bold text-white shadow-lg shadow-purple-500/25 transition-all hover:-translate-y-0.5 hover:shadow-xl hover:shadow-purple-500/30 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-purple-200"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Submit Facebook Video</span>
                    </Link>
                  </div>
                </div>
              </div>

              <section
                aria-labelledby="worker-leaderboard-heading"
                className="overflow-hidden rounded-[26px] border border-white bg-white/95 p-4 shadow-[0_18px_52px_-34px_rgba(15,23,42,0.24)] ring-1 ring-slate-200/70 sm:p-5"
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-100 bg-gradient-to-br from-amber-50 to-orange-100 text-amber-600">
                      <Trophy className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[9px] font-extrabold uppercase tracking-[0.14em] text-indigo-500">
                        Team rankings
                      </p>
                      <h4 id="worker-leaderboard-heading" className="truncate text-sm font-extrabold text-slate-900">
                        Leaderboard
                      </h4>
                    </div>
                  </div>
                  <Link
                    href="/performance"
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-[10px] font-bold text-indigo-600 transition hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                  >
                    View all
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>

                {loading ? (
                  <div className="grid grid-cols-2 gap-2" aria-label="Loading leaderboard">
                    {[0, 1, 2].map((item) => (
                      <div
                        key={item}
                        className={`h-28 animate-pulse rounded-2xl bg-slate-50 ${
                          item === 0 ? "col-span-2 mx-auto w-full max-w-[190px]" : ""
                        }`}
                      />
                    ))}
                  </div>
                ) : topPerformers.length > 0 ? (
                  <ol className="grid grid-cols-2 items-stretch gap-2">
                    {topPerformers.slice(0, 3).map((performer: any) => {
                      const isLeader = performer.rank === 1;
                      const isSecondPlaceOnly = topPerformers.length === 2 && performer.rank === 2;
                      const initials = performer.name
                        .trim()
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((part: string) => part[0])
                        .join("")
                        .toUpperCase();

                      return (
                        <li
                          key={performer.workerId}
                          className={`relative flex min-h-28 flex-col items-center justify-center overflow-hidden rounded-2xl border p-3 text-center transition hover:-translate-y-0.5 ${
                            isLeader
                              ? "col-span-2 mx-auto w-full max-w-[190px] border-indigo-300 bg-gradient-to-br from-[#101735] via-[#1B2860] to-[#3556E8] text-white shadow-lg shadow-indigo-900/15"
                              : isSecondPlaceOnly
                                ? "col-span-2 mx-auto w-full max-w-[190px] border-sky-200 bg-gradient-to-br from-sky-50 to-white text-slate-800"
                                : performer.rank === 2
                                  ? "mx-auto w-full max-w-[200px] border-sky-200 bg-gradient-to-br from-sky-50 to-white text-slate-800"
                                  : "mx-auto w-full max-w-[200px] border-violet-200 bg-gradient-to-br from-violet-50 to-white text-slate-800"
                          }`}
                        >
                          <span className={`absolute left-2.5 top-2.5 rounded-full px-2 py-1 text-[9px] font-extrabold ${
                            isLeader
                              ? "bg-amber-300/20 text-amber-100 ring-1 ring-amber-200/30"
                              : performer.rank === 2
                                ? "bg-sky-100 text-sky-700"
                                : "bg-violet-100 text-violet-700"
                          }`}>
                            #{performer.rank}
                          </span>
                          <span className={`mt-3 flex h-9 w-9 items-center justify-center overflow-hidden rounded-full text-[10px] font-extrabold ${
                            isLeader
                              ? "bg-white/15 text-white ring-1 ring-white/25"
                              : performer.rank === 2
                                ? "bg-sky-200 text-sky-800"
                                : "bg-violet-200 text-violet-800"
                          }`}>
                            {performer.avatarUrl ? (
                              <img src={performer.avatarUrl} alt="" className="h-full w-full object-cover" />
                            ) : initials}
                          </span>
                          <p className={`mt-1.5 w-full truncate text-[11px] font-extrabold ${
                            isLeader ? "text-white" : "text-slate-800"
                          }`}>
                            {performer.name}
                          </p>
                          <p className={`mt-0.5 text-[10px] font-bold ${
                            isLeader ? "text-indigo-100" : "text-indigo-700"
                          }`}>
                            {performer.totalWorks} works
                          </p>
                          <p className={`text-[9px] ${
                            isLeader ? "text-white/70" : "text-slate-500"
                          }`}>
                            {performer.newsCount} news · {performer.videoCount} videos
                          </p>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <p className="rounded-xl bg-slate-50 px-3 py-4 text-center text-[11px] leading-5 text-slate-500">
                    Team rankings will appear after submissions are recorded.
                  </p>
                )}
              </section>
            </div>
          )}

          {/* CARD 2: WORKER TARGET COMPLETION GAUGE & RATES */}
          {!isWorker && (
          <div className="bg-white/95 rounded-[26px] p-5 md:p-6 border border-white shadow-[0_18px_52px_-34px_rgba(15,23,42,0.24)] ring-1 ring-slate-200/70 order-4 xl:order-none xl:col-span-4 xl:row-start-3">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#5574FF] to-[#2D49D8] text-white shadow-md shadow-blue-900/20">
                  <Target className="h-4 w-4" />
                </div>
                <div>
                  <h4 className="font-extrabold text-slate-900 text-base tracking-tight">
                    Target Completion
                  </h4>
                  <p className="text-[11px] text-slate-500 font-medium">
                    Worker individual completion rate
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-white px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#5574FF] to-[#2D49D8] shadow-sm">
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
                  {averageTargetCompletion === null
                    ? "N/A"
                    : `${averageTargetCompletion}%`}
                </span>
                <span className="text-xs text-slate-500 font-bold mt-1">
                  {hasCompletionTargets ? "Average Met" : "No targets"}
                </span>
              </div>
            </div>

            {/* Bottom Worker Completion List (K Koto % Complete Korse) */}
            <div className="space-y-2.5 mt-6 pt-5 border-t border-slate-100">
              {workerProgressEntries.length === 0 ? (
                <div className="py-2 text-center text-slate-400 text-xs font-semibold">
                  No workers assigned yet.
                </div>
              ) : (
                <>
                  {paginatedTargetCompletionWorkers.map(
                    (w: any, idx: number) => {
                      const workerIndex =
                        currentTargetCompletionPage * targetCompletionPageSize +
                        idx;
                      const workerColor =
                        WORKER_COLORS[workerIndex % WORKER_COLORS.length];
                      const color =
                        IN_PROGRESS_COLORS[
                          workerIndex % IN_PROGRESS_COLORS.length
                        ];
                      const totalDone =
                        (Number(w.todayNewsCount) || 0) +
                        (Number(w.todayVideoCount) || 0);
                      const totalTarget =
                        (Number(w.todayNewsTarget) || 0) +
                        (Number(w.todayVideoTarget) || 0);
                      const hasTarget = totalTarget > 0;
                      const completion = hasTarget
                        ? Math.min(
                            100,
                            Math.round(
                              (Math.max(0, totalDone) / totalTarget) * 100,
                            ),
                          )
                        : null;

                      return (
                        <div
                          key={w.workerId || idx}
                          className={`rounded-xl bg-gradient-to-r px-3 py-2.5 text-white shadow-sm transition hover:brightness-110 ${color.gradient}`}
                        >
                          <div className="flex items-center justify-between text-xs">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0 ring-2 ring-white/35"
                                style={{ backgroundColor: workerColor }}
                              />
                              <span className="font-bold text-white truncate">
                                {w.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-[11px] text-white/75 font-medium">
                                {hasTarget
                                  ? `${totalDone}/${totalTarget} works`
                                  : `${totalDone} works`}
                              </span>
                              <span className="font-extrabold text-white px-2 py-0.5 rounded-md border border-white/25 bg-white/15 text-[11px]">
                                {hasTarget ? `${completion}%` : "No target"}
                              </span>
                            </div>
                          </div>

                          {hasTarget && (
                            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/20">
                              <div
                                className="h-full rounded-full transition-all duration-300"
                                style={{
                                  backgroundColor: workerColor,
                                  width: `${completion}%`,
                                }}
                              />
                            </div>
                          )}
                        </div>
                      );
                    },
                  )}
                  {targetCompletionPageCount > 1 && (
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[10px] font-medium text-slate-500">
                        Showing{" "}
                        {currentTargetCompletionPage *
                          targetCompletionPageSize +
                          1}
                        -
                        {Math.min(
                          (currentTargetCompletionPage + 1) *
                            targetCompletionPageSize,
                          workerProgressEntries.length,
                        )}{" "}
                        of {workerProgressEntries.length}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label="Previous target completion page"
                          onClick={() =>
                            setTargetCompletionPage(
                              currentTargetCompletionPage - 1,
                            )
                          }
                          disabled={currentTargetCompletionPage === 0}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ChevronLeft className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-8 text-center text-[10px] font-bold text-slate-600">
                          {currentTargetCompletionPage + 1}/
                          {targetCompletionPageCount}
                        </span>
                        <button
                          type="button"
                          aria-label="Next target completion page"
                          onClick={() =>
                            setTargetCompletionPage(
                              currentTargetCompletionPage + 1,
                            )
                          }
                          disabled={
                            currentTargetCompletionPage >=
                            targetCompletionPageCount - 1
                          }
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-indigo-50 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
          )}
        </div>
      </div>

      {/* ============================================================== */}
      {/* MODAL: ASSIGN DAILY TARGET                                     */}
      {/* ============================================================== */}
      {targetModalOpen && selectedWorker && (
        <div className="fixed inset-0 bg-slate-950/45 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-[28px] max-w-md w-full p-6 shadow-[0_28px_90px_-28px_rgba(15,23,42,0.5)] border border-white animate-in fade-in zoom-in-95">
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
        <div className="fixed inset-0 bg-slate-950/45 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-[28px] max-w-md w-full p-6 shadow-[0_28px_90px_-28px_rgba(15,23,42,0.5)] border border-white animate-in fade-in zoom-in-95">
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
        <div className="fixed inset-0 bg-slate-950/45 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-[28px] max-w-md w-full p-6 shadow-[0_28px_90px_-28px_rgba(15,23,42,0.5)] border border-white animate-in fade-in zoom-in-95">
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
        <div className="fixed inset-0 bg-slate-950/45 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-[28px] max-w-md w-full p-6 shadow-[0_28px_90px_-28px_rgba(15,23,42,0.5)] border border-white animate-in fade-in zoom-in-95">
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
