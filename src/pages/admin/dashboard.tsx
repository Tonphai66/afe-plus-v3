import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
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
} from 'lucide-react';
import LayoutPage from '@/components/LayoutPage';
import { getDashboardSummary } from '@/lib/service/dashboard';
import {
  DashboardCaseItem,
  DashboardSummaryData,
  HelpCaseStatus,
  HelpCaseType,
  WatchMonitorStatus,
} from '@/types/adminDashboard';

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

const MONITOR_BADGES: Record<
  WatchMonitorStatus,
  { text: string; dotClass: string; pillClass: string }
> = {
  emergency: {
    text: 'ฉุกเฉิน (นอกเขต R2)',
    dotClass: 'bg-red-600',
    pillClass: 'bg-red-50 text-red-700 border-red-200',
  },
  warning: {
    text: 'เฝ้าระวัง (นอกเขต R1)',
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

const Dashboard = () => {
  const [data, setData] = useState<DashboardSummaryData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [filter, setFilter] = useState<WatchFilter>('all');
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

  const mapSectionRef = useRef<HTMLElement | null>(null);

  const loadSummary = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await getDashboardSummary();
      setData(res.data);
    } catch (error) {
      console.error('Failed to load dashboard summary:', error);
      setErrorMsg('ไม่สามารถโหลดข้อมูลจากฐานข้อมูลได้ กรุณาตรวจสอบการเชื่อมต่อและสิทธิ์ผู้ดูแล');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const watches = useMemo(() => data?.watches ?? [], [data]);
  const recentCases = useMemo(() => data?.recentCases ?? [], [data]);
  const summary = data?.summary ?? {
    totalUsers: 0,
    totalTakecarePersons: 0,
    totalEquipment: 0,
    borrowedEquipment: 0,
    availableEquipment: 0,
    totalHelpCases: 0,
    openHelpCases: 0,
    totalFallRecords: 0,
  };

  const emergencyWatchCount = useMemo(
    () =>
      watches.filter(
        (w) => w.monitorStatus === 'emergency' || w.monitorStatus === 'warning'
      ).length,
    [watches]
  );

  const filteredWatches = useMemo(() => {
    if (filter === 'all') return watches;
    if (filter === 'borrowed') {
      return watches.filter((w) => w.status === 'borrowed');
    }
    if (filter === 'available') {
      return watches.filter((w) => w.status === 'available');
    }
    return watches.filter(
      (w) => w.monitorStatus === 'emergency' || w.monitorStatus === 'warning'
    );
  }, [watches, filter]);

  const handleFocusWatch = (equipmentId: number) => {
    setFocusCoords(null);
    setSelectedEquipmentId(equipmentId);
    setFocusTick((t) => t + 1);
  };

  const handleViewCaseCoordinates = (item: DashboardCaseItem) => {
    setFilter('all');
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

  return (
    <LayoutPage>
      <div className="space-y-5">
        {errorMsg && (
          <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-md text-sm flex items-center justify-between gap-2">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={loadSummary}
              className="px-3 py-1 bg-white border border-red-300 rounded text-xs font-medium hover:bg-red-100 cursor-pointer"
            >
              ลองใหม่
            </button>
          </div>
        )}

        {/* Section 1 (Top Above-the-Fold): Interactive Tha Pho Map */}
        <section
          ref={mapSectionRef}
          id="map-section"
          className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden scroll-mt-16"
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
                แสดงกรอบพื้นที่ตำบลท่าโพธิ์ รัศมีเขตปลอดภัยชั้นใน (R1) และชั้นนอก (R2) จากฐานข้อมูลจริง
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs shrink-0">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
                <span className="w-2 h-2 rounded-full bg-red-600" />
                ฉุกเฉิน / นอก R2
              </span>
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-orange-50 text-orange-700 border border-orange-200">
                <span className="w-2 h-2 rounded-full bg-orange-500" />
                เฝ้าระวัง / นอก R1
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
              <button
                type="button"
                onClick={loadSummary}
                disabled={loading}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 text-slate-700 bg-white hover:bg-slate-50 font-medium cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                />
                <span>รีเฟรช</span>
              </button>
            </div>
          </div>

          <div className="p-3 sm:p-4 grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-9 flex flex-col">
              <div className="h-[calc(100vh-235px)] min-h-[380px] max-h-[600px]">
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

            <div className="lg:col-span-3 flex flex-col border border-slate-200 rounded-md bg-slate-50/70 lg:h-[calc(100vh-235px)] lg:min-h-[380px] lg:max-h-[600px]">
              <div className="p-3 border-b border-slate-200 bg-white rounded-t-md shrink-0">
                <div className="text-xs font-semibold text-slate-600 mb-2">
                  กรองสถานะนาฬิกา ({filteredWatches.length} ชุด)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { key: 'all', label: `ทั้งหมด (${watches.length})` },
                      {
                        key: 'borrowed',
                        label: `ถูกยืม (${summary.borrowedEquipment})`,
                      },
                      {
                        key: 'emergency',
                        label: `ฉุกเฉิน (${emergencyWatchCount})`,
                      },
                      {
                        key: 'available',
                        label: `ว่าง (${summary.availableEquipment})`,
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
                    ไม่มีรายการนาฬิกาในหมวดหมู่นี้
                  </div>
                ) : (
                  filteredWatches.map((watch) => {
                    const badge = MONITOR_BADGES[watch.monitorStatus];
                    const isSelected = selectedEquipmentId === watch.equipmentId;

                    return (
                      <button
                        key={watch.equipmentId}
                        type="button"
                        onClick={() => handleFocusWatch(watch.equipmentId)}
                        className={`w-full text-left p-2.5 rounded-md border bg-white transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-[#0f766e] ring-2 ring-[#0f766e]/20'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-sm font-bold text-slate-900">
                            {watch.code}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-full border ${badge.pillClass}`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${badge.dotClass}`}
                            />
                            {badge.text}
                          </span>
                        </div>

                        <div className="mt-1 text-sm font-semibold text-[#0f766e]">
                          {watch.wearerName
                            ? watch.wearerName
                            : 'ประจำคลังครุภัณฑ์ (ยังไม่มีผู้สวมใส่)'}
                        </div>
                        <div className="text-xs text-slate-600">{watch.village}</div>

                        <div className="mt-1.5 pt-1.5 border-t border-slate-100 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600">
                          {watch.status === 'borrowed' && (
                            <>
                              <span className="inline-flex items-center gap-1">
                                <Activity className="w-3.5 h-3.5 text-rose-600" />
                                {watch.heartRate ?? '-'} bpm
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <Thermometer className="w-3.5 h-3.5 text-amber-600" />
                                {watch.temperature ?? '-'} °C
                              </span>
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
        </section>

        {/* Section 2: 4 Summary Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-500 m-0">
                  บัญชีผู้ใช้งานทั้งหมด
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
              <span>ตารางฐานข้อมูล: users</span>
              <Link
                href="/admin/user_management"
                className="text-[#0f766e] font-medium hover:underline no-underline"
              >
                จัดการสิทธิ์
              </Link>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-500 m-0">
                  ผู้มีภาวะพึ่งพิงในระบบ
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
              <span>ตาราง: takecareperson</span>
              <span className="text-slate-700 font-medium">
                สวมใส่นาฬิกา {summary.borrowedEquipment} ชุด
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-500 m-0">
                  ครุภัณฑ์นาฬิกา
                </p>
                <p className="text-2xl font-bold text-slate-900 mt-1 mb-0">
                  {summary.totalEquipment}{' '}
                  <span className="text-sm font-normal text-slate-500">ชุด</span>
                </p>
              </div>
              <div className="w-10 h-10 rounded-md bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-700 shrink-0">
                <Watch className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
              <Link
                href="/admin/borrow_equipment"
                className="text-[#0f766e] font-medium hover:underline no-underline"
              >
                ตาราง: equipment
              </Link>
              <span className="font-medium text-slate-700">
                ถูกยืม{' '}
                <span className="text-[#0f766e]">
                  {summary.borrowedEquipment}
                </span>{' '}
                / ว่าง{' '}
                <span className="text-slate-600">
                  {summary.availableEquipment}
                </span>
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-500 m-0">
                  ขอความช่วยเหลือ &amp; หกล้ม
                </p>
                <p className="text-2xl font-bold text-slate-900 mt-1 mb-0">
                  {summary.totalHelpCases + summary.totalFallRecords}{' '}
                  <span className="text-sm font-normal text-slate-500">
                    รายการ
                  </span>
                </p>
              </div>
              <div className="w-10 h-10 rounded-md bg-red-50 border border-red-100 flex items-center justify-center text-red-600 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between">
              <span>
                extendedhelp ({summary.totalHelpCases}) / fall_records (
                {summary.totalFallRecords})
              </span>
              {summary.openHelpCases > 0 ? (
                <span className="text-red-600 font-semibold">
                  ค้าง {summary.openHelpCases} เคส
                </span>
              ) : (
                <span className="text-emerald-700 font-medium">ปกติ</span>
              )}
            </div>
          </div>
        </section>

        {/* Section 3: Recent Emergency Cases Table */}
        <section className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-800 m-0">
                ตารางเคสฉุกเฉินและขอความช่วยเหลือล่าสุด
              </h2>
              <p className="text-xs text-slate-500 m-0 mt-0.5">
                กดปุ่ม &quot;ดูพิกัด&quot; เพื่อเลื่อนขึ้นไปซูมตำแหน่งบนแผนที่ตำบลท่าโพธิ์ทันที
              </p>
            </div>
            <Link
              href="/admin/additional_help"
              className="inline-flex items-center gap-1 text-sm font-medium text-[#0f766e] hover:underline no-underline"
            >
              <span>ดูรายการทั้งหมด</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">รหัสเคส</th>
                  <th className="px-4 py-3 font-semibold">วัน-เวลาแจ้ง</th>
                  <th className="px-4 py-3 font-semibold">
                    ผู้มีภาวะพึ่งพิง / พื้นที่
                  </th>
                  <th className="px-4 py-3 font-semibold">ประเภทเหตุ</th>
                  <th className="px-4 py-3 font-semibold">สถานะเคส</th>
                  <th className="px-4 py-3 font-semibold">ผู้รับเคส</th>
                  <th className="px-4 py-3 font-semibold text-right">
                    พิกัดแผนที่
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {recentCases.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      {loading
                        ? 'กำลังโหลดรายการเคส...'
                        : 'ยังไม่มีข้อมูลการแจ้งขอความช่วยเหลือหรือเหตุหกล้มในฐานข้อมูล'}
                    </td>
                  </tr>
                ) : (
                  recentCases.map((item) => {
                    const hasMapTarget =
                      item.equipmentId !== null ||
                      (item.latitude !== null && item.longitude !== null);

                    return (
                      <tr key={item.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3 font-medium text-slate-800 whitespace-nowrap">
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
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2.5 py-0.5 text-xs font-medium rounded-full border ${
                              CASE_TYPE_CLASSES[item.caseType]
                            }`}
                          >
                            {CASE_TYPE_LABELS[item.caseType]}
                          </span>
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
                          <button
                            type="button"
                            onClick={() => handleViewCaseCoordinates(item)}
                            disabled={!hasMapTarget}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#0f766e] hover:bg-[#0d655e] text-white disabled:opacity-40 cursor-pointer"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>ดูพิกัด</span>
                          </button>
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
    </LayoutPage>
  );
};

export default Dashboard;
