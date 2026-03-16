"use client";

import { useState, useEffect, useCallback, useRef } from "react";

// --- Helpers ---

function getTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function formatTime(seconds: number): string {
  const totalMinutes = Math.floor(seconds / 60);
  if (totalMinutes === 0) return "0h 00m";
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function calculateProgress(seconds: number, targetSeconds: number): number {
  if (targetSeconds <= 0) return 0;
  return Math.min(100, Math.round((seconds / targetSeconds) * 100));
}

/** Parse "HH:mm" to minutes since midnight (local). */
function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** Get minutes since midnight in local time. */
function nowMinutes(): number {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

// --- Schedule config ---

type ScheduleBlock = {
  start: string;
  end: string;
  label: string;
  category: string | null;
  isReflection: boolean;
};

const SCHEDULE: ScheduleBlock[] = [
  { start: "09:00", end: "11:00", label: "Workout", category: "Workout", isReflection: false },
  { start: "11:30", end: "12:00", label: "Reading", category: "Reading", isReflection: false },
  { start: "12:00", end: "15:00", label: "AI Learning", category: "AI Learning", isReflection: false },
  { start: "15:30", end: "18:00", label: "Portfolio", category: "Portfolio", isReflection: false },
  { start: "19:30", end: "21:00", label: "Job Search", category: "Job Search", isReflection: false },
  { start: "21:00", end: "22:00", label: "Reflection / Wrap Up", category: null, isReflection: true },
];

function getCurrentScheduleBlockIndex(): number | null {
  const now = nowMinutes();
  for (let i = 0; i < SCHEDULE.length; i++) {
    const start = timeToMinutes(SCHEDULE[i].start);
    const end = timeToMinutes(SCHEDULE[i].end);
    if (now >= start && now < end) return i;
  }
  return null;
}

function getCurrentBlockLabel(): string {
  const i = getCurrentScheduleBlockIndex();
  if (i === null) return "Break / Free";
  return SCHEDULE[i].label;
}

// --- Types & config ---

type CategoryConfig = {
  title: string;
  emoji: string;
  targetSeconds: number;
};

const CATEGORIES: CategoryConfig[] = [
  { title: "AI Learning", emoji: "⚡", targetSeconds: 10800 },
  { title: "Portfolio", emoji: "💻", targetSeconds: 10800 },
  { title: "Workout", emoji: "🏋️", targetSeconds: 7200 },
  { title: "Job Search", emoji: "📨", targetSeconds: 3600 },
  { title: "Reading", emoji: "📚", targetSeconds: 1800 },
];

type DayData = {
  categorySeconds: Record<string, number>;
  activeCategory: string | null;
  activeStartedAt: number | null;
  reflection: {
    wentWell: string;
    distracted: string;
    tomorrowFocus: string;
  };
  reminderDismissedBlocks: number[];
};

const STORAGE_KEY = "fan-ai-tracker";
const REMINDERS_PREF_KEY = "fan-ai-tracker-reminders";

function getDefaultDayData(): DayData {
  const categorySeconds: Record<string, number> = {};
  CATEGORIES.forEach((c) => (categorySeconds[c.title] = 0));
  return {
    categorySeconds,
    activeCategory: null,
    activeStartedAt: null,
    reflection: { wentWell: "", distracted: "", tomorrowFocus: "" },
    reminderDismissedBlocks: [],
  };
}

function loadDayData(dateKey: string): DayData {
  if (typeof window === "undefined") return getDefaultDayData();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultDayData();
    const all = JSON.parse(raw) as Record<string, unknown>;
    const day = all[dateKey] as Partial<DayData> | undefined;
    if (!day) return getDefaultDayData();
    const base = getDefaultDayData();
    return {
      categorySeconds: { ...base.categorySeconds, ...(day.categorySeconds ?? {}) },
      activeCategory: day.activeCategory ?? null,
      activeStartedAt: day.activeStartedAt ?? null,
      reflection: { ...base.reflection, ...(day.reflection ?? {}) },
      reminderDismissedBlocks: Array.isArray(day.reminderDismissedBlocks) ? day.reminderDismissedBlocks : [],
    };
  } catch {
    return getDefaultDayData();
  }
}

function saveDayData(dateKey: string, data: DayData): void {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    all[dateKey] = data;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
}

function loadRemindersPreference(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const v = localStorage.getItem(REMINDERS_PREF_KEY);
    if (v === "false") return false;
    return true;
  } catch {
    return true;
  }
}

