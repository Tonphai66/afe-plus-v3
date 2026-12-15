import type { NextApiRequest, NextApiResponse } from 'next';
import authMiddleware from '@/lib/authMiddleware';
import prisma from '@/lib/prisma';
import {
  DashboardCaseItem,
  DashboardEquipmentRecord,
  DashboardMonthlyStat,
  DashboardSummaryData,
  DashboardWatchItem,
  HelpCaseStatus,
  WatchConnectionState,
  WatchMonitorStatus,
} from '@/types/adminDashboard';

const THA_PHO_CENTER = { lat: 16.746, lng: 100.195 };
const MUNICIPAL_OFFICE_COORDS = { lat: 16.7462, lng: 100.1952 };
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

function getBangkokDateStr(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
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

function calculateAge(birthday: Date | string | null | undefined): number | null {
  if (!birthday) return null;
  const b = new Date(birthday);
  if (Number.isNaN(b.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - b.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - b.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < b.getUTCDate())) {
    age -= 1;
  }
  return age >= 0 && age <= 130 ? age : null;
}

function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function getConnectionState(lastUpdatedMs: number | null, nowMs: number): WatchConnectionState {
  if (!lastUpdatedMs) return 'offline';
  const diffMs = Math.max(0, nowMs - lastUpdatedMs);
  if (diffMs <= 5 * 60 * 1000) return 'online';
  if (diffMs <= 60 * 60 * 1000) return 'idle';
  return 'offline';
}

const handler = async (req: NextApiRequest, res: NextApiResponse) => {
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  res.setHeader(
    'Cache-Control',
    'no-store, no-cache, must-revalidate, proxy-revalidate'
  );
  res.setHeader('Pragma', 'no-cache');

  try {
    const now = new Date();
    const nowMs = now.getTime();
    const todayBangkokStr = getBangkokDateStr(now);
    const currentBangkokYear = getBangkokYearMonth(now)?.year ?? now.getUTCFullYear();
    const yearStart = new Date(`${currentBangkokYear}-01-01T00:00:00+07:00`);
    const yearEnd = new Date(`${currentBangkokYear}-12-31T23:59:59+07:00`);

    const [
      allUsers,
      equipmentRows,
      activeBorrowRows,
      takecareRows,
      extendedHelpRows,
      totalHelpCases,
      openHelpCases,
      inProgressHelpCases,
      yearHelpRows,
      fallRows,
      totalFallRecords,
      openFallCases,
      yearFallRows,
      activeMedications,
      todayMedLogs,
    ] = await Promise.all([
      prisma.users.findMany({
        select: {
          users_id: true,
          users_fname: true,
          users_sname: true,
          users_tel1: true,
          users_user: true,
        },
      }),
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
        where: { takecare_status: 1 },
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
            take: 5,
          },
          safezone: {
            orderBy: { safezone_id: 'desc' },
            take: 1,
          },
          heartrate_records: {
            orderBy: { heartrate_id: 'desc' },
            take: 10,
          },
          heartrate_settings: {
            orderBy: { id: 'desc' },
            take: 1,
          },
          temperature_records: {
            orderBy: { temperature_id: 'desc' },
            take: 3,
          },
          temperature_settings: {
            orderBy: { setting_id: 'desc' },
            take: 1,
          },
        },
        orderBy: { takecare_id: 'asc' },
      }),
      prisma.extendedhelp.findMany({
        orderBy: { exten_id: 'desc' },
        take: 50,
      }),
      prisma.extendedhelp.count(),
      prisma.extendedhelp.count({
        where: { exted_closed_date: null },
      }),
      prisma.extendedhelp.count({
        where: {
          exted_closed_date: null,
          exten_received_date: { not: null },
        },
      }),
      prisma.extendedhelp.findMany({
        where: {
          exten_date: { gte: yearStart, lte: yearEnd },
        },
        select: {
          exten_date: true,
          exted_closed_date: true,
        },
      }),
      prisma.fall_records.findMany({
        orderBy: { fall_id: 'desc' },
        take: 50,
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
      prisma.fall_records.count({
        where: { fall_status: { in: [2, 3] } },
      }),
      prisma.fall_records.findMany({
        where: {
          fall_timestamp: { gte: yearStart, lte: yearEnd },
        },
        select: {
          fall_timestamp: true,
        },
      }),
      prisma.medications.findMany({
        where: { is_active: true },
        select: { med_id: true, takecare_id: true },
      }),
      prisma.medication_logs.findMany({
        where: {
          med_date: todayBangkokStr,
          status: 'TAKEN',
        },
        select: { med_id: true, takecare_id: true },
      }),
    ]);

    const totalUsers = allUsers.filter((u) => u.users_id !== 2).length;

    const userNameById = new Map<number, string>();
    const userPhoneById = new Map<number, string>();
    allUsers.forEach((u) => {
      const fullName = `${u.users_fname} ${u.users_sname}`.trim();
      userNameById.set(u.users_id, fullName || u.users_user || `ผู้ใช้ #${u.users_id}`);
      if (u.users_tel1) {
        userPhoneById.set(u.users_id, u.users_tel1);
      }
    });

    type TakecareRow = (typeof takecareRows)[number];
    const takecareById = new Map<number, TakecareRow>();
    const takecareByUserId = new Map<number, TakecareRow>();
    takecareRows.forEach((p) => {
      takecareById.set(p.takecare_id, p);
      if (!takecareByUserId.has(p.users_id)) {
        takecareByUserId.set(p.users_id, p);
      }
    });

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

    const activeEmergencyFallByTakecareId = new Map<number, (typeof fallRows)[number]>();
    const latestFallByTakecareId = new Map<number, (typeof fallRows)[number]>();
    fallRows.forEach((f) => {
      if (!latestFallByTakecareId.has(f.takecare_id)) {
        latestFallByTakecareId.set(f.takecare_id, f);
      }
      if (
        (f.fall_status === 2 || f.fall_status === 3) &&
        !activeEmergencyFallByTakecareId.has(f.takecare_id)
      ) {
        activeEmergencyFallByTakecareId.set(f.takecare_id, f);
      }
    });

    const medTotalByTakecare = new Map<number, number>();
    activeMedications.forEach((m) => {
      medTotalByTakecare.set(
        m.takecare_id,
        (medTotalByTakecare.get(m.takecare_id) ?? 0) + 1
      );
    });

    const medTakenSetByTakecare = new Map<number, Set<number>>();
    todayMedLogs.forEach((l) => {
      if (!medTakenSetByTakecare.has(l.takecare_id)) {
        medTakenSetByTakecare.set(l.takecare_id, new Set<number>());
      }
      medTakenSetByTakecare.get(l.takecare_id)!.add(l.med_id);
    });

    const coveredTakecareIds = new Set<number>();
    const equipmentByTakecareId = new Map<number, number>();
    const watchByTakecareId = new Map<number, DashboardWatchItem>();

    const buildWearerWatchItem = (params: {
      watchKey: string;
      equipmentId: number;
      isDirectPaired: boolean;
      code: string;
      name: string;
      person: TakecareRow | null;
      fallbackWearerName?: string | null;
      fallbackVillage?: string | null;
      fallbackCaregiverId?: number | null;
      fallbackCaregiverName?: string | null;
      fallbackCaregiverPhone?: string | null;
      fallbackTimestamp?: Date | null;
    }): DashboardWatchItem => {
      const {
        watchKey,
        equipmentId,
        isDirectPaired,
        code,
        name,
        person,
        fallbackWearerName,
        fallbackVillage,
        fallbackCaregiverId,
        fallbackCaregiverName,
        fallbackCaregiverPhone,
        fallbackTimestamp,
      } = params;

      if (person) {
        coveredTakecareIds.add(person.takecare_id);
        equipmentByTakecareId.set(person.takecare_id, equipmentId);
      }

      const sortedLocs = person?.location
        ? [...person.location].sort((a, b) => {
            const ta = new Date(a.locat_noti_time ?? a.locat_timestamp).getTime();
            const tb = new Date(b.locat_noti_time ?? b.locat_timestamp).getTime();
            return tb - ta;
          })
        : [];
      const latestLoc = sortedLocs[0] ?? null;
      const latestSafe = person?.safezone[0] ?? null;
      const latestHrAny = person?.heartrate_records[0] ?? null;
      const latestValidHr =
        person?.heartrate_records.find((r) => r.bpm > 0) ?? null;
      const hrSettings = person?.heartrate_settings[0] ?? null;
      const latestTemp = person?.temperature_records[0] ?? null;
      const tempSettings = person?.temperature_settings[0] ?? null;
      const latestPersonFall = person
        ? latestFallByTakecareId.get(person.takecare_id) ?? null
        : null;
      const emergencyFall = person
        ? activeEmergencyFallByTakecareId.get(person.takecare_id) ?? null
        : null;

      const homeLat = parseCoord(latestSafe?.safez_latitude);
      const homeLng = parseCoord(latestSafe?.safez_longitude);
      const gpsLat = parseCoord(latestLoc?.locat_latitude);
      const gpsLng = parseCoord(latestLoc?.locat_longitude);
      const hasExactGps = Boolean((gpsLat && gpsLng) || (homeLat && homeLng));

      const currentLat = gpsLat ?? homeLat ?? THA_PHO_CENTER.lat;
      const currentLng = gpsLng ?? homeLng ?? THA_PHO_CENTER.lng;
      const safezoneR1 = latestSafe?.safez_radiuslv1 || 150;
      const safezoneR2 = latestSafe?.safez_radiuslv2 || 350;

      let distanceFromHomeM: number | null = null;
      if (latestLoc && latestLoc.locat_distance > 0) {
        distanceFromHomeM = latestLoc.locat_distance;
      } else if (homeLat !== null && homeLng !== null && gpsLat !== null && gpsLng !== null) {
        distanceFromHomeM = haversineMeters(homeLat, homeLng, gpsLat, gpsLng);
      } else if (latestLoc) {
        distanceFromHomeM = latestLoc.locat_distance;
      }

      const heartRate = latestValidHr ? latestValidHr.bpm : null;
      const sensorOffWrist = latestHrAny?.bpm === 0;
      const hrMaxThreshold = hrSettings?.max_bpm ?? null;
      const hrMinThreshold = hrSettings?.min_enable ? hrSettings.min_bpm : null;
      const isHrAbnormal = Boolean(
        heartRate !== null &&
          ((hrMaxThreshold !== null && heartRate > hrMaxThreshold) ||
            (hrMinThreshold !== null && heartRate < hrMinThreshold) ||
            latestValidHr?.status === 1)
      );

      const temperature =
        latestTemp !== null
          ? Math.round(latestTemp.temperature_value * 10) / 10
          : null;
      const tempMaxThreshold = tempSettings?.max_temperature ?? null;
      const isTempAbnormal = Boolean(
        temperature !== null &&
          ((tempMaxThreshold !== null && temperature > tempMaxThreshold) ||
            latestTemp?.status === 1)
      );

      const locStatus = latestLoc?.locat_status ?? 0;
      const isOutsideR2 =
        locStatus === 2 ||
        (distanceFromHomeM !== null && safezoneR2 > 0 && distanceFromHomeM > safezoneR2);
      const isOutsideR1 =
        locStatus === 1 ||
        locStatus === 3 ||
        (distanceFromHomeM !== null && safezoneR1 > 0 && distanceFromHomeM > safezoneR1);
      const hasOpenHelp = person ? openHelpTakecareIds.has(person.takecare_id) : false;

      let monitorStatus: WatchMonitorStatus = 'normal';
      let statusReason = 'อยู่ในเขตปลอดภัย สัญญาณชีพปกติ';

      if (hasOpenHelp) {
        monitorStatus = 'emergency';
        statusReason = 'มีเคสขอความช่วยเหลือ (SOS) เปิดอยู่';
      } else if (emergencyFall) {
        monitorStatus = 'emergency';
        statusReason =
          emergencyFall.fall_status === 3
            ? 'ตรวจพบการหกล้ม (ไม่ตอบสนอง 30 วินาที)'
            : 'ตรวจพบการหกล้ม (ผู้สวมใส่กดขอความช่วยเหลือ)';
      } else if (isOutsideR2) {
        monitorStatus = 'emergency';
        statusReason = 'ออกนอกเขตปลอดภัยชั้นนอก (R2)';
      } else if (isOutsideR1) {
        monitorStatus = 'warning';
        statusReason = 'ออกนอกเขตปลอดภัยชั้นใน (R1)';
      } else if (isHrAbnormal || isTempAbnormal) {
        monitorStatus = 'warning';
        if (isHrAbnormal && isTempAbnormal) {
          statusReason = 'ชีพจรและอุณหภูมิเกินเกณฑ์ที่กำหนด';
        } else if (isHrAbnormal) {
          statusReason = `ชีพจรผิดปกติ (${heartRate} bpm)`;
        } else {
          statusReason = `อุณหภูมิสูงกว่าเกณฑ์ (${temperature} °C)`;
        }
      }

      const candidateTimestamps = [
        latestLoc?.locat_noti_time,
        latestHrAny?.timestamp,
        latestTemp?.noti_time,
        latestPersonFall?.fall_timestamp,
      ]
        .filter((v): v is Date => Boolean(v))
        .map((v) => new Date(v).getTime())
        .filter((ms) => Number.isFinite(ms));

      const bestFullMs =
        candidateTimestamps.length > 0 ? Math.max(...candidateTimestamps) : null;
      const fallbackDate =
        latestLoc?.locat_timestamp ?? fallbackTimestamp ?? null;
      const lastUpdatedMs =
        bestFullMs ??
        (fallbackDate && !Number.isNaN(new Date(fallbackDate).getTime())
          ? new Date(fallbackDate).getTime()
          : null);

      const connectionState = getConnectionState(lastUpdatedMs, nowMs);

      const wearerName = person
        ? `${person.takecare_fname} ${person.takecare_sname}`.trim()
        : fallbackWearerName ?? 'ผู้สวมใส่นาฬิกา';

      const caregiverUserId = person?.users_id ?? fallbackCaregiverId ?? null;
      const caregiverName = person?.users_id_ref
        ? `${person.users_id_ref.users_fname} ${person.users_id_ref.users_sname}`.trim()
        : fallbackCaregiverName ??
          (caregiverUserId ? userNameById.get(caregiverUserId) ?? null : null);
      const caregiverPhone =
        fallbackCaregiverPhone ??
        person?.users_id_ref?.users_tel1 ??
        (caregiverUserId ? userPhoneById.get(caregiverUserId) ?? null : null);

      const medsTotal = person ? medTotalByTakecare.get(person.takecare_id) ?? 0 : 0;
      const medsTaken = person
        ? medTakenSetByTakecare.get(person.takecare_id)?.size ?? 0
        : 0;

      const item: DashboardWatchItem = {
        watchKey,
        equipmentId,
        isDirectPaired,
        code,
        name,
        status: 'borrowed',
        connectionState,
        monitorStatus,
        statusReason,
        takecareId: person?.takecare_id ?? null,
        wearerName,
        wearerAge: person ? calculateAge(person.takecare_birthday) : null,
        wearerPhone: person?.takecare_tel1 ?? null,
        chronicDisease: person?.takecare_disease ?? null,
        regularMedication: person?.takecare_drug ?? null,
        village: person
          ? formatVillage(
              person.takecare_moo,
              person.takecare_tubon,
              person.takecare_amphur
            )
          : fallbackVillage ?? 'พื้นที่ตำบลท่าโพธิ์',
        caregiverUserId,
        caregiverName,
        caregiverPhone,
        homeLat,
        homeLng,
        safezoneR1,
        safezoneR2,
        distanceFromHomeM,
        currentLat,
        currentLng,
        hasExactGps,
        heartRate,
        sensorOffWrist,
        hrMaxThreshold,
        hrMinThreshold,
        isHrAbnormal,
        temperature,
        tempMaxThreshold,
        isTempAbnormal,
        battery: latestLoc?.locat_battery ?? null,
        medicationsTotalToday: medsTotal,
        medicationsTakenToday: medsTaken,
        lastUpdatedAt:
          bestFullMs !== null
            ? formatThaiDateTime(new Date(bestFullMs))
            : fallbackDate
            ? formatThaiDateOnly(fallbackDate)
            : 'ยังไม่มีข้อมูลส่งเข้า',
        lastUpdatedMs,
      };

      if (person) {
        watchByTakecareId.set(person.takecare_id, item);
      }

      return item;
    };

    const physicalWatches: DashboardWatchItem[] = equipmentRows.map((eq) => {
      const activeBorrow = borrowByEquipmentId.get(eq.equipment_id);
      const isBorrowed = eq.equipment_status === 0 || Boolean(activeBorrow);

      if (!isBorrowed) {
        return {
          watchKey: `eq-${eq.equipment_id}`,
          equipmentId: eq.equipment_id,
          isDirectPaired: false,
          code: eq.equipment_code,
          name: eq.equipment_name,
          status: 'available',
          connectionState: 'warehouse',
          monitorStatus: 'available',
          statusReason: 'พร้อมจ่ายยืม (ประจำคลังครุภัณฑ์)',
          takecareId: null,
          wearerName: null,
          wearerAge: null,
          wearerPhone: null,
          chronicDisease: null,
          regularMedication: null,
          village: 'สำนักงานเทศบาลเมืองท่าโพธิ์ (หมู่ 6)',
          caregiverUserId: null,
          caregiverName: null,
          caregiverPhone: null,
          homeLat: null,
          homeLng: null,
          safezoneR1: 150,
          safezoneR2: 350,
          distanceFromHomeM: null,
          currentLat: MUNICIPAL_OFFICE_COORDS.lat,
          currentLng: MUNICIPAL_OFFICE_COORDS.lng,
          hasExactGps: true,
          heartRate: null,
          sensorOffWrist: false,
          hrMaxThreshold: null,
          hrMinThreshold: null,
          isHrAbnormal: false,
          temperature: null,
          tempMaxThreshold: null,
          isTempAbnormal: false,
          battery: 100,
          medicationsTotalToday: 0,
          medicationsTakenToday: 0,
          lastUpdatedAt: formatThaiDateTime(
            eq.equipment_update_date ?? eq.equipment_create_date
          ),
          lastUpdatedMs: null,
        };
      }

      const person = activeBorrow
        ? takecareByUserId.get(activeBorrow.borrow_user_id) ?? null
        : null;

      return buildWearerWatchItem({
        watchKey: `eq-${eq.equipment_id}`,
        equipmentId: eq.equipment_id,
        isDirectPaired: false,
        code: eq.equipment_code,
        name: eq.equipment_name,
        person,
        fallbackWearerName: activeBorrow?.borrow_name ?? 'ผู้ยืมอุปกรณ์',
        fallbackVillage: activeBorrow?.borrow_address ?? 'พื้นที่ตำบลท่าโพธิ์',
        fallbackCaregiverId: activeBorrow?.borrow_user_id ?? null,
        fallbackCaregiverName: activeBorrow?.users_id_ref
          ? `${activeBorrow.users_id_ref.users_fname} ${activeBorrow.users_id_ref.users_sname}`.trim()
          : null,
        fallbackCaregiverPhone:
          activeBorrow?.borrow_tel ??
          activeBorrow?.users_id_ref?.users_tel1 ??
          null,
        fallbackTimestamp:
          activeBorrow?.borrow_update_date ?? eq.equipment_update_date ?? null,
      });
    });

    // Include active elderly wearers whose smartwatch is paired directly via uId + uPin
    const directPairedWatches: DashboardWatchItem[] = takecareRows
      .filter((person) => !coveredTakecareIds.has(person.takecare_id))
      .map((person) =>
        buildWearerWatchItem({
          watchKey: `tc-${person.takecare_id}`,
          equipmentId: 100000 + person.takecare_id,
          isDirectPaired: true,
          code: `WATCH-${String(person.takecare_id).padStart(3, '0')}`,
          name: 'สมาร์ทวอทช์เชื่อมต่อระบบ (PIN ผู้ดูแล)',
          person,
        })
      );

    const watches = [...physicalWatches, ...directPairedWatches];

    // Build Recent Emergency & Alert Cases
    const helpItems: DashboardCaseItem[] = extendedHelpRows.map((row) => {
      const person = row.takecare_id
        ? takecareById.get(row.takecare_id) ?? null
        : null;
      const watch = row.takecare_id
        ? watchByTakecareId.get(row.takecare_id) ?? null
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

      const bestTime =
        row.exted_closed_date ?? row.exten_received_date ?? row.exten_date;

      const lat =
        parseCoord(row.exten_latitude) ??
        (watch?.hasExactGps ? watch.currentLat : null);
      const lng =
        parseCoord(row.exten_longitude) ??
        (watch?.hasExactGps ? watch.currentLng : null);

      const caregiverId = person?.users_id ?? row.user_id ?? null;

      return {
        id: `help-${row.exten_id}`,
        sourceType: 'extendedhelp',
        sourceNumericId: row.exten_id,
        canManage: true,
        caseCode: `HELP-${String(row.exten_id).padStart(4, '0')}`,
        reportedAt: formatThaiDateOnly(row.exten_date),
        sortTimeMs: new Date(bestTime).getTime(),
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
        latitude: lat,
        longitude: lng,
        equipmentId: row.takecare_id
          ? equipmentByTakecareId.get(row.takecare_id) ?? null
          : null,
      };
    });

    const fallItems: DashboardCaseItem[] = fallRows.map((row) => {
      const p = row.takecareperson;
      const watch = watchByTakecareId.get(row.takecare_id) ?? null;
      const fallTime = row.fall_timestamp ?? now;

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

      const lat =
        parseCoord(row.fall_latitude) ??
        (watch?.hasExactGps ? watch.currentLat : null);
      const lng =
        parseCoord(row.fall_longitude) ??
        (watch?.hasExactGps ? watch.currentLng : null);

      return {
        id: `fall-${row.fall_id}`,
        sourceType: 'fall_records',
        sourceNumericId: row.fall_id,
        canManage: true,
        caseCode: `FALL-${String(row.fall_id).padStart(4, '0')}`,
        reportedAt: formatThaiDateTime(fallTime),
        sortTimeMs: new Date(fallTime).getTime(),
        takecareId: row.takecare_id,
        personName: p
          ? `${p.takecare_fname} ${p.takecare_sname}`.trim()
          : `ผู้มีภาวะพึ่งพิง #${row.takecare_id}`,
        caregiverName: userNameById.get(row.users_id) ?? null,
        caregiverPhone: userPhoneById.get(row.users_id) ?? null,
        village: p
          ? formatVillage(p.takecare_moo, p.takecare_tubon, p.takecare_amphur)
          : 'ตำบลท่าโพธิ์',
        caseType: 'fall',
        detailText,
        status,
        responderName: status === 'closed' ? 'ระบบ / เจ้าหน้าที่' : null,
        closedAt: null,
        latitude: lat,
        longitude: lng,
        equipmentId: equipmentByTakecareId.get(row.takecare_id) ?? null,
      };
    });

    const liveZoneAlertItems: DashboardCaseItem[] = watches
      .filter(
        (w) =>
          w.status === 'borrowed' &&
          w.distanceFromHomeM !== null &&
          ((w.safezoneR2 > 0 && w.distanceFromHomeM > w.safezoneR2) ||
            (w.safezoneR1 > 0 && w.distanceFromHomeM > w.safezoneR1))
      )
      .map((w) => {
        const outsideR2 = w.safezoneR2 > 0 && (w.distanceFromHomeM ?? 0) > w.safezoneR2;
        return {
          id: `zone-${w.watchKey}`,
          sourceType: 'location_alert',
          sourceNumericId: w.takecareId,
          canManage: false,
          caseCode: `ZONE-${w.code}`,
          reportedAt: w.lastUpdatedAt,
          sortTimeMs: w.lastUpdatedMs ?? nowMs,
          takecareId: w.takecareId,
          personName: w.wearerName ?? w.code,
          caregiverName: w.caregiverName,
          caregiverPhone: w.caregiverPhone,
          village: w.village,
          caseType: 'out_of_zone',
          detailText: outsideR2
            ? `ออกนอกเขตชั้นนอก R2 (${w.distanceFromHomeM} ม. > ${w.safezoneR2} ม.)`
            : `ออกนอกเขตชั้นใน R1 (${w.distanceFromHomeM} ม. > ${w.safezoneR1} ม.)`,
          status: outsideR2 ? 'pending' : 'in_progress',
          responderName: null,
          closedAt: null,
          latitude: w.hasExactGps ? w.currentLat : null,
          longitude: w.hasExactGps ? w.currentLng : null,
          equipmentId: w.equipmentId,
        };
      });

    const liveVitalsAlertItems: DashboardCaseItem[] = watches
      .filter((w) => w.status === 'borrowed' && (w.isHrAbnormal || w.isTempAbnormal))
      .map((w) => {
        const details: string[] = [];
        if (w.isHrAbnormal && w.heartRate !== null) {
          details.push(`ชีพจร ${w.heartRate} bpm`);
        }
        if (w.isTempAbnormal && w.temperature !== null) {
          details.push(`อุณหภูมิ ${w.temperature} °C`);
        }
        return {
          id: `vitals-${w.watchKey}`,
          sourceType: 'vitals_alert',
          sourceNumericId: w.takecareId,
          canManage: false,
          caseCode: `VITALS-${w.code}`,
          reportedAt: w.lastUpdatedAt,
          sortTimeMs: w.lastUpdatedMs ?? nowMs,
          takecareId: w.takecareId,
          personName: w.wearerName ?? w.code,
          caregiverName: w.caregiverName,
          caregiverPhone: w.caregiverPhone,
          village: w.village,
          caseType: 'abnormal_vitals',
          detailText: `สัญญาณชีพผิดปกติ (${details.join(', ')})`,
          status: 'in_progress',
          responderName: null,
          closedAt: null,
          latitude: w.hasExactGps ? w.currentLat : null,
          longitude: w.hasExactGps ? w.currentLng : null,
          equipmentId: w.equipmentId,
        };
      });

    const statusOrder: Record<HelpCaseStatus, number> = {
      pending: 0,
      in_progress: 1,
      closed: 2,
    };

    const recentCases = [
      ...liveZoneAlertItems,
      ...liveVitalsAlertItems,
      ...helpItems,
      ...fallItems,
    ]
      .sort((a, b) => {
        const statusDiff = statusOrder[a.status] - statusOrder[b.status];
        if (statusDiff !== 0) return statusDiff;
        return b.sortTimeMs - a.sortTimeMs;
      })
      .slice(0, 40);

    // 12-month analytics for current Bangkok year
    const monthlyStats: DashboardMonthlyStat[] = THAI_MONTHS.map((monthLabel) => ({
      monthLabel,
      helpRequests: 0,
      helpResolved: 0,
      fallEvents: 0,
    }));

    yearHelpRows.forEach((h) => {
      const ym = getBangkokYearMonth(h.exten_date);
      if (ym && ym.year === currentBangkokYear && ym.month >= 1 && ym.month <= 12) {
        monthlyStats[ym.month - 1].helpRequests += 1;
      }
      if (h.exted_closed_date) {
        const cym = getBangkokYearMonth(h.exted_closed_date);
        if (cym && cym.year === currentBangkokYear && cym.month >= 1 && cym.month <= 12) {
          monthlyStats[cym.month - 1].helpResolved += 1;
        }
      }
    });

    yearFallRows.forEach((f) => {
      const ym = getBangkokYearMonth(f.fall_timestamp);
      if (ym && ym.year === currentBangkokYear && ym.month >= 1 && ym.month <= 12) {
        monthlyStats[ym.month - 1].fallEvents += 1;
      }
    });

    const equipmentCatalog: DashboardEquipmentRecord[] = equipmentRows.map((eq) => {
      const borrow = borrowByEquipmentId.get(eq.equipment_id);
      return {
        equipmentId: eq.equipment_id,
        code: eq.equipment_code,
        name: eq.equipment_name,
        status: eq.equipment_status,
        borrowerName: borrow?.borrow_name ?? null,
        updatedAt: formatThaiDateTime(eq.equipment_update_date ?? eq.equipment_create_date),
      };
    });

    const activePairedWatches = watches.filter((w) => w.status === 'borrowed').length;
    const onlineWatches = watches.filter(
      (w) => w.status === 'borrowed' && w.connectionState === 'online'
    ).length;
    const emergencyWatches = watches.filter(
      (w) => w.monitorStatus === 'emergency'
    ).length;
    const warningWatches = watches.filter(
      (w) => w.monitorStatus === 'warning'
    ).length;
    const borrowedPhysicalEquipment = physicalWatches.filter(
      (w) => w.status === 'borrowed'
    ).length;
    const availablePhysicalEquipment = physicalWatches.length - borrowedPhysicalEquipment;

    const payload: DashboardSummaryData = {
      generatedAt: formatThaiDateTime(now),
      summary: {
        totalUsers,
        totalTakecarePersons: takecareRows.length,
        activePairedWatches,
        onlineWatches,
        emergencyWatches,
        warningWatches,
        totalEquipment: physicalWatches.length,
        borrowedEquipment: borrowedPhysicalEquipment,
        availableEquipment: availablePhysicalEquipment,
        directPairedCount: directPairedWatches.length,
        totalHelpCases,
        openHelpCases,
        inProgressHelpCases,
        totalFallRecords,
        openFallCases,
        medicationsScheduledToday: activeMedications.length,
        medicationsTakenToday: todayMedLogs.length,
      },
      watches,
      recentCases,
      monthlyStats,
      equipmentCatalog,
      refreshedAccessToken: (req as any).userAccessToken ?? null,
    };

    return res.status(200).json({ message: 'Success', data: payload });
  } catch (error) {
    console.error('Error loading admin dashboard summary:', error);
    return res.status(500).json({ message: 'ไม่สามารถดึงข้อมูลสรุปแดชบอร์ดได้' });
  }
};

export default authMiddleware(handler);
