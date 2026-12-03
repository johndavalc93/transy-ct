import React, { useState, useEffect, useRef } from 'react';
import { createClient } from '@supabase/supabase-js';
import {
  MapPin,
  Navigation,
  Car,
  AlertCircle,
  Power,
  Lock,
  CheckCircle2,
  Play,
  Flag,
  ExternalLink,
  Clock,
  User,
  RefreshCw,
  XCircle,
  CreditCard,
  Banknote
} from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseAnonKey);

const DRIVER_PIN = '2026';

export default function App() {
  const [unlocked, setUnlocked] = useState(
    () => sessionStorage.getItem('transy_driver_auth') === '1'
  );
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);

  const [isOnline, setIsOnline] = useState(
    () => localStorage.getItem('transy_driver_online') !== '0'
  );
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(false);
  const [dbError, setDbError] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('Buscando GPS...');
  const [driverCoords, setDriverCoords] = useState([41.3839, -72.9026]);

  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const driverMarkerRef = useRef(null);
  const routeLayerRef = useRef(null);
  const lastRouteKeyRef = useRef('');

  const handleUnlock = (e) => {
    e.preventDefault();
    if (pinInput === DRIVER_PIN) {
      setUnlocked(true);
      sessionStorage.setItem('transy_driver_auth', '1');
      setPinError(false);
    } else {
      setPinError(true);
    }
  };

  const toggleOnline = () => {
    const next = !isOnline;
    setIsOnline(next);
    localStorage.setItem('transy_driver_online', next ? '1' : '0');
  };

  const fetchRides = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('rides')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      setDbError(error.message);
    } else {
      setDbError(null);
      setRides(data || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (!unlocked) return;
    fetchRides();

    const channel = supabase
      .channel('rides-realtime-driver')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rides' },
        () => fetchRides()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [unlocked]);

  useEffect(() => {
    if (!unlocked || !navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const coords = [pos.coords.latitude, pos.coords.longitude];
        setDriverCoords(coords);
        setGpsStatus('GPS en vivo activo');
      },
      () => {
        setGpsStatus('GPS aproximado');
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [unlocked]);

  const getPickupText = (r) =>
    r?.pickup_address ||
    r?.origin_address ||
    r?.pickup_location ||
    r?.pickup ||
    r?.origin ||
    r?.from_address ||
    r?.origen ||
    'Origen no especificado';

  const getDropoffText = (r) =>
    r?.dropoff_address ||
    r?.destination_address ||
    r?.dropoff_location ||
    r?.dropoff ||
    r?.destination ||
    r?.to_address ||
    r?.destino ||
    'Destino no especificado';

  const getPickupCoords = (r) => {
    const lat = r?.pickup_lat ?? r?.origin_lat ?? r?.from_lat;
    const lng = r?.pickup_lng ?? r?.pickup_lon ?? r?.origin_lng ?? r?.from_lng;
    return lat != null && lng != null ? [Number(lat), Number(lng)] : null;
  };

  const getDropoffCoords = (r) => {
    const lat = r?.dropoff_lat ?? r?.destination_lat ?? r?.to_lat;
    const lng = r?.dropoff_lng ?? r?.dropoff_lon ?? r?.destination_lng ?? r?.to_lng;
    return lat != null && lng != null ? [Number(lat), Number(lng)] : null;
  };

  const renderPaymentBadge = (ride) => {
    const isStripePaid = ride?.payment_method === 'stripe' && ride?.payment_status === 'paid';
    if (isStripePaid) {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
          <CreditCard className="w-3 h-3" />
          Pagado con Stripe
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
        <Banknote className="w-3 h-3" />
        Cobrar al abordar
      </span>
    );
  };

  const buildNavUrl = (coords, addressText, provider = 'google') => {
    const target = coords ? `${coords[0]},${coords[1]}` : encodeURIComponent(addressText);
    if (provider === 'apple') {
      return `https://maps.apple.com/?daddr=${target}&dirflg=d`;
    }
    if (provider === 'waze') {
      return coords
        ? `https://waze.com/ul?ll=${coords[0]},${coords[1]}&navigate=yes`
        : `https://waze.com/ul?q=${encodeURIComponent(addressText)}&navigate=yes`;
    }
    return `https://www.google.com/maps/dir/?api=1&destination=${target}&travelmode=driving`;
  };

  const completedCount = rides.filter((r) => r.status === 'completed').length;
  const activeRide = rides.find((r) =>
    ['accepted', 'arrived', 'in_progress'].includes(r.status)
  );
  const availableRides = isOnline
    ? rides.filter((r) => ['pending', 'requested'].includes(r.status))
    : [];

  useEffect(() => {
    if (!unlocked || !mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      mapInstanceRef.current = L.map(mapContainerRef.current, {
        zoomControl: true,
      }).setView(driverCoords, 13);

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(mapInstanceRef.current);

      driverMarkerRef.current = L.circleMarker(driverCoords, {
        radius: 8,
        fillColor: '#0284c7',
        color: '#ffffff',
        weight: 2,
        opacity: 1,
        fillOpacity: 1,
      })
        .bindPopup('Tu ubicación')
        .addTo(mapInstanceRef.current);

      routeLayerRef.current = L.layerGroup().addTo(mapInstanceRef.current);
    } else if (driverMarkerRef.current) {
      driverMarkerRef.current.setLatLng(driverCoords);
    }
  }, [unlocked, driverCoords]);

  useEffect(() => {
    if (!unlocked || !mapInstanceRef.current || !routeLayerRef.current) return;

    const targetRide = activeRide || availableRides[0];
    const pCoords = getPickupCoords(targetRide);
    const dCoords = getDropoffCoords(targetRide);

    const routeKey = targetRide
      ? `${targetRide.id}-${pCoords?.join(',')}-${dCoords?.join(',')}`
      : 'none';

    if (lastRouteKeyRef.current === routeKey) return;
    lastRouteKeyRef.current = routeKey;

    routeLayerRef.current.clearLayers();

    if (!pCoords && !dCoords) {
      mapInstanceRef.current.setView(driverCoords, 13);
      return;
    }

    if (pCoords) {
      L.marker(pCoords)
        .bindPopup(`Recogida: ${getPickupText(targetRide)}`)
        .addTo(routeLayerRef.current);
    }
    if (dCoords) {
      L.marker(dCoords)
        .bindPopup(`Destino: ${getDropoffText(targetRide)}`)
        .addTo(routeLayerRef.current);
    }

    const drawRoadRoute = async () => {
      if (pCoords && dCoords) {
        try {
          const url = `https://router.project-osrm.org/route/v1/driving/${pCoords[1]},${pCoords[0]};${dCoords[1]},${dCoords[0]}?overview=full&geometries=geojson`;
          const res = await fetch(url);
          const json = await res.json();

          if (json.routes && json.routes[0]?.geometry?.coordinates) {
            const roadLatLngs = json.routes[0].geometry.coordinates.map(
              ([lng, lat]) => [lat, lng]
            );
            const roadPolyline = L.polyline(roadLatLngs, {
              color: '#10b981',
              weight: 4,
            }).addTo(routeLayerRef.current);

            mapInstanceRef.current.fitBounds(roadPolyline.getBounds(), {
              padding: [30, 30],
            });
            return;
          }
        } catch {
          // Respaldo si OSRM tarda o no responde
        }

        const fallbackLine = L.polyline([pCoords, dCoords], {
          color: '#10b981',
          weight: 4,
        }).addTo(routeLayerRef.current);
        mapInstanceRef.current.fitBounds(fallbackLine.getBounds(), {
          padding: [30, 30],
        });
      } else {
        const single = pCoords || dCoords;
        mapInstanceRef.current.setView(single, 13);
      }
    };

    drawRoadRoute();
  }, [unlocked, activeRide, availableRides]);

  const updateStatus = async (id, status) => {
    const payload =
      status === 'completed'
        ? { status, payment_status: 'paid' }
        : { status };
    const { error } = await supabase.from('rides').update(payload).eq('id', id);
    if (error) {
      setDbError(error.message);
    } else {
      fetchRides();
    }
  };

  if (!unlocked) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-wide text-white">TRANSY DRIVER</h1>
              <p className="text-xs text-slate-400">Acceso exclusivo de conductor</p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-2">
              PIN de Conductor
            </label>
            <input
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Ingresa tu PIN"
              className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl px-4 py-3 text-white outline-none"
            />
            {pinError && <p className="text-xs text-rose-400 mt-2">PIN incorrecto.</p>}
          </div>

          <button
            type="submit"
            className="w-full bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold py-3 rounded-xl transition"
          >
            Iniciar Sesión
          </button>
        </form>
      </div>
    );
  }

  const isEnRouteToPickup = activeRide?.status === 'accepted' || activeRide?.status === 'arrived';
  const navCoords = activeRide
    ? isEnRouteToPickup
      ? getPickupCoords(activeRide)
      : getDropoffCoords(activeRide)
    : null;
  const navAddress = activeRide
    ? isEnRouteToPickup
      ? getPickupText(activeRide)
      : getDropoffText(activeRide)
    : '';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-500 text-slate-950 font-black flex items-center justify-center">
              TD
            </div>
            <div>
              <h1 className="font-bold text-white text-sm tracking-wide">TRANSY DRIVER</h1>
              <p className="text-xs text-sky-400">● {gpsStatus}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={fetchRides}
              className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
              title="Actualizar viajes"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <button
              onClick={toggleOnline}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                isOnline
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              {isOnline ? 'EN LÍNEA' : 'DESCONECTADO'}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl w-full mx-auto px-4 py-4 space-y-4 flex-1">
        {dbError && (
          <div className="bg-rose-950/60 border border-rose-500/40 text-rose-300 text-xs p-3.5 rounded-2xl flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{dbError}</span>
          </div>
        )}

        <div className="rounded-2xl overflow-hidden border border-slate-800 h-56 relative bg-slate-900">
          <div ref={mapContainerRef} className="w-full h-full" />
        </div>

        <div className="flex items-center justify-between text-xs text-slate-400 px-1">
          <span className="font-semibold text-slate-200 uppercase tracking-wider">
            {activeRide
              ? 'VIAJE EN CURSO'
              : `SOLICITUDES DISPONIBLES (${availableRides.length})`}
          </span>
          <span>Completados: {completedCount}</span>
        </div>

        {activeRide ? (
          <div className="bg-slate-900 border border-sky-500/40 rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-300 font-semibold uppercase">
                    {activeRide.status}
                  </span>
                  {renderPaymentBadge(activeRide)}
                </div>
                <h2 className="text-lg font-bold text-white mt-2 flex items-center gap-2">
                  <User className="w-4 h-4 text-sky-400" />
                  {activeRide.passenger_name || activeRide.customer_name || 'Pasajero Transy'}
                </h2>
              </div>
              <div className="text-right">
                <p className="text-xl font-extrabold text-emerald-400">
                  ${Number(activeRide.fare ?? activeRide.price ?? 0).toFixed(2)}
                </p>
                {activeRide.service_type && (
                  <p className="text-xs text-slate-400">{activeRide.service_type}</p>
                )}
              </div>
            </div>

            <div className="space-y-2 text-xs text-slate-300 bg-slate-950/70 p-3.5 rounded-xl border border-slate-800/80">
              <p className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{getPickupText(activeRide)}</span>
              </p>
              <p className="flex items-center gap-2">
                <Navigation className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{getDropoffText(activeRide)}</span>
              </p>
            </div>

            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                {isEnRouteToPickup
                  ? '1. Navegar hasta el cliente (Recogida)'
                  : '2. Navegar hasta el destino del viaje'}
              </p>
              <div className="grid grid-cols-3 gap-2">
                <a
                  href={buildNavUrl(navCoords, navAddress, 'google')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold py-2.5 px-2 rounded-lg flex items-center justify-center gap-1.5 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Google Maps
                </a>
                <a
                  href={buildNavUrl(navCoords, navAddress, 'apple')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold py-2.5 px-2 rounded-lg flex items-center justify-center gap-1.5 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Apple Maps
                </a>
                <a
                  href={buildNavUrl(navCoords, navAddress, 'waze')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold py-2.5 px-2 rounded-lg flex items-center justify-center gap-1.5 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Waze
                </a>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {activeRide.status === 'accepted' && (
                <button
                  onClick={() => updateStatus(activeRide.id, 'in_progress')}
                  className="bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold py-3 rounded-xl flex items-center justify-center gap-2 transition"
                >
                  <Play className="w-4 h-4" />
                  Pasajero a bordo (Iniciar Viaje)
                </button>
              )}

              {activeRide.status === 'in_progress' && (
                <button
                  onClick={() => updateStatus(activeRide.id, 'completed')}
                  className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-3 rounded-xl flex items-center justify-center gap-2 transition"
                >
                  <Flag className="w-4 h-4" />
                  Completar Viaje
                </button>
              )}

              <button
                onClick={() => updateStatus(activeRide.id, 'cancelled')}
                className="bg-slate-800 hover:bg-rose-950 text-slate-300 hover:text-rose-300 font-semibold py-3 rounded-xl flex items-center justify-center gap-2 transition"
              >
                <XCircle className="w-4 h-4" />
                Cancelar
              </button>
            </div>
          </div>
        ) : availableRides.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
            <Car className="w-7 h-7 text-slate-500 mx-auto" />
            <p className="text-sm font-medium text-slate-300">
              {isOnline
                ? 'Esperando nuevas solicitudes de viaje...'
                : 'Estás desconectado. Activa EN LÍNEA para recibir viajes.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {availableRides.map((ride) => (
              <div
                key={ride.id}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-sky-400 uppercase">
                        {ride.service_type || 'TRANSY'}
                      </span>
                      {renderPaymentBadge(ride)}
                    </div>
                    <h3 className="text-base font-bold text-white mt-1">
                      {ride.passenger_name || ride.customer_name || 'Pasajero Transy'}
                    </h3>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-extrabold text-emerald-400">
                      ${Number(ride.fare ?? ride.price ?? 0).toFixed(2)}
                    </p>
                    {(ride.distance_text || ride.duration_text) && (
                      <p className="text-xs text-slate-400 flex items-center justify-end gap-1">
                        <Clock className="w-3 h-3" />
                        {[ride.distance_text, ride.duration_text].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5 text-xs text-slate-300">
                  <p className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{getPickupText(ride)}</span>
                  </p>
                  <p className="flex items-center gap-2">
                    <Navigation className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{getDropoffText(ride)}</span>
                  </p>
                </div>

                <button
                  onClick={() => updateStatus(ride.id, 'accepted')}
                  className="w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-3 rounded-xl flex items-center justify-center gap-2 transition"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Aceptar Viaje
                </button>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
