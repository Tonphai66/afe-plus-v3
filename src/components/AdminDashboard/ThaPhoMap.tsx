import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  DashboardWatchItem,
  WatchConnectionState,
  WatchMonitorStatus,
} from '@/types/adminDashboard';

export const THA_PHO_CENTER = { lat: 16.746, lng: 100.195 };

export const THA_PHO_BOUNDARY_POLYGON: [number, number][] = [
  [16.77668, 100.19287],
  [16.77517, 100.23291],
  [16.7759, 100.24356],
  [16.76993, 100.24888],
  [16.76891, 100.2381],
  [16.75981, 100.23666],
  [16.74114, 100.21397],
  [16.71523, 100.20006],
  [16.72431, 100.18541],
  [16.74713, 100.16519],
  [16.7673, 100.16386],
  [16.79237, 100.1639],
  [16.79783, 100.17007],
  [16.79561, 100.17904],
  [16.78351, 100.18319],
  [16.77668, 100.19287],
];

interface FocusCoords {
  lat: number;
  lng: number;
  label?: string;
}

interface ThaPhoMapProps {
  watches: DashboardWatchItem[];
  selectedEquipmentId: number | null;
  focusCoords?: FocusCoords | null;
  focusTick: number;
  resetTick: number;
  onSelectEquipment: (id: number) => void;
}

type MapLayerMode = 'street' | 'satellite';

const STATUS_META: Record<
  WatchMonitorStatus,
  { color: string; label: string; badgeBg: string; badgeText: string }
> = {
  emergency: {
    color: '#dc2626',
    label: 'ฉุกเฉิน / นอกเขต R2',
    badgeBg: '#fef2f2',
    badgeText: '#b91c1c',
  },
  warning: {
    color: '#ea580c',
    label: 'เฝ้าระวัง / แจ้งเตือน',
    badgeBg: '#fff7ed',
    badgeText: '#c2410c',
  },
  normal: {
    color: '#16a34a',
    label: 'ปกติ (ในเขตปลอดภัย)',
    badgeBg: '#f0fdf4',
    badgeText: '#15803d',
  },
  available: {
    color: '#64748b',
    label: 'ว่าง (คลังครุภัณฑ์)',
    badgeBg: '#f1f5f9',
    badgeText: '#475569',
  },
};

const CONNECTION_META: Record<
  WatchConnectionState,
  { text: string; color: string; bg: string }
