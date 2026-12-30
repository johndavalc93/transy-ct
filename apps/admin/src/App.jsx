import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createClient } from '@supabase/supabase-js';
import {
  ShieldCheck,
  DollarSign,
  Car,
  Clock,
  CheckCircle2,
  XCircle,
  Trash2,
  RefreshCw,
  LogOut,
  MapPin,
  Navigation,
  CreditCard,
  Banknote,
  Users,
  Wifi,
  WifiOff,
  LocateFixed
} from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png'
});

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseAnonKey);

const ADMIN_PIN = '2026';
const DEFAULT_MAP_CENTER = [41.3839, -72.9026];
const ONLINE_STALE_MINUTES = 3;

const isDriverTrulyOnline = (driver, activeDriverIdsSet) => {
  if (activeDriverIdsSet?.has(driver?.id)) return true;
  if (!driver?.is_online) return false;
  if (!driver?.last_seen) return false;
  const lastSeenMs = new Date(driver.last_seen).getTime();
  if (Number.isNaN(lastSeenMs)) return false;
  return Date.now() - lastSeenMs <= ONLINE_STALE_MINUTES * 60 * 1000;
};

const formatLastSeen = (isoDate) => {
  if (!isoDate) return 'Sin señal';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000));
  if (diffSec < 60) return `Hace ${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Hace ${diffMin} min`;
  return `Hace ${Math.floor(diffMin / 60)}h`;
};

