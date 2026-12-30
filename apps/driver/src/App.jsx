import React, { useState, useEffect, useRef, useMemo } from 'react';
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
  LocateFixed,
  Image as ImageIcon,
  Wallet,
  Zap,
  X,
  Building2,
  Bell,
  Star,
  MessageCircle,
  Timer,
  Percent,
  Menu
} from 'lucide-react';
import RideChatModal from './components/RideChatModal';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// ---------------------------------------------------------------------------
// Configuración de Leaflet, Supabase y constantes
// ---------------------------------------------------------------------------
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY;
const supabase = createClient(supabaseUrl, supabaseAnonKey);

const DRIVER_SHARE = 0.85;
const INSTANT_DEBIT_FEE = 1.25; // Comisión por retiro instantáneo a tarjeta de débito
const BANK_PAYOUT_FEE = 0.00;   // Comisión por retiro a cuenta bancaria
const WAIT_LIMIT_SECONDS = 300; // 5 minutos de espera tras marcar "Llegué al punto"
const OFFER_TIMEOUT_SECONDS = 20; // 20 segundos para aceptar o rechazar una solicitud
const ARRIVAL_RADIUS_MILES = 0.08; // ~129 m para detectar llegada automática al punto de recogida
const DEFAULT_COORDS = [41.3839, -72.9026];
const BUSINESS_TIMEZONE = 'America/New_York';

const COUNTRY_CODES = [
  { code: '1', label: '🇺🇸 +1 (USA)' },
  { code: '57', label: '🇨🇴 +57 (COL)' },
  { code: '52', label: '🇲🇽 +52 (MEX)' },
  { code: '1809', label: '🇩🇴 +1 (RD)' },
  { code: '593', label: '🇪🇨 +593 (ECU)' },
  { code: '51', label: '🇵🇪 +51 (PER)' },
  { code: '34', label: '🇪🇸 +34 (ESP)' }
];

// Icono SVG de vehículo estilizado y sobrio para la posición en vivo del conductor
const carMarkerIcon = L.divIcon({
  className: '',
  html: `
    <div style="width:42px;height:42px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 6px 14px rgba(2,132,199,0.55));">
      <svg viewBox="0 0 64 64" width="36" height="36" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="carBodyGrad" x1="18" y1="6" x2="46" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#1E293B"/>
            <stop offset="100%" stop-color="#090D16"/>
          </linearGradient>
          <linearGradient id="glassGrad" x1="22" y1="18" x2="42" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#7DD3FC" stop-opacity="0.45"/>
            <stop offset="100%" stop-color="#0284C7" stop-opacity="0.18"/>
          </linearGradient>
        </defs>
        <ellipse cx="32" cy="34" rx="15" ry="25" fill="#38BDF8" fill-opacity="0.14"/>
        <rect x="19" y="7" width="26" height="50" rx="11" fill="url(#carBodyGrad)" stroke="#38BDF8" stroke-width="2"/>
        <path d="M23 19C23 16.8 24.8 15 27 15H37C39.2 15 41 16.8 41 19L39.5 26.5H24.5L23 19Z" fill="url(#glassGrad)" stroke="#7DD3FC" stroke-opacity="0.4" stroke-width="1"/>
        <rect x="24.5" y="26.5" width="15" height="12" rx="3" fill="#0F172A" stroke="#38BDF8" stroke-opacity="0.3" stroke-width="1"/>
        <path d="M24.5 38.5H39.5L40.8 46.5C41.1 48.3 39.7 50 37.8 50H26.2C24.3 50 22.9 48.3 23.2 46.5L24.5 38.5Z" fill="#0B1324" stroke="#7DD3FC" stroke-opacity="0.25" stroke-width="1"/>
        <line x1="23" y1="9.5" x2="28" y2="9.5" stroke="#E0F2FE" stroke-width="2" stroke-linecap="round"/>
        <line x1="36" y1="9.5" x2="41" y2="9.5" stroke="#E0F2FE" stroke-width="2" stroke-linecap="round"/>
        <line x1="23" y1="54.5" x2="28" y2="54.5" stroke="#38BDF8" stroke-width="1.8" stroke-linecap="round"/>
        <line x1="36" y1="54.5" x2="41" y2="54.5" stroke="#38BDF8" stroke-width="1.8" stroke-linecap="round"/>
      </svg>
    </div>
  `,
  iconSize: [42, 42],
  iconAnchor: [21, 21],
});

// ---------------------------------------------------------------------------
// Diccionario EN / ES
// ---------------------------------------------------------------------------
const DRIVER_TEXT = {
  es: {
    loadingAuth: 'Cargando cuenta de conductor...',
    portalTitle: 'VAYKO DRIVER',
    portalSubtitle: 'Portal de conductores',
    loginTab: 'Iniciar Sesión',
    signupTab: 'Crear Cuenta',
    fullName: 'Nombre completo',
    fullNamePlaceholder: 'Ej. Carlos Mendoza',
    vehicleLabel: 'Vehículo (Color/Marca)',
    vehiclePlaceholder: 'White Mazda 3',
    plateLabel: 'Placa',
    platePlaceholder: 'BT94756',
    phoneSmsLabel: 'Celular',
    profilePhotoReq: 'Foto de perfil (obligatoria)',
    vehiclePhotoReq: 'Foto del vehículo (obligatoria)',
    pickPhotoBtn: 'Elegir foto',
    photoSelected: 'Foto lista',
    identifierLabel: 'Correo electrónico o celular',
    identifierPlaceholder: 'tu@correo.com o 2035550199',
    passwordLabel: 'Contraseña',
    passwordPlaceholder: 'Mínimo 6 caracteres',
    confirmPasswordLabel: 'Confirmar contraseña',
    confirmPasswordPlaceholder: 'Repite tu contraseña',
    passwordsMismatch: 'Las contraseñas no coinciden.',
    passwordTooShort: 'La contraseña debe tener al menos 6 caracteres.',
    completeDriverFields: 'Completa nombre, vehículo, placa y celular.',
    photosRequiredSignup: 'Debes subir tu foto de perfil y la foto del vehículo para registrarte.',
    photosRequiredActive: 'Sube tu foto de perfil y la foto del vehículo en Ajustes para operar.',
    authFailed: 'No se pudo iniciar sesión.',
    processing: 'Procesando...',
    loginBtn: 'Entrar',
    signupBtn: 'Crear Cuenta',
    defaultDriver: 'Conductor Vayko',
    defaultVehicle: 'Vehículo Vayko',
    defaultPassenger: 'Pasajero Vayko',
    gpsSearching: 'GPS...',
    gpsLive: 'GPS activo',
    gpsApprox: 'GPS aprox.',
    online: 'EN LÍNEA',
    offline: 'OFFLINE',
    goOnlineBtn: 'Conectarme',
    goOfflineBtn: 'Desconectar',
    onlineHeadline: 'Estás en línea',
    onlineSubtext: 'Buscando viajes cerca de ti.',
    offlineHeadline: 'No estás en línea',
    offlineSubtext: 'Conéctate para recibir solicitudes.',
    enablePushTitle: 'Activar alertas en segundo plano',
    pushActiveBadge: 'Alertas activas',
    pushIosHint: 'En iPhone, primero agrega esta app a tu Pantalla de Inicio para recibir notificaciones.',
    pushMissingKey: 'Falta VITE_VAPID_PUBLIC_KEY en Vercel para suscribir este dispositivo.',
    myProfileTitle: 'Perfil y Vehículo',
    payoutMethodsSection: 'Cobros reales con Stripe Connect',
    payoutMethodsHint: 'Conecta tu cuenta bancaria o tarjeta de débito de forma segura en Stripe.',
    connectStripeBtn: 'Conectar cuenta en Stripe',
    manageStripeBtn: 'Gestionar / Actualizar en Stripe',
    connectingStripe: 'Abriendo Stripe...',
    stripeConnectedBadge: 'Stripe Connect activo',
    stripeNotConnectedWarning: 'Primero conecta tu cuenta bancaria o tarjeta en Stripe desde tu Perfil.',
    payoutMethodMissing: 'Stripe no conectado',
    configurePayoutBtn: 'Conectar',
    feeBreakdownLabel: 'Comisión por retiro',
    netReceiveLabel: 'Recibirás',
    requestedLabel: 'Monto solicitado',
    uploadingPhoto: 'Subiendo foto...',
    uploadPhotoErrorPrefix: 'Error al subir foto: ',
    cancel: 'Cancelar',
    saveChanges: 'Guardar',
    recenterTitle: 'Centrar mapa',
    activeTripHeader: 'VIAJE EN CURSO',
    availableRidesHeader: (count) => `SOLICITUDES (${count})`,
    completedCountLabel: 'Completados',
    yourEarnings: 'Tu ganancia',
    tipIncludedLabel: (tip) => `+$${Number(tip).toFixed(2)} propina`,
    paidStripe: 'Stripe',
    collectOnPickup: (amount) => `Cobrar $${amount}`,
    toPickupLive: 'A recogida',
    drivingToPickupBadge: 'En camino al pasajero',
    autoArriveHint: 'Se marcará "Llegué al punto" automáticamente al llegar.',
    arrivedAtPickupBadge: 'Llegué al punto',
    waitingPassengerLabel: 'Espera',
    waitTimerExpiredLabel: 'Tiempo agotado (5:00)',
    cancelNoShowBtn: (fee) => `No se presentó · Cobrar $${fee}`,
    pickupDone: 'A bordo',
    passengerOnBoard: 'En camino',
    calculating: '...',
    pickupToDropoff: 'Ruta total',
    navToPickup: 'Navegar a recogida',
    navToDropoff: 'Navegar a destino',
    goToPassengerBtn: 'Llegué al punto',
    startTripBtn: 'Iniciar Viaje',
    completeTripBtn: 'Terminar Viaje',
    cancelRideBtn: 'Cancelar',
    chatBtn: 'Chat',
    waitingRides: 'Esperando solicitudes...',
    offlineNotice: 'Estás offline. Conéctate para recibir viajes.',
    toPickupShort: 'Recogida',
    totalTripShort: 'Viaje',
    totalCombinedShort: 'Total',
    pickupLabel: 'Recogida',
    dropoffLabel: 'Destino',
    acceptRideBtn: 'Aceptar Viaje',
    declineRideBtn: 'Rechazar',
    newRequestPopupTitle: 'NUEVA SOLICITUD',
    secondsLeftLabel: (sec) => `${sec}s`,
    acceptanceRateLabel: (rate) => `Aceptación: ${rate}%`,
    originFallback: 'Origen no especificado',
    dropoffFallback: 'Destino no especificado',
    myLivePosPopup: 'Tu posición en vivo',
    pickupPopupPrefix: 'Recogida: ',
    dropoffPopupPrefix: 'Destino: ',
    earningsTitle: 'Tus Ganancias',
    tabDay: 'Hoy',
    tabWeek: 'Semana',
    tabMonth: 'Mes',
    availableBalanceLabel: 'Saldo disponible para retiro',
    tripsInPeriod: (count) =>
      count === 1 ? '1 viaje completado' : `${count} viajes completados`,
    todayBadge: 'HOY',
    destinationTypeLabel: 'Método de retiro',
    debitCardOption: 'Instantáneo (Débito)',
    bankAccountOption: 'Estándar (Banco)',
    payoutAmountLabel: 'Monto a enviar ($)',
    instantArrivalNote: 'Los retiros reales se procesan de forma segura a través de Stripe Connect.',
    sendingPayout: 'Enviando...',
    sendNowBtn: 'Enviar Ahora',
    payoutSuccessMsg: (amt, net, fee) =>
      `¡Enviado! Retiraste $${Number(amt).toFixed(2)} (comisión: $${Number(fee).toFixed(2)}, neto: $${Number(net).toFixed(2)}).`,
    invalidPayoutAmount: (minAmt) =>
      `Ingresa un monto mayor a $${Number(minAmt).toFixed(2)} y menor o igual a tu saldo disponible.`,
    ratePassengerTitle: 'Califica al pasajero',
    ratePassengerSubtitle: '¿Cómo fue tu experiencia con este pasajero?',
    passengerCommentPlaceholder: 'Nota opcional sobre el pasajero...',
    submitPassengerRatingBtn: 'Guardar calificación',
    skipRatingBtn: 'Omitir',
    menuTitle: 'Menú del conductor',
    menuAccountSection: 'Cuenta y configuración',
    logoutBtn: 'Cerrar sesión'
  },
  en: {
    loadingAuth: 'Loading driver account...',
    portalTitle: 'VAYKO DRIVER',
    portalSubtitle: 'Driver portal',
    loginTab: 'Sign In',
    signupTab: 'Create Account',
    fullName: 'Full name',
    fullNamePlaceholder: 'e.g. Carlos Mendoza',
    vehicleLabel: 'Vehicle (Color/Make)',
    vehiclePlaceholder: 'White Mazda 3',
    plateLabel: 'License plate',
    platePlaceholder: 'BT94756',
    phoneSmsLabel: 'Phone number',
    profilePhotoReq: 'Profile photo (required)',
    vehiclePhotoReq: 'Vehicle photo (required)',
    pickPhotoBtn: 'Choose photo',
    photoSelected: 'Photo ready',
    identifierLabel: 'Email or phone number',
    identifierPlaceholder: 'you@email.com or 2035550199',
    passwordLabel: 'Password',
    passwordPlaceholder: 'At least 6 characters',
    confirmPasswordLabel: 'Confirm password',
    confirmPasswordPlaceholder: 'Repeat your password',
    passwordsMismatch: 'Passwords do not match.',
    passwordTooShort: 'Password must be at least 6 characters.',
    completeDriverFields: 'Complete name, vehicle, plate, and phone.',
    photosRequiredSignup: 'Profile photo and vehicle photo are required to sign up.',
    photosRequiredActive: 'Add both profile and vehicle photos in Settings to go online.',
    authFailed: 'Could not sign in.',
    processing: 'Processing...',
    loginBtn: 'Sign In',
    signupBtn: 'Create Account',
    defaultDriver: 'Vayko Driver',
    defaultVehicle: 'Vayko Vehicle',
    defaultPassenger: 'Vayko Passenger',
    gpsSearching: 'GPS...',
    gpsLive: 'GPS live',
    gpsApprox: 'GPS approx.',
    online: 'ONLINE',
    offline: 'OFFLINE',
    goOnlineBtn: 'Go Online',
    goOfflineBtn: 'Go Offline',
    onlineHeadline: "You're online",
    onlineSubtext: 'Looking for rides near you.',
    offlineHeadline: "You're offline",
    offlineSubtext: 'Go online to start receiving requests.',
    enablePushTitle: 'Enable background push alerts',
    pushActiveBadge: 'Alerts active',
    pushIosHint: 'On iPhone, add this app to your Home Screen first to enable push notifications.',
    pushMissingKey: 'Missing VITE_VAPID_PUBLIC_KEY in Vercel to subscribe this device.',
    myProfileTitle: 'Profile & Vehicle',
    payoutMethodsSection: 'Real payouts via Stripe Connect',
    payoutMethodsHint: 'Securely connect your bank account or debit card on Stripe.',
    connectStripeBtn: 'Connect Stripe Account',
    manageStripeBtn: 'Manage / Update on Stripe',
    connectingStripe: 'Opening Stripe...',
    stripeConnectedBadge: 'Stripe Connect active',
    stripeNotConnectedWarning: 'Please connect your bank or debit card on Stripe in your Profile first.',
    payoutMethodMissing: 'Stripe not connected',
    configurePayoutBtn: 'Connect',
    feeBreakdownLabel: 'Cash-out fee',
    netReceiveLabel: 'You receive',
    requestedLabel: 'Requested amount',
    uploadingPhoto: 'Uploading photo...',
    uploadPhotoErrorPrefix: 'Photo upload error: ',
    cancel: 'Cancel',
    saveChanges: 'Save',
    recenterTitle: 'Center map',
    activeTripHeader: 'ACTIVE TRIP',
    availableRidesHeader: (count) => `REQUESTS (${count})`,
    completedCountLabel: 'Completed',
    yourEarnings: 'Your earnings',
    tipIncludedLabel: (tip) => `+$${Number(tip).toFixed(2)} tip`,
    paidStripe: 'Stripe',
    collectOnPickup: (amount) => `Collect $${amount}`,
    toPickupLive: 'To pickup',
    drivingToPickupBadge: 'Driving to passenger',
    autoArriveHint: 'Will automatically mark "Arrived at pickup" when you arrive.',
    arrivedAtPickupBadge: 'Arrived at pickup',
    waitingPassengerLabel: 'Wait',
    waitTimerExpiredLabel: 'Wait time expired (5:00)',
    cancelNoShowBtn: (fee) => `No-show · Charge $${fee}`,
    pickupDone: 'On board',
    passengerOnBoard: 'En route',
    calculating: '...',
    pickupToDropoff: 'Total route',
    navToPickup: 'Navigate to pickup',
    navToDropoff: 'Navigate to dropoff',
    goToPassengerBtn: 'Arrived at pickup',
    startTripBtn: 'Start Trip',
    completeTripBtn: 'End Trip',
    cancelRideBtn: 'Cancel',
    chatBtn: 'Chat',
    waitingRides: 'Waiting for requests...',
    offlineNotice: 'You are offline. Go online to receive rides.',
    toPickupShort: 'Pickup',
    totalTripShort: 'Trip',
    totalCombinedShort: 'Total',
    pickupLabel: 'Pickup',
    dropoffLabel: 'Dropoff',
    acceptRideBtn: 'Accept Ride',
    declineRideBtn: 'Decline',
    newRequestPopupTitle: 'NEW REQUEST',
    secondsLeftLabel: (sec) => `${sec}s`,
    acceptanceRateLabel: (rate) => `Acceptance: ${rate}%`,
    originFallback: 'Pickup not specified',
    dropoffFallback: 'Dropoff not specified',
    myLivePosPopup: 'Your live location',
    pickupPopupPrefix: 'Pickup: ',
    dropoffPopupPrefix: 'Dropoff: ',
    earningsTitle: 'Your Earnings',
    tabDay: 'Today',
    tabWeek: 'Week',
    tabMonth: 'Month',
    availableBalanceLabel: 'Available to cash out',
    tripsInPeriod: (count) =>
      count === 1 ? '1 completed trip' : `${count} completed trips`,
    todayBadge: 'TODAY',
    destinationTypeLabel: 'Payout method',
    debitCardOption: 'Instant (Debit)',
    bankAccountOption: 'Standard (Bank)',
    payoutAmountLabel: 'Amount to send ($)',
    instantArrivalNote: 'Real payouts are securely processed through Stripe Connect.',
    sendingPayout: 'Sending...',
    sendNowBtn: 'Cash Out Now',
    payoutSuccessMsg: (amt, net, fee) =>
      `Sent! Requested $${Number(amt).toFixed(2)} (fee: $${Number(fee).toFixed(2)}, net: $${Number(net).toFixed(2)}).`,
    invalidPayoutAmount: (minAmt) =>
      `Enter an amount greater than $${Number(minAmt).toFixed(2)} up to your available balance.`,
    ratePassengerTitle: 'Rate the passenger',
    ratePassengerSubtitle: 'How was your trip with this passenger?',
    passengerCommentPlaceholder: 'Optional note about passenger...',
    submitPassengerRatingBtn: 'Save rating',
    skipRatingBtn: 'Skip',
    menuTitle: 'Driver menu',
    menuAccountSection: 'Account & settings',
    logoutBtn: 'Sign out'
  }
};

