import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Head from 'next/head';
import Link from 'next/link';
import axios from 'axios';
import {
  Chart as ChartJS,
  ArcElement,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import {
  Users,
  HeartHandshake,
  Watch,
  AlertTriangle,
  MapPin,
  RotateCcw,
  BatteryCharging,
  Activity,
  Thermometer,
  Clock,
  ArrowRight,
  RefreshCw,
  Phone,
  Pill,
  Search,
  Download,
  CheckCircle2,
  UserCheck,
  ExternalLink,
  Plus,
  Trash2,
  X,
  Radio,
  ShieldAlert,
} from 'lucide-react';
import LayoutPage from '@/components/LayoutPage';
import { useAuth } from '@/context/AuthContext';
import {
  createEquipmentItem,
  deleteEquipmentItem,
  getDashboardSummary,
  manageDashboardCase,
  updateEquipmentItem,
} from '@/lib/service/dashboard';
import {
  DashboardCaseItem,
  DashboardSummaryData,
  HelpCaseStatus,
  HelpCaseType,
  WatchConnectionState,
  WatchMonitorStatus,
} from '@/types/adminDashboard';

ChartJS.register(
  ArcElement,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend
);

const ThaPhoMap = dynamic(
  () => import('@/components/AdminDashboard/ThaPhoMap'),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-full min-h-[380px] rounded-md border border-slate-200 bg-slate-100 flex items-center justify-center text-sm text-slate-500">
        กำลังโหลดแผนที่พื้นที่ตำบลท่าโพธิ์...
      </div>
    ),
  }
);

type WatchFilter = 'all' | 'borrowed' | 'emergency' | 'available';
type CaseTypeFilter = 'all' | HelpCaseType;
type CaseStatusFilter = 'all' | HelpCaseStatus;

const MONITOR_BADGES: Record<
  WatchMonitorStatus,
  { text: string; dotClass: string; pillClass: string }
