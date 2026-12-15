import React, { useCallback, useEffect, useState } from 'react';
import Head from 'next/head';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Phone,
  RefreshCw,
  Search,
  UserCheck,
} from 'lucide-react';
import LayoutPage from '@/components/LayoutPage';
import { getHelp } from '@/lib/service/additionalHelp';
import { manageDashboardCase } from '@/lib/service/dashboard';
import {
  DashboardCaseItem,
  DashboardMonthlyStat,
  HelpCaseStatus,
  HelpCaseType,
} from '@/types/adminDashboard';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  Title,
  Tooltip,
  Legend
);

const CASE_TYPE_LABELS: Record<HelpCaseType, string> = {
  out_of_zone: 'ออกนอกเขต',
  fall: 'หกล้ม',
  abnormal_vitals: 'ชีพจร/อุณหภูมิผิดปกติ',
  sos: 'ขอความช่วยเหลือ (SOS)',
};

const CASE_STATUS_LABELS: Record<HelpCaseStatus, string> = {
  pending: 'รอรับเรื่อง',
  in_progress: 'กำลังดำเนินการ',
  closed: 'ปิดเคสแล้ว',
};

const AdditionalHelp = () => {
  const [cases, setCases] = useState<DashboardCaseItem[]>([]);
  const [monthlyStats, setMonthlyStats] = useState<DashboardMonthlyStat[]>([]);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [busyCaseId, setBusyCaseId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadCases = useCallback(async () => {
    try {
      setLoading(true);
      const response = await getHelp({
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        status: statusFilter,
      });
      setCases(response.data ?? []);
      setMonthlyStats(response.monthlyStats ?? []);
    } catch (error) {
      console.error('Failed to load help cases:', error);
      setFeedback({
        type: 'error',
        text: 'ไม่สามารถโหลดข้อมูลการขอความช่วยเหลือได้',
      });
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, statusFilter]);

  useEffect(() => {
    loadCases();
  }, [loadCases]);

  const handleAction = async (
    item: DashboardCaseItem,
    action: 'receive' | 'close'
  ) => {
    if (!item.canManage || item.sourceNumericId === null) return;
    try {
      setBusyCaseId(item.id);
      setFeedback(null);
      await manageDashboardCase({
        sourceType: item.sourceType,
        id: item.sourceNumericId,
        action,
      });
      setFeedback({
        type: 'success',
        text:
          action === 'receive'
            ? `รับเรื่องเคส ${item.caseCode} เรียบร้อยแล้ว`
            : `ปิดเคส ${item.caseCode} เรียบร้อยแล้ว`,
      });
      await loadCases();
    } catch (error) {
      console.error('Failed to update case status:', error);
      setFeedback({
        type: 'error',
        text: 'ไม่สามารถอัปเดตสถานะเคสได้ กรุณาลองใหม่อีกครั้ง',
      });
    } finally {
      setBusyCaseId(null);
    }
  };

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    loadCases();
  };

  const chartData = {
    labels: monthlyStats.map((m) => m.monthLabel),
    datasets: [
      {
        label: 'คำขอความช่วยเหลือ (SOS)',
        data: monthlyStats.map((m) => m.helpRequests),
        backgroundColor: 'rgba(225, 29, 72, 0.72)',
        borderRadius: 4,
      },
      {
        label: 'เหตุหกล้ม (Fall)',
        data: monthlyStats.map((m) => m.fallEvents),
        backgroundColor: 'rgba(234, 88, 12, 0.72)',
        borderRadius: 4,
      },
      {
        label: 'ช่วยเหลือสำเร็จ / ปิดเคส',
        data: monthlyStats.map((m) => m.helpResolved),
        backgroundColor: 'rgba(15, 118, 110, 0.78)',
        borderRadius: 4,
      },
    ],
  };

  return (
    <LayoutPage>
      <Head>
        <title>รายการขอความช่วยเหลือเพิ่มเติม | AFE Plus V3</title>
      </Head>

      <div className="space-y-5">
        {feedback && (
          <div
            className={`px-4 py-3 rounded-md border text-sm flex items-center justify-between gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs font-semibold underline cursor-pointer bg-transparent border-0"
            >
              ปิด
            </button>
          </div>
        )}

        {/* Filter Bar */}
        <section className="bg-white border border-slate-200 rounded-lg p-4 shadow-sm">
          <form
            onSubmit={handleFilterSubmit}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                วันที่เริ่มต้น
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                วันที่สิ้นสุด
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                สถานะเคส
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white text-slate-800"
              >
                <option value="all">ทุกสถานะ</option>
                <option value="pending">รอรับเรื่อง</option>
                <option value="in_progress">กำลังดำเนินการ</option>
                <option value="closed">ปิดเคสแล้ว</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-md bg-[#0f766e] hover:bg-[#0d655e] text-white cursor-pointer border-0"
              >
                <Search className="w-4 h-4" />
                <span>ค้นหา</span>
              </button>
              <button
                type="button"
                onClick={loadCases}
                disabled={loading}
                className="inline-flex items-center justify-center gap-1 px-3 py-2 text-sm font-medium rounded-md border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw
                  className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`}
                />
              </button>
            </div>
          </form>
        </section>

        {/* Chart */}
        <section className="bg-white border border-slate-200 rounded-lg p-4 shadow-sm">
          <h2 className="text-base font-bold text-slate-800 mb-3 m-0">
            สถิติการขอความช่วยเหลือและเหตุหกล้มรายเดือน (ข้อมูลจริงจากฐานข้อมูล)
          </h2>
          <div className="h-[260px]">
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
              data={chartData}
            />
          </div>
        </section>

        {/* Cases Table */}
        <section className="bg-white border border-slate-200 rounded-lg shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-800 m-0 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <span>รายการขอความช่วยเหลือ &amp; เหตุหกล้ม ({cases.length} รายการ)</span>
              </h2>
              <p className="text-xs text-slate-500 m-0 mt-0.5">
                เจ้าหน้าที่สามารถกดรับเรื่องหรือปิดเคสได้โดยตรงจากตารางนี้
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-semibold">รหัสเคส</th>
                  <th className="px-4 py-3 font-semibold">วัน-เวลาแจ้ง</th>
                  <th className="px-4 py-3 font-semibold">ผู้มีภาวะพึ่งพิง / ผู้ดูแล</th>
                  <th className="px-4 py-3 font-semibold">ประเภทและรายละเอียด</th>
                  <th className="px-4 py-3 font-semibold">สถานะ</th>
                  <th className="px-4 py-3 font-semibold">ผู้รับเรื่อง</th>
                  <th className="px-4 py-3 font-semibold text-right">การจัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {cases.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                      {loading
                        ? 'กำลังโหลดข้อมูล...'
                        : 'ไม่พบรายการขอความช่วยเหลือในช่วงเวลาที่เลือก'}
                    </td>
                  </tr>
                ) : (
                  cases.map((item) => {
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
                                  className="inline-flex items-center gap-0.5 text-[#0f766e] hover:underline no-underline font-medium"
                                >
                                  <Phone className="w-3 h-3" />
                                  {item.caregiverPhone}
                                </a>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-block px-2 py-0.5 text-xs font-semibold rounded-full bg-slate-100 text-slate-700 border border-slate-200 mb-1">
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
                                onClick={() => handleAction(item, 'receive')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-amber-600 hover:bg-amber-700 text-white cursor-pointer disabled:opacity-50 border-0"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>รับเคส</span>
                              </button>
                            )}
                            {item.canManage && item.status !== 'closed' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleAction(item, 'close')}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer disabled:opacity-50 border-0"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>ปิดเคส</span>
                              </button>
                            )}
                            {item.latitude !== null && item.longitude !== null && (
                              <a
                                href={`https://www.google.com/maps/dir/?api=1&destination=${item.latitude},${item.longitude}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 no-underline"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>Google Maps</span>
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
    </LayoutPage>
  );
};

export default AdditionalHelp;
