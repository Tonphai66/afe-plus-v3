import type { NextApiRequest, NextApiResponse } from 'next';
import authMiddleware from '@/lib/authMiddleware';
import prisma from '@/lib/prisma';
import {
  DashboardCaseItem,
  DashboardSummaryData,
  DashboardWatchItem,
  HelpCaseStatus,
  WatchMonitorStatus,
} from '@/types/adminDashboard';

const THA_PHO_CENTER = { lat: 16.746, lng: 100.195 };
const MUNICIPAL_OFFICE_COORDS = { lat: 16.7462, lng: 100.1952 };

function parseCoord(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num === 0) return null;
  return num;
}

function formatThaiDateTime(value: Date | string | null | undefined): string {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('th-TH', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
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

  try {
    const [
      totalUsers,
      totalTakecarePersons,
      equipmentRows,
      activeBorrowRows,
      takecareRows,
      extendedHelpRows,
      totalHelpCases,
      openHelpCases,
      fallRows,
      totalFallRecords,
    ] = await Promise.all([
      prisma.users.count({
        where: { NOT: { users_id: 2 } },
      }),
      prisma.takecareperson.count(),
      prisma.equipment.findMany({
        orderBy: { equipment_id: 'asc' },
      }),
      prisma.borrowequipment.findMany({
        where: {
          borrow_delete_date: null,
          borrow_return_date: null,
          borrow_status: { in: [1, 2] },
        },
        include: {
          borrowequipment_list: {
            where: { borrow_equipment_delete: null },
          },
          users_id_ref: {
            select: {
              users_id: true,
              users_fname: true,
              users_sname: true,
              users_tel1: true,
            },
          },
        },
        orderBy: { borrow_id: 'desc' },
      }),
      prisma.takecareperson.findMany({
        include: {
          users_id_ref: {
            select: {
              users_id: true,
              users_fname: true,
              users_sname: true,
              users_tel1: true,
            },
          },
          location: {
            orderBy: { location_id: 'desc' },
            take: 1,
          },
          safezone: {
            orderBy: { safezone_id: 'desc' },
            take: 1,
          },
          heartrate_records: {
            orderBy: { heartrate_id: 'desc' },
            take: 1,
          },
          temperature_records: {
            orderBy: { temperature_id: 'desc' },
            take: 1,
          },
        },
        orderBy: { takecare_id: 'asc' },
      }),
      prisma.extendedhelp.findMany({
        orderBy: { exten_id: 'desc' },
        take: 15,
      }),
      prisma.extendedhelp.count(),
      prisma.extendedhelp.count({
        where: { exted_closed_date: null },
      }),
      prisma.fall_records.findMany({
        orderBy: { fall_id: 'desc' },
        take: 15,
        include: {
          takecareperson: {
            select: {
              takecare_id: true,
              takecare_fname: true,
              takecare_sname: true,
              takecare_moo: true,
              takecare_tubon: true,
              takecare_amphur: true,
            },
          },
        },
      }),
      prisma.fall_records.count(),
    ]);

    const takecareById = new Map(takecareRows.map((p) => [p.takecare_id, p]));
    const takecareByUserId = new Map<number, (typeof takecareRows)[number]>();
    takecareRows.forEach((p) => {
      if (!takecareByUserId.has(p.users_id)) {
        takecareByUserId.set(p.users_id, p);
      }
    });

    const userById = new Map<number, string>();
    takecareRows.forEach((p) => {
      if (p.users_id_ref) {
        userById.set(
          p.users_id_ref.users_id,
          `${p.users_id_ref.users_fname} ${p.users_id_ref.users_sname}`.trim()
        );
      }
    });
    activeBorrowRows.forEach((b) => {
      if (b.users_id_ref) {
        userById.set(
          b.users_id_ref.users_id,
          `${b.users_id_ref.users_fname} ${b.users_id_ref.users_sname}`.trim()
        );
      }
    });

    // Map equipment_id -> active borrow record
    const borrowByEquipmentId = new Map<
      number,
      (typeof activeBorrowRows)[number]
    >();
    activeBorrowRows.forEach((borrow) => {
      borrow.borrowequipment_list.forEach((item) => {
        if (!borrowByEquipmentId.has(item.equipment_id)) {
          borrowByEquipmentId.set(item.equipment_id, borrow);
        }
      });
    });

    const openHelpTakecareIds = new Set<number>(
      extendedHelpRows
        .filter((h) => !h.exted_closed_date && h.takecare_id)
        .map((h) => h.takecare_id as number)
    );
    const activeFallTakecareIds = new Set<number>(
      fallRows
        .filter((f) => f.fall_status === 1 || f.noti_status === 1)
        .map((f) => f.takecare_id)
    );

    const equipmentByTakecareId = new Map<number, number>();

    const watches: DashboardWatchItem[] = equipmentRows.map((eq) => {
      const activeBorrow = borrowByEquipmentId.get(eq.equipment_id);
      const isBorrowed = eq.equipment_status === 0 || Boolean(activeBorrow);

      if (!isBorrowed) {
        return {
          equipmentId: eq.equipment_id,
          code: eq.equipment_code,
          name: eq.equipment_name,
          status: 'available',
          monitorStatus: 'available',
          takecareId: null,
          wearerName: null,
          village: 'สำนักงานเทศบาลเมืองท่าโพธิ์ (หมู่ 6)',
          caregiverName: null,
          caregiverPhone: null,
          homeLat: null,
          homeLng: null,
          safezoneR1: 150,
          safezoneR2: 350,
          currentLat: MUNICIPAL_OFFICE_COORDS.lat,
          currentLng: MUNICIPAL_OFFICE_COORDS.lng,
          heartRate: null,
          temperature: null,
          battery: 100,
          lastUpdatedAt: formatThaiDateTime(
            eq.equipment_update_date ?? eq.equipment_create_date
          ),
        };
      }

      const person = activeBorrow
        ? takecareByUserId.get(activeBorrow.borrow_user_id) ?? null
        : null;

      if (person) {
        equipmentByTakecareId.set(person.takecare_id, eq.equipment_id);
      }

      const latestLoc = person?.location[0] ?? null;
      const latestSafe = person?.safezone[0] ?? null;
      const latestHr = person?.heartrate_records[0] ?? null;
      const latestTemp = person?.temperature_records[0] ?? null;

      const homeLat = parseCoord(latestSafe?.safez_latitude);
      const homeLng = parseCoord(latestSafe?.safez_longitude);
      const currentLat =
        parseCoord(latestLoc?.locat_latitude) ??
        homeLat ??
        THA_PHO_CENTER.lat;
      const currentLng =
        parseCoord(latestLoc?.locat_longitude) ??
        homeLng ??
        THA_PHO_CENTER.lng;

      // In sentlocation.ts: 0 = inside R1, 1 or 3 = between R1 and R2 (warning), 2 = outside R2 (emergency)
      const locStatus = latestLoc?.locat_status ?? 0;
      const hasEmergencyEvent =
        locStatus === 2 ||
        (person ? openHelpTakecareIds.has(person.takecare_id) : false) ||
        (person ? activeFallTakecareIds.has(person.takecare_id) : false);

      let monitorStatus: WatchMonitorStatus = 'normal';
      if (hasEmergencyEvent) {
        monitorStatus = 'emergency';
      } else if (locStatus === 1 || locStatus === 3) {
        monitorStatus = 'warning';
      }

      const wearerName = person
        ? `${person.takecare_fname} ${person.takecare_sname}`.trim()
        : activeBorrow?.borrow_name ?? 'ผู้ยืมอุปกรณ์';

      const caregiverName = activeBorrow?.users_id_ref
        ? `${activeBorrow.users_id_ref.users_fname} ${activeBorrow.users_id_ref.users_sname}`.trim()
        : person?.users_id_ref
        ? `${person.users_id_ref.users_fname} ${person.users_id_ref.users_sname}`.trim()
        : null;

      return {
        equipmentId: eq.equipment_id,
        code: eq.equipment_code,
        name: eq.equipment_name,
        status: 'borrowed',
        monitorStatus,
        takecareId: person?.takecare_id ?? null,
        wearerName,
        village: person
          ? formatVillage(
              person.takecare_moo,
              person.takecare_tubon,
              person.takecare_amphur
            )
          : activeBorrow?.borrow_address ?? 'พื้นที่ตำบลท่าโพธิ์',
        caregiverName,
        caregiverPhone:
          activeBorrow?.borrow_tel ??
          activeBorrow?.users_id_ref?.users_tel1 ??
          person?.users_id_ref?.users_tel1 ??
          null,
        homeLat,
        homeLng,
        safezoneR1: latestSafe?.safez_radiuslv1 || 150,
        safezoneR2: latestSafe?.safez_radiuslv2 || 350,
        currentLat,
        currentLng,
        heartRate: latestHr?.bpm ?? null,
        temperature: latestTemp?.temperature_value ?? null,
        battery: latestLoc?.locat_battery ?? null,
        lastUpdatedAt: formatThaiDateTime(
          latestLoc?.locat_timestamp ??
            activeBorrow?.borrow_update_date ??
            eq.equipment_update_date
        ),
      };
    });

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
        ? userById.get(responderId) ?? `เจ้าหน้าที่ #${responderId}`
        : null;

      return {
        id: `help-${row.exten_id}`,
        caseCode: `HELP-${String(row.exten_id).padStart(4, '0')}`,
        reportedAt: formatThaiDateTime(row.exten_date),
        sortTimeMs: new Date(row.exten_date).getTime(),
        personName: person
          ? `${person.takecare_fname} ${person.takecare_sname}`.trim()
          : `ผู้มีภาวะพึ่งพิง #${row.takecare_id ?? '-'}`,
        village: person
          ? formatVillage(
              person.takecare_moo,
              person.takecare_tubon,
              person.takecare_amphur
            )
          : 'ตำบลท่าโพธิ์',
        caseType: 'sos',
        status,
        responderName,
        latitude: parseCoord(row.exten_latitude),
        longitude: parseCoord(row.exten_longitude),
        equipmentId: row.takecare_id
          ? equipmentByTakecareId.get(row.takecare_id) ?? null
          : null,
      };
    });

    const fallItems: DashboardCaseItem[] = fallRows.map((row) => {
      const p = row.takecareperson;
      const isResolved = row.fall_status === 0 && row.noti_status === 0;
      const fallTime = row.fall_timestamp ?? new Date();
      return {
        id: `fall-${row.fall_id}`,
        caseCode: `FALL-${String(row.fall_id).padStart(4, '0')}`,
        reportedAt: formatThaiDateTime(fallTime),
        sortTimeMs: new Date(fallTime).getTime(),
        personName: p
          ? `${p.takecare_fname} ${p.takecare_sname}`.trim()
          : `ผู้มีภาวะพึ่งพิง #${row.takecare_id}`,
        village: p
          ? formatVillage(p.takecare_moo, p.takecare_tubon, p.takecare_amphur)
          : 'ตำบลท่าโพธิ์',
        caseType: 'fall',
        status: isResolved ? 'closed' : 'pending',
        responderName: null,
        latitude: parseCoord(row.fall_latitude),
        longitude: parseCoord(row.fall_longitude),
        equipmentId: equipmentByTakecareId.get(row.takecare_id) ?? null,
      };
    });

    const recentCases = [...helpItems, ...fallItems]
      .sort((a, b) => b.sortTimeMs - a.sortTimeMs)
      .slice(0, 12);

    const borrowedEquipment = watches.filter((w) => w.status === 'borrowed').length;
    const availableEquipment = watches.length - borrowedEquipment;

    const payload: DashboardSummaryData = {
      summary: {
        totalUsers,
        totalTakecarePersons,
        totalEquipment: watches.length,
        borrowedEquipment,
        availableEquipment,
        totalHelpCases,
        openHelpCases,
        totalFallRecords,
      },
      watches,
      recentCases,
    };

    return res.status(200).json({ message: 'Success', data: payload });
  } catch (error) {
    console.error('Error loading admin dashboard summary:', error);
    return res.status(500).json({ message: 'ไม่สามารถดึงข้อมูลสรุปแดชบอร์ดได้' });
  }
};

export default authMiddleware(handler);
