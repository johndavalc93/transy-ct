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
  Banknote,
  LogOut,
  Camera,
  UserPlus,
  LogIn,
  Settings,
  Eye,
  EyeOff,
  LocateFixed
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

const DRIVER_SHARE = 0.85;

const COUNTRY_CODES = [
  { code: '1', label: '🇺🇸 +1 (USA)' },
  { code: '57', label: '🇨🇴 +57 (COL)' },
  { code: '52', label: '🇲🇽 +52 (MEX)' },
  { code: '1809', label: '🇩🇴 +1 (RD)' },
  { code: '593', label: '🇪🇨 +593 (ECU)' },
  { code: '51', label: '🇵🇪 +51 (PER)' },
  { code: '34', label: '🇪🇸 +34 (ESP)' }
];

const calcDriverEarnings = (ride) => {
  const gross = Number(ride?.fare ?? ride?.price ?? 0) || 0;
  return +(gross * DRIVER_SHARE).toFixed(2);
};

// Normaliza el teléfono agregando el código del país seleccionado si el usuario puso solo el número local
const formatFullPhone = (rawPhone, countryCode = '1') => {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10 && countryCode === '1') return `1${digits}`;
  if (digits.startsWith(countryCode) && digits.length > 10) return digits;
  return `${countryCode}${digits}`;
};

// Convierte correo o celular (con o sin +1) en identificador único de Supabase Auth
const toAuthEmail = (identifier) => {
  const clean = identifier.trim().toLowerCase();
  if (clean.includes('@')) return clean;
  const digits = clean.replace(/\D/g, '');
  const normalized = digits.length === 10 ? `1${digits}` : digits;
  return `${normalized}@driver.transy.app`;
};

const haversineMiles = (a, b) => {
  if (!a || !b) return 0;
  const toRad = (v) => (v * Math.PI) / 180;
  const R = 3958.8;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return +(R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))).toFixed(1);
};