// ---------------------------------------------------------------------------
// Funciones auxiliares (Fechas CT, Push, tarifas, formato, rutas OSRM e imágenes)
// ---------------------------------------------------------------------------
const getDayKeyInTZ = (dateInput = new Date(), timeZone = BUSINESS_TIMEZONE) => {
  const dt = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
};

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

const playNewRequestTone = () => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [659.25, 880, 1174.66].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const start = ctx.currentTime + idx * 0.13;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.22, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    });
    if (navigator.vibrate) navigator.vibrate([220, 100, 220]);
  } catch {}
};

const calcDriverEarnings = (ride) => {
  const gross = Number(ride?.fare ?? ride?.price ?? 0) || 0;
  const tip = Number(ride?.tip ?? 0) || 0;
  return +(gross * DRIVER_SHARE + tip).toFixed(2);
};

const calcNoShowFee = (ride) => {
  const gross = Number(ride?.fare ?? ride?.price ?? 0) || 0;
  return +Math.min(15, Math.max(5, gross * 0.25)).toFixed(2);
};

const formatCountdown = (secs) => {
  const safe = Math.max(0, Math.floor(Number(secs) || 0));
  const m = String(Math.floor(safe / 60)).padStart(2, '0');
  const s = String(safe % 60).padStart(2, '0');
  return `${m}:${s}`;
};

const formatFullPhone = (rawPhone, countryCode = '1') => {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10 && countryCode === '1') return `1${digits}`;
  if (digits.startsWith(countryCode) && digits.length > 10) return digits;
  return `${countryCode}${digits}`;
};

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
  return +(R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x))).toFixed(2);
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

const prepareImageBlob = async (file) => {
  if (!file) throw new Error('No se seleccionó ningún archivo.');

  try {
    const objectUrl = URL.createObjectURL(file);
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = objectUrl;
    });

    const maxDim = 1080;
    let { width, height } = img;
    if (width > maxDim || height > maxDim) {
      if (width > height) {
        height = Math.round((height * maxDim) / width);
        width = maxDim;
      } else {
        width = Math.round((width * maxDim) / height);
        height = maxDim;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, width, height);
    URL.revokeObjectURL(objectUrl);

    const jpegBlob = await new Promise((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.85)
    );

    if (jpegBlob && jpegBlob.size > 0) {
      return { blob: jpegBlob, ext: 'jpg', contentType: 'image/jpeg' };
    }
  } catch {}

  const buffer = await file.arrayBuffer();
  if (!buffer || buffer.byteLength === 0) {
    throw new Error('La foto está vacía o aún descargándose de iCloud. Intenta de nuevo.');
  }

  const fallbackType = file.type || 'image/jpeg';
  const fallbackExt = (file.name.split('.').pop() || 'jpg').toLowerCase();
  return {
    blob: new Blob([buffer], { type: fallbackType }),
    ext: fallbackExt,
    contentType: fallbackType
  };
};

