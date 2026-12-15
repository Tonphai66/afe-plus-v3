import type { NextApiRequest, NextApiResponse } from 'next';
import authMiddleware from '@/lib/authMiddleware';
import prisma from '@/lib/prisma';
import {
  DashboardCaseItem,
  DashboardMonthlyStat,
  HelpCaseStatus,
} from '@/types/adminDashboard';

const THAI_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

function parseCoord(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num === 0) return null;
  return num;
}

function getBangkokYearMonth(value: Date | string | null | undefined): {
  year: number;
  month: number;
} | null {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: 'numeric',
  }).formatToParts(d);
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return null;
  return { year, month };
}

function formatThaiDateTime(value: Date | string | null | undefined): string {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('th-TH', {
    timeZone: 'Asia/Bangkok',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatThaiDateOnly(value: Date | string | null | undefined): string {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('th-TH', {
    timeZone: 'Asia/Bangkok',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatVillage(
  moo?: string | null,
  tubon?: string | null,
  amphur?: string | null
): string {
  const parts: string[] = [];
  if (moo && moo.trim()) parts.push(`หมู่ ${moo.trim()}`);
  if (tubon && tubon.trim()) parts.push(`ต.${tubon.trim()}`);
  if (amphur && amphur.trim()) parts.push(`อ.${amphur.trim()}`);
  return parts.length > 0 ? parts.join(' ') : 'พื้นที่ตำบลท่าโพธิ์ อ.เมืองพิษณุโลก';
}

const handler = async (req: NextApiRequest, res: NextApiResponse) => {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  res.setHeader(
    'Cache-Control',
    'no-store, no-cache, must-revalidate, proxy-revalidate'
  );

  try {
    const startDateParam =
      typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
    const endDateParam =
      typeof req.query.endDate === 'string' ? req.query.endDate.trim() : '';
    const statusParam =
      typeof req.query.status === 'string' ? req.query.status.trim() : 'all';

    const now = new Date();
    const currentYear = getBangkokYearMonth(now)?.year ?? now.getUTCFullYear();
    const rangeStart = startDateParam
      ? new Date(`${startDateParam}T00:00:00+07:00`)
      : new Date(`${currentYear}-01-01T00:00:00+07:00`);
    const rangeEnd = endDateParam
      ? new Date(`${endDateParam}T23:59:59+07:00`)
      : new Date(`${currentYear}-12-31T23:59:59+07:00`);

    const [allUsers, takecareRows, extendedHelpRows, fallRows] = await Promise.all([
      prisma.users.findMany({
        select: {
          users_id: true,
          users_fname: true,
          users_sname: true,
          users_tel1: true,
          users_user: true,
        },
      }),
      prisma.takecareperson.findMany({
        select: {
          takecare_id: true,
          users_id: true,
          takecare_fname: true,
          takecare_sname: true,
          takecare_moo: true,
          takecare_tubon: true,
          takecare_amphur: true,
        },
      }),
      prisma.extendedhelp.findMany({
        where: {
          exten_date: {
            gte: rangeStart,
            lte: rangeEnd,
          },
        },
        orderBy: { exten_id: 'desc' },
      }),
      prisma.fall_records.findMany({
        where: {
          fall_timestamp: {
            gte: rangeStart,
            lte: rangeEnd,
          },
        },
        orderBy: { fall_id: 'desc' },
      }),
    ]);

    const userNameById = new Map<number, string>();
    const userPhoneById = new Map<number, string>();
    allUsers.forEach((u) => {
      const fullName = `${u.users_fname} ${u.users_sname}`.trim();
      userNameById.set(u.users_id, fullName || u.users_user || `ผู้ใช้ #${u.users_id}`);
      if (u.users_tel1) userPhoneById.set(u.users_id, u.users_tel1);
    });

    const takecareById = new Map(takecareRows.map((p) => [p.takecare_id, p]));

    const helpItems: DashboardCaseItem[] = extendedHelpRows.map((row) => {
      const person = row.takecare_id
        ? takecareById.get(row.takecare_id) ?? null
        : null;
      let status: HelpCaseStatus = 'pending';
      if (row.exted_closed_date) {
        status = 'closed';
      } else if (row.exten_received_date) {
        status = 'in_progress';
      }

      const responderId = row.exten_closed_user_id ?? row.exten_received_user_id;
      const responderName = responderId
        ? userNameById.get(responderId) ?? `เจ้าหน้าที่ #${responderId}`
        : null;
      const caregiverId = person?.users_id ?? row.user_id ?? null;

      return {
        id: `help-${row.exten_id}`,
        sourceType: 'extendedhelp',
        sourceNumericId: row.exten_id,
        canManage: true,
        caseCode: `HELP-${String(row.exten_id).padStart(4, '0')}`,
        reportedAt: formatThaiDateOnly(row.exten_date),
        sortTimeMs: new Date(
          row.exted_closed_date ?? row.exten_received_date ?? row.exten_date
        ).getTime(),
        takecareId: row.takecare_id ?? null,
        personName: person
          ? `${person.takecare_fname} ${person.takecare_sname}`.trim()
          : `ผู้มีภาวะพึ่งพิง #${row.takecare_id ?? '-'}`,
        caregiverName: caregiverId ? userNameById.get(caregiverId) ?? null : null,
        caregiverPhone: caregiverId ? userPhoneById.get(caregiverId) ?? null : null,
        village: person
          ? formatVillage(
              person.takecare_moo,
              person.takecare_tubon,
              person.takecare_amphur
            )
          : 'ตำบลท่าโพธิ์',
        caseType: 'sos',
        detailText:
          status === 'closed'
            ? 'ดำเนินการช่วยเหลือและปิดเคสเรียบร้อยแล้ว'
            : status === 'in_progress'
            ? 'เจ้าหน้าที่รับเรื่องแล้ว อยู่ระหว่างเข้าช่วยเหลือ'
            : 'มีคำขอความช่วยเหลือจากผู้ดูแล/ระบบแจ้งเตือน',
        status,
        responderName,
        closedAt: row.exted_closed_date
          ? formatThaiDateTime(row.exted_closed_date)
          : null,
        latitude: parseCoord(row.exten_latitude),
        longitude: parseCoord(row.exten_longitude),
        equipmentId: null,
      };
    });

    const fallItems: DashboardCaseItem[] = fallRows.map((row) => {
      const person = takecareById.get(row.takecare_id) ?? null;
      let status: HelpCaseStatus = 'closed';
      let detailText = 'ปิดเคสเหตุหกล้มแล้ว';
      if (row.fall_status === 2) {
        status = 'pending';
        detailText = 'ผู้สวมใส่กด "ไม่โอเค" ขอความช่วยเหลือ';
      } else if (row.fall_status === 3) {
        status = 'pending';
        detailText = 'ตรวจพบการหกล้ม (ไม่ตอบสนองภายใน 30 วินาที)';
      } else if (row.fall_status === 1) {
        status = 'closed';
        detailText = 'ผู้สวมใส่กดยืนยันปลอดภัย ("โอเค")';
      }

      const fallTime = row.fall_timestamp ?? now;
      return {
        id: `fall-${row.fall_id}`,
        sourceType: 'fall_records',
        sourceNumericId: row.fall_id,
        canManage: true,
        caseCode: `FALL-${String(row.fall_id).padStart(4, '0')}`,
        reportedAt: formatThaiDateTime(fallTime),
        sortTimeMs: new Date(fallTime).getTime(),
        takecareId: row.takecare_id,
        personName: person
          ? `${person.takecare_fname} ${person.takecare_sname}`.trim()
          : `ผู้มีภาวะพึ่งพิง #${row.takecare_id}`,
        caregiverName: userNameById.get(row.users_id) ?? null,
        caregiverPhone: userPhoneById.get(row.users_id) ?? null,
        village: person
          ? formatVillage(
              person.takecare_moo,
              person.takecare_tubon,
              person.takecare_amphur
            )
          : 'ตำบลท่าโพธิ์',
        caseType: 'fall',
        detailText,
        status,
        responderName: status === 'closed' ? 'ระบบ / เจ้าหน้าที่' : null,
        closedAt: null,
        latitude: parseCoord(row.fall_latitude),
        longitude: parseCoord(row.fall_longitude),
        equipmentId: null,
      };
    });

    const monthlyStats: DashboardMonthlyStat[] = THAI_MONTHS.map((monthLabel) => ({
      monthLabel,
      helpRequests: 0,
      helpResolved: 0,
      fallEvents: 0,
    }));

    extendedHelpRows.forEach((h) => {
      const ym = getBangkokYearMonth(h.exten_date);
      if (ym && ym.month >= 1 && ym.month <= 12) {
        monthlyStats[ym.month - 1].helpRequests += 1;
      }
      if (h.exted_closed_date) {
        const cym = getBangkokYearMonth(h.exted_closed_date);
        if (cym && cym.month >= 1 && cym.month <= 12) {
          monthlyStats[cym.month - 1].helpResolved += 1;
        }
      }
    });

    fallRows.forEach((f) => {
      const ym = getBangkokYearMonth(f.fall_timestamp);
      if (ym && ym.month >= 1 && ym.month <= 12) {
        monthlyStats[ym.month - 1].fallEvents += 1;
      }
    });

    const statusOrder: Record<HelpCaseStatus, number> = {
      pending: 0,
      in_progress: 1,
      closed: 2,
    };

    const allCases = [...helpItems, ...fallItems]
      .filter((item) => (statusParam === 'all' ? true : item.status === statusParam))
      .sort((a, b) => {
        const diff = statusOrder[a.status] - statusOrder[b.status];
        if (diff !== 0) return diff;
        return b.sortTimeMs - a.sortTimeMs;
      });

    return res.status(200).json({
      message: 'Success',
      data: allCases,
      monthlyStats,
      refreshedAccessToken: (req as any).userAccessToken ?? null,
    });
  } catch (error) {
    console.error('Error loading help records:', error);
    return res.status(500).json({ message: 'ไม่สามารถดึงข้อมูลช่วยเหลือได้' });
  }
};

export default authMiddleware(handler);
