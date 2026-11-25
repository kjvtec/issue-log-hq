'use client';

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  Layers,
  User,
  Search,
  Plus,
  Download,
  LayoutList,
  FolderTree,
  Calendar,
  Edit3,
  Trash2,
  X,
  Check,
  Copy,
  Sparkles,
  Filter,
  ChevronDown,
  ChevronUp,
  Code2,
  FileSpreadsheet,
  MessageSquareText,
} from 'lucide-react';
import {
  KeyDevItem,
  KeyDevStatusType,
  KEY_DEV_STATUSES,
  KEY_DEV_APPS,
  KEY_DEV_SOURCES,
} from '@/types';

interface KeyDevTrackerViewProps {
  items: KeyDevItem[];
  needsDbTable: boolean;
  onUpdateItem: (id: string, patch: Partial<KeyDevItem>) => Promise<void>;
  onAddItem: (newItem: Omit<KeyDevItem, 'id' | 'updated_at'>) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onSyncSeedToDb?: () => Promise<void>;
}

const APP_META: Record<
  string,
  {
    label: string;
    description: string;
    bg: string;
    text: string;
    border: string;
    accent: string;
  }
> = {
  HQ: {
    label: 'HQ (Cloud Backoffice)',
    description: 'Product, Vendor/Price Book, Inventory, Shift, EOD, Suggest Order',
    bg: 'bg-indigo-50',
    text: 'text-indigo-700',
    border: 'border-indigo-200',
    accent: '#4f46e5',
  },
  POS: {
    label: 'POS (Front Store)',
    description: 'BluePlus+, FullTax, E-Tax, Promotion, Mark Down, Sync Staff, 2nd Display',
    bg: 'bg-sky-50',
    text: 'text-sky-700',
    border: 'border-sky-200',
    accent: '#0284c7',
  },
  HHT: {
    label: 'HHT (Handheld)',
    description: 'Smart Ordering, Goods Receive, Stock Count, Transfer, Inquiry',
    bg: 'bg-amber-50',
    text: 'text-amber-800',
    border: 'border-amber-200',
    accent: '#d97706',
  },
  'E-Invoice': {
    label: 'E-Invoice Integration',
    description: 'RECEIPT, RETURN, ADJUST API & Inventory Online Integration',
    bg: 'bg-emerald-50',
    text: 'text-emerald-700',
    border: 'border-emerald-200',
    accent: '#059669',
  },
};

const SOURCE_STYLE: Record<string, string> = {
  NEW: 'bg-blue-50 text-blue-700 border-blue-200',
  New: 'bg-blue-50 text-blue-700 border-blue-200',
  Existing: 'bg-slate-100 text-slate-700 border-slate-300',
  ThaiBev: 'bg-amber-50 text-amber-800 border-amber-200',
  PTTOR: 'bg-sky-50 text-sky-800 border-sky-200',
  'Thai Food': 'bg-purple-50 text-purple-700 border-purple-200',
};

const STATUS_STYLE: Record<
  string,
  {
    pill: string;
    dot: string;
    label: string;
  }
> = {
  'Not Started': {
    pill: 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200/70',
    dot: 'bg-slate-400',
    label: 'Not Started',
  },
  'In Progress': {
    pill: 'bg-blue-50 text-blue-700 border-blue-300 hover:bg-blue-100',
    dot: 'bg-blue-500',
    label: 'In Progress',
  },
  'Testing / UAT': {
    pill: 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100',
    dot: 'bg-amber-500',
    label: 'Testing / UAT',
  },
  Completed: {
    pill: 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100',
    dot: 'bg-emerald-500',
    label: 'Completed',
  },
  Blocked: {
    pill: 'bg-red-50 text-red-700 border-red-300 hover:bg-red-100',
    dot: 'bg-red-500',
    label: 'Blocked',
  },
};

const KEY_DEV_MIGRATION_SQL = `CREATE TABLE IF NOT EXISTS public.key_dev_items (
  id TEXT PRIMARY KEY,
  item_no INTEGER NOT NULL DEFAULT 1,
  step_order INTEGER NOT NULL DEFAULT 1,
  app TEXT NOT NULL DEFAULT 'POS',
  function_name TEXT NOT NULL,
  app_source TEXT NOT NULL DEFAULT 'NEW',
  next_action TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Not Started',
  target_date TEXT NOT NULL DEFAULT 'TBD',
  pic TEXT NOT NULL DEFAULT '',
  remark TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.key_dev_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Allow public full access on key_dev_items" ON public.key_dev_items FOR ALL USING (true) WITH CHECK (true);`;

function isOverdueDate(targetDate: string, status: string): boolean {
  if (!targetDate || targetDate.toUpperCase() === 'TBD' || status === 'Completed') return false;
  const today = new Date().toISOString().slice(0, 10);
  return targetDate < today;
}

function formatThaiShortDate(targetDate: string): string {
  if (!targetDate || targetDate.toUpperCase() === 'TBD') return 'TBD';
  const d = new Date(targetDate + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return targetDate;
  return d.toLocaleDateString('th-TH', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  });
}

