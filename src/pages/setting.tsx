'use client'
import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/router'
import axios from 'axios'

import { GoogleMap, Marker, Circle } from '@react-google-maps/api'
import { useGoogleMaps } from '@/providers/GoogleMapsProvider'
import { motion, AnimatePresence, useDragControls, type PanInfo } from 'framer-motion'
import { Layers, Map as MapIcon, LocateFixed, Maximize2, ChevronUp, ChevronDown, Loader2 } from 'lucide-react'

import ModalAlert from '@/components/Modals/ModalAlert'
import { encrypt } from '@/utils/helpers'

interface Location {
  latitude: number
  longitude: number
}

interface DataUserState {
  isLogin: boolean
  userData: any | null
  takecareData: any | null
}

interface SafezoneStage {
  takecare_id: number
  users_id: number
  safezone_id?: number
  safez_latitude: string
  safez_longitude: string
  safez_radiuslv1: number
  safez_radiuslv2: number
}

const DEFAULT_LOCATION: Location = {
  latitude: 13.89,
  longitude: 100.5993555,
}

const RECOMMENDED_RANGE1 = 50
const RECOMMENDED_RANGE2 = 100
const MIN_RANGE1 = 10
const MAX_RANGE1 = 990
const MIN_RANGE2 = 20
const MAX_RANGE2 = 1000

const LEVEL1_PRESETS = [20, 50, 100, 200]
const LEVEL2_PRESETS = [50, 100, 250, 500]

const MAP_CONTAINER_STYLE: React.CSSProperties = {
  width: '100%',
  height: '100%',
}

const HOUSE_ICON_URL = 'https://maps.google.com/mapfiles/kml/pal2/icon10.png'

const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val))

function resolveSmartRanges(raw1: number, raw2: number): [number, number] {
  const finalR1 = clamp(Math.round(raw1), MIN_RANGE1, MAX_RANGE1)
  let finalR2 = clamp(Math.round(raw2), MIN_RANGE2, MAX_RANGE2)
  if (finalR1 >= finalR2) {
    finalR2 = Math.min(MAX_RANGE2, finalR1 >= 950 ? finalR1 + 10 : finalR1 + 50)
  }
  return [finalR1, finalR2]
}

/**
 * Pure-math bounding box from center + radius in meters.
 * Avoids depending on `google.maps.geometry` library being loaded.
 */
function computeSafezoneBounds(center: Location, radiusMeters: number): google.maps.LatLngBoundsLiteral {
  const safeRadius = Math.max(20, radiusMeters)
  const latDelta = safeRadius / 111320
  const cosLat = Math.max(0.01, Math.cos((center.latitude * Math.PI) / 180))
  const lngDelta = safeRadius / (111320 * cosLat)

  return {
    north: center.latitude + latDelta,
    south: center.latitude - latDelta,
    east: center.longitude + lngDelta,
    west: center.longitude - lngDelta,
  }
}

interface RadiusControlsPanelProps {
  range1: number
  range2: number
  range1Text: string
  range2Text: string
  onRange1TextChange: (val: string) => void
  onRange2TextChange: (val: string) => void
  onCommitRange1Text: () => void
  onCommitRange2Text: () => void
  onUpdateRange1: (val: number) => void
  onUpdateRange2: (val: number) => void
  onApplyRecommended: () => void
}

