'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  Camera,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  LocateFixed,
  LogIn,
  LogOut,
  MapPin,
  Search,
  Timer,
  Users,
  X,
} from 'lucide-react';
import { resolveActionError, useI18n } from '@/components/i18n-provider';
import { useToast } from '@/components/ui/toast';
import { Badge } from '@/components/ui/badge';
import { StatCard } from '@/components/ui/stat-card';
import { DateBlock } from '@/components/ui/date-block';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  Field,
  FormBanner,
  Input,
  PageHeader,
  Select,
  Textarea,
} from '@/components/ui/primitives';
import { checkInAction, checkOutAction } from '@/actions/attendance';
import {
  dateInTimeZone,
  distanceMetres,
  isWithinGeofence,
  normalizeTimeZone,
} from '@/lib/domain';
import { formatDate, formatDuration, formatTime } from '@/lib/format';
import type { Locale } from '@/lib/types';
import { cn } from '@/lib/utils';

export interface AttendanceStoreOption {
  id: string;
  name: string;
  latitude: number | null;
  longitude: number | null;
  geofenceRadius: number;
  timezone: string;
}

export interface TodayAttendance {
  id: string;
  storeId: string;
  storeName: string;
  timezone: string;
  checkInTime: string;
  checkOutTime: string | null;
  checkInPhotoUrl: string | null;
  checkOutPhotoUrl: string | null;
}

export interface AttendanceHistoryRow {
  id: string;
  workDate: string;
  storeId: string;
  storeName: string;
  employeeName: string;
  timezone: string;
  checkInTime: string;
  checkOutTime: string | null;
  workedMinutes: number | null;
  isLate: boolean;
  isEarlyLeave: boolean;
  notes: string | null;
  checkInPhotoUrl: string | null;
  checkOutPhotoUrl: string | null;
}

interface GeoPosition {
  lat: number;
  lng: number;
  accuracy: number;
}

function PhotoField({
  id,
  label,
  hint,
  photo,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  hint: string;
  photo: File | null;
  onChange: (file: File | null) => void;
  disabled: boolean;
}) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  return (
    <Field label={label} htmlFor={id} hint={hint}>
      {preview ? (
        <div className="flex items-center gap-3 rounded-[18px] border border-border bg-surface-2 p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={preview}
            alt={label}
            className="size-16 rounded-[14px] border border-border object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{photo?.name}</p>
            <button
              type="button"
              onClick={() => {
                onChange(null);
                if (inputRef.current) inputRef.current.value = '';
              }}
              disabled={disabled}
              className="mt-1 text-xs font-medium text-primary hover:underline"
            >
              {t('attendance.retakePhoto')}
            </button>
          </div>
        </div>
      ) : (
        <label
          htmlFor={id}
          className="flex cursor-pointer items-center justify-center gap-2 rounded-full border border-dashed border-border-strong bg-surface-2 px-4 py-3 text-sm font-medium transition hover:border-primary/50 hover:bg-primary-soft/30"
        >
          <Camera className="size-4 text-muted" aria-hidden />
          {t('attendance.takeSelfie')}
        </label>
      )}
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        disabled={disabled}
        onChange={(event) => onChange(event.target.files?.[0] ?? null)}
      />
    </Field>
  );
}

