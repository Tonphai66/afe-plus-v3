import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { DashboardWatchItem, WatchMonitorStatus } from '@/types/adminDashboard';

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

const STATUS_META: Record<
  WatchMonitorStatus,
  { color: string; label: string; badgeBg: string; badgeText: string }
> = {
  emergency: {
    color: '#dc2626',
    label: 'ฉุกเฉิน / ออกนอกเขต R2',
    badgeBg: '#fef2f2',
    badgeText: '#b91c1c',
  },
  warning: {
    color: '#ea580c',
    label: 'เฝ้าระวัง / ออกนอกเขต R1',
    badgeBg: '#fff7ed',
    badgeText: '#c2410c',
  },
  normal: {
    color: '#16a34a',
    label: 'ปกติ (อยู่ในเขตปลอดภัย)',
    badgeBg: '#f0fdf4',
    badgeText: '#15803d',
  },
  available: {
    color: '#64748b',
    label: 'ว่าง (สำนักงานเทศบาลเมืองท่าโพธิ์)',
    badgeBg: '#f1f5f9',
    badgeText: '#475569',
  },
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
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const boundaryBoundsRef = useRef<L.LatLngBounds | null>(null);
  const markersRef = useRef<Map<number, L.Marker>>(new Map());
  const onSelectRef = useRef(onSelectEquipment);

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

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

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
      layerGroupRef.current = null;
      boundaryBoundsRef.current = null;
      markersMap.clear();
    };
  }, []);

  useEffect(() => {
    const layerGroup = layerGroupRef.current;
    if (!layerGroup) return;

    layerGroup.clearLayers();
    markersRef.current.clear();

    watches.forEach((watch) => {
      const meta = STATUS_META[watch.monitorStatus];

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

      const pinLabel = escapeHtml(
        watch.code.replace(/^AFE-/i, '').slice(0, 6)
      );
      const pinHtml = `
        <div style="display:flex;flex-direction:column;align-items:center;">
          <div style="
            min-width:28px;
            height:28px;
            padding:0 5px;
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
        </div>
      `;

      const icon = L.divIcon({
        html: pinHtml,
        className: 'afe-pin-wrapper',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        popupAnchor: [0, -14],
      });

      const wearerName = watch.wearerName
        ? escapeHtml(watch.wearerName)
        : 'ไม่มีผู้สวมใส่ (ประจำคลังครุภัณฑ์)';

      const vitalsHtml =
        watch.status === 'borrowed'
          ? `
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px;padding-top:8px;border-top:1px solid #e2e8f0;font-size:12px;">
              <div><span style="color:#64748b;">ชีพจร:</span> <strong>${watch.heartRate ?? '-'} bpm</strong></div>
              <div><span style="color:#64748b;">อุณหภูมิ:</span> <strong>${watch.temperature ?? '-'} °C</strong></div>
              <div><span style="color:#64748b;">แบตเตอรี่:</span> <strong>${watch.battery !== null ? `${watch.battery}%` : '-'}</strong></div>
              <div><span style="color:#64748b;">เขต R1/R2:</span> <strong>${watch.safezoneR1}/${watch.safezoneR2} ม.</strong></div>
            </div>
          `
          : `
            <div style="margin-top:8px;padding-top:8px;border-top:1px solid #e2e8f0;font-size:12px;">
              <div><span style="color:#64748b;">สถานะ:</span> <strong>พร้อมจ่ายยืม</strong></div>
            </div>
          `;

      const popupContent = `
        <div style="min-width:225px;font-family:Sarabun,sans-serif;color:#1e293b;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
            <strong style="font-size:14px;color:#0f172a;">ชุดนาฬิกา ${escapeHtml(watch.code)}</strong>
            <span style="font-size:11px;font-weight:600;padding:2px 8px;border-radius:9999px;background:${meta.badgeBg};color:${meta.badgeText};">
              ${escapeHtml(meta.label)}
            </span>
          </div>
          <div style="font-size:13px;font-weight:600;color:#0f766e;">${wearerName}</div>
          <div style="font-size:12px;color:#475569;margin-top:2px;">พื้นที่: ${escapeHtml(watch.village)}</div>
          ${vitalsHtml}
          <div style="font-size:11px;color:#64748b;margin-top:6px;">อัปเดตล่าสุด: ${escapeHtml(watch.lastUpdatedAt)}</div>
        </div>
      `;

      const marker = L.marker([watch.currentLat, watch.currentLng], { icon })
        .bindPopup(popupContent, { maxWidth: 290 })
        .addTo(layerGroup);

      marker.on('click', () => {
        onSelectRef.current(watch.equipmentId);
      });

      markersRef.current.set(watch.equipmentId, marker);
    });
  }, [watches]);

  useEffect(() => {
    if (!mapRef.current) return;

    if (selectedEquipmentId !== null) {
      const watch = watches.find(
        (item) => item.equipmentId === selectedEquipmentId
      );
      const marker = markersRef.current.get(selectedEquipmentId);
      if (watch && marker) {
        mapRef.current.flyTo([watch.currentLat, watch.currentLng], 16, {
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
  }, [selectedEquipmentId, focusCoords, focusTick, watches]);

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
    <div
      ref={containerRef}
      className="w-full h-full min-h-[380px] rounded-md border border-slate-200 bg-slate-100 relative z-0"
      aria-label="แผนที่ติดตามพิกัดนาฬิกา ตำบลท่าโพธิ์"
    />
  );
}
