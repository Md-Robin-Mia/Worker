"use client";

import React, { useState, useEffect } from "react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Link } from "@/i18n/routing";
import {
  formatDateInBangladesh,
  calculateTargetCompletion,
  aggregateTargetCompletion,
} from "@newswork/shared";
import PageHero from "@/components/layout/PageHero";
import { AdminTargetMissCard } from "@/components/targets/AdminTargetMissCard";
import { UserAvatar } from "@/components/profile/UserAvatar";
import {
  Users,
  FileText,
  Video,
  Trophy,
  ArrowRight,
  Plus,
  BarChart2,
  X,
  Target,
  Clock,
  ChevronLeft,
  ChevronRight,
  Search,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  RefreshCw,
  Crown,
  Medal,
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

const WORKER_COLORS = [
  "#4664F9",
  "#7C3AED",
  "#10B981",
  "#F43F5E",
  "#0EA5E9",
  "#EA580C",
];

const WORKER_CARD_THEMES = [
  {
    card: "relative overflow-hidden border-white/35 bg-gradient-to-br from-[#5A77FF]/95 via-[#4664F9]/95 to-[#304EE0]/95 text-white shadow-[0_12px_28px_-10px_rgba(70,100,249,0.55),inset_0_1px_1px_rgba(255,255,255,0.5)] backdrop-blur-xl hover:from-[#6480FF] hover:to-[#3957E8]",
    avatar: "border border-white/35 bg-white/20 text-white backdrop-blur-md shadow-inner",
    badge: "border border-white/30 bg-white/20 text-white backdrop-blur-md",
    track: "bg-white/25",
    row: "bg-gradient-to-r from-[#5A77FF]/95 via-[#4664F9]/95 to-[#304EE0]/95 text-white shadow-[0_8px_20px_-8px_rgba(70,100,249,0.5)] hover:from-[#6480FF] hover:to-[#3957E8]",
    dept: "border-white/30 bg-white/20 text-white backdrop-blur-md",
    btnHover: "hover:bg-white hover:text-[#304EE0]",
  },
  {
    card: "relative overflow-hidden border-white/35 bg-gradient-to-br from-[#9D7BFF]/95 via-[#7C3AED]/95 to-[#5B21B6]/95 text-white shadow-[0_12px_28px_-10px_rgba(124,58,237,0.55),inset_0_1px_1px_rgba(255,255,255,0.5)] backdrop-blur-xl hover:from-[#A78BFA] hover:to-[#6D28D9]",
    avatar: "border border-white/35 bg-white/20 text-white backdrop-blur-md shadow-inner",
    badge: "border border-white/30 bg-white/20 text-white backdrop-blur-md",
    track: "bg-white/25",
    row: "bg-gradient-to-r from-[#9D7BFF]/95 via-[#7C3AED]/95 to-[#5B21B6]/95 text-white shadow-[0_8px_20px_-8px_rgba(124,58,237,0.5)] hover:from-[#A78BFA] hover:to-[#6D28D9]",
    dept: "border-white/30 bg-white/20 text-white backdrop-blur-md",
    btnHover: "hover:bg-white hover:text-[#5B21B6]",
  },
  {
    card: "relative overflow-hidden border-white/35 bg-gradient-to-br from-[#2DD4BF]/95 via-[#10B981]/95 to-[#047857]/95 text-white shadow-[0_12px_28px_-10px_rgba(16,185,129,0.55),inset_0_1px_1px_rgba(255,255,255,0.5)] backdrop-blur-xl hover:from-[#34D399] hover:to-[#059669]",
    avatar: "border border-white/35 bg-white/20 text-white backdrop-blur-md shadow-inner",
    badge: "border border-white/30 bg-white/20 text-white backdrop-blur-md",
    track: "bg-white/25",
    row: "bg-gradient-to-r from-[#2DD4BF]/95 via-[#10B981]/95 to-[#047857]/95 text-white shadow-[0_8px_20px_-8px_rgba(16,185,129,0.5)] hover:from-[#34D399] hover:to-[#059669]",
    dept: "border-white/30 bg-white/20 text-white backdrop-blur-md",
    btnHover: "hover:bg-white hover:text-[#047857]",
  },
  {
    card: "relative overflow-hidden border-white/35 bg-gradient-to-br from-[#FB7185]/95 via-[#F43F5E]/95 to-[#BE123C]/95 text-white shadow-[0_12px_28px_-10px_rgba(244,63,94,0.55),inset_0_1px_1px_rgba(255,255,255,0.5)] backdrop-blur-xl hover:from-[#FDA4AF] hover:to-[#E11D48]",
    avatar: "border border-white/35 bg-white/20 text-white backdrop-blur-md shadow-inner",
    badge: "border border-white/30 bg-white/20 text-white backdrop-blur-md",
    track: "bg-white/25",
    row: "bg-gradient-to-r from-[#FB7185]/95 via-[#F43F5E]/95 to-[#BE123C]/95 text-white shadow-[0_8px_20px_-8px_rgba(244,63,94,0.5)] hover:from-[#FDA4AF] hover:to-[#E11D48]",
    dept: "border-white/30 bg-white/20 text-white backdrop-blur-md",
    btnHover: "hover:bg-white hover:text-[#BE123C]",
  },
  {
    card: "relative overflow-hidden border-white/35 bg-gradient-to-br from-[#38BDF8]/95 via-[#0EA5E9]/95 to-[#0369A1]/95 text-white shadow-[0_12px_28px_-10px_rgba(14,165,233,0.55),inset_0_1px_1px_rgba(255,255,255,0.5)] backdrop-blur-xl hover:from-[#7DD3FC] hover:to-[#0284C7]",
    avatar: "border border-white/35 bg-white/20 text-white backdrop-blur-md shadow-inner",
    badge: "border border-white/30 bg-white/20 text-white backdrop-blur-md",
    track: "bg-white/25",
    row: "bg-gradient-to-r from-[#38BDF8]/95 via-[#0EA5E9]/95 to-[#0369A1]/95 text-white shadow-[0_8px_20px_-8px_rgba(14,165,233,0.5)] hover:from-[#7DD3FC] hover:to-[#0284C7]",
    dept: "border-white/30 bg-white/20 text-white backdrop-blur-md",
    btnHover: "hover:bg-white hover:text-[#0369A1]",
  },
  {
    card: "relative overflow-hidden border-white/35 bg-gradient-to-br from-[#FB923C]/95 via-[#EA580C]/95 to-[#C2410C]/95 text-white shadow-[0_12px_28px_-10px_rgba(234,88,12,0.55),inset_0_1px_1px_rgba(255,255,255,0.5)] backdrop-blur-xl hover:from-[#FDBA74] hover:to-[#EA580C]",
    avatar: "border border-white/35 bg-white/20 text-white backdrop-blur-md shadow-inner",
    badge: "border border-white/30 bg-white/20 text-white backdrop-blur-md",
    track: "bg-white/25",
    row: "bg-gradient-to-r from-[#FB923C]/95 via-[#EA580C]/95 to-[#C2410C]/95 text-white shadow-[0_8px_20px_-8px_rgba(234,88,12,0.5)] hover:from-[#FDBA74] hover:to-[#EA580C]",
    dept: "border-white/30 bg-white/20 text-white backdrop-blur-md",
    btnHover: "hover:bg-white hover:text-[#C2410C]",
  },
];

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth();

  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [statsReloadKey, setStatsReloadKey] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [inProgressPage, setInProgressPage] = useState(0);
  const [workerMonitorPage, setWorkerMonitorPage] = useState(0);
  const [targetCompletionPage, setTargetCompletionPage] = useState(0);
  const [overviewTab, setOverviewTab] = useState<
    "daily" | "weekly" | "monthly" | "yearly"
  >("daily");

  // Add Worker Modal state
  const [isAddWorkerOpen, setIsAddWorkerOpen] = useState(false);
  const [workerName, setWorkerName] = useState("");
  const [workerEmail, setWorkerEmail] = useState("");
  const [workerPass, setWorkerPass] = useState("Worker@123456");

  // Assign Target Modal state
  const [targetModalOpen, setTargetModalOpen] = useState(false);
  const [selectedWorker, setSelectedWorker] = useState<any>(null);
  const [newsTargetInput, setNewsTargetInput] = useState(10);
  const [videoTargetInput, setVideoTargetInput] = useState(5);
  const [targetError, setTargetError] = useState<string | null>(null);
  const [isTargetSubmitting, setIsTargetSubmitting] = useState(false);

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
      setStatsError(null);
      try {
        const res = await apiRequest("/dashboard/stats");
        if (!active) return;
        if (res.success && res.data) {
          setStats(res.data);
        } else {
          setStatsError(res.message || "Could not load dashboard metrics.");
        }
      } catch (err: any) {
        if (active) {
          setStatsError(err?.message || "Could not load dashboard metrics.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void fetchStats();
    return () => {
      active = false;
    };
  }, [authLoading, statsReloadKey, user?.id]);

  // Automatically reload dashboard when crossing midnight in Asia/Dhaka (12:00 AM)
  useEffect(() => {
    if (authLoading || !user) return;
    let activeDate = formatDateInBangladesh();
    const interval = setInterval(() => {
      const nowDate = formatDateInBangladesh();
      if (nowDate !== activeDate) {
        activeDate = nowDate;
        setStatsReloadKey((k) => k + 1);
      }
    }, 30000);
    return () => clearInterval(interval);
  }, [authLoading, user?.id]);

  // Reload dashboard when any user updates their profile picture or name
  useEffect(() => {
    const onProfileUpdated = () => setStatsReloadKey((k) => k + 1);
    window.addEventListener("newswork:profile-updated", onProfileUpdated);
    return () =>
      window.removeEventListener("newswork:profile-updated", onProfileUpdated);
  }, []);

  // Escape key closes open modals
  useEffect(() => {
    if (!targetModalOpen && !isAddWorkerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setTargetModalOpen(false);
        setIsAddWorkerOpen(false);
        setTargetError(null);
        setModalError(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [targetModalOpen, isAddWorkerOpen]);

  const handleCreateWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setIsModalSubmitting(true);
    try {
      const res = await apiRequest("/users", {
        method: "POST",
        body: JSON.stringify({
          name: workerName.trim(),
          email: workerEmail.trim().toLowerCase(),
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
  const workerMonitorPageSize = 5;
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

  // Overview Analytics for Daily, Weekly, Monthly, Yearly
  const overviewChartData: Array<{
    name: string;
    news: number;
    videos: number;
    target: number;
    newsTarget?: number;
    videoTarget?: number;
  }> = displayStats.overviewAnalytics?.[overviewTab] || [];

  const currentBucket =
    overviewChartData.length > 0
      ? overviewChartData[overviewChartData.length - 1]
      : { name: "", news: 0, videos: 0, target: 0 };

  const overviewTotals =
    overviewTab === "daily"
      ? {
          news: isWorker
            ? Number(displayStats.todayNewsCount ?? currentBucket.news ?? 0)
            : Number(displayStats.todayNews ?? currentBucket.news ?? 0),
          videos: isWorker
            ? Number(displayStats.todayVideoCount ?? currentBucket.videos ?? 0)
            : Number(displayStats.todayVideos ?? currentBucket.videos ?? 0),
          target: Math.max(
            Number(currentBucket.target || 0),
            Number(dailyTargetTotal || 0),
          ),
        }
      : {
          news: Number(currentBucket.news || 0),
          videos: Number(currentBucket.videos || 0),
          target: Number(currentBucket.target || 0),
        };

  const activePeriodLabel =
    overviewTab === "daily"
      ? `Today (${currentBucket.name || formatDateInBangladesh()})`
      : overviewTab === "weekly"
        ? `This Week (${currentBucket.name || "7 days"})`
        : overviewTab === "monthly"
          ? `This Month (${currentBucket.name || "Current"})`
          : `This Year (${currentBucket.name || new Date().getFullYear()})`;

  const overviewProduced = overviewTotals.news + overviewTotals.videos;

  let overviewAchievement = 0;
  let targetRemaining = Math.max(overviewTotals.target - overviewProduced, 0);
  let overviewTargetMet = false;

  if (overviewTab === "daily") {
    if (isWorker) {
      const workerDailyProgress = calculateTargetCompletion({
        newsCount: overviewTotals.news,
        newsTarget: Number(displayStats.todayNewsTarget) || 0,
        videoCount: overviewTotals.videos,
        videoTarget: Number(displayStats.todayVideoTarget) || 0,
      });
      overviewAchievement = workerDailyProgress.completionPercentage;
      targetRemaining =
        workerDailyProgress.remainingNews + workerDailyProgress.remainingVideos;
      overviewTargetMet = workerDailyProgress.targetMet;
    } else if ((displayStats.dailyWorkersProgress || []).length > 0) {
      const aggDailyProgress = aggregateTargetCompletion(
        (displayStats.dailyWorkersProgress || []).map((worker: any) => ({
          newsCount: Number(worker.todayNewsCount) || 0,
          newsTarget: Number(worker.todayNewsTarget) || 0,
          videoCount: Number(worker.todayVideoCount) || 0,
          videoTarget: Number(worker.todayVideoTarget) || 0,
        })),
      );
      overviewAchievement = aggDailyProgress.completionPercentage;
      targetRemaining = Math.max(
        aggDailyProgress.totalTarget - aggDailyProgress.cappedCompleted,
        0,
      );
      overviewTargetMet = aggDailyProgress.allTargetsMet;
    } else if (overviewTotals.target > 0) {
      overviewAchievement = Math.min(
        100,
        Math.round((overviewProduced / overviewTotals.target) * 100),
      );
      overviewTargetMet = targetRemaining === 0;
    }
  } else if (
    currentBucket.newsTarget !== undefined &&
    currentBucket.videoTarget !== undefined
  ) {
    const bucketProgress = calculateTargetCompletion({
      newsCount: overviewTotals.news,
      newsTarget: Number(currentBucket.newsTarget) || 0,
      videoCount: overviewTotals.videos,
      videoTarget: Number(currentBucket.videoTarget) || 0,
    });
    overviewAchievement = bucketProgress.completionPercentage;
    targetRemaining =
      bucketProgress.remainingNews + bucketProgress.remainingVideos;
    overviewTargetMet = bucketProgress.targetMet;
  } else if (overviewTotals.target > 0) {
    overviewAchievement = Math.min(
      100,
      Math.round((overviewProduced / overviewTotals.target) * 100),
    );
    overviewTargetMet = targetRemaining === 0;
  }

  const newsSharePct =
    overviewProduced > 0
      ? Math.round((overviewTotals.news / overviewProduced) * 100)
      : 0;
  const videoSharePct =
    overviewProduced > 0
      ? Math.round((overviewTotals.videos / overviewProduced) * 100)
      : 0;
  const attainmentLabel =
    overviewTotals.target === 0
      ? "No quota"
      : overviewTargetMet
        ? "Achieved"
        : overviewAchievement >= 50
          ? "On track"
          : "In progress";

  // Restored vibrant gradient colors for the Production Overview KPI cards as requested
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
          ? overviewTargetMet && targetRemaining === 0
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
          ? `${overviewProduced}/${overviewTotals.target} target progress`
          : "Awaiting period target",
      badge: attainmentLabel,
      progress: overviewAchievement,
      icon: Trophy,
      cardGradient:
        overviewTotals.target > 0 && overviewTargetMet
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

  const targetProgressSummary = aggregateTargetCompletion(
    workerProgressEntries.map((worker: any) => ({
      newsCount: Number(worker.todayNewsCount) || 0,
      newsTarget: Number(worker.todayNewsTarget) || 0,
      videoCount: Number(worker.todayVideoCount) || 0,
      videoTarget: Number(worker.todayVideoTarget) || 0,
    })),
  );

  const hasCompletionTargets = targetProgressSummary.hasTarget;
  const averageTargetCompletion = hasCompletionTargets
    ? targetProgressSummary.completionPercentage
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

  const getWorkerGaugeData = () => {
    if (!hasCompletionTargets) {
      return [{ name: "No targets assigned", value: 100, color: "#E2E8F0" }];
    }

    const segments: Array<{ name: string; value: number; color: string }> = [];
    let totalCompleted = 0;
    let totalTarget = 0;

    workerProgressEntries.forEach((w: any, idx: number) => {
      const progress = calculateTargetCompletion({
        newsCount: Number(w.todayNewsCount) || 0,
        newsTarget: Number(w.todayNewsTarget) || 0,
        videoCount: Number(w.todayVideoCount) || 0,
        videoTarget: Number(w.todayVideoTarget) || 0,
      });
      if (!progress.hasTarget) return;

      totalCompleted += progress.cappedCompleted;
      totalTarget += progress.totalTarget;
      if (progress.cappedCompleted > 0) {
        segments.push({
          name: w.name,
          value: progress.cappedCompleted,
          color: WORKER_COLORS[idx % WORKER_COLORS.length],
        });
      }
    });

    const pending = Math.max(totalTarget - totalCompleted, 0);
    if (segments.length === 0) {
      return [{ name: "Remaining Target", value: totalTarget, color: "#E2E8F0" }];
    }

    if (pending > 0) {
      segments.push({
        name: "Remaining Target",
        value: pending,
        color: "#E2E8F0",
      });
    }

    return segments;
  };

  const donutGaugeData = getWorkerGaugeData();

  return (
    <div className="mx-auto max-w-[1600px] space-y-5 pb-16">
      <PageHero
        title={`Welcome back, ${user?.name || "Admin"}`}
        description="A clear view of your team's publishing output, daily targets, and newsroom momentum."
        eyebrow="Newsroom intelligence"
        icon={Sparkles}
      >
        {isWorker ? (
          <Link
            href="/submissions/news?submit=1"
            className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#14213D] shadow-sm transition hover:bg-blue-50 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Submit work</span>
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => {
              setModalError(null);
              setIsAddWorkerOpen(true);
            }}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-xs font-bold text-[#14213D] shadow-sm transition hover:bg-blue-50 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Add a worker</span>
          </button>
        )}
      </PageHero>

      {statsError && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 sm:flex-row sm:items-center sm:justify-between"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            {statsError}
          </span>
          <button
            type="button"
            onClick={() => setStatsReloadKey((k) => k + 1)}
            className="inline-flex items-center gap-1.5 self-start rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 sm:self-auto"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {feedbackMsg && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{feedbackMsg}</span>
          </div>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setFeedbackMsg("")}
            className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="contents">
          {/* CARD 1: OVERVIEW BAR CHART */}
          <div className="order-1 rounded-[26px] border border-white/80 bg-white/75 p-5 shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl md:p-6 xl:order-none xl:col-span-8 xl:row-start-1">
            <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex items-start gap-3">
                <div className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-indigo-100 bg-indigo-50 text-[#4E6BFF] sm:flex">
                  <BarChart2 className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-base font-extrabold tracking-tight text-slate-900">
                      Production overview
                    </h2>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      Live · Asia/Dhaka
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Production output and target allocation across your team ·{" "}
                    <span className="font-semibold text-slate-700">
                      {activePeriodLabel}
                    </span>
                  </p>
                </div>
              </div>

              {/* Segmented Timeframe Switcher */}
              <div className="inline-flex self-start rounded-xl border border-slate-200 bg-slate-50 p-1 sm:self-auto">
                {(["daily", "weekly", "monthly", "yearly"] as const).map(
                  (tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setOverviewTab(tab)}
                      className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-bold capitalize transition-all ${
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

            {/* Period KPI Summary Strip (Original Vibrant Gradient Cards) */}
            <div className="relative mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {overviewKpis.map((kpi) => {
                const Icon = kpi.icon;
                const clampedProgress = Math.max(
                  0,
                  Math.min(100, kpi.progress),
                );
                const radius = 14;
                const circumference = 2 * Math.PI * radius;
                const strokeDashoffset =
                  circumference - (clampedProgress / 100) * circumference;

                return (
                  <div
                    key={kpi.key}
                    className={`group relative flex min-h-[128px] flex-col justify-between overflow-hidden rounded-[22px] border border-white/30 bg-gradient-to-br p-3.5 text-white shadow-[0_18px_36px_-18px_rgba(23,37,84,0.48),inset_0_1px_1px_rgba(255,255,255,0.4)] backdrop-blur-xl transition-all duration-300 hover:-translate-y-0.5 hover:shadow-xl sm:p-4 ${kpi.cardGradient}`}
                  >
                    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent" />
                    <div className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/15 blur-xl transition-colors group-hover:bg-white/20" />
                    <div className="pointer-events-none absolute -bottom-8 -left-6 h-20 w-20 rounded-full bg-black/10 blur-xl" />

                    {/* Top row: Frosted Icon + Status Badge */}
                    <div className="relative flex items-center justify-between gap-2">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] border border-white/15 bg-white/15 backdrop-blur-md transition-transform duration-300 group-hover:scale-105">
                        <Icon className="h-[18px] w-[18px] text-white" />
                      </div>
                      <span className="whitespace-nowrap rounded-full border border-white/15 bg-white/15 px-2.5 py-0.5 text-[10px] font-bold text-white/95 backdrop-blur-sm">
                        {kpi.badge}
                      </span>
                    </div>

                    {/* Middle: Tabular Figure & Optional Radial Ring, then Full-width Label */}
                    <div className="relative mt-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-2xl font-black leading-none tracking-tight tabular-nums text-white sm:text-3xl">
                          {loading ? "—" : kpi.value}
                        </h3>

                        {kpi.showRing && (
                          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center">
                            <svg
                              className="h-9 w-9 -rotate-90"
                              viewBox="0 0 36 36"
                              aria-hidden="true"
                            >
                              <circle
                                cx="18"
                                cy="18"
                                r={radius}
                                fill="none"
                                stroke="rgba(255,255,255,0.22)"
                                strokeWidth="3.5"
                              />
                              <circle
                                cx="18"
                                cy="18"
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
                      <p className="mt-1.5 text-[11px] font-semibold leading-snug text-white/90">
                        {kpi.label}
                      </p>
                    </div>

                    {/* Bottom micro-progress bar & subtext */}
                    <div className="relative mt-2.5">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                        <div
                          className="h-full rounded-full bg-white transition-all duration-500"
                          style={{
                            width: `${clampedProgress > 0 ? Math.max(clampedProgress, 6) : 0}%`,
                          }}
                        />
                      </div>
                      <p className="mt-1.5 truncate text-[10px] font-medium text-white/75">
                        {kpi.subtext}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Recharts Grouped Bar Chart */}
            <div className="relative h-64 w-full">
              {loading ? (
                <div className="flex h-full w-full animate-pulse items-center justify-center rounded-xl bg-slate-50 text-xs font-semibold text-slate-400">
                  Loading analytics...
                </div>
              ) : (
                <>
                  {!hasOverviewActivity && (
                    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center">
                      <div className="rounded-xl border border-slate-200 bg-white/95 px-4 py-2.5 text-center shadow-sm">
                        <p className="text-xs font-bold text-slate-700">
                          No submissions or targets recorded for this {overviewTab} window yet
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          Bars update automatically as news, videos, and daily targets are saved.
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
                          const newsTargetVal = Number(
                            payload[0]?.payload?.newsTarget ?? NaN,
                          );
                          const videoTargetVal = Number(
                            payload[0]?.payload?.videoTarget ?? NaN,
                          );
                          const pct =
                            Number.isFinite(newsTargetVal) &&
                            Number.isFinite(videoTargetVal) &&
                            newsTargetVal + videoTargetVal > 0
                              ? calculateTargetCompletion({
                                  newsCount: newsVal,
                                  newsTarget: newsTargetVal,
                                  videoCount: videoVal,
                                  videoTarget: videoTargetVal,
                                }).completionPercentage
                              : targetVal > 0
                                ? Math.min(
                                    100,
                                    Math.round(
                                      ((newsVal + videoVal) / targetVal) * 100,
                                    ),
                                  )
                                : null;

                          return (
                            <div className="min-w-[175px] rounded-xl border border-slate-700 bg-[#14213D] px-3.5 py-2.5 text-xs text-white shadow-xl">
                              <div className="mb-2 flex items-center justify-between gap-3 border-b border-white/10 pb-1.5">
                                <span className="font-bold text-white">
                                  {label}
                                </span>
                                {pct !== null && (
                                  <span className="text-[10px] font-bold tabular-nums text-emerald-300">
                                    {pct}% met
                                  </span>
                                )}
                              </div>
                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-4">
                                  <span className="flex items-center gap-1.5 text-slate-300">
                                    <span className="h-2 w-2 rounded-full bg-[#4E6BFF]" />
                                    News Published
                                  </span>
                                  <span className="font-bold tabular-nums">
                                    {newsVal}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-4">
                                  <span className="flex items-center gap-1.5 text-slate-300">
                                    <span className="h-2 w-2 rounded-full bg-[#E11D48]" />
                                    Videos Uploaded
                                  </span>
                                  <span className="font-bold tabular-nums">
                                    {videoVal}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-4">
                                  <span className="flex items-center gap-1.5 text-slate-300">
                                    <span className="h-2 w-2 rounded-full bg-[#7C3AED]" />
                                    Target Goals
                                  </span>
                                  <span className="font-bold tabular-nums">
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
                        fill="#4E6BFF"
                        radius={[5, 5, 0, 0]}
                        maxBarSize={16}
                        name="News Published"
                      />
                      <Bar
                        dataKey="videos"
                        fill="#E11D48"
                        radius={[5, 5, 0, 0]}
                        maxBarSize={16}
                        name="Videos Uploaded"
                      />
                      <Bar
                        dataKey="target"
                        fill="#7C3AED"
                        radius={[5, 5, 0, 0]}
                        maxBarSize={16}
                        name="Target Goals"
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </>
              )}
            </div>

            {/* Bottom Legend */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs font-semibold text-slate-600">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-slate-50/70 px-3 py-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#4E6BFF]" />
                  News Published
                </span>
                <span className="inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-slate-50/70 px-3 py-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#E11D48]" />
                  Videos Uploaded
                </span>
                <span className="inline-flex items-center gap-2 rounded-full border border-slate-200/80 bg-slate-50/70 px-3 py-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#7C3AED]" />
                  Target Goals
                </span>
              </div>
              <span className="text-[11px] font-medium text-slate-400">
                Aggregated from approved submissions &amp; daily targets
              </span>
            </div>
          </div>

          {/* TODAY'S PRODUCTION SUMMARY (ADMIN & MANAGER) */}
          {!isWorker && (
            <div className="order-2 mt-0 space-y-3 xl:order-none xl:col-span-12 xl:row-start-2">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold tracking-tight text-slate-900">
                  Today&apos;s Production Summary
                </h2>
                <Link
                  href="/reports"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 whitespace-nowrap"
                >
                  View Reports
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
                <div className="relative overflow-hidden rounded-[22px] border border-white/30 bg-gradient-to-br from-[#172554] via-[#24418C] to-[#4E6BFF] p-4 text-white shadow-[0_18px_36px_-18px_rgba(23,37,84,0.55),inset_0_1px_1px_rgba(255,255,255,0.4)] backdrop-blur-xl sm:p-5">
                  <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent" />
                  <div className="pointer-events-none absolute -right-5 -top-5 h-20 w-20 rounded-full bg-white/10 blur-xl" />
                  <div className="relative flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-blue-100">Total Staff</span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-white backdrop-blur-md">
                      <Users className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="relative mt-3 text-3xl font-black leading-none tracking-tight tabular-nums text-white">
                    {loading ? "—" : (displayStats.totalWorkers || 0).toLocaleString()}
                  </p>
                  <p className="relative mt-1.5 text-[11px] font-medium text-blue-100/80">
                    {displayStats.activeWorkers ?? displayStats.totalWorkers ?? 0} active accounts
                  </p>
                </div>

                <div className="relative overflow-hidden rounded-[22px] border border-white/30 bg-gradient-to-br from-[#4E6BFF] via-[#3F5DF7] to-[#2F4EE8] p-4 text-white shadow-[0_18px_36px_-18px_rgba(63,93,247,0.5),inset_0_1px_1px_rgba(255,255,255,0.4)] backdrop-blur-xl sm:p-5">
                  <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent" />
                  <div className="pointer-events-none absolute -right-5 -top-5 h-20 w-20 rounded-full bg-white/15 blur-xl" />
                  <div className="relative flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-blue-100">Today News</span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-white backdrop-blur-md">
                      <FileText className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="relative mt-3 text-3xl font-black leading-none tracking-tight tabular-nums text-white">
                    {loading ? "—" : (displayStats.todayNews || 0).toLocaleString()}
                  </p>
                  <p className="relative mt-1.5 text-[11px] font-medium text-blue-100/80">
                    All-time {(displayStats.totalNews || 0).toLocaleString()} articles
                  </p>
                </div>

                <div className="relative overflow-hidden rounded-[22px] border border-white/30 bg-gradient-to-br from-[#F43F5E] via-[#E11D48] to-[#BE123C] p-4 text-white shadow-[0_18px_36px_-18px_rgba(225,29,72,0.5),inset_0_1px_1px_rgba(255,255,255,0.4)] backdrop-blur-xl sm:p-5">
                  <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent" />
                  <div className="pointer-events-none absolute -right-5 -top-5 h-20 w-20 rounded-full bg-white/15 blur-xl" />
                  <div className="relative flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-rose-100">Today Videos</span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-white backdrop-blur-md">
                      <Video className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="relative mt-3 text-3xl font-black leading-none tracking-tight tabular-nums text-white">
                    {loading ? "—" : (displayStats.todayVideos || 0).toLocaleString()}
                  </p>
                  <p className="relative mt-1.5 text-[11px] font-medium text-rose-100/80">
                    All-time {(displayStats.totalVideos || 0).toLocaleString()} uploads
                  </p>
                </div>

                <div className="relative overflow-hidden rounded-[22px] border border-white/30 bg-gradient-to-br from-[#10B981] via-[#059669] to-[#047857] p-4 text-white shadow-[0_18px_36px_-18px_rgba(5,150,105,0.5),inset_0_1px_1px_rgba(255,255,255,0.4)] backdrop-blur-xl sm:p-5">
                  <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent" />
                  <div className="pointer-events-none absolute -right-5 -top-5 h-20 w-20 rounded-full bg-white/15 blur-xl" />
                  <div className="relative flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-100">
                      {hasDailyTargets ? "Target Met" : "Daily Targets"}
                    </span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/25 bg-white/15 text-white backdrop-blur-md">
                      <Target className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="relative mt-3 text-3xl font-black leading-none tracking-tight tabular-nums text-white">
                    {loading
                      ? "—"
                      : hasDailyTargets
                        ? `${displayStats.targetCompletionRate || 0}%`
                        : "N/A"}
                  </p>
                  <p className="relative mt-1.5 text-[11px] font-medium text-emerald-100/80">
                    {displayStats.flaggedCount || 0} flagged submissions
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* CARD 5: WORKER DAILY SUBMISSION & TARGET MONITOR TABLE */}
          {(isSuperAdmin || isManager) && (
            <div className="order-5 overflow-hidden rounded-[26px] border border-white/80 bg-white/75 shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl xl:order-none xl:col-span-8 xl:row-start-3">
              <div className="relative overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] p-5 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-xl sm:flex-row sm:items-center md:p-6 flex flex-col justify-between gap-4">
                <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent" />
                <div className="relative">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/30 bg-white/20 text-white backdrop-blur-md">
                      <Target className="h-4 w-4" />
                    </div>
                    <h3 className="text-base font-extrabold tracking-tight text-white">
                      {isManager
                        ? "Team Daily Target Monitor"
                        : "Worker Daily Submissions & Target Monitor"}
                    </h3>
                  </div>
                  <p className="mt-1 text-xs text-blue-50/90">
                    Real-time tracking of news articles and video uploads submitted today (Asia/Dhaka)
                  </p>
                </div>

                <div className="relative flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative w-full sm:w-52">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/75" />
                    <input
                      type="search"
                      placeholder="Search workers..."
                      value={searchTerm}
                      onChange={(e) => {
                        setSearchTerm(e.target.value);
                        setWorkerMonitorPage(0);
                      }}
                      className="w-full rounded-xl border border-white/30 bg-white/20 py-2 pl-9 pr-3 text-xs font-medium text-white placeholder:text-white/75 outline-none backdrop-blur-md transition focus:border-white focus:bg-white/30"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setModalError(null);
                      setIsAddWorkerOpen(true);
                    }}
                    className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/40 bg-white/95 px-3.5 py-2 text-xs font-bold text-[#2D49D8] shadow-sm transition hover:bg-white whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Worker</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto bg-gradient-to-b from-[#EEF2FF]/70 via-white to-[#EEF2FF]/40 px-3 py-3 sm:px-4">
                <table className="w-full min-w-[640px] border-separate border-spacing-y-2.5 text-left text-xs">
                  <thead>
                    <tr className="bg-gradient-to-r from-[#314EE0] via-[#4664F9] to-[#5B78FF] text-[11px] font-bold uppercase tracking-[0.08em] text-white shadow-[0_6px_16px_-6px_rgba(70,100,249,0.5)]">
                      <th className="rounded-l-xl py-3 px-4">Worker</th>
                      <th className="py-3 px-3">Department</th>
                      <th className="py-3 px-3 text-right">Today&apos;s News</th>
                      <th className="py-3 px-3 text-right">Today&apos;s Videos</th>
                      <th className="py-3 px-3">Daily Target</th>
                      <th className="py-3 px-3 text-center">Status</th>
                      <th className="rounded-r-xl py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      Array.from({ length: 4 }).map((_, idx) => (
                        <tr key={idx}>
                          <td colSpan={7} className="px-2 py-1">
                            <div className="h-14 animate-pulse rounded-2xl bg-indigo-100/80" />
                          </td>
                        </tr>
                      ))
                    ) : workerDailyList.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-12 text-center text-slate-400">
                          <div className="flex flex-col items-center justify-center gap-2">
                            <Users className="h-8 w-8 text-slate-300" />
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
                          currentWorkerMonitorPage * workerMonitorPageSize + index;
                        const theme =
                          WORKER_CARD_THEMES[
                            workerIndex % WORKER_CARD_THEMES.length
                          ];
                        const rowProgress = calculateTargetCompletion({
                          newsCount: Number(w.todayNewsCount) || 0,
                          newsTarget: Number(w.todayNewsTarget) || 0,
                          videoCount: Number(w.todayVideoCount) || 0,
                          videoTarget: Number(w.todayVideoTarget) || 0,
                        });
                        const hasDailyTarget = rowProgress.hasTarget;
                        const completion = rowProgress.completionPercentage;
                        const isAllMet = rowProgress.targetMet;
                        const totalDone = rowProgress.cappedCompleted;
                        const totalTarget = rowProgress.totalTarget;

                        return (
                          <tr
                            key={w.workerId}
                            className={`transition-all duration-200 ${theme.row}`}
                          >
                            <td className="rounded-l-2xl border-y border-l border-white/35 py-3.5 px-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]">
                              <div className="flex items-center gap-2.5">
                                <UserAvatar
                                  src={w.avatarUrl}
                                  name={w.name}
                                  shape="rounded"
                                  className="h-9 w-9 text-xs ring-1 ring-white/40"
                                  fallbackClassName={theme.avatar}
                                />
                                <div className="min-w-0">
                                  <p className="truncate font-bold text-white">
                                    {w.name}
                                  </p>
                                  <p className="truncate text-[11px] text-blue-100/85">
                                    {w.email}
                                  </p>
                                </div>
                              </div>
                            </td>

                            <td className="border-y border-white/35 py-3.5 px-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]">
                              <span
                                className={`inline-flex items-center rounded-lg border px-2.5 py-1 text-[11px] font-bold whitespace-nowrap ${theme.dept}`}
                              >
                                {w.departmentName || "General Desk"}
                              </span>
                            </td>

                            <td className="border-y border-white/35 py-3.5 px-3 text-right font-extrabold tabular-nums text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]">
                              {w.todayNewsCount}{" "}
                              <span className="font-medium text-blue-100/80">
                                / {w.todayNewsTarget}
                              </span>
                            </td>

                            <td className="border-y border-white/35 py-3.5 px-3 text-right font-extrabold tabular-nums text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]">
                              {w.todayVideoCount}{" "}
                              <span className="font-medium text-blue-100/80">
                                / {w.todayVideoTarget}
                              </span>
                            </td>

                            <td className="border-y border-white/35 py-3.5 px-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]">
                              {hasDailyTarget ? (
                                <div className="w-24">
                                  <div className="mb-1 flex items-center justify-between text-[11px] font-bold tabular-nums">
                                    <span
                                      className={
                                        isAllMet
                                          ? "text-emerald-200"
                                          : "text-white"
                                      }
                                    >
                                      {completion}%
                                    </span>
                                    <span className="font-medium text-blue-100/85">
                                      {totalDone}/{totalTarget}
                                    </span>
                                  </div>
                                  <div
                                    className={`h-1.5 w-full overflow-hidden rounded-full ${theme.track}`}
                                  >
                                    <div
                                      className="h-full rounded-full transition-all duration-300"
                                      style={{
                                        width: `${completion}%`,
                                        backgroundColor: isAllMet
                                          ? "#6EE7B7"
                                          : "#FFFFFF",
                                      }}
                                    />
                                  </div>
                                </div>
                              ) : (
                                <span className="text-[11px] font-medium text-blue-100/80">
                                  No target
                                </span>
                              )}
                            </td>

                            <td className="border-y border-white/35 py-3.5 px-3 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]">
                              {!hasDailyTarget ? (
                                <span className="text-[11px] font-medium text-blue-100/80">
                                  Not assigned
                                </span>
                              ) : isAllMet ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200/50 bg-emerald-400/25 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-md whitespace-nowrap">
                                  <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-200" />
                                  Target Met
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-white/35 bg-white/20 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-md whitespace-nowrap">
                                  <Clock className="h-3 w-3 shrink-0 text-white" />
                                  In Progress
                                </span>
                              )}
                            </td>

                            <td className="rounded-r-2xl border-y border-r border-white/35 py-3.5 px-4 text-right shadow-[inset_0_1px_0_rgba(255,255,255,0.4)]">
                              <button
                                type="button"
                                onClick={() => openTargetModal(w)}
                                className={`cursor-pointer rounded-xl border border-white/40 bg-white/20 px-3 py-1.5 text-[11px] font-bold text-white shadow-sm backdrop-blur-md transition-all whitespace-nowrap ${theme.btnHover}`}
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
                  <span className="text-[11px] font-medium tabular-nums text-slate-500">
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
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="min-w-10 text-center text-[11px] font-bold tabular-nums text-slate-600">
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
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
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
          {/* IN PROGRESS CARD (ADMIN & MANAGER) */}
          {(isSuperAdmin || isManager) && (
            <div className="order-3 flex flex-col justify-between overflow-hidden rounded-[26px] border border-white/80 bg-white/75 shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl xl:order-none xl:col-span-4 xl:row-start-1">
              <div>
                <div className="relative flex items-center justify-between gap-2 overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] p-5 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-xl">
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent" />
                  <div className="relative flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/30 bg-white/20 text-white backdrop-blur-md">
                      <Clock className="h-4 w-4" />
                    </span>
                    <h3 className="text-base font-extrabold tracking-tight text-white">
                      In Progress
                    </h3>
                  </div>
                  <Link
                    href="/workers"
                    className="relative rounded-xl border border-white/35 bg-white/20 px-3 py-1.5 text-[11px] font-bold text-white backdrop-blur-md transition-colors hover:bg-white hover:text-[#2D49D8] whitespace-nowrap"
                  >
                    View all
                  </Link>
                </div>

                <div className="space-y-3 p-5 md:p-6">
                  {loading ? (
                    Array.from({ length: 4 }).map((_, idx) => (
                      <div key={idx} className="h-24 animate-pulse rounded-xl bg-indigo-100/70" />
                    ))
                  ) : inProgressWorkers.length > 0 ? (
                    inProgressWorkers.map((w: any, index: number) => {
                      const workerIndex =
                        currentInProgressPage * inProgressPageSize + index;
                      const theme =
                        WORKER_CARD_THEMES[
                          workerIndex % WORKER_CARD_THEMES.length
                        ];
                      const cardProgress = calculateTargetCompletion({
                        newsCount: Number(w.todayNewsCount) || 0,
                        newsTarget: Number(w.todayNewsTarget) || 0,
                        videoCount: Number(w.todayVideoCount) || 0,
                        videoTarget: Number(w.todayVideoTarget) || 0,
                      });
                      const hasDailyTarget = cardProgress.hasTarget;
                      const completion = cardProgress.completionPercentage;
                      return (
                        <div
                          key={w.workerId || workerIndex}
                          className={`rounded-2xl border p-3.5 transition-all duration-200 ${theme.card}`}
                        >
                          <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 via-white/[0.05] to-transparent" />
                          <div className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-white/20 blur-xl" />

                          <div className="relative flex items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <UserAvatar
                                src={w.avatarUrl}
                                name={w.name}
                                shape="rounded"
                                className="h-8 w-8 text-xs ring-1 ring-white/40"
                                fallbackClassName={theme.avatar}
                              />
                              <span className="truncate text-sm font-bold text-white">
                                {w.name}
                              </span>
                            </div>
                            {hasDailyTarget ? (
                              <span
                                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums ${theme.badge}`}
                              >
                                {completion}%
                              </span>
                            ) : (
                              <span className="shrink-0 text-[11px] font-medium text-blue-100/80">
                                No target
                              </span>
                            )}
                          </div>

                          <div className="relative mt-2.5 flex items-center justify-between gap-3 text-xs text-blue-50">
                            <span className="inline-flex items-center gap-1.5 tabular-nums">
                              <FileText className="h-3.5 w-3.5 text-white/90" />
                              <strong className="font-extrabold text-white">
                                {w.todayNewsCount || 0}
                              </strong>
                              <span className="text-blue-100/85">
                                / {w.todayNewsTarget || 0} news
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1.5 tabular-nums">
                              <Video className="h-3.5 w-3.5 text-white/90" />
                              <strong className="font-extrabold text-white">
                                {w.todayVideoCount || 0}
                              </strong>
                              <span className="text-blue-100/85">
                                / {w.todayVideoTarget || 0} videos
                              </span>
                            </span>
                          </div>

                          {hasDailyTarget && (
                            <div
                              role="progressbar"
                              aria-label={`${w.name} daily target completion`}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={completion}
                              className={`relative mt-2.5 h-2 w-full overflow-hidden rounded-full ${theme.track}`}
                            >
                              <div
                                className="h-full rounded-full transition-[width] duration-300"
                                style={{
                                  width: `${completion}%`,
                                  backgroundColor:
                                    completion >= 100 ? "#6EE7B7" : "#FFFFFF",
                                }}
                              />
                            </div>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <div className="py-8 text-center text-slate-400">
                      <Users className="mx-auto mb-2 h-8 w-8 text-slate-300" />
                      <p className="text-xs font-semibold text-slate-600">
                        No active workers registered
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        Worker progress will appear here once they are active.
                      </p>
                    </div>
                  )}

                {inProgressPageCount > 1 && (
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                    <span className="text-xs font-medium tabular-nums text-slate-500">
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
                        <ChevronLeft className="h-4 w-4" />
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
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
                </div>
              </div>
            </div>
          )}

          {/* WORKER QUICK SUBMISSION & MINI LEADERBOARD */}
          {isWorker && (
            <div className="order-3 flex flex-col gap-4 xl:order-none xl:col-span-4 xl:row-start-1">
              <div className="rounded-[26px] border border-white/80 bg-white/75 p-4 shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl md:p-5">
                <div className="mb-2.5 flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-100 bg-indigo-50 text-[#4E6BFF]">
                    <Target className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#4E6BFF]">
                      Worker tools
                    </p>
                    <h3 className="text-base font-extrabold tracking-tight text-slate-900">
                      Daily Production
                    </h3>
                  </div>
                </div>
                <p className="mb-3 text-xs leading-relaxed text-slate-500">
                  Submit news articles and video links to meet your daily production target.
                </p>

                <div className="mb-3 grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Today&apos;s News
                    </p>
                    <p className="mt-0.5 text-base font-extrabold tabular-nums text-slate-900">
                      {displayStats.todayNewsCount || 0}
                      <span className="text-xs font-medium text-slate-400">
                        {" "}
                        / {displayStats.todayNewsTarget || 0}
                      </span>
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Today&apos;s Videos
                    </p>
                    <p className="mt-0.5 text-base font-extrabold tabular-nums text-slate-900">
                      {displayStats.todayVideoCount || 0}
                      <span className="text-xs font-medium text-slate-400">
                        {" "}
                        / {displayStats.todayVideoTarget || 0}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <Link
                    href="/submissions/news?submit=1"
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#4E6BFF] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#3B55E6]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Submit News Article</span>
                  </Link>

                  <Link
                    href="/submissions/videos?submit=1"
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 transition hover:border-[#4E6BFF]/40 hover:bg-indigo-50/60 hover:text-[#4E6BFF]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Submit Facebook Video</span>
                  </Link>
                </div>
              </div>

              <section
                aria-labelledby="worker-leaderboard-heading"
                className="relative overflow-hidden rounded-[26px] border border-white/80 bg-white/75 p-4 shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-8 h-48 bg-[radial-gradient(circle_at_50%_24%,rgba(78,107,255,0.11),transparent_62%)]"
                />
                <div className="relative mb-2 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-amber-200/80 bg-gradient-to-br from-amber-50 to-amber-100/70 text-amber-600 shadow-sm">
                      <Trophy className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[9.5px] font-bold uppercase tracking-[0.12em] text-slate-400">
                        Team rankings
                      </p>
                      <h3
                        id="worker-leaderboard-heading"
                        className="truncate text-sm font-extrabold text-slate-900"
                      >
                        Leaderboard
                      </h3>
                    </div>
                  </div>
                  <Link
                    href="/performance"
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-indigo-100 bg-indigo-50/70 px-2.5 py-1 text-[11px] font-bold text-[#4E6BFF] transition hover:bg-indigo-100/70"
                  >
                    View all
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>

                {loading ? (
                  <div className="relative grid grid-cols-2 place-items-center gap-x-3 gap-y-2 pt-2.5 pb-0.5" aria-label="Loading leaderboard">
                    {[0, 1, 2].map((item) => (
                      <div
                        key={item}
                        className={`aspect-square animate-pulse rounded-full bg-slate-100 ${
                          item === 0
                            ? "col-span-2 w-[134px] sm:w-[144px]"
                            : "-mt-2 w-[122px] sm:w-[132px]"
                        }`}
                      />
                    ))}
                  </div>
                ) : topPerformers.length > 0 ? (
                  <ol className="relative grid grid-cols-2 place-items-center gap-x-2.5 gap-y-2 pt-2.5 pb-0.5">
                    {topPerformers.slice(0, 3).map((performer: any) => {
                      const isLeader = performer.rank === 1;
                      const isSecond = performer.rank === 2;
                      const isSecondPlaceOnly =
                        topPerformers.length === 2 && performer.rank === 2;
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
                          className={`group relative flex aspect-square flex-col items-center justify-center rounded-full border px-2.5 py-2 text-center transition-all duration-300 hover:-translate-y-1 ${
                            isLeader
                              ? "col-span-2 w-[136px] sm:w-[144px] border-amber-300/60 bg-gradient-to-br from-[#0F172A] via-[#1B2B5E] to-[#3B55E6] text-white shadow-[0_16px_34px_-14px_rgba(30,58,138,0.72),inset_0_1px_1px_rgba(255,255,255,0.35)] ring-4 ring-amber-400/20"
                              : isSecondPlaceOnly
                                ? "col-span-2 -mt-2 w-[124px] sm:w-[132px] border-indigo-200/90 bg-gradient-to-br from-white via-[#F4F7FF] to-[#E0E7FF] text-slate-900 shadow-[0_12px_26px_-14px_rgba(78,107,255,0.35),inset_0_1px_1px_rgba(255,255,255,0.9)] ring-4 ring-[#4E6BFF]/10"
                                : isSecond
                                  ? "-mt-3 w-[124px] sm:w-[132px] border-indigo-200/90 bg-gradient-to-br from-white via-[#F4F7FF] to-[#E0E7FF] text-slate-900 shadow-[0_12px_26px_-14px_rgba(78,107,255,0.35),inset_0_1px_1px_rgba(255,255,255,0.9)] ring-4 ring-[#4E6BFF]/10"
                                  : "-mt-3 w-[124px] sm:w-[132px] border-violet-200/90 bg-gradient-to-br from-white via-[#F8F5FF] to-[#EDE9FE] text-slate-900 shadow-[0_12px_26px_-14px_rgba(124,58,237,0.3),inset_0_1px_1px_rgba(255,255,255,0.9)] ring-4 ring-violet-500/10"
                          }`}
                        >
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
                          >
                            <div
                              className={`absolute -top-5 left-1/2 h-14 w-20 -translate-x-1/2 rounded-full blur-xl ${
                                isLeader ? "bg-amber-300/20" : isSecond ? "bg-[#4E6BFF]/15" : "bg-violet-400/15"
                              }`}
                            />
                          </div>

                          <span
                            className={`absolute -top-2.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-extrabold tracking-wide tabular-nums shadow-md ${
                              isLeader
                                ? "bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-300 text-slate-950 ring-2 ring-white"
                                : isSecond
                                  ? "bg-gradient-to-r from-[#4E6BFF] to-[#3B55E6] text-white ring-2 ring-white"
                                  : "bg-gradient-to-r from-violet-600 to-purple-600 text-white ring-2 ring-white"
                            }`}
                          >
                            {isLeader ? (
                              <Crown className="h-2.5 w-2.5 shrink-0" />
                            ) : (
                              <Medal className="h-2.5 w-2.5 shrink-0" />
                            )}
                            #{performer.rank}
                          </span>

                          <UserAvatar
                            src={performer.avatarUrl}
                            name={performer.name}
                            className={`relative mt-0.5 text-[10px] shadow-sm ${
                              isLeader
                                ? "h-8 w-8 sm:h-9 sm:w-9 ring-2 ring-amber-300/75"
                                : isSecond
                                  ? "h-7 w-7 sm:h-8 sm:w-8 ring-2 ring-[#4E6BFF]/30"
                                  : "h-7 w-7 sm:h-8 sm:w-8 ring-2 ring-violet-400/35"
                            }`}
                            fallbackClassName={
                              isLeader
                                ? "bg-white/15 text-white"
                                : isSecond
                                  ? "bg-white text-[#4E6BFF]"
                                  : "bg-white text-violet-600"
                            }
                          />

                          <p
                            className={`relative mt-1 w-full max-w-[94px] truncate text-[10.5px] font-extrabold leading-tight sm:max-w-[104px] sm:text-[11px] ${
                              isLeader ? "text-white" : "text-slate-900"
                            }`}
                          >
                            {performer.name}
                          </p>

                          <p
                            className={`relative mt-0.5 flex items-baseline justify-center gap-0.5 leading-none tabular-nums ${
                              isLeader
                                ? "text-amber-200"
                                : isSecond
                                  ? "text-[#3B55E6]"
                                  : "text-violet-700"
                            }`}
                          >
                            <span className="text-xs font-black sm:text-sm">
                              {performer.totalWorks}
                            </span>
                            <span className="text-[9px] font-bold opacity-85">
                              works
                            </span>
                          </p>

                          <p
                            className={`relative mt-0.5 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[8px] font-semibold leading-tight tabular-nums sm:text-[8.5px] ${
                              isLeader
                                ? "bg-white/10 text-blue-100/90 backdrop-blur-sm"
                                : isSecond
                                  ? "bg-white/80 text-slate-600"
                                  : "bg-white/80 text-slate-600"
                            }`}
                          >
                            {performer.newsCount} news · {performer.videoCount} videos
                          </p>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <p className="relative rounded-xl bg-slate-50 px-3 py-3 text-center text-xs leading-5 text-slate-500">
                    Team rankings will appear after submissions are recorded.
                  </p>
                )}
              </section>
            </div>
          )}

          {/* TARGET COMPLETION DONUT & RATES */}
          {!isWorker && (
            <div className="order-4 overflow-hidden rounded-[26px] border border-white/80 bg-white/75 shadow-[0_20px_50px_-24px_rgba(45,73,216,0.22),inset_0_1px_0_rgba(255,255,255,0.9)] ring-1 ring-indigo-100/80 backdrop-blur-2xl xl:order-none xl:col-span-4 xl:row-start-3">
              <div className="relative mb-4 flex items-center justify-between gap-2 overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] p-5 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.45)] backdrop-blur-xl">
                <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent" />
                <div className="relative flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/30 bg-white/20 text-white backdrop-blur-md">
                    <Target className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold tracking-tight text-white">
                      Target Completion
                    </h3>
                    <p className="text-[11px] font-medium text-blue-50/90">
                      Worker individual completion rate
                    </p>
                  </div>
                </div>
                <span className="relative rounded-full border border-white/35 bg-white/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-md">
                  Today
                </span>
              </div>

              <div className="px-5 pb-5 md:px-6 md:pb-6">
              {/* Radial Donut Gauge */}
              <div className="relative mx-auto flex h-52 w-52 items-center justify-center">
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

                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-4xl font-extrabold tracking-tight tabular-nums text-slate-900">
                    {averageTargetCompletion === null
                      ? "N/A"
                      : `${averageTargetCompletion}%`}
                  </span>
                  <span className="mt-1 text-xs font-semibold text-slate-500">
                    {hasCompletionTargets ? "Average Met" : "No targets"}
                  </span>
                </div>
              </div>

              {/* Worker Completion List */}
              <div className="mt-5 space-y-2.5 border-t border-slate-100 pt-5">
                {workerProgressEntries.length === 0 ? (
                  <div className="py-2 text-center text-xs font-semibold text-slate-400">
                    No workers assigned yet.
                  </div>
                ) : (
                  <>
                    {paginatedTargetCompletionWorkers.map(
                      (w: any, idx: number) => {
                        const workerIndex =
                          currentTargetCompletionPage *
                            targetCompletionPageSize +
                          idx;
                        const workerColor =
                          WORKER_COLORS[workerIndex % WORKER_COLORS.length];
                        const workerProgress = calculateTargetCompletion({
                          newsCount: Number(w.todayNewsCount) || 0,
                          newsTarget: Number(w.todayNewsTarget) || 0,
                          videoCount: Number(w.todayVideoCount) || 0,
                          videoTarget: Number(w.todayVideoTarget) || 0,
                        });
                        const totalDone = workerProgress.hasTarget
                          ? workerProgress.cappedCompleted
                          : workerProgress.totalDone;
                        const totalTarget = workerProgress.totalTarget;
                        const hasTarget = workerProgress.hasTarget;
                        const completion = hasTarget
                          ? workerProgress.completionPercentage
                          : null;

                        const theme =
                          WORKER_CARD_THEMES[
                            workerIndex % WORKER_CARD_THEMES.length
                          ];

                        return (
                          <div
                            key={w.workerId || workerIndex}
                            className={`rounded-xl border px-3 py-2.5 transition-all ${theme.card}`}
                          >
                            <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent" />
                            <div className="relative flex items-center justify-between gap-2 text-xs">
                              <div className="flex min-w-0 items-center gap-2">
                                <span
                                  className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/80 shadow-sm"
                                  style={{ backgroundColor: "#FFFFFF" }}
                                />
                                <span className="truncate font-bold text-white">
                                  {w.name}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-2 tabular-nums">
                                <span className="text-[11px] font-semibold text-blue-100/90">
                                  {hasTarget
                                    ? `${totalDone}/${totalTarget}`
                                    : `${totalDone} works`}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${theme.badge}`}
                                >
                                  {hasTarget ? `${completion}%` : "—"}
                                </span>
                              </div>
                            </div>

                            {hasTarget && (
                              <div
                                className={`relative mt-2 h-1.5 w-full overflow-hidden rounded-full ${theme.track}`}
                              >
                                <div
                                  className="h-full rounded-full transition-all duration-300"
                                  style={{
                                    backgroundColor:
                                      (completion || 0) >= 100
                                        ? "#6EE7B7"
                                        : "#FFFFFF",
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
                        <span className="text-[11px] font-medium tabular-nums text-slate-500">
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
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-8 text-center text-[11px] font-bold tabular-nums text-slate-600">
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
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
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
            </div>
          )}
        </div>
      </div>

      {!isWorker && (
        <AdminTargetMissCard
          initialOverview={stats?.targetMissOverview}
          loading={loading}
        />
      )}

      {/* MODAL: ASSIGN DAILY TARGET */}
      {targetModalOpen && selectedWorker && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="assign-target-title"
          onClick={() => {
            setTargetModalOpen(false);
            setTargetError(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-[26px] border border-white/80 bg-white/95 shadow-[0_32px_90px_-18px_rgba(15,23,42,0.5)] backdrop-blur-2xl"
          >
            <div className="relative overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] px-6 py-4 text-white">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
              />
              <div className="relative flex items-center justify-between gap-3">
                <div>
                  <h3
                    id="assign-target-title"
                    className="text-base font-extrabold text-white"
                  >
                    Assign Daily Target
                  </h3>
                  <p className="text-xs text-blue-100/90">
                    Worker: {selectedWorker.name}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={() => {
                    setTargetModalOpen(false);
                    setTargetError(null);
                  }}
                  className="rounded-lg border border-white/25 bg-white/15 p-1.5 text-white transition hover:bg-white/25"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="p-6">
            {targetError && (
              <div className="mb-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                <span>{targetError}</span>
              </div>
            )}

            <form onSubmit={handleAssignTarget} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Daily News Target
                </label>
                <input
                  type="number"
                  min="0"
                  max="5000"
                  required
                  value={newsTargetInput}
                  onChange={(e) => setNewsTargetInput(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-medium text-slate-900 outline-none focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Daily Facebook Video Target
                </label>
                <input
                  type="number"
                  min="0"
                  max="5000"
                  required
                  value={videoTargetInput}
                  onChange={(e) => setVideoTargetInput(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-medium text-slate-900 outline-none focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>

              <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-[11px] text-blue-900">
                Target applies to today (Asia/Dhaka timezone). Submissions count automatically towards target completion.
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setTargetModalOpen(false);
                    setTargetError(null);
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isTargetSubmitting}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#4E6BFF] px-4 py-2 text-xs font-bold text-white shadow-sm transition-all hover:bg-[#3B55E6] disabled:opacity-60"
                >
                  {isTargetSubmitting ? "Saving Target..." : "Save Daily Target"}
                </button>
              </div>
            </form>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADD WORKER */}
      {isAddWorkerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-worker-title"
          onClick={() => {
            setIsAddWorkerOpen(false);
            setModalError(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/65 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-[26px] border border-white/80 bg-white/95 shadow-[0_32px_90px_-18px_rgba(15,23,42,0.5)] backdrop-blur-2xl"
          >
            <div className="relative overflow-hidden border-b border-white/25 bg-gradient-to-r from-[#172554] via-[#2D49D8] to-[#4E6BFF] px-6 py-4 text-white">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/20 via-white/[0.04] to-transparent"
              />
              <div className="relative flex items-center justify-between gap-3">
                <h3
                  id="add-worker-title"
                  className="text-base font-extrabold text-white"
                >
                  Add New Worker
                </h3>
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={() => {
                    setIsAddWorkerOpen(false);
                    setModalError(null);
                  }}
                  className="rounded-lg border border-white/25 bg-white/15 p-1.5 text-white transition hover:bg-white/25"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="p-6">
            {modalError && (
              <div className="mb-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleCreateWorker} className="space-y-3.5">
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={workerName}
                  onChange={(e) => setWorkerName(e.target.value)}
                  placeholder="e.g. Shakil Ahmed"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-medium text-slate-900 outline-none focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={workerEmail}
                  onChange={(e) => setWorkerEmail(e.target.value)}
                  placeholder="e.g. shakil@newswork.com"
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-medium text-slate-900 outline-none focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Default Password
                </label>
                <input
                  type="text"
                  required
                  value={workerPass}
                  onChange={(e) => setWorkerPass(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-medium text-slate-900 outline-none focus:border-[#4E6BFF] focus:ring-2 focus:ring-[#4E6BFF]/20"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddWorkerOpen(false);
                    setModalError(null);
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 transition-colors hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isModalSubmitting}
                  className="cursor-pointer rounded-xl bg-[#4E6BFF] px-4 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#3B55E6] disabled:opacity-50"
                >
                  {isModalSubmitting ? "Creating..." : "Create Worker"}
                </button>
              </div>
            </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
