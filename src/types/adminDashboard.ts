export type WatchMonitorStatus = 'emergency' | 'warning' | 'normal' | 'available';
export type WatchConnectionState = 'online' | 'idle' | 'offline' | 'warehouse';

export type HelpCaseType = 'out_of_zone' | 'fall' | 'abnormal_vitals' | 'sos';
export type HelpCaseStatus = 'pending' | 'in_progress' | 'closed';
export type DashboardCaseSource =
  | 'extendedhelp'
  | 'fall_records'
  | 'location_alert'
  | 'vitals_alert';

export interface DashboardWatchItem {
  watchKey: string;
  equipmentId: number;
  isDirectPaired: boolean;
  code: string;
  name: string;
  status: 'available' | 'borrowed';
  connectionState: WatchConnectionState;
  monitorStatus: WatchMonitorStatus;
  statusReason: string;
  takecareId: number | null;
  wearerName: string | null;
  wearerAge: number | null;
  wearerPhone: string | null;
  chronicDisease: string | null;
  regularMedication: string | null;
  village: string;
  caregiverUserId: number | null;
  caregiverName: string | null;
  caregiverPhone: string | null;
  homeLat: number | null;
  homeLng: number | null;
  safezoneR1: number;
  safezoneR2: number;
  distanceFromHomeM: number | null;
  currentLat: number;
  currentLng: number;
  hasExactGps: boolean;
  heartRate: number | null;
  sensorOffWrist: boolean;
  hrMaxThreshold: number | null;
  hrMinThreshold: number | null;
  isHrAbnormal: boolean;
  temperature: number | null;
  tempMaxThreshold: number | null;
  isTempAbnormal: boolean;
  battery: number | null;
  medicationsTotalToday: number;
  medicationsTakenToday: number;
  lastUpdatedAt: string;
  lastUpdatedMs: number | null;
}

export interface DashboardCaseItem {
  id: string;
  sourceType: DashboardCaseSource;
  sourceNumericId: number | null;
  canManage: boolean;
  caseCode: string;
  reportedAt: string;
  sortTimeMs: number;
  takecareId: number | null;
  personName: string;
  caregiverName: string | null;
  caregiverPhone: string | null;
  village: string;
  caseType: HelpCaseType;
  detailText: string;
  status: HelpCaseStatus;
  responderName: string | null;
  closedAt: string | null;
  latitude: number | null;
  longitude: number | null;
  equipmentId: number | null;
}

export interface DashboardMonthlyStat {
  monthLabel: string;
  helpRequests: number;
  helpResolved: number;
  fallEvents: number;
}

export interface DashboardEquipmentRecord {
  equipmentId: number;
  code: string;
  name: string;
  status: number;
  borrowerName: string | null;
  updatedAt: string;
}

export interface DashboardSummaryStats {
  totalUsers: number;
  totalTakecarePersons: number;
  activePairedWatches: number;
  onlineWatches: number;
  emergencyWatches: number;
  warningWatches: number;
  totalEquipment: number;
  borrowedEquipment: number;
  availableEquipment: number;
  directPairedCount: number;
  totalHelpCases: number;
  openHelpCases: number;
  inProgressHelpCases: number;
  totalFallRecords: number;
  openFallCases: number;
  medicationsScheduledToday: number;
  medicationsTakenToday: number;
}

export interface DashboardSummaryData {
  generatedAt: string;
  summary: DashboardSummaryStats;
  watches: DashboardWatchItem[];
  recentCases: DashboardCaseItem[];
  monthlyStats: DashboardMonthlyStat[];
  equipmentCatalog: DashboardEquipmentRecord[];
  refreshedAccessToken?: string | null;
}