export default function KeyDevTrackerView({
  items,
  needsDbTable,
  onUpdateItem,
  onAddItem,
  onDeleteItem,
  onSyncSeedToDb,
}: KeyDevTrackerViewProps) {
  const [viewMode, setViewMode] = useState<'grouped' | 'flat'>('grouped');
  const [search, setSearch] = useState('');
  const [appFilter, setAppFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [picFilter, setPicFilter] = useState<string>('ALL');
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');
  const [targetFilter, setTargetFilter] = useState<'ALL' | 'HAS_DATE' | 'OVERDUE' | 'TBD'>('ALL');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [copiedSql, setCopiedSql] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Modal state for Add / Full Edit
  const [editingItem, setEditingItem] = useState<KeyDevItem | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [formState, setFormState] = useState<{
    item_no: number;
    step_order: number;
    app: string;
    function_name: string;
    app_source: string;
    next_action: string;
    status: string;
    target_date: string;
    pic: string;
    remark: string;
  }>({
    item_no: 1,
    step_order: 1,
    app: 'POS',
    function_name: '',
    app_source: 'NEW',
    next_action: '',
    status: 'Not Started',
    target_date: 'TBD',
    pic: '',
    remark: '',
  });

  // Inline Date / PIC Popover editing
  const [inlineDateId, setInlineDateId] = useState<string | null>(null);

  // Compute all unique PICs
  const allPics = useMemo(() => {
    const map = new Map<
      string,
      { name: string; total: number; inProgress: number; completed: number; notStarted: number }
    >();
    items.forEach((it) => {
      const name = (it.pic || 'ไม่ระบุ').trim();
      const cur = map.get(name) || {
        name,
        total: 0,
        inProgress: 0,
        completed: 0,
        notStarted: 0,
      };
      cur.total++;
      if (it.status === 'Completed') cur.completed++;
      else if (it.status === 'In Progress' || it.status === 'Testing / UAT') cur.inProgress++;
      else cur.notStarted++;
      map.set(name, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [items]);

  // Overall KPI stats
  const stats = useMemo(() => {
    const totalSteps = items.length;
    const uniqueFunctions = new Set(items.map((i) => `${i.item_no}::${i.function_name}`)).size;
    const notStarted = items.filter((i) => i.status === 'Not Started').length;
    const inProgress = items.filter((i) => i.status === 'In Progress').length;
    const testing = items.filter((i) => i.status === 'Testing / UAT').length;
    const completed = items.filter((i) => i.status === 'Completed').length;
    const blocked = items.filter((i) => i.status === 'Blocked').length;
    const overdue = items.filter((i) => isOverdueDate(i.target_date, i.status)).length;
    const hasDate = items.filter((i) => i.target_date && i.target_date.toUpperCase() !== 'TBD').length;
    const tbd = totalSteps - hasDate;
    const progressPct =
      totalSteps > 0
        ? Math.round(((completed + (inProgress + testing) * 0.35) / totalSteps) * 100)
        : 0;
    const donePct = totalSteps > 0 ? Math.round((completed / totalSteps) * 100) : 0;

    return {
      totalSteps,
      uniqueFunctions,
      notStarted,
      inProgress,
      testing,
      completed,
      blocked,
      overdue,
      hasDate,
      tbd,
      progressPct,
      donePct,
    };
  }, [items]);

  // App breakdown
  const appBreakdown = useMemo(() => {
    return KEY_DEV_APPS.map((app) => {
      const list = items.filter((i) => i.app === app);
      const fnCount = new Set(list.map((i) => `${i.item_no}::${i.function_name}`)).size;
      const completed = list.filter((i) => i.status === 'Completed').length;
      const inProgress = list.filter(
        (i) => i.status === 'In Progress' || i.status === 'Testing / UAT'
      ).length;
      const notStarted = list.filter((i) => i.status === 'Not Started').length;
      const donePct = list.length > 0 ? Math.round((completed / list.length) * 100) : 0;
      const activePct = list.length > 0 ? Math.round((inProgress / list.length) * 100) : 0;
      return {
        app,
        meta: APP_META[app] || APP_META.POS,
        totalSteps: list.length,
        fnCount,
        completed,
        inProgress,
        notStarted,
        donePct,
        activePct,
      };
    });
  }, [items]);

  // Filtered items
  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((it) => {
        if (appFilter !== 'ALL' && it.app !== appFilter) return false;
        if (statusFilter !== 'ALL' && it.status !== statusFilter) return false;
        if (picFilter !== 'ALL' && (it.pic || 'ไม่ระบุ').trim() !== picFilter) return false;
        if (sourceFilter !== 'ALL' && it.app_source.toLowerCase() !== sourceFilter.toLowerCase())
          return false;
        if (targetFilter === 'HAS_DATE' && (!it.target_date || it.target_date.toUpperCase() === 'TBD'))
          return false;
        if (targetFilter === 'TBD' && it.target_date && it.target_date.toUpperCase() !== 'TBD')
          return false;
        if (targetFilter === 'OVERDUE' && !isOverdueDate(it.target_date, it.status)) return false;

        if (q) {
          const hay = [
            `#${it.item_no}`,
            it.app,
            it.function_name,
            it.app_source,
            it.next_action,
            it.pic,
            it.remark,
            it.status,
            it.target_date,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.item_no !== b.item_no) return a.item_no - b.item_no;
        return a.step_order - b.step_order;
      });
  }, [items, search, appFilter, statusFilter, picFilter, sourceFilter, targetFilter]);

  // Grouped by Function (No. + App + Function)
  const groupedFunctions = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        item_no: number;
        app: string;
        function_name: string;
        sources: string[];
        steps: KeyDevItem[];
      }
    >();

    filteredItems.forEach((it) => {
      const key = `${it.item_no}::${it.app}::${it.function_name}`;
      const existing = map.get(key);
      if (existing) {
        existing.steps.push(it);
        if (!existing.sources.includes(it.app_source)) {
          existing.sources.push(it.app_source);
        }
      } else {
        map.set(key, {
          key,
          item_no: it.item_no,
          app: it.app,
          function_name: it.function_name,
          sources: [it.app_source],
          steps: [it],
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => a.item_no - b.item_no);
  }, [filteredItems]);

  const hasActiveFilters =
    search.trim() !== '' ||
    appFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    picFilter !== 'ALL' ||
    sourceFilter !== 'ALL' ||
    targetFilter !== 'ALL';

  const resetFilters = () => {
    setSearch('');
    setAppFilter('ALL');
    setStatusFilter('ALL');
    setPicFilter('ALL');
    setSourceFilter('ALL');
    setTargetFilter('ALL');
  };

  const openAddStepForFunction = (group?: {
    item_no: number;
    app: string;
    function_name: string;
    sources: string[];
    steps: KeyDevItem[];
  }) => {
    setEditingItem(null);
    if (group) {
      const nextStepNum = group.steps.length + 1;
      const maxOrder = Math.max(...items.map((i) => i.step_order), 0);
      setFormState({
        item_no: group.item_no,
        step_order: maxOrder + 1,
        app: group.app,
        function_name: group.function_name,
        app_source: group.sources[0] || 'NEW',
        next_action: `${nextStepNum}. `,
        status: 'Not Started',
        target_date: 'TBD',
        pic: group.steps[group.steps.length - 1]?.pic || 'คุณสุ',
        remark: '',
      });
    } else {
      const maxNo = Math.max(...items.map((i) => i.item_no), 0);
      const maxOrder = Math.max(...items.map((i) => i.step_order), 0);
      setFormState({
        item_no: maxNo + 1,
        step_order: maxOrder + 1,
        app: appFilter !== 'ALL' ? appFilter : 'POS',
        function_name: '',
        app_source: 'NEW',
        next_action: '1. ',
        status: 'Not Started',
        target_date: 'TBD',
        pic: picFilter !== 'ALL' ? picFilter : 'คุณสุ',
        remark: '',
      });
    }
    setIsAddModalOpen(true);
  };

  const openEditModal = (item: KeyDevItem) => {
    setEditingItem(item);
    setFormState({
      item_no: item.item_no,
      step_order: item.step_order,
      app: item.app,
      function_name: item.function_name,
      app_source: item.app_source,
      next_action: item.next_action,
      status: item.status,
      target_date: item.target_date || 'TBD',
      pic: item.pic || '',
      remark: item.remark || '',
    });
    setIsAddModalOpen(true);
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.function_name.trim() || !formState.next_action.trim()) {
      alert('กรุณาระบุชื่อ Function และรายละเอียด Next Action');
      return;
    }
    if (editingItem) {
      await onUpdateItem(editingItem.id, {
        item_no: Number(formState.item_no) || 1,
        step_order: Number(formState.step_order) || 1,
        app: formState.app.trim(),
        function_name: formState.function_name.trim(),
        app_source: formState.app_source.trim(),
        next_action: formState.next_action.trim(),
        status: formState.status,
        target_date: formState.target_date.trim() || 'TBD',
        pic: formState.pic.trim(),
        remark: formState.remark.trim(),
      });
    } else {
      await onAddItem({
        item_no: Number(formState.item_no) || 1,
        step_order: Number(formState.step_order) || items.length + 1,
        app: formState.app.trim(),
        function_name: formState.function_name.trim(),
        app_source: formState.app_source.trim(),
        next_action: formState.next_action.trim(),
        status: formState.status,
        target_date: formState.target_date.trim() || 'TBD',
        pic: formState.pic.trim(),
        remark: formState.remark.trim(),
      });
    }
    setIsAddModalOpen(false);
    setEditingItem(null);
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const { exportKeyDevToExcel } = await import('@/lib/keyDevExcel');
      await exportKeyDevToExcel(
        filteredItems,
        appFilter !== 'ALL' ? `App: ${appFilter}` : 'All Key Dev Items'
      );
    } catch (err) {
      alert('Export Excel ไม่สำเร็จ: ' + ((err as Error)?.message || String(err)));
    } finally {
      setExporting(false);
    }
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(KEY_DEV_MIGRATION_SQL);
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2500);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-5">
      {/* 1. Hero Command Card — Key Development Items & Next Actions */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-white via-[#F4F9FF] to-[#EBF4FF] text-[#0C2553] p-5 sm:p-6 shadow-sm border border-[#CFE4FF] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#0C2553] text-[#FFCB06] shadow-xs">
                <Code2 className="w-5 h-5" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg sm:text-xl font-black text-[#0C2553]">
                    Key Development Items & Next Actions
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-[#0086FF]/10 text-[#044492] border border-[#B8DCFF]">
                    {stats.uniqueFunctions} หัวข้อหลัก • {stats.totalSteps} Next Actions
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  ติดตามความคืบหน้างานพัฒนาสำคัญ แยกตามระบบ (HQ / POS / HHT / E-Invoice), แหล่งที่มาโปรแกรม, กำหนดส่ง และผู้รับผิดชอบ (PIC)
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {needsDbTable && (
              <button
                type="button"
                onClick={handleCopySql}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 transition-colors"
                title="คัดลอก SQL สร้างตาราง key_dev_items ใน Supabase เพื่อ Sync ข้อมูลทั้งทีม"
              >
                {copiedSql ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedSql ? 'คัดลอก SQL แล้ว' : 'คัดลอก SQL (Supabase)'}
              </button>
            )}
            {!needsDbTable && onSyncSeedToDb && (
              <button
                type="button"
                onClick={() => void onSyncSeedToDb()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 transition-colors"
                title="ซิงค์ข้อมูลตั้งต้นขึ้นฐานข้อมูล Supabase"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                Sync ข้อมูลตั้งต้น
              </button>
            )}
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting || filteredItems.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs transition-all disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              {exporting ? 'กำลังสร้าง Excel...' : `Export Excel (${filteredItems.length})`}
            </button>
            <button
              type="button"
              onClick={() => openAddStepForFunction()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold bg-[#FFCB06] hover:bg-[#F5C000] text-[#0C2553] border border-[#E5B300] shadow-xs transition-all"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              เพิ่มหัวข้อ / Next Action
            </button>
          </div>
        </div>

        {/* Status KPI Cards & Target Date Pills */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <button
            type="button"
            onClick={() => setStatusFilter('ALL')}
            className={`text-left p-3 rounded-xl border transition-all ${
              statusFilter === 'ALL'
                ? 'bg-[#0C2553] text-white border-[#0C2553] shadow-sm'
                : 'bg-white hover:bg-slate-50 text-slate-800 border-[#DCEBFF]'
            }`}
          >
            <div className="text-[11px] font-bold opacity-80">งานทั้งหมด (Actions)</div>
            <div className="text-2xl font-black mt-0.5">{stats.totalSteps}</div>
            <div className="text-[10px] opacity-75 mt-0.5">
              เสร็จแล้ว {stats.donePct}% • กำลังทำ {stats.inProgress + stats.testing}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'In Progress' ? 'ALL' : 'In Progress')}
            className={`text-left p-3 rounded-xl border transition-all ${
              statusFilter === 'In Progress'
                ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                : 'bg-white hover:bg-blue-50/60 text-blue-900 border-blue-200'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span>In Progress</span>
              <Clock className="w-3.5 h-3.5 text-blue-500" />
            </div>
            <div className="text-2xl font-black mt-0.5">{stats.inProgress}</div>
            <div className="text-[10px] opacity-75 mt-0.5">กำลังดำเนินการ</div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'Not Started' ? 'ALL' : 'Not Started')}
            className={`text-left p-3 rounded-xl border transition-all ${
              statusFilter === 'Not Started'
                ? 'bg-slate-700 text-white border-slate-700 shadow-sm'
                : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span>Not Started</span>
              <Layers className="w-3.5 h-3.5 text-slate-400" />
            </div>
            <div className="text-2xl font-black mt-0.5">{stats.notStarted}</div>
            <div className="text-[10px] opacity-75 mt-0.5">รอดำเนินการ</div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'Testing / UAT' ? 'ALL' : 'Testing / UAT')}
            className={`text-left p-3 rounded-xl border transition-all ${
              statusFilter === 'Testing / UAT'
                ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                : 'bg-white hover:bg-amber-50/60 text-amber-900 border-amber-200'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span>Testing / UAT</span>
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            </div>
            <div className="text-2xl font-black mt-0.5">{stats.testing}</div>
            <div className="text-[10px] opacity-75 mt-0.5">อยู่ระหว่างทดสอบ</div>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'Completed' ? 'ALL' : 'Completed')}
            className={`text-left p-3 rounded-xl border transition-all ${
              statusFilter === 'Completed'
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                : 'bg-white hover:bg-emerald-50/60 text-emerald-900 border-emerald-200'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span>Completed</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            </div>
            <div className="text-2xl font-black mt-0.5">{stats.completed}</div>
            <div className="text-[10px] opacity-75 mt-0.5">เสร็จสมบูรณ์</div>
          </button>

          <button
            type="button"
            onClick={() => setTargetFilter(targetFilter === 'OVERDUE' ? 'ALL' : 'OVERDUE')}
            className={`text-left p-3 rounded-xl border transition-all ${
              targetFilter === 'OVERDUE'
                ? 'bg-red-600 text-white border-red-600 shadow-sm'
                : 'bg-white hover:bg-red-50/60 text-red-900 border-red-200'
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span>เลยกำหนด Target</span>
              <AlertTriangle className="w-3.5 h-3.5 text-red-500" />
            </div>
            <div className="text-2xl font-black mt-0.5">{stats.overdue}</div>
            <div className="text-[10px] opacity-75 mt-0.5">
              มีวันส่ง {stats.hasDate} • TBD {stats.tbd}
            </div>
          </button>
        </div>

        {/* 4 App Breakdown Cards (HQ / POS / HHT / E-Invoice) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          {appBreakdown.map((a) => {
            const active = appFilter === a.app;
            return (
              <button
                key={a.app}
                type="button"
                onClick={() => setAppFilter(active ? 'ALL' : a.app)}
                className={`text-left p-3.5 rounded-xl border transition-all ${
                  active
                    ? 'bg-white ring-2 ring-[#0086FF] border-[#0086FF] shadow-sm'
                    : 'bg-white/90 hover:bg-white border-[#DCEBFF] shadow-2xs'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-lg text-xs font-extrabold border ${a.meta.bg} ${a.meta.text} ${a.meta.border}`}
                  >
                    {a.app}
                  </span>
                  <span className="text-[11px] font-bold text-slate-600">
                    {a.fnCount} หัวข้อ • {a.totalSteps} งาน
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 truncate mt-1.5" title={a.meta.description}>
                  {a.meta.description}
                </p>
                <div className="mt-2.5 w-full h-2 rounded-full bg-slate-100 overflow-hidden flex">
                  {a.completed > 0 && (
                    <div
                      className="bg-emerald-500 h-full transition-all"
                      style={{ width: `${a.donePct}%` }}
                      title={`เสร็จแล้ว ${a.completed}`}
                    />
                  )}
                  {a.inProgress > 0 && (
                    <div
                      className="bg-blue-500 h-full transition-all"
                      style={{ width: `${a.activePct}%` }}
                      title={`กำลังทำ ${a.inProgress}`}
                    />
                  )}
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] font-semibold">
                  <span className="text-emerald-700">เสร็จ {a.completed}</span>
                  <span className="text-blue-700">กำลังทำ {a.inProgress}</span>
                  <span className="text-slate-500">รอเริ่ม {a.notStarted}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* PIC Workload Filter Pills */}
        <div className="bg-white/90 rounded-xl p-3 border border-[#DCEBFF] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-[#0C2553] flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-[#0086FF]" />
              ภาระงานตามผู้รับผิดชอบ (PIC) — คลิกเพื่อกรองงานรายคน
            </span>
            {picFilter !== 'ALL' && (
              <button
                type="button"
                onClick={() => setPicFilter('ALL')}
                className="text-[11px] font-bold text-red-600 hover:underline"
              >
                แสดงทุกคน
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {allPics.map((p) => {
              const active = picFilter === p.name;
              return (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => setPicFilter(active ? 'ALL' : p.name)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition-all ${
                    active
                      ? 'bg-[#0C2553] text-white border-[#0C2553] shadow-xs'
                      : 'bg-slate-50 hover:bg-[#EFF7FF] text-slate-800 border-slate-200 hover:border-[#B8DCFF]'
                  }`}
                >
                  <span>{p.name}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded text-[10px] font-extrabold ${
                      active ? 'bg-[#FFCB06] text-[#0C2553]' : 'bg-white text-slate-700 border border-slate-200'
                    }`}
                  >
                    {p.total}
                  </span>
                  {p.inProgress > 0 && (
                    <span
                      className={`text-[10px] px-1 rounded ${
                        active ? 'bg-blue-400/30 text-blue-100' : 'bg-blue-100 text-blue-700'
                      }`}
                      title={`In Progress: ${p.inProgress}`}
                    >
                      ทำ {p.inProgress}
                    </span>
                  )}
                  {p.completed > 0 && (
                    <span
                      className={`text-[10px] px-1 rounded ${
                        active ? 'bg-emerald-400/30 text-emerald-100' : 'bg-emerald-100 text-emerald-700'
                      }`}
                      title={`Completed: ${p.completed}`}
                    >
                      ✓ {p.completed}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 2. Filter Bar & View Switcher */}
      <div className="bg-white rounded-2xl p-4 border border-[#DCEBFF] shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-[#0086FF] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาเลขข้อ, ชื่อ Function, Next Action, PIC, Source, Remark..."
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-[#F8FBFF] border border-[#CFE4FF] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0086FF]"
            />
          </div>

          {/* Filter Dropdowns */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={appFilter}
              onChange={(e) => setAppFilter(e.target.value)}
              className="px-3 py-2 text-xs font-bold bg-[#F8FBFF] border border-[#CFE4FF] rounded-xl text-slate-700"
            >
              <option value="ALL">ทุก App (HQ/POS/HHT/E-Invoice)</option>
              {KEY_DEV_APPS.map((a) => (
                <option key={a} value={a}>
                  App: {a}
                </option>
              ))}
            </select>

            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              className="px-3 py-2 text-xs font-bold bg-[#F8FBFF] border border-[#CFE4FF] rounded-xl text-slate-700"
            >
              <option value="ALL">ทุก Source</option>
              {KEY_DEV_SOURCES.map((s) => (
                <option key={s} value={s}>
                  Source: {s}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs font-bold bg-[#F8FBFF] border border-[#CFE4FF] rounded-xl text-slate-700"
            >
              <option value="ALL">ทุก Status</option>
              {KEY_DEV_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              value={targetFilter}
              onChange={(e) => setTargetFilter(e.target.value as 'ALL' | 'HAS_DATE' | 'OVERDUE' | 'TBD')}
              className="px-3 py-2 text-xs font-bold bg-[#F8FBFF] border border-[#CFE4FF] rounded-xl text-slate-700"
            >
              <option value="ALL">ทุกกำหนดส่ง (Target)</option>
              <option value="HAS_DATE">ระบุวันส่งแล้ว ({stats.hasDate})</option>
              <option value="OVERDUE">เลยกำหนดส่ง ({stats.overdue})</option>
              <option value="TBD">รอระบุวัน TBD ({stats.tbd})</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 border border-red-200 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                ล้างตัวกรอง
              </button>
            )}
          </div>

          {/* View Mode Toggle: Grouped (31 Functions) vs Flat (75 Steps) */}
          <div className="inline-flex items-center p-1 rounded-xl bg-[#EBF4FF] border border-[#CFE4FF]">
            <button
              type="button"
              onClick={() => setViewMode('grouped')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all ${
                viewMode === 'grouped'
                  ? 'bg-[#0C2553] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FolderTree className="w-3.5 h-3.5" />
              จัดกลุ่ม 31 หัวข้อ ({groupedFunctions.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('flat')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-all ${
                viewMode === 'flat'
                  ? 'bg-[#0C2553] text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutList className="w-3.5 h-3.5" />
              ตารางรวมเหมือน Excel ({filteredItems.length})
            </button>
          </div>
        </div>
      </div>

      {/* 3A. GROUPED VIEW (31 Key Functions with nested Next Actions) */}
      {filteredItems.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-[#DCEBFF] space-y-2">
          <Filter className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-700">ไม่พบรายการ Key Dev ที่ตรงกับตัวกรอง</p>
          <button
            type="button"
            onClick={resetFilters}
            className="text-xs font-bold text-[#0086FF] hover:underline"
          >
            ล้างตัวกรองทั้งหมด
          </button>
        </div>
      ) : viewMode === 'grouped' ? (
        <div className="space-y-3">
          {groupedFunctions.map((group) => {
            const appMeta = APP_META[group.app] || APP_META.POS;
            const total = group.steps.length;
            const done = group.steps.filter((s) => s.status === 'Completed').length;
            const inProg = group.steps.filter(
              (s) => s.status === 'In Progress' || s.status === 'Testing / UAT'
            ).length;
            const pct = total > 0 ? Math.round((done / total) * 100) : 0;
            const isCollapsed = Boolean(collapsedGroups[group.key]);

            return (
              <div
                key={group.key}
                className="bg-white rounded-2xl border border-[#DCEBFF] shadow-2xs overflow-hidden"
              >
                {/* Function Group Header */}
                <div className="px-4 py-2.5 bg-gradient-to-r from-[#F4F9FF] via-white to-[#F8FBFF] border-b border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="inline-flex items-center justify-center min-w-[28px] h-7 px-2 rounded-lg bg-[#0C2553] text-[#FFCB06] font-mono text-xs font-black">
                      #{group.item_no}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-md text-xs font-extrabold border ${appMeta.bg} ${appMeta.text} ${appMeta.border}`}
                    >
                      {group.app}
                    </span>
                    <h3 className="text-sm sm:text-[15px] font-black text-[#0C2553]">
                      {group.function_name}
                    </h3>
                    {group.sources.map((src) => (
                      <span
                        key={src}
                        className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                          SOURCE_STYLE[src] || 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        Source: {src}
                      </span>
                    ))}
                  </div>

                  <div className="flex items-center gap-2.5">
                    {/* Group Progress Pill */}
                    <div className="hidden sm:flex items-center gap-2">
                      <div className="w-24 h-2 rounded-full bg-slate-200/80 overflow-hidden flex">
                        {done > 0 && (
                          <div
                            className="bg-emerald-500 h-full"
                            style={{ width: `${pct}%` }}
                          />
                        )}
                        {inProg > 0 && (
                          <div
                            className="bg-blue-500 h-full"
                            style={{ width: `${Math.round((inProg / total) * 100)}%` }}
                          />
                        )}
                      </div>
                      <span className="text-[11px] font-bold text-slate-600">
                        เสร็จ {done}/{total}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => openAddStepForFunction(group)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold text-[#044492] bg-[#EFF7FF] hover:bg-[#DCEEFF] border border-[#B8DCFF] transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                      เพิ่มขั้นตอน
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedGroups((prev) => ({ ...prev, [group.key]: !prev[group.key] }))
                      }
                      className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                      title={isCollapsed ? 'ขยาย' : 'ย่อ'}
                    >
                      {isCollapsed ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronUp className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Steps Table inside Function Group */}
                {!isCollapsed && (
                  <div className="divide-y divide-slate-100">
                    {group.steps.map((step) => {
                      const stStyle = STATUS_STYLE[step.status] || STATUS_STYLE['Not Started'];
                      const overdue = isOverdueDate(step.target_date, step.status);

                      return (
                        <div
                          key={step.id}
                          className={`px-4 py-2.5 grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-center text-xs transition-colors ${
                            step.status === 'Completed'
                              ? 'bg-emerald-50/25 hover:bg-emerald-50/50'
                              : overdue
                                ? 'bg-red-50/30 hover:bg-red-50/60'
                                : 'hover:bg-slate-50/90'
                          }`}
                        >
                          {/* Next Action + Remark (col-span-6) */}
                          <div className="lg:col-span-6 space-y-1 min-w-0">
                            <div className="flex items-start gap-2">
                              <span
                                className={`text-[13px] font-bold leading-snug break-words ${
                                  step.status === 'Completed'
                                    ? 'line-through text-slate-400'
                                    : 'text-slate-900'
                                }`}
                              >
                                {step.next_action}
                              </span>
                            </div>
                            {step.remark && (
                              <div className="flex items-start gap-1.5 text-[11px] text-amber-900 bg-amber-50/90 border border-amber-200/80 px-2.5 py-1 rounded-lg whitespace-pre-line">
                                <MessageSquareText className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                                <span>{step.remark}</span>
                              </div>
                            )}
                          </div>

                          {/* Inline Status Selector (col-span-2) */}
                          <div className="lg:col-span-2 flex items-center">
                            <select
                              value={step.status}
                              onChange={(e) =>
                                void onUpdateItem(step.id, {
                                  status: e.target.value as KeyDevStatusType,
                                })
                              }
                              className={`px-2.5 py-1 rounded-full text-xs font-extrabold border cursor-pointer transition-colors ${stStyle.pill}`}
                            >
                              {KEY_DEV_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                          </div>

                          {/* Inline Target Date Selector (col-span-2) */}
                          <div className="lg:col-span-2 flex items-center gap-1.5">
                            {inlineDateId === step.id ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="date"
                                  defaultValue={
                                    step.target_date && step.target_date !== 'TBD'
                                      ? step.target_date
                                      : new Date().toISOString().slice(0, 10)
                                  }
                                  onChange={(e) => {
                                    if (e.target.value) {
                                      void onUpdateItem(step.id, { target_date: e.target.value });
                                    }
                                    setInlineDateId(null);
                                  }}
                                  className="px-2 py-0.5 text-xs border border-[#0086FF] rounded-lg bg-white"
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    void onUpdateItem(step.id, { target_date: 'TBD' });
                                    setInlineDateId(null);
                                  }}
                                  className="px-1.5 py-0.5 text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded"
                                >
                                  TBD
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setInlineDateId(null)}
                                  className="p-0.5 text-slate-400 hover:text-slate-600"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setInlineDateId(step.id)}
                                title="คลิกเพื่อเปลี่ยนวันกำหนดส่ง (Target Date)"
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                                  overdue
                                    ? 'bg-red-100 text-red-800 border-red-300'
                                    : step.target_date && step.target_date !== 'TBD'
                                      ? 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                                      : 'bg-slate-50 text-slate-500 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                <Calendar className="w-3.5 h-3.5 shrink-0" />
                                <span>{formatThaiShortDate(step.target_date)}</span>
                                {overdue && (
                                  <span className="text-[10px] font-extrabold text-red-700">
                                    (เลยกำหนด)
                                  </span>
                                )}
                              </button>
                            )}
                          </div>

                          {/* PIC + Actions (col-span-2) */}
                          <div className="lg:col-span-2 flex items-center justify-between lg:justify-end gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setPicFilter(picFilter === step.pic ? 'ALL' : step.pic || 'ไม่ระบุ')
                              }
                              title="คลิกเพื่อกรองงานของ PIC คนนี้"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 hover:bg-[#EFF7FF] text-slate-800 hover:text-[#044492] border border-slate-200 transition-colors truncate"
                            >
                              <User className="w-3 h-3 text-slate-500 shrink-0" />
                              <span className="truncate">{step.pic || '-'}</span>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditModal(step)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-[#0086FF] hover:bg-blue-50 transition-colors"
                                title="แก้ไขรายละเอียด / Remark"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      `ต้องการลบขั้นตอน "${step.next_action}" ใช่หรือไม่?`
                                    )
                                  ) {
                                    void onDeleteItem(step.id);
                                  }
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                                title="ลบขั้นตอนนี้"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* 3B. FLAT EXCEL VIEW (All 75 Steps in a single table matching Excel format) */
        <div className="bg-white rounded-2xl border border-[#DCEBFF] shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#0C2553] text-white font-bold">
                  <th className="py-3 px-3 w-14 text-center">No.</th>
                  <th className="py-3 px-3 w-24">App</th>
                  <th className="py-3 px-3 w-48">Function</th>
                  <th className="py-3 px-3 w-28">Source</th>
                  <th className="py-3 px-4 min-w-[340px]">Next Action & Remark</th>
                  <th className="py-3 px-3 w-36">Status</th>
                  <th className="py-3 px-3 w-36">Target</th>
                  <th className="py-3 px-3 w-32">PIC</th>
                  <th className="py-3 px-3 w-20 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((step) => {
                  const appMeta = APP_META[step.app] || APP_META.POS;
                  const stStyle = STATUS_STYLE[step.status] || STATUS_STYLE['Not Started'];
                  const overdue = isOverdueDate(step.target_date, step.status);

                  return (
                    <tr
                      key={step.id}
                      className={`transition-colors ${
                        step.status === 'Completed'
                          ? 'bg-emerald-50/25 hover:bg-emerald-50/50'
                          : overdue
                            ? 'bg-red-50/30 hover:bg-red-50/60'
                            : 'hover:bg-blue-50/30'
                      }`}
                    >
                      <td className="py-2.5 px-3 text-center font-mono font-black text-[#0C2553]">
                        {step.item_no}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold border ${appMeta.bg} ${appMeta.text} ${appMeta.border}`}
                        >
                          {step.app}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-extrabold text-slate-900">
                        {step.function_name}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                            SOURCE_STYLE[step.app_source] ||
                            'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {step.app_source}
                        </span>
                      </td>
                      <td className="py-2.5 px-4">
                        <div
                          className={`text-[13px] font-bold leading-snug ${
                            step.status === 'Completed'
                              ? 'line-through text-slate-400'
                              : 'text-slate-900'
                          }`}
                        >
                          {step.next_action}
                        </div>
                        {step.remark && (
                          <div className="mt-1 text-[11px] text-amber-900 bg-amber-50 border border-amber-200/80 px-2 py-0.5 rounded whitespace-pre-line">
                            {step.remark}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <select
                          value={step.status}
                          onChange={(e) =>
                            void onUpdateItem(step.id, {
                              status: e.target.value as KeyDevStatusType,
                            })
                          }
                          className={`px-2.5 py-1 rounded-full text-xs font-extrabold border cursor-pointer ${stStyle.pill}`}
                        >
                          {KEY_DEV_STATUSES.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => openEditModal(step)}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-bold border ${
                            overdue
                              ? 'bg-red-100 text-red-800 border-red-300'
                              : step.target_date && step.target_date !== 'TBD'
                                ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                                : 'bg-slate-50 text-slate-500 border-slate-200'
                          }`}
                        >
                          <Calendar className="w-3 h-3 shrink-0" />
                          {formatThaiShortDate(step.target_date)}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 font-bold text-slate-800">{step.pic || '-'}</td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(step)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-[#0086FF] hover:bg-blue-50"
                            title="แก้ไข"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `ต้องการลบขั้นตอน "${step.next_action}" ใช่หรือไม่?`
                                )
                              ) {
                                void onDeleteItem(step.id);
                              }
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50"
                            title="ลบ"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. Modal: Add / Edit Key Dev Item */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-xl w-full border border-[#CFE4FF] shadow-xl overflow-hidden">
            <div className="px-5 py-4 bg-gradient-to-r from-[#0C2553] to-[#044492] text-white flex items-center justify-between">
              <h3 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
                <Code2 className="w-4 h-4 text-[#FFCB06]" />
                {editingItem ? 'แก้ไขรายการ Key Dev & Next Action' : 'เพิ่มหัวข้อ / Next Action ใหม่'}
              </h3>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveModal(e)} className="p-5 space-y-4 text-xs sm:text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">ลำดับหัวข้อ (No.)</label>
                  <input
                    type="number"
                    min={1}
                    value={formState.item_no}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, item_no: Number(e.target.value) || 1 }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">ระบบ (App)</label>
                  <select
                    value={formState.app}
                    onChange={(e) => setFormState((prev) => ({ ...prev, app: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                  >
                    {KEY_DEV_APPS.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Application Source
                  </label>
                  <input
                    type="text"
                    list="key-dev-sources-list"
                    value={formState.app_source}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, app_source: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                    placeholder="NEW, Existing, ThaiBev, PTTOR..."
                  />
                  <datalist id="key-dev-sources-list">
                    {KEY_DEV_SOURCES.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  ชื่อหัวข้อ (Function) <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={formState.function_name}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, function_name: e.target.value }))
                  }
                  placeholder="เช่น BluePlus+, Smart Ordering, Vendor +Price Book"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  รายละเอียดการดำเนินการ (Next Action) <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={3}
                  value={formState.next_action}
                  onChange={(e) =>
                    setFormState((prev) => ({ ...prev, next_action: e.target.value }))
                  }
                  placeholder="เช่น 1. ออกแบบการทำงาน และรายละเอียดทั้งหมด"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-medium"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">สถานะ (Status)</label>
                  <select
                    value={formState.status}
                    onChange={(e) => setFormState((prev) => ({ ...prev, status: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                  >
                    {KEY_DEV_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700">กำหนดส่ง (Target)</label>
                    <button
                      type="button"
                      onClick={() => setFormState((prev) => ({ ...prev, target_date: 'TBD' }))}
                      className="text-[11px] font-bold text-[#0086FF] hover:underline"
                    >
                      ตั้งเป็น TBD
                    </button>
                  </div>
                  {formState.target_date === 'TBD' ? (
                    <div className="flex items-center gap-1.5">
                      <span className="flex-1 px-3 py-2 rounded-xl bg-slate-100 border border-slate-300 font-bold text-slate-600">
                        TBD
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setFormState((prev) => ({
                            ...prev,
                            target_date: new Date().toISOString().slice(0, 10),
                          }))
                        }
                        className="px-2.5 py-2 rounded-xl bg-[#EFF7FF] text-[#044492] border border-[#B8DCFF] text-xs font-bold"
                      >
                        เลือกวันที่
                      </button>
                    </div>
                  ) : (
                    <input
                      type="date"
                      value={formState.target_date}
                      onChange={(e) =>
                        setFormState((prev) => ({
                          ...prev,
                          target_date: e.target.value || 'TBD',
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    ผู้รับผิดชอบ (PIC)
                  </label>
                  <input
                    type="text"
                    list="key-dev-pics-list"
                    value={formState.pic}
                    onChange={(e) => setFormState((prev) => ({ ...prev, pic: e.target.value }))}
                    placeholder="เช่น คุณสุ, คุณหลุย, คุณต๋อย"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold"
                  />
                  <datalist id="key-dev-pics-list">
                    {allPics.map((p) => (
                      <option key={p.name} value={p.name} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  หมายเหตุ / รายละเอียดเพิ่มเติม (Remark)
                </label>
                <textarea
                  rows={3}
                  value={formState.remark}
                  onChange={(e) => setFormState((prev) => ({ ...prev, remark: e.target.value }))}
                  placeholder="ระบุหมายเหตุ หรือขั้นตอนเพิ่มเติม..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl text-xs font-extrabold bg-[#0086FF] hover:bg-[#0070DB] text-white shadow-sm"
                >
                  บันทึกข้อมูล
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