function saveRemindersPreference(on: boolean): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(REMINDERS_PREF_KEY, on ? "true" : "false");
  } catch {
    // ignore
  }
}

// --- Inline components ---

function SummaryCard({
  totalSeconds,
  completedCount,
  totalTargetSeconds,
}: {
  totalSeconds: number;
  completedCount: number;
  totalTargetSeconds: number;
}) {
  const completionPct = totalTargetSeconds > 0
    ? Math.min(100, Math.round((totalSeconds / totalTargetSeconds) * 100))
    : 0;
  return (
    <div className="rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-sm">
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <p className="text-3xl font-semibold tracking-tight text-neutral-900">{formatTime(totalSeconds)}</p>
          <p className="mt-1.5 text-sm text-neutral-500">Tracked Today</p>
        </div>
        <div className="flex gap-5 text-right">
          <div>
            <p className="text-base font-medium text-neutral-700">{completedCount} / 5</p>
            <p className="text-xs text-neutral-500">categories</p>
          </div>
          <div>
            <p className="text-base font-medium text-neutral-700">{completionPct}%</p>
            <p className="text-xs text-neutral-500">complete</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function CategoryCard({
  config,
  trackedSeconds,
  isActive,
  onStart,
  onStop,
}: {
  config: CategoryConfig;
  trackedSeconds: number;
  isActive: boolean;
  onStart: () => void;
  onStop: () => void;
}) {
  const progress = calculateProgress(trackedSeconds, config.targetSeconds);
  return (
    <div
      className={`rounded-2xl border bg-white p-5 shadow-sm transition-colors ${
        isActive ? "border-neutral-300 shadow-[0_1px_3px_rgba(0,0,0,0.06)]" : "border-neutral-200/80"
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex gap-3 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-neutral-100 flex items-center justify-center text-2xl shrink-0">
            {config.emoji}
          </div>
          <div className="min-w-0">
            <p className="font-semibold text-neutral-900">{config.title}</p>
            <p className="text-xs text-neutral-500 mt-0.5">Target {formatTime(config.targetSeconds)}</p>
            <p className="text-sm font-medium text-neutral-700 mt-1">{formatTime(trackedSeconds)} today</p>
          </div>
        </div>
        <div className="shrink-0">
          {isActive ? (
            <button
              type="button"
              onClick={onStop}
              className="rounded-xl bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 active:bg-red-800 h-9 min-h-[36px] transition-colors"
            >
              Stop
            </button>
          ) : (
            <button
              type="button"
              onClick={onStart}
              className="rounded-xl bg-neutral-800 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-900 active:bg-neutral-950 h-9 min-h-[36px] transition-colors"
            >
              Start
            </button>
          )}
        </div>
      </div>
      <div className="mt-4 h-2 w-full rounded-full bg-neutral-100 overflow-hidden">
        <div
          className="h-full rounded-full bg-neutral-400 transition-all duration-300 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
}

function ScheduleBlockRow({
  block,
  isActive,
}: {
  block: ScheduleBlock;
  index: number;
  isActive: boolean;
}) {
  const categoryConfig = block.category ? CATEGORIES.find((c) => c.title === block.category) : null;
  return (
    <div
      className={`flex items-center gap-3 rounded-xl border px-4 py-3.5 transition-colors ${
        isActive
          ? "border-neutral-400 bg-neutral-200/70 shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
          : "border-neutral-200 bg-white"
      }`}
    >
      <div className="shrink-0 w-[4.5rem] text-sm tabular-nums text-neutral-500">
        {block.start}–{block.end}
      </div>
      <div className="min-w-0 flex-1">
        <p className={`font-medium ${isActive ? "text-neutral-900" : "text-neutral-700"}`}>
          {block.label}
        </p>
        {categoryConfig && (
          <p className="text-xs text-neutral-500 mt-0.5">
            {categoryConfig.emoji} {categoryConfig.title}
          </p>
        )}
      </div>
      {isActive && (
        <span className="shrink-0 rounded-full bg-neutral-600 px-2.5 py-1 text-xs font-medium text-white">
          Now
        </span>
      )}
    </div>
  );
}

// --- Main page ---

const TOTAL_TARGET_SECONDS = CATEGORIES.reduce((s, c) => s + c.targetSeconds, 0);

export default function Page() {
  const [todayKey, setTodayKey] = useState("");
  const [data, setData] = useState<DayData>(getDefaultDayData());
  const [tick, setTick] = useState(0);

  // Schedule: current block index, recalc every minute
  const [currentBlockIndex, setCurrentBlockIndex] = useState<number | null>(null);
  // Reminder: which block's reminder is showing (null = none)
  const [pendingReminderBlockIndex, setPendingReminderBlockIndex] = useState<number | null>(null);
  // Schedule reminders on/off (persisted)
  const [scheduleRemindersOn, setScheduleRemindersOn] = useState(true);

  const reflectionSectionRef = useRef<HTMLDivElement>(null);
  const prevBlockIndexRef = useRef<number | null>(null);

  useEffect(() => {
    setTodayKey(getTodayKey());
    setScheduleRemindersOn(loadRemindersPreference());
  }, []);

  useEffect(() => {
    if (!todayKey) return;
    setData(loadDayData(todayKey));
  }, [todayKey]);

  useEffect(() => {
    if (!todayKey) return;
    saveDayData(todayKey, data);
  }, [todayKey, data]);

  // Recalc current schedule block every minute
  useEffect(() => {
    function updateBlock() {
      setCurrentBlockIndex(getCurrentScheduleBlockIndex());
    }
    updateBlock();
    const id = setInterval(updateBlock, 60 * 1000);
    return () => clearInterval(id);
  }, []);

  // When we *enter* a new block (transition), show reminder once per block per day
  useEffect(() => {
    const prev = prevBlockIndexRef.current;
    if (currentBlockIndex === prev) return;
    prevBlockIndexRef.current = currentBlockIndex;
    if (currentBlockIndex === null || !scheduleRemindersOn) return;
    if (data.reminderDismissedBlocks.includes(currentBlockIndex)) return;
    setPendingReminderBlockIndex(currentBlockIndex);
  }, [currentBlockIndex, scheduleRemindersOn, data.reminderDismissedBlocks]);

  // Timer: update every second when a category is active
  useEffect(() => {
    if (!data.activeCategory) return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [data.activeCategory]);

  const getTrackedSeconds = useCallback(
    (title: string): number => {
      const base = data.categorySeconds[title] ?? 0;
      if (data.activeCategory !== title || data.activeStartedAt == null) return base;
      return base + Math.floor((Date.now() - data.activeStartedAt) / 1000);
    },
    [data.categorySeconds, data.activeCategory, data.activeStartedAt, tick]
  );

  const handleStart = useCallback((title: string) => {
    setData((prev) => {
      const now = Date.now();
      const next: DayData = { ...prev, activeCategory: title, activeStartedAt: now };
      if (prev.activeCategory && prev.activeCategory !== title && prev.activeStartedAt != null) {
        const elapsed = Math.floor((now - prev.activeStartedAt) / 1000);
        next.categorySeconds = {
          ...prev.categorySeconds,
          [prev.activeCategory]: (prev.categorySeconds[prev.activeCategory] ?? 0) + elapsed,
        };
      }
      return next;
    });
  }, []);

  const handleStop = useCallback(() => {
    if (!data.activeCategory || data.activeStartedAt == null) return;
    const elapsed = Math.floor((Date.now() - data.activeStartedAt) / 1000);
    setData((prev) => ({
      ...prev,
      categorySeconds: {
        ...prev.categorySeconds,
        [prev.activeCategory!]: (prev.categorySeconds[prev.activeCategory!] ?? 0) + elapsed,
      },
      activeCategory: null,
      activeStartedAt: null,
    }));
  }, [data.activeCategory, data.activeStartedAt]);

  const updateReflection = useCallback((field: keyof DayData["reflection"], value: string) => {
    setData((prev) => ({ ...prev, reflection: { ...prev.reflection, [field]: value } }));
  }, []);

  const handleResetToday = useCallback(() => {
    if (!todayKey) return;
    if (!window.confirm("Reset all tracking and reflection for today? This cannot be undone.")) return;
    setData(getDefaultDayData());
  }, [todayKey]);

  const dismissReminder = useCallback((blockIndex: number) => {
    setData((prev) => ({
      ...prev,
      reminderDismissedBlocks: prev.reminderDismissedBlocks.includes(blockIndex)
        ? prev.reminderDismissedBlocks
        : [...prev.reminderDismissedBlocks, blockIndex],
    }));
    setPendingReminderBlockIndex(null);
  }, []);

  const handleReminderStartTask = useCallback(
    (blockIndex: number) => {
      const block = SCHEDULE[blockIndex];
      if (block.isReflection) {
        reflectionSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        dismissReminder(blockIndex);
        return;
      }
      if (block.category) {
        handleStart(block.category);
      }
      dismissReminder(blockIndex);
    },
    [handleStart, dismissReminder]
  );

  const toggleReminders = useCallback((on: boolean) => {
    setScheduleRemindersOn(on);
    saveRemindersPreference(on);
  }, []);

  const totalTracked = CATEGORIES.reduce((s, c) => s + getTrackedSeconds(c.title), 0);
  const completedCount = CATEGORIES.filter(
    (c) => getTrackedSeconds(c.title) >= c.targetSeconds
  ).length;
  // Use only todayKey so server and initial client render match (avoids hydration mismatch)
  const displayDate = todayKey;
  const currentBlockLabel = getCurrentBlockLabel();
  const pendingBlock = pendingReminderBlockIndex !== null ? SCHEDULE[pendingReminderBlockIndex] : null;

  return (
    <div className="min-h-screen bg-[var(--background)] text-neutral-900">
      <div className="mx-auto max-w-md px-5 py-8 pb-14 sm:px-6">
        <header className="mb-8">
          <div className="flex items-baseline justify-between gap-3">
            <div>
              <h1 className="text-[1.35rem] font-semibold tracking-tight text-neutral-900">Fan AI Tracker</h1>
              <p className="mt-1.5 text-sm text-neutral-500">
                {displayDate
                  ? new Date(displayDate).toLocaleDateString("en-US", {
                      weekday: "long",
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })
                  : "—"}
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetToday}
              className="shrink-0 text-xs text-neutral-400 hover:text-neutral-600 transition-colors"
            >
              Reset Today
            </button>
          </div>
        </header>

        {/* Today's Schedule */}
        <section className="mb-8 rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[0.9375rem] font-semibold text-neutral-900">
              Today&apos;s Schedule
            </h2>
            <label className="flex items-center gap-2 text-sm text-neutral-500">
              <span>Reminders</span>
              <button
                type="button"
                role="switch"
                aria-checked={scheduleRemindersOn}
                onClick={() => toggleReminders(!scheduleRemindersOn)}
                className={`relative inline-flex h-7 w-11 shrink-0 rounded-full border transition-colors focus:outline-none focus:ring-2 focus:ring-neutral-300 focus:ring-offset-2 ${
                  scheduleRemindersOn ? "border-neutral-300 bg-neutral-700" : "border-neutral-200 bg-neutral-200"
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-6 w-6 rounded-full bg-white shadow-sm transition-transform ${
                    scheduleRemindersOn ? "translate-x-4" : "translate-x-0.5"
                  }`}
                  style={{ marginTop: 2 }}
                />
              </button>
            </label>
          </div>
          <p className="mb-4 text-sm text-neutral-500">
            Current block: <span className="font-medium text-neutral-700">{currentBlockLabel}</span>
          </p>
          <div className="space-y-2">
            {SCHEDULE.map((block, index) => (
              <ScheduleBlockRow
                key={`${block.start}-${block.label}`}
                block={block}
                index={index}
                isActive={currentBlockIndex === index}
              />
            ))}
          </div>
        </section>

        {/* Reminder banner */}
        {pendingBlock && pendingReminderBlockIndex !== null && (
          <div className="mb-6 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm">
            <p className="text-[0.9375rem] font-semibold text-neutral-900">
              It&apos;s time for {pendingBlock.label}
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => handleReminderStartTask(pendingReminderBlockIndex)}
                className="flex-1 rounded-xl bg-neutral-800 px-4 py-3 text-sm font-medium text-white hover:bg-neutral-900 active:bg-neutral-950 min-h-[44px] transition-colors"
              >
                {pendingBlock.isReflection ? "Go to reflection" : "Start task"}
              </button>
              <button
                type="button"
                onClick={() => dismissReminder(pendingReminderBlockIndex)}
                className="rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm font-medium text-neutral-600 hover:bg-neutral-50 min-h-[44px] transition-colors"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <section className="mb-8">
          <SummaryCard
            totalSeconds={totalTracked}
            completedCount={completedCount}
            totalTargetSeconds={TOTAL_TARGET_SECONDS}
          />
        </section>

        <section className="space-y-4 mb-10">
          {CATEGORIES.map((config) => (
            <CategoryCard
              key={config.title}
              config={config}
              trackedSeconds={getTrackedSeconds(config.title)}
              isActive={data.activeCategory === config.title}
              onStart={() => handleStart(config.title)}
              onStop={handleStop}
            />
          ))}
        </section>

        <section
          id="daily-reflection"
          ref={reflectionSectionRef}
          className="rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-sm scroll-mt-6"
        >
          <h2 className="text-[0.9375rem] font-semibold text-neutral-900 mb-4">Daily Reflection</h2>
          <div className="space-y-4">
            <div>
              <label className="block text-sm text-neutral-600 mb-1.5">What went well</label>
              <textarea
                value={data.reflection.wentWell}
                onChange={(e) => updateReflection("wentWell", e.target.value)}
                placeholder="A few words..."
                rows={2}
                className="min-h-[80px] w-full rounded-xl border border-neutral-200 bg-neutral-50/80 px-4 py-3 text-[0.9375rem] text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-300 focus:bg-white focus:outline-none transition-colors"
              />
            </div>
            <div>
              <label className="block text-sm text-neutral-600 mb-1.5">What distracted me</label>
              <textarea
                value={data.reflection.distracted}
                onChange={(e) => updateReflection("distracted", e.target.value)}
                placeholder="A few words..."
                rows={2}
                className="min-h-[80px] w-full rounded-xl border border-neutral-200 bg-neutral-50/80 px-4 py-3 text-[0.9375rem] text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-300 focus:bg-white focus:outline-none transition-colors"
              />
            </div>
            <div>
              <label className="block text-sm text-neutral-600 mb-1.5">Tomorrow&apos;s focus</label>
              <textarea
                value={data.reflection.tomorrowFocus}
                onChange={(e) => updateReflection("tomorrowFocus", e.target.value)}
                placeholder="One thing..."
                rows={2}
                className="min-h-[80px] w-full rounded-xl border border-neutral-200 bg-neutral-50/80 px-4 py-3 text-[0.9375rem] text-neutral-900 placeholder:text-neutral-400 focus:border-neutral-300 focus:bg-white focus:outline-none transition-colors"
              />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