> = {
  online: { text: 'ออนไลน์สด', color: '#15803d', bg: '#dcfce7' },
  idle: { text: 'สแตนด์บาย', color: '#b45309', bg: '#fef3c7' },
  offline: { text: 'ออฟไลน์', color: '#475569', bg: '#f1f5f9' },
  warehouse: { text: 'ในคลัง', color: '#475569', bg: '#f1f5f9' },
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default function ThaPhoMap({
  watches,
  selectedEquipmentId,
  focusCoords,
  focusTick,
  resetTick,
  onSelectEquipment,
}: ThaPhoMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const streetLayerRef = useRef<L.TileLayer | null>(null);
  const satelliteLayerRef = useRef<L.TileLayer | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const boundaryBoundsRef = useRef<L.LatLngBounds | null>(null);
  const markersRef = useRef<Map<number, L.Marker>>(new Map());
  const onSelectRef = useRef(onSelectEquipment);

  const [layerMode, setLayerMode] = useState<MapLayerMode>('street');

  useEffect(() => {
    onSelectRef.current = onSelectEquipment;
  }, [onSelectEquipment]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: [THA_PHO_CENTER.lat, THA_PHO_CENTER.lng],
      zoom: 14,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      zoomControl: true,
    });

    const streetLayer = L.tileLayer(
      'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }
    ).addTo(map);

    const satelliteLayer = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: '&copy; Esri World Imagery',
        maxZoom: 19,
      }
    );

    streetLayerRef.current = streetLayer;
    satelliteLayerRef.current = satelliteLayer;

    const boundaryPolygon = L.polygon(THA_PHO_BOUNDARY_POLYGON, {
      color: '#0f766e',
      weight: 3,
      opacity: 0.9,
      dashArray: '8 5',
      fillColor: '#0f766e',
      fillOpacity: 0.06,
    })
      .bindTooltip('ขอบเขตพื้นที่ตำบลท่าโพธิ์ อ.เมืองพิษณุโลก (~39.77 ตร.กม.)', {
        sticky: true,
      })
      .addTo(map);

    const bounds = boundaryPolygon.getBounds();
    boundaryBoundsRef.current = bounds;
    map.fitBounds(bounds, { padding: [16, 16] });

    const layerGroup = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = layerGroup;

    let hasInitializedBounds = false;
    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
      if (!hasInitializedBounds && boundaryBoundsRef.current) {
        hasInitializedBounds = true;
        map.fitBounds(boundaryBoundsRef.current, { padding: [16, 16] });
      }
    });
    resizeObserver.observe(container);

    const markersMap = markersRef.current;

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      streetLayerRef.current = null;
      satelliteLayerRef.current = null;
      layerGroupRef.current = null;
      boundaryBoundsRef.current = null;
      markersMap.clear();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const streetLayer = streetLayerRef.current;
    const satelliteLayer = satelliteLayerRef.current;
    if (!map || !streetLayer || !satelliteLayer) return;

    if (layerMode === 'satellite') {
      if (map.hasLayer(streetLayer)) map.removeLayer(streetLayer);
      if (!map.hasLayer(satelliteLayer)) satelliteLayer.addTo(map);
    } else {
      if (map.hasLayer(satelliteLayer)) map.removeLayer(satelliteLayer);
      if (!map.hasLayer(streetLayer)) streetLayer.addTo(map);
    }
  }, [layerMode]);

  useEffect(() => {
    const layerGroup = layerGroupRef.current;
    if (!layerGroup) return;

    layerGroup.clearLayers();
    markersRef.current.clear();

    // Group coordinates rounded to 5 decimal places to apply deterministic radial offsets only if overlapping
    const coordGroups = new Map<string, number[]>();
    watches.forEach((w) => {
      const key = `${w.currentLat.toFixed(5)},${w.currentLng.toFixed(5)}`;
      const list = coordGroups.get(key) ?? [];
      list.push(w.equipmentId);
      coordGroups.set(key, list);
    });

    watches.forEach((watch) => {
      const meta = STATUS_META[watch.monitorStatus];
      const connMeta = CONNECTION_META[watch.connectionState];

      if (
        watch.status === 'borrowed' &&
        watch.homeLat !== null &&
        watch.homeLng !== null
      ) {
        L.circle([watch.homeLat, watch.homeLng], {
          radius: watch.safezoneR2,
          color: '#ca8a04',
          fillColor: '#facc15',
          fillOpacity: 0.06,
          weight: 2,
          dashArray: '6 6',
        }).addTo(layerGroup);

        L.circle([watch.homeLat, watch.homeLng], {
          radius: watch.safezoneR1,
          color: '#15803d',
          fillColor: '#22c55e',
          fillOpacity: 0.12,
          weight: 2,
        }).addTo(layerGroup);
      }

      const coordKey = `${watch.currentLat.toFixed(5)},${watch.currentLng.toFixed(5)}`;
      const group = coordGroups.get(coordKey) ?? [watch.equipmentId];
      let displayLat = watch.currentLat;
      let displayLng = watch.currentLng;
      if (group.length > 1) {
        const idx = group.indexOf(watch.equipmentId);
        const angle = (2 * Math.PI * idx) / group.length;
        const offset = 0.00012;
        displayLat += Math.sin(angle) * offset;
        displayLng += Math.cos(angle) * offset;
      }

      const rawShortCode = watch.code
        .replace(/^AFE-/i, '')
        .replace(/^WATCH-/i, 'W')
        .slice(0, 6);
      const pinLabel = escapeHtml(rawShortCode);
      const pulseClass =
        watch.monitorStatus === 'emergency'
          ? 'afe-pin-pulse-emergency'
          : watch.monitorStatus === 'warning'
          ? 'afe-pin-pulse-warning'
          : '';
      const onlineDotHtml =
        watch.connectionState === 'online'
          ? `<span style="position:absolute;top:-2px;right:-2px;width:9px;height:9px;border-radius:9999px;background:#22c55e;border:2px solid #ffffff;"></span>`
          : '';

      const pinHtml = `
        <div style="position:relative;display:flex;align-items:center;justify-content:center;width:32px;height:32px;">
          ${pulseClass ? `<div class="${pulseClass}"></div>` : ''}
          <div style="
            position:relative;
            min-width:30px;
            height:30px;
            padding:0 6px;
            border-radius:9999px;
            background:${meta.color};
            border:3px solid #ffffff;
            box-shadow:0 2px 6px rgba(15,23,42,0.35);
            display:flex;
            align-items:center;
            justify-content:center;
            color:#ffffff;
            font-size:11px;
            font-weight:700;
          ">${pinLabel}</div>
          ${onlineDotHtml}
        </div>
      `;

      const icon = L.divIcon({
        html: pinHtml,
        className: 'afe-pin-wrapper',
        iconSize: [32, 32],
        iconAnchor: [16, 16],
        popupAnchor: [0, -16],
      });

      const wearerName = watch.wearerName
        ? escapeHtml(
            watch.wearerAge !== null
              ? `${watch.wearerName} (${watch.wearerAge} ปี)`
              : watch.wearerName
          )
        : 'ไม่มีผู้สวมใส่ (ประจำคลังครุภัณฑ์)';

      const hrNote = watch.sensorOffWrist
        ? ' <span style="color:#b45309;font-size:10px;">(ถอดนาฬิกา)</span>'
        : watch.isHrAbnormal
        ? ' <span style="color:#dc2626;font-size:10px;">(ผิดปกติ)</span>'
        : '';

      const caregiverHtml = watch.caregiverName
        ? `<div style="font-size:12px;color:#475569;margin-top:2px;">ผู้ดูแล: <strong>${escapeHtml(
            watch.caregiverName
          )}</strong>${
            watch.caregiverPhone
              ? ` · <a href="tel:${escapeHtml(
                  watch.caregiverPhone
                )}" style="color:#0f766e;font-weight:600;text-decoration:none;">${escapeHtml(
                  watch.caregiverPhone
                )}</a>`
              : ''
          }</div>`
        : '';

      const vitalsHtml =
        watch.status === 'borrowed'
          ? `
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px;padding-top:8px;border-top:1px solid #e2e8f0;font-size:12px;">
              <div><span style="color:#64748b;">ชีพจร:</span> <strong>${
                watch.heartRate ?? '-'
              } bpm</strong>${hrNote}</div>
              <div><span style="color:#64748b;">อุณหภูมิ:</span> <strong>${
                watch.temperature ?? '-'
              } °C</strong></div>
              <div><span style="color:#64748b;">แบตเตอรี่:</span> <strong>${
                watch.battery !== null ? `${watch.battery}%` : '-'
              }</strong></div>
              <div><span style="color:#64748b;">ระยะจากบ้าน:</span> <strong>${
                watch.distanceFromHomeM !== null
                  ? `${watch.distanceFromHomeM} ม.`
                  : '-'
              }</strong></div>
              <div><span style="color:#64748b;">เขต R1/R2:</span> <strong>${
                watch.safezoneR1
              }/${watch.safezoneR2} ม.</strong></div>
              <div><span style="color:#64748b;">กินยาวันนี้:</span> <strong>${
                watch.medicationsTakenToday
              }/${watch.medicationsTotalToday} มื้อ</strong></div>
            </div>
            <div style="margin-top:8px;">
              <a href="https://www.google.com/maps/dir/?api=1&destination=${
                watch.currentLat
              },${watch.currentLng}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:4px 10px;border-radius:6px;background:#0f766e;color:#ffffff;font-size:11px;font-weight:600;text-decoration:none;">
                เปิดนำทาง Google Maps
              </a>
            </div>
          `
          : `
            <div style="margin-top:8px;padding-top:8px;border-top:1px solid #e2e8f0;font-size:12px;">
              <div><span style="color:#64748b;">สถานะ:</span> <strong>พร้อมจ่ายยืม</strong></div>
            </div>
          `;

      const popupContent = `
        <div style="min-width:255px;font-family:Sarabun,sans-serif;color:#1e293b;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px;flex-wrap:wrap;">
            <strong style="font-size:14px;color:#0f172a;">${escapeHtml(watch.code)}</strong>
            <div style="display:flex;align-items:center;gap:4px;">
              <span style="font-size:10px;font-weight:600;padding:2px 6px;border-radius:9999px;background:${connMeta.bg};color:${connMeta.color};">
                ${escapeHtml(connMeta.text)}
              </span>
              <span style="font-size:10px;font-weight:600;padding:2px 7px;border-radius:9999px;background:${meta.badgeBg};color:${meta.badgeText};">
                ${escapeHtml(meta.label)}
              </span>
            </div>
          </div>
          <div style="font-size:13px;font-weight:700;color:#0f766e;">${wearerName}</div>
          <div style="font-size:11px;color:#334155;margin-top:2px;">${escapeHtml(
            watch.statusReason
          )}</div>
          <div style="font-size:12px;color:#475569;margin-top:2px;">พื้นที่: ${escapeHtml(
            watch.village
          )}</div>
          ${caregiverHtml}
          ${vitalsHtml}
          <div style="font-size:11px;color:#64748b;margin-top:6px;">อัปเดตล่าสุด: ${escapeHtml(
            watch.lastUpdatedAt
          )}</div>
        </div>
      `;

      const marker = L.marker([displayLat, displayLng], { icon })
        .bindPopup(popupContent, { maxWidth: 320 })
        .addTo(layerGroup);

      marker.on('click', () => {
        onSelectRef.current(watch.equipmentId);
      });

      markersRef.current.set(watch.equipmentId, marker);
    });
  }, [watches]);

  useEffect(() => {
    if (!mapRef.current || focusTick === 0) return;

    if (selectedEquipmentId !== null) {
      const marker = markersRef.current.get(selectedEquipmentId);
      if (marker) {
        const pos = marker.getLatLng();
        mapRef.current.flyTo([pos.lat, pos.lng], 16, {
          duration: 0.6,
        });
        marker.openPopup();
        return;
      }
    }

    if (focusCoords) {
      mapRef.current.flyTo([focusCoords.lat, focusCoords.lng], 16, {
        duration: 0.6,
      });
      L.popup()
        .setLatLng([focusCoords.lat, focusCoords.lng])
        .setContent(
          `<div style="font-family:Sarabun,sans-serif;font-size:13px;"><strong>${escapeHtml(
            focusCoords.label ?? 'พิกัดแจ้งเหตุ'
          )}</strong><div style="font-size:12px;color:#475569;">${focusCoords.lat.toFixed(
            5
          )}, ${focusCoords.lng.toFixed(5)}</div></div>`
        )
        .openOn(mapRef.current);
    }
  }, [selectedEquipmentId, focusCoords, focusTick]);

  useEffect(() => {
    if (resetTick === 0 || !mapRef.current) return;
    mapRef.current.closePopup();
    if (boundaryBoundsRef.current) {
      mapRef.current.flyToBounds(boundaryBoundsRef.current, {
        padding: [16, 16],
        duration: 0.6,
      });
    } else {
      mapRef.current.flyTo([THA_PHO_CENTER.lat, THA_PHO_CENTER.lng], 14, {
        duration: 0.6,
      });
    }
  }, [resetTick]);

  return (
    <div className="relative w-full h-full min-h-[380px]">
      <div
        ref={containerRef}
        className="w-full h-full min-h-[380px] rounded-md border border-slate-200 bg-slate-100 relative z-0"
        aria-label="แผนที่ติดตามพิกัดนาฬิกา ตำบลท่าโพธิ์"
      />
      <div className="absolute top-3 right-3 z-[450] inline-flex rounded-md border border-slate-300 bg-white/95 shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setLayerMode('street')}
          className={`px-2.5 py-1 text-xs font-semibold border-0 cursor-pointer transition-colors ${
            layerMode === 'street'
              ? 'bg-[#0f766e] text-white'
              : 'bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          แผนที่ถนน
        </button>
        <button
          type="button"
          onClick={() => setLayerMode('satellite')}
          className={`px-2.5 py-1 text-xs font-semibold border-0 border-l border-slate-200 cursor-pointer transition-colors ${
            layerMode === 'satellite'
              ? 'bg-[#0f766e] text-white'
              : 'bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          ดาวเทียม
        </button>
      </div>
    </div>
  );
}