const fetchOsrmLeg = async (fromCoords, toCoords) => {
  if (!fromCoords || !toCoords) return null;
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${fromCoords[1]},${fromCoords[0]};${toCoords[1]},${toCoords[0]}?overview=full&geometries=geojson`;
    const res = await fetch(url);
    const json = await res.json();
    const route = json?.routes?.[0];
    if (route?.geometry?.coordinates) {
      return {
        miles: +(route.distance * 0.000621371).toFixed(1),
        minutes: Math.max(1, Math.round(route.duration / 60)),
        latLngs: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      };
    }
  } catch {}

  const fallbackMiles = haversineMiles(fromCoords, toCoords);
  return {
    miles: fallbackMiles,
    minutes: Math.max(1, Math.round(fallbackMiles * 2.2)),
    latLngs: [fromCoords, toCoords],
  };
};

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'signup'
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [regName, setRegName] = useState('');
  const [regCountry, setRegCountry] = useState('1');
  const [regPhone, setRegPhone] = useState('');
  const [regVehicle, setRegVehicle] = useState('');
  const [regPlate, setRegPlate] = useState('');
  const [authError, setAuthError] = useState('');
  const [submittingAuth, setSubmittingAuth] = useState(false);

  const [driverProfile, setDriverProfile] = useState(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [editCountry, setEditCountry] = useState('1');
  const [editLocalPhone, setEditLocalPhone] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [isOnline, setIsOnline] = useState(
    () => localStorage.getItem('transy_driver_online') !== '0'
  );
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(false);
  const [dbError, setDbError] = useState(null);
  const [gpsStatus, setGpsStatus] = useState('Buscando GPS...');
  const [driverCoords, setDriverCoords] = useState([41.3839, -72.9026]);
  const [tripMetrics, setTripMetrics] = useState({
    pickupLeg: null, // { miles, minutes } desde conductor hasta recogida
    tripLeg: null,   // { miles, minutes } desde recogida hasta destino
  });

  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const driverMarkerRef = useRef(null);
  const routeLayerRef = useRef(null);
  const lastRouteKeyRef = useRef('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  const syncPhoneEditorFields = (fullPhone) => {
    const digits = String(fullPhone || '').replace(/\D/g, '');
    if (digits.startsWith('1') && digits.length === 11) {
      setEditCountry('1');
      setEditLocalPhone(digits.slice(1));
      return;
    }
    const found = COUNTRY_CODES.find(
      (c) => c.code !== '1' && digits.startsWith(c.code) && digits.length > c.code.length + 6
    );
    if (found) {
      setEditCountry(found.code);
      setEditLocalPhone(digits.slice(found.code.length));
    } else {
      setEditCountry('1');
      setEditLocalPhone(digits);
    }
  };

  const loadDriverProfile = async (userId, userMeta = {}) => {
    const { data, error } = await supabase
      .from('drivers')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      setDbError(error.message);
      return;
    }

    if (data) {
      setDriverProfile(data);
      syncPhoneEditorFields(data.phone);
    } else {
      const fallbackProfile = {
        id: userId,
        full_name: userMeta.full_name || 'Conductor Transy',
        phone: userMeta.phone || '',
        email: userMeta.email || '',
        vehicle: userMeta.vehicle || 'Vehículo Transy',
        plate: userMeta.plate || 'CT',
        photo_url: ''
      };
      const { data: inserted } = await supabase
        .from('drivers')
        .upsert(fallbackProfile)
        .select()
        .single();
      const activeProf = inserted || fallbackProfile;
      setDriverProfile(activeProf);
      syncPhoneEditorFields(activeProf.phone);
    }
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setSubmittingAuth(true);

    try {
      const authEmail = toAuthEmail(identifier);

      if (authMode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: authEmail,
          password
        });
        if (error) throw error;
      } else {
        if (!regName.trim() || !regVehicle.trim() || !regPlate.trim()) {
          throw new Error('Completa tu nombre, vehículo y placa.');
        }
        if (password.length < 6) {
          throw new Error('La contraseña debe tener al menos 6 caracteres.');
        }
        if (password !== confirmPassword) {
          throw new Error('Las contraseñas no coinciden. Revísalas e intenta nuevamente.');
        }

        const rawPhone = regPhone || (!identifier.includes('@') ? identifier : '');
        const fullPhone = formatFullPhone(rawPhone, regCountry);

        const { data, error } = await supabase.auth.signUp({
          email: authEmail,
          password,
          options: {
            data: {
              full_name: regName.trim(),
              phone: fullPhone,
              email: identifier.includes('@') ? identifier.trim() : '',
              vehicle: regVehicle.trim(),
              plate: regPlate.trim().toUpperCase()
            }
          }
        });
        if (error) throw error;

        if (data?.user) {
          await supabase.from('drivers').upsert({
            id: data.user.id,
            full_name: regName.trim(),
            phone: fullPhone,
            email: identifier.includes('@') ? identifier.trim() : '',
            vehicle: regVehicle.trim(),
            plate: regPlate.trim().toUpperCase(),
            photo_url: ''
          });
        }
      }
    } catch (err) {
      setAuthError(err.message || 'No se pudo iniciar sesión.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setDriverProfile(null);
    setRides([]);
    setPassword('');
    setConfirmPassword('');
  };

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !session?.user) return;
    setUploadingPhoto(true);
    setDbError(null);

    try {
      const ext = file.name.split('.').pop() || 'jpg';
      const filePath = `${session.user.id}/avatar-${Date.now()}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from('driver-photos')
        .upload(filePath, file, { upsert: true });
      if (uploadErr) throw uploadErr;

      const { data: publicData } = supabase.storage
        .from('driver-photos')
        .getPublicUrl(filePath);

      const photoUrl = publicData.publicUrl;
      const { data: updated, error: updateErr } = await supabase
        .from('drivers')
        .update({ photo_url: photoUrl })
        .eq('id', session.user.id)
        .select()
        .single();

      if (updateErr) throw updateErr;
      setDriverProfile(updated);
    } catch (err) {
      setDbError('Error subiendo foto: ' + err.message);
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    if (!session?.user || !driverProfile) return;

    const fullPhone = formatFullPhone(editLocalPhone, editCountry);

    const { data, error } = await supabase
      .from('drivers')
      .update({
        full_name: driverProfile.full_name,
        phone: fullPhone,
        vehicle: driverProfile.vehicle,
        plate: (driverProfile.plate || '').toUpperCase()
      })
      .eq('id', session.user.id)
      .select()
      .single();

    if (error) {
      setDbError(error.message);
    } else {
      setDriverProfile(data);
      syncPhoneEditorFields(data.phone);
      setEditingProfile(false);
    }
  };

  const toggleOnline = () => {
    const next = !isOnline;
    setIsOnline(next);
    localStorage.setItem('transy_driver_online', next ? '1' : '0');
  };

  const handleRecenterMap = () => {
    if (!mapInstanceRef.current || !driverCoords) return;
    mapInstanceRef.current.flyTo(driverCoords, 15, {
      animate: true,
      duration: 0.8
    });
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
    if (!session?.user) return;
    loadDriverProfile(session.user.id, session.user.user_metadata);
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
  }, [session?.user?.id]);

  useEffect(() => {
    if (!session?.user || !navigator.geolocation) return;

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
  }, [session?.user?.id]);

  const getPickupText = (r) =>
    r?.pickup_address ||
    r?.origin_address ||
    r?.pickup_location ||
    r?.pickup ||
    r?.origin ||
    'Origen no especificado';

  const getDropoffText = (r) =>
    r?.dropoff_address ||
    r?.destination_address ||
    r?.dropoff_location ||
    r?.dropoff ||
    r?.destination ||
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

  const formatRideTripSummary = (ride, fallbackLeg = null) => {
    const miles = Number(ride?.distance_miles ?? fallbackLeg?.miles ?? 0);
    const minutes = Number(ride?.duration_min ?? fallbackLeg?.minutes ?? 0);
    if (miles > 0 || minutes > 0) {
      const parts = [];
      if (miles > 0) parts.push(`${miles.toFixed(1)} mi`);
      if (minutes > 0) parts.push(`${Math.round(minutes)} min`);
      return parts.join(' · ');
    }
    return [ride?.distance_text, ride?.duration_text].filter(Boolean).join(' · ');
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
        Cobrar ${Number(ride?.fare ?? ride?.price ?? 0).toFixed(2)} al abordar
      </span>
    );
  };

  const buildNavUrl = (coords, addressText, provider = 'google') => {
    const target = coords ? `${coords[0]},${coords[1]}` : encodeURIComponent(addressText);
    if (provider === 'apple') return `https://maps.apple.com/?daddr=${target}&dirflg=d`;
    if (provider === 'waze') {
      return coords
        ? `https://waze.com/ul?ll=${coords[0]},${coords[1]}&navigate=yes`
        : `https://waze.com/ul?q=${encodeURIComponent(addressText)}&navigate=yes`;
    }
    return `https://www.google.com/maps/dir/?api=1&destination=${target}&travelmode=driving`;
  };

  const userId = session?.user?.id;
  const myCompletedRides = rides.filter(
    (r) => r.status === 'completed' && (!r.driver_id || r.driver_id === userId)
  );
  const totalDriverNet = myCompletedRides.reduce((sum, r) => sum + calcDriverEarnings(r), 0);

  const activeRide = rides.find(
    (r) =>
      ['accepted', 'arrived', 'in_progress'].includes(r.status) &&
      (!r.driver_id || r.driver_id === userId)
  );

  const availableRides = isOnline
    ? rides.filter((r) => ['pending', 'requested'].includes(r.status))
    : [];

  const targetRide = activeRide || availableRides[0] || null;
  const targetRideId = targetRide?.id || 'none';
  const targetRideStatus = targetRide?.status || 'none';
  const targetPickupCoords = getPickupCoords(targetRide);
  const targetDropoffCoords = getDropoffCoords(targetRide);
  const targetPickupLabel = getPickupText(targetRide);
  const targetDropoffLabel = getDropoffText(targetRide);

  useEffect(() => {
    if (!session?.user || !activeRide?.id) return;
    const [lat, lng] = driverCoords || [];
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

    supabase
      .from('rides')
      .update({
        driver_lat: lat,
        driver_lng: lng
      })
      .eq('id', activeRide.id)
      .then(({ error }) => {
        if (error) console.error('Error enviando GPS del conductor:', error.message);
      });
  }, [session?.user?.id, activeRide?.id, driverCoords?.[0], driverCoords?.[1]]);

  useEffect(() => {
    if (!session?.user || !mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      mapInstanceRef.current = L.map(mapContainerRef.current, {
        zoomControl: false,
        attributionControl: false,
      }).setView(driverCoords, 14);

      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 16 }
      ).addTo(mapInstanceRef.current);

      const pulseIcon = L.divIcon({
        className: '',
        html: '<div class="transy-pulse-marker"><span class="transy-pulse-ring"></span><span class="transy-pulse-core"></span></div>',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      driverMarkerRef.current = L.marker(driverCoords, { icon: pulseIcon })
        .bindPopup('Tu posición en vivo')
        .addTo(mapInstanceRef.current);

      routeLayerRef.current = L.layerGroup().addTo(mapInstanceRef.current);
    } else if (driverMarkerRef.current) {
      driverMarkerRef.current.setLatLng(driverCoords);
    }
  }, [session?.user, driverCoords]);

  useEffect(() => {
    if (!session?.user || !mapInstanceRef.current || !routeLayerRef.current) return;

    const isTripStarted = targetRideStatus === 'in_progress';
    const driverBucket = `${driverCoords[0].toFixed(3)},${driverCoords[1].toFixed(3)}`;

    const routeKey =
      targetRideId !== 'none'
        ? `${targetRideId}-${targetRideStatus}-${targetPickupCoords?.join(',')}-${targetDropoffCoords?.join(',')}-${isTripStarted ? 'trip' : driverBucket}`
        : 'none';

    if (lastRouteKeyRef.current === routeKey) return;
    lastRouteKeyRef.current = routeKey;

    if (targetRideId === 'none' || (!targetPickupCoords && !targetDropoffCoords)) {
      routeLayerRef.current.clearLayers();
      setTripMetrics({ pickupLeg: null, tripLeg: null });
      mapInstanceRef.current.setView(driverCoords, 14);
      return;
    }

    let cancelled = false;

    const drawRoadRoute = async () => {
      const [pickupLegData, tripLegData] = await Promise.all([
        targetPickupCoords ? fetchOsrmLeg(driverCoords, targetPickupCoords) : Promise.resolve(null),
        targetPickupCoords && targetDropoffCoords
          ? fetchOsrmLeg(targetPickupCoords, targetDropoffCoords)
          : Promise.resolve(null),
      ]);

      if (cancelled) return;

      setTripMetrics({
        pickupLeg: pickupLegData
          ? { miles: pickupLegData.miles, minutes: pickupLegData.minutes }
          : null,
        tripLeg: tripLegData
          ? { miles: tripLegData.miles, minutes: tripLegData.minutes }
          : null,
      });

      routeLayerRef.current.clearLayers();

      const pickupPinIcon = L.divIcon({
        className: '',
        html: '<div class="transy-pin-pickup"></div>',
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });

      const dropoffPinIcon = L.divIcon({
        className: '',
        html: '<div class="transy-pin-dropoff"></div>',
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });

      const boundsPoints = [];

      if (!isTripStarted) {
        if (targetPickupCoords) {
          L.marker(targetPickupCoords, { icon: pickupPinIcon })
            .bindPopup(`Recogida: ${targetPickupLabel}`)
            .addTo(routeLayerRef.current);
          boundsPoints.push(driverCoords, targetPickupCoords);
        }

        if (pickupLegData?.latLngs?.length) {
          L.polyline(pickupLegData.latLngs, {
            color: '#10b981',
            weight: 9,
            opacity: 0.22,
            lineCap: 'round',
          }).addTo(routeLayerRef.current);

          L.polyline(pickupLegData.latLngs, {
            color: '#10b981',
            weight: 4,
            opacity: 0.95,
            lineCap: 'round',
          }).addTo(routeLayerRef.current);
          boundsPoints.push(...pickupLegData.latLngs);
        }
      } else {
        if (targetPickupCoords) {
          L.marker(targetPickupCoords, { icon: pickupPinIcon })
            .bindPopup(`Recogida: ${targetPickupLabel}`)
            .addTo(routeLayerRef.current);
          boundsPoints.push(targetPickupCoords);
        }
        if (targetDropoffCoords) {
          L.marker(targetDropoffCoords, { icon: dropoffPinIcon })
            .bindPopup(`Destino: ${targetDropoffLabel}`)
            .addTo(routeLayerRef.current);
          boundsPoints.push(targetDropoffCoords);
        }

        if (tripLegData?.latLngs?.length) {
          L.polyline(tripLegData.latLngs, {
            color: '#38bdf8',
            weight: 9,
            opacity: 0.22,
            lineCap: 'round',
          }).addTo(routeLayerRef.current);

          L.polyline(tripLegData.latLngs, {
            color: '#38bdf8',
            weight: 4,
            opacity: 0.95,
            lineCap: 'round',
          }).addTo(routeLayerRef.current);
          boundsPoints.push(...tripLegData.latLngs);
        }
      }

      if (boundsPoints.length > 1) {
        mapInstanceRef.current.fitBounds(L.latLngBounds(boundsPoints), {
          padding: [35, 35],
        });
      }
    };

    drawRoadRoute();
    return () => {
      cancelled = true;
    };
  }, [
    session?.user,
    targetRideId,
    targetRideStatus,
    targetPickupCoords?.[0],
    targetPickupCoords?.[1],
    targetDropoffCoords?.[0],
    targetDropoffCoords?.[1],
    targetPickupLabel,
    targetDropoffLabel,
    driverCoords[0],
    driverCoords[1],
  ]);

  const updateStatus = async (id, status) => {
    if (status === 'in_progress') {
      lastRouteKeyRef.current = '';
    }

    const payload = { status };
    if (status === 'accepted' && session?.user) {
      payload.driver_id = session.user.id;
      payload.driver_name = driverProfile?.full_name || 'Conductor Transy';
      payload.driver_vehicle = driverProfile?.vehicle || 'Vehículo Transy';
      payload.driver_plate = driverProfile?.plate || 'CT';
      payload.driver_photo = driverProfile?.photo_url || '';
      payload.driver_phone = driverProfile?.phone || '';
      if (Array.isArray(driverCoords) && driverCoords.length === 2) {
        payload.driver_lat = driverCoords[0];
        payload.driver_lng = driverCoords[1];
      }
    }
    if (status === 'completed') {
      payload.payment_status = 'paid';
    }

    const { error } = await supabase.from('rides').update(payload).eq('id', id);
    if (error) {
      setDbError(error.message);
    } else {
      fetchRides();
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400 text-sm">
        Cargando cuenta de conductor...
      </div>
    );
  }

  if (!session?.user) {
    const passwordsMismatch =
      authMode === 'signup' &&
      confirmPassword.length > 0 &&
      password !== confirmPassword;

    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-wide text-white">TRANSY DRIVER</h1>
              <p className="text-xs text-slate-400">Portal exclusivo de conductores socios</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 bg-slate-950 p-1 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError('');
                setConfirmPassword('');
              }}
              className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                authMode === 'login'
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
              Iniciar Sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('signup');
                setAuthError('');
              }}
              className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                authMode === 'signup'
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Crear Cuenta
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-3.5">
            {authMode === 'signup' && (
              <>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Nombre completo</label>
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Ej. Carlos Mendoza"
                    className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Vehículo (Color/Marca)</label>
                    <input
                      type="text"
                      required
                      value={regVehicle}
                      onChange={(e) => setRegVehicle(e.target.value)}
                      placeholder="White Mazda 3"
                      className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Placa</label>
                    <input
                      type="text"
                      required
                      value={regPlate}
                      onChange={(e) => setRegPlate(e.target.value)}
                      placeholder="BT94756"
                      className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl px-3.5 py-2.5 text-sm text-white uppercase outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Celular para SMS / WhatsApp
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={regCountry}
                      onChange={(e) => setRegCountry(e.target.value)}
                      className="bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl px-2.5 py-2.5 text-xs text-white outline-none shrink-0"
                    >
                      {COUNTRY_CODES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="tel"
                      required
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="2035550199"
                      className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Correo electrónico o Número de celular
              </label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="tu@correo.com o 2035550199"
                className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Contraseña</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full bg-slate-950 border border-slate-800 focus:border-sky-500 rounded-xl pl-3.5 pr-11 py-2.5 text-sm text-white outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 transition"
                  title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {authMode === 'signup' && (
              <div>
                <label className="block text-xs text-slate-400 mb-1">Confirmar contraseña</label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repite tu contraseña"
                    className={`w-full bg-slate-950 border rounded-xl pl-3.5 pr-11 py-2.5 text-sm text-white outline-none ${
                      passwordsMismatch
                        ? 'border-rose-500 focus:border-rose-500'
                        : 'border-slate-800 focus:border-sky-500'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 transition"
                    title={showConfirmPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {passwordsMismatch && (
                  <p className="text-[11px] text-rose-400 mt-1">
                    Las contraseñas no coinciden.
                  </p>
                )}
              </div>
            )}

            {authError && (
              <p className="text-xs text-rose-400 bg-rose-950/50 border border-rose-500/30 p-2.5 rounded-xl">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={submittingAuth || passwordsMismatch}
              className="w-full bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-bold py-3 rounded-xl transition"
            >
              {submittingAuth
                ? 'Procesando...'
                : authMode === 'login'
                ? 'Entrar a mi Cuenta'
                : 'Registrar Conductor'}
            </button>
          </form>
        </div>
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

  const activeTripSummary = activeRide
    ? formatRideTripSummary(activeRide, tripMetrics.tripLeg)
    : '';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <label className="relative cursor-pointer shrink-0 group" title="Cambiar foto de perfil">
              {driverProfile?.photo_url ? (
                <img
                  src={driverProfile.photo_url}
                  alt={driverProfile.full_name}
                  className="w-11 h-11 rounded-full object-cover border-2 border-sky-400"
                />
              ) : (
                <div className="w-11 h-11 rounded-full bg-sky-500/20 border-2 border-dashed border-sky-400 text-sky-300 font-bold flex items-center justify-center">
                  <Camera className="w-4 h-4" />
                </div>
              )}
              <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-sky-500 text-slate-950 flex items-center justify-center shadow">
                <Camera className="w-3 h-3" />
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="hidden"
                disabled={uploadingPhoto}
              />
            </label>

            <div className="min-w-0">
              <h1 className="font-bold text-white text-sm tracking-wide truncate">
                {driverProfile?.full_name || 'Conductor Transy'}
              </h1>
              <p className="text-xs text-sky-400 truncate">
                ● {gpsStatus} • {driverProfile?.vehicle} ({driverProfile?.plate})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setEditingProfile(!editingProfile)}
              className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
              title="Editar mi perfil y vehículo"
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              onClick={fetchRides}
              className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
              title="Actualizar viajes"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <button
              onClick={toggleOnline}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                isOnline
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isOnline ? 'EN LÍNEA' : 'OFFLINE'}</span>
            </button>

            <button
              onClick={handleLogout}
              className="p-2.5 rounded-xl bg-slate-800 hover:bg-rose-950 text-slate-300 hover:text-rose-300 transition"
              title="Cerrar sesión"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl w-full mx-auto px-4 py-4 space-y-4 flex-1">
        {editingProfile && driverProfile && (
          <form
            onSubmit={handleSaveProfile}
            className="bg-slate-900 border border-sky-500/40 rounded-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">Mi Perfil de Conductor</h2>
              <span className="text-xs text-sky-400">
                {uploadingPhoto ? 'Subiendo foto...' : 'Toca tu foto arriba para cambiarla'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={driverProfile.full_name || ''}
                onChange={(e) => setDriverProfile({ ...driverProfile, full_name: e.target.value })}
                placeholder="Nombre completo"
                className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
              />
              <div className="flex gap-1.5">
                <select
                  value={editCountry}
                  onChange={(e) => setEditCountry(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-xl px-2 py-2 text-xs text-white shrink-0"
                >
                  {COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  type="tel"
                  value={editLocalPhone}
                  onChange={(e) => setEditLocalPhone(e.target.value)}
                  placeholder="2035550199"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
                />
              </div>
              <input
                type="text"
                value={driverProfile.vehicle || ''}
                onChange={(e) => setDriverProfile({ ...driverProfile, vehicle: e.target.value })}
                placeholder="Vehículo (Ej. White Mazda 3)"
                className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={driverProfile.plate || ''}
                onChange={(e) => setDriverProfile({ ...driverProfile, plate: e.target.value })}
                placeholder="Placa"
                className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white uppercase"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-slate-300"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-sky-500 text-slate-950 font-bold text-xs"
              >
                Guardar Cambios
              </button>
            </div>
          </form>
        )}

        {dbError && (
          <div className="bg-rose-950/60 border border-rose-500/40 text-rose-300 text-xs p-3.5 rounded-2xl flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{dbError}</span>
          </div>
        )}

        <div className="rounded-2xl overflow-hidden border border-slate-800 h-56 relative bg-slate-950">
          <div ref={mapContainerRef} className="w-full h-full z-0" />
          <button
            type="button"
            onClick={handleRecenterMap}
            title="Centrar en mi ubicación"
            className="absolute bottom-3 right-3 z-[400] w-10 h-10 rounded-full bg-slate-900/90 hover:bg-slate-800 active:scale-95 text-sky-400 border border-slate-700/80 shadow-lg backdrop-blur flex items-center justify-center transition"
          >
            <LocateFixed className="w-5 h-5" />
          </button>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-400 px-1">
          <span className="font-semibold text-slate-200 uppercase tracking-wider">
            {activeRide
              ? 'TU VIAJE EN CURSO'
              : `SOLICITUDES DISPONIBLES (${availableRides.length})`}
          </span>
          <span>
            Tus completados: {myCompletedRides.length} • Ganancia neta:{' '}
            <strong className="text-emerald-400">${totalDriverNet.toFixed(2)}</strong>
          </span>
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
                <span className="text-[10px] uppercase tracking-wider text-emerald-300 font-bold block">
                  Tu ganancia
                </span>
                <p className="text-xl font-extrabold text-emerald-400">
                  ${calcDriverEarnings(activeRide).toFixed(2)}
                </p>
                <p className="text-[11px] text-slate-400">
                  Tarifa: ${Number(activeRide.fare ?? activeRide.price ?? 0).toFixed(2)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div
                className={`rounded-xl p-3 border ${
                  isEnRouteToPickup
                    ? 'bg-emerald-950/35 border-emerald-500/40'
                    : 'bg-slate-950/70 border-slate-800/80'
                }`}
              >
                <span className="text-[10px] uppercase tracking-wider font-bold text-emerald-400 block">
                  {isEnRouteToPickup ? 'Hasta recogida (en vivo)' : 'Recogida completada'}
                </span>
                <p className="text-sm font-extrabold text-white mt-0.5 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  {isEnRouteToPickup
                    ? tripMetrics.pickupLeg
                      ? `${tripMetrics.pickupLeg.miles} mi · ${tripMetrics.pickupLeg.minutes} min`
                      : 'Calculando...'
                    : 'Pasajero a bordo'}
                </p>
              </div>

              <div
                className={`rounded-xl p-3 border ${
                  !isEnRouteToPickup
                    ? 'bg-sky-950/40 border-sky-500/45'
                    : 'bg-slate-950/70 border-slate-800/80'
                }`}
              >
                <span className="text-[10px] uppercase tracking-wider font-bold text-sky-400 block">
                  Recogida → Destino
                </span>
                <p className="text-sm font-extrabold text-white mt-0.5 flex items-center gap-1.5">
                  <Navigation className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  {activeTripSummary || 'Calculando...'}
                </p>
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
            {availableRides.map((ride, idx) => {
              const rideSummary = formatRideTripSummary(
                ride,
                idx === 0 ? tripMetrics.tripLeg : null
              );
              const pCoords = getPickupCoords(ride);
              const pickupApproxMiles = pCoords ? haversineMiles(driverCoords, pCoords) : null;
              const pickupInfoText =
                idx === 0 && tripMetrics.pickupLeg
                  ? `${tripMetrics.pickupLeg.miles} mi · ${tripMetrics.pickupLeg.minutes} min`
                  : pickupApproxMiles != null
                  ? `~${pickupApproxMiles} mi · ~${Math.max(1, Math.round(pickupApproxMiles * 2.2))} min`
                  : null;

              return (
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
                      <span className="text-[10px] uppercase tracking-wider text-emerald-300 font-bold block">
                        Tu ganancia
                      </span>
                      <p className="text-lg font-extrabold text-emerald-400">
                        ${calcDriverEarnings(ride).toFixed(2)}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Tarifa: ${Number(ride.fare ?? ride.price ?? 0).toFixed(2)}
                      </p>
                    </div>
                  </div>

                  {(pickupInfoText || rideSummary) && (
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {pickupInfoText && (
                        <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2">
                          <span className="text-[10px] uppercase tracking-wider text-emerald-400 font-bold block">
                            Hasta recogida
                          </span>
                          <span className="text-slate-200 font-bold flex items-center gap-1 mt-0.5">
                            <Clock className="w-3 h-3 text-emerald-400 shrink-0" />
                            {pickupInfoText}
                          </span>
                        </div>
                      )}
                      {rideSummary && (
                        <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2">
                          <span className="text-[10px] uppercase tracking-wider text-sky-400 font-bold block">
                            Viaje total
                          </span>
                          <span className="text-slate-200 font-bold flex items-center gap-1 mt-0.5">
                            <Navigation className="w-3 h-3 text-sky-400 shrink-0" />
                            {rideSummary}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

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
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
