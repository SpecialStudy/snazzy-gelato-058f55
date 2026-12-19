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
  RefreshCw,
  Search,
  Timer,
  Users,
} from 'lucide-react';
import { resolveActionError, useI18n } from '@/components/i18n-provider';
import { useToast } from '@/components/ui/toast';
import { Badge } from '@/components/ui/badge';
import { StatCard } from '@/components/ui/stat-card';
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
import { formatDate, formatDuration, formatTime } from '@/lib/format';
import type { Locale } from '@/lib/types';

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
        <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-2 p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={preview}
            alt={label}
            className="size-16 rounded-lg border border-border object-cover"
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
          className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-border-strong bg-surface-2 px-4 py-3 text-sm font-medium transition hover:border-primary/50 hover:bg-primary-soft/30"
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
        capture="user"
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
}: {
  stores: AttendanceStoreOption[];
  todayRecord: TodayAttendance | null;
  history: AttendanceHistoryRow[];
  isAdmin: boolean;
  locale: Locale;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const router = useRouter();

  const [storeId, setStoreId] = useState(stores[0]?.id ?? '');
  const [position, setPosition] = useState<GeoPosition | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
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

  const locate = (): Promise<GeoPosition | null> => {
    setGeoError(null);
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
          setLocating(false);
          resolve(next);
        },
        (err) => {
          setLocating(false);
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
      if (q && !`${row.employeeName} ${row.storeName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [history, filterStore, search]);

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
        <div className="mb-6 grid gap-4 lg:grid-cols-2">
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
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs font-medium text-primary hover:border-primary/40"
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
                <CardDescription>{t('attendance.checkInHint')}</CardDescription>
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
            <div className="grid gap-5 lg:grid-cols-2">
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

                <div className="space-y-2 rounded-xl border border-border bg-surface-2 p-3.5">
                  <p className="flex items-center gap-1.5 text-xs text-muted">
                    <MapPin className="size-3.5 shrink-0" aria-hidden />
                    {geofenceOn
                      ? t('attendance.geofenceRadius', { radius: selectedStore?.geofenceRadius ?? 0 })
                      : t('attendance.locationHint')}
                  </p>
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
                    <p className="text-xs text-success">
                      {position.lat.toFixed(5)}, {position.lng.toFixed(5)} ·{' '}
                      {t('attendance.gpsAccuracy', { accuracy: position.accuracy })}
                    </p>
                  ) : geoError ? (
                    <p className="text-xs text-danger" role="alert">
                      {geoError}
                    </p>
                  ) : (
                    <p className="text-xs text-muted">{t('attendance.locationHint')}</p>
                  )}
                  {geofenceOn && (
                    <p className="text-xs text-muted">{t('attendance.httpsNote')}</p>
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
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => router.refresh()}
                  className="ml-auto"
                >
                  <RefreshCw className="size-3.5" aria-hidden />
                  {t('common.reset')}
                </Button>
              </div>

              <div className="overflow-x-auto">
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
                                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-primary hover:bg-primary-soft"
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
                                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-primary hover:bg-primary-soft"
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
                {filteredHistory.length === 0 && (
                  <p className="py-8 text-center text-sm text-muted">{t('common.noData')}</p>
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