export default function App() {
  const [authenticated, setAuthenticated] = useState(
    () =>
      localStorage.getItem('vayko_admin_auth') === 'true' ||
      localStorage.getItem('transy_admin_auth') === 'true'
  );
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);

  const [rides, setRides] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [driverListTab, setDriverListTab] = useState('online'); // 'online' | 'offline'
  const [selectedDriverId, setSelectedDriverId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dbError, setDbError] = useState(null);
  const [filter, setFilter] = useState('all');

  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const markersByDriverIdRef = useRef(new Map());

  const handleLogin = (e) => {
    e.preventDefault();
    if (pinInput === ADMIN_PIN) {
      setAuthenticated(true);
      localStorage.setItem('vayko_admin_auth', 'true');
      setPinError(false);
    } else {
      setPinError(true);
    }
  };

  const handleLogout = () => {
    setAuthenticated(false);
    localStorage.removeItem('vayko_admin_auth');
    localStorage.removeItem('transy_admin_auth');
    setPinInput('');
    setSelectedDriverId(null);
  };

  const fetchAllData = async () => {
    setLoading(true);
    const [ridesRes, driversRes] = await Promise.all([
      supabase.from('rides').select('*').order('created_at', { ascending: false }),
      supabase.from('drivers').select('*').order('full_name', { ascending: true })
    ]);

    if (ridesRes.error) {
      setDbError(ridesRes.error.message);
    } else if (driversRes.error) {
      setDbError(driversRes.error.message);
    } else {
      setDbError(null);
      setRides(ridesRes.data || []);
      setDrivers(driversRes.data || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (!authenticated) return;
    fetchAllData();

    const ridesChannel = supabase
      .channel('rides-realtime-admin')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rides' },
        () => fetchAllData()
      )
      .subscribe();

    const driversChannel = supabase
      .channel('drivers-realtime-admin')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'drivers' },
        () => fetchAllData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ridesChannel);
      supabase.removeChannel(driversChannel);
    };
  }, [authenticated]);

  const updateRideStatus = async (id, status) => {
    const payload = status === 'completed' ? { status, payment_status: 'paid' } : { status };
    await supabase.from('rides').update(payload).eq('id', id);
    fetchAllData();
  };

  const togglePaidStatus = async (ride) => {
    const nextStatus = ride.payment_status === 'paid' ? 'unpaid' : 'paid';
    await supabase.from('rides').update({ payment_status: nextStatus }).eq('id', ride.id);
    fetchAllData();
  };

  const deleteRide = async (id) => {
    await supabase.from('rides').delete().eq('id', id);
    fetchAllData();
  };

  const getAmount = (r) =>
    Number(r.price ?? r.fare ?? r.estimated_price ?? r.total_price ?? 0) || 0;

  // Última ubicación conocida por conductor tomando `drivers` primero y `rides` como respaldo
  const latestCoordsFromRides = useMemo(() => {
    const map = new Map();
    for (const r of rides) {
      if (!r.driver_id) continue;
      if (map.has(r.driver_id)) continue;
      const lat = Number(r.driver_lat);
      const lng = Number(r.driver_lng);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        map.set(r.driver_id, [lat, lng]);
      }
    }
    return map;
  }, [rides]);

  const activeDriverIdsFromRides = useMemo(() => {
    const set = new Set();
    for (const r of rides) {
      if (
        r.driver_id &&
        ['accepted', 'arrived', 'in_progress', 'ongoing'].includes(r.status)
      ) {
        set.add(r.driver_id);
      }
    }
    return set;
  }, [rides]);

  const getDriverCoords = (driver) => {
    const dLat = Number(driver?.current_lat ?? driver?.lat);
    const dLng = Number(driver?.current_lng ?? driver?.lng);
    if (Number.isFinite(dLat) && Number.isFinite(dLng)) {
      return [dLat, dLng];
    }
    return latestCoordsFromRides.get(driver?.id) || null;
  };

  const isDriverOnline = (driver) => isDriverTrulyOnline(driver, activeDriverIdsFromRides);

  const onlineDrivers = useMemo(
    () => drivers.filter((d) => isDriverOnline(d)),
    [drivers, activeDriverIdsFromRides]
  );

  const offlineDrivers = useMemo(
    () => drivers.filter((d) => !isDriverOnline(d)),
    [drivers, activeDriverIdsFromRides]
  );

  const displayedDrivers = driverListTab === 'online' ? onlineDrivers : offlineDrivers;

  // Inicializar mapa Leaflet
  useEffect(() => {
    if (!authenticated || !mapContainerRef.current) return;
    if (mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      zoomControl: true,
      attributionControl: false
    }).setView(DEFAULT_MAP_CENTER, 11);

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 16 }
    ).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
      markersByDriverIdRef.current.clear();
    };
  }, [authenticated]);

  // Dibujar / actualizar marcadores de conductores en el mapa
  useEffect(() => {
    if (!authenticated || !mapInstanceRef.current || !markersLayerRef.current) return;

    markersLayerRef.current.clearLayers();
    markersByDriverIdRef.current.clear();

    const boundsPoints = [];

    drivers.forEach((driver) => {
      const coords = getDriverCoords(driver);
      if (!coords) return;

      const online = isDriverOnline(driver);
      const isSelected = driver.id === selectedDriverId;

      const markerIcon = L.divIcon({
        className: '',
        html: `<div style="
          width:${isSelected ? 20 : 14}px;
          height:${isSelected ? 20 : 14}px;
          border-radius:9999px;
          background:${online ? '#10b981' : '#64748b'};
          border:${isSelected ? '3px solid #fbbf24' : '2px solid #ffffff'};
          box-shadow:0 0 ${isSelected ? '14px rgba(251,191,36,0.9)' : '6px rgba(0,0,0,0.6)'};
        "></div>`,
        iconSize: [isSelected ? 20 : 14, isSelected ? 20 : 14],
        iconAnchor: [isSelected ? 10 : 7, isSelected ? 10 : 7]
      });

      const marker = L.marker(coords, { icon: markerIcon })
        .bindPopup(
          `<div style="font-size:12px;line-height:1.4;">
            <strong>${driver.full_name || 'Conductor'}</strong><br/>
            <span>${driver.vehicle || 'Vehículo'} • ${driver.plate || '-'}</span><br/>
            <span style="color:${online ? '#059669' : '#64748b'};font-weight:700;">
              ${online ? '● Conectado' : '○ Desconectado'}
            </span><br/>
            <span style="color:#94a3b8;font-size:11px;">${formatLastSeen(driver.last_seen)}</span>
          </div>`
        )
        .on('click', () => setSelectedDriverId(driver.id))
        .addTo(markersLayerRef.current);

      markersByDriverIdRef.current.set(driver.id, marker);
      boundsPoints.push(coords);
    });

    if (selectedDriverId) {
      const selMarker = markersByDriverIdRef.current.get(selectedDriverId);
      if (selMarker) selMarker.openPopup();
    } else if (boundsPoints.length > 0) {
      mapInstanceRef.current.fitBounds(L.latLngBounds(boundsPoints), {
        padding: [40, 40],
        maxZoom: 14
      });
    }
  }, [authenticated, drivers, rides, selectedDriverId]);

  const handleSelectDriver = (driver) => {
    setSelectedDriverId(driver.id);
    const coords = getDriverCoords(driver);
    if (coords && mapInstanceRef.current) {
      mapInstanceRef.current.flyTo(coords, 16, {
        animate: true,
        duration: 0.75
      });
      const marker = markersByDriverIdRef.current.get(driver.id);
      if (marker) marker.openPopup();
    }
  };

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 font-bold">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-wide text-white">VAYKO ADMIN</h1>
              <p className="text-xs text-slate-400">Control operativo y métricas</p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-2">
              PIN de Administrador
            </label>
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Ingresa el PIN"
              className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-4 py-3 text-white outline-none"
            />
            {pinError && (
              <p className="text-xs text-rose-400 mt-2">PIN incorrecto. Intenta nuevamente.</p>
            )}
          </div>

          <button
            type="submit"
            className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-3 rounded-xl transition"
          >
            Entrar al Panel
          </button>
        </form>
      </div>
    );
  }

  const completedRides = rides.filter((r) => r.status === 'completed');
  const activeRides = rides.filter((r) =>
    ['pending', 'requested', 'accepted', 'in_progress', 'arrived', 'ongoing'].includes(r.status)
  );
  const stripePaidRides = rides.filter(
    (r) => r.payment_method === 'stripe' && r.payment_status === 'paid' && r.status !== 'cancelled'
  );
  const totalRevenue = completedRides.reduce((sum, r) => sum + getAmount(r), 0);
  const stripeRevenue = stripePaidRides.reduce((sum, r) => sum + getAmount(r), 0);

  const filteredRides = rides.filter((r) => {
    if (filter === 'active') {
      return ['pending', 'requested', 'accepted', 'in_progress', 'arrived', 'ongoing'].includes(r.status);
    }
    if (filter === 'stripe') {
      return r.payment_method === 'stripe' && r.payment_status === 'paid';
    }
    if (filter === 'completed') return r.status === 'completed';
    if (filter === 'cancelled') return r.status === 'cancelled';
    return true;
  });

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 font-black flex items-center justify-center">
              VA
            </div>
            <div>
              <h1 className="font-bold text-white tracking-wide">VAYKO ADMIN</h1>
              <p className="text-xs text-emerald-400">● Conectado a Vayko-prod (rides & drivers)</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={fetchAllData}
              className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
              title="Actualizar"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={handleLogout}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-rose-950 text-slate-300 hover:text-rose-300 text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <LogOut className="w-4 h-4" />
              Salir
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {dbError && (
          <div className="bg-rose-950/50 border border-rose-500/40 text-rose-300 text-xs p-4 rounded-2xl">
            Error de Supabase: {dbError}
          </div>
        )}

        {/* Métricas de ingresos y viajes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
            <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
              <span>INGRESOS COMPLETADOS</span>
              <DollarSign className="w-4 h-4 text-emerald-400" />
            </div>
            <p className="text-2xl font-extrabold text-white">${totalRevenue.toFixed(2)}</p>
          </div>

          <div className="bg-slate-900 border border-emerald-500/30 rounded-2xl p-5">
            <div className="flex items-center justify-between text-emerald-300 text-xs mb-2">
              <span>COBRADO CON STRIPE</span>
              <CreditCard className="w-4 h-4 text-emerald-400" />
            </div>
            <p className="text-2xl font-extrabold text-emerald-400">${stripeRevenue.toFixed(2)}</p>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
            <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
              <span>VIAJES COMPLETADOS</span>
              <Car className="w-4 h-4 text-sky-400" />
            </div>
            <p className="text-2xl font-extrabold text-white">{completedRides.length}</p>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
            <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
              <span>SOLICITUDES ACTIVAS</span>
              <Clock className="w-4 h-4 text-amber-400" />
            </div>
            <p className="text-2xl font-extrabold text-white">{activeRides.length}</p>
          </div>
        </div>

        {/* Estado de conductores: contadores clicables + mapa + tabla */}
        <section className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => setDriverListTab('online')}
              className={`text-left bg-slate-900 rounded-2xl p-4 flex items-center justify-between transition border ${
                driverListTab === 'online'
                  ? 'border-emerald-400 ring-2 ring-emerald-500/20'
                  : 'border-emerald-500/30 hover:border-emerald-400/60'
              }`}
            >
              <div>
                <p className="text-xs text-emerald-300 font-semibold">CONDUCTORES CONECTADOS</p>
                <p className="text-3xl font-black text-emerald-400 mt-1">{onlineDrivers.length}</p>
                <p className="text-[11px] text-emerald-400/80 mt-1">Clic para ver tabla</p>
              </div>
              <Wifi className="w-6 h-6 text-emerald-400" />
            </button>

            <button
              type="button"
              onClick={() => setDriverListTab('offline')}
              className={`text-left bg-slate-900 rounded-2xl p-4 flex items-center justify-between transition border ${
                driverListTab === 'offline'
                  ? 'border-amber-400 ring-2 ring-amber-500/20'
                  : 'border-slate-800 hover:border-slate-700'
              }`}
            >
              <div>
                <p className="text-xs text-slate-400 font-semibold">CONDUCTORES DESCONECTADOS</p>
                <p className="text-3xl font-black text-slate-300 mt-1">{offlineDrivers.length}</p>
                <p className="text-[11px] text-slate-400 mt-1">Clic para ver tabla</p>
              </div>
              <WifiOff className="w-6 h-6 text-slate-500" />
            </button>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400 font-semibold">TOTAL REGISTRADOS</p>
                <p className="text-3xl font-black text-white mt-1">{drivers.length}</p>
              </div>
              <Users className="w-6 h-6 text-sky-400" />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Mapa en vivo */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-emerald-400" />
                  Mapa de Conductores
                </span>
                {selectedDriverId && (
                  <button
                    type="button"
                    onClick={() => setSelectedDriverId(null)}
                    className="text-[11px] font-semibold text-amber-400 hover:underline"
                  >
                    Ver todos
                  </button>
                )}
              </div>
              <div ref={mapContainerRef} className="w-full h-72 lg:h-80 bg-slate-950 z-0" />
            </div>

            {/* Tabla de conductores (Conectados / Desconectados) */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex flex-col">
              <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setDriverListTab('online')}
                    className={`px-3 py-1 rounded-lg transition ${
                      driverListTab === 'online'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Conectados ({onlineDrivers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDriverListTab('offline')}
                    className={`px-3 py-1 rounded-lg transition ${
                      driverListTab === 'offline'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Desconectados ({offlineDrivers.length})
                  </button>
                </div>
                <span className="text-[11px] text-slate-400 hidden sm:inline">
                  Clic para ubicar en mapa
                </span>
              </div>

              <div className="overflow-x-auto overflow-y-auto max-h-80 flex-1">
                {displayedDrivers.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    {driverListTab === 'online'
                      ? 'No hay conductores conectados en este momento.'
                      : 'No hay conductores desconectados en este momento.'}
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-950/70 text-slate-400 uppercase text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3">Conductor</th>
                        <th className="py-2.5 px-3">Vehículo</th>
                        <th className="py-2.5 px-3">Placa</th>
                        <th className="py-2.5 px-3 text-right">Señal / Ubicación</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayedDrivers.map((driver) => {
                        const isSelected = driver.id === selectedDriverId;
                        const online = isDriverOnline(driver);
                        const coords = getDriverCoords(driver);
                        return (
                          <tr
                            key={driver.id}
                            onClick={() => handleSelectDriver(driver)}
                            className={`cursor-pointer border-b border-slate-800/80 transition ${
                              isSelected
                                ? 'bg-emerald-500/15 text-white'
                                : 'hover:bg-slate-800/60 text-slate-300'
                            }`}
                          >
                            <td className="py-2.5 px-3 font-semibold flex items-center gap-2">
                              <span
                                className={`w-2 h-2 rounded-full shrink-0 ${
                                  online ? 'bg-emerald-400' : 'bg-slate-500'
                                }`}
                              />
                              <span className="truncate">{driver.full_name || 'Conductor'}</span>
                            </td>
                            <td className="py-2.5 px-3">{driver.vehicle || '-'}</td>
                            <td className="py-2.5 px-3 uppercase text-amber-300 font-bold">
                              {driver.plate || '-'}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              <div className="text-[11px] text-slate-400">
                                {formatLastSeen(driver.last_seen)}
                              </div>
                              {coords ? (
                                <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                                  <LocateFixed className="w-3.5 h-3.5" />
                                  {coords[0].toFixed(3)}, {coords[1].toFixed(3)}
                                </span>
                              ) : (
                                <span className="text-slate-500">Sin GPS</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Filtros de viajes */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all', label: `Todos (${rides.length})` },
            { id: 'active', label: `Activos (${activeRides.length})` },
            { id: 'stripe', label: `Pagados Stripe (${stripePaidRides.length})` },
            { id: 'completed', label: `Completados (${completedRides.length})` },
            { id: 'cancelled', label: 'Cancelados' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition ${
                filter === tab.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Lista de viajes */}
        <div className="space-y-3">
          {filteredRides.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-slate-400 text-sm">
              No hay viajes en esta categoría.
            </div>
          ) : (
            filteredRides.map((ride) => {
              const amount = getAmount(ride).toFixed(2);
              const isStripePaid = ride.payment_method === 'stripe' && ride.payment_status === 'paid';
              const isPaid = ride.payment_status === 'paid';

              return (
                <div
                  key={ride.id}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-white">
                        {ride.passenger_name || ride.customer_name || ride.rider_name || 'Pasajero Vayko'}
                      </span>
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 uppercase">
                        {ride.status || 'pending'}
                      </span>

                      {isStripePaid ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                          <CreditCard className="w-3 h-3" />
                          Pagado con Stripe
                        </span>
                      ) : isPaid ? (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/40">
                          <Banknote className="w-3 h-3" />
                          Cobrado en efectivo / Zelle
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                          <Banknote className="w-3 h-3" />
                          Cobrar en efectivo / Zelle
                        </span>
                      )}

                      {(ride.service_type || ride.tier || ride.vehicle_type) && (
                        <span className="text-xs text-sky-400 font-semibold">
                          {ride.service_type || ride.tier || ride.vehicle_type}
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-slate-400 space-y-1">
                      <p className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>{ride.pickup_address || ride.origin || ride.pickup || 'Origen GPS'}</span>
                      </p>
                      <p className="flex items-center gap-1.5">
                        <Navigation className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        <span>{ride.dropoff_address || ride.destination || ride.dropoff || 'Destino'}</span>
                      </p>
                      {ride.stripe_session_id && (
                        <p className="text-[11px] text-slate-500 font-mono truncate max-w-md">
                          Stripe ID: {ride.stripe_session_id}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-2.5 border-t md:border-t-0 border-slate-800 pt-3 md:pt-0">
                    <span className="text-lg font-extrabold text-emerald-400 mr-2">
                      ${amount}
                    </span>

                    {!isStripePaid && (
                      <button
                        onClick={() => togglePaidStatus(ride)}
                        className={`px-2.5 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-1 ${
                          isPaid
                            ? 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                            : 'bg-sky-500/15 hover:bg-sky-500/25 text-sky-300'
                        }`}
                        title={isPaid ? 'Marcar como pendiente de cobro' : 'Marcar efectivo/Zelle cobrado'}
                      >
                        <Banknote className="w-3.5 h-3.5" />
                        <span>{isPaid ? 'Cobrado' : 'Marcar cobrado'}</span>
                      </button>
                    )}

                    {ride.status !== 'completed' && (
                      <button
                        onClick={() => updateRideStatus(ride.id, 'completed')}
                        className="p-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 transition"
                        title="Marcar completado"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                      </button>
                    )}

                    {ride.status !== 'cancelled' && (
                      <button
                        onClick={() => updateRideStatus(ride.id, 'cancelled')}
                        className="p-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 transition"
                        title="Cancelar viaje"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      onClick={() => deleteRide(ride.id)}
                      className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 transition"
                      title="Eliminar registro"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </main>
    </div>
  );
}