> = {
  emergency: {
    text: 'ฉุกเฉิน (เร่งด่วน)',
    dotClass: 'bg-red-600',
    pillClass: 'bg-red-50 text-red-700 border-red-200',
  },
  warning: {
    text: 'เฝ้าระวัง / แจ้งเตือน',
    dotClass: 'bg-orange-500',
    pillClass: 'bg-orange-50 text-orange-700 border-orange-200',
  },
  normal: {
    text: 'ปกติ (ในเขตปลอดภัย)',
    dotClass: 'bg-green-600',
    pillClass: 'bg-green-50 text-green-700 border-green-200',
  },
  available: {
    text: 'ว่าง (ทม.ท่าโพธิ์)',
    dotClass: 'bg-slate-500',
    pillClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

const CONNECTION_BADGES: Record<
  WatchConnectionState,
  { text: string; dotClass: string; textClass: string }
> = {
  online: {
    text: 'ออนไลน์สด',
    dotClass: 'bg-emerald-500',
    textClass: 'text-emerald-700',
  },
  idle: {
    text: 'สแตนด์บาย',
    dotClass: 'bg-amber-500',
    textClass: 'text-amber-700',
  },
  offline: {
    text: 'ออฟไลน์',
    dotClass: 'bg-slate-400',
    textClass: 'text-slate-500',
  },
  warehouse: {
    text: 'ในคลัง',
    dotClass: 'bg-slate-400',
    textClass: 'text-slate-500',
  },
};

const CASE_TYPE_LABELS: Record<HelpCaseType, string> = {
  out_of_zone: 'ออกนอกเขต',
  fall: 'หกล้ม',
  abnormal_vitals: 'ชีพจร/อุณหภูมิผิดปกติ',
  sos: 'ขอความช่วยเหลือ (SOS)',
};

const CASE_TYPE_CLASSES: Record<HelpCaseType, string> = {
  out_of_zone: 'bg-red-50 text-red-700 border-red-200',
  fall: 'bg-orange-50 text-orange-700 border-orange-200',
  abnormal_vitals: 'bg-amber-50 text-amber-800 border-amber-200',
  sos: 'bg-rose-50 text-rose-800 border-rose-200',
};

const CASE_STATUS_LABELS: Record<HelpCaseStatus, string> = {
  pending: 'รอรับเรื่อง',
  in_progress: 'กำลังดำเนินการ',
  closed: 'ปิดเคสแล้ว',
};

function csvEscape(val: unknown): string {
  const s = String(val ?? '').replace(/"/g, '""');
  return `"${s}"`;
}

const Dashboard = () => {
  const { logout } = useAuth();
  const [data, setData] = useState<DashboardSummaryData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [filter, setFilter] = useState<WatchFilter>('all');
  const [watchSearch, setWatchSearch] = useState<string>('');
  const [selectedEquipmentId, setSelectedEquipmentId] = useState<number | null>(
    null
  );
  const [focusCoords, setFocusCoords] = useState<{
    lat: number;
    lng: number;
    label?: string;
  } | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const [resetTick, setResetTick] = useState(0);

  const [caseTypeFilter, setCaseTypeFilter] = useState<CaseTypeFilter>('all');
  const [caseStatusFilter, setCaseStatusFilter] =
    useState<CaseStatusFilter>('all');
  const [caseSearch, setCaseSearch] = useState<string>('');
  const [busyCaseId, setBusyCaseId] = useState<string | null>(null);

  const [showEquipmentModal, setShowEquipmentModal] = useState(false);
  const [newEqCode, setNewEqCode] = useState('');
  const [newEqName, setNewEqName] = useState('');
  const [eqBusy, setEqBusy] = useState(false);
  const [eqError, setEqError] = useState<string | null>(null);

  const mapSectionRef = useRef<HTMLElement | null>(null);

  const loadSummary = useCallback(
    async (silent = false) => {
      try {
        if (silent) {
          setSyncing(true);
        } else {
          setLoading(true);
        }
        setErrorMsg(null);
        const res = await getDashboardSummary();
        setData(res.data);
      } catch (error) {
        if (axios.isAxiosError(error) && error.response?.status === 401) {
          logout();
          return;
        }
        console.error('Failed to load dashboard summary:', error);
        if (!silent) {
          setErrorMsg(
            'ไม่สามารถโหลดข้อมูลจากฐานข้อมูลได้ กรุณาตรวจสอบการเชื่อมต่อและสิทธิ์ผู้ดูแล'
          );
        }
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [logout]
  );

  useEffect(() => {
    loadSummary(false);
  }, [loadSummary]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      loadSummary(true);
    }, 10000);
    return () => clearInterval(timer);
  }, [autoRefresh, loadSummary]);

  const watches = useMemo(() => data?.watches ?? [], [data]);
  const recentCases = useMemo(() => data?.recentCases ?? [], [data]);
  const monthlyStats = useMemo(() => data?.monthlyStats ?? [], [data]);
  const equipmentCatalog = useMemo(() => data?.equipmentCatalog ?? [], [data]);
  const summary = data?.summary ?? {
    totalUsers: 0,
    totalTakecarePersons: 0,
    activePairedWatches: 0,
    onlineWatches: 0,
    emergencyWatches: 0,
    warningWatches: 0,
    totalEquipment: 0,
    borrowedEquipment: 0,
    availableEquipment: 0,
    directPairedCount: 0,
    totalHelpCases: 0,
    openHelpCases: 0,
    inProgressHelpCases: 0,
    totalFallRecords: 0,
    openFallCases: 0,
    medicationsScheduledToday: 0,
    medicationsTakenToday: 0,
  };

  const emergencyWatchCount = useMemo(
    () =>
      watches.filter(
        (w) => w.monitorStatus === 'emergency' || w.monitorStatus === 'warning'
      ).length,
    [watches]
  );

  const filteredWatches = useMemo(() => {
    const q = watchSearch.trim().toLowerCase();
    return watches.filter((w) => {
      if (filter === 'borrowed' && w.status !== 'borrowed') return false;
      if (filter === 'available' && w.status !== 'available') return false;
      if (
        filter === 'emergency' &&
        w.monitorStatus !== 'emergency' &&
        w.monitorStatus !== 'warning'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        w.code.toLowerCase().includes(q) ||
        (w.wearerName ?? '').toLowerCase().includes(q) ||
        (w.caregiverName ?? '').toLowerCase().includes(q) ||
        w.village.toLowerCase().includes(q)
      );
    });
  }, [watches, filter, watchSearch]);

  const selectedWatch = useMemo(
    () =>
      selectedEquipmentId !== null
        ? watches.find((w) => w.equipmentId === selectedEquipmentId) ?? null
        : null,
    [watches, selectedEquipmentId]
  );

  const filteredCases = useMemo(() => {
    const q = caseSearch.trim().toLowerCase();
    return recentCases.filter((item) => {
      if (caseTypeFilter !== 'all' && item.caseType !== caseTypeFilter) {
        return false;
      }
      if (caseStatusFilter !== 'all' && item.status !== caseStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.caseCode.toLowerCase().includes(q) ||
        item.personName.toLowerCase().includes(q) ||
        item.village.toLowerCase().includes(q) ||
        item.detailText.toLowerCase().includes(q) ||
        (item.caregiverName ?? '').toLowerCase().includes(q)
      );
    });
  }, [recentCases, caseTypeFilter, caseStatusFilter, caseSearch]);

  const handleFocusWatch = (equipmentId: number) => {
    setFocusCoords(null);
    setSelectedEquipmentId(equipmentId);
    setFocusTick((t) => t + 1);
  };

  const handleViewCaseCoordinates = (item: DashboardCaseItem) => {
    setFilter('all');
    setWatchSearch('');
    if (item.equipmentId !== null) {
      setFocusCoords(null);
      setSelectedEquipmentId(item.equipmentId);
    } else if (item.latitude !== null && item.longitude !== null) {
      setSelectedEquipmentId(null);
      setFocusCoords({
        lat: item.latitude,
        lng: item.longitude,
        label: `${item.caseCode} — ${item.personName}`,
      });
    } else {
      return;
    }
    setFocusTick((t) => t + 1);
    mapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleResetMapView = () => {
    setSelectedEquipmentId(null);
    setFocusCoords(null);
    setResetTick((t) => t + 1);
  };

  const handleCaseAction = async (
    item: DashboardCaseItem,
    action: 'receive' | 'close'
  ) => {
    if (!item.canManage || item.sourceNumericId === null) return;
    try {
      setBusyCaseId(item.id);
      setActionMsg(null);
      await manageDashboardCase({
        sourceType: item.sourceType,
        id: item.sourceNumericId,
        action,
      });
      setActionMsg({
        type: 'success',
        text:
          action === 'receive'
            ? `รับเคส ${item.caseCode} เข้าสู่การดูแลเรียบร้อยแล้ว`
            : `ปิดเคส ${item.caseCode} เรียบร้อยแล้ว`,
      });
      await loadSummary(true);
    } catch (error) {
      console.error('Failed to manage case:', error);
      setActionMsg({
        type: 'error',
        text: 'ไม่สามารถอัปเดตสถานะเคสได้ กรุณาลองใหม่อีกครั้ง',
      });
    } finally {
      setBusyCaseId(null);
    }
  };

  const handleExportCsv = () => {
    const header = [
      'รหัสเคส',
      'วัน-เวลาแจ้ง',
      'ผู้มีภาวะพึ่งพิง',
      'ผู้ดูแล',
      'เบอร์ติดต่อ',
      'พื้นที่',
      'ประเภทเหตุ',
      'รายละเอียด',
      'สถานะเคส',
      'ผู้รับเรื่อง',
      'ละติจูด',
      'ลองจิจูด',
    ];
    const rows = filteredCases.map((c) => [
      c.caseCode,
      c.reportedAt,
      c.personName,
      c.caregiverName ?? '-',
      c.caregiverPhone ?? '-',
      c.village,
      CASE_TYPE_LABELS[c.caseType],
      c.detailText,
      CASE_STATUS_LABELS[c.status],
      c.responderName ?? '-',
      c.latitude ?? '',
      c.longitude ?? '',
    ]);
    const csvContent =
      '\uFEFF' +
      [header, ...rows]
        .map((r) => r.map((cell) => csvEscape(cell)).join(','))
        .join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `afe-plus-cases-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleAddEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEqCode.trim() || !newEqName.trim()) {
      setEqError('กรุณากรอกรหัสครุภัณฑ์และชื่ออุปกรณ์');
      return;
    }
    try {
      setEqBusy(true);
      setEqError(null);
      await createEquipmentItem({
        equipment_code: newEqCode.trim(),
        equipment_name: newEqName.trim(),
      });
      setNewEqCode('');
      setNewEqName('');
      await loadSummary(true);
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setEqError(
          error.response?.data?.message || 'ไม่สามารถเพิ่มครุภัณฑ์ได้'
        );
      } else {
        setEqError('ไม่สามารถเพิ่มครุภัณฑ์ได้');
      }
    } finally {
      setEqBusy(false);
    }
  };

  const handleToggleEquipmentStatus = async (
    equipmentId: number,
    currentStatus: number
  ) => {
    try {
      setEqBusy(true);
      setEqError(null);
      await updateEquipmentItem({
        equipment_id: equipmentId,
        equipment_status: currentStatus === 1 ? 0 : 1,
      });
      await loadSummary(true);
    } catch (error) {
      console.error('Failed to update equipment:', error);
      setEqError('ไม่สามารถอัปเดตสถานะครุภัณฑ์ได้');
    } finally {
      setEqBusy(false);
    }
  };

  const handleDeleteEquipment = async (equipmentId: number) => {
    try {
      setEqBusy(true);
      setEqError(null);
      await deleteEquipmentItem(equipmentId);
      await loadSummary(true);
    } catch (error) {
      if (axios.isAxiosError(error)) {
        setEqError(error.response?.data?.message || 'ไม่สามารถลบครุภัณฑ์ได้');
      } else {
        setEqError('ไม่สามารถลบครุภัณฑ์ได้');
      }
    } finally {
      setEqBusy(false);
    }
  };

  const normalWatchCount = useMemo(
    () => watches.filter((w) => w.monitorStatus === 'normal').length,
    [watches]
  );

  const barChartData = useMemo(
    () => ({
      labels: monthlyStats.map((m) => m.monthLabel),
      datasets: [
        {
          label: 'ขอความช่วยเหลือ (SOS)',
          data: monthlyStats.map((m) => m.helpRequests),
          backgroundColor: 'rgba(225, 29, 72, 0.75)',
          borderRadius: 4,
        },
        {
          label: 'เหตุหกล้ม (Fall)',
          data: monthlyStats.map((m) => m.fallEvents),
          backgroundColor: 'rgba(234, 88, 12, 0.75)',
          borderRadius: 4,
        },
        {
          label: 'ปิดเคสสำเร็จ',
          data: monthlyStats.map((m) => m.helpResolved),
          backgroundColor: 'rgba(15, 118, 110, 0.8)',
          borderRadius: 4,
        },
      ],
    }),
    [monthlyStats]
  );

  const doughnutData = useMemo(
    () => ({
      labels: ['ปกติ (ในเขต)', 'เฝ้าระวัง/เตือน', 'ฉุกเฉิน', 'คลังว่าง'],
      datasets: [
        {
          data: [
            normalWatchCount,
            summary.warningWatches,
            summary.emergencyWatches,
            summary.availableEquipment,
          ],
          backgroundColor: ['#16a34a', '#ea580c', '#dc2626', '#94a3b8'],
          borderWidth: 2,
          borderColor: '#ffffff',
        },
      ],
    }),
    [
      normalWatchCount,
      summary.warningWatches,
      summary.emergencyWatches,
      summary.availableEquipment,
    ]
  );

  const medAdherencePct =
    summary.medicationsScheduledToday > 0
      ? Math.min(
          100,
          Math.round(
            (summary.medicationsTakenToday / summary.medicationsScheduledToday) *
              100
          )
        )
      : 0;

  const onlinePct =
    summary.activePairedWatches > 0
      ? Math.min(
          100,
          Math.round((summary.onlineWatches / summary.activePairedWatches) * 100)
        )
      : 0;

  const totalPendingAlerts = summary.openHelpCases + summary.openFallCases;

  return (
    <LayoutPage>
      <Head>
        <title>ศูนย์เฝ้าระวังผู้มีภาวะพึ่งพิง ต.ท่าโพธิ์ | AFE Plus V3</title>
      </Head>

      <div className="space-y-5">
        {/* Live Telemetry Control Bar */}
        <section className="bg-white border border-slate-200 rounded-lg px-4 py-2.5 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <button
              type="button"
              onClick={() => setAutoRefresh((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-semibold border cursor-pointer transition-colors ${
                autoRefresh
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              <Radio
                className={`w-3.5 h-3.5 ${
                  autoRefresh ? 'text-emerald-600 animate-pulse' : 'text-slate-400'
                }`}
              />
              <span>
                {autoRefresh
                  ? 'อัปเดตสดอัตโนมัติ (ทุก 10 วินาที)'
                  : 'หยุดอัปเดตอัตโนมัติชั่วคราว'}
              </span>
            </button>
            <span className="text-slate-500">
              ซิงก์ล่าสุด:{' '}
              <strong className="text-slate-700">
                {data?.generatedAt ?? '-'}
              </strong>
              {syncing && (
                <span className="ml-1.5 text-[#0f766e] font-medium">
                  กำลังซิงก์...
                </span>
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEqError(null);
                setShowEquipmentModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#0f766e]/30 bg-teal-50 text-[#0f766e] hover:bg-teal-100 text-xs font-semibold cursor-pointer"
            >
              <Watch className="w-3.5 h-3.5" />
              <span>จัดการคลังนาฬิกา ({summary.totalEquipment})</span>
            </button>
            <button
              type="button"
              onClick={() => loadSummary(false)}
              disabled={loading || syncing}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading || syncing ? 'animate-spin' : ''}`}
              />
              <span>รีเฟรชทันที</span>
            </button>
          </div>
        </section>

        {errorMsg && (
          <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-md text-sm flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => loadSummary(false)}
              className="px-3 py-1 bg-white border border-red-300 rounded text-xs font-medium hover:bg-red-100 cursor-pointer"
            >
              ลองใหม่
            </button>
          </div>
        )}

        {actionMsg && (
          <div
            className={`px-4 py-2.5 rounded-md border text-sm flex items-center justify-between gap-2 ${
              actionMsg.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <span>{actionMsg.text}</span>
            <button
              type="button"
              onClick={() => setActionMsg(null)}
              className="text-xs font-semibold underline bg-transparent border-0 cursor-pointer"
            >
              ปิด
            </button>
          </div>
        )}

        {/* Section 1: Interactive Tha Pho Map + Watch List */}
        <section
          ref={mapSectionRef}
          id="map-section"
          className="bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden scroll-mt-16"
        >
          <div className="px-4 py-2.5 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-800 flex items-center gap-2 m-0">
                <MapPin className="w-4 h-4 text-[#0f766e] shrink-0" />
                <span>
                  แผนที่ติดตามจุดนาฬิกา — ตำบลท่าโพธิ์ อำเภอเมืองพิษณุโลก
                </span>
              </h2>
              <p className="text-xs text-slate-500 m-0 mt-0.5">
                รวมนาฬิกาที่เชื่อมต่อตรงผ่าน PIN ผู้ดูแล ({summary.directPairedCount} ชุด) และครุภัณฑ์ยืม-คืน ({summary.totalEquipment} ชุด) พร้อมรัศมี R1 / R2 แบบเรียลไทม์
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs shrink-0">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
                <span className="w-2 h-2 rounded-full bg-red-600" />
                ฉุกเฉิน / นอก R2
              </span>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200">
                <span className="w-2 h-2 rounded-full bg-orange-500" />
                เฝ้าระวัง / เตือน
              </span>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-green-50 text-green-700 border border-green-200">
                <span className="w-2 h-2 rounded-full bg-green-600" />
                ปกติ (ในเขต)
              </span>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                <span className="w-2 h-2 rounded-full bg-slate-500" />
                ว่าง (ทม.ท่าโพธิ์)
              </span>
              <button
                type="button"
                onClick={handleResetMapView}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 font-medium cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>รีเซ็ตมุมมอง</span>
              </button>
            </div>
          </div>

          <div className="p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8 xl:col-span-9 flex flex-col">
              <div className="h-[calc(100vh-270px)] min-h-[380px] max-h-[580px]">
                <ThaPhoMap
                  watches={filteredWatches}
                  selectedEquipmentId={selectedEquipmentId}
                  focusCoords={focusCoords}
                  focusTick={focusTick}
                  resetTick={resetTick}
                  onSelectEquipment={setSelectedEquipmentId}
                />
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] sm:text-xs text-slate-500 mt-1.5">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-4 h-3 rounded-sm border-2 border-dashed border-[#0f766e] bg-[#0f766e]/10" />
                  เส้นประเขียวอมฟ้า: ขอบเขต ต.ท่าโพธิ์ (650106)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-green-700 bg-green-500/20" />
                  วงทึบเขียว: เขตปลอดภัยชั้นใน (R1)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-dashed border-yellow-600 bg-yellow-400/10" />
                  วงประเหลือง: เขตปลอดภัยชั้นนอก (R2)
                </span>
              </div>
            </div>

            <div className="lg:col-span-4 xl:col-span-3 flex flex-col border border-slate-200 rounded-md bg-slate-50/70 lg:h-[calc(100vh-270px)] lg:min-h-[380px] lg:max-h-[580px]">
              <div className="p-3 border-b border-slate-200 bg-white rounded-t-md shrink-0 space-y-2">
                <div className="text-xs font-semibold text-slate-600">
                  รายการนาฬิกาในระบบ ({filteredWatches.length} ชุด)
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={watchSearch}
                    onChange={(e) => setWatchSearch(e.target.value)}
                    placeholder="ค้นหาชื่อผู้สวมใส่ / รหัส / หมู่บ้าน..."
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0f766e] text-slate-800"
                  />
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { key: 'all', label: `ทั้งหมด (${watches.length})` },
                      {
                        key: 'borrowed',
                        label: `ใช้งาน (${summary.activePairedWatches})`,
                      },
                      {
                        key: 'emergency',
                        label: `แจ้งเตือน (${emergencyWatchCount})`,
                      },
                      {
                        key: 'available',
                        label: `คลังว่าง (${summary.availableEquipment})`,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setFilter(tab.key)}
                      className={`px-2 py-1.5 rounded text-xs font-medium border transition-colors cursor-pointer ${
                        filter === tab.key
                          ? 'bg-[#0f766e] text-white border-[#0f766e]'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-2.5 space-y-2 overflow-y-auto flex-1">
                {loading && watches.length === 0 ? (
                  <div className="text-center py-8 text-sm text-slate-500">
                    กำลังดึงข้อมูลอุปกรณ์จากฐานข้อมูล...
                  </div>
                ) : filteredWatches.length === 0 ? (
                  <div className="text-center py-8 text-sm text-slate-500">
                    ไม่พบรายการนาฬิกาที่ตรงกับเงื่อนไข
                  </div>
                ) : (
                  filteredWatches.map((watch) => {
                    const badge = MONITOR_BADGES[watch.monitorStatus];
                    const conn = CONNECTION_BADGES[watch.connectionState];
                    const isSelected = selectedEquipmentId === watch.equipmentId;

                    return (
                      <button
                        key={watch.watchKey}
                        type="button"
                        onClick={() => handleFocusWatch(watch.equipmentId)}
                        className={`w-full text-left p-2.5 rounded-md border bg-white transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-[#0f766e] ring-2 ring-[#0f766e]/20'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {watch.code}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-semibold ${conn.textClass}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${conn.dotClass}`}
                              />
                              {conn.text}
                            </span>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-full border shrink-0 ${badge.pillClass}`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${badge.dotClass}`}
                            />
                            {badge.text}
                          </span>
                        </div>

                        <div className="mt-1 text-sm font-semibold text-[#0f766e]">
                          {watch.wearerName
                            ? watch.wearerAge !== null
                              ? `${watch.wearerName} (${watch.wearerAge} ปี)`
                              : watch.wearerName
                            : 'ประจำคลังครุภัณฑ์ (ยังไม่มีผู้สวมใส่)'}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {watch.statusReason}
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5">
                          {watch.village}
                        </div>

                        <div className="mt-1.5 pt-1.5 border-t border-slate-100 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                          {watch.status === 'borrowed' && (
                            <>
                              <span
                                className={`inline-flex items-center gap-1 ${
                                  watch.isHrAbnormal
                                    ? 'text-red-600 font-semibold'
                                    : ''
                                }`}
                              >
                                <Activity className="w-3.5 h-3.5 text-rose-600" />
                                {watch.heartRate ?? '-'} bpm
                                {watch.sensorOffWrist && (
                                  <span className="text-[10px] text-amber-700">
                                    (ถอด)
                                  </span>
                                )}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 ${
                                  watch.isTempAbnormal
                                    ? 'text-red-600 font-semibold'
                                    : ''
                                }`}
                              >
                                <Thermometer className="w-3.5 h-3.5 text-amber-600" />
                                {watch.temperature ?? '-'} °C
                              </span>
                              {watch.medicationsTotalToday > 0 && (
                                <span className="inline-flex items-center gap-1 text-sky-700">
                                  <Pill className="w-3.5 h-3.5" />
                                  {watch.medicationsTakenToday}/
                                  {watch.medicationsTotalToday}
                                </span>
                              )}
                            </>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <BatteryCharging className="w-3.5 h-3.5 text-emerald-600" />
                            {watch.battery !== null ? `${watch.battery}%` : '-'}
                          </span>
                        </div>

                        <div className="mt-1 text-[11px] text-slate-400 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>อัปเดต: {watch.lastUpdatedAt}</span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Live Wearer Inspector */}
          {selectedWatch && selectedWatch.status === 'borrowed' && (
            <div className="mx-3 sm:mx-4 mb-4 p-4 rounded-lg border border-[#0f766e]/30 bg-teal-50/40">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-teal-200/70">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#0f766e] text-white text-xs font-bold">
                      {selectedWatch.code}
                    </span>
                    <h3 className="text-base font-bold text-slate-900 m-0">
                      {selectedWatch.wearerName}
                      {selectedWatch.wearerAge !== null
                        ? ` (อายุ ${selectedWatch.wearerAge} ปี)`
                        : ''}
                    </h3>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold rounded-full border ${
                        MONITOR_BADGES[selectedWatch.monitorStatus].pillClass
                      }`}
                    >
                      {selectedWatch.statusReason}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 m-0 mt-1">
                    ที่อยู่: {selectedWatch.village} · อัปเดตล่าสุด:{' '}
                    {selectedWatch.lastUpdatedAt}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${selectedWatch.currentLat},${selectedWatch.currentLng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0f766e] hover:bg-[#0d655e] text-white text-xs font-semibold no-underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>นำทางไปหาผู้สวมใส่</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setSelectedEquipmentId(null)}
                    className="p-1.5 rounded-md border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                    aria-label="ปิดรายละเอียด"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-3 text-xs">
                <div className="bg-white rounded-md border border-slate-200 p-3 space-y-1">
                  <div className="font-semibold text-slate-500">
                    ผู้ดูแลและเบอร์ติดต่อ
                  </div>
                  <div className="text-sm font-bold text-slate-800">
                    {selectedWatch.caregiverName ?? '-'}
                  </div>
                  {selectedWatch.caregiverPhone ? (
                    <a
                      href={`tel:${selectedWatch.caregiverPhone}`}
                      className="inline-flex items-center gap-1 text-[#0f766e] font-semibold hover:underline no-underline"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>{selectedWatch.caregiverPhone}</span>
                    </a>
                  ) : (
                    <div className="text-slate-400">ไม่มีเบอร์ติดต่อผู้ดูแล</div>
                  )}
                </div>

                <div className="bg-white rounded-md border border-slate-200 p-3 space-y-1">
                  <div className="font-semibold text-slate-500">
                    สัญญาณชีพปัจจุบัน
                  </div>
                  <div className="flex items-center gap-3 text-sm font-bold text-slate-800">
                    <span>
                      <Activity className="w-4 h-4 text-rose-600 inline mr-1" />
                      {selectedWatch.heartRate ?? '-'} bpm
                    </span>
                    <span>
                      <Thermometer className="w-4 h-4 text-amber-600 inline mr-1" />
                      {selectedWatch.temperature ?? '-'} °C
                    </span>
                  </div>
                  <div className="text-slate-500">
                    เกณฑ์: {selectedWatch.hrMinThreshold ?? '-'}–
                    {selectedWatch.hrMaxThreshold ?? '-'} bpm · ไม่เกิน{' '}
                    {selectedWatch.tempMaxThreshold ?? '-'} °C
                    {selectedWatch.sensorOffWrist && (
                      <span className="block text-amber-700 font-medium mt-0.5">
                        * เซนเซอร์ตรวจพบการถอดนาฬิกา (แสดงค่าล่าสุดที่วัดได้)
                      </span>
                    )}
                  </div>
                </div>

                <div className="bg-white rounded-md border border-slate-200 p-3 space-y-1">
                  <div className="font-semibold text-slate-500">
                    เขตปลอดภัย &amp; การกินยาวันนี้
                  </div>
                  <div className="text-sm font-bold text-slate-800">
                    ห่างบ้าน{' '}
                    {selectedWatch.distanceFromHomeM !== null
                      ? `${selectedWatch.distanceFromHomeM} ม.`
                      : '-'}{' '}
                    <span className="text-xs font-normal text-slate-500">
                      (R1: {selectedWatch.safezoneR1} / R2:{' '}
                      {selectedWatch.safezoneR2} ม.)
                    </span>
                  </div>
                  <div className="text-slate-600">
                    กินยาวันนี้:{' '}
                    <strong>
                      {selectedWatch.medicationsTakenToday}/
                      {selectedWatch.medicationsTotalToday} มื้อ
                    </strong>{' '}
                    · แบต{' '}
                    <strong>
                      {selectedWatch.battery !== null
                        ? `${selectedWatch.battery}%`
                        : '-'}
                    </strong>
                  </div>
                </div>

                <div className="bg-white rounded-md border border-slate-200 p-3 space-y-1">
                  <div className="font-semibold text-slate-500">
                    โรคประจำตัว / ยาประจำ
                  </div>
                  <div className="text-slate-800">
                    <strong>โรคประจำตัว:</strong>{' '}
                    {selectedWatch.chronicDisease?.trim() || 'ไม่ระบุ'}
                  </div>
                  <div className="text-slate-700">
                    <strong>ยาที่ใช้:</strong>{' '}
                    {selectedWatch.regularMedication?.trim() || 'ไม่ระบุ'}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Section 2: 4 Live Summary KPI Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-500 m-0">
                  บัญชีผู้ใช้งานระบบ
                </p>
                <p className="text-2xl font-bold text-slate-900 mt-1 mb-0">
                  {summary.totalUsers}{' '}
                  <span className="text-sm font-normal text-slate-500">
                    บัญชี
                  </span>
                </p>
              </div>
              <div className="w-10 h-10 rounded-md bg-teal-50 border border-teal-100 flex items-center justify-center text-[#0f766e] shrink-0">
                <Users className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
              <span>ผู้ดูแล &amp; เจ้าหน้าที่</span>
              <Link
                href="/admin/user_management"
                className="text-[#0f766e] font-medium hover:underline no-underline"
              >
                จัดการสิทธิ์ →
              </Link>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-500 m-0">
                  ผู้มีภาวะพึ่งพิง &amp; กินยาวันนี้
                </p>
                <p className="text-2xl font-bold text-slate-900 mt-1 mb-0">
                  {summary.totalTakecarePersons}{' '}
                  <span className="text-sm font-normal text-slate-500">ราย</span>
                </p>
              </div>
              <div className="w-10 h-10 rounded-md bg-sky-50 border border-sky-100 flex items-center justify-center text-sky-700 shrink-0">
                <HeartHandshake className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
              <span>ติดตามสด {summary.activePairedWatches} ราย</span>
              <span className="text-sky-700 font-semibold">
                กินยา {summary.medicationsTakenToday}/
                {summary.medicationsScheduledToday} มื้อ
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-500 m-0">
                  นาฬิกาเฝ้าระวัง &amp; คลังครุภัณฑ์
                </p>
                <p className="text-2xl font-bold text-slate-900 mt-1 mb-0">
                  {summary.activePairedWatches}{' '}
                  <span className="text-sm font-normal text-slate-500">
                    ชุดใช้งาน
                  </span>
                </p>
              </div>
              <div className="w-10 h-10 rounded-md bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-700 shrink-0">
                <Watch className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
              <span className="text-emerald-700 font-semibold">
                ออนไลน์สด {summary.onlineWatches} ชุด
              </span>
              <button
                type="button"
                onClick={() => {
                  setEqError(null);
                  setShowEquipmentModal(true);
                }}
                className="text-[#0f766e] font-medium hover:underline bg-transparent border-0 p-0 cursor-pointer"
              >
                คลัง {summary.totalEquipment} (ว่าง {summary.availableEquipment})
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-500 m-0">
                  เคสฉุกเฉิน &amp; แจ้งเตือน
                </p>
                <p className="text-2xl font-bold text-slate-900 mt-1 mb-0">
                  {totalPendingAlerts}{' '}
                  <span className="text-sm font-normal text-slate-500">
                    เคสเปิดอยู่
                  </span>
                </p>
              </div>
              <div className="w-10 h-10 rounded-md bg-red-50 border border-red-100 flex items-center justify-center text-red-600 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
              <span>
                สะสม SOS {summary.totalHelpCases} / ล้ม {summary.totalFallRecords}
              </span>
              {emergencyWatchCount > 0 ? (
                <span className="text-red-600 font-semibold">
                  เตือน {emergencyWatchCount} เรือน
                </span>
              ) : (
                <span className="text-emerald-700 font-medium">ปกติ</span>
              )}
            </div>
          </div>
        </section>

        {/* Section 3: Analytics Charts Row */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-base font-bold text-slate-800 m-0">
                  สถิติการแจ้งเหตุฉุกเฉิน การหกล้ม และการช่วยเหลือสำเร็จ รายเดือน
                </h2>
                <p className="text-xs text-slate-500 m-0 mt-0.5">
                  ข้อมูลสถิติจริงปีปัจจุบันตามเวลาประเทศไทย (Asia/Bangkok)
                </p>
              </div>
            </div>
            <div className="h-[240px]">
              <Bar
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: {
                    legend: { position: 'top' },
                  },
                  scales: {
                    y: { beginAtZero: true, ticks: { precision: 0 } },
                  },
                }}
                data={barChartData}
              />
            </div>
          </div>

          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-4 shadow-sm flex flex-col justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-800 m-0">
                สัดส่วนสถานะนาฬิกาเฝ้าระวัง
              </h2>
              <p className="text-xs text-slate-500 m-0 mt-0.5">
                ภาพรวมความพร้อมของอุปกรณ์ทั้งหมดในตำบลท่าโพธิ์
              </p>
            </div>

            <div className="h-[155px] my-2 flex items-center justify-center">
              <Doughnut
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  cutout: '62%',
                  plugins: {
                    legend: { position: 'right' },
                  },
                }}
                data={doughnutData}
              />
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
              <div>
                <div className="flex justify-between text-slate-600 mb-1">
                  <span>ความพร้อมออนไลน์สดของนาฬิกา</span>
                  <strong className="text-emerald-700">{onlinePct}%</strong>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full transition-all"
                    style={{ width: `${onlinePct}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-slate-600 mb-1">
                  <span>อัตราการรับประทานยาวันนี้</span>
                  <strong className="text-sky-700">{medAdherencePct}%</strong>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-sky-600 rounded-full transition-all"
                    style={{ width: `${medAdherencePct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 4: Actionable Emergency & Alert Cases Table */}
        <section className="bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-800 m-0 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-rose-600" />
                  <span>
                    ศูนย์รับเรื่องและจัดการเคสฉุกเฉิน ({filteredCases.length} รายการ)
                  </span>
                </h2>
                <p className="text-xs text-slate-500 m-0 mt-0.5">
                  สามารถกด &quot;รับเคส&quot; / &quot;ปิดเคส&quot; ดูพิกัดบนแผนที่ หรือส่งออกเป็นไฟล์ CSV ได้ทันที
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={filteredCases.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>ส่งออก CSV</span>
                </button>
                <Link
                  href="/admin/additional_help"
                  className="inline-flex items-center gap-1 text-sm font-medium text-[#0f766e] hover:underline no-underline"
                >
                  <span>ดูรายงานทั้งหมด</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: 'all', label: 'ทั้งหมด' },
                    { key: 'sos', label: 'SOS' },
                    { key: 'fall', label: 'หกล้ม' },
                    { key: 'out_of_zone', label: 'ออกนอกเขต' },
                    { key: 'abnormal_vitals', label: 'ชีพจร/อุณหภูมิ' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setCaseTypeFilter(t.key)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer ${
                      caseTypeFilter === t.key
                        ? 'bg-[#0f766e] text-white border-[#0f766e]'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={caseStatusFilter}
                  onChange={(e) =>
                    setCaseStatusFilter(e.target.value as CaseStatusFilter)
                  }
                  className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-700"
                >
                  <option value="all">สถานะ: ทั้งหมด</option>
                  <option value="pending">รอรับเรื่อง</option>
                  <option value="in_progress">กำลังดำเนินการ</option>
                  <option value="closed">ปิดเคสแล้ว</option>
                </select>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={caseSearch}
                    onChange={(e) => setCaseSearch(e.target.value)}
                    placeholder="ค้นหารหัสเคส / ชื่อ..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-md bg-white text-slate-800 w-48"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">รหัสเคส</th>
                  <th className="px-4 py-3 font-semibold">วัน-เวลาแจ้ง</th>
                  <th className="px-4 py-3 font-semibold">
                    ผู้มีภาวะพึ่งพิง / ผู้ดูแล
                  </th>
                  <th className="px-4 py-3 font-semibold">ประเภทและรายละเอียด</th>
                  <th className="px-4 py-3 font-semibold">สถานะเคส</th>
                  <th className="px-4 py-3 font-semibold">ผู้รับเคส</th>
                  <th className="px-4 py-3 font-semibold text-right">
                    ดำเนินการ / พิกัด
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredCases.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      {loading
                        ? 'กำลังโหลดรายการเคส...'
                        : 'ไม่พบรายการเคสที่ตรงกับเงื่อนไข'}
                    </td>
                  </tr>
                ) : (
                  filteredCases.map((item) => {
                    const hasMapTarget =
                      item.equipmentId !== null ||
                      (item.latitude !== null && item.longitude !== null);
                    const isBusy = busyCaseId === item.id;

                    return (
                      <tr key={item.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3 font-semibold text-slate-800 whitespace-nowrap">
                          {item.caseCode}
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                          {item.reportedAt}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-800">
                            {item.personName}
                          </div>
                          <div className="text-xs text-slate-500">
                            {item.village}
                          </div>
                          {item.caregiverName && (
                            <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                              <span>ผู้ดูแล: {item.caregiverName}</span>
                              {item.caregiverPhone && (
                                <a
                                  href={`tel:${item.caregiverPhone}`}
                                  className="inline-flex items-center gap-0.5 text-[#0f766e] font-semibold hover:underline no-underline"
                                >
                                  <Phone className="w-3 h-3" />
                                  {item.caregiverPhone}
                                </a>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block px-2.5 py-0.5 text-xs font-medium rounded-full border mb-1 ${
                              CASE_TYPE_CLASSES[item.caseType]
                            }`}
                          >
                            {CASE_TYPE_LABELS[item.caseType]}
                          </span>
                          <div className="text-xs text-slate-600">
                            {item.detailText}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2.5 py-0.5 text-xs font-medium rounded-full border ${
                              item.status === 'pending'
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : item.status === 'in_progress'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}
                          >
                            {CASE_STATUS_LABELS[item.status]}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {item.responderName ?? (
                            <span className="text-slate-400 italic">
                              รอเจ้าหน้าที่รับเรื่อง
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {item.canManage && item.status === 'pending' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleCaseAction(item, 'receive')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-40 cursor-pointer border-0"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>รับเคส</span>
                              </button>
                            )}
                            {item.canManage && item.status !== 'closed' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleCaseAction(item, 'close')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40 cursor-pointer border-0"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>ปิดเคส</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleViewCaseCoordinates(item)}
                              disabled={!hasMapTarget}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-[#0f766e] hover:bg-[#0d655e] text-white disabled:opacity-40 cursor-pointer border-0"
                            >
                              <MapPin className="w-3.5 h-3.5" />
                              <span>ดูพิกัด</span>
                            </button>
                            {item.latitude !== null && item.longitude !== null && (
                              <a
                                href={`https://www.google.com/maps/dir/?api=1&destination=${item.latitude},${item.longitude}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 no-underline"
                                title="เปิดนำทาง Google Maps"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Equipment Inventory Management Modal */}
      {showEquipmentModal && (
        <div className="fixed inset-0 z-[1050] bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg border border-slate-200 shadow-xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900 m-0">
                  จัดการคลังครุภัณฑ์นาฬิกา (equipment)
                </h3>
                <p className="text-xs text-slate-500 m-0 mt-0.5">
                  เพิ่มรหัสครุภัณฑ์นาฬิกาเข้าคลังหรือปรับสถานะพร้อมใช้งาน / ถูกยืม
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEquipmentModal(false)}
                className="p-1.5 rounded-md border border-slate-200 text-slate-500 hover:bg-slate-50 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {eqError && (
                <div className="px-3 py-2 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs">
                  {eqError}
                </div>
              )}

              <form
                onSubmit={handleAddEquipment}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-slate-50 p-3 rounded-md border border-slate-200"
              >
                <div className="sm:col-span-4">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    รหัสครุภัณฑ์
                  </label>
                  <input
                    type="text"
                    value={newEqCode}
                    onChange={(e) => setNewEqCode(e.target.value)}
                    placeholder="เช่น AFE-001"
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md bg-white text-slate-800"
                  />
                </div>
                <div className="sm:col-span-5">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    ชื่ออุปกรณ์ / รุ่น
                  </label>
                  <input
                    type="text"
                    value={newEqName}
                    onChange={(e) => setNewEqName(e.target.value)}
                    placeholder="เช่น สมาร์ทวอทช์ GPS AFE+"
                    className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md bg-white text-slate-800"
                  />
                </div>
                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    disabled={eqBusy}
                    className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold rounded-md bg-[#0f766e] hover:bg-[#0d655e] text-white cursor-pointer disabled:opacity-50 border-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>เพิ่มครุภัณฑ์</span>
                  </button>
                </div>
              </form>

              <div className="border border-slate-200 rounded-md overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">รหัส</th>
                      <th className="px-3 py-2.5 font-semibold">ชื่ออุปกรณ์</th>
                      <th className="px-3 py-2.5 font-semibold">สถานะ</th>
                      <th className="px-3 py-2.5 font-semibold text-right">
                        จัดการ
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {equipmentCatalog.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-3 py-6 text-center text-slate-500"
                        >
                          ยังไม่มีรายการครุภัณฑ์ในคลัง (ระบบกำลังแสดงนาฬิกาที่ผูก PIN ผู้ดูแลโดยตรง {summary.directPairedCount} ชุด)
                        </td>
                      </tr>
                    ) : (
                      equipmentCatalog.map((eq) => (
                        <tr key={eq.equipmentId}>
                          <td className="px-3 py-2.5 font-bold text-slate-800">
                            {eq.code}
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">
                            <div>{eq.name}</div>
                            {eq.borrowerName && (
                              <div className="text-[11px] text-slate-500">
                                ผู้ยืม: {eq.borrowerName}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full font-semibold border ${
                                eq.status === 1
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                              }`}
                            >
                              {eq.status === 1 ? 'พร้อมใช้งาน' : 'ถูกยืม'}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-1.5">
                            <button
                              type="button"
                              disabled={eqBusy}
                              onClick={() =>
                                handleToggleEquipmentStatus(
                                  eq.equipmentId,
                                  eq.status
                                )
                              }
                              className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                            >
                              สลับสถานะ
                            </button>
                            <button
                              type="button"
                              disabled={eqBusy}
                              onClick={() =>
                                handleDeleteEquipment(eq.equipmentId)
                              }
                              className="p-1 rounded border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 cursor-pointer inline-flex items-center"
                              title="ลบครุภัณฑ์"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </LayoutPage>
  );
};

export default Dashboard;