export function AttendanceView({
  stores,
  todayRecord,
  history,
  isAdmin,
  locale,
  initialFilter,
}: {
  stores: AttendanceStoreOption[];
  todayRecord: TodayAttendance | null;
  history: AttendanceHistoryRow[];
  isAdmin: boolean;
  locale: Locale;
  /** Manager-home deep links: today's active shifts or today's exceptions. */
  initialFilter?: 'working' | 'exceptions';
}) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();
  const [quickFilter, setQuickFilter] = useState<'working' | 'exceptions' | null>(
    initialFilter ?? null,
  );

  const [storeId, setStoreId] = useState(stores[0]?.id ?? '');
  const [position, setPosition] = useState<GeoPosition | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [permission, setPermission] = useState<'unknown' | 'prompt' | 'granted' | 'denied'>('unknown');
  const [notes, setNotes] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const [outPosition, setOutPosition] = useState<GeoPosition | null>(null);
  const [outPhoto, setOutPhoto] = useState<File | null>(null);
  const [outError, setOutError] = useState<string | null>(null);
  const [outPending, startOutTransition] = useTransition();

  const [filterStore, setFilterStore] = useState('all');
  const [search, setSearch] = useState('');

  const selectedStore = stores.find((s) => s.id === storeId) ?? null;
  const geofenceOn = Boolean(selectedStore && selectedStore.latitude !== null && selectedStore.longitude !== null);

  const distanceToStore =
    position && selectedStore && selectedStore.latitude !== null && selectedStore.longitude !== null
      ? distanceMetres(position.lat, position.lng, selectedStore.latitude, selectedStore.longitude)
      : null;
  const insideGeofence =
    distanceToStore !== null && selectedStore
      ? isWithinGeofence(distanceToStore, selectedStore.geofenceRadius)
      : null;

  // Read the browser's geolocation permission state when the Permissions API
  // is available so the UI can explain the current state before a request.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;
    if (!('permissions' in navigator)) return;
    let cancelled = false;
    let status: PermissionStatus | null = null;
    const sync = () => {
      if (cancelled || !status) return;
      setPermission(status.state === 'granted' || status.state === 'denied' ? status.state : 'prompt');
    };
    navigator.permissions
      .query({ name: 'geolocation' })
      .then((result) => {
        if (cancelled) return;
        status = result;
        sync();
        result.onchange = sync;
      })
      .catch(() => {
        /* Permissions API not available — state stays unknown */
      });
    return () => {
      cancelled = true;
      if (status) status.onchange = null;
    };
  }, []);

  const locate = (): Promise<GeoPosition | null> => {
    setGeoError(null);
    setPosition(null);
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      setGeoError(t('attendance.locationError'));
      return Promise.resolve(null);
    }
    setLocating(true);
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const next = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy),
          };
          setPosition(next);
          setPermission('granted');
          setLocating(false);
          resolve(next);
        },
        (err) => {
          setLocating(false);
          if (err.code === err.PERMISSION_DENIED) setPermission('denied');
          setGeoError(
            err.code === err.PERMISSION_DENIED
              ? t('attendance.locationDenied')
              : t('attendance.locationError'),
          );
          resolve(null);
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
      );
    });
  };

  const submitCheckIn = () => {
    setError(null);
    if (!selectedStore) {
      setError(t('attendance.noStore'));
      return;
    }
    startTransition(async () => {
      let current = position;
      if (!current) current = await locate();
      if (geofenceOn && !current) {
        setError(t('attendance.locationRequired'));
        return;
      }
      const formData = new FormData();
      formData.append('storeId', selectedStore.id);
      formData.append('latitude', current ? String(current.lat) : '');
      formData.append('longitude', current ? String(current.lng) : '');
      formData.append('notes', notes);
      if (photo) formData.append('photo', photo, photo.name);

      const result = await checkInAction(formData);
      if (!result.ok) {
        if (result.code === 'alreadyCheckedIn') setError(t('attendance.alreadyCheckedIn'));
        else if (result.code === 'outsideGeofence') setError(t('attendance.outsideGeofence'));
        else if (result.code === 'locationRequired') setError(t('attendance.locationRequired'));
        else setError(resolveActionError(t, result));
        return;
      }
      toast.push(t('attendance.checkInSuccess'), 'success');
      setNotes('');
      setPhoto(null);
      router.refresh();
    });
  };

  const submitCheckOut = () => {
    if (!todayRecord) return;
    setOutError(null);
    startOutTransition(async () => {
      let current = outPosition;
      if (!current) {
        current = await new Promise<GeoPosition | null>((resolve) => {
          if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
            resolve(null);
            return;
          }
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const next = {
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
                accuracy: Math.round(pos.coords.accuracy),
              };
              setOutPosition(next);
              resolve(next);
            },
            () => resolve(null),
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
          );
        });
      }
      const formData = new FormData();
      formData.append('attendanceId', todayRecord.id);
      formData.append('latitude', current ? String(current.lat) : '');
      formData.append('longitude', current ? String(current.lng) : '');
      if (outPhoto) formData.append('photo', outPhoto, outPhoto.name);

      const result = await checkOutAction(formData);
      if (!result.ok) {
        setOutError(resolveActionError(t, result));
        return;
      }
      toast.push(t('attendance.checkOutSuccess'), 'success');
      setOutPhoto(null);
      router.refresh();
    });
  };

  const storeFilters = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of history) map.set(row.storeId, row.storeName);
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [history]);

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((row) => {
      if (filterStore !== 'all' && row.storeId !== filterStore) return false;
      if (quickFilter) {
        const today = dateInTimeZone(normalizeTimeZone(row.timezone), new Date());
        if (row.workDate !== today) return false;
        if (quickFilter === 'working' && row.checkOutTime !== null) return false;
        if (quickFilter === 'exceptions' && !row.isLate && !row.isEarlyLeave) return false;
      }
      if (q && !`${row.employeeName} ${row.storeName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [history, filterStore, search, quickFilter]);

  const stats = useMemo(() => {
    const late = history.filter((r) => r.isLate).length;
    const early = history.filter((r) => r.isEarlyLeave).length;
    const withMinutes = history.filter((r) => typeof r.workedMinutes === 'number');
    const avg =
      withMinutes.length > 0
        ? withMinutes.reduce((sum, r) => sum + Number(r.workedMinutes ?? 0), 0) / withMinutes.length
        : null;
    return { late, early, avg };
  }, [history]);

  const checkedIn = Boolean(todayRecord);
  const checkedOut = Boolean(todayRecord?.checkOutTime);
  const hasFilters = search.trim().length > 0 || filterStore !== 'all' || quickFilter !== null;

  return (
    <div>
      <PageHeader title={t('attendance.title')} description={t('attendance.subtitle')} />

      {/* Today's shift panel */}
      {checkedOut && todayRecord ? (
        <Card className="mb-6 border-success/30">
          <CardContent className="flex flex-wrap items-center gap-4">
            <span className="flex size-11 items-center justify-center rounded-xl bg-success-soft text-success">
              <CheckCircle2 className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{t('attendance.shiftEnded')}</p>
              <p className="mt-0.5 text-sm text-muted">
                {todayRecord.storeName} ·{' '}
                {t('attendance.checkedInAt', {
                  time: formatTime(todayRecord.checkInTime, locale, todayRecord.timezone),
                })}{' '}
                ·{' '}
                {t('attendance.checkedOutAt', {
                  time: formatTime(todayRecord.checkOutTime, locale, todayRecord.timezone),
                })}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : checkedIn && todayRecord ? (
        <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="border-warning/30">
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <span className="size-2 animate-pulse rounded-full bg-warning" aria-hidden />
                  {t('attendance.onShift')}
                </CardTitle>
                <CardDescription>{todayRecord.storeName}</CardDescription>
              </div>
              <Badge tone="warning">{t('attendance.workingNow')}</Badge>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm">
                {t('attendance.checkedInAt', {
                  time: formatTime(todayRecord.checkInTime, locale, todayRecord.timezone),
                })}
              </p>
              <div className="flex flex-wrap gap-2">
                {todayRecord.checkInPhotoUrl && (
                  <a
                    href={todayRecord.checkInPhotoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 px-3 py-1.5 text-xs font-medium text-primary hover:border-primary/40"
                  >
                    <ImageIcon className="size-3.5" aria-hidden />
                    {t('attendance.viewSelfie')}
                  </a>
                )}
              </div>
              <p className="text-xs leading-relaxed text-muted">{t('attendance.checkOutHint')}</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>{t('attendance.checkOutTitle')}</CardTitle>
                <CardDescription>{t('attendance.checkOutHint')}</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {outError && <FormBanner variant="error">{outError}</FormBanner>}
              <PhotoField
                id="checkout-photo"
                label={t('attendance.selfie')}
                hint={t('attendance.selfieOptional')}
                photo={outPhoto}
                onChange={setOutPhoto}
                disabled={outPending}
              />
              <Button
                variant="danger"
                onClick={submitCheckOut}
                loading={outPending}
                disabled={outPending}
                className="w-full"
              >
                <LogOut className="size-4" aria-hidden />
                {outPending ? t('attendance.checkingOut') : t('attendance.checkOut')}
              </Button>
              <p className="text-xs leading-relaxed text-muted">{t('attendance.cameraNote')}</p>
              <p className="text-xs leading-relaxed text-muted">{t('attendance.checkOutLocationNote')}</p>
            </CardContent>
          </Card>
        </div>
      ) : stores.length === 0 ? (
        <FormBanner variant="warning" className="mb-6">
          {t('attendance.noStore')}
        </FormBanner>
      ) : (
        <Card className="mb-6">
          <CardHeader>
            <div>
              <CardTitle>{t('attendance.checkInTitle')}</CardTitle>
              <CardDescription>{t('attendance.notCheckedIn')}</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <div className="space-y-4">
                {error && <FormBanner variant="error">{error}</FormBanner>}

                <Field label={t('attendance.selectStore')} htmlFor="attendance-store" required>
                  <Select
                    id="attendance-store"
                    value={storeId}
                    onChange={(event) => setStoreId(event.target.value)}
                    disabled={pending}
                  >
                    {stores.map((store) => (
                      <option key={store.id} value={store.id}>
                        {store.name}
                      </option>
                    ))}
                  </Select>
                </Field>

                <div className="space-y-2.5 rounded-[20px] border border-border bg-surface-2 p-3.5">
                  <div className="flex items-start gap-1.5">
                    <MapPin className="mt-0.5 size-3.5 shrink-0 text-muted" aria-hidden />
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-xs font-semibold text-foreground">
                        {geofenceOn
                          ? t('attendance.geofenceRadius', {
                              radius: selectedStore?.geofenceRadius ?? 0,
                            })
                          : t('attendance.location')}
                      </p>
                      <p className="text-[11px] leading-relaxed text-muted">
                        {geofenceOn
                          ? t('attendance.httpsNote')
                          : t('attendance.geofenceOffHint')}
                      </p>
                    </div>
                  </div>

                  {permission !== 'unknown' && (
                    <p
                      className={cn(
                        'flex items-center gap-1.5 text-[11px] font-medium',
                        permission === 'granted'
                          ? 'text-success'
                          : permission === 'denied'
                            ? 'text-danger'
                            : 'text-muted',
                      )}
                      role="status"
                    >
                      <span
                        className={cn(
                          'size-1.5 shrink-0 rounded-full',
                          permission === 'granted'
                            ? 'bg-success'
                            : permission === 'denied'
                              ? 'bg-danger'
                              : 'bg-muted',
                        )}
                        aria-hidden
                      />
                      {permission === 'granted'
                        ? t('attendance.permissionGranted')
                        : permission === 'denied'
                          ? t('attendance.permissionDenied')
                          : t('attendance.permissionPrompt')}
                    </p>
                  )}

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void locate()}
                    loading={locating}
                    disabled={locating || pending}
                  >
                    <LocateFixed className="size-3.5" aria-hidden />
                    {locating ? t('attendance.gettingLocation') : t('attendance.captureLocation')}
                  </Button>

                  {position ? (
                    <div className="space-y-1">
                      <p className="text-xs text-success">
                        {position.lat.toFixed(5)}, {position.lng.toFixed(5)} ·{' '}
                        {t('attendance.gpsAccuracy', { accuracy: position.accuracy })}
                      </p>
                      {distanceToStore !== null && selectedStore ? (
                        <p
                          className={cn(
                            'text-xs leading-relaxed',
                            insideGeofence ? 'text-success' : 'text-danger',
                          )}
                        >
                          {insideGeofence
                            ? t('attendance.distanceInside', {
                                distance: Math.round(distanceToStore),
                              })
                            : t('attendance.distanceOutside', {
                                distance: Math.round(distanceToStore),
                                radius: selectedStore.geofenceRadius,
                              })}
                        </p>
                      ) : (
                        <p className="text-xs leading-relaxed text-muted">
                          {t('attendance.geofenceOffHint')}
                        </p>
                      )}
                    </div>
                  ) : geoError ? (
                    <p className="text-xs leading-relaxed text-danger" role="alert">
                      {geoError}
                    </p>
                  ) : (
                    <p className="text-xs leading-relaxed text-muted">
                      {locating ? t('attendance.gettingLocation') : t('attendance.locationIdle')}
                    </p>
                  )}
                </div>

                <Field label={t('attendance.notes')} htmlFor="attendance-notes">
                  <Textarea
                    id="attendance-notes"
                    rows={2}
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder={t('attendance.notesPlaceholder')}
                    disabled={pending}
                  />
                </Field>

                <Button onClick={submitCheckIn} loading={pending} disabled={pending} className="w-full">
                  <LogIn className="size-4" aria-hidden />
                  {pending ? t('attendance.checkingIn') : t('attendance.checkIn')}
                </Button>
              </div>

              <div className="space-y-4">
                <PhotoField
                  id="checkin-photo"
                  label={t('attendance.selfie')}
                  hint={t('attendance.selfieOptional')}
                  photo={photo}
                  onChange={setPhoto}
                  disabled={pending}
                />
                <p className="text-xs leading-relaxed text-muted">{t('attendance.geolocationNote')}</p>
                <p className="text-xs leading-relaxed text-muted">{t('attendance.cameraNote')}</p>
                <p className="text-xs leading-relaxed text-muted">{t('attendance.checkInHint')}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Admin summary */}
      {isAdmin && history.length > 0 && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label={t('attendance.presentDays')}
            value={history.length}
            icon={Users}
            tone="primary"
          />
          <StatCard
            label={t('attendance.lateArrivals')}
            value={stats.late}
            icon={Clock}
            tone={stats.late > 0 ? 'warning' : 'success'}
          />
          <StatCard
            label={t('attendance.earlyDepartures')}
            value={stats.early}
            icon={LogOut}
            tone={stats.early > 0 ? 'warning' : 'success'}
          />
          <StatCard
            label={t('attendance.averageHours')}
            value={stats.avg !== null ? formatDuration(stats.avg) : '—'}
            icon={Timer}
            tone="info"
          />
        </div>
      )}

      {/* History */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>{t('attendance.history')}</CardTitle>
            <CardDescription>{t('attendance.historyHint')}</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <EmptyState
              icon={<Clock className="size-5" aria-hidden />}
              title={t('attendance.noRecords')}
              description={t('attendance.historyHint')}
            />
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                {quickFilter && (
                  <button
                    type="button"
                    onClick={() => setQuickFilter(null)}
                    className="native-tap inline-flex h-11 items-center gap-1.5 rounded-full border border-primary/30 bg-primary-soft px-3.5 text-xs font-semibold text-primary transition hover:bg-primary hover:text-primary-foreground"
                  >
                    {quickFilter === 'working'
                      ? t('dashboard.workingNow')
                      : t('dashboard.attendanceExceptions')}
                    <X className="size-3.5" aria-hidden />
                  </button>
                )}
                <div className="relative min-w-48 flex-1 sm:max-w-xs">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted"
                    aria-hidden
                  />
                  <Input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={t('common.search')}
                    aria-label={t('common.search')}
                    className="pl-9"
                  />
                </div>
                {storeFilters.length > 1 && (
                  <Select
                    value={filterStore}
                    onChange={(event) => setFilterStore(event.target.value)}
                    aria-label={t('common.store')}
                    className="w-auto min-w-36"
                  >
                    <option value="all">{t('dashboard.allStores')}</option>
                    {storeFilters.map((store) => (
                      <option key={store.id} value={store.id}>
                        {store.name}
                      </option>
                    ))}
                  </Select>
                )}
                {hasFilters && (
                  <Button
                    type="button"
                    size="md"
                    variant="ghost"
                    onClick={() => {
                      setSearch('');
                      setFilterStore('all');
                      setQuickFilter(null);
                    }}
                    className="ml-auto"
                  >
                    <X className="size-4" aria-hidden />
                    {t('common.reset')}
                  </Button>
                )}
              </div>

              {filteredHistory.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted">
                  {quickFilter === 'working'
                    ? t('dashboard.noWorkingNow')
                    : quickFilter === 'exceptions'
                      ? t('dashboard.noAttendanceExceptions')
                      : t('common.noData')}
                </p>
              ) : (
                <>
                  {/* Mobile: history cards (no horizontal scroll) */}
                  <ul className="grid grid-cols-1 gap-3 md:hidden">
                    {filteredHistory.map((row) => (
                      <li
                        key={row.id}
                        className="rounded-[22px] border border-border bg-surface-2 p-3.5"
                      >
                        <div className="flex items-start gap-3">
                          <DateBlock
                            value={`${row.workDate}T12:00:00Z`}
                            locale={locale}
                            timeZone={row.timezone}
                            tone={row.isLate || row.isEarlyLeave ? 'danger' : 'primary'}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold">
                              {formatDate(`${row.workDate}T12:00:00Z`, locale, row.timezone)}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-muted">
                              {row.employeeName} · {row.storeName}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-wrap justify-end gap-1">
                            {row.isLate && <Badge tone="warning">{t('attendance.late')}</Badge>}
                            {row.isEarlyLeave && (
                              <Badge tone="warning">{t('attendance.earlyLeave')}</Badge>
                            )}
                            {!row.isLate && !row.isEarlyLeave && (
                              <Badge tone="success">{t('attendance.onTime')}</Badge>
                            )}
                          </div>
                        </div>
                        <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                          <div className="min-w-0 rounded-[16px] bg-surface p-2.5">
                            <dt className="text-[10px] tracking-wide text-muted uppercase">
                              {t('attendance.checkIn')}
                            </dt>
                            <dd className="mt-0.5 font-semibold">
                              {formatTime(row.checkInTime, locale, row.timezone)}
                            </dd>
                          </div>
                          <div className="min-w-0 rounded-[16px] bg-surface p-2.5">
                            <dt className="text-[10px] tracking-wide text-muted uppercase">
                              {t('attendance.checkOut')}
                            </dt>
                            <dd className="mt-0.5 font-semibold">
                              {row.checkOutTime
                                ? formatTime(row.checkOutTime, locale, row.timezone)
                                : t('attendance.notCheckedOut')}
                            </dd>
                          </div>
                          <div className="min-w-0 rounded-[16px] bg-surface p-2.5">
                            <dt className="text-[10px] tracking-wide text-muted uppercase">
                              {t('attendance.worked')}
                            </dt>
                            <dd className="mt-0.5 font-semibold">
                              {row.workedMinutes !== null
                                ? formatDuration(row.workedMinutes)
                                : '—'}
                            </dd>
                          </div>
                        </dl>
                        {(row.checkInPhotoUrl || row.checkOutPhotoUrl) && (
                          <div className="mt-2.5 flex flex-wrap gap-2">
                            {row.checkInPhotoUrl && (
                              <a
                                href={row.checkInPhotoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium text-primary"
                              >
                                <ImageIcon className="size-3.5" aria-hidden />
                                {t('attendance.checkIn')}
                              </a>
                            )}
                            {row.checkOutPhotoUrl && (
                              <a
                                href={row.checkOutPhotoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-1 text-xs font-medium text-primary"
                              >
                                <ImageIcon className="size-3.5" aria-hidden />
                                {t('attendance.checkOut')}
                              </a>
                            )}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>

                  {/* Desktop: table */}
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full min-w-[640px] text-sm">
                  <thead className="text-left text-xs text-muted">
                    <tr>
                      <th className="pb-2 pr-3 font-medium">{t('attendance.date')}</th>
                      {isAdmin && <th className="pb-2 pr-3 font-medium">{t('attendance.employee')}</th>}
                      <th className="pb-2 pr-3 font-medium">{t('common.store')}</th>
                      <th className="pb-2 pr-3 font-medium">{t('attendance.checkIn')}</th>
                      <th className="pb-2 pr-3 font-medium">{t('attendance.checkOut')}</th>
                      <th className="pb-2 pr-3 font-medium">{t('attendance.worked')}</th>
                      <th className="pb-2 font-medium">{t('attendance.selfieLabel')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredHistory.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          {formatDate(`${row.workDate}T12:00:00Z`, locale, row.timezone)}
                        </td>
                        {isAdmin && (
                          <td className="py-2.5 pr-3 font-medium whitespace-nowrap">
                            {row.employeeName}
                          </td>
                        )}
                        <td className="py-2.5 pr-3 text-xs whitespace-nowrap text-muted">{row.storeName}</td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          {formatTime(row.checkInTime, locale, row.timezone)}
                          {row.isLate && (
                            <Badge tone="warning" className="ml-1.5">
                              {t('attendance.late')}
                            </Badge>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          {row.checkOutTime
                            ? formatTime(row.checkOutTime, locale, row.timezone)
                            : t('attendance.notCheckedOut')}
                          {row.isEarlyLeave && (
                            <Badge tone="warning" className="ml-1.5">
                              {t('attendance.earlyLeave')}
                            </Badge>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-xs whitespace-nowrap">
                          {row.workedMinutes !== null ? formatDuration(row.workedMinutes) : '—'}
                        </td>
                        <td className="py-2.5">
                          <div className="flex flex-wrap gap-1.5">
                            {row.checkInPhotoUrl ? (
                              <a
                                href={row.checkInPhotoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-primary hover:bg-primary-soft"
                              >
                                <ImageIcon className="size-3.5" aria-hidden />
                                {t('attendance.checkIn')}
                              </a>
                            ) : null}
                            {row.checkOutPhotoUrl ? (
                              <a
                                href={row.checkOutPhotoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-primary hover:bg-primary-soft"
                              >
                                <ImageIcon className="size-3.5" aria-hidden />
                                {t('attendance.checkOut')}
                              </a>
                            ) : null}
                            {!row.checkInPhotoUrl && !row.checkOutPhotoUrl && (
                              <span className="text-xs text-muted">—</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                    </table>
                  </div>
                </>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