// ---------------------------------------------------------------------------
// Componente principal
// ---------------------------------------------------------------------------
export default function App() {
  // Idioma
  const [lang, setLang] = useState(() => {
    const saved = localStorage.getItem('vayko_driver_lang') || localStorage.getItem('transy_driver_lang');
    if (saved === 'en' || saved === 'es') return saved;
    return navigator.language?.toLowerCase().startsWith('es') ? 'es' : 'en';
  });
  const t = DRIVER_TEXT[lang];

  const changeLang = (nextLang) => {
    setLang(nextLang);
    localStorage.setItem('vayko_driver_lang', nextLang);
  };

  // Corte de día automático en zona horaria de Connecticut (reinicia a $0.00 a medianoche)
  const [currentDayKey, setCurrentDayKey] = useState(() => getDayKeyInTZ(new Date()));

  useEffect(() => {
    const interval = setInterval(() => {
      const nextKey = getDayKeyInTZ(new Date());
      setCurrentDayKey((prev) => (prev !== nextKey ? nextKey : prev));
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  // Sesión y formulario de acceso/registro
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword] = useState(false);
  const [showConfirmPassword] = useState(false);
  const [regName, setRegName] = useState('');
  const [regCountry] = useState('1');
  const [regPhone, setRegPhone] = useState('');
  const [regVehicle] = useState('');
  const [regPlate, setRegPlate] = useState('');
  const [regProfilePhotoFile, setRegProfilePhotoFile] = useState(null);
  const [regProfilePhotoPreview, setRegProfilePhotoPreview] = useState('');
  const [regVehiclePhotoFile, setRegVehiclePhotoFile] = useState(null);
  const [, setRegVehiclePhotoPreview] = useState('');

  // Onboarding por pasos (1..4) y documentos legales
  const [signupStep, setSignupStep] = useState(1);
  const [regDob, setRegDob] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regLicenseNumber, setRegLicenseNumber] = useState('');
  const [regLicenseState, setRegLicenseState] = useState('CT');
  const [regLicenseExpiry, setRegLicenseExpiry] = useState('');
  const [regLicenseFrontFile, setRegLicenseFrontFile] = useState(null);
  const [regLicenseBackFile, setRegLicenseBackFile] = useState(null);
  const [regBackgroundConsent, setRegBackgroundConsent] = useState(false);

  const [regVehicleMake, setRegVehicleMake] = useState('');
  const [regVehicleModel, setRegVehicleModel] = useState('');
  const [regVehicleYear, setRegVehicleYear] = useState('');
  const [regVehicleColor, setRegVehicleColor] = useState('');
  const [regRegistrationFile, setRegRegistrationFile] = useState(null);
  const [regInsuranceFile, setRegInsuranceFile] = useState(null);
  const [regInsuranceExpiry, setRegInsuranceExpiry] = useState('');

  const [authError, setAuthError] = useState('');
  const [submittingAuth, setSubmittingAuth] = useState(false);

  // Menú desplegable de 3 rayas, perfil y edición del conductor
  const [showDriverMenu, setShowDriverMenu] = useState(false);
  const [driverProfile, setDriverProfile] = useState(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [editCountry, setEditCountry] = useState('1');
  const [editLocalPhone, setEditLocalPhone] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [connectingStripe, setConnectingStripe] = useState(false);

  // Notificaciones Push en segundo plano
  const [pushReady, setPushReady] = useState(false);
  const [pushNotice, setPushNotice] = useState('');

  // Chat en vivo con el pasajero y contador de no leídos
  const [showChatModal, setShowChatModal] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);

  // Calificación al pasajero al completar viaje
  const [ratingTargetRide, setRatingTargetRide] = useState(null);
  const [passengerStars, setPassengerStars] = useState(5);
  const [passengerNote, setPassengerNote] = useState('');
  const [savingPassengerRating, setSavingPassengerRating] = useState(false);

  // Ganancias y retiros
  const [showEarningsModal, setShowEarningsModal] = useState(false);
  const [earningsPeriod, setEarningsPeriod] = useState('day');
  const [payouts, setPayouts] = useState([]);
  const [payoutDestinationType, setPayoutDestinationType] = useState('debit_card');
  const [payoutAmount, setPayoutAmount] = useState('');
  const [sendingPayout, setSendingPayout] = useState(false);
  const [payoutMessage, setPayoutMessage] = useState('');
  const [payoutError, setPayoutError] = useState('');

  // Estado operativo, viajes, cronómetro de espera y GPS
  const [isOnline, setIsOnline] = useState(() => {
    const saved = localStorage.getItem('vayko_driver_online') ?? localStorage.getItem('transy_driver_online');
    return saved !== '0';
  });
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(false);
  const [dbError, setDbError] = useState(null);
  const [gpsStatus, setGpsStatus] = useState(() => DRIVER_TEXT.es.gpsSearching);
  const [driverCoords, setDriverCoords] = useState(DEFAULT_COORDS);
  const [tripMetrics, setTripMetrics] = useState({
    pickupLeg: null,
    tripLeg: null,
  });
  const [metricsByRideId, setMetricsByRideId] = useState({});
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Ventana emergente de 20 segundos para ofertas de viaje e índice de aceptación
  const [declinedRideIds, setDeclinedRideIds] = useState([]);
  const [offerSecondsLeft, setOfferSecondsLeft] = useState(OFFER_TIMEOUT_SECONDS);
  const activeOfferRideIdRef = useRef('');
  const expiredOfferRideIdRef = useRef('');

  // Estado interactivo del bottom sheet: 'compact' (bajo) o 'expanded' (alto)
  const [sheetState, setSheetState] = useState('compact');
  const dragStartYRef = useRef(null);
  const dragMovedRef = useRef(false);

  // Referencias del mapa Leaflet y control de eventos
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const driverMarkerRef = useRef(null);
  const routeLayerRef = useRef(null);
  const lastDrawnGeomKeyRef = useRef('');
  const lastFittedStageKeyRef = useRef('');
  const lastBoundsRef = useRef(null);
  const knownPendingIdsRef = useRef(new Set());
  const autoArrivedRideIdRef = useRef('');

  // Limpieza segura de Leaflet para que no quede el punto/mapa detrás del login
  const cleanupDriverMap = () => {
    if (mapInstanceRef.current) {
      try {
        mapInstanceRef.current.remove();
      } catch {}
      mapInstanceRef.current = null;
    }
    driverMarkerRef.current = null;
    routeLayerRef.current = null;
    lastDrawnGeomKeyRef.current = '';
    lastFittedStageKeyRef.current = '';
    lastBoundsRef.current = null;
  };

  // Gestos y toque en el tirador del bottom sheet para bajar o desplegar
  const handleGripPointerDown = (e) => {
    dragStartYRef.current = e.clientY;
    dragMovedRef.current = false;
  };

  const handleGripPointerMove = (e) => {
    if (dragStartYRef.current === null) return;
    const deltaY = e.clientY - dragStartYRef.current;
    if (Math.abs(deltaY) > 12) {
      dragMovedRef.current = true;
    }
    if (deltaY > 28) {
      setSheetState('compact');
      dragStartYRef.current = null;
    } else if (deltaY < -28) {
      setSheetState('expanded');
      dragStartYRef.current = null;
    }
  };

  const handleGripPointerUp = () => {
    if (!dragMovedRef.current && dragStartYRef.current !== null) {
      setSheetState((prev) => (prev === 'compact' ? 'expanded' : 'compact'));
    }
    dragStartYRef.current = null;
    dragMovedRef.current = false;
  };

  // -------------------------------------------------------------------------
  // Efectos: Sesión, Push, perfil, viajes, retiros y GPS
  // -------------------------------------------------------------------------
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      if (!newSession) {
        cleanupDriverMap();
      }
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session?.user) {
      cleanupDriverMap();
    }
  }, [session?.user?.id]);

  const registerDriverPush = async (interactive = false) => {
    setPushNotice('');
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        if (interactive) setPushNotice(t.pushIosHint);
        return;
      }

      if (!vapidPublicKey) {
        if (interactive) setPushNotice(t.pushMissingKey);
        return;
      }

      if (Notification.permission === 'default' && !interactive) return;

      const permission =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission();

      if (permission !== 'granted') {
        if (interactive) setPushNotice(t.pushIosHint);
        return;
      }

      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;

      let sub = await reg.pushManager.getSubscription();
      if (sub && interactive) {
        await sub.unsubscribe();
        sub = null;
      }
      if (!sub && vapidPublicKey) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey)
        });
      }

      if (sub && session?.user?.id) {
        const jsonSub = sub.toJSON();
        const { error: upsertErr } = await supabase.from('push_subscriptions').upsert(
          {
            user_id: session.user.id,
            app_role: 'driver',
            endpoint: jsonSub.endpoint,
            p256dh: jsonSub.keys?.p256dh || '',
            auth: jsonSub.keys?.auth || '',
            updated_at: new Date().toISOString()
          },
          { onConflict: 'endpoint' }
        );

        if (upsertErr) throw upsertErr;
        setPushReady(true);
      }
    } catch (err) {
      console.error('Error registrando push en driver:', err);
      setPushNotice(err?.message || 'Error al registrar notificaciones push.');
    }
  };

  useEffect(() => {
    if (session?.user?.id) {
      registerDriverPush(false);
    }
  }, [session?.user?.id]);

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
      if (!data.photo_url || !data.vehicle_photo_url) {
        setEditingProfile(true);
      }
    } else {
      const fallbackProfile = {
        id: userId,
        full_name: userMeta.full_name || t.defaultDriver,
        phone: userMeta.phone || '',
        email: userMeta.email || '',
        vehicle: userMeta.vehicle || t.defaultVehicle,
        plate: userMeta.plate || 'CT',
        photo_url: userMeta.photo_url || '',
        vehicle_photo_url: userMeta.vehicle_photo_url || '',
        rides_offered: 0,
        rides_accepted: 0,
        rides_declined: 0,
        acceptance_rate: 100
      };
      const { data: inserted } = await supabase
        .from('drivers')
        .upsert(fallbackProfile)
        .select()
        .single();
      const activeProf = inserted || fallbackProfile;
      setDriverProfile(activeProf);
      syncPhoneEditorFields(activeProf.phone);
      if (!activeProf.photo_url || !activeProf.vehicle_photo_url) {
        setEditingProfile(true);
      }
    }
  };

  const fetchPayouts = async (uid) => {
    if (!uid) return;
    try {
      const { data } = await supabase
        .from('driver_payouts')
        .select('*')
        .eq('driver_id', uid)
        .order('created_at', { ascending: false });
      if (Array.isArray(data)) setPayouts(data);
    } catch {}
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
      const list = data || [];
      const pendingList = list.filter((r) => ['pending', 'requested'].includes(r.status));
      if (knownPendingIdsRef.current.size > 0 && isOnline) {
        const hasNewPending = pendingList.some((r) => !knownPendingIdsRef.current.has(r.id));
        if (hasNewPending) {
          playNewRequestTone();
        }
      }
      knownPendingIdsRef.current = new Set(pendingList.map((r) => r.id));
      setRides(list);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (!session?.user) return;
    loadDriverProfile(session.user.id, session.user.user_metadata);
    fetchRides();
    fetchPayouts(session.user.id);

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
        setGpsStatus(t.gpsLive);
      },
      () => {
        setGpsStatus(t.gpsApprox);
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 12000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [session?.user?.id, lang]);

  // Sincronizar estado en línea y ubicación GPS del conductor en `public.drivers`
  useEffect(() => {
    if (!session?.user?.id) return;
    const [lat, lng] = Array.isArray(driverCoords) ? driverCoords : [];

    const payload = {
      is_online: Boolean(isOnline),
      last_seen: new Date().toISOString()
    };

    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      payload.current_lat = lat;
      payload.current_lng = lng;
    }

    supabase
      .from('drivers')
      .update(payload)
      .eq('id', session.user.id)
      .then(({ error }) => {
        if (error) {
          console.error('Error sincronizando estado/GPS en drivers:', error.message);
        }
      });
  }, [session?.user?.id, isOnline, driverCoords?.[0], driverCoords?.[1]]);

  useEffect(() => {
    if (mapInstanceRef.current) {
      const timer = setTimeout(() => {
        mapInstanceRef.current?.invalidateSize();
      }, 220);
      return () => clearTimeout(timer);
    }
  }, [sheetState]);

  // -------------------------------------------------------------------------
  // Acciones de perfil, fotos, Stripe Connect, ganancias, aceptación y viaje
  // -------------------------------------------------------------------------
  const recordAcceptanceStat = async (acceptedFlag) => {
    if (!session?.user?.id) return;
    const prevOffered = Number(driverProfile?.rides_offered ?? 0) || 0;
    const prevAccepted = Number(driverProfile?.rides_accepted ?? 0) || 0;
    const prevDeclined = Number(driverProfile?.rides_declined ?? 0) || 0;

    const nextOffered = prevOffered + 1;
    const nextAccepted = acceptedFlag ? prevAccepted + 1 : prevAccepted;
    const nextDeclined = acceptedFlag ? prevDeclined : prevDeclined + 1;
    const nextRate =
      nextOffered > 0 ? Math.round((nextAccepted / nextOffered) * 100) : 100;

    setDriverProfile((prev) =>
      prev
        ? {
            ...prev,
            rides_offered: nextOffered,
            rides_accepted: nextAccepted,
            rides_declined: nextDeclined,
            acceptance_rate: nextRate
          }
        : prev
    );

    try {
      await supabase
        .from('drivers')
        .update({
          rides_offered: nextOffered,
          rides_accepted: nextAccepted,
          rides_declined: nextDeclined,
          acceptance_rate: nextRate
        })
        .eq('id', session.user.id);
    } catch {}
  };

  const handleDeclineOffer = async (rideObj, reason = 'declined') => {
    if (!rideObj?.id) return;
    setDeclinedRideIds((prev) => (prev.includes(rideObj.id) ? prev : [...prev, rideObj.id]));
    await recordAcceptanceStat(false);
    if (reason === 'timeout') {
      playNewRequestTone();
    }
  };

  const uploadDriverAsset = async (uid, file, prefix) => {
    const { blob, ext, contentType } = await prepareImageBlob(file);
    const filePath = `${uid}/${prefix}-${Date.now()}.${ext}`;

    const { error: uploadErr } = await supabase.storage
      .from('driver-photos')
      .upload(filePath, blob, {
        upsert: true,
        contentType,
        cacheControl: '3600'
      });

    if (uploadErr) throw uploadErr;

    const { data: publicData } = supabase.storage
      .from('driver-photos')
      .getPublicUrl(filePath);

    return publicData.publicUrl;
  };

  const handleConnectStripe = async () => {
    if (!session?.user?.id) return;
    setConnectingStripe(true);
    setDbError(null);

    try {
      const res = await fetch('/api/create-connect-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          driver_id: session.user.id,
          email: driverProfile?.email || session.user.email || '',
          return_url: window.location.origin
        })
      });

      const data = await res.json();
      if (!res.ok || !data?.url) {
        throw new Error(data?.error || 'No se pudo iniciar la conexión con Stripe.');
      }

      if (data.stripe_account_id) {
        setDriverProfile((prev) =>
          prev ? { ...prev, stripe_account_id: data.stripe_account_id } : prev
        );
      }

      window.location.href = data.url;
    } catch (err) {
      setDbError(err?.message || 'Error conectando con Stripe.');
    } finally {
      setConnectingStripe(false);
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
        const fullPhone = formatFullPhone(regPhone, regCountry);
        const vehicleSummary = [regVehicleColor, regVehicleYear, regVehicleMake, regVehicleModel]
          .filter(Boolean)
          .join(' ')
          .trim() || regVehicle.trim();

        if (!regName.trim() || !regDob || !regAddress.trim() || !fullPhone) {
          throw new Error('Completa tus datos personales en el Paso 1.');
        }
        if (!regProfilePhotoFile) {
          throw new Error('Sube tu foto de perfil en el Paso 1.');
        }
        if (
          !regLicenseNumber.trim() ||
          !regLicenseExpiry ||
          !regLicenseFrontFile ||
          !regLicenseBackFile ||
          !regBackgroundConsent
        ) {
          throw new Error('Completa tu licencia, fotos y consentimiento en el Paso 2.');
        }
        if (
          !regVehicleMake.trim() ||
          !regVehicleModel.trim() ||
          !regVehicleYear ||
          !regPlate.trim() ||
          !regVehiclePhotoFile ||
          !regRegistrationFile ||
          !regInsuranceFile ||
          !regInsuranceExpiry
        ) {
          throw new Error('Completa los datos y documentos del vehículo en el Paso 3.');
        }
        if (password.length < 6) {
          throw new Error(t.passwordTooShort);
        }
        if (password !== confirmPassword) {
          throw new Error(t.passwordsMismatch);
        }

        const emailVal = identifier.includes('@') ? identifier.trim() : '';

        const { data, error } = await supabase.auth.signUp({
          email: authEmail,
          password,
          options: {
            data: {
              full_name: regName.trim(),
              phone: fullPhone,
              email: emailVal,
              vehicle: vehicleSummary,
              plate: regPlate.trim().toUpperCase()
            }
          }
        });
        if (error) throw error;

        if (data?.user) {
          const uid = data.user.id;
          const [
            avatarUrl,
            vehicleUrl,
            licenseFrontUrl,
            licenseBackUrl,
            registrationUrl,
            insuranceUrl
          ] = await Promise.all([
            uploadDriverAsset(uid, regProfilePhotoFile, 'avatar'),
            uploadDriverAsset(uid, regVehiclePhotoFile, 'vehicle'),
            uploadDriverAsset(uid, regLicenseFrontFile, 'license-front'),
            uploadDriverAsset(uid, regLicenseBackFile, 'license-back'),
            uploadDriverAsset(uid, regRegistrationFile, 'registration'),
            uploadDriverAsset(uid, regInsuranceFile, 'insurance')
          ]);

          await supabase.auth.updateUser({
            data: {
              photo_url: avatarUrl,
              vehicle_photo_url: vehicleUrl
            }
          });

          await supabase.from('drivers').upsert({
            id: uid,
            full_name: regName.trim(),
            phone: fullPhone,
            email: emailVal,
            dob: regDob,
            address: regAddress.trim(),
            license_number: regLicenseNumber.trim().toUpperCase(),
            license_state: regLicenseState.trim().toUpperCase() || 'CT',
            license_expiry: regLicenseExpiry,
            license_front_url: licenseFrontUrl,
            license_back_url: licenseBackUrl,
            background_consent: true,
            background_status: 'pending',
            verification_status: 'pending',
            vehicle: vehicleSummary,
            vehicle_make: regVehicleMake.trim(),
            vehicle_model: regVehicleModel.trim(),
            vehicle_year: Number(regVehicleYear) || null,
            vehicle_color: regVehicleColor.trim(),
            plate: regPlate.trim().toUpperCase(),
            photo_url: avatarUrl,
            vehicle_photo_url: vehicleUrl,
            registration_url: registrationUrl,
            insurance_url: insuranceUrl,
            insurance_expiry: regInsuranceExpiry
          });
        }
      }
    } catch (err) {
      setAuthError(err.message || t.authFailed);
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handleLogout = async () => {
    cleanupDriverMap();
    await supabase.auth.signOut();
    setDriverProfile(null);
    setRides([]);
    setPayouts([]);
    setDeclinedRideIds([]);
    setShowChatModal(false);
    setUnreadChatCount(0);
    setShowEarningsModal(false);
    setShowDriverMenu(false);
    setEditingProfile(false);
    setRatingTargetRide(null);
    setPassword('');
    setConfirmPassword('');
    setSignupStep(1);
  };

  const handlePhotoUpload = async (e, kind = 'avatar') => {
    const file = e.target.files?.[0];
    if (!file || !session?.user) return;
    setUploadingPhoto(true);
    setDbError(null);

    try {
      const publicUrl = await uploadDriverAsset(session.user.id, file, kind);
      const fieldName = kind === 'vehicle' ? 'vehicle_photo_url' : 'photo_url';

      const { data: updated, error: updateErr } = await supabase
        .from('drivers')
        .update({ [fieldName]: publicUrl })
        .eq('id', session.user.id)
        .select()
        .single();

      if (updateErr) throw updateErr;
      setDriverProfile(updated);
    } catch (err) {
      setDbError(t.uploadPhotoErrorPrefix + err.message);
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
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

  const hasMandatoryPhotos = Boolean(
    driverProfile?.photo_url && driverProfile?.vehicle_photo_url
  );

  const toggleOnline = () => {
    if (!isOnline && !hasMandatoryPhotos) {
      setDbError(t.photosRequiredActive);
      setEditingProfile(true);
      return;
    }
    setDbError(null);
    const next = !isOnline;
    setIsOnline(next);
    localStorage.setItem('vayko_driver_online', next ? '1' : '0');
  };

  const userId = session?.user?.id;

  const myCompletedRides = useMemo(
    () =>
      rides.filter(
        (r) => r.status === 'completed' && (!r.driver_id || r.driver_id === userId)
      ),
    [rides, userId]
  );

  const computedAcceptanceRate = useMemo(() => {
    if (typeof driverProfile?.acceptance_rate === 'number') {
      return Math.round(driverProfile.acceptance_rate);
    }
    const offered = Number(driverProfile?.rides_offered ?? 0) || 0;
    const accepted = Number(driverProfile?.rides_accepted ?? 0) || 0;
    if (offered <= 0) return 100;
    return Math.round((accepted / offered) * 100);
  }, [driverProfile?.acceptance_rate, driverProfile?.rides_offered, driverProfile?.rides_accepted]);

  // Ganancias filtradas por día de Connecticut (reinicia automáticamente a $0.00 cada nuevo día)
  const earningsBreakdown = useMemo(() => {
    const now = new Date();
    const startOfWeek = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - now.getDay()
    );
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const sumRides = (filterFn) => {
      const list = myCompletedRides.filter((r) => {
        const rawDate = r.completed_at || r.updated_at || r.created_at;
        if (!rawDate) return false;
        const dt = new Date(rawDate);
        if (Number.isNaN(dt.getTime())) return false;
        return filterFn(dt, rawDate);
      });
      return {
        amount: +list.reduce((acc, item) => acc + calcDriverEarnings(item), 0).toFixed(2),
        count: list.length
      };
    };

    return {
      day: sumRides((_dt, rawDate) => getDayKeyInTZ(rawDate) === currentDayKey),
      week: sumRides((dt) => dt >= startOfWeek),
      month: sumRides((dt) => dt >= startOfMonth),
      allTime: +myCompletedRides
        .reduce((acc, item) => acc + calcDriverEarnings(item), 0)
        .toFixed(2)
    };
  }, [myCompletedRides, currentDayKey]);

  const totalWithdrawn = useMemo(
    () =>
      +payouts
        .filter((p) => p.status !== 'failed')
        .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
        .toFixed(2),
    [payouts]
  );

  const availableBalance = Math.max(
    0,
    +(earningsBreakdown.allTime - totalWithdrawn).toFixed(2)
  );

  const activePayoutFee =
    payoutDestinationType === 'debit_card' ? INSTANT_DEBIT_FEE : BANK_PAYOUT_FEE;
  const parsedPayoutAmount = +(Number(payoutAmount) || 0).toFixed(2);
  const netPayoutAmount = Math.max(0, +(parsedPayoutAmount - activePayoutFee).toFixed(2));
  const hasStripeConnected = Boolean(driverProfile?.stripe_account_id);

  const handleInstantCashout = async (e) => {
    e.preventDefault();
    setPayoutError('');
    setPayoutMessage('');

    if (!hasStripeConnected) {
      setPayoutError(t.stripeNotConnectedWarning);
      return;
    }

    if (
      !parsedPayoutAmount ||
      parsedPayoutAmount <= activePayoutFee ||
      parsedPayoutAmount > availableBalance
    ) {
      setPayoutError(t.invalidPayoutAmount(activePayoutFee));
      return;
    }

    const payoutMethod = payoutDestinationType === 'debit_card' ? 'instant' : 'standard';
    setSendingPayout(true);

    try {
      const res = await fetch('/api/cashout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          driver_id: session.user.id,
          amount: parsedPayoutAmount,
          fee: activePayoutFee,
          method: payoutMethod
        })
      });

      const cashoutData = await res.json();
      if (!res.ok) {
        throw new Error(cashoutData?.error || 'No se pudo procesar el retiro en Stripe.');
      }

      const { data: inserted, error } = await supabase
        .from('driver_payouts')
        .insert([
          {
            driver_id: session.user.id,
            amount: parsedPayoutAmount,
            fee: activePayoutFee,
            net_amount: netPayoutAmount,
            destination_type: payoutDestinationType,
            method: payoutMethod,
            status: 'paid'
          }
        ])
        .select()
        .single();

      if (error) throw error;

      const newRecord = inserted || {
        id: String(Date.now()),
        driver_id: session.user.id,
        amount: parsedPayoutAmount,
        fee: activePayoutFee,
        net_amount: netPayoutAmount,
        destination_type: payoutDestinationType,
        method: payoutMethod,
        status: 'paid',
        created_at: new Date().toISOString()
      };

      setPayouts((prev) => [newRecord, ...prev]);
      setPayoutAmount('');
      setPayoutMessage(
        t.payoutSuccessMsg(parsedPayoutAmount, netPayoutAmount, activePayoutFee)
      );
    } catch (err) {
      setPayoutError(err.message || 'No se pudo procesar el retiro.');
    } finally {
      setSendingPayout(false);
    }
  };

  const getPickupText = (r) =>
    r?.pickup_address ||
    r?.origin_address ||
    r?.pickup_location ||
    r?.pickup ||
    r?.origin ||
    t.originFallback;

  const getDropoffText = (r) =>
    r?.dropoff_address ||
    r?.destination_address ||
    r?.dropoff_location ||
    r?.dropoff ||
    r?.destination ||
    t.dropoffFallback;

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

  const formatLegSummary = (leg, rideFallbackMiles = 0, rideFallbackMin = 0) => {
    const miles = Number(leg?.miles ?? rideFallbackMiles ?? 0);
    const minutes = Number(leg?.minutes ?? rideFallbackMin ?? 0);
    if (miles > 0 || minutes > 0) {
      const parts = [];
      if (miles > 0) parts.push(`${miles.toFixed(1)} mi`);
      if (minutes > 0) parts.push(`${Math.round(minutes)} min`);
      return parts.join(' · ');
    }
    return null;
  };

  const formatRideTripSummary = (ride, fallbackLeg = null) => {
    const summary = formatLegSummary(
      fallbackLeg,
      ride?.distance_miles,
      ride?.duration_min
    );
    if (summary) return summary;
    return [ride?.distance_text, ride?.duration_text].filter(Boolean).join(' · ');
  };

  const renderPaymentBadge = (ride) => {
    const isStripePaid = ride?.payment_method === 'stripe' && ride?.payment_status === 'paid';
    if (isStripePaid) {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/40">
          <CreditCard className="w-3.5 h-3.5" />
          {t.paidStripe}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
        <Banknote className="w-3.5 h-3.5" />
        {t.collectOnPickup(Number(ride?.fare ?? ride?.price ?? 0).toFixed(2))}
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

  const handleRecenterMap = () => {
    if (!mapInstanceRef.current) return;
    if (lastBoundsRef.current) {
      mapInstanceRef.current.fitBounds(lastBoundsRef.current, {
        paddingTopLeft: [36, 120],
        paddingBottomRight: [36, 250],
        maxZoom: 15,
        animate: true
      });
    } else if (Array.isArray(driverCoords) && driverCoords.length === 2) {
      mapInstanceRef.current.flyTo(driverCoords, 15, {
        animate: true,
        duration: 0.75
      });
    }
  };

  const resetDriverTripMap = () => {
    autoArrivedRideIdRef.current = '';
    lastDrawnGeomKeyRef.current = '';
    lastFittedStageKeyRef.current = '';
    lastBoundsRef.current = null;
    setShowChatModal(false);
    setUnreadChatCount(0);
    setSheetState('compact');
    setTripMetrics({ pickupLeg: null, tripLeg: null });
    if (routeLayerRef.current) {
      routeLayerRef.current.clearLayers();
    }
    if (mapInstanceRef.current && Array.isArray(driverCoords) && driverCoords.length === 2) {
      mapInstanceRef.current.setView(driverCoords, 14, { animate: true });
    }
  };

  // -------------------------------------------------------------------------
  // Mapa (ArcGIS World Dark Gray Base), rutas OSRM, llegada automática y reloj
  // -------------------------------------------------------------------------
  const activeRide = rides.find(
    (r) =>
      ['accepted', 'arrived', 'in_progress'].includes(r.status) &&
      (!r.driver_id || r.driver_id === userId)
  );

  // Mantener pantalla encendida (Screen Wake Lock) y refrescar al volver a la app
  useEffect(() => {
    if (!session?.user?.id || (!isOnline && !activeRide)) return;

    let wakeLock = null;
    let cancelled = false;

    const requestLock = async () => {
      try {
        if ('wakeLock' in navigator && document.visibilityState === 'visible') {
          wakeLock = await navigator.wakeLock.request('screen');
        }
      } catch {}
    };

    const refreshLocationOnResume = () => {
      if (!navigator.geolocation) return;
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (cancelled) return;
          setDriverCoords([pos.coords.latitude, pos.coords.longitude]);
          setGpsStatus(t.gpsLive);
        },
        () => {
          if (cancelled) return;
          setGpsStatus(t.gpsApprox);
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 }
      );
    };

    const handleVisibility = () => {
      if (cancelled) return;
      if (document.visibilityState === 'visible') {
        requestLock();
        fetchRides();
        refreshLocationOnResume();
      }
    };

    requestLock();
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      wakeLock?.release?.().catch(() => {});
    };
  }, [session?.user?.id, isOnline, Boolean(activeRide)]);

  useEffect(() => {
    if (!session?.user?.id || !activeRide?.id) {
      setUnreadChatCount(0);
      return;
    }

    if (showChatModal) {
      setUnreadChatCount(0);
    }

    const channel = supabase
      .channel(`driver-unread-${activeRide.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'ride_messages',
          filter: `ride_id=eq.${activeRide.id}`
        },
        (payload) => {
          if (payload?.new?.sender_role === 'passenger' && !showChatModal) {
            setUnreadChatCount((prev) => prev + 1);
            playNewRequestTone();
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.user?.id, activeRide?.id, showChatModal]);

  const activePickupCoords = getPickupCoords(activeRide);

  useEffect(() => {
    if (activeRide?.status !== 'arrived') return;
    setNowTick(Date.now());
    const interval = setInterval(() => {
      setNowTick(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, [activeRide?.status, activeRide?.id, activeRide?.arrived_at]);

  const arrivedAtMs = activeRide?.arrived_at ? new Date(activeRide.arrived_at).getTime() : 0;
  const elapsedWaitSeconds =
    activeRide?.status === 'arrived' && arrivedAtMs > 0
      ? Math.max(0, Math.floor((nowTick - arrivedAtMs) / 1000))
      : 0;
  const remainingWaitSeconds = Math.max(0, WAIT_LIMIT_SECONDS - elapsedWaitSeconds);
  const isWaitExpired = activeRide?.status === 'arrived' && remainingWaitSeconds === 0;

  useEffect(() => {
    if (!session?.user || !activeRide?.id || activeRide.status !== 'accepted') return;
    if (!activePickupCoords || !Array.isArray(driverCoords) || driverCoords.length !== 2) return;
    if (
      !Number.isFinite(driverCoords[0]) ||
      !Number.isFinite(driverCoords[1]) ||
      !Number.isFinite(activePickupCoords[0]) ||
      !Number.isFinite(activePickupCoords[1])
    ) {
      return;
    }

    if (autoArrivedRideIdRef.current === activeRide.id) return;

    const distToPickupMiles = haversineMiles(driverCoords, activePickupCoords);
    if (distToPickupMiles <= ARRIVAL_RADIUS_MILES) {
      autoArrivedRideIdRef.current = activeRide.id;
      updateStatus(activeRide, 'arrived');
    }
  }, [
    session?.user?.id,
    activeRide?.id,
    activeRide?.status,
    activePickupCoords?.[0],
    activePickupCoords?.[1],
    driverCoords[0],
    driverCoords[1]
  ]);

  const availableRides = isOnline
    ? rides.filter(
        (r) => ['pending', 'requested'].includes(r.status) && !declinedRideIds.includes(r.id)
      )
    : [];

  const popupOfferRide = !activeRide && isOnline ? availableRides[0] || null : null;

  useEffect(() => {
    if (!popupOfferRide?.id) {
      activeOfferRideIdRef.current = '';
      expiredOfferRideIdRef.current = '';
      setOfferSecondsLeft(OFFER_TIMEOUT_SECONDS);
      return;
    }

    if (activeOfferRideIdRef.current !== popupOfferRide.id) {
      activeOfferRideIdRef.current = popupOfferRide.id;
      expiredOfferRideIdRef.current = '';
      setOfferSecondsLeft(OFFER_TIMEOUT_SECONDS);
    }

    const timer = setInterval(() => {
      setOfferSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          if (expiredOfferRideIdRef.current !== popupOfferRide.id) {
            expiredOfferRideIdRef.current = popupOfferRide.id;
            handleDeclineOffer(popupOfferRide, 'timeout');
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [popupOfferRide?.id]);

  useEffect(() => {
    if (!session?.user || !isOnline || activeRide || availableRides.length === 0) return;

    let cancelled = false;

    const computePendingMetrics = async () => {
      const nextEntries = {};
      await Promise.all(
        availableRides.map(async (ride) => {
          const pCoords = getPickupCoords(ride);
          const dCoords = getDropoffCoords(ride);
          const [pLeg, tLeg] = await Promise.all([
            pCoords ? fetchOsrmLeg(driverCoords, pCoords) : Promise.resolve(null),
            pCoords && dCoords ? fetchOsrmLeg(pCoords, dCoords) : Promise.resolve(null),
          ]);
          nextEntries[ride.id] = {
            pickupLeg: pLeg ? { miles: pLeg.miles, minutes: pLeg.minutes } : null,
            tripLeg: tLeg ? { miles: tLeg.miles, minutes: tLeg.minutes } : null,
          };
        })
      );
      if (!cancelled) {
        setMetricsByRideId((prev) => ({ ...prev, ...nextEntries }));
      }
    };

    computePendingMetrics();
    return () => {
      cancelled = true;
    };
  }, [
    session?.user?.id,
    isOnline,
    Boolean(activeRide),
    availableRides.map((r) => `${r.id}:${r.pickup_lat},${r.pickup_lng}:${r.dropoff_lat},${r.dropoff_lng}`).join('|'),
    driverCoords[0].toFixed(3),
    driverCoords[1].toFixed(3),
  ]);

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

      driverMarkerRef.current = L.marker(driverCoords, { icon: carMarkerIcon })
        .bindPopup(t.myLivePosPopup)
        .addTo(mapInstanceRef.current);

      routeLayerRef.current = L.layerGroup().addTo(mapInstanceRef.current);
    } else if (driverMarkerRef.current) {
      driverMarkerRef.current.setLatLng(driverCoords);
    }
  }, [session?.user, driverCoords]);

  useEffect(() => {
    if (!session?.user || !mapInstanceRef.current || !routeLayerRef.current) return;

    const isPendingOffer = ['pending', 'requested'].includes(targetRideStatus);
    const isTripStarted = targetRideStatus === 'in_progress';
    const driverBucket = `${driverCoords[0].toFixed(3)},${driverCoords[1].toFixed(3)}`;

    const geomKey =
      targetRideId !== 'none'
        ? `${targetRideId}-${targetRideStatus}-${targetPickupCoords?.join(',')}-${targetDropoffCoords?.join(',')}-${isTripStarted ? 'trip' : driverBucket}`
        : 'none';

    if (lastDrawnGeomKeyRef.current === geomKey) return;
    lastDrawnGeomKeyRef.current = geomKey;

    if (targetRideId === 'none' || (!targetPickupCoords && !targetDropoffCoords)) {
      routeLayerRef.current.clearLayers();
      lastBoundsRef.current = null;
      lastFittedStageKeyRef.current = '';
      setTripMetrics({ pickupLeg: null, tripLeg: null });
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
        html: '<div style="width:16px;height:16px;border-radius:9999px;background:#38BDF8;border:3px solid #ffffff;box-shadow:0 0 12px rgba(56,189,248,0.9);"></div>',
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });

      const dropoffPinIcon = L.divIcon({
        className: '',
        html: '<div style="width:16px;height:16px;border-radius:4px;background:#0E1626;border:3px solid #7DD3FC;box-shadow:0 0 12px rgba(125,211,252,0.85);"></div>',
        iconSize: [16, 16],
        iconAnchor: [8, 8],
      });

      const boundsPoints = [];

      if (isPendingOffer) {
        if (targetPickupCoords) {
          L.marker(targetPickupCoords, { icon: pickupPinIcon })
            .bindPopup(`${t.pickupPopupPrefix}${targetPickupLabel}`)
            .addTo(routeLayerRef.current);
          boundsPoints.push(driverCoords, targetPickupCoords);
        }
        if (targetDropoffCoords) {
          L.marker(targetDropoffCoords, { icon: dropoffPinIcon })
            .bindPopup(`${t.dropoffPopupPrefix}${targetDropoffLabel}`)
            .addTo(routeLayerRef.current);
          boundsPoints.push(targetDropoffCoords);
        }
        if (pickupLegData?.latLngs?.length) {
          L.polyline(pickupLegData.latLngs, {
            color: '#7DD3FC',
            weight: 4,
            opacity: 0.9,
            dashArray: '6, 6',
            lineCap: 'round',
          }).addTo(routeLayerRef.current);
          boundsPoints.push(...pickupLegData.latLngs);
        }
        if (tripLegData?.latLngs?.length) {
          L.polyline(tripLegData.latLngs, {
            color: '#38BDF8',
            weight: 9,
            opacity: 0.22,
            lineCap: 'round',
          }).addTo(routeLayerRef.current);

          L.polyline(tripLegData.latLngs, {
            color: '#38BDF8',
            weight: 4.5,
            opacity: 0.95,
            lineCap: 'round',
          }).addTo(routeLayerRef.current);
          boundsPoints.push(...tripLegData.latLngs);
        }
      } else if (!isTripStarted) {
        if (targetPickupCoords) {
          L.marker(targetPickupCoords, { icon: pickupPinIcon })
            .bindPopup(`${t.pickupPopupPrefix}${targetPickupLabel}`)
            .addTo(routeLayerRef.current);
          boundsPoints.push(driverCoords, targetPickupCoords);
        }

        if (pickupLegData?.latLngs?.length) {
          L.polyline(pickupLegData.latLngs, {
            color: '#38BDF8',
            weight: 9,
            opacity: 0.25,
            lineCap: 'round',
          }).addTo(routeLayerRef.current);

          L.polyline(pickupLegData.latLngs, {
            color: '#7DD3FC',
            weight: 4.5,
            opacity: 0.95,
            lineCap: 'round',
          }).addTo(routeLayerRef.current);
          boundsPoints.push(...pickupLegData.latLngs);
        }
      } else {
        if (targetPickupCoords) {
          L.marker(targetPickupCoords, { icon: pickupPinIcon })
            .bindPopup(`${t.pickupPopupPrefix}${targetPickupLabel}`)
            .addTo(routeLayerRef.current);
          boundsPoints.push(targetPickupCoords);
        }
        if (targetDropoffCoords) {
          L.marker(targetDropoffCoords, { icon: dropoffPinIcon })
            .bindPopup(`${t.dropoffPopupPrefix}${targetDropoffLabel}`)
            .addTo(routeLayerRef.current);
          boundsPoints.push(targetDropoffCoords);
        }

        if (tripLegData?.latLngs?.length) {
          L.polyline(tripLegData.latLngs, {
            color: '#38BDF8',
            weight: 9,
            opacity: 0.25,
            lineCap: 'round',
          }).addTo(routeLayerRef.current);

          L.polyline(tripLegData.latLngs, {
            color: '#7DD3FC',
            weight: 4.5,
            opacity: 0.95,
            lineCap: 'round',
          }).addTo(routeLayerRef.current);
          boundsPoints.push(...tripLegData.latLngs);
        }
      }

      if (boundsPoints.length > 1) {
        const bounds = L.latLngBounds(boundsPoints);
        lastBoundsRef.current = bounds;
        const stageKey = `${targetRideId}-${targetRideStatus}`;
        if (lastFittedStageKeyRef.current !== stageKey) {
          lastFittedStageKeyRef.current = stageKey;
          const bottomPad = isPendingOffer ? 340 : 250;
          const topPad = isPendingOffer ? 110 : 120;
          mapInstanceRef.current.fitBounds(bounds, {
            paddingTopLeft: [36, topPad],
            paddingBottomRight: [36, bottomPad],
            maxZoom: 15
          });
        }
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

  const notifyPassengerPush = (rideObj, title, body) => {
    fetch('/api/send-push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        target_role: 'passenger',
        target_user_id: rideObj?.passenger_id || null,
        title,
        body,
        url: '/',
        tag: `ride-${rideObj?.id || 'active'}`
      })
    }).catch(() => {});
  };

  const updateStatus = async (rideObj, status) => {
    const id = rideObj?.id;
    if (!id) return;

    if (status === 'accepted' && !hasMandatoryPhotos) {
      setDbError(t.photosRequiredActive);
      setEditingProfile(true);
      return;
    }

    if (status === 'accepted') {
      autoArrivedRideIdRef.current = '';
      expiredOfferRideIdRef.current = id;
    }

    if (status === 'in_progress') {
      lastDrawnGeomKeyRef.current = '';
      lastFittedStageKeyRef.current = '';
    }

    const payload = { status };
    if (status === 'accepted' && session?.user) {
      payload.driver_id = session.user.id;
      payload.driver_name = driverProfile?.full_name || t.defaultDriver;
      payload.driver_vehicle = driverProfile?.vehicle || t.defaultVehicle;
      payload.driver_plate = driverProfile?.plate || 'CT';
      payload.driver_photo = driverProfile?.photo_url || '';
      payload.driver_vehicle_photo = driverProfile?.vehicle_photo_url || '';
      payload.driver_phone = driverProfile?.phone || '';
      if (Array.isArray(driverCoords) && driverCoords.length === 2) {
        payload.driver_lat = driverCoords[0];
        payload.driver_lng = driverCoords[1];
      }
    }
    if (status === 'arrived') {
      autoArrivedRideIdRef.current = id;
      payload.arrived_at = new Date().toISOString();
    }
    if (status === 'completed') {
      payload.payment_status = 'paid';
      payload.completed_at = new Date().toISOString();
    }

    let query = supabase.from('rides').update(payload).eq('id', id);

    if (status === 'accepted') {
      query = query.in('status', ['pending', 'requested']);
    }

    const { data: updatedRows, error } = await query.select();

    if (error) {
      setDbError(error.message);
      return;
    }

    if (status === 'accepted' && (!updatedRows || updatedRows.length === 0)) {
      setDbError(
        lang === 'es'
          ? 'Este viaje ya fue aceptado por otro conductor o cancelado.'
          : 'This ride was already accepted by another driver or cancelled.'
      );
      await fetchRides();
      return;
    }

    setDbError(null);

    if (status === 'accepted') {
      await recordAcceptanceStat(true);
      notifyPassengerPush(
        rideObj,
        'Vayko • Conductor asignado',
        `${driverProfile?.full_name || 'Tu conductor'} va en camino (${driverProfile?.vehicle || ''} • ${driverProfile?.plate || ''}).`
      );
    } else if (status === 'arrived') {
      setNowTick(Date.now());
      notifyPassengerPush(
        rideObj,
        'Vayko • ¡Tu conductor llegó al punto!',
        `${driverProfile?.full_name || 'Tu conductor'} ya llegó por ti. Tienes 5 minutos de espera.`
      );
    } else if (status === 'in_progress') {
      notifyPassengerPush(
        rideObj,
        'Vayko • Viaje iniciado',
        `Tu viaje hacia ${getDropoffText(rideObj)} ya comenzó.`
      );
    } else if (status === 'completed') {
      const totalFare = (
        Number(rideObj?.fare ?? rideObj?.price ?? 0) + Number(rideObj?.tip || 0)
      ).toFixed(2);
      notifyPassengerPush(
        rideObj,
        'Vayko • Viaje finalizado',
        `¡Llegaste a tu destino! Total: $${totalFare}. Ya puedes calificar a tu conductor.`
      );
      resetDriverTripMap();
      setRatingTargetRide(rideObj);
      setPassengerStars(5);
      setPassengerNote('');
    } else if (status === 'cancelled') {
      resetDriverTripMap();
    }
    await fetchRides();
  };

  const handleNoShowCancel = async (rideObj) => {
    if (!rideObj?.id) return;
    const fee = calcNoShowFee(rideObj);

    const { error } = await supabase
      .from('rides')
      .update({
        status: 'cancelled',
        cancellation_fee: fee,
        cancelled_reason: 'no_show'
      })
      .eq('id', rideObj.id);

    if (error) {
      setDbError(error.message);
    } else {
      notifyPassengerPush(
        rideObj,
        'Vayko • Viaje cancelado por no presentación',
        `Se agotaron los 5 minutos de espera. Se registró un cargo de $${fee.toFixed(2)}.`
      );
      resetDriverTripMap();
      await fetchRides();
    }
  };

  const handleSavePassengerRating = async () => {
    if (!ratingTargetRide?.id) return;
    setSavingPassengerRating(true);
    await supabase
      .from('rides')
      .update({
        passenger_rating: passengerStars,
        passenger_review_comment: passengerNote.trim() || null
      })
      .eq('id', ratingTargetRide.id);
    setSavingPassengerRating(false);
    setRatingTargetRide(null);
    resetDriverTripMap();
    await fetchRides();
  };

  // -------------------------------------------------------------------------
  // Vistas de carga y autenticación
  // -------------------------------------------------------------------------
  const renderLangSwitch = () => (
    <div className="flex bg-[#070A0F] p-0.5 rounded-full border border-[#1F2D42] text-[11px] font-bold tracking-wide shrink-0">
      <button
        type="button"
        onClick={() => changeLang('en')}
        className={`px-2.5 py-1 rounded-full transition ${
          lang === 'en' ? 'bg-[#38BDF8] text-[#070A0F]' : 'text-slate-400 hover:text-white'
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => changeLang('es')}
        className={`px-2.5 py-1 rounded-full transition ${
          lang === 'es' ? 'bg-[#38BDF8] text-[#070A0F]' : 'text-slate-400 hover:text-white'
        }`}
      >
        ES
      </button>
    </div>
  );

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#070A0F] flex items-center justify-center text-slate-400 text-sm font-medium">
        {t.loadingAuth}
      </div>
    );
  }

  if (!session?.user) {
    const passwordsMismatch =
      authMode === 'signup' &&
      confirmPassword.length > 0 &&
      password !== confirmPassword;

    return (
      <div className="min-h-screen bg-[#070A0F] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#0E1626] border border-[#1F2D42] rounded-3xl p-6 shadow-2xl space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#38BDF8]/15 border border-[#38BDF8]/40 flex items-center justify-center text-[#38BDF8]">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg font-extrabold tracking-wide text-white leading-tight">{t.portalTitle}</h1>
                <p className="text-xs font-medium text-sky-300/80">{t.portalSubtitle}</p>
              </div>
            </div>
            {renderLangSwitch()}
          </div>

          <div className="grid grid-cols-2 gap-2 bg-[#070A0F] p-1 rounded-xl border border-[#1F2D42]">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError('');
                setConfirmPassword('');
              }}
              className={`py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                authMode === 'login'
                  ? 'bg-[#38BDF8] text-[#070A0F]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <LogIn className="w-4 h-4" />
              {t.loginTab}
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('signup');
                setAuthError('');
              }}
              className={`py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                authMode === 'signup'
                  ? 'bg-[#38BDF8] text-[#070A0F]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              {t.signupTab}
            </button>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-3">
            {authMode === 'signup' && (
              <>
                <div className="space-y-1.5 pb-1">
                  <div className="flex items-center justify-between text-xs font-bold text-[#7DD3FC]">
                    <span>Paso {signupStep} de 4</span>
                    <span>
                      {signupStep === 1 && 'Datos personales'}
                      {signupStep === 2 && 'Licencia y legal'}
                      {signupStep === 3 && 'Vehículo y documentos'}
                      {signupStep === 4 && 'Revisión final'}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#070A0F] border border-[#1F2D42] overflow-hidden">
                    <div
                      className="h-full bg-[#38BDF8] transition-all duration-300"
                      style={{ width: `${(signupStep / 4) * 100}%` }}
                    />
                  </div>
                </div>

                {signupStep === 1 && (
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder={t.fullNamePlaceholder}
                      className="w-full bg-[#070A0F] border border-[#1F2D42] focus:border-[#7DD3FC] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-400 mb-1">Fecha de nacimiento</label>
                        <input
                          type="date"
                          required
                          value={regDob}
                          onChange={(e) => setRegDob(e.target.value)}
                          className="w-full bg-[#070A0F] border border-[#1F2D42] rounded-xl px-2.5 py-2 text-xs text-white [color-scheme:dark]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-400 mb-1">{t.phoneSmsLabel}</label>
                        <input
                          type="tel"
                          required
                          value={regPhone}
                          onChange={(e) => setRegPhone(e.target.value)}
                          placeholder="2035550199"
                          className="w-full bg-[#070A0F] border border-[#1F2D42] rounded-xl px-2.5 py-2 text-xs text-white"
                        />
                      </div>
                    </div>
                    <input
                      type="text"
                      required
                      value={regAddress}
                      onChange={(e) => setRegAddress(e.target.value)}
                      placeholder="Dirección completa (Calle, Ciudad, CT)"
                      className="w-full bg-[#070A0F] border border-[#1F2D42] focus:border-[#7DD3FC] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                    />
                    <label className="cursor-pointer bg-[#070A0F] border border-[#1F2D42] hover:border-[#38BDF8]/60 rounded-xl p-2.5 flex items-center gap-2.5">
                      {regProfilePhotoPreview ? (
                        <img
                          src={regProfilePhotoPreview}
                          alt="Perfil"
                          className="w-10 h-10 rounded-full object-cover border border-[#38BDF8]"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-[#0E1626] flex items-center justify-center text-[#38BDF8]">
                          <Camera className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-slate-200 block">{t.profilePhotoReq}</span>
                        <span className="text-xs text-[#7DD3FC]">
                          {regProfilePhotoFile ? t.photoSelected : t.pickPhotoBtn}
                        </span>
                      </div>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const f = e.target.files?.[0] || null;
                          setRegProfilePhotoFile(f);
                          setRegProfilePhotoPreview(f ? URL.createObjectURL(f) : '');
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}

                {signupStep === 2 && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="text"
                        required
                        value={regLicenseNumber}
                        onChange={(e) => setRegLicenseNumber(e.target.value)}
                        placeholder="N.º de licencia"
                        className="col-span-2 bg-[#070A0F] border border-[#1F2D42] rounded-xl px-3 py-2.5 text-sm text-white uppercase"
                      />
                      <input
                        type="text"
                        required
                        maxLength={2}
                        value={regLicenseState}
                        onChange={(e) => setRegLicenseState(e.target.value.toUpperCase())}
                        placeholder="CT"
                        className="bg-[#070A0F] border border-[#1F2D42] rounded-xl px-3 py-2.5 text-sm text-white uppercase text-center"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-400 mb-1">Vencimiento de licencia</label>
                      <input
                        type="date"
                        required
                        value={regLicenseExpiry}
                        onChange={(e) => setRegLicenseExpiry(e.target.value)}
                        className="w-full bg-[#070A0F] border border-[#1F2D42] rounded-xl px-3 py-2 text-xs text-white [color-scheme:dark]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="cursor-pointer bg-[#070A0F] border border-[#1F2D42] rounded-xl p-2.5 text-center">
                        <span className="text-xs font-bold text-slate-200 block">Licencia (Frente)</span>
                        <span className="text-[11px] text-[#7DD3FC]">
                          {regLicenseFrontFile ? 'Lista' : 'Subir foto'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => setRegLicenseFrontFile(e.target.files?.[0] || null)}
                          className="hidden"
                        />
                      </label>
                      <label className="cursor-pointer bg-[#070A0F] border border-[#1F2D42] rounded-xl p-2.5 text-center">
                        <span className="text-xs font-bold text-slate-200 block">Licencia (Reverso)</span>
                        <span className="text-[11px] text-[#7DD3FC]">
                          {regLicenseBackFile ? 'Lista' : 'Subir foto'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => setRegLicenseBackFile(e.target.files?.[0] || null)}
                          className="hidden"
                        />
                      </label>
                    </div>
                    <label className="flex items-start gap-2.5 bg-[#070A0F] border border-[#1F2D42] rounded-xl p-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={regBackgroundConsent}
                        onChange={(e) => setRegBackgroundConsent(e.target.checked)}
                        className="mt-0.5 accent-[#38BDF8]"
                      />
                      <span className="text-xs text-slate-300 leading-snug">
                        Autorizo la verificación de antecedentes (background check) y el uso de mis documentos para operar en Vayko. El SSN y los datos bancarios se validarán de forma segura en Stripe Connect.
                      </span>
                    </label>
                  </div>
                )}

                {signupStep === 3 && (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        required
                        value={regVehicleMake}
                        onChange={(e) => setRegVehicleMake(e.target.value)}
                        placeholder="Marca (ej. Mazda)"
                        className="bg-[#070A0F] border border-[#1F2D42] rounded-xl px-3 py-2.5 text-sm text-white"
                      />
                      <input
                        type="text"
                        required
                        value={regVehicleModel}
                        onChange={(e) => setRegVehicleModel(e.target.value)}
                        placeholder="Modelo (ej. Mazda 3)"
                        className="bg-[#070A0F] border border-[#1F2D42] rounded-xl px-3 py-2.5 text-sm text-white"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        type="number"
                        required
                        min="2005"
                        max="2027"
                        value={regVehicleYear}
                        onChange={(e) => setRegVehicleYear(e.target.value)}
                        placeholder="Año"
                        className="bg-[#070A0F] border border-[#1F2D42] rounded-xl px-3 py-2.5 text-sm text-white"
                      />
                      <input
                        type="text"
                        required
                        value={regVehicleColor}
                        onChange={(e) => setRegVehicleColor(e.target.value)}
                        placeholder="Color"
                        className="bg-[#070A0F] border border-[#1F2D42] rounded-xl px-3 py-2.5 text-sm text-white"
                      />
                      <input
                        type="text"
                        required
                        value={regPlate}
                        onChange={(e) => setRegPlate(e.target.value)}
                        placeholder="Placa"
                        className="bg-[#070A0F] border border-[#1F2D42] rounded-xl px-3 py-2.5 text-sm text-white uppercase"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <label className="cursor-pointer bg-[#070A0F] border border-[#1F2D42] rounded-xl p-2 text-center">
                        <span className="text-[11px] font-bold text-slate-200 block">Foto auto</span>
                        <span className="text-[10px] text-[#7DD3FC]">
                          {regVehiclePhotoFile ? 'Lista' : 'Subir'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            const f = e.target.files?.[0] || null;
                            setRegVehiclePhotoFile(f);
                            setRegVehiclePhotoPreview(f ? URL.createObjectURL(f) : '');
                          }}
                          className="hidden"
                        />
                      </label>
                      <label className="cursor-pointer bg-[#070A0F] border border-[#1F2D42] rounded-xl p-2 text-center">
                        <span className="text-[11px] font-bold text-slate-200 block">Registro</span>
                        <span className="text-[10px] text-[#7DD3FC]">
                          {regRegistrationFile ? 'Lista' : 'Subir'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => setRegRegistrationFile(e.target.files?.[0] || null)}
                          className="hidden"
                        />
                      </label>
                      <label className="cursor-pointer bg-[#070A0F] border border-[#1F2D42] rounded-xl p-2 text-center">
                        <span className="text-[11px] font-bold text-slate-200 block">Seguro</span>
                        <span className="text-[10px] text-[#7DD3FC]">
                          {regInsuranceFile ? 'Lista' : 'Subir'}
                        </span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => setRegInsuranceFile(e.target.files?.[0] || null)}
                          className="hidden"
                        />
                      </label>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-400 mb-1">Vencimiento del seguro</label>
                      <input
                        type="date"
                        required
                        value={regInsuranceExpiry}
                        onChange={(e) => setRegInsuranceExpiry(e.target.value)}
                        className="w-full bg-[#070A0F] border border-[#1F2D42] rounded-xl px-3 py-2 text-xs text-white [color-scheme:dark]"
                      />
                    </div>
                  </div>
                )}

                {signupStep === 4 && (
                  <div className="space-y-2.5">
                    <div className="bg-[#070A0F] border border-[#1F2D42] rounded-xl p-3 text-xs text-slate-300 space-y-1">
                      <p><strong className="text-white">Conductor:</strong> {regName} ({regPhone})</p>
                      <p><strong className="text-white">Licencia:</strong> {regLicenseNumber} ({regLicenseState})</p>
                      <p><strong className="text-white">Vehículo:</strong> {regVehicleColor} {regVehicleYear} {regVehicleMake} {regVehicleModel} • {regPlate}</p>
                      <p className="text-[#7DD3FC]">
                        Al crear la cuenta podrás conectar tu banco o tarjeta de débito (y SSN fiscal) de forma segura en Stripe Connect.
                      </p>
                    </div>
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder={t.identifierPlaceholder}
                      className="w-full bg-[#070A0F] border border-[#1F2D42] rounded-xl px-3.5 py-2.5 text-sm text-white"
                    />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t.passwordPlaceholder}
                      className="w-full bg-[#070A0F] border border-[#1F2D42] rounded-xl px-3.5 py-2.5 text-sm text-white"
                    />
                    <input
                      type={showConfirmPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder={t.confirmPasswordPlaceholder}
                      className="w-full bg-[#070A0F] border border-[#1F2D42] rounded-xl px-3.5 py-2.5 text-sm text-white"
                    />
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  {signupStep > 1 && (
                    <button
                      type="button"
                      onClick={() => setSignupStep((s) => Math.max(1, s - 1))}
                      className="px-4 py-3 rounded-2xl bg-[#070A0F] border border-[#1F2D42] text-sm font-bold text-slate-300"
                    >
                      Atrás
                    </button>
                  )}
                  {signupStep < 4 ? (
                    <button
                      type="button"
                      onClick={() => setSignupStep((s) => Math.min(4, s + 1))}
                      className="flex-1 bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#070A0F] font-extrabold py-3 rounded-2xl text-sm"
                    >
                      Siguiente paso
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={submittingAuth || passwordsMismatch}
                      className="flex-1 bg-[#38BDF8] hover:bg-[#7DD3FC] disabled:opacity-50 text-[#070A0F] font-extrabold py-3 rounded-2xl text-sm"
                    >
                      {submittingAuth ? t.processing : t.signupBtn}
                    </button>
                  )}
                </div>
              </>
            )}

            {authMode === 'login' && (
              <>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={t.identifierPlaceholder}
                  className="w-full bg-[#070A0F] border border-[#1F2D42] rounded-xl px-3.5 py-2.5 text-sm text-white"
                />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t.passwordPlaceholder}
                  className="w-full bg-[#070A0F] border border-[#1F2D42] rounded-xl px-3.5 py-2.5 text-sm text-white"
                />
                <button
                  type="submit"
                  disabled={submittingAuth}
                  className="w-full bg-[#38BDF8] hover:bg-[#7DD3FC] disabled:opacity-50 text-[#070A0F] font-extrabold py-3.5 rounded-2xl text-sm tracking-wide"
                >
                  {submittingAuth ? t.processing : t.loginBtn}
                </button>
              </>
            )}

            {authError && (
              <p className="text-xs text-rose-400 bg-rose-950/50 border border-rose-500/30 p-3 rounded-xl">
                {authError}
              </p>
            )}
          </form>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Vista principal del conductor: Mapa full-screen + Header píldora + Sheet
  // -------------------------------------------------------------------------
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

  const currentPeriodData = earningsBreakdown[earningsPeriod] || { amount: 0, count: 0 };

  const sheetHeightClass =
    sheetState === 'expanded' ? 'max-h-[68dvh]' : 'max-h-[34dvh]';

  const offerMetric = popupOfferRide ? metricsByRideId[popupOfferRide.id] || {} : {};
  const offerPickupCoords = popupOfferRide ? getPickupCoords(popupOfferRide) : null;
  const offerPickupApprox = offerPickupCoords
    ? haversineMiles(driverCoords, offerPickupCoords)
    : null;
  const offerPickupText = popupOfferRide
    ? formatLegSummary(offerMetric.pickupLeg) ||
      (offerPickupApprox != null ? `~${offerPickupApprox} mi` : t.calculating)
    : '';
  const offerTripText = popupOfferRide
    ? formatRideTripSummary(popupOfferRide, offerMetric.tripLeg) || t.calculating
    : '';

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#070A0F] text-[#F8FAFC] font-sans antialiased">
      {/* Animación continua de barra de búsqueda tipo radar */}
      <style>{`
        @keyframes vaykoRadarSlide {
          0% {
            transform: translateX(-110%);
          }
          100% {
            transform: translateX(320%);
          }
        }
        .vayko-radar-bar {
          width: 38%;
          height: 100%;
          border-radius: 9999px;
          background: linear-gradient(90deg, transparent, #38bdf8, #7dd3fc, transparent);
          animation: vaykoRadarSlide 1.45s cubic-bezier(0.4, 0, 0.2, 1) infinite;
        }
      `}</style>

      {/* Mapa de fondo a pantalla completa */}
      <div ref={mapContainerRef} className="fixed inset-0 z-0 bg-[#070A0F]" />

      {/* Gradiente superior sutil */}
      <div className="fixed top-0 inset-x-0 h-24 bg-gradient-to-b from-[#070A0F]/90 via-[#070A0F]/40 to-transparent pointer-events-none z-10" />

      {/* Header flotante: Avatar | Píldora SOLO de Hoy ($ / viajes) | Campana */}
      <header className="fixed top-0 inset-x-0 z-30 px-4 pt-3.5">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowDriverMenu(true)}
            title={t.menuTitle}
            className="w-11 h-11 rounded-full bg-[#0E1626]/90 border border-[#1F2D42] backdrop-blur-md shadow-xl flex items-center justify-center overflow-hidden shrink-0"
          >
            {driverProfile?.photo_url ? (
              <img
                src={driverProfile.photo_url}
                alt={driverProfile.full_name}
                className="w-full h-full object-cover object-[50%_75%]"
              />
            ) : (
              <Camera className="w-5 h-5 text-[#38BDF8]" />
            )}
          </button>

          {/* Píldora central: muestra SOLO lo ganado hoy y los viajes completados hoy */}
          <button
            type="button"
            onClick={() => {
              setPayoutMessage('');
              setPayoutError('');
              setEarningsPeriod('day');
              setShowEarningsModal(true);
            }}
            className="flex items-center bg-[#0E1626]/95 hover:bg-[#162238] border border-[#1F2D42] backdrop-blur-md rounded-full px-4 py-2 shadow-2xl transition active:scale-95"
          >
            <div className="flex flex-col items-end pr-3 border-r border-[#1F2D42]">
              <span className="text-[9px] font-bold tracking-widest text-slate-400 leading-none uppercase">
                {t.todayBadge}
              </span>
              <span className="text-lg font-black tracking-tight text-white tabular-nums leading-tight mt-0.5">
                ${earningsBreakdown.day.amount.toFixed(2)}
              </span>
            </div>
            <span className="text-base font-extrabold text-[#38BDF8] tabular-nums pl-3">
              {earningsBreakdown.day.count}
            </span>
          </button>

          {/* Campana de alertas push */}
          <button
            type="button"
            onClick={() => registerDriverPush(true)}
            title={pushReady ? t.pushActiveBadge : t.enablePushTitle}
            className={`w-11 h-11 rounded-full backdrop-blur-md shadow-xl flex items-center justify-center border transition shrink-0 ${
              pushReady
                ? 'bg-[#0E1626]/90 border-[#38BDF8]/50 text-[#38BDF8]'
                : 'bg-amber-500/20 border-amber-400/50 text-amber-300 animate-pulse'
            }`}
          >
            <Bell className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Banner de dirección superior cuando hay viaje activo */}
      {activeRide && (
        <div className="fixed top-[72px] inset-x-0 z-20 px-4 pointer-events-none">
          <div className="max-w-lg mx-auto bg-[#0284C7]/95 backdrop-blur-md border border-[#7DD3FC]/50 rounded-2xl px-4 py-2.5 flex items-center gap-3 shadow-2xl pointer-events-auto">
            <div className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center shrink-0">
              {isEnRouteToPickup ? (
                <MapPin className="w-5 h-5 text-white" />
              ) : (
                <Navigation className="w-5 h-5 text-white" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold text-white truncate">{navAddress}</p>
              <p className="text-xs font-semibold text-sky-100/90 tabular-nums">
                {activeRide.status === 'arrived'
                  ? t.arrivedAtPickupBadge
                  : isEnRouteToPickup
                  ? tripMetrics.pickupLeg
                    ? `${tripMetrics.pickupLeg.miles} mi · ${tripMetrics.pickupLeg.minutes} min`
                    : t.calculating
                  : activeTripSummary || t.passengerOnBoard}
              </p>
            </div>
            <span className="text-sm font-black text-white bg-black/25 px-3 py-1 rounded-full tabular-nums shrink-0">
              ${calcDriverEarnings(activeRide).toFixed(2)}
            </span>
          </div>
        </div>
      )}

      {/* Botones flotantes laterales sobre el mapa */}
      <div className="fixed right-4 top-[148px] z-20 flex flex-col gap-2">
        <button
          type="button"
          onClick={handleRecenterMap}
          title={t.recenterTitle}
          className="w-10 h-10 rounded-full bg-[#0E1626]/90 hover:bg-[#1F2D42] active:scale-95 text-[#38BDF8] border border-[#1F2D42] shadow-xl backdrop-blur-md flex items-center justify-center transition"
        >
          <LocateFixed className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={fetchRides}
          title="Refresh"
          className="w-10 h-10 rounded-full bg-[#0E1626]/90 hover:bg-[#1F2D42] active:scale-95 text-slate-200 border border-[#1F2D42] shadow-xl backdrop-blur-md flex items-center justify-center transition"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#38BDF8]' : ''}`} />
        </button>
      </div>

      {/* Tarjeta flotante de oferta de 20s (deja visible y usable toda la ruta en el mapa) */}
      {popupOfferRide && (
        <div className="fixed bottom-3 inset-x-0 z-40 px-3 pointer-events-none flex justify-center">
          <div className="pointer-events-auto w-full max-w-md bg-[#0E1626]/95 backdrop-blur-xl border-2 border-[#38BDF8] rounded-3xl p-4 shadow-[0_12px_45px_rgba(0,0,0,0.9)] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-full bg-[#38BDF8]/20 border border-[#38BDF8]/40 text-[#7DD3FC] text-[11px] font-extrabold uppercase tracking-wider">
                  {popupOfferRide.service_type || 'VAYKO'}
                </span>
                {renderPaymentBadge(popupOfferRide)}
              </div>

              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-xs font-black tabular-nums">
                <Timer className="w-4 h-4" />
                <span>{t.secondsLeftLabel(offerSecondsLeft)}</span>
              </div>
            </div>

            <div className="h-1.5 w-full rounded-full bg-[#070A0F] border border-[#1F2D42] overflow-hidden">
              <div
                className={`h-full transition-all duration-1000 ${
                  offerSecondsLeft <= 5 ? 'bg-rose-500' : 'bg-[#38BDF8]'
                }`}
                style={{
                  width: `${Math.max(
                    0,
                    Math.min(100, (offerSecondsLeft / OFFER_TIMEOUT_SECONDS) * 100)
                  )}%`
                }}
              />
            </div>

            <div className="flex items-center justify-between gap-3 bg-[#070A0F] border border-[#1F2D42] rounded-2xl px-3.5 py-2.5">
              <div>
                <span className="text-[10px] uppercase tracking-widest text-sky-300 font-bold block">
                  {t.yourEarnings}
                </span>
                <p className="text-2xl font-black tracking-tight text-[#38BDF8] tabular-nums leading-tight">
                  ${calcDriverEarnings(popupOfferRide).toFixed(2)}
                </p>
              </div>
              <div className="text-right text-xs">
                <p className="font-bold text-white tabular-nums">
                  {offerPickupText} → {offerTripText}
                </p>
                <p className="text-[11px] text-[#7DD3FC] font-semibold tabular-nums mt-0.5">
                  {t.acceptanceRateLabel(computedAcceptanceRate)}
                </p>
              </div>
            </div>

            <div className="space-y-1.5 text-xs text-slate-200 bg-[#070A0F] border border-[#1F2D42] rounded-2xl p-2.5">
              <p className="flex items-center gap-2 truncate">
                <MapPin className="w-4 h-4 text-[#38BDF8] shrink-0" />
                <span className="truncate">{getPickupText(popupOfferRide)}</span>
              </p>
              <p className="flex items-center gap-2 truncate">
                <Navigation className="w-4 h-4 text-[#7DD3FC] shrink-0" />
                <span className="truncate">{getDropoffText(popupOfferRide)}</span>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleDeclineOffer(popupOfferRide, 'declined')}
                className="bg-[#070A0F] hover:bg-rose-950/60 text-rose-300 border border-rose-500/40 font-extrabold py-3 rounded-full flex items-center justify-center gap-1.5 transition text-sm"
              >
                <XCircle className="w-4 h-4" />
                {t.declineRideBtn}
              </button>

              <button
                type="button"
                onClick={() => updateStatus(popupOfferRide, 'accepted')}
                className="bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#070A0F] font-extrabold py-3 rounded-full flex items-center justify-center gap-1.5 transition text-sm shadow-lg shadow-sky-950/70"
              >
                <CheckCircle2 className="w-4 h-4" />
                {t.acceptRideBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Sheet interactivo */}
      <div className="fixed bottom-0 inset-x-0 z-20 flex flex-col items-center px-0 sm:px-4 pb-0">
        <div
          className={`w-full max-w-lg bg-[#0E1626]/95 backdrop-blur-xl border-t sm:border border-[#1F2D42] rounded-t-3xl shadow-[0_-12px_40px_rgba(0,0,0,0.85)] ${sheetHeightClass} transition-[max-height] duration-300 ease-out flex flex-col overflow-hidden`}
        >
          <div
            role="button"
            tabIndex={0}
            aria-label={sheetState === 'compact' ? 'Desplegar panel' : 'Bajar panel'}
            onPointerDown={handleGripPointerDown}
            onPointerMove={handleGripPointerMove}
            onPointerUp={handleGripPointerUp}
            onPointerCancel={handleGripPointerUp}
            onClick={() => {
              if (!dragMovedRef.current) {
                setSheetState((prev) => (prev === 'compact' ? 'expanded' : 'compact'));
              }
            }}
            className="flex items-center justify-center pt-2.5 pb-2 shrink-0 cursor-grab active:cursor-grabbing select-none touch-none"
          >
            <div className="w-12 h-1.5 rounded-full bg-slate-500/80" />
          </div>

          <div className="overflow-y-auto px-4 pt-1 pb-6 space-y-3">
            {pushNotice && (
              <div className="bg-amber-950/70 border border-amber-500/40 text-amber-200 text-xs font-medium p-3 rounded-2xl flex items-center justify-between gap-2">
                <span>{pushNotice}</span>
                <button
                  type="button"
                  onClick={() => setPushNotice('')}
                  className="text-amber-300 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {dbError && (
              <div className="bg-rose-950/60 border border-rose-500/40 text-rose-300 text-xs font-medium p-3 rounded-2xl flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{dbError}</span>
              </div>
            )}

            {activeRide ? (
              <div className="space-y-3">
                {activeRide.status === 'arrived' && (
                  <div className="text-center space-y-1.5">
                    <div
                      className={`text-sm font-black tabular-nums ${
                        isWaitExpired ? 'text-rose-400' : 'text-white'
                      }`}
                    >
                      {isWaitExpired
                        ? t.waitTimerExpiredLabel
                        : `${t.waitingPassengerLabel} ${formatCountdown(remainingWaitSeconds)}`}
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#1F2D42] overflow-hidden">
                      <div
                        className={`h-full transition-all duration-1000 ${
                          isWaitExpired ? 'bg-rose-500' : 'bg-[#38BDF8]'
                        }`}
                        style={{
                          width: `${Math.max(
                            0,
                            Math.min(100, (remainingWaitSeconds / WAIT_LIMIT_SECONDS) * 100)
                          )}%`
                        }}
                      />
                    </div>
                  </div>
                )}

                {activeRide.status === 'accepted' && (
                  <div className="bg-sky-950/40 border border-[#38BDF8]/30 rounded-xl px-3 py-2 text-sky-200 text-xs font-medium">
                    {t.autoArriveHint}
                  </div>
                )}

                <div className="flex items-center justify-between gap-3 bg-[#070A0F] border border-[#1F2D42] rounded-2xl p-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-full bg-[#0E1626] border border-[#38BDF8]/40 flex items-center justify-center text-[#38BDF8] shrink-0">
                      <User className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-extrabold text-white truncate">
                        {activeRide.passenger_name || activeRide.customer_name || t.defaultPassenger}
                      </h2>
                      <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                        {renderPaymentBadge(activeRide)}
                        {Number(activeRide.tip || 0) > 0 && (
                          <span className="text-xs text-[#7DD3FC] font-bold tabular-nums">
                            {t.tipIncludedLabel(activeRide.tip)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setUnreadChatCount(0);
                      setShowChatModal(true);
                    }}
                    className="relative px-3.5 py-2 rounded-full bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#070A0F] text-xs font-extrabold flex items-center gap-1.5 shrink-0 transition"
                  >
                    <MessageCircle className="w-4 h-4" />
                    {t.chatBtn}
                    {unreadChatCount > 0 && (
                      <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center">
                        {unreadChatCount}
                      </span>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <a
                    href={buildNavUrl(navCoords, navAddress, 'google')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-[#070A0F] hover:bg-[#1F2D42] border border-[#1F2D42] text-white text-xs font-bold py-2.5 rounded-xl flex items-center justify-center gap-1.5 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#38BDF8]" />
                    Google
                  </a>
                  <a
                    href={buildNavUrl(navCoords, navAddress, 'apple')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-[#070A0F] hover:bg-[#1F2D42] border border-[#1F2D42] text-white text-xs font-bold py-2.5 rounded-xl flex items-center justify-center gap-1.5 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#38BDF8]" />
                    Apple
                  </a>
                  <a
                    href={buildNavUrl(navCoords, navAddress, 'waze')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-[#070A0F] hover:bg-[#1F2D42] border border-[#1F2D42] text-white text-xs font-bold py-2.5 rounded-xl flex items-center justify-center gap-1.5 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#38BDF8]" />
                    Waze
                  </a>
                </div>

                <div className="grid grid-cols-1 gap-2">
                  {activeRide.status === 'accepted' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(activeRide, 'arrived')}
                      className="w-full bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#070A0F] font-extrabold py-3.5 rounded-full flex items-center justify-center gap-2 transition text-sm shadow-lg shadow-sky-950/60"
                    >
                      <MapPin className="w-4 h-4" />
                      {t.goToPassengerBtn}
                    </button>
                  )}

                  {activeRide.status === 'arrived' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(activeRide, 'in_progress')}
                      className="w-full bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#070A0F] font-extrabold py-3.5 rounded-full flex items-center justify-center gap-2 transition text-sm shadow-lg shadow-sky-950/60"
                    >
                      <Play className="w-4 h-4" />
                      {t.startTripBtn}
                    </button>
                  )}

                  {activeRide.status === 'in_progress' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(activeRide, 'completed')}
                      className="w-full bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#070A0F] font-extrabold py-3.5 rounded-full flex items-center justify-center gap-2 transition text-sm shadow-lg shadow-sky-950/60"
                    >
                      <Flag className="w-4 h-4" />
                      {t.completeTripBtn}
                    </button>
                  )}

                  {activeRide.status === 'arrived' && isWaitExpired ? (
                    <button
                      type="button"
                      onClick={() => handleNoShowCancel(activeRide)}
                      className="w-full bg-rose-600 hover:bg-rose-500 text-white font-bold py-3 rounded-full flex items-center justify-center gap-2 transition text-xs"
                    >
                      <XCircle className="w-4 h-4" />
                      {t.cancelNoShowBtn(calcNoShowFee(activeRide).toFixed(2))}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => updateStatus(activeRide, 'cancelled')}
                      className="w-full bg-transparent hover:bg-rose-950/40 text-slate-300 hover:text-rose-300 font-semibold py-2 rounded-full flex items-center justify-center gap-1.5 transition text-xs"
                    >
                      <XCircle className="w-4 h-4" />
                      {t.cancelRideBtn}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* Estado en reposo limpio con barra animada y botón de 3 rayas */
              <div className="space-y-3 py-0.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-white tracking-tight leading-tight">
                      {isOnline ? t.onlineHeadline : t.offlineHeadline}
                    </h2>
                    <p className="text-xs font-medium text-slate-400 mt-0.5">
                      {isOnline ? t.onlineSubtext : t.offlineSubtext}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {renderLangSwitch()}
                    <button
                      type="button"
                      onClick={() => setShowDriverMenu(true)}
                      aria-label={t.menuTitle}
                      title={t.menuTitle}
                      className="p-2.5 rounded-full bg-[#070A0F] hover:bg-[#162238] border border-[#1F2D42] text-[#38BDF8] transition"
                    >
                      <Menu className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {isOnline && (
                  <div className="h-1 w-full rounded-full bg-[#1F2D42] overflow-hidden">
                    <div className="vayko-radar-bar" />
                  </div>
                )}

                <button
                  type="button"
                  onClick={toggleOnline}
                  className={`w-full font-extrabold py-3.5 rounded-full flex items-center justify-center gap-2 transition text-sm tracking-wide shadow-xl ${
                    isOnline
                      ? 'bg-[#070A0F] hover:bg-rose-950/60 text-slate-200 border border-[#1F2D42]'
                      : 'bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#070A0F] shadow-sky-950/70'
                  }`}
                >
                  <Power className="w-4 h-4" />
                  <span>{isOnline ? t.goOfflineBtn : t.goOnlineBtn}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Menú desplegable desde las 3 rayas con botón X para cerrar */}
      {showDriverMenu && (
        <div
          onClick={() => setShowDriverMenu(false)}
          className="fixed inset-0 z-50 bg-[#070A0F]/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#0E1626] border border-[#1F2D42] rounded-3xl p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#1F2D42] pb-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-[#38BDF8] block">
                  {t.menuTitle}
                </span>
                <h2 className="text-base font-extrabold text-white tracking-tight mt-0.5">
                  {driverProfile?.full_name || t.defaultDriver}
                </h2>
                <p className="text-xs text-slate-400">
                  {driverProfile?.vehicle || t.defaultVehicle} ({driverProfile?.plate || 'CT'})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDriverMenu(false)}
                aria-label={t.cancel}
                className="p-2 rounded-full bg-[#070A0F] hover:bg-[#1F2D42] text-slate-300 hover:text-white transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-[#070A0F] border border-[#1F2D42] rounded-2xl p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">GPS</span>
                <span className="font-bold text-[#7DD3FC]">{gpsStatus}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">{t.acceptanceRateLabel(computedAcceptanceRate).split(':')[0]}</span>
                <span className="font-bold text-sky-300 tabular-nums">{computedAcceptanceRate}%</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Stripe</span>
                {hasStripeConnected ? (
                  <span className="font-bold text-emerald-300 inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {t.stripeConnectedBadge}
                  </span>
                ) : (
                  <span className="font-bold text-amber-300">{t.payoutMethodMissing}</span>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  setShowDriverMenu(false);
                  setEditingProfile(true);
                }}
                className="w-full py-3 px-4 rounded-2xl bg-[#070A0F] hover:bg-[#162238] border border-[#1F2D42] text-white font-bold text-sm flex items-center justify-between transition"
              >
                <span className="flex items-center gap-2.5">
                  <Settings className="w-4 h-4 text-[#38BDF8]" />
                  {t.myProfileTitle}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowDriverMenu(false);
                  setPayoutMessage('');
                  setPayoutError('');
                  setEarningsPeriod('day');
                  setShowEarningsModal(true);
                }}
                className="w-full py-3 px-4 rounded-2xl bg-[#070A0F] hover:bg-[#162238] border border-[#1F2D42] text-white font-bold text-sm flex items-center justify-between transition"
              >
                <span className="flex items-center gap-2.5">
                  <Wallet className="w-4 h-4 text-[#38BDF8]" />
                  {t.earningsTitle}
                </span>
                <span className="text-xs font-extrabold text-[#38BDF8] tabular-nums">
                  ${availableBalance.toFixed(2)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowDriverMenu(false);
                  handleLogout();
                }}
                className="w-full py-3 px-4 rounded-2xl bg-rose-950/40 hover:bg-rose-950/70 border border-rose-500/30 text-rose-300 font-bold text-sm flex items-center justify-center gap-2 transition"
              >
                <LogOut className="w-4 h-4" />
                <span>{t.logoutBtn}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de chat en vivo con el pasajero */}
      <RideChatModal
        isOpen={showChatModal && Boolean(activeRide?.id)}
        onClose={() => setShowChatModal(false)}
        supabase={supabase}
        rideId={activeRide?.id}
        senderRole="driver"
        senderId={session?.user?.id}
        otherPartyId={activeRide?.passenger_id || null}
        otherPartyName={activeRide?.passenger_name || t.defaultPassenger}
        lang={lang}
        accentColor="sky"
      />

      {/* Modal de Perfil y Vehículo */}
      {editingProfile && driverProfile && (
        <div
          onClick={() => setEditingProfile(false)}
          className="fixed inset-0 z-50 bg-[#070A0F]/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveProfile}
            className="w-full max-w-md max-h-[88dvh] overflow-y-auto bg-[#0E1626] border border-[#38BDF8]/40 rounded-3xl p-5 space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold tracking-tight text-white">{t.myProfileTitle}</h2>
              {uploadingPhoto ? (
                <span className="text-xs font-semibold text-[#38BDF8]">{t.uploadingPhoto}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingProfile(false)}
                  className="p-1.5 rounded-full bg-[#070A0F] text-slate-300 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="cursor-pointer bg-[#070A0F] border border-[#1F2D42] hover:border-[#38BDF8]/60 rounded-2xl p-2.5 flex items-center gap-2.5">
                {driverProfile.photo_url ? (
                  <img
                    src={driverProfile.photo_url}
                    alt="Perfil"
                    className="w-12 h-12 rounded-full object-cover object-[50%_75%] border border-[#38BDF8] shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-[#0E1626] border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
                    <Camera className="w-4 h-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <span className="text-xs font-bold text-white block truncate">
                    {t.profilePhotoReq}
                  </span>
                  <span className="text-[11px] text-[#7DD3FC] block truncate">{t.pickPhotoBtn}</span>
                </div>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handlePhotoUpload(e, 'avatar')}
                  className="hidden"
                  disabled={uploadingPhoto}
                />
              </label>

              <label className="cursor-pointer bg-[#070A0F] border border-[#1F2D42] hover:border-[#38BDF8]/60 rounded-2xl p-2.5 flex items-center gap-2.5">
                {driverProfile.vehicle_photo_url ? (
                  <img
                    src={driverProfile.vehicle_photo_url}
                    alt="Vehículo"
                    className="w-12 h-12 rounded-lg object-cover border border-[#7DD3FC] shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-[#0E1626] border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
                    <ImageIcon className="w-4 h-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <span className="text-xs font-bold text-white block truncate">
                    {t.vehiclePhotoReq}
                  </span>
                  <span className="text-[11px] text-[#7DD3FC] block truncate">
                    {t.pickPhotoBtn}
                  </span>
                </div>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handlePhotoUpload(e, 'vehicle')}
                  className="hidden"
                  disabled={uploadingPhoto}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={driverProfile.full_name || ''}
                onChange={(e) => setDriverProfile({ ...driverProfile, full_name: e.target.value })}
                placeholder={t.fullName}
                className="bg-[#070A0F] border border-[#1F2D42] rounded-xl px-3.5 py-2.5 text-sm text-white"
              />
              <div className="flex gap-1.5">
                <select
                  value={editCountry}
                  onChange={(e) => setEditCountry(e.target.value)}
                  className="bg-[#070A0F] border border-[#1F2D42] rounded-xl px-2 py-2.5 text-xs text-white shrink-0"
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
                  className="w-full bg-[#070A0F] border border-[#1F2D42] rounded-xl px-3.5 py-2.5 text-sm text-white"
                />
              </div>
              <input
                type="text"
                value={driverProfile.vehicle || ''}
                onChange={(e) => setDriverProfile({ ...driverProfile, vehicle: e.target.value })}
                placeholder={t.vehiclePlaceholder}
                className="bg-[#070A0F] border border-[#1F2D42] rounded-xl px-3.5 py-2.5 text-sm text-white"
              />
              <input
                type="text"
                value={driverProfile.plate || ''}
                onChange={(e) => setDriverProfile({ ...driverProfile, plate: e.target.value })}
                placeholder={t.plateLabel}
                className="bg-[#070A0F] border border-[#1F2D42] rounded-xl px-3.5 py-2.5 text-sm text-white uppercase"
              />
            </div>

            <div className="border-t border-[#1F2D42] pt-3 space-y-2.5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-[#7DD3FC] uppercase tracking-wider">{t.payoutMethodsSection}</h3>
                  {hasStripeConnected && (
                    <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                      {t.stripeConnectedBadge}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-0.5">{t.payoutMethodsHint}</p>
              </div>

              <button
                type="button"
                disabled={connectingStripe}
                onClick={handleConnectStripe}
                className="w-full py-3 px-4 rounded-2xl bg-[#635BFF] hover:bg-[#7A73FF] disabled:opacity-50 text-white font-bold text-xs tracking-wide flex items-center justify-center gap-2 transition shadow-lg"
              >
                <Wallet className="w-4 h-4" />
                {connectingStripe
                  ? t.connectingStripe
                  : hasStripeConnected
                  ? t.manageStripeBtn
                  : t.connectStripeBtn}
              </button>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="px-4 py-2.5 rounded-full bg-[#070A0F] border border-[#1F2D42] text-xs font-semibold text-slate-300"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-full bg-[#38BDF8] text-[#070A0F] font-extrabold text-xs tracking-wide"
              >
                {t.saveChanges}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal para calificar al pasajero al terminar el viaje */}
      {ratingTargetRide && (
        <div
          onClick={() => {
            setRatingTargetRide(null);
            resetDriverTripMap();
          }}
          className="fixed inset-0 z-50 bg-[#070A0F]/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[#0E1626] border border-[#38BDF8]/40 rounded-3xl p-5 shadow-2xl space-y-4 text-center"
          >
            <h2 className="text-base font-extrabold text-white">{t.ratePassengerTitle}</h2>
            <p className="text-xs text-slate-300">
              {ratingTargetRide.passenger_name || t.defaultPassenger} — {t.ratePassengerSubtitle}
            </p>

            <div className="flex justify-center gap-2 py-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setPassengerStars(star)}
                  className="p-1 transition hover:scale-110"
                >
                  <Star
                    className={`w-8 h-8 ${
                      star <= passengerStars
                        ? 'text-amber-400 fill-amber-400'
                        : 'text-slate-600'
                    }`}
                  />
                </button>
              ))}
            </div>

            <input
              type="text"
              value={passengerNote}
              onChange={(e) => setPassengerNote(e.target.value)}
              placeholder={t.passengerCommentPlaceholder}
              className="w-full bg-[#070A0F] border border-[#1F2D42] focus:border-[#7DD3FC] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
            />

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setRatingTargetRide(null);
                  resetDriverTripMap();
                }}
                className="py-2.5 rounded-full bg-[#070A0F] border border-[#1F2D42] text-xs font-semibold text-slate-300"
              >
                {t.skipRatingBtn}
              </button>
              <button
                type="button"
                disabled={savingPassengerRating}
                onClick={handleSavePassengerRating}
                className="py-2.5 rounded-full bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#070A0F] text-xs font-extrabold"
              >
                {savingPassengerRating ? t.processing : t.submitPassengerRatingBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Ganancias y Retiros */}
      {showEarningsModal && (
        <div
          onClick={() => setShowEarningsModal(false)}
          className="fixed inset-0 z-50 bg-[#070A0F]/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[88dvh] overflow-y-auto bg-[#0E1626] border border-[#1F2D42] rounded-3xl p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-[#38BDF8]/15 border border-[#38BDF8]/30 flex items-center justify-center text-[#38BDF8]">
                  <Wallet className="w-4 h-4" />
                </div>
                <h2 className="text-base font-extrabold tracking-tight text-white">
                  {t.earningsTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowEarningsModal(false)}
                className="p-1.5 rounded-full bg-[#070A0F] hover:bg-[#1F2D42] text-slate-300 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1 bg-[#070A0F] p-1 rounded-xl border border-[#1F2D42] text-xs font-bold">
              <button
                type="button"
                onClick={() => setEarningsPeriod('day')}
                className={`py-2 rounded-lg transition ${
                  earningsPeriod === 'day'
                    ? 'bg-[#38BDF8] text-[#070A0F]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {t.tabDay}
              </button>
              <button
                type="button"
                onClick={() => setEarningsPeriod('week')}
                className={`py-2 rounded-lg transition ${
                  earningsPeriod === 'week'
                    ? 'bg-[#38BDF8] text-[#070A0F]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {t.tabWeek}
              </button>
              <button
                type="button"
                onClick={() => setEarningsPeriod('month')}
                className={`py-2 rounded-lg transition ${
                  earningsPeriod === 'month'
                    ? 'bg-[#38BDF8] text-[#070A0F]'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {t.tabMonth}
              </button>
            </div>

            <div className="bg-[#070A0F] border border-[#1F2D42] rounded-2xl p-5 text-center space-y-1">
              <span className="text-[11px] uppercase tracking-widest text-slate-400 font-bold block">
                {earningsPeriod === 'day'
                  ? t.tabDay
                  : earningsPeriod === 'week'
                  ? t.tabWeek
                  : t.tabMonth}
              </span>
              <p className="text-4xl font-black tracking-tight text-[#38BDF8] tabular-nums leading-none py-1">
                ${currentPeriodData.amount.toFixed(2)}
              </p>
              <p className="text-xs font-medium text-slate-400">
                {t.tripsInPeriod(currentPeriodData.count)}
              </p>
            </div>

            <div className="flex items-center justify-between bg-sky-950/30 border border-[#38BDF8]/30 rounded-2xl px-4 py-3">
              <span className="text-xs font-semibold text-slate-300">{t.availableBalanceLabel}</span>
              <strong className="text-base font-black text-[#7DD3FC] tabular-nums">
                ${availableBalance.toFixed(2)}
              </strong>
            </div>

            <form onSubmit={handleInstantCashout} className="space-y-3 pt-1">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                  {t.destinationTypeLabel}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPayoutDestinationType('debit_card')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex flex-col items-center justify-center gap-0.5 transition ${
                      payoutDestinationType === 'debit_card'
                        ? 'bg-[#38BDF8]/20 border-[#38BDF8] text-[#7DD3FC]'
                        : 'bg-[#070A0F] border-[#1F2D42] text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>{t.debitCardOption}</span>
                    </div>
                    <span className="text-[10px] font-medium opacity-80 tabular-nums">
                      Fee ${INSTANT_DEBIT_FEE.toFixed(2)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayoutDestinationType('bank_account')}
                    className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex flex-col items-center justify-center gap-0.5 transition ${
                      payoutDestinationType === 'bank_account'
                        ? 'bg-[#38BDF8]/20 border-[#38BDF8] text-[#7DD3FC]'
                        : 'bg-[#070A0F] border-[#1F2D42] text-slate-300'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5" />
                      <span>{t.bankAccountOption}</span>
                    </div>
                    <span className="text-[10px] font-medium opacity-80 tabular-nums">
                      Fee ${BANK_PAYOUT_FEE.toFixed(2)}
                    </span>
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {t.payoutAmountLabel}
                  </label>
                  <button
                    type="button"
                    onClick={() => setPayoutAmount(availableBalance.toFixed(2))}
                    className="text-[11px] font-bold text-[#38BDF8] hover:underline tabular-nums"
                  >
                    MAX (${availableBalance.toFixed(2)})
                  </button>
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={availableBalance}
                  value={payoutAmount}
                  onChange={(e) => setPayoutAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-[#070A0F] border border-[#1F2D42] focus:border-[#7DD3FC] rounded-xl px-3.5 py-2.5 text-base font-bold text-white tabular-nums outline-none"
                />
              </div>

              {parsedPayoutAmount > 0 && (
                <div className="bg-[#070A0F] border border-[#1F2D42] rounded-xl p-3 space-y-1 text-xs">
                  <div className="flex justify-between text-slate-300 tabular-nums">
                    <span>{t.requestedLabel}</span>
                    <span>${parsedPayoutAmount.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-amber-300 tabular-nums">
                    <span>{t.feeBreakdownLabel}</span>
                    <span>-${activePayoutFee.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-sm font-black text-[#7DD3FC] pt-1 border-t border-[#1F2D42] tabular-nums">
                    <span>{t.netReceiveLabel}</span>
                    <span>${netPayoutAmount.toFixed(2)}</span>
                  </div>
                </div>
              )}

              <p className="text-[11px] text-slate-400 flex items-center gap-1.5 leading-snug">
                <Zap className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                <span>{t.instantArrivalNote}</span>
              </p>

              {payoutError && (
                <p className="text-xs font-medium text-rose-400 bg-rose-950/50 border border-rose-500/30 p-2.5 rounded-xl">
                  {payoutError}
                </p>
              )}

              {payoutMessage && (
                <p className="text-xs font-medium text-sky-300 bg-sky-950/50 border border-[#38BDF8]/40 p-2.5 rounded-xl">
                  {payoutMessage}
                </p>
              )}

              <button
                type="submit"
                disabled={sendingPayout || availableBalance <= activePayoutFee}
                className="w-full bg-[#38BDF8] hover:bg-[#7DD3FC] disabled:opacity-45 text-[#070A0F] font-extrabold py-3.5 rounded-full flex items-center justify-center gap-2 transition text-sm tracking-wide"
              >
                <Zap className="w-4 h-4" />
                {sendingPayout ? t.sendingPayout : t.sendNowBtn}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
