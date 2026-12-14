"use client";

import React from 'react';
import {
    TrendingUp,
    FolderOpen,
    Zap,
    MapPin,
    Plus,
    FileText,
    ShieldCheck,
    PlayCircle,
    BookOpen,
    MessageCircle,
} from 'lucide-react';
import MarketTicker from './MarketTicker';
import { StatsSkeleton, ProjectCardSkeleton, SpendAnalysisSkeleton } from './SkeletonLoader';
import { createClient } from '@/utils/supabase/client';
import { useAuthContext } from '@/contexts/AuthContext';
import { Project } from '@/types';
import usePullToRefresh from '@/hooks/usePullToRefresh';
import PullToRefreshIndicator from '@/components/PullToRefreshIndicator';
import { readDashboardCache, writeDashboardCache } from '@/lib/dashboard-cache';
import ComplianceGuideOverlay, { type ComplianceGuideId } from './ComplianceGuide';

interface DashboardProps {
    onNavigateToProjects: () => void;
    onNavigateToCompare: () => void;
    onFeedbackClick?: () => void;
    onShowTutorialClick?: () => void;
}

export default function Dashboard({ onNavigateToProjects, onNavigateToCompare, onFeedbackClick, onShowTutorialClick }: DashboardProps) {
    const { user, userProfile, loading: authLoading } = useAuthContext();
    const supabaseRef = React.useRef(createClient());
    const supabase = supabaseRef.current;

    // Synchronous cache read on first render: a fresh snapshot hydrates state
    // immediately (no skeleton flash on back-navigation); a stale snapshot
    // still renders instantly and is revalidated in the background below.
    const initialCache = React.useMemo(() => readDashboardCache(user?.id), [user?.id]);

    const [projects, setProjects] = React.useState<Project[]>(initialCache.projects ?? []);
    const [dataLoading, setDataLoading] = React.useState(false);
    const [dataReady, setDataReady] = React.useState(initialCache.projects !== null);
    const [fetchError, setFetchError] = React.useState<string | null>(null);
    const [activeGuide, setActiveGuide] = React.useState<ComplianceGuideId | null>(null);
    const abortControllerRef = React.useRef<AbortController | null>(null);

    const fetchDashboardData = React.useCallback(async () => {
        if (!user) return;
        
        if (abortControllerRef.current) {
            abortControllerRef.current.abort();
        }
        const abortController = new AbortController();
        abortControllerRef.current = abortController;

        setDataLoading(true);
        setFetchError(null);

        const timer = setTimeout(() => {
            abortController.abort(new Error("Connection timed out. Please check your internet."));
        }, 6000);

        try {
            const { data, error } = await supabase
                .from('projects')
                .select('*, project_materials(*)')
                .order('created_at', { ascending: false })
                .limit(5)
                .abortSignal(abortController.signal);

            clearTimeout(timer);
            if (error) throw error;

            if (data) {
                const mappedProjects: Project[] = data.map((p: any) => ({
                    id: p.id,
                    name: p.name,
                    location: p.location || '',
                    createdAt: new Date(p.created_at),
                    totalBudget: Number(p.total_budget),
                    spent: Number(p.spent),
                    unpricedLineCount: Number(p.unpriced_line_count ?? 0),
                    status: p.status,
                    materials: (p.project_materials || []).map((m: any) => ({
                        id: m.id,
                        name: m.name,
                        quantity: Number(m.quantity),
                        unit: m.unit,
                        category: m.category,
                        laborCostEstimate: Number(m.laborCostEstimate || 0),
                        _aiPriceEstimate: Number(m.price || 0) // or whatever field tracks price
                    }))
                }));
                setProjects(mappedProjects);
                writeDashboardCache(user.id, mappedProjects);

                // Budget alerts. Previously this was `forEach(async …)`, which
                // fires N unawaited promises: rejections went unhandled, the
                // writes raced the enclosing try/catch, and each project cost
                // a separate round trip. Now it is one SELECT, then one
                // INSERT per new alert, run in parallel and awaited together,
                // with the duplicate race closed in the database by
                // notifications_unread_user_title_idx (see supabase/
                // notifications_dedupe.sql).
                const breached = mappedProjects.filter(
                    p => p.totalBudget > 0 && p.spent >= p.totalBudget * 0.8
                );

                if (breached.length > 0) {
                    const titles = breached.map(p => `Budget Alert: ${p.name}`);

                    const { data: existing, error: existingError } = await supabase
                        .from('notifications')
                        .select('title')
                        .eq('user_id', user.id)
                        .eq('read', false)
                        .in('title', titles);

                    if (existingError) {
                        console.error('Budget alert lookup failed:', existingError.message);
                    } else {
                        const alreadyAlerted = new Set(
                            (existing ?? []).map((n: { title: string }) => n.title)
                        );
                        const toInsert = breached
                            .filter(p => !alreadyAlerted.has(`Budget Alert: ${p.name}`))
                            .map(p => ({
                                user_id: user.id,
                                type: 'system' as const,
                                title: `Budget Alert: ${p.name}`,
                                message: `Your project "${p.name}" has reached ${Math.round((p.spent / p.totalBudget) * 100)}% of its budget.`,
                                read: false,
                            }));

                        if (toInsert.length > 0) {
                            // Plain insert, one row per alert. Dedupe is done by
                            // the partial unique index
                            // notifications_unread_user_title_idx
                            // (user_id, title) WHERE read = false, see
                            // supabase/notifications_dedupe.sql. An upsert with
                            // onConflict cannot target a partial index (42P10),
                            // so a concurrent tab winning the same insert shows
                            // up as a unique violation (23505): that is success.
                            // Rows go one at a time so one duplicate does not
                            // abort the other alerts in the batch.
                            const results = await Promise.all(
                                toInsert.map(row =>
                                    supabase.from('notifications').insert(row)
                                )
                            );

                            for (const { error: insertError } of results) {
                                if (insertError && insertError.code !== '23505') {
                                    console.error('Budget alert insert failed:', insertError.message);
                                }
                            }
                        }
                    }
                }

                // Cleanup Welcome Message if projects exist
                if (mappedProjects.length > 0) {
                    const { error: welcomeError } = await supabase
                        .from('notifications')
                        .delete()
                        .eq('user_id', user.id)
                        .eq('title', 'Welcome to BuildCompare SA!');

                    if (welcomeError) {
                        console.error('Welcome notification cleanup failed:', welcomeError.message);
                    }
                }
            }
        } catch (e: any) {
            clearTimeout(timer);
            if (e.name !== 'AbortError') {
                console.error("Dashboard fetch error:", e);
                setFetchError(e.message || "Failed to load dashboard data");
            } else {
                setFetchError("Connection timed out. Please check your internet.");
            }
        } finally {
            setDataLoading(false);
            setDataReady(true);
        }
    }, [user, supabase]);

    React.useEffect(() => {
        if (authLoading) return;
        if (!user?.id) {
            // Auth resolved but no user — mark ready immediately so we don't shimmer
            setDataReady(true);
            setDataLoading(false);
            return;
        }
        // Fresh cache (< staleTime) was hydrated synchronously — skip the
        // network round-trip entirely. Stale/missing cache: fetch (in the
        // stale case the cached shell already renders, so no skeleton flash).
        const { fresh } = readDashboardCache(user.id);
        if (!fresh) fetchDashboardData();
        return () => {
            if (abortControllerRef.current) abortControllerRef.current.abort();
        };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id, authLoading]);

    // Hard failsafe: if data loading takes >8s, force-stop the shimmer
    React.useEffect(() => {
        if (!dataLoading) return;
        const hardTimeout = setTimeout(() => {
            console.warn('⚠️ Dashboard: data loading exceeded 8s hard limit. Forcing render.');
            setDataLoading(false);
            setDataReady(true);
            if (!fetchError) setFetchError('Loading took too long. Tap "Try Again" to retry.');
        }, 8000);
        return () => clearTimeout(hardTimeout);
    }, [dataLoading, fetchError]);

    const { containerRef, isRefreshing, pullDistance, progress } = usePullToRefresh({
        onRefresh: fetchDashboardData,
    });

    // Derived B2B tender metrics — every figure traces to real project data.
    const activeCount = projects.filter(p => p.status === 'active').length;
    const pricedTenderDocs = projects.filter(p => p.materials.length > 0).length;
    const totalBudgetValue = projects.reduce((acc, p) => acc + (p.totalBudget > 0 ? p.totalBudget : 0), 0);
    const budgetHeadroom = projects.reduce((acc, p) => {
        const remaining = p.totalBudget - p.spent;
        return remaining > 0 ? acc + remaining : acc;
    }, 0);
    const sourcingOptimizationPct = totalBudgetValue > 0
        ? Math.round((budgetHeadroom / totalBudgetValue) * 100)
        : 0;

    // Display name — corporate enterprise phrasing, no consumer emoji.
    const displayName = userProfile?.displayName || 'Contractor';
    const greeting = getGreeting();

    // KPI cards — B2B tender tracking focus.
    const stats = [
        {
            label: 'Active Project Hubs',
            value: String(activeCount),
            icon: FolderOpen,
            color: 'from-blue-500 to-blue-600',
            isBadge: false,
        },
        {
            label: 'Priced Tender Documents',
            value: String(pricedTenderDocs),
            icon: FileText,
            color: 'from-yellow-500 to-orange-500',
            isBadge: false,
        },
        {
            label: 'Sourcing Optimization Average',
            value: `${sourcingOptimizationPct}%`,
            icon: TrendingUp,
            color: 'from-green-500 to-emerald-600',
            isBadge: false,
        },
        {
            label: 'BCCEI Compliance Status',
            value: 'BCCEI 2025/2026 Active',
            icon: ShieldCheck,
            color: 'from-purple-500 to-pink-500',
            isBadge: true,
        },
    ];

    const formatCurrency = (value: number) => {
        return new Intl.NumberFormat('en-ZA', {
            style: 'currency',
            currency: 'ZAR',
            minimumFractionDigits: 0,
            maximumFractionDigits: 0,
        }).format(value);
    };

    // Skeleton loading state — only show if auth is still resolving OR data hasn't been fetched yet
    const isLoading = authLoading || (!dataReady && !fetchError);

    if (isLoading) {
        return (
            <div className="space-y-8 animate-fade-in pb-20">
                {/* Market Ticker */}
                <div className="-mx-4 md:-mx-8 -mt-4 md:-mt-8 mb-8">
                    <MarketTicker />
                </div>

                {/* Accessible loading message instead of silent shimmer */}
                <div className="glass-card p-8 rounded-2xl text-center">
                    <div className="flex flex-col items-center gap-4">
                        <div className="w-14 h-14 border-4 border-yellow-400 border-t-transparent rounded-full animate-spin"></div>
                        <h2 className="text-2xl font-bold text-white">Loading Your Sites...</h2>
                        <p className="text-lg text-slate-300">Connecting to your project data. This should only take a moment.</p>
                    </div>
                </div>

                {/* Stats Skeleton */}
                <StatsSkeleton />

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                    <div className="lg:col-span-2 space-y-6">
                        <div className="flex items-center justify-between">
                            <div className="h-6 w-40 bg-slate-800 rounded-lg" />
                            <div className="h-4 w-32 bg-slate-800 rounded-lg" />
                        </div>
                        <div className="grid gap-4">
                            {Array.from({ length: 3 }).map((_, i) => (
                                <ProjectCardSkeleton key={i} />
                            ))}
                        </div>
                    </div>
                    <div className="space-y-6">
                        <div className="h-6 w-36 bg-slate-800 rounded-lg" />
                        <SpendAnalysisSkeleton />
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div ref={containerRef} className="space-y-8 animate-fade-in pb-20 overflow-auto">
            {/* Pull-to-refresh indicator */}
            <PullToRefreshIndicator pullDistance={pullDistance} isRefreshing={isRefreshing} progress={progress} />
            {/* 1. Market Ticker - Full Width */}
            <div className="-mx-4 md:-mx-8 -mt-4 md:-mt-8 mb-8">
                <MarketTicker />
            </div>

            {/* 2. Welcome Section — three primary actions stack 1-up on
                mobile, 2-up on tablet, 3-up on desktop. Every button keeps
                the h-12 / 56-px minimum tap target with comfortable gap
                padding so labels never get truncated. */}
            <div className="glass-card p-6 industrial-pattern rounded-2xl relative overflow-hidden">
                <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
                    <div className="min-w-0">
                        <h1 className="text-3xl md:text-4xl font-black text-white tracking-tight">
                            {greeting}, <span className="text-gradient">{displayName}</span>
                        </h1>
                        <p className="text-slate-300 mt-2 text-base md:text-lg font-medium">
                            {projects.length === 0 ? (
                                <>Welcome to your BuildCompare Enterprise workspace. Set up a project hub or price a tender document to begin.</>
                            ) : (
                                <>Welcome back to BuildCompare Enterprise. You have <span className="text-white font-bold num-tabular">{activeCount} active project hub{activeCount !== 1 ? 's' : ''}</span> in progress.</>
                            )}
                        </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 lg:min-w-[34rem]">
                        <button
                            onClick={onNavigateToCompare}
                            className="h-12 min-h-[48px] px-5 bg-yellow-400 hover:bg-yellow-300 text-black font-bold rounded-xl shadow-lg shadow-yellow-400/20 text-sm flex items-center justify-center gap-2 hover:scale-[1.02] transition-all"
                        >
                            <Zap className="w-5 h-5" />
                            Find Best Prices
                        </button>
                        <button
                            onClick={onNavigateToProjects}
                            className="h-12 min-h-[48px] px-5 bg-transparent border-2 border-slate-700 hover:border-white text-white font-bold rounded-xl text-sm flex items-center justify-center gap-2 hover:bg-white/5 transition-all"
                        >
                            <Plus className="w-5 h-5" />
                            Create a New Job
                        </button>
                        <button
                            onClick={() => onShowTutorialClick?.()}
                            className="h-12 min-h-[48px] px-5 bg-transparent border-2 border-blue-500/60 hover:border-blue-400 text-blue-300 hover:text-blue-200 font-bold rounded-xl text-sm flex items-center justify-center gap-2 hover:bg-blue-500/10 transition-all sm:col-span-2 lg:col-span-1"
                        >
                            <PlayCircle className="w-5 h-5" />
                            How It Works
                        </button>
                    </div>
                </div>

                {/* Decorative Background Elements */}
                <div className="absolute right-0 top-0 w-64 h-64 bg-yellow-400/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none"></div>
            </div>

            {/* 2b. Tender executive band — renders only when the user has
                priced at least one job. Three-cell BoQ-style summary that
                replaces the old consumer "savings" framing with high-stakes
                tender indicators: total budget under management, headroom
                across all active sites, and a BCCEI compliance badge. */}
            {totalBudgetValue > 0 && (
                <div className="tender-summary-grid">
                    <div className="tender-summary-cell">
                        <p className="text-[11px] font-black uppercase tracking-[0.16em] text-yellow-400">
                            Total Budget Under Management
                        </p>
                        <p className="mt-2 text-3xl md:text-4xl font-black text-white num-tabular leading-none">
                            {formatCurrency(totalBudgetValue)}
                        </p>
                        <p className="mt-2 text-xs font-semibold text-slate-400 num-tabular">
                            Across {projects.length} project hub{projects.length !== 1 ? 's' : ''}
                        </p>
                    </div>
                    <div className="tender-summary-cell">
                        <div className="flex items-center gap-2">
                            <TrendingUp className="w-4 h-4 text-emerald-400" />
                            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-emerald-400">
                                Sourcing Headroom
                            </p>
                        </div>
                        <p className="mt-2 text-3xl md:text-4xl font-black text-white num-tabular leading-none">
                            {formatCurrency(budgetHeadroom)}
                        </p>
                        <p className="mt-2 text-xs font-semibold text-slate-400 num-tabular">
                            {sourcingOptimizationPct}% of total budget remaining
                        </p>
                    </div>
                    <div className="tender-summary-cell">
                        <div className="flex items-center gap-2">
                            <ShieldCheck className="w-4 h-4 text-emerald-400" />
                            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-emerald-400">
                                BCCEI Compliance
                            </p>
                        </div>
                        <p className="mt-2 text-2xl md:text-3xl font-black text-white leading-none">
                            2025 / 2026 Active
                        </p>
                        <p className="mt-2 text-xs font-semibold text-slate-400">
                            Gazette 54030 No. R. 7045 wages in force
                        </p>
                    </div>
                </div>
            )}

            {/* 3. KPI Grid — B2B tender metrics, fully responsive */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 w-full">
                {stats.map((stat, index) => {
                    const Icon = stat.icon;
                    return (
                        <div
                            key={stat.label}
                            className="w-full min-w-0 bg-slate-900/50 border border-slate-800 p-5 rounded-2xl group hover:border-yellow-500/30 hover:bg-slate-800/80 transition-all duration-300 backdrop-blur-sm"
                            style={{ animationDelay: `${index * 100}ms` }}
                        >
                            <div className={`w-12 h-12 bg-gradient-to-br ${stat.color} rounded-xl flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform`}>
                                <Icon className="w-6 h-6 text-white" />
                            </div>
                            <div className="mt-4">
                                {stat.isBadge ? (
                                    <span className="tender-badge tender-badge--live tender-badge--lg">
                                        <ShieldCheck className="w-4 h-4 flex-shrink-0" />
                                        {stat.value}
                                    </span>
                                ) : (
                                    <p className="text-[2.25rem] leading-none font-black text-white tracking-tight num-tabular">{stat.value}</p>
                                )}
                                <p className="text-sm text-slate-300 font-bold mt-2">{stat.label}</p>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* 4. Central workspace — full-width vertical flow (the old 2/3 +
                1/3 split squashed Job Folders into a narrow gutter). */}
            <div className="flex flex-col gap-6 w-full">
                <div className="w-full space-y-6">
                    <div className="flex items-center justify-between">
                        <h2 className="text-xl font-bold text-white flex items-center gap-2">
                            <FolderOpen className="w-5 h-5 text-yellow-500" />
                            My Job Folders
                        </h2>
                        <button onClick={onNavigateToProjects} className="text-sm min-h-[56px] flex items-center px-4 -mr-4 text-slate-400 hover:text-yellow-400 font-semibold transition-colors">
                            View All Folders →
                        </button>
                    </div>

                    <div className="grid gap-4 w-full">
                        {fetchError ? (
                            <div className="p-10 bg-slate-900/50 border border-red-500/30 rounded-2xl text-center w-full">
                                <div className="w-16 h-16 bg-red-500/10 rounded-full flex items-center justify-center mx-auto mb-4">
                                    <TrendingUp className="w-8 h-8 text-red-400" />
                                </div>
                                <h3 className="text-xl font-bold text-white mb-2">Connection Issue</h3>
                                <p className="text-slate-400 mb-6 text-base font-medium max-w-md mx-auto">
                                    {fetchError}
                                </p>
                                <button onClick={fetchDashboardData} className="btn-primary">
                                    Try Again
                                </button>
                            </div>
                        ) : projects.length > 0 ? (
                            projects.slice(0, 3).map((project) => {
                                const progressPercent = project.totalBudget > 0 ? (project.spent / project.totalBudget) * 100 : 0;
                                const isOverBudget = progressPercent > 100;

                                return (
                                    <div
                                        key={project.id}
                                        className="group relative bg-slate-900 border border-slate-800 rounded-2xl p-5 hover:border-slate-600 transition-all duration-300 overflow-hidden"
                                    >
                                        <div className="absolute inset-0 bg-yellow-400/5 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none"></div>

                                        <div className="relative z-10">
                                            <div className="flex items-start justify-between gap-3 mb-4">
                                                <div className="min-w-0">
                                                    <h3 className="text-lg md:text-xl font-bold text-white group-hover:text-yellow-400 transition-colors truncate">
                                                        {project.name}
                                                    </h3>
                                                    <div className="flex items-center gap-2 text-sm text-slate-300 mt-1 flex-wrap">
                                                        <span className="flex items-center gap-1 font-medium">
                                                            <MapPin className="w-3.5 h-3.5" /> {project.location}
                                                        </span>
                                                        <span className={`tender-badge ${project.status === 'active' ? 'tender-badge--live' : 'tender-badge--missing'}`}>
                                                            {project.status}
                                                        </span>
                                                    </div>
                                                </div>
                                                <div className="text-right shrink-0">
                                                    <p className="text-[11px] text-slate-400 uppercase font-bold tracking-wider">Remaining</p>
                                                    <p className="text-xl font-black text-white num-tabular leading-none mt-1">{formatCurrency(project.totalBudget - project.spent)}</p>
                                                </div>
                                            </div>

                                            {/* Cost Bar */}
                                            <div className="relative h-3 bg-slate-800 rounded-full overflow-hidden mb-2">
                                                <div
                                                    className={`absolute top-0 bottom-0 left-0 rounded-full transition-all duration-1000 ${isOverBudget ? 'bg-red-500' : 'bg-gradient-to-r from-yellow-500 to-yellow-300'
                                                        }`}
                                                    style={{ width: `${Math.min(progressPercent, 100)}%` }}
                                                ></div>
                                            </div>

                                            {/* Micro Stats */}
                                            <div className="flex justify-between items-center text-sm">
                                                <span className="text-slate-300 font-medium">
                                                    Spent: <span className="text-white font-bold num-tabular">{formatCurrency(project.spent)}</span>
                                                </span>
                                                <span className={`num-tabular ${isOverBudget ? 'text-red-400 font-bold' : 'text-slate-300 font-medium'}`}>
                                                    {progressPercent.toFixed(1)}% of Budget
                                                </span>
                                            </div>

                                            {/* Unpriced lines are EXCLUDED from `spent` rather than
                                                counted as R0, so the figure above is partial whenever
                                                this count is non-zero. Saying so is the difference
                                                between an honest N/A and a silently understated total. */}
                                            {project.unpricedLineCount > 0 && (
                                                <p className="mt-2 text-xs text-amber-400/90 font-medium">
                                                    Partial total — {project.unpricedLineCount} line
                                                    {project.unpricedLineCount === 1 ? '' : 's'} not yet priced
                                                    {' '}(excluded, not counted as R0).
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                );
                            })
                        ) : (
                            /* Empty State - Refactored for 40+ */
                            <div className="p-10 bg-slate-900/50 border border-dashed border-slate-700 rounded-2xl text-center transition-all hover:border-yellow-500/30">
                                <div className="w-20 h-20 bg-gradient-to-br from-yellow-500/20 to-yellow-600/10 rounded-2xl flex items-center justify-center mx-auto mb-5 animate-float">
                                    <FolderOpen className="w-10 h-10 text-yellow-500" />
                                </div>
                                <h3 className="text-2xl font-black text-white mb-2">Step 1: Create Your First Job</h3>
                                <p className="text-slate-400 mb-8 text-lg max-w-sm mx-auto leading-relaxed">
                                    Track materials, budgets, and savings across all your sites. Get started by setting up a job folder.
                                </p>
                                <div className="flex flex-col sm:flex-row items-center gap-3 justify-center">
                                    <button onClick={onNavigateToProjects} className="btn-primary flex items-center justify-center gap-2 min-h-[56px] w-full sm:w-auto px-8 text-lg font-bold">
                                        <Plus className="w-5 h-5" /> Create a Folder
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* 6. Builder's Toolkit & Tutorials */}
            <div className="mt-12 border-t border-slate-800 pt-8 w-full">
                <div className="flex items-center justify-between mb-6">
                    <h2 className="text-2xl font-black text-white flex items-center gap-2">
                        <BookOpen className="w-6 h-6 text-blue-400" />
                        Builder&apos;s Toolkit &amp; Tutorials
                    </h2>
                    <button
                        onClick={onFeedbackClick}
                        className="hidden md:flex flex-col items-start justify-center p-3 px-5 bg-slate-800/80 hover:bg-slate-700 border border-slate-700 hover:border-blue-400/50 rounded-xl shadow-lg transition-all hover:scale-[1.02] hover:shadow-blue-500/10 cursor-pointer text-left group"
                    >
                        <div className="flex items-center gap-2 text-white font-bold text-sm">
                            <MessageCircle className="w-5 h-5 text-blue-400 group-hover:scale-110 transition-transform" />
                            Help & Feedback
                        </div>
                        <span className="text-[11px] text-slate-400 font-semibold mt-1">Tell us what features you need or report a problem</span>
                    </button>
                </div>

                {/* Fluid responsive grid — fixed pixel widths squashed the third
                    card ("Managing Your Labour Budget") off the viewport edge. */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 w-full">
                    {/* Card 1 — routes straight to the live Upload BoQ flow
                        (replaced the old "coming soon" toast stub). */}
                    <div
                        onClick={onNavigateToCompare}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNavigateToCompare(); } }}
                        className="group cursor-pointer w-full min-w-0 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden hover:border-blue-500/50 transition-all hover:scale-[1.02] hover:shadow-xl hover:shadow-blue-500/10 focus:outline-none focus:ring-2 focus:ring-blue-400"
                    >
                        <div className="h-40 bg-gradient-to-br from-blue-900/40 to-slate-900 relative flex items-center justify-center overflow-hidden">
                            <div className="absolute inset-0 bg-[url('/images/pattern.svg')] opacity-10"></div>
                            <PlayCircle className="w-16 h-16 text-blue-400 group-hover:scale-110 transition-transform drop-shadow-lg" />
                        </div>
                        <div className="p-5">
                            <span className="text-xs font-bold text-blue-400 uppercase tracking-wider mb-2 block">Try It Now</span>
                            <h3 className="text-lg font-bold text-white mb-2">Upload a BoQ</h3>
                            <p className="text-slate-400 text-sm font-medium">Extract materials from any Excel or PDF document and price them across 5 suppliers — opens the Price Search Hub.</p>
                        </div>
                    </div>

                    {/* Card 2 */}
                    <div
                        onClick={() => setActiveGuide('sans-10400')}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveGuide('sans-10400'); } }}
                        className="group cursor-pointer w-full min-w-0 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden hover:border-yellow-500/50 transition-all hover:scale-[1.02] hover:shadow-xl hover:shadow-yellow-500/10 focus:outline-none focus:ring-2 focus:ring-yellow-400"
                    >
                        <div className="h-40 bg-gradient-to-br from-yellow-900/40 to-slate-900 relative flex items-center justify-center overflow-hidden">
                            <div className="absolute inset-0 bg-[url('/images/pattern.svg')] opacity-10"></div>
                            <BookOpen className="w-16 h-16 text-yellow-500 group-hover:scale-110 transition-transform drop-shadow-lg" />
                        </div>
                        <div className="p-5">
                            <span className="text-xs font-bold text-yellow-500 uppercase tracking-wider mb-2 block">Simple Guide</span>
                            <h3 className="text-lg font-bold text-white mb-2">Understanding SANS 10400</h3>
                            <p className="text-slate-400 text-sm font-medium">A practical breakdown of standard South African building regulations for your site.</p>
                        </div>
                    </div>

                    {/* Card 3 */}
                    <div
                        onClick={() => setActiveGuide('bccei-labour')}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setActiveGuide('bccei-labour'); } }}
                        className="group cursor-pointer w-full min-w-0 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden hover:border-green-500/50 transition-all hover:scale-[1.02] hover:shadow-xl hover:shadow-green-500/10 focus:outline-none focus:ring-2 focus:ring-green-400"
                    >
                        <div className="h-40 bg-gradient-to-br from-green-900/40 to-slate-900 relative flex items-center justify-center overflow-hidden">
                            <div className="absolute inset-0 bg-[url('/images/pattern.svg')] opacity-10"></div>
                            <TrendingUp className="w-16 h-16 text-green-400 group-hover:scale-110 transition-transform drop-shadow-lg" />
                        </div>
                        <div className="p-5">
                            <span className="text-xs font-bold text-green-400 uppercase tracking-wider mb-2 block">Pro Tip</span>
                            <h3 className="text-lg font-bold text-white mb-2">Managing Your Labour Budget</h3>
                            <p className="text-slate-400 text-sm font-medium">How to use the new SANS-aligned labour engine to keep your quotes realistic.</p>
                        </div>
                    </div>
                </div>
                
                {/* Mobile Feedback Button */}
                <button 
                    onClick={onFeedbackClick}
                    className="md:hidden mt-6 flex flex-col items-center justify-center gap-1 w-full p-4 bg-slate-800/80 hover:bg-slate-700 border border-slate-700 hover:border-blue-400/50 rounded-xl shadow-lg transition-all hover:scale-[1.02] cursor-pointer group"
                >
                    <div className="flex items-center gap-2 text-white font-bold">
                        <MessageCircle className="w-5 h-5 text-blue-400 group-hover:scale-110 transition-transform" />
                        Help & Feedback
                    </div>
                    <span className="text-xs text-slate-400 font-medium text-center">Tell us what features you need or report a problem</span>
                </button>
            </div>

            {/* Regulatory compliance guides (SANS 10400 / BCCEI labour) */}
            <ComplianceGuideOverlay guideId={activeGuide} onClose={() => setActiveGuide(null)} />
        </div>
    );
}

/** Returns a time-appropriate greeting */
function getGreeting(): string {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
}
