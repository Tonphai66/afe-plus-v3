export type WatchMonitorStatus = 'emergency' | 'warning' | 'normal' | 'available';

export type HelpCaseType = 'out_of_zone' | 'fall' | 'abnormal_vitals' | 'sos';
export type HelpCaseStatus = 'pending' | 'in_progress' | 'closed';

export interface DashboardWatchItem {
  equipmentId: number;
  code: string;
  name: string;
  status: 'available' | 'borrowed';
  monitorStatus: WatchMonitorStatus;
  takecareId: number | null;
  wearerName: string | null;
  village: string;
  caregiverName: string | null;
  caregiverPhone: string | null;
  homeLat: number | null;
  homeLng: number | null;
  safezoneR1: number;
  safezoneR2: number;
  currentLat: number;
  currentLng: number;
  heartRate: number | null;
  temperature: number | null;
  battery: number | null;
  lastUpdatedAt: string;
}

export interface DashboardCaseItem {
  id: string;
  caseCode: string;
  reportedAt: string;
  sortTimeMs: number;
  personName: string;
  village: string;
  caseType: HelpCaseType;
  status: HelpCaseStatus;
  responderName: string | null;
  latitude: number | null;
  longitude: number | null;
  equipmentId: number | null;
}

export interface DashboardSummaryStats {
  totalUsers: number;
  totalTakecarePersons: number;
  totalEquipment: number;
  borrowedEquipment: number;
  availableEquipment: number;
  totalHelpCases: number;
  openHelpCases: number;
  totalFallRecords: number;
}

export interface DashboardSummaryData {
  summary: DashboardSummaryStats;
  watches: DashboardWatchItem[];
  recentCases: DashboardCaseItem[];
}
