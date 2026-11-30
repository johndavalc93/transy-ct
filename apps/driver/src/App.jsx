import React, { useState, useEffect, useRef } from 'react';
import {
  MapPin, Navigation, Car, AlertCircle, Power, Lock,
  CheckCircle2, Play, Flag, ExternalLink, Radio, Clock, User
} from 'lucide-react';
import { supabase } from './supabaseClient';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

// PIN de acceso para conductor (cámbialo aquí si deseas otro)
const DRIVER_PIN = '2026';

export default function App() {
  const [unlocked, setUnlocked] = useState(() => sessionStorage.getItem('transy_driver_auth') === '1');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);

  const [isOnline, setIsOnline] = useState(() => localStorage.getItem('transy_driver_online') !== '0');
  const [rides, setRides] = useState([]);
  const [dbError, setDbError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('waiting'); // waiting | active | error
  const [driverPos, setDriverPos] = useState(null);

  const mapRef = useRef(null);
  const mapInstance = useRef(null);
  const layerGroup = useRef(null);
  const activeRideRef = useRef(null);

  const handleUnlock = (e) => {
    e.preventDefault();
    if (pinInput.trim() === DRIVER_PIN) {
      sessionStorage.setItem('transy_driver_auth', '1');
      setUnlocked(true);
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
  };

  useEffect(() => {
    if (!unlocked) return;
    fetchRides();
    const channel = supabase
      .channel('rides-realtime-driver')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rides' }, () => {
        fetchRides();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [unlocked]);

  const activeRide = rides.find((r) => r.status === 'accepted' || r.status === 'in_progress') || null;
  const pendingRides = rides.filter((r) => r.status === 'pending');
  const completedToday = rides.filter((r) => r.status === 'completed');

  useEffect(() => {
    activeRideRef.current = activeRide;
  }, [activeRide?.id, activeRide?.status]);

  // Rastreo GPS en vivo y envío automático a Supabase cuando hay viaje activo
  useEffect(() => {
    if (!unlocked || !isOnline) {
      setGpsStatus('waiting');
      return;
    }
    if (!navigator.geolocation) {
      setGpsStatus('error');
      return;
    }

    let lastSent = 0;
    const watchId = navigator.geolocation.watchPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setDriverPos({ lat, lng });
        setGpsStatus('active');

        const currentActive = activeRideRef.current;
        const now = Date.now();
        if (currentActive && now - lastSent > 4000) {
          lastSent = now;
          await supabase
            .from('rides')
            .update({ driver_lat: lat, driver_lng: lng })
            .eq('id', currentActive.id);
        }
      },
      () => {
        setGpsStatus('error');
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [unlocked, isOnline]);

  // Inicializar mapa
  useEffect(() => {
    if (!unlocked || !mapRef.current || mapInstance.current) return;
    const map = L.map(mapRef.current, { zoomControl: false, attributionControl: false }).setView([41.3839, -72.9026], 11);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);
    layerGroup.current = L.layerGroup().addTo(map);
    mapInstance.current = map;

    return () => {
      map.remove();
      mapInstance.current = null;
    };
  }, [unlocked]);

  // Dibujar ruta activa o posición del conductor
  useEffect(() => {
    if (!mapInstance.current || !layerGroup.current) return;
    layerGroup.current.clearLayers();

    if (driverPos) {
      L.circleMarker([driverPos.lat, driverPos.lng], {
        radius: 9,
        fillColor: '#0ea5e9',
        color: '#ffffff',
        weight: 2.5,
        fillOpacity: 1
      })
        .bindPopup('Tu ubicación (Conductor)')
        .addTo(layerGroup.current);
    }

    if (activeRide) {
      const pLat = Number(activeRide.pickup_lat);
      const pLng = Number(activeRide.pickup_lng);
      const dLat = Number(activeRide.dropoff_lat);
      const dLng = Number(activeRide.dropoff_lng);

      if (Number.isFinite(pLat) && Number.isFinite(pLng)) {
        L.marker([pLat, pLng]).bindPopup(`Recoger: ${activeRide.pickup}`).addTo(layerGroup.current);
      }
      if (Number.isFinite(dLat) && Number.isFinite(dLng)) {
        L.marker([dLat, dLng]).bindPopup(`Destino: ${activeRide.dropoff}`).addTo(layerGroup.current);
      }

      const points = [];
      if (driverPos) points.push([driverPos.lat, driverPos.lng]);
      if (Number.isFinite(pLat) && Number.isFinite(pLng)) points.push([pLat, pLng]);
      if (Number.isFinite(dLat) && Number.isFinite(dLng)) points.push([dLat, dLng]);

      if (points.length >= 2) {
        mapInstance.current.fitBounds(L.latLngBounds(points), { padding: [35, 35] });
      }
    } else if (driverPos) {
      mapInstance.current.setView([driverPos.lat, driverPos.lng], 13);
    }
  }, [driverPos, activeRide?.id, activeRide?.status]);

  const updateRideStatus = async (rideId, newStatus) => {
    setBusyId(rideId);
    const payload = { status: newStatus };
    if (driverPos) {
      payload.driver_lat = driverPos.lat;
      payload.driver_lng = driverPos.lng;
    }
    const { error } = await supabase.from('rides').update(payload).eq('id', rideId);
    if (error) setDbError(error.message);
    await fetchRides();
    setBusyId(null);
  };

  const openNavigation = (address, lat, lng) => {
    const dest = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))
      ? `${lat},${lng}`
      : encodeURIComponent(address);
    window.open(`https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving`, '_blank');
  };

  if (!unlocked) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-2xl"
        >
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-sky-500 flex items-center justify-center font-black text-slate-950 text-lg">
              TD
            </div>
            <div>
              <h1 className="font-bold text-base tracking-wide">TRANSY DRIVER</h1>
              <p className="text-xs text-sky-400">Acceso exclusivo de conductor</p>
            </div>
          </div>

          <div>
            <label className="text-xs text-slate-400 block mb-1.5">PIN de Conductor</label>
            <div className="flex items-center bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 focus-within:border-sky-500">
              <Lock className="w-4 h-4 text-slate-400 mr-2" />
              <input
                type="password"
                inputMode="numeric"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Ingresa tu PIN"
                className="bg-transparent w-full text-base text-white focus:outline-none"
                autoFocus
              />
            </div>
            {pinError && (
              <p className="text-xs text-red-400 mt-1.5">PIN incorrecto. Intenta nuevamente.</p>
            )}
          </div>

          <button
            type="submit"
            className="w-full bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold py-3 rounded-xl text-sm transition"
          >
            Entrar a Conducir
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 pb-12">
      <header className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur border-b border-slate-800 px-4 py-3">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500 flex items-center justify-center font-black text-slate-950 text-sm">
              TD
            </div>
            <div>
              <h1 className="font-bold tracking-wider text-sm leading-none">TRANSY DRIVER</h1>
              <div className="flex items-center gap-1.5 mt-1">
                <span className={`w-2 h-2 rounded-full ${gpsStatus === 'active' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                <span className="text-[11px] text-slate-400">
                  {gpsStatus === 'active' ? 'GPS en vivo activo' : 'Esperando GPS...'}
                </span>
              </div>
            </div>
          </div>

          <button
            onClick={toggleOnline}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition ${
              isOnline
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : 'bg-slate-800 text-slate-400 border-slate-700'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            {isOnline ? 'EN LÍNEA' : 'DESCONECTADO'}
          </button>
        </div>
      </header>

      {dbError && (
        <div className="max-w-xl mx-auto mt-3 px-4">
          <div className="bg-red-950/80 border border-red-500/50 text-red-200 p-3 rounded-xl text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>Supabase Error: {dbError}</span>
          </div>
        </div>
      )}

      <main className="max-w-xl mx-auto px-4 pt-4 space-y-4">
        <div className="h-52 rounded-2xl overflow-hidden border border-slate-800 bg-slate-900 shadow-xl">
          <div ref={mapRef} className="w-full h-full" />
        </div>

        {/* VIAJE EN CURSO / ASIGNADO */}
        {activeRide && (
          <div className="bg-slate-900 border-2 border-sky-500/60 rounded-2xl p-4 space-y-3.5 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-sky-500/20 text-sky-300 flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 animate-pulse" />
                {activeRide.status === 'accepted' ? 'EN CAMINO A RECOGER' : 'VIAJE EN RUTA'}
              </span>
              <span className="text-lg font-black text-emerald-400">$ {Number(activeRide.fare).toFixed(2)}</span>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-300 bg-slate-950 px-3 py-2 rounded-xl border border-slate-800">
              <span className="flex items-center gap-1.5 font-semibold">
                <User className="w-3.5 h-3.5 text-sky-400" />
                {activeRide.passenger_name}
              </span>
              <span className="text-slate-400">{activeRide.service_type} • {activeRide.distance_miles} mi</span>
            </div>

            <div className="space-y-2 text-xs bg-slate-950 p-3 rounded-xl border border-slate-800">
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span><strong>Recoger:</strong> {activeRide.pickup}</span>
              </div>
              <div className="flex items-start gap-2">
                <Navigation className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span><strong>Destino:</strong> {activeRide.dropoff}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                activeRide.status === 'accepted'
                  ? openNavigation(activeRide.pickup, activeRide.pickup_lat, activeRide.pickup_lng)
                  : openNavigation(activeRide.dropoff, activeRide.dropoff_lat, activeRide.dropoff_lng)
              }
              className="w-full bg-slate-800 hover:bg-slate-700 text-sky-300 border border-sky-500/30 font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-2"
            >
              <ExternalLink className="w-4 h-4" />
              {activeRide.status === 'accepted' ? 'Abrir GPS hacia el Pasajero' : 'Abrir GPS hacia el Destino'}
            </button>

            {activeRide.status === 'accepted' ? (
              <button
                disabled={busyId === activeRide.id}
                onClick={() => updateRideStatus(activeRide.id, 'in_progress')}
                className="w-full bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold py-3 rounded-xl text-xs flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4" />
                Pasajero a bordo • Iniciar Viaje
              </button>
            ) : (
              <button
                disabled={busyId === activeRide.id}
                onClick={() => updateRideStatus(activeRide.id, 'completed')}
                className="w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-3 rounded-xl text-xs flex items-center justify-center gap-2"
              >
                <Flag className="w-4 h-4" />
                Finalizar Viaje y Cobrar ($ {Number(activeRide.fare).toFixed(2)})
              </button>
            )}
          </div>
        )}

        {/* SOLICITUDES ENTRANTES */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Solicitudes disponibles ({pendingRides.length})
            </h2>
            <span className="text-[11px] text-slate-500">Completados: {completedToday.length}</span>
          </div>

          {!isOnline ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-400">
              Estás desconectado. Activa <strong>EN LÍNEA</strong> arriba para recibir solicitudes y compartir tu GPS.
            </div>
          ) : pendingRides.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center text-xs text-slate-400">
              No hay solicitudes pendientes en este momento. Esta pantalla se actualiza automáticamente en tiempo real.
            </div>
          ) : (
            pendingRides.map((ride) => (
              <div
                key={ride.id}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-lg"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-xs font-bold text-sky-400">{ride.service_type}</span>
                    <h3 className="text-sm font-bold text-white">{ride.passenger_name}</h3>
                  </div>
                  <div className="text-right">
                    <div className="text-lg font-black text-emerald-400">$ {Number(ride.fare).toFixed(2)}</div>
                    <div className="text-[11px] text-slate-400">{ride.distance_miles} mi • {ride.duration_min} min</div>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs bg-slate-950 p-3 rounded-xl border border-slate-800">
                  <div className="flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{ride.pickup}</span>
                  </div>
                  <div className="flex items-start gap-2">
                    <Navigation className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span>{ride.dropoff}</span>
                  </div>
                </div>

                <button
                  disabled={busyId === ride.id || Boolean(activeRide)}
                  onClick={() => updateRideStatus(ride.id, 'accepted')}
                  className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-bold py-3 rounded-xl text-xs flex items-center justify-center gap-2 transition"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {activeRide ? 'Termina tu viaje actual primero' : 'Aceptar Viaje'}
                </button>
              </div>
            ))
          )}
        </div>
      </main>
    </div>
  );
}