const RadiusControlsPanel: React.FC<RadiusControlsPanelProps> = ({
  range1,
  range2,
  range1Text,
  range2Text,
  onRange1TextChange,
  onRange2TextChange,
  onCommitRange1Text,
  onCommitRange2Text,
  onUpdateRange1,
  onUpdateRange2,
  onApplyRecommended,
}) => {
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, commit: () => void) => {
    if (e.key === 'Enter') {
      commit()
      e.currentTarget.blur()
    }
  }

  return (
    <div className="space-y-3">
      {/* Recommended preset row */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-dashed border-slate-200">
        <span className="text-xs sm:text-sm text-slate-500">
          ค่าเริ่มต้นแนะนำ: <b className="text-slate-800">{RECOMMENDED_RANGE1} ม. / {RECOMMENDED_RANGE2} ม.</b>
        </span>
        <button
          type="button"
          className="btn-preset min-h-[44px] px-3.5 whitespace-nowrap"
          onClick={onApplyRecommended}
        >
          ใช้ค่าแนะนำ
        </button>
      </div>

      {/* Level 1: Warning (Yellow) */}
      <div className="theme-warning">
        <div className="form-group">
          <div className="form-label">
            <span className="text-sm sm:text-base font-medium text-slate-800">
              🟡 รัศมีชั้นที่ 1 (เตือนระวัง)
            </span>
            <span className="value-badge">
              <span>{range1}</span> ม.
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5 mb-3">
            {LEVEL1_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onUpdateRange1(preset)}
                className={`min-h-[44px] px-3.5 rounded-lg text-xs font-medium border transition active:scale-95 ${
                  range1 === preset
                    ? 'bg-amber-100 border-amber-400 text-amber-800'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {preset} ม.
              </button>
            ))}
          </div>

          <div className="control-layout">
            <input
              type="range"
              aria-label="รัศมีเขตปลอดภัยชั้นที่ 1"
              min={MIN_RANGE1}
              max={MAX_RANGE1}
              step={5}
              value={range1}
              onChange={(e) => onUpdateRange1(Number(e.target.value))}
            />
            <div className="stepper-wrapper">
              <button
                type="button"
                className="btn-step"
                aria-label="ลดรัศมีชั้นที่ 1 ทีละ 5 เมตร"
                onClick={() => onUpdateRange1(range1 - 5)}
              >
                -5
              </button>
              <input
                type="text"
                inputMode="numeric"
                aria-label="กรอกรัศมีชั้นที่ 1 (เมตร)"
                className="form-control-number"
                value={range1Text}
                onChange={(e) => onRange1TextChange(e.target.value.replace(/[^0-9]/g, ''))}
                onBlur={onCommitRange1Text}
                onKeyDown={(e) => handleKeyDown(e, onCommitRange1Text)}
              />
              <button
                type="button"
                className="btn-step"
                aria-label="เพิ่มรัศมีชั้นที่ 1 ทีละ 5 เมตร"
                onClick={() => onUpdateRange1(range1 + 5)}
              >
                +5
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Level 2: Danger (Red) */}
      <div className="theme-danger">
        <div className="form-group mb-0">
          <div className="form-label">
            <span className="text-sm sm:text-base font-medium text-slate-800">
              🔴 รัศมีชั้นที่ 2 (อันตราย)
            </span>
            <span className="value-badge">
              <span>{range2}</span> ม.
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5 mb-3">
            {LEVEL2_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onUpdateRange2(preset)}
                className={`min-h-[44px] px-3.5 rounded-lg text-xs font-medium border transition active:scale-95 ${
                  range2 === preset
                    ? 'bg-red-100 border-red-400 text-red-700'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {preset} ม.
              </button>
            ))}
          </div>

          <div className="control-layout">
            <input
              type="range"
              aria-label="รัศมีเขตปลอดภัยชั้นที่ 2"
              min={MIN_RANGE2}
              max={MAX_RANGE2}
              step={10}
              value={range2}
              onChange={(e) => onUpdateRange2(Number(e.target.value))}
            />
            <div className="stepper-wrapper">
              <button
                type="button"
                className="btn-step"
                aria-label="ลดรัศมีชั้นที่ 2 ทีละ 10 เมตร"
                onClick={() => onUpdateRange2(range2 - 10)}
              >
                -10
              </button>
              <input
                type="text"
                inputMode="numeric"
                aria-label="กรอกรัศมีชั้นที่ 2 (เมตร)"
                className="form-control-number"
                value={range2Text}
                onChange={(e) => onRange2TextChange(e.target.value.replace(/[^0-9]/g, ''))}
                onBlur={onCommitRange2Text}
                onKeyDown={(e) => handleKeyDown(e, onCommitRange2Text)}
              />
              <button
                type="button"
                className="btn-step"
                aria-label="เพิ่มรัศมีชั้นที่ 2 ทีละ 10 เมตร"
                onClick={() => onUpdateRange2(range2 + 10)}
              >
                +10
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

const Setting = () => {
  const router = useRouter()
  const { isLoaded } = useGoogleMaps()
  const dragControls = useDragControls()

  const mapRef = useRef<google.maps.Map | null>(null)
  const isMountedRef = useRef(true)
  const fetchedKeyRef = useRef<string | null>(null)
  const initialCenterRef = useRef<google.maps.LatLngLiteral>({
    lat: DEFAULT_LOCATION.latitude,
    lng: DEFAULT_LOCATION.longitude,
  })

  const [location, setLocation] = useState<Location>(DEFAULT_LOCATION)
  const [mapTypeId, setMapTypeId] = useState<'roadmap' | 'hybrid'>('roadmap')
  const [isExpanded, setIsExpanded] = useState(false)
  const [isLocating, setIsLocating] = useState(false)

  const [alert, setAlert] = useState({ show: false, message: '' })
  const [authError, setAuthError] = useState<string | null>(null)
  const [isLoading, setLoading] = useState(false)

  const [range1, setRange1] = useState(RECOMMENDED_RANGE1)
  const [range2, setRange2] = useState(RECOMMENDED_RANGE2)
  const [range1Text, setRange1Text] = useState(String(RECOMMENDED_RANGE1))
  const [range2Text, setRange2Text] = useState(String(RECOMMENDED_RANGE2))

  const [dataUser, setDataUser] = useState<DataUserState>({
    isLogin: false,
    userData: null,
    takecareData: null,
  })
  const [idSafezoneStage, setIdSafezoneStage] = useState(0)

  const locationRef = useRef(location)
  locationRef.current = location
  const range2Ref = useRef(range2)
  range2Ref.current = range2
  const isExpandedRef = useRef(isExpanded)
  isExpandedRef.current = isExpanded

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  const showAlert = useCallback((message: string) => {
    setAlert({ show: true, message })
  }, [])

  const syncRanges = useCallback((next1: number, next2: number) => {
    setRange1(next1)
    setRange2(next2)
    setRange1Text(String(next1))
    setRange2Text(String(next2))
  }, [])

  const fitSafezoneBounds = useCallback(
    (targetLoc: Location = locationRef.current, targetRadius: number = range2Ref.current) => {
      const map = mapRef.current
      if (!map) return

      const bounds = computeSafezoneBounds(targetLoc, targetRadius)
      const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768
      const padding: google.maps.Padding = isDesktop
        ? { top: 64, right: 64, bottom: 64, left: 64 }
        : { top: 64, right: 64, bottom: isExpandedRef.current ? 320 : 180, left: 24 }

      map.fitBounds(bounds, padding)
    },
    []
  )

  const requestCurrentPosition = useCallback(
    (options?: { showError?: boolean; fitBoundsAfter?: boolean }) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        if (options?.showError) {
          showAlert('อุปกรณ์นี้ไม่รองรับการระบุตำแหน่ง GPS')
        }
        return
      }

      setIsLocating(true)
      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (!isMountedRef.current) return
          const nextLoc: Location = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          }
          setLocation(nextLoc)
          if (mapRef.current) {
            if (options?.fitBoundsAfter) {
              fitSafezoneBounds(nextLoc, range2Ref.current)
            } else {
              mapRef.current.panTo({ lat: nextLoc.latitude, lng: nextLoc.longitude })
            }
          }
          setIsLocating(false)
        },
        () => {
          if (!isMountedRef.current) return
          setIsLocating(false)
          if (options?.showError) {
            showAlert('ไม่สามารถเข้าถึงตำแหน่งปัจจุบันได้ กรุณาเปิดสิทธิ์การเข้าถึงตำแหน่ง (GPS)')
          }
        },
        { enableHighAccuracy: true, timeout: 10000 }
      )
    },
    [fitSafezoneBounds, showAlert]
  )

  const onGetSafezone = useCallback(
    async (idSafezone: string | undefined, takecareData: any, userData: any) => {
      try {
        const hasValidId = Boolean(idSafezone && Number(idSafezone) > 0)
        const query = hasValidId
          ? `/api/setting/getSafezone?takecare_id=${takecareData.takecare_id}&users_id=${userData.users_id}&id=${idSafezone}`
          : `/api/setting/getSafezone?takecare_id=${takecareData.takecare_id}&users_id=${userData.users_id}`

        const resSafezone = await axios.get(query)
        const data = resSafezone.data?.data

        if (data) {
          const loadedR1 = clamp(Math.round(Number(data.safez_radiuslv1) || RECOMMENDED_RANGE1), MIN_RANGE1, MAX_RANGE1)
          const loadedR2 = clamp(
            Math.max(loadedR1 + 10, Math.round(Number(data.safez_radiuslv2) || RECOMMENDED_RANGE2)),
            MIN_RANGE2,
            MAX_RANGE2
          )

          syncRanges(loadedR1, loadedR2)
          setIdSafezoneStage(Number(data.safezone_id || idSafezone || 0))

          const nextLat = Number(data.safez_latitude)
          const nextLng = Number(data.safez_longitude)
          const hasValidCoords = Number.isFinite(nextLat) && Number.isFinite(nextLng) && !(nextLat === 0 && nextLng === 0)

          if (hasValidCoords) {
            const nextLoc: Location = { latitude: nextLat, longitude: nextLng }
            setLocation(nextLoc)
            if (mapRef.current) {
              fitSafezoneBounds(nextLoc, loadedR2)
            }
          } else {
            requestCurrentPosition({ showError: false, fitBoundsAfter: true })
          }
        } else {
          requestCurrentPosition({ showError: false, fitBoundsAfter: true })
        }
      } catch (error) {
        console.log('🚀 ~ error:', error)
        showAlert('ระบบไม่สามารถดึงข้อมูลการตั้งค่าเดิมได้')
      }
    },
    [fitSafezoneBounds, requestCurrentPosition, showAlert, syncRanges]
  )

  const onGetUserData = useCallback(
    async (auToken: string, idSafezone?: string) => {
      try {
        setAuthError(null)
        const responseUser = await axios.get(`/api/user/getUser/${auToken}`)
        if (responseUser.data?.data) {
          const encodedUsersId = encrypt(responseUser.data?.data.users_id.toString())
          const responseTakecareperson = await axios.get(`/api/user/getUserTakecareperson/${encodedUsersId}`)
          const data = responseTakecareperson.data?.data

          if (data) {
            setDataUser({ isLogin: true, userData: responseUser.data?.data, takecareData: data })
            onGetSafezone(idSafezone, data, responseUser.data?.data)
          } else {
            const msg = 'ไม่พบข้อมูลผู้ดูแล'
            setAuthError(msg)
            showAlert(msg)
          }
        } else {
          const msg = 'ไม่พบข้อมูลผู้ใช้งาน'
          setAuthError(msg)
          showAlert(msg)
        }
      } catch (error) {
        console.log('🚀 ~ error:', error)
        const msg = 'ระบบไม่สามารถดึงข้อมูลของท่านได้ กรุณาลองใหม่อีกครั้ง'
        setAuthError(msg)
        showAlert(msg)
        setDataUser({ isLogin: false, userData: null, takecareData: null })
      }
    },
    [onGetSafezone, showAlert]
  )

  useEffect(() => {
    if (!router.isReady) return

    const auToken = router.query.auToken as string | undefined
    const idSafezone = router.query.idsafezone as string | undefined

    if (auToken) {
      const fetchKey = `${auToken}:${idSafezone ?? ''}`
      if (fetchedKeyRef.current === fetchKey) return
      fetchedKeyRef.current = fetchKey
      onGetUserData(auToken, idSafezone)
      return
    }

    if (process.env.NODE_ENV === 'development') {
      if (fetchedKeyRef.current === 'dev-mock') return
      fetchedKeyRef.current = 'dev-mock'
      setAuthError(null)
      setDataUser({
        isLogin: true,
        userData: { users_id: 1, users_line_id: 'dev-mock' },
        takecareData: { takecare_id: 1 },
      })
      requestCurrentPosition({ showError: false, fitBoundsAfter: true })
      return
    }

    const msg = 'ไม่พบข้อมูลการเข้าสู่ระบบ (auToken)'
    setAuthError(msg)
    showAlert(msg)
  }, [router.isReady, router.query.auToken, router.query.idsafezone, onGetUserData, requestCurrentPosition, showAlert])

  const handleSave = async () => {
    if (!dataUser.takecareData || !dataUser.userData) {
      showAlert('ไม่พบข้อมูลผู้ใช้งาน')
      return
    }

    const parsed1 = parseInt(range1Text, 10)
    const parsed2 = parseInt(range2Text, 10)
    const [finalRange1, finalRange2] = resolveSmartRanges(
      Number.isNaN(parsed1) ? range1 : parsed1,
      Number.isNaN(parsed2) ? range2 : parsed2
    )
    syncRanges(finalRange1, finalRange2)

    try {
      setLoading(true)
      const data: SafezoneStage = {
        takecare_id: dataUser.takecareData.takecare_id,
        users_id: dataUser.userData.users_id,
        safez_latitude: location.latitude.toString(),
        safez_longitude: location.longitude.toString(),
        safez_radiuslv1: finalRange1,
        safez_radiuslv2: finalRange2,
      }
      if (idSafezoneStage > 0) {
        data.safezone_id = idSafezoneStage
      }

      const res = await axios.post(`/api/setting/saveSafezone`, data)
      if (res.data?.id) {
        const savedId = Number(res.data.id)
        setIdSafezoneStage(savedId)
        if (router.query.auToken) {
          fetchedKeyRef.current = `${router.query.auToken}:${savedId}`
          router.replace(`/setting?auToken=${router.query.auToken}&idsafezone=${savedId}`, undefined, {
            shallow: true,
          })
        }
      }
      showAlert('บันทึกข้อมูลสำเร็จ')
    } catch (error) {
      showAlert('ไม่สามารถบันทึกข้อมูลได้')
    }
    setLoading(false)
  }

  const onMapLoad = useCallback(
    (map: google.maps.Map) => {
      mapRef.current = map
      fitSafezoneBounds(locationRef.current, range2Ref.current)
    },
    [fitSafezoneBounds]
  )

  const onMapClick = (e: google.maps.MapMouseEvent) => {
    if (e.latLng) {
      setLocation({
        latitude: e.latLng.lat(),
        longitude: e.latLng.lng(),
      })
    }
  }

  const onMarkerDragEnd = (e: google.maps.MapMouseEvent) => {
    if (e.latLng) {
      setLocation({
        latitude: e.latLng.lat(),
        longitude: e.latLng.lng(),
      })
    }
  }

  const updateRange1 = (rawValue: number) => {
    const newL1 = clamp(Math.round(rawValue), MIN_RANGE1, MAX_RANGE1)
    let newL2 = range2
    if (newL1 >= newL2) {
      newL2 = Math.min(MAX_RANGE2, newL1 >= 950 ? newL1 + 10 : newL1 + 50)
    }
    syncRanges(newL1, newL2)
  }

  const updateRange2 = (rawValue: number) => {
    const newL2 = clamp(Math.round(rawValue), MIN_RANGE2, MAX_RANGE2)
    let newL1 = range1
    if (newL2 <= newL1) {
      newL1 = Math.max(MIN_RANGE1, newL2 - 10)
    }
    syncRanges(newL1, newL2)
  }

  const commitRange1Text = () => {
    const parsed = parseInt(range1Text, 10)
    if (Number.isNaN(parsed)) {
      setRange1Text(String(range1))
      return
    }
    updateRange1(parsed)
  }

  const commitRange2Text = () => {
    const parsed = parseInt(range2Text, 10)
    if (Number.isNaN(parsed)) {
      setRange2Text(String(range2))
      return
    }
    updateRange2(parsed)
  }

  const applyRecommended = () => {
    syncRanges(RECOMMENDED_RANGE1, RECOMMENDED_RANGE2)
  }

  const handleSheetDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 40 || info.velocity.y > 300) {
      setIsExpanded(false)
    } else if (info.offset.y < -40 || info.velocity.y < -300) {
      setIsExpanded(true)
    }
  }

  const handleRetryAuth = () => {
    const auToken = router.query.auToken as string | undefined
    const idSafezone = router.query.idsafezone as string | undefined
    if (auToken) {
      fetchedKeyRef.current = `${auToken}:${idSafezone ?? ''}`
      onGetUserData(auToken, idSafezone)
    } else {
      router.reload()
    }
  }

  const markerPosition = { lat: location.latitude, lng: location.longitude }

  return (
    <>
      {authError ? (
        <div className="min-h-[100dvh] w-full flex items-center justify-center bg-[#f4f7f6] p-6">
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-md border border-slate-200 p-6 text-center">
            <div className="text-3xl mb-3" aria-hidden="true">
              ⚠️
            </div>
            <h2 className="text-base font-semibold text-slate-800 mb-1.5">ไม่สามารถโหลดข้อมูลได้</h2>
            <p className="text-sm text-slate-500 mb-5">{authError}</p>
            <button
              type="button"
              onClick={handleRetryAuth}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1DB446] text-white font-semibold text-sm active:scale-95 transition"
            >
              ลองใหม่อีกครั้ง
            </button>
          </div>
        </div>
      ) : !isLoaded || !dataUser.isLogin ? (
        <div id="loader">
          <div className="spinner" />
        </div>
      ) : (
        <div className="h-[100dvh] w-full flex flex-col overflow-hidden bg-[#f4f7f6]">
          <style jsx global>{`
            @import url('https://fonts.googleapis.com/css2?family=Kanit:wght@300;400;500;600&display=swap');
            :root {
              --primary-color: #1DB446;
              --primary-dark: #159135;
              --bg-color: #f4f7f6;
              --text-main: #2c3e50;
              --text-light: #7f8c8d;
              --border-color: #e2e8f0;
            }
            * {
              box-sizing: border-box;
              font-family: 'Kanit', sans-serif;
              -webkit-tap-highlight-color: transparent;
            }
            html,
            body {
              margin: 0;
              padding: 0;
              height: 100%;
              overflow: hidden;
              background-color: var(--bg-color);
              color: var(--text-main);
            }
            .header {
              background: linear-gradient(135deg, var(--primary-color) 0%, var(--primary-dark) 100%);
              color: white;
              height: 52px;
              padding: 0 16px;
              font-size: 1.08rem;
              font-weight: 600;
              box-shadow: 0 2px 10px rgba(0, 0, 0, 0.08);
              display: flex;
              align-items: center;
              flex-shrink: 0;
              z-index: 30;
            }
            .header-icon {
              margin-right: 10px;
              font-size: 1.25rem;
            }
            .form-group {
              margin-bottom: 14px;
              background: #fafcfa;
              padding: 14px;
              border-radius: 14px;
              border: 1px solid #edf2f7;
            }
            .form-label {
              display: flex;
              justify-content: space-between;
              align-items: center;
              margin-bottom: 10px;
            }
            .value-badge {
              background: #e8f5e9;
              color: var(--primary-dark);
              padding: 4px 12px;
              border-radius: 20px;
              font-weight: 600;
              font-size: 0.92rem;
              transition: all 0.2s;
            }
            .btn-preset {
              background: #f1f5f9;
              border: 1px solid #cbd5e1;
              color: #334155;
              font-size: 0.8rem;
              font-weight: 500;
              border-radius: 8px;
              cursor: pointer;
              transition: all 0.2s;
            }
            .btn-preset:active {
              background: #e2e8f0;
              transform: scale(0.96);
            }
            .control-layout {
              display: flex;
              flex-direction: column;
              gap: 12px;
            }
            input[type='range'] {
              -webkit-appearance: none;
              width: 100%;
              height: 6px;
              background: #e2e8f0;
              border-radius: 4px;
              outline: none;
            }
            input[type='range']::-webkit-slider-thumb {
              -webkit-appearance: none;
              width: 26px;
              height: 26px;
              border-radius: 50%;
              background: white;
              border: 3px solid var(--primary-color);
              box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15);
              cursor: pointer;
              transition: border-color 0.2s;
            }
            .stepper-wrapper {
              display: flex;
              align-items: center;
              justify-content: space-between;
              background: white;
              border: 1px solid var(--border-color);
              border-radius: 12px;
              overflow: hidden;
            }
            .btn-step {
              min-width: 52px;
              height: 44px;
              background: #f8fafc;
              border: none;
              font-size: 1rem;
              font-weight: 600;
              color: var(--text-main);
              cursor: pointer;
              display: flex;
              align-items: center;
              justify-content: center;
            }
            .btn-step:active {
              background: #e2e8f0;
            }
            .form-control-number {
              flex: 1;
              min-width: 0;
              height: 44px;
              text-align: center;
              border: none;
              font-size: 1.1rem;
              font-weight: 600;
              color: var(--text-main);
              background: white;
              padding: 0 8px;
              outline: none;
            }
            .btn-submit {
              width: 100%;
              min-height: 48px;
              padding: 12px 16px;
              background: var(--primary-color);
              color: white;
              border: none;
              border-radius: 12px;
              font-size: 1.05rem;
              font-weight: 600;
              cursor: pointer;
              box-shadow: 0 4px 10px rgba(29, 180, 70, 0.22);
              display: flex;
              justify-content: center;
              align-items: center;
              gap: 8px;
              transition: transform 0.15s, opacity 0.15s;
            }
            .btn-submit:active:not(:disabled) {
              transform: scale(0.98);
            }
            .btn-submit:disabled {
              opacity: 0.7;
              cursor: not-allowed;
            }
            .theme-warning .value-badge {
              background: #fffbeb !important;
              color: #92400e !important;
            }
            .theme-warning input[type='range']::-webkit-slider-thumb {
              border-color: #d97706 !important;
            }
            .theme-danger .value-badge {
              background: #fff5f5 !important;
              color: #b91c1c !important;
            }
            .theme-danger input[type='range']::-webkit-slider-thumb {
              border-color: #e53e3e !important;
            }
            #loader {
              position: fixed;
              inset: 0;
              background: rgba(255, 255, 255, 0.92);
              display: flex;
              flex-direction: column;
              justify-content: center;
              align-items: center;
              z-index: 1000;
            }
            .spinner {
              border: 4px solid #f3f3f3;
              border-top: 4px solid var(--primary-color);
              border-radius: 50%;
              width: 48px;
              height: 48px;
              animation: spin 1s linear infinite;
            }
            @keyframes spin {
              0% {
                transform: rotate(0deg);
              }
              100% {
                transform: rotate(360deg);
              }
            }
          `}</style>

          {/* Compact Header */}
          <header className="header">
            <span className="header-icon" aria-hidden="true">
              ⚙️
            </span>
            <span>ตั้งค่าเขตปลอดภัย (Safezone)</span>
          </header>

          {/* Main Split Workspace */}
          <main className="relative flex-1 flex flex-col md:flex-row overflow-hidden">
            {/* Map Area (Full-bleed on mobile, Flex-1 on desktop) */}
            <div className="relative flex-1 w-full h-full">
              <GoogleMap
                mapContainerStyle={MAP_CONTAINER_STYLE}
                center={initialCenterRef.current}
                zoom={17}
                onLoad={onMapLoad}
                onClick={onMapClick}
                options={{
                  disableDefaultUI: true,
                  mapTypeControl: false,
                  streetViewControl: false,
                  fullscreenControl: false,
                  zoomControl: false,
                  gestureHandling: 'greedy',
                  clickableIcons: false,
                  mapTypeId,
                }}
              >
                <Circle
                  center={markerPosition}
                  radius={range1}
                  options={{
                    fillColor: '#F2BE22',
                    fillOpacity: 0.2,
                    strokeColor: '#F2BE22',
                    strokeWeight: 2,
                    clickable: false,
                  }}
                />
                <Circle
                  center={markerPosition}
                  radius={range2}
                  options={{
                    fillColor: '#F24C3D',
                    fillOpacity: 0.12,
                    strokeColor: '#F24C3D',
                    strokeWeight: 2,
                    clickable: false,
                  }}
                />
                <Marker
                  position={markerPosition}
                  draggable={true}
                  onDragEnd={onMarkerDragEnd}
                  icon={{
                    url: HOUSE_ICON_URL,
                    scaledSize: new window.google.maps.Size(40, 40),
                  }}
                />
              </GoogleMap>

              {/* Floating Top-Center Hint Pill */}
              <div className="pointer-events-none absolute top-3 left-3 right-16 md:right-auto md:left-1/2 md:-translate-x-1/2 z-10 flex justify-center">
                <div className="bg-white/90 backdrop-blur-sm text-slate-700 text-xs sm:text-sm font-medium px-3.5 py-1.5 rounded-full shadow-md border border-slate-200/80 text-center">
                  แตะแผนที่หรือลากหมุดเพื่อย้ายจุดศูนย์กลาง
                </div>
              </div>

              {/* Floating Top-Right Map Controls (44x44px) */}
              <div className="absolute top-3 right-3 z-10 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => setMapTypeId((prev) => (prev === 'roadmap' ? 'hybrid' : 'roadmap'))}
                  aria-label={mapTypeId === 'roadmap' ? 'สลับเป็นแผนที่ดาวเทียม' : 'สลับเป็นแผนที่ถนน'}
                  title={mapTypeId === 'roadmap' ? 'สลับเป็นแผนที่ดาวเทียม' : 'สลับเป็นแผนที่ถนน'}
                  className="w-[44px] h-[44px] bg-white rounded-full flex items-center justify-center shadow-[0_2px_10px_rgba(0,0,0,0.16)] active:scale-95 transition text-slate-700"
                >
                  {mapTypeId === 'roadmap' ? <Layers size={20} /> : <MapIcon size={20} />}
                </button>

                <button
                  type="button"
                  onClick={() => requestCurrentPosition({ showError: true, fitBoundsAfter: false })}
                  disabled={isLocating}
                  aria-label="ตำแหน่งปัจจุบันของฉัน"
                  title="ตำแหน่งปัจจุบันของฉัน"
                  className="w-[44px] h-[44px] bg-white rounded-full flex items-center justify-center shadow-[0_2px_10px_rgba(0,0,0,0.16)] active:scale-95 transition text-slate-700 disabled:opacity-60"
                >
                  {isLocating ? <Loader2 size={20} className="animate-spin text-[#1DB446]" /> : <LocateFixed size={20} />}
                </button>

                <button
                  type="button"
                  onClick={() => fitSafezoneBounds()}
                  aria-label="ซูมให้พอดีกับเขตปลอดภัย"
                  title="ซูมให้พอดีกับเขตปลอดภัย"
                  className="w-[44px] h-[44px] bg-white rounded-full flex items-center justify-center shadow-[0_2px_10px_rgba(0,0,0,0.16)] active:scale-95 transition text-slate-700"
                >
                  <Maximize2 size={19} />
                </button>
              </div>
            </div>

            {/* Desktop Right Side Panel (>= 768px) */}
            <aside className="hidden md:flex md:w-[400px] md:flex-col bg-white border-l border-slate-200 shadow-lg z-20">
              <div className="flex-1 overflow-y-auto p-5">
                <div className="mb-4 pb-3 border-b border-slate-100">
                  <div className="text-sm font-semibold text-slate-800">กำหนดรัศมีเขตปลอดภัย</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    ปรับระยะแจ้งเตือน 2 ชั้นแบบเรียลไทม์บนแผนที่
                  </div>
                </div>

                <RadiusControlsPanel
                  range1={range1}
                  range2={range2}
                  range1Text={range1Text}
                  range2Text={range2Text}
                  onRange1TextChange={setRange1Text}
                  onRange2TextChange={setRange2Text}
                  onCommitRange1Text={commitRange1Text}
                  onCommitRange2Text={commitRange2Text}
                  onUpdateRange1={updateRange1}
                  onUpdateRange2={updateRange2}
                  onApplyRecommended={applyRecommended}
                />
              </div>

              <div className="p-4 border-t border-slate-100 bg-white">
                <button type="button" className="btn-submit" onClick={handleSave} disabled={isLoading}>
                  {isLoading ? 'กำลังบันทึก...' : '✔ บันทึกการตั้งค่า'}
                </button>
              </div>
            </aside>

            {/* Mobile Draggable Bottom Sheet (< 768px) */}
            <motion.div
              layout
              drag="y"
              dragListener={false}
              dragControls={dragControls}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={0.18}
              onDragEnd={handleSheetDragEnd}
              className="md:hidden absolute bottom-0 left-0 right-0 z-20 bg-white rounded-t-[24px] shadow-[0_-8px_30px_rgba(0,0,0,0.16)] flex flex-col"
            >
              {/* Drag / Tap Handle Bar */}
              <div
                onPointerDown={(e) => dragControls.start(e)}
                onClick={() => setIsExpanded((prev) => !prev)}
                className="min-h-[44px] w-full flex items-center justify-center cursor-pointer touch-none"
                role="button"
                aria-label={isExpanded ? 'ย่อแผงตั้งค่ารัศมี' : 'ขยายแผงตั้งค่ารัศมี'}
              >
                <div className="w-11 h-1.5 bg-slate-300 rounded-full" />
              </div>

              <AnimatePresence mode="wait" initial={false}>
                {!isExpanded ? (
                  <motion.div
                    key="collapsed-sheet"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    transition={{ duration: 0.16 }}
                    className="px-4 pt-1 pb-[calc(1rem+env(safe-area-inset-bottom))]"
                  >
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-slate-700 flex-wrap">
                        <span className="inline-flex items-center gap-1 bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-full">
                          🟡 ชั้นที่ 1: {range1} ม.
                        </span>
                        <span className="inline-flex items-center gap-1 bg-red-50 text-red-700 border border-red-200 px-2.5 py-1 rounded-full">
                          🔴 ชั้นที่ 2: {range2} ม.
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setIsExpanded(true)}
                        className="min-h-[44px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-medium flex items-center gap-1 shrink-0 active:scale-95 transition"
                      >
                        <span>ปรับรัศมี</span>
                        <ChevronUp size={16} />
                      </button>
                    </div>

                    <button type="button" className="btn-submit" onClick={handleSave} disabled={isLoading}>
                      {isLoading ? 'กำลังบันทึก...' : '✔ บันทึกการตั้งค่า'}
                    </button>
                  </motion.div>
                ) : (
                  <motion.div
                    key="expanded-sheet"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 12 }}
                    transition={{ duration: 0.18 }}
                    className="flex flex-col max-h-[56dvh]"
                  >
                    <div className="px-4 pb-2 flex items-center justify-between border-b border-slate-100">
                      <span className="text-sm font-semibold text-slate-800">ปรับรัศมีเขตปลอดภัย</span>
                      <button
                        type="button"
                        onClick={() => setIsExpanded(false)}
                        className="min-h-[44px] px-3 rounded-xl bg-slate-100 text-slate-600 text-xs font-medium flex items-center gap-1 active:scale-95 transition"
                      >
                        <span>ย่อลง</span>
                        <ChevronDown size={16} />
                      </button>
                    </div>

                    <div className="flex-1 overflow-y-auto px-4 py-3">
                      <RadiusControlsPanel
                        range1={range1}
                        range2={range2}
                        range1Text={range1Text}
                        range2Text={range2Text}
                        onRange1TextChange={setRange1Text}
                        onRange2TextChange={setRange2Text}
                        onCommitRange1Text={commitRange1Text}
                        onCommitRange2Text={commitRange2Text}
                        onUpdateRange1={updateRange1}
                        onUpdateRange2={updateRange2}
                        onApplyRecommended={applyRecommended}
                      />
                    </div>

                    <div className="px-4 pt-2.5 pb-[calc(1rem+env(safe-area-inset-bottom))] bg-white border-t border-slate-100">
                      <button type="button" className="btn-submit" onClick={handleSave} disabled={isLoading}>
                        {isLoading ? 'กำลังบันทึก...' : '✔ บันทึกการตั้งค่า'}
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          </main>
        </div>
      )}

      <ModalAlert
        show={alert.show}
        message={alert.message}
        handleClose={() => setAlert({ show: false, message: '' })}
      />
    </>
  )
}

export default Setting
