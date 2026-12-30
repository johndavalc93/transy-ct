import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  MapPin,
  Navigation,
  Car,
  AlertCircle,
  Compass,
  MessageCircle,
  MessageSquare,
  User,
  X,
  Move,
  Calendar,
  Clock,
  Check,
  Download,
  Share,
  Share2,
  CreditCard,
  Banknote,
  LocateFixed,
  LogIn,
  UserPlus,
  LogOut,
  Eye,
  EyeOff,
  Star,
  History,
  Receipt,
  Bell,
  BellRing,
  RotateCcw,
  Bookmark,
  Plus
} from 'lucide-react';
import { supabase } from './supabaseClient';
import RideChatModal from './components/RideChatModal';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// ---------------------------------------------------------------------------
// Configuración de Leaflet, constantes y utilidades Push
// ---------------------------------------------------------------------------
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY;
const WAIT_LIMIT_SECONDS = 300; // 5 minutos de espera cuando el conductor llega al punto

const PRICING_CONFIG = {
  discountVsUberLyft: 0.15, // 15% más barato que Uber/Lyft
  platformFeeRate: 0.15,    // 15% Vayko • 85% conductor
  minFare: 8.5,
};

// Función reutilizable para calcular precio con descuento y ahorro estimado
const getTierPricing = (tier, routeStats) => {
  if (!routeStats || !Number(routeStats.miles) || !Number(routeStats.minutes)) {
    return null;
  }
  const marketFare = Math.max(
    PRICING_CONFIG.minFare,
    tier.base + routeStats.miles * tier.perMile + routeStats.minutes * tier.perMin
  );
  const vaykoFare = Math.max(
    PRICING_CONFIG.minFare,
    +(marketFare * (1 - PRICING_CONFIG.discountVsUberLyft)).toFixed(2)
  );
  const savings = Math.max(0, +(marketFare - vaykoFare).toFixed(2));
  const driverEarnings = +(vaykoFare * (1 - PRICING_CONFIG.platformFeeRate)).toFixed(2);
  return {
    marketFare: +marketFare.toFixed(2),
    vaykoFare,
    savings,
    driverEarnings,
  };
};

const DRIVER_PHONE = '';
const DRIVER_PROFILE = {
  name: '',
  vehicle: '',
  photoUrl: '',
  vehiclePhotoUrl: ''
};

const COUNTRY_CODES = [
  { code: '1', label: '🇺🇸 +1 (USA)' },
  { code: '57', label: '🇨🇴 +57 (COL)' },
  { code: '52', label: '🇲🇽 +52 (MEX)' },
  { code: '1809', label: '🇩🇴 +1 (RD)' },
  { code: '593', label: '🇪🇨 +593 (ECU)' },
  { code: '51', label: '🇵🇪 +51 (PER)' },
  { code: '34', label: '🇪🇸 +34 (ESP)' }
];

const AIRPORT_SHORTCUTS = [
  {
    id: 'BDL',
    label: 'BDL',
    address: 'Bradley International Airport (BDL), Windsor Locks, CT',
    lat: 41.9389,
    lng: -72.6832
  },
  {
    id: 'JFK',
    label: 'JFK',
    address: 'John F. Kennedy International Airport (JFK), Queens, NY',
    lat: 40.6413,
    lng: -73.7781
  },
  {
    id: 'BOS',
    label: 'BOS',
    address: 'Boston Logan International Airport (BOS), Boston, MA',
    lat: 42.3656,
    lng: -71.0096
  }
];

// Icono SVG de vehículo estilizado para la posición en vivo del conductor asignado
const carMarkerIcon = L.divIcon({
  className: '',
  html: `
    <div style="width:40px;height:40px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 5px 12px rgba(56,189,248,0.65));">
      <svg viewBox="0 0 64 64" width="34" height="34" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="19" y="7" width="26" height="50" rx="11" fill="#0B1220" stroke="#38BDF8" stroke-width="2.5"/>
        <path d="M23 19C23 16.8 24.8 15 27 15H37C39.2 15 41 16.8 41 19L39.5 26.5H24.5L23 19Z" fill="#7DD3FC" fill-opacity="0.35"/>
        <rect x="24.5" y="26.5" width="15" height="12" rx="3" fill="#0F172A" stroke="#38BDF8" stroke-opacity="0.3" stroke-width="1"/>
        <line x1="23" y1="9.5" x2="28" y2="9.5" stroke="#E0F2FE" stroke-width="2" stroke-linecap="round"/>
        <line x1="36" y1="9.5" x2="41" y2="9.5" stroke="#E0F2FE" stroke-width="2" stroke-linecap="round"/>
      </svg>
    </div>
  `,
  iconSize: [40, 40],
  iconAnchor: [20, 20],
});

// Icono más sutil para conductores disponibles en el mapa
const nearbyDriverIcon = L.divIcon({
  className: '',
  html: `
    <div style="width:32px;height:32px;display:flex;align-items:center;justify-content:center;opacity:0.9;filter:drop-shadow(0 3px 8px rgba(56,189,248,0.45));">
      <svg viewBox="0 0 64 64" width="28" height="28" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="19" y="8" width="26" height="48" rx="10" fill="#0F172A" stroke="#60A5FA" stroke-width="2.5"/>
        <rect x="23" y="18" width="18" height="10" rx="3" fill="#60A5FA" fill-opacity="0.3"/>
        <circle cx="25" cy="11" r="1.8" fill="#E0F2FE"/>
        <circle cx="39" cy="11" r="1.8" fill="#E0F2FE"/>
      </svg>
    </div>
  `,
  iconSize: [32, 32],
  iconAnchor: [16, 16],
});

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

const formatFullPhone = (rawPhone, countryCode = '1') => {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10 && countryCode === '1') return `1${digits}`;
  if (digits.startsWith(countryCode) && digits.length > 10) return digits;
  return `${countryCode}${digits}`;
};

// Timbre suave mediante Web Audio API al asignar conductor o al llegar al punto
const playAlertChime = (doubleTone = false) => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = doubleTone ? [587.33, 880, 1046.5] : [523.25, 659.25];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const startTime = ctx.currentTime + idx * 0.14;
      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.exponentialRampToValueAtTime(0.18, startTime + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.32);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime);
      osc.stop(startTime + 0.34);
    });
    if (navigator.vibrate) {
      navigator.vibrate(doubleTone ? [180, 90, 220] : [160]);
    }
  } catch {}
};

function distanceApprox(lat1, lng1, lat2, lng2) {
  const toRad = (v) => (v * Math.PI) / 180;
  const R = 3958.8;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Centra una coordenada en el área visible superior (descontando el bottom sheet)
const centerPointAboveSheet = (map, lat, lng, zoom = 14, animate = true) => {
  if (!map || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lng))) return;
  const targetZoom = zoom ?? map.getZoom();
  const offsetY = Math.round((window.innerHeight || 700) * 0.24);
  const targetPoint = map.project([lat, lng], targetZoom).add([0, offsetY]);
  const offsetLatLng = map.unproject(targetPoint, targetZoom);
  map.setView(offsetLatLng, targetZoom, { animate });
};

// ---------------------------------------------------------------------------
// Diccionario EN / ES
// ---------------------------------------------------------------------------
const TRANSLATIONS = {
  es: {
    subtitle: 'Traslados Privados en Connecticut',
    whereToTitle: '¿A dónde vas?',
    installApp: 'Instalar',
    enablePushTitle: 'Activar alertas en segundo plano',
    pushActiveBadge: 'Alertas activas',
    myTripsBtn: 'Historial',
    rideTabBtn: 'Viajar',
    alertsTabBtn: 'Alertas',
    myTripsTitle: 'Historial y Recibos',
    noTripsYet: 'Aún no tienes viajes registrados en tu cuenta.',
    repeatRideBtn: 'Repetir viaje',
    viewReceiptBtn: 'Recibo',
    receiptTitle: 'Recibo de Viaje',
    baseFareLabel: 'Tarifa del servicio',
    tipReceiptLabel: 'Propina al conductor',
    totalPaidLabel: 'Total',
    iosInstallTitle: 'Instalar Vayko en iPhone',
    iosInstallStep1: '1. Toca el botón Compartir en la barra inferior de Safari.',
    iosInstallStep2: '2. Desliza y selecciona "Agregar a inicio".',
    understood: 'Entendido',
    authLoadingText: 'Cargando cuenta de pasajero...',
    authSubtitle: 'Acceso rápido para pedir viajes en Connecticut',
    loginTab: 'Iniciar Sesión',
    signupTab: 'Crear Cuenta',
    fullNameLabel: 'Nombre completo',
    fullNamePlaceholder: 'Ej. Carlos Mendoza',
    phoneRequiredLabel: 'Celular',
    phonePlaceholder: '2035550199',
    emailRequiredLabel: 'Correo electrónico',
    emailPlaceholder: 'tu@correo.com',
    passwordLabel: 'Contraseña',
    passwordPlaceholder: 'Mínimo 6 caracteres',
    confirmPasswordLabel: 'Confirmar contraseña',
    confirmPasswordPlaceholder: 'Repite tu contraseña',
    passwordsMismatch: 'Las contraseñas no coinciden.',
    passwordTooShort: 'La contraseña debe tener al menos 6 caracteres.',
    nameRequired: 'Ingresa tu nombre completo.',
    phoneRequiredError: 'Ingresa tu número de celular para que el conductor pueda contactarte.',
    emailRequiredError: 'Ingresa tu correo electrónico.',
    loginBtn: 'Entrar',
    signupBtn: 'Crear Cuenta y Continuar',
    processingAuth: 'Procesando...',
    logoutTitle: 'Cerrar sesión',
    useGps: 'Mi GPS',
    locating: 'Ubicando...',
    recenterTitle: 'Centrar mapa',
    pinModeBtn: 'Ajustar pin',
    pinModeActive: 'Listo',
    pinHint: 'Toca el mapa o arrastra el pin azul para ajustar tu recogida.',
    gpsAlert: 'Activa los permisos de ubicación en tu teléfono para usar el GPS.',
    noGpsSupport: 'Tu navegador no soporta GPS.',
    expressHeader: 'Connecticut Express',
    nowOption: 'Viajar ahora',
    scheduleOption: 'Programar',
    dateLabel: 'Fecha',
    timeLabel: 'Hora',
    scheduledBadge: 'Programado',
    yourName: 'Tu nombre',
    namePlaceholder: 'Ej. Carlos Mendoza',
    pickupLabel: 'Punto de partida',
    pickupPlaceholder: 'Tu dirección de recogida...',
    dropoffLabel: 'Destino',
    dropoffPlaceholder: '¿A dónde vas?',
    savePlaceBtn: 'Guardar',
    savePlacePrompt: 'Nombre para este lugar (ej. Casa, Trabajo, Aeropuerto):',
    savedPlaceAdded: 'Lugar guardado en tus favoritos.',
    searchingAddr: 'Buscando sugerencias...',
    quotePendingHint: 'Elige una dirección de recogida y destino de la lista de sugerencias para calcular tu tarifa exacta.',
    calculatingRoute: 'Calculando ruta y tarifa...',
    paymentMethodLabel: 'Método de pago',
    payOnlineOption: 'Tarjeta / Apple Pay',
    payDriverOption: 'Efectivo / Zelle',
    payAndConfirmBtn: 'Pagar y Confirmar',
    completeFieldsBtn: 'Completa origen y destino',
    redirectingPayment: 'Abriendo pago seguro...',
    verifyingPayment: 'Confirmando tu pago...',
    paymentCancelledNotice: 'El pago fue cancelado. Puedes intentarlo de nuevo o pagar al conductor.',
    paidOnlineBadge: 'PAGADO ONLINE',
    payOnPickupBadge: 'PAGO AL ABORDAR',
    requesting: 'Solicitando...',
    confirmBtn: 'Confirmar',
    defaultPassenger: 'Pasajero Vayko',
    driverCardLabel: 'Tu conductor asignado',
    tapPhotoHint: 'Toca para ampliar',
    vehiclePhotoAlt: 'Vehículo asignado',
    closePreview: 'Cerrar',
    liveToPickup: 'Conductor en camino a recogerte',
    liveArrivedBanner: '¡Tu conductor ya llegó al punto!',
    noShowCancelledBanner: (fee) =>
      `Viaje cancelado por no presentarte tras 5 min de espera${
        Number(fee) > 0 ? ` (cargo: $${Number(fee).toFixed(2)})` : ''
      }.`,
    liveToDropoff: 'En camino a tu destino',
    liveRemaining: 'restantes en vivo',
    waitingDriverGps: 'Esperando señal GPS del conductor...',
    originWord: 'Origen',
    dropoffWord: 'Destino',
    serviceWord: 'Servicio',
    whenWord: 'Cuándo',
    nowValue: 'Ahora',
    chatBtn: 'Chat',
    smsBtn: 'SMS',
    whatsappBtn: 'WhatsApp',
    shareTripBtn: 'Compartir viaje en vivo',
    shareCopiedAlert: 'Datos del viaje copiados para compartir.',
    rateTitle: '¿Cómo estuvo tu viaje?',
    rateSubtitle: 'Califica a tu conductor y deja una propina opcional',
    tipSectionLabel: 'Propina opcional (100% para el conductor)',
    customTipPlaceholder: 'Otro monto ($)',
    commentPlaceholder: 'Comentario opcional para el conductor...',
    submitRatingBtn: 'Enviar calificación y finalizar',
    savingRating: 'Guardando...',
    ratingSavedBadge: '¡Gracias por calificar!',
    bookAnother: 'Pedir otro viaje',
    cancelRide: 'Cancelar solicitud',
    cancelStripePendingConfirm:
      'Este viaje fue pagado con Stripe. Al cancelarlo se solicitará un reembolso completo a tu tarjeta. ¿Deseas cancelar?',
    cancelStripeAssignedConfirm:
      'Tu conductor ya está asignado. Si cancelas un viaje pagado con Stripe ahora, podría aplicar un cargo de cancelación. ¿Deseas cancelar de todos modos?',
    refundSuccessNotice:
      'Viaje cancelado. Tu reembolso de Stripe fue solicitado correctamente.',
    smsTemplate: (name, pickup, dropoff, whenText) =>
      `Hola, soy ${name}. Sobre mi viaje asignado en Vayko (${whenText}) desde ${pickup} hasta ${dropoff}.`,
    shareTripText: ({ driverName, vehicle, plate, pickup, dropoff, mapLink }) =>
      `Voy en camino en Vayko.\nConductor: ${driverName} (${vehicle} • Placa ${plate})\nOrigen: ${pickup}\nDestino: ${dropoff}\nUbicación en vivo: ${mapLink}`,
    driversNearby: (n) => (n === 1 ? '1 conductor cerca' : `${n} conductores cerca`),
    tiers: [
      { id: 'VAYKO X', name: 'VAYKO X', desc: 'Económico • 4 pasajeros', base: 4.5, perMile: 1.65, perMin: 0.25, eta: '3 min' },
      { id: 'VAYKO XL', name: 'VAYKO XL', desc: 'SUV / Grupos • 6 pasajeros', base: 7.5, perMile: 2.35, perMin: 0.35, eta: '5 min' },
      { id: 'VAYKO VIP', name: 'VAYKO VIP', desc: 'Ejecutivo / Aeropuertos', base: 14.0, perMile: 3.1, perMin: 0.45, eta: '8 min' }
    ],
    statuses: {
      pending: { title: 'Buscando conductor disponible...', badge: 'Buscando', color: 'text-blue-300 bg-blue-950/80 border border-blue-700/50' },
      accepted: { title: '¡Conductor asignado! En camino', badge: 'En camino', color: 'text-sky-300 bg-sky-950/80 border border-sky-700/50' },
      arrived: { title: '¡Tu conductor llegó! Te espera afuera', badge: 'En puerta', color: 'text-amber-300 bg-amber-500/20 border border-amber-400/40' },
      in_progress: { title: 'Viaje en curso hacia tu destino', badge: 'En ruta', color: 'text-blue-200 bg-blue-600/30 border border-blue-500/40' },
      completed: { title: 'Viaje finalizado. ¡Gracias por viajar con Vayko!', badge: 'Completado', color: 'text-slate-200 bg-slate-800 border border-slate-700' },
      cancelled: { title: 'Viaje cancelado', badge: 'Cancelado', color: 'text-rose-300 bg-rose-500/20 border border-rose-500/30' }
    }
  },
  en: {
    subtitle: 'Connecticut Private Rides',
    whereToTitle: 'Where are you going?',
    installApp: 'Install',
    enablePushTitle: 'Enable background push alerts',
    pushActiveBadge: 'Alerts active',
    myTripsBtn: 'History',
    rideTabBtn: 'Ride',
    alertsTabBtn: 'Alerts',
    myTripsTitle: 'Trip History & Receipts',
    noTripsYet: 'No trips recorded on your account yet.',
    repeatRideBtn: 'Book again',
    viewReceiptBtn: 'Receipt',
    receiptTitle: 'Trip Receipt',
    baseFareLabel: 'Ride fare',
    tipReceiptLabel: 'Driver tip',
    totalPaidLabel: 'Total',
    iosInstallTitle: 'Install Vayko on iPhone',
    iosInstallStep1: '1. Tap the Share button at the bottom of Safari.',
    iosInstallStep2: '2. Scroll down and tap "Add to Home Screen".',
    understood: 'Got it',
    authLoadingText: 'Loading passenger account...',
    authSubtitle: 'Quick sign-in to book rides in Connecticut',
    loginTab: 'Sign In',
    signupTab: 'Create Account',
    fullNameLabel: 'Full name',
    fullNamePlaceholder: 'e.g. John Smith',
    phoneRequiredLabel: 'Phone number',
    phonePlaceholder: '2035550199',
    emailRequiredLabel: 'Email address',
    emailPlaceholder: 'you@email.com',
    passwordLabel: 'Password',
    passwordPlaceholder: 'At least 6 characters',
    confirmPasswordLabel: 'Confirm password',
    confirmPasswordPlaceholder: 'Repeat your password',
    passwordsMismatch: 'Passwords do not match.',
    passwordTooShort: 'Password must be at least 6 characters.',
    nameRequired: 'Enter your full name.',
    phoneRequiredError: 'Enter your phone number so your driver can reach you.',
    emailRequiredError: 'Enter your email address.',
    loginBtn: 'Sign In',
    signupBtn: 'Create Account & Continue',
    processingAuth: 'Processing...',
    logoutTitle: 'Sign out',
    useGps: 'My GPS',
    locating: 'Locating...',
    recenterTitle: 'Center map',
    pinModeBtn: 'Move pin',
    pinModeActive: 'Done',
    pinHint: 'Tap the map or drag the blue pin to adjust your pickup.',
    gpsAlert: 'Please enable location permissions on your phone to use GPS.',
    noGpsSupport: 'Your browser does not support GPS.',
    expressHeader: 'Connecticut Express',
    nowOption: 'Ride now',
    scheduleOption: 'Schedule',
    dateLabel: 'Date',
    timeLabel: 'Time',
    scheduledBadge: 'Scheduled',
    yourName: 'Your name',
    namePlaceholder: 'e.g. John Smith',
    pickupLabel: 'Pickup location',
    pickupPlaceholder: 'Your pickup address...',
    dropoffLabel: 'Destination',
    dropoffPlaceholder: 'Where to?',
    savePlaceBtn: 'Save',
    savePlacePrompt: 'Name for this place (e.g. Home, Work, Airport):',
    savedPlaceAdded: 'Saved to your favorites.',
    searchingAddr: 'Searching suggestions...',
    quotePendingHint: 'Select a pickup and destination from the suggestions list to calculate your exact fare.',
    calculatingRoute: 'Calculating route and fare...',
    paymentMethodLabel: 'Payment method',
    payOnlineOption: 'Card / Apple Pay',
    payDriverOption: 'Cash / Zelle',
    payAndConfirmBtn: 'Pay & Confirm',
    completeFieldsBtn: 'Enter pickup & destination',
    redirectingPayment: 'Opening secure checkout...',
    verifyingPayment: 'Confirming your payment...',
    paymentCancelledNotice: 'Payment was cancelled. You can try again or pay the driver at pickup.',
    paidOnlineBadge: 'PAID ONLINE',
    payOnPickupBadge: 'PAY AT PICKUP',
    requesting: 'Requesting...',
    confirmBtn: 'Confirm',
    defaultPassenger: 'Vayko Passenger',
    driverCardLabel: 'Assigned driver',
    tapPhotoHint: 'Tap to enlarge',
    vehiclePhotoAlt: 'Assigned vehicle',
    closePreview: 'Close',
    liveToPickup: 'Driver on the way',
    liveArrivedBanner: 'Your driver has arrived!',
    noShowCancelledBanner: (fee) =>
      `Ride cancelled as a no-show after 5 min wait${
        Number(fee) > 0 ? ` ($${Number(fee).toFixed(2)} fee)` : ''
      }.`,
    liveToDropoff: 'En route to destination',
    liveRemaining: 'remaining live',
    waitingDriverGps: 'Waiting for live driver GPS...',
    originWord: 'Pickup',
    dropoffWord: 'Dropoff',
    serviceWord: 'Service',
    whenWord: 'When',
    nowValue: 'Now',
    chatBtn: 'Chat',
    smsBtn: 'SMS',
    whatsappBtn: 'WhatsApp',
    shareTripBtn: 'Share live trip',
    shareCopiedAlert: 'Trip details copied to clipboard.',
    rateTitle: 'How was your ride?',
    rateSubtitle: 'Rate your driver and add an optional tip',
    tipSectionLabel: 'Optional tip (100% goes to your driver)',
    customTipPlaceholder: 'Custom tip ($)',
    commentPlaceholder: 'Optional note for your driver...',
    submitRatingBtn: 'Submit rating & finish',
    savingRating: 'Saving...',
    ratingSavedBadge: 'Thanks for your feedback!',
    bookAnother: 'Book another ride',
    cancelRide: 'Cancel request',
    cancelStripePendingConfirm:
      'This ride was paid with Stripe. Cancelling it will request a full refund to your card. Do you want to cancel?',
    cancelStripeAssignedConfirm:
      'Your driver is already assigned. Cancelling a Stripe-paid ride now may incur a cancellation fee. Do you still want to cancel?',
    refundSuccessNotice:
      'Ride cancelled. Your Stripe refund has been requested.',
    smsTemplate: (name, pickup, dropoff, whenText) =>
      `Hi, I'm ${name}. Regarding my assigned Vayko ride (${whenText}) from ${pickup} to ${dropoff}.`,
    shareTripText: ({ driverName, vehicle, plate, pickup, dropoff, mapLink }) =>
      `I'm riding with Vayko.\nDriver: ${driverName} (${vehicle} • Plate ${plate})\nPickup: ${pickup}\nDropoff: ${dropoff}\nLive location: ${mapLink}`,
    driversNearby: (n) => (n === 1 ? '1 driver nearby' : `${n} drivers nearby`),
    tiers: [
      { id: 'VAYKO X', name: 'VAYKO X', desc: 'Economy • Up to 4 passengers', base: 4.5, perMile: 1.65, perMin: 0.25, eta: '3 min' },
      { id: 'VAYKO XL', name: 'VAYKO XL', desc: 'SUV / Groups • Up to 6 passengers', base: 7.5, perMile: 2.35, perMin: 0.35, eta: '5 min' },
      { id: 'VAYKO VIP', name: 'VAYKO VIP', desc: 'Executive / Airports', base: 14.0, perMile: 3.1, perMin: 0.45, eta: '8 min' }
    ],
    statuses: {
      pending: { title: 'Looking for an available driver...', badge: 'Searching', color: 'text-blue-300 bg-blue-950/80 border border-blue-700/50' },
      accepted: { title: 'Driver assigned! On the way', badge: 'On the way', color: 'text-sky-300 bg-sky-950/80 border border-sky-700/50' },
      arrived: { title: 'Your driver has arrived! Waiting outside', badge: 'Arrived', color: 'text-amber-300 bg-amber-500/20 border border-amber-400/40' },
      in_progress: { title: 'Ride in progress to your destination', badge: 'In Transit', color: 'text-blue-200 bg-blue-600/30 border border-blue-500/40' },
      completed: { title: 'Ride completed. Thank you for riding with Vayko!', badge: 'Completed', color: 'text-slate-200 bg-slate-800 border border-slate-700' },
      cancelled: { title: 'Ride cancelled', badge: 'Cancelled', color: 'text-rose-300 bg-rose-500/20 border border-rose-500/30' }
    }
  }
};

// ---------------------------------------------------------------------------
// Componente principal
// ---------------------------------------------------------------------------
export default function App() {
  // Idioma
  const [lang, setLang] = useState(() => {
    const saved = localStorage.getItem('vayko_lang') || localStorage.getItem('transy_lang');
    if (saved === 'en' || saved === 'es') return saved;
    return navigator.language?.toLowerCase().startsWith('es') ? 'es' : 'en';
  });
  const t = TRANSLATIONS[lang];

  const changeLang = (newLang) => {
    setLang(newLang);
    localStorage.setItem('vayko_lang', newLang);
  };

  // Evita destello blanco del navegador al abrir el teclado en móviles
  useEffect(() => {
    document.documentElement.style.backgroundColor = '#05070B';
    document.body.style.backgroundColor = '#05070B';
    document.body.style.overscrollBehavior = 'none';
  }, []);

  // Autenticación del pasajero
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState('login');
  const [authCountry, setAuthCountry] = useState('1');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authConfirmPassword, setAuthConfirmPassword] = useState('');
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [showAuthConfirm, setShowAuthConfirm] = useState(false);
  const [regFullName, setRegFullName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [authError, setAuthError] = useState('');
  const [submittingAuth, setSubmittingAuth] = useState(false);
  const [passengerProfile, setPassengerProfile] = useState(null);

  // Conductores disponibles en tiempo real
  const [onlineDrivers, setOnlineDrivers] = useState([]);
  const [networkTick, setNetworkTick] = useState(0);

  // Notificaciones Push en segundo plano
  const [passengerPushReady, setPassengerPushReady] = useState(false);

  // Modales: foto del conductor, chat en vivo, historial/recibos y calificación/propina
  const [expandedDriverModal, setExpandedDriverModal] = useState(false);
  const [showChatModal, setShowChatModal] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [selectedReceiptRide, setSelectedReceiptRide] = useState(null);

  // Lugares guardados del pasajero (Casa, Trabajo, Aeropuerto, etc.)
  const [savedPlaces, setSavedPlaces] = useState([]);

  // Estado interactivo del sheet inferior: 'compact' (bajo) o 'expanded' (alto)
  const [sheetState, setSheetState] = useState('compact');
  const dragStartYRef = useRef(null);
  const dragMovedRef = useRef(false);

  const [ratingStars, setRatingStars] = useState(5);
  const [selectedTip, setSelectedTip] = useState(0);
  const [customTipInput, setCustomTipInput] = useState('');
  const [ratingComment, setRatingComment] = useState('');
  const [submittingRating, setSubmittingRating] = useState(false);
  const [ratingSubmittedRideId, setRatingSubmittedRideId] = useState(null);

  // Instalación PWA
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const isIosDevice = /iphone|ipad|ipod/i.test(navigator.userAgent || '');

  // Estado de viajes, cotización, direcciones, reloj de espera y mapa
  const [rides, setRides] = useState([]);
  const [currentRideId, setCurrentRideId] = useState(
    () => localStorage.getItem('vayko_active_ride') || localStorage.getItem('transy_active_ride') || null
  );
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [dbError, setDbError] = useState(null);
  const [paymentNotice, setPaymentNotice] = useState(null);
  const [verifyingPayment, setVerifyingPayment] = useState(false);
  const [loading, setLoading] = useState(false);
  const [paymentMode, setPaymentMode] = useState('online');

  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduledDate, setScheduledDate] = useState(() => {
    const tomorrow = new Date(Date.now() + 86400000);
    return tomorrow.toISOString().split('T')[0];
  });
  const [scheduledTime, setScheduledTime] = useState('06:00');
  const [rideScheduleMeta, setRideScheduleMeta] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem('vayko_ride_schedule') ||
        localStorage.getItem('transy_ride_schedule') ||
        '{}'
      );
    } catch {
      return {};
    }
  });

  const [pickupText, setPickupText] = useState('');
  const [dropoffText, setDropoffText] = useState('');
  const [pickupCoords, setPickupCoords] = useState({ lat: 41.3839, lng: -72.9026 });
  const [dropoffCoords, setDropoffCoords] = useState({ lat: 41.2638, lng: -72.8868 });
  const [hasPickupSelected, setHasPickupSelected] = useState(false);
  const [hasDropoffSelected, setHasDropoffSelected] = useState(false);
  const [pinAdjustMode, setPinAdjustMode] = useState(false);

  const [pickupSuggestions, setPickupSuggestions] = useState([]);
  const [dropoffSuggestions, setDropoffSuggestions] = useState([]);
  const [searchingField, setSearchingField] = useState(null);
  const searchTimerRef = useRef(null);

  const [routeStats, setRouteStats] = useState(null);
  const [calculatingQuote, setCalculatingQuote] = useState(false);
  const [liveLegStats, setLiveLegStats] = useState(null);
  const [selectedTier, setSelectedTier] = useState('VAYKO X');
  const [passengerName, setPassengerName] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);

  const mapRef = useRef(null);
  const mapInstance = useRef(null);
  const layerGroup = useRef(null);
  const nearbyDriversLayer = useRef(null);
  const lastBoundsRef = useRef(null);
  const lastFittedStageRef = useRef('');
  const pinAdjustModeRef = useRef(false);
  const processedSessionRef = useRef(false);
  const lastAlertedStageRef = useRef('');
  const initialAutoGpsDoneRef = useRef(false);

  const trackedRide = rides.find((r) => r.id === currentRideId);

  // Reconexión automática al recuperar señal (Wi-Fi <-> datos móviles)
  useEffect(() => {
    const handleOnline = () => {
      setNetworkTick((prev) => prev + 1);
      if (mapInstance.current) {
        mapInstance.current.invalidateSize();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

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

  // Cronómetro regresivo de 5 minutos sincronizado con arrived_at de la base de datos
  useEffect(() => {
    if (trackedRide?.status !== 'arrived') return;
    setNowTick(Date.now());
    const interval = setInterval(() => {
      setNowTick(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, [trackedRide?.status, trackedRide?.id, trackedRide?.arrived_at]);

  // Escucha mensajes nuevos del conductor aunque el modal de chat esté cerrado
  useEffect(() => {
    if (!session?.user?.id || !trackedRide?.id) {
      setUnreadChatCount(0);
      return;
    }

    if (showChatModal) {
      setUnreadChatCount(0);
    }

    const channel = supabase
      .channel(`passenger-unread-${trackedRide.id}-${networkTick}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'ride_messages',
          filter: `ride_id=eq.${trackedRide.id}`
        },
        (payload) => {
          if (payload?.new?.sender_role === 'driver' && !showChatModal) {
            setUnreadChatCount((prev) => prev + 1);
            playAlertChime(true);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.user?.id, trackedRide?.id, showChatModal, networkTick]);

  const arrivedAtMs = trackedRide?.arrived_at
    ? new Date(trackedRide.arrived_at).getTime()
    : 0;
  const elapsedWaitSeconds =
    trackedRide?.status === 'arrived' && arrivedAtMs > 0
      ? Math.max(0, Math.floor((nowTick - arrivedAtMs) / 1000))
      : 0;
  const remainingWaitSeconds = Math.max(0, WAIT_LIMIT_SECONDS - elapsedWaitSeconds);
  const waitCountdownText = `${String(Math.floor(remainingWaitSeconds / 60)).padStart(
    2,
    '0'
  )}:${String(remainingWaitSeconds % 60).padStart(2, '0')}`;

  // -------------------------------------------------------------------------
  // Conductores disponibles en tiempo real (Supabase Realtime)
  // -------------------------------------------------------------------------
  useEffect(() => {
    if (!session?.user) {
      setOnlineDrivers([]);
      return;
    }

    const fetchOnlineDrivers = async () => {
      try {
        const { data } = await supabase
          .from('drivers')
          .select('id, full_name, vehicle, plate, is_online, current_lat, current_lng, last_seen')
          .eq('is_online', true);

        if (Array.isArray(data)) {
          const cutoff = Date.now() - 3 * 60 * 1000; // últimos 3 min
          const valid = data.filter((d) => {
            const hasCoords =
              Number.isFinite(Number(d.current_lat)) &&
              Number.isFinite(Number(d.current_lng));
            if (!hasCoords) return false;
            if (!d.last_seen) return true;
            return new Date(d.last_seen).getTime() >= cutoff;
          });
          setOnlineDrivers(valid);
        }
      } catch {}
    };

    fetchOnlineDrivers();

    const channel = supabase
      .channel(`online-drivers-passenger-${networkTick}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'drivers' },
        () => fetchOnlineDrivers()
      )
      .subscribe();

    const pollInterval = setInterval(fetchOnlineDrivers, 15000);

    return () => {
      clearInterval(pollInterval);
      supabase.removeChannel(channel);
    };
  }, [session?.user?.id, networkTick]);

  // Dibujar marcadores de conductores disponibles en el mapa (cuando no hay viaje activo)
  useEffect(() => {
    if (!mapInstance.current || !nearbyDriversLayer.current) return;
    nearbyDriversLayer.current.clearLayers();

    if (trackedRide) return;

    onlineDrivers.forEach((drv) => {
      const lat = Number(drv.current_lat);
      const lng = Number(drv.current_lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      L.marker([lat, lng], { icon: nearbyDriverIcon })
        .bindPopup(
          `<div style="font-size:12px;"><strong>${drv.vehicle || 'Vayko'}</strong><br/>${drv.full_name || 'Conductor'}</div>`
        )
        .addTo(nearbyDriversLayer.current);
    });
  }, [onlineDrivers, trackedRide?.id, session?.user?.id]);

  // -------------------------------------------------------------------------
  // Efectos: Sesión, perfil, lugares guardados, Push, PWA, viajes y alertas
  // -------------------------------------------------------------------------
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

  useEffect(() => {
    const user = session?.user;
    if (!user) {
      setPassengerProfile(null);
      setSavedPlaces([]);
      initialAutoGpsDoneRef.current = false;
      return;
    }

    const meta = user.user_metadata || {};
    const initialName = meta.full_name || '';
    const initialPhone = meta.phone || '';
    const initialEmail = meta.email || user.email || '';

    setPassengerProfile({
      id: user.id,
      full_name: initialName,
      phone: initialPhone,
      email: initialEmail
    });
    if (initialName) {
      setPassengerName((prev) => prev || initialName);
    }

    supabase
      .from('passengers')
      .select('*')
      .eq('id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setPassengerProfile(data);
          if (data.full_name) {
            setPassengerName((prev) => prev || data.full_name);
          }
        }
      })
      .catch(() => {});

    supabase
      .from('saved_places')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true })
      .then(({ data }) => {
        if (Array.isArray(data)) setSavedPlaces(data);
      })
      .catch(() => {});
  }, [session?.user?.id]);

  const handleSaveCurrentDropoff = async () => {
    const uid = session?.user?.id;
    if (!uid || !hasDropoffSelected || !dropoffText.trim()) return;
    const rawLabel = window.prompt(t.savePlacePrompt, 'Casa');
    const cleanLabel = String(rawLabel || '').trim();
    if (!cleanLabel) return;

    const { data, error } = await supabase
      .from('saved_places')
      .insert([
        {
          user_id: uid,
          label: cleanLabel,
          address: dropoffText.trim(),
          lat: dropoffCoords.lat,
          lng: dropoffCoords.lng
        }
      ])
      .select()
      .single();

    if (error) {
      setDbError(error.message);
    } else if (data) {
      setSavedPlaces((prev) => [...prev, data]);
      setPaymentNotice(t.savedPlaceAdded);
    }
  };

  const handleDeleteSavedPlace = async (e, placeId) => {
    e.stopPropagation();
    const { error } = await supabase.from('saved_places').delete().eq('id', placeId);
    if (!error) {
      setSavedPlaces((prev) => prev.filter((p) => p.id !== placeId));
    }
  };

  const registerPassengerPush = async (interactive = false) => {
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        if (interactive) setShowIosGuide(true);
        return;
      }

      if (Notification.permission === 'default' && !interactive) return;

      const permission =
        Notification.permission === 'granted'
          ? 'granted'
          : await Notification.requestPermission();

      if (permission !== 'granted') return;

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
        await supabase.from('push_subscriptions').upsert(
          {
            user_id: session.user.id,
            app_role: 'passenger',
            endpoint: jsonSub.endpoint,
            p256dh: jsonSub.keys?.p256dh || '',
            auth: jsonSub.keys?.auth || '',
            updated_at: new Date().toISOString()
          },
          { onConflict: 'endpoint' }
        );
        setPassengerPushReady(true);
      }
    } catch (err) {
      console.error('Error registrando push en pasajero:', err);
    }
  };

  useEffect(() => {
    if (session?.user?.id) {
      registerPassengerPush(false);
    }
  }, [session?.user?.id]);

  useEffect(() => {
    if (!trackedRide?.id || !trackedRide?.status) return;
    const stageKey = `${trackedRide.id}:${trackedRide.status}`;
    if (lastAlertedStageRef.current === stageKey) return;

    if (trackedRide.status === 'accepted') {
      lastAlertedStageRef.current = stageKey;
      playAlertChime(false);
    } else if (trackedRide.status === 'arrived') {
      lastAlertedStageRef.current = stageKey;
      playAlertChime(true);
    }
  }, [trackedRide?.id, trackedRide?.status]);

  const myPastRides = useMemo(() => {
    const uid = session?.user?.id;
    const cleanName = (passengerProfile?.full_name || passengerName || '')
      .trim()
      .toLowerCase();

    return rides.filter((r) => {
      if (r.passenger_id && uid) return r.passenger_id === uid;
      if (cleanName && r.passenger_name) {
        return r.passenger_name.trim().toLowerCase() === cleanName;
      }
      return false;
    });
  }, [rides, session?.user?.id, passengerProfile?.full_name, passengerName]);

  const hasValidName = Boolean(passengerName.trim());
  const hasValidPickup = hasPickupSelected;
  const hasValidDropoff = hasDropoffSelected;
  const hasAllTripInputs = hasValidName && hasValidPickup && hasValidDropoff;
  const hasCalculatedQuote = Boolean(
    hasAllTripInputs &&
      routeStats &&
      Number.isFinite(Number(routeStats.miles)) &&
      Number(routeStats.miles) > 0 &&
      Number.isFinite(Number(routeStats.minutes)) &&
      Number(routeStats.minutes) > 0
  );

  const getLocalizedWhenLabel = (ride) => {
    if (!ride) return t.nowValue;
    const saved = rideScheduleMeta[ride.id];
    if (
      !saved ||
      saved === 'As soon as possible (Now)' ||
      saved === 'Lo antes posible (Ahora)' ||
      saved === 'NOW'
    ) {
      return t.nowValue;
    }
    return saved;
  };

  useEffect(() => {
    const standaloneCheck =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;
    setIsStandalone(standaloneCheck);

    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') setDeferredPrompt(null);
      return;
    }
    if (isIosDevice) setShowIosGuide(true);
  };

  useEffect(() => {
    pinAdjustModeRef.current = pinAdjustMode;
    if (mapInstance.current) {
      const timer = setTimeout(() => {
        mapInstance.current?.invalidateSize();
      }, 180);
      return () => clearTimeout(timer);
    }
  }, [pinAdjustMode, currentRideId, trackedRide?.status, session?.user?.id, sheetState]);

  const notifyDriversNewRide = (rideId, passengerLabel, fromAddr, toAddr, fareAmount) => {
    fetch('/api/send-push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        target_role: 'driver',
        title: 'Vayko • Nueva solicitud de viaje',
        body: `${passengerLabel}: ${fromAddr} → ${toAddr} ($${Number(fareAmount).toFixed(2)})`,
        url: '/',
        tag: `new-ride-${rideId}`
      })
    }).catch(() => {});
  };

  const fetchRides = async () => {
    const uid = session?.user?.id;
    let query = supabase
      .from('rides')
      .select('*')
      .order('created_at', { ascending: false });

    if (uid) {
      query = query.eq('passenger_id', uid);
    }

    const { data, error } = await query;

    if (error) {
      setDbError(error.message);
    } else {
      setDbError(null);
      setRides(data || []);
    }
  };

  useEffect(() => {
    if (!session?.user) return;
    fetchRides();
    const channel = supabase
      .channel(`rides-realtime-passenger-${networkTick}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rides' }, () => {
        fetchRides();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.user?.id, networkTick]);

  useEffect(() => {
    if (!session?.user || !currentRideId) return;
    const isActive = ['pending', 'accepted', 'arrived', 'in_progress'].includes(
      trackedRide?.status || ''
    );
    if (!isActive) return;

    const interval = setInterval(() => {
      fetchRides();
    }, 3000);

    return () => clearInterval(interval);
  }, [session?.user?.id, currentRideId, trackedRide?.status]);

  // Verificar retorno desde Stripe Checkout
  useEffect(() => {
    if (processedSessionRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const paymentState = params.get('payment');
    const sessionId = params.get('session_id');

    if (paymentState === 'cancelled') {
      processedSessionRef.current = true;
      setPaymentNotice(t.paymentCancelledNotice);
      window.history.replaceState({}, '', window.location.pathname);
      return;
    }

    if (paymentState === 'success' && sessionId) {
      processedSessionRef.current = true;
      const finalizePaidRide = async () => {
        setVerifyingPayment(true);
        try {
          const { data: existing } = await supabase
            .from('rides')
            .select('*')
            .eq('stripe_session_id', sessionId)
            .maybeSingle();

          if (existing) {
            setCurrentRideId(existing.id);
            localStorage.setItem('vayko_active_ride', existing.id);
            window.history.replaceState({}, '', window.location.pathname);
            setVerifyingPayment(false);
            fetchRides();
            return;
          }

          const res = await fetch(`/api/verify-session?session_id=${encodeURIComponent(sessionId)}`);
          const verifyJson = await res.json();

          if (!res.ok || !verifyJson.paid) {
            throw new Error(verifyJson.error || 'No se pudo verificar el pago.');
          }

          const { data: authData } = await supabase.auth.getUser();
          const meta = verifyJson.metadata || {};
          const resolvedPassengerId = authData?.user?.id || meta.passenger_id || null;
          const resolvedPassengerName =
            meta.passenger_name || passengerName.trim() || t.defaultPassenger;
          const resolvedPickup = meta.pickup || 'Connecticut';
          const resolvedDropoff = meta.dropoff || 'New Haven, CT';
          const resolvedFare = Number(meta.fare || 0);

          const { data, error } = await supabase
            .from('rides')
            .insert([
              {
                passenger_id: resolvedPassengerId,
                passenger_name: resolvedPassengerName,
                pickup: resolvedPickup,
                dropoff: resolvedDropoff,
                pickup_lat: meta.pickup_lat ? Number(meta.pickup_lat) : null,
                pickup_lng: meta.pickup_lng ? Number(meta.pickup_lng) : null,
                dropoff_lat: meta.dropoff_lat ? Number(meta.dropoff_lat) : null,
                dropoff_lng: meta.dropoff_lng ? Number(meta.dropoff_lng) : null,
                distance_miles: Number(meta.distance_miles || 0),
                duration_min: Number(meta.duration_min || 0),
                service_type: meta.service_type || 'VAYKO X',
                fare: resolvedFare,
                status: 'pending',
                payment_status: 'paid',
                payment_method: 'stripe',
                stripe_session_id: sessionId
              }
            ])
            .select()
            .single();

          if (error) {
            setDbError(error.message);
          } else if (data) {
            if (meta.when_label) {
              const updatedMeta = { ...rideScheduleMeta, [data.id]: meta.when_label };
              setRideScheduleMeta(updatedMeta);
              localStorage.setItem('vayko_ride_schedule', JSON.stringify(updatedMeta));
            }
            setCurrentRideId(data.id);
            localStorage.setItem('vayko_active_ride', data.id);
            notifyDriversNewRide(
              data.id,
              resolvedPassengerName,
              resolvedPickup,
              resolvedDropoff,
              resolvedFare
            );
            fetchRides();
          }
        } catch (err) {
          setDbError(err.message);
        } finally {
          window.history.replaceState({}, '', window.location.pathname);
          setVerifyingPayment(false);
        }
      };

      finalizePaidRide();
    }
  }, []);

  // -------------------------------------------------------------------------
  // Mapa (ArcGIS World Dark Gray Base), rutas OSRM y ubicación GPS automática
  // -------------------------------------------------------------------------
  const applyPickupPinLocation = async (lat, lng, fillIfEmpty = false) => {
    setPickupCoords({ lat, lng });
    setHasPickupSelected(true);
    if (!fillIfEmpty && pickupText.trim()) return;

    try {
      const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`);
      const data = await res.json();
      const addr = data.address || {};
      const street = [addr.house_number, addr.road].filter(Boolean).join(' ') || data.name;
      const cityState = [
        addr.city || addr.town || addr.village || addr.county,
        addr.state_code || addr.state
      ]
        .filter(Boolean)
        .join(', ');
      const label = [street, cityState].filter(Boolean).join(', ');
      if (label && (!pickupText.trim() || fillIfEmpty)) {
        setPickupText(label);
      }
    } catch {}
  };

  const handleRecenterMap = () => {
    if (!mapInstance.current) return;
    if (lastBoundsRef.current) {
      mapInstance.current.fitBounds(lastBoundsRef.current, {
        paddingTopLeft: [40, 120],
        paddingBottomRight: [40, 320],
        maxZoom: 15,
        animate: true
      });
    } else {
      centerPointAboveSheet(mapInstance.current, pickupCoords.lat, pickupCoords.lng, 14, true);
    }
  };

  const handleUseCurrentGPS = (silent = false) => {
    if (!navigator.geolocation) {
      if (!silent) alert(t.noGpsSupport);
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setPickupCoords({ lat, lng });
        setHasPickupSelected(true);
        setPickupSuggestions([]);
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`
          );
          const data = await res.json();
          const addr = data.address || {};
          const street = [addr.house_number, addr.road].filter(Boolean).join(' ') || data.name;
          const cityState = [
            addr.city || addr.town || addr.village || addr.county,
            addr.state_code || addr.state
          ]
            .filter(Boolean)
            .join(', ');
          const label =
            [street, cityState].filter(Boolean).join(', ') ||
            `GPS (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
          setPickupText(label);
        } catch {
          setPickupText(`GPS (${lat.toFixed(4)}, ${lng.toFixed(4)})`);
        }
        setGpsLoading(false);
      },
      () => {
        if (!silent) alert(t.gpsAlert);
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 10000 }
    );
  };

  // Ubicar automáticamente al pasajero al abrir la app cuando no hay viaje activo
  useEffect(() => {
    if (!session?.user?.id) return;
    if (initialAutoGpsDoneRef.current) return;
    initialAutoGpsDoneRef.current = true;
    if (!currentRideId) {
      handleUseCurrentGPS(true);
    }
  }, [session?.user?.id, currentRideId]);

  useEffect(() => {
    if (!session?.user || !mapRef.current) return;
    if (mapInstance.current) return;

    const map = L.map(mapRef.current, { zoomControl: false, attributionControl: false }).setView(
      [pickupCoords.lat, pickupCoords.lng],
      14
    );

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
      { maxZoom: 16 }
    ).addTo(map);

    map.on('click', (e) => {
      if (!pinAdjustModeRef.current) return;
      applyPickupPinLocation(e.latlng.lat, e.latlng.lng, false);
    });

    layerGroup.current = L.layerGroup().addTo(map);
    nearbyDriversLayer.current = L.layerGroup().addTo(map);
    mapInstance.current = map;

    return () => {
      map.remove();
      mapInstance.current = null;
      layerGroup.current = null;
      nearbyDriversLayer.current = null;
    };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!session?.user) return;

    const pickupPinIcon = L.divIcon({
      className: '',
      html: '<div style="width:16px;height:16px;border-radius:9999px;background:#3B82F6;border:3px solid #ffffff;box-shadow:0 0 14px rgba(59,130,246,0.9);"></div>',
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });

    const dropoffPinIcon = L.divIcon({
      className: '',
      html: '<div style="width:16px;height:16px;border-radius:4px;background:#0F172A;border:3px solid #60A5FA;box-shadow:0 0 12px rgba(96,165,250,0.85);"></div>',
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });

    let cancelled = false;

    const updateLiveOrQuoteRoute = async () => {
      const isLiveStage =
        trackedRide &&
        ['accepted', 'arrived', 'in_progress'].includes(trackedRide.status);

      if (isLiveStage) {
        setCalculatingQuote(false);
        const pLat = Number(trackedRide.pickup_lat ?? pickupCoords.lat);
        const pLng = Number(trackedRide.pickup_lng ?? pickupCoords.lng);
        const dLat = Number(trackedRide.dropoff_lat ?? dropoffCoords.lat);
        const dLng = Number(trackedRide.dropoff_lng ?? dropoffCoords.lng);

        const hasDriverCoords =
          Number.isFinite(Number(trackedRide.driver_lat)) &&
          Number.isFinite(Number(trackedRide.driver_lng));

        const drvLat = hasDriverCoords
          ? Number(trackedRide.driver_lat)
          : trackedRide.status !== 'in_progress'
          ? pLat + 0.015
          : pLat;
        const drvLng = hasDriverCoords
          ? Number(trackedRide.driver_lng)
          : trackedRide.status !== 'in_progress'
          ? pLng - 0.015
          : pLng;

        const targetLat = trackedRide.status === 'in_progress' ? dLat : pLat;
        const targetLng = trackedRide.status === 'in_progress' ? dLng : pLng;

        try {
          const url = `https://router.project-osrm.org/route/v1/driving/${drvLng},${drvLat};${targetLng},${targetLat}?overview=full&geometries=geojson`;
          const res = await fetch(url);
          const json = await res.json();

          if (cancelled) return;

          if (json.routes && json.routes.length > 0) {
            const route = json.routes[0];
            const miles = +(route.distance * 0.000621371).toFixed(1);
            const minutes = Math.max(1, Math.round(route.duration / 60));

            setLiveLegStats({
              phase: trackedRide.status,
              miles,
              minutes,
              hasDriverCoords
            });

            if (mapInstance.current && layerGroup.current) {
              layerGroup.current.clearLayers();
              const coords = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
              const routeColor =
                trackedRide.status === 'arrived'
                  ? '#fbbf24'
                  : trackedRide.status === 'accepted'
                  ? '#3B82F6'
                  : '#38BDF8';

              L.polyline(coords, {
                color: routeColor,
                weight: 9,
                opacity: 0.25,
                lineCap: 'round'
              }).addTo(layerGroup.current);

              L.polyline(coords, {
                color: routeColor,
                weight: 4.5,
                opacity: 0.95,
                lineCap: 'round'
              }).addTo(layerGroup.current);

              const driverMarker = L.marker([drvLat, drvLng], { icon: carMarkerIcon })
                .bindPopup(trackedRide?.driver_name || DRIVER_PROFILE.name || 'Driver')
                .addTo(layerGroup.current);

              L.marker([pLat, pLng], { icon: pickupPinIcon }).addTo(layerGroup.current);
              if (trackedRide.status === 'in_progress') {
                L.marker([dLat, dLng], { icon: dropoffPinIcon }).addTo(layerGroup.current);
              }

              const bounds = L.latLngBounds([
                ...coords,
                driverMarker.getLatLng(),
                [pLat, pLng],
                [dLat, dLng]
              ]);
              lastBoundsRef.current = bounds;

              const stageKey = `${trackedRide.id}-${trackedRide.status}`;
              if (lastFittedStageRef.current !== stageKey) {
                lastFittedStageRef.current = stageKey;
                mapInstance.current.fitBounds(bounds, {
                  paddingTopLeft: [40, 120],
                  paddingBottomRight: [40, 320],
                  maxZoom: 15
                });
              }
            }
            return;
          }
        } catch (err) {
          console.error('Error actualizando ruta en vivo:', err);
        }
      }

      if (cancelled) return;
      setLiveLegStats(null);
      lastFittedStageRef.current = '';

      const hasBothEndpoints = hasValidPickup && hasValidDropoff;

      if (!hasBothEndpoints) {
        setRouteStats(null);
        setCalculatingQuote(false);
        lastBoundsRef.current = null;
        if (mapInstance.current && layerGroup.current) {
          layerGroup.current.clearLayers();
          const currentMarker = L.marker([pickupCoords.lat, pickupCoords.lng], {
            draggable: true,
            icon: pickupPinIcon
          }).addTo(layerGroup.current);

          currentMarker.on('dragend', () => {
            const pos = currentMarker.getLatLng();
            applyPickupPinLocation(pos.lat, pos.lng, false);
          });

          centerPointAboveSheet(mapInstance.current, pickupCoords.lat, pickupCoords.lng, 14, true);
        }
        return;
      }

      setCalculatingQuote(true);

      try {
        const url = `https://router.project-osrm.org/route/v1/driving/${pickupCoords.lng},${pickupCoords.lat};${dropoffCoords.lng},${dropoffCoords.lat}?overview=full&geometries=geojson`;
        const res = await fetch(url);
        const json = await res.json();

        if (cancelled) return;

        if (json.routes && json.routes.length > 0) {
          const route = json.routes[0];
          const miles = +(route.distance * 0.000621371).toFixed(1);
          const minutes = Math.max(3, Math.round(route.duration / 60));
          setRouteStats({ miles, minutes });
          setSheetState('expanded');

          if (mapInstance.current && layerGroup.current) {
            layerGroup.current.clearLayers();
            const coords = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);

            L.polyline(coords, {
              color: '#3B82F6',
              weight: 9,
              opacity: 0.25,
              lineCap: 'round'
            }).addTo(layerGroup.current);

            const polyline = L.polyline(coords, {
              color: '#60A5FA',
              weight: 4.5,
              opacity: 0.95,
              lineCap: 'round'
            }).addTo(layerGroup.current);

            const pickupMarker = L.marker([pickupCoords.lat, pickupCoords.lng], {
              draggable: true,
              icon: pickupPinIcon
            }).addTo(layerGroup.current);

            pickupMarker.on('dragend', () => {
              const pos = pickupMarker.getLatLng();
              applyPickupPinLocation(pos.lat, pos.lng, false);
            });

            L.marker([dropoffCoords.lat, dropoffCoords.lng], {
              icon: dropoffPinIcon
            }).addTo(layerGroup.current);

            const bounds = polyline.getBounds();
            lastBoundsRef.current = bounds;
            mapInstance.current.fitBounds(bounds, {
              paddingTopLeft: [40, 100],
              paddingBottomRight: [40, 320],
              maxZoom: 15
            });
          }
        }
      } catch (err) {
        console.error('Error calculando ruta:', err);
        setRouteStats(null);
      } finally {
        if (!cancelled) setCalculatingQuote(false);
      }
    };

    updateLiveOrQuoteRoute();
    return () => {
      cancelled = true;
    };
  }, [
    session?.user?.id,
    pickupCoords,
    dropoffCoords,
    hasPickupSelected,
    hasDropoffSelected,
    hasValidPickup,
    hasValidDropoff,
    trackedRide?.id,
    trackedRide?.status,
    trackedRide?.driver_lat,
    trackedRide?.driver_lng
  ]);

  // -------------------------------------------------------------------------
  // Geocodificación y autocompletado rápido de direcciones (Photon + Nominatim)
  // -------------------------------------------------------------------------
  const buildViewbox = () => {
    const centerLat = pickupCoords.lat || 41.3839;
    const centerLng = pickupCoords.lng || -72.9026;
    const left = (centerLng - 0.85).toFixed(4);
    const top = (centerLat + 0.65).toFixed(4);
    const right = (centerLng + 0.85).toFixed(4);
    const bottom = (centerLat - 0.65).toFixed(4);
    return `${left},${top},${right},${bottom}`;
  };

  const queryNominatim = async (q, useBias = true) => {
    try {
      const viewboxParam = useBias ? `&viewbox=${buildViewbox()}&bounded=0` : '';
      const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&countrycodes=us&limit=8${viewboxParam}&q=${encodeURIComponent(q)}`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    } catch {
      return [];
    }
  };

  const queryPhotonFallback = async (q, typedTrimmed) => {
    try {
      const centerLat = pickupCoords.lat || 41.3839;
      const centerLng = pickupCoords.lng || -72.9026;
      const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${centerLat}&lon=${centerLng}&limit=10&lang=en`;
      const res = await fetch(url);
      if (!res.ok) return [];
      const data = await res.json();
      const features = Array.isArray(data?.features) ? data.features : [];

      return features
        .filter((f) => {
          const cc = f?.properties?.countrycode;
          return !cc || String(cc).toUpperCase() === 'US';
        })
        .map((f) => {
          const props = f.properties || {};
          const coords = f.geometry?.coordinates || [];
          const lng = Number(coords[0]);
          const lat = Number(coords[1]);
          const baseStreet =
            props.name ||
            [props.housenumber, props.street].filter(Boolean).join(' ') ||
            props.city ||
            typedTrimmed;
          const streetLine = [props.housenumber, props.street].filter(Boolean).join(' ');
          const cityState = [props.city || props.county, props.state].filter(Boolean).join(', ');
          const subtitle = [streetLine && streetLine !== baseStreet ? streetLine : null, cityState]
            .filter(Boolean)
            .join(' • ');
          const fullLabel =
            cityState && !baseStreet.toLowerCase().includes(cityState.toLowerCase())
              ? `${baseStreet}, ${cityState}`
              : baseStreet;

          return {
            title: baseStreet,
            subtitle: subtitle || 'United States',
            label: fullLabel,
            lat,
            lng
          };
        })
        .filter((item) => Number.isFinite(item.lat) && Number.isFinite(item.lng));
    } catch {
      return [];
    }
  };

  const formatSuggestionsList = (rawItems, typedTrimmed) => {
    const sorted = [...rawItems].sort(
      (a, b) =>
        distanceApprox(pickupCoords.lat, pickupCoords.lng, parseFloat(a.lat), parseFloat(a.lon)) -
        distanceApprox(pickupCoords.lat, pickupCoords.lng, parseFloat(b.lat), parseFloat(b.lon))
    );

    return sorted.slice(0, 8).map((item) => {
      const addr = item.address || {};
      const streetName = item.name || addr.road || item.display_name.split(',')[0];
      const area = [
        addr.city || addr.town || addr.village || addr.hamlet || addr.county,
        addr.state_code || addr.state
      ]
        .filter(Boolean)
        .join(', ');

      const hasUserNumber = /^\d+/.test(typedTrimmed);
      const userPrefix = hasUserNumber ? typedTrimmed.split(/\s+/)[0] : '';
      const startsWithNum = /^\d+/.test(streetName);
      const finalStreet =
        hasUserNumber && !startsWithNum ? `${userPrefix} ${streetName}` : streetName;
      const fullLabel =
        area && !finalStreet.toLowerCase().includes(area.toLowerCase())
          ? `${finalStreet}, ${area}`
          : finalStreet;

      return {
        title: finalStreet,
        subtitle: area || item.display_name,
        label: fullLabel,
        lat: parseFloat(item.lat),
        lng: parseFloat(item.lon)
      };
    });
  };

  const normalizeSearchQuery = (raw) => {
    return raw
      .trim()
      .replace(/\bmcdonals\b/gi, "McDonald's")
      .replace(/\bmcdonalds\b/gi, "McDonald's")
      .replace(/\bmcdonald\b/gi, "McDonald's")
      .replace(/\bstarbuks\b/gi, 'Starbucks')
      .replace(/\bwallmart\b/gi, 'Walmart')
      .replace(/\bdunkin\b/gi, "Dunkin'");
  };

  const searchAddress = (query, type) => {
    if (type === 'pickup') {
      setPickupText(query);
      setHasPickupSelected(false);
    } else {
      setDropoffText(query);
      setHasDropoffSelected(false);
      setRouteStats(null);
    }

    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);

    if (query.trim().length < 2) {
      type === 'pickup' ? setPickupSuggestions([]) : setDropoffSuggestions([]);
      setSearchingField(null);
      return;
    }

    setSearchingField(type);

    searchTimerRef.current = setTimeout(async () => {
      const typedTrimmed = query.trim();
      const normalizedQuery = normalizeSearchQuery(typedTrimmed);

      const withTimeout = (promise, ms = 2500) =>
        Promise.race([
          promise,
          new Promise((resolve) => setTimeout(() => resolve([]), ms))
        ]);

      try {
        const photonItems = await withTimeout(
          queryPhotonFallback(normalizedQuery, normalizedQuery),
          2500
        );

        let finalItems = Array.isArray(photonItems) ? photonItems : [];

        if (finalItems.length < 3) {
          const nominatimRaw = await withTimeout(
            queryNominatim(normalizedQuery, true),
            2500
          );
          const nominatimItems = Array.isArray(nominatimRaw)
            ? formatSuggestionsList(nominatimRaw, normalizedQuery)
            : [];
          finalItems = [...finalItems, ...nominatimItems];
        }

        const unique = [];
        for (const item of finalItems) {
          const exists = unique.some(
            (u) =>
              u.label.toLowerCase() === item.label.toLowerCase() ||
              distanceApprox(u.lat, u.lng, item.lat, item.lng) < 0.05
          );
          if (!exists) unique.push(item);
        }

        const primaryToken = normalizedQuery
          .toLowerCase()
          .split(/\s+/)[0]
          .replace(/[^a-z0-9]/g, '');

        unique.sort((a, b) => {
          const aNorm = `${a.title} ${a.subtitle}`.toLowerCase().replace(/[^a-z0-9]/g, '');
          const bNorm = `${b.title} ${b.subtitle}`.toLowerCase().replace(/[^a-z0-9]/g, '');
          const aMatch = primaryToken.length >= 3 && aNorm.includes(primaryToken);
          const bMatch = primaryToken.length >= 3 && bNorm.includes(primaryToken);
          if (aMatch && !bMatch) return -1;
          if (!aMatch && bMatch) return 1;
          return (
            distanceApprox(pickupCoords.lat, pickupCoords.lng, a.lat, a.lng) -
            distanceApprox(pickupCoords.lat, pickupCoords.lng, b.lat, b.lng)
          );
        });

        const finalList = unique.slice(0, 8);
        if (type === 'pickup') setPickupSuggestions(finalList);
        else setDropoffSuggestions(finalList);
      } catch {
        if (type === 'pickup') setPickupSuggestions([]);
        else setDropoffSuggestions([]);
      } finally {
        setSearchingField(null);
      }
    }, 250);
  };

  // -------------------------------------------------------------------------
  // Manejadores de sesión, solicitud de viaje, compartir y calificación
  // -------------------------------------------------------------------------
  const handlePassengerAuth = async (e) => {
    e.preventDefault();
    setAuthError('');

    const cleanEmail = authEmail.trim().toLowerCase();
    if (!cleanEmail) {
      setAuthError(t.emailRequiredError);
      return;
    }
    if (authPassword.length < 6) {
      setAuthError(t.passwordTooShort);
      return;
    }

    setSubmittingAuth(true);
    try {
      if (authMode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password: authPassword
        });
        if (error) throw error;
      } else {
        const cleanName = regFullName.trim();
        const fullPhone = formatFullPhone(regPhone, authCountry);

        if (!cleanName) throw new Error(t.nameRequired);
        if (!fullPhone || fullPhone.replace(/\D/g, '').length < 7) {
          throw new Error(t.phoneRequiredError);
        }
        if (authPassword !== authConfirmPassword) {
          throw new Error(t.passwordsMismatch);
        }

        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password: authPassword,
          options: {
            data: {
              full_name: cleanName,
              phone: fullPhone,
              email: cleanEmail
            }
          }
        });
        if (error) throw error;

        setPassengerName(cleanName);
        setPassengerProfile({
          id: data?.user?.id || '',
          full_name: cleanName,
          phone: fullPhone,
          email: cleanEmail
        });

        if (data?.user) {
          await supabase
            .from('passengers')
            .upsert({
              id: data.user.id,
              full_name: cleanName,
              phone: fullPhone,
              email: cleanEmail
            })
            .catch(() => {});
        }
      }
    } catch (err) {
      setAuthError(err?.message || 'Error de autenticación.');
    } finally {
      setSubmittingAuth(false);
    }
  };

  const handlePassengerLogout = async () => {
    await supabase.auth.signOut();
    setPassengerProfile(null);
    setPassengerName('');
    setAuthPassword('');
    setAuthConfirmPassword('');
    setShowChatModal(false);
    setUnreadChatCount(0);
    setShowHistoryModal(false);
  };

  const calculatePrice = (tier) => {
    if (!hasCalculatedQuote) return null;
    const quote = getTierPricing(tier, routeStats);
    return quote ? quote.vaykoFare.toFixed(2) : null;
  };

  const formatScheduleText = (scheduledFlag, dateVal, timeVal) => {
    if (!scheduledFlag || !dateVal || !timeVal) return 'NOW';
    return `${dateVal} • ${timeVal}`;
  };

  const handleRequestRide = async () => {
    const cleanName = passengerName.trim();
    const basePickup =
      pickupText.trim() ||
      (hasPickupSelected ? `Pin (${pickupCoords.lat.toFixed(4)}, ${pickupCoords.lng.toFixed(4)})` : '');
    const finalDropoff = dropoffText.trim();

    if (!cleanName || !basePickup || !finalDropoff) {
      setDbError(t.quotePendingHint);
      return;
    }

    // Bloquea la solicitud si no hay coordenadas confirmadas de la lista / GPS / pin
    if (!hasPickupSelected || !hasDropoffSelected) {
      setDbError(t.quotePendingHint);
      return;
    }

    // Bloquea la solicitud si la ruta real en OSRM no se ha calculado
    if (
      !routeStats ||
      !Number.isFinite(Number(routeStats.miles)) ||
      Number(routeStats.miles) <= 0 ||
      !Number.isFinite(Number(routeStats.minutes)) ||
      Number(routeStats.minutes) <= 0
    ) {
      setDbError(t.calculatingRoute);
      return;
    }

    const resolvedPickup = pickupCoords;
    const resolvedDropoff = dropoffCoords;

    if (
      !Number.isFinite(Number(resolvedPickup?.lat)) ||
      !Number.isFinite(Number(resolvedPickup?.lng)) ||
      !Number.isFinite(Number(resolvedDropoff?.lat)) ||
      !Number.isFinite(Number(resolvedDropoff?.lng))
    ) {
      setDbError(t.quotePendingHint);
      return;
    }

    const activeRoute = {
      miles: Number(routeStats.miles),
      minutes: Number(routeStats.minutes),
    };

    const whenLabel = formatScheduleText(isScheduled, scheduledDate, scheduledTime);
    const storedPickup = isScheduled ? `${basePickup} [${whenLabel}]` : basePickup;

    setLoading(true);
    setDbError(null);
    setPaymentNotice(null);

    try {
      const tierObj = t.tiers.find((item) => item.id === selectedTier) || t.tiers[0];
      const pricing = getTierPricing(tierObj, activeRoute);
      if (!pricing) {
        throw new Error(t.quotePendingHint);
      }
      const fare = pricing.vaykoFare;

      if (paymentMode === 'online') {
        const controller = new AbortController();
        const fetchTimer = setTimeout(() => controller.abort(), 12000);

        let res;
        try {
          res = await fetch('/api/create-checkout-session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              passenger_id: session?.user?.id || '',
              passenger_name: cleanName,
              passenger_phone: passengerProfile?.phone || '',
              pickup: storedPickup,
              dropoff: finalDropoff,
              pickup_lat: resolvedPickup.lat,
              pickup_lng: resolvedPickup.lng,
              dropoff_lat: resolvedDropoff.lat,
              dropoff_lng: resolvedDropoff.lng,
              distance_miles: activeRoute.miles,
              duration_min: activeRoute.minutes,
              service_type: tierObj.name,
              fare,
              when_label: whenLabel
            })
          });
        } finally {
          clearTimeout(fetchTimer);
        }

        const rawText = await res.text();
        let sessionData = {};
        try {
          sessionData = JSON.parse(rawText);
        } catch {
          throw new Error(
            `El servidor de pagos devolvió una respuesta inválida (HTTP ${res.status}). Verifica /api/create-checkout-session en Vercel.`
          );
        }

        if (!res.ok || !sessionData.url) {
          throw new Error(sessionData.error || 'No se pudo iniciar el pago con Stripe.');
        }

        window.location.assign(sessionData.url);
        return;
      }

      const { data, error } = await supabase
        .from('rides')
        .insert([
          {
            passenger_id: session?.user?.id || null,
            passenger_name: cleanName,
            pickup: storedPickup,
            dropoff: finalDropoff,
            pickup_lat: resolvedPickup.lat,
            pickup_lng: resolvedPickup.lng,
            dropoff_lat: resolvedDropoff.lat,
            dropoff_lng: resolvedDropoff.lng,
            distance_miles: activeRoute.miles,
            duration_min: activeRoute.minutes,
            service_type: tierObj.name,
            fare,
            tip: 0,
            status: 'pending',
            payment_status: 'unpaid',
            payment_method: 'cash'
          }
        ])
        .select()
        .single();

      if (error) throw error;

      if (data) {
        const updatedMeta = { ...rideScheduleMeta, [data.id]: whenLabel };
        setRideScheduleMeta(updatedMeta);
        localStorage.setItem('vayko_ride_schedule', JSON.stringify(updatedMeta));
        setCurrentRideId(data.id);
        localStorage.setItem('vayko_active_ride', data.id);
        setSheetState('compact');
        setRatingStars(5);
        setSelectedTip(0);
        setCustomTipInput('');
        setRatingComment('');
        setRatingSubmittedRideId(null);
        notifyDriversNewRide(data.id, cleanName, storedPickup, finalDropoff, fare);
        fetchRides();
      }
    } catch (err) {
      const msg =
        err?.name === 'AbortError'
          ? 'Tiempo de espera agotado al conectar con Stripe. Intenta de nuevo.'
          : err?.message || 'Error al procesar la solicitud.';
      setDbError(msg);
    } finally {
      setPinAdjustMode(false);
      setLoading(false);
    }
  };

  const handleShareLiveTrip = async (ride, driverInfo) => {
    const lat = ride?.driver_lat || ride?.pickup_lat || pickupCoords.lat;
    const lng = ride?.driver_lng || ride?.pickup_lng || pickupCoords.lng;
    const mapLink = `https://maps.google.com/?q=${lat},${lng}`;
    const shareMessage = t.shareTripText({
      driverName: driverInfo.name,
      vehicle: driverInfo.vehicle,
      plate: driverInfo.plate,
      pickup: ride.pickup,
      dropoff: ride.dropoff,
      mapLink
    });

    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Vayko Live Trip',
          text: shareMessage
        });
        return;
      } catch {}
    }

    try {
      await navigator.clipboard.writeText(shareMessage);
      alert(t.shareCopiedAlert);
    } catch {
      window.open(`https://wa.me/?text=${encodeURIComponent(shareMessage)}`, '_blank');
    }
  };

  const resetRideForm = () => {
    setCurrentRideId(null);
    setLiveLegStats(null);
    setRouteStats(null);
    setExpandedDriverModal(false);
    setShowChatModal(false);
    setUnreadChatCount(0);
    setSheetState('compact');
    setPickupText('');
    setDropoffText('');
    setHasPickupSelected(false);
    setHasDropoffSelected(false);
    setPickupSuggestions([]);
    setDropoffSuggestions([]);
    setPinAdjustMode(false);
    setIsScheduled(false);
    setRatingStars(5);
    setSelectedTip(0);
    setCustomTipInput('');
    setRatingComment('');
    setRatingSubmittedRideId(null);
    lastBoundsRef.current = null;
    lastFittedStageRef.current = '';
    lastAlertedStageRef.current = '';
    localStorage.removeItem('vayko_active_ride');
    localStorage.removeItem('transy_active_ride');
    if (layerGroup.current) {
      layerGroup.current.clearLayers();
    }
    handleUseCurrentGPS(true);
  };

  const handleSubmitRatingAndTip = async (ride) => {
    if (!ride?.id) return;
    setSubmittingRating(true);
    setDbError(null);

    const parsedCustom = customTipInput !== '' ? Math.max(0, Number(customTipInput) || 0) : null;
    const finalTip = +(parsedCustom !== null ? parsedCustom : selectedTip).toFixed(2);

    const { error } = await supabase
      .from('rides')
      .update({
        rating: ratingStars,
        tip: finalTip,
        review_comment: ratingComment.trim() || null
      })
      .eq('id', ride.id);

    setSubmittingRating(false);
    if (error) {
      setDbError(error.message);
    } else {
      await fetchRides();
      resetRideForm();
    }
  };

  const handleRepeatTripFromHistory = (pastRide) => {
    setShowHistoryModal(false);
    setSelectedReceiptRide(null);
    resetRideForm();
    setPickupText(pastRide.pickup || '');
    setDropoffText(pastRide.dropoff || '');
    if (Number.isFinite(Number(pastRide.pickup_lat)) && Number.isFinite(Number(pastRide.pickup_lng))) {
      setPickupCoords({ lat: Number(pastRide.pickup_lat), lng: Number(pastRide.pickup_lng) });
      setHasPickupSelected(true);
    }
    if (Number.isFinite(Number(pastRide.dropoff_lat)) && Number.isFinite(Number(pastRide.dropoff_lng))) {
      setDropoffCoords({ lat: Number(pastRide.dropoff_lat), lng: Number(pastRide.dropoff_lng) });
      setHasDropoffSelected(true);
    }
  };

  const handleDismissTrackedRide = () => {
    resetRideForm();
  };

  const handleCancelRide = async (ride) => {
    if (!ride?.id) {
      resetRideForm();
      return;
    }

    const isPaidStripe =
      ride.payment_status === 'paid' && ride.payment_method === 'stripe';

    if (isPaidStripe) {
      const confirmMsg =
        ride.status === 'pending'
          ? t.cancelStripePendingConfirm
          : t.cancelStripeAssignedConfirm;
      if (!window.confirm(confirmMsg)) return;
    }

    let nextPaymentStatus = ride.payment_status;

    if (isPaidStripe && ride.stripe_session_id) {
      try {
        const res = await fetch('/api/refund-ride', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            session_id: ride.stripe_session_id,
            fee: ride.status === 'pending' ? 0 : 0
          })
        });
        if (res.ok) {
          nextPaymentStatus = 'refunded';
          setPaymentNotice(t.refundSuccessNotice);
        }
      } catch {}
    }

    await supabase
      .from('rides')
      .update({
        status: 'cancelled',
        payment_status: nextPaymentStatus
      })
      .eq('id', ride.id);

    await fetchRides();
    resetRideForm();
  };

  // -------------------------------------------------------------------------
  // Vistas de carga y autenticación (Azul oscuro + Negro)
  // -------------------------------------------------------------------------
  const hasAssignedDriver =
    trackedRide &&
    ['accepted', 'arrived', 'in_progress'].includes(trackedRide.status);
  const localizedWhenText = getLocalizedWhenLabel(trackedRide);
  const outboundMessage = trackedRide
    ? t.smsTemplate(
        trackedRide.passenger_name,
        trackedRide.pickup,
        trackedRide.dropoff,
        localizedWhenText
      )
    : '';

  const driverInitials = (trackedRide?.driver_name || DRIVER_PROFILE.name || 'V')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

  const showInstallButton = !isStandalone && (Boolean(deferredPrompt) || isIosDevice);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#05070B] flex items-center justify-center text-slate-400 text-base">
        {t.authLoadingText}
      </div>
    );
  }

  if (!session?.user) {
    const passwordsMismatch =
      authMode === 'signup' &&
      authConfirmPassword.length > 0 &&
      authPassword !== authConfirmPassword;

    return (
      <div className="min-h-screen bg-[#05070B] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[#0B1220] border border-[#1E293B] rounded-3xl p-6 shadow-2xl space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-[#1D4ED8] flex items-center justify-center font-black text-white text-xl shadow-lg shadow-blue-900/50">
                V
              </div>
              <div>
                <h1 className="text-lg font-extrabold tracking-wider text-white leading-none">VAYKO</h1>
                <p className="text-xs text-blue-300/80 mt-1">{t.authSubtitle}</p>
              </div>
            </div>

            <div className="flex bg-[#05070B] p-0.5 rounded-lg border border-[#1E293B] text-xs font-bold">
              <button
                type="button"
                onClick={() => changeLang('en')}
                className={`px-2.5 py-1 rounded-md transition ${
                  lang === 'en' ? 'bg-[#1D4ED8] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => changeLang('es')}
                className={`px-2.5 py-1 rounded-md transition ${
                  lang === 'es' ? 'bg-[#1D4ED8] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                ES
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 bg-[#05070B] p-1 rounded-xl border border-[#1E293B]">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError('');
                setAuthConfirmPassword('');
              }}
              className={`py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                authMode === 'login'
                  ? 'bg-[#1D4ED8] text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" />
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
                  ? 'bg-[#1D4ED8] text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              {t.signupTab}
            </button>
          </div>

          <form onSubmit={handlePassengerAuth} className="space-y-3.5">
            {authMode === 'signup' && (
              <>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">{t.fullNameLabel}</label>
                  <input
                    type="text"
                    required
                    value={regFullName}
                    onChange={(e) => setRegFullName(e.target.value)}
                    placeholder={t.fullNamePlaceholder}
                    className="w-full bg-[#05070B] border border-[#1E293B] focus:border-[#3B82F6] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">{t.phoneRequiredLabel}</label>
                  <div className="flex gap-2">
                    <select
                      value={authCountry}
                      onChange={(e) => setAuthCountry(e.target.value)}
                      className="bg-[#05070B] border border-[#1E293B] focus:border-[#3B82F6] rounded-xl px-2.5 py-2.5 text-xs text-white outline-none shrink-0"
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
                      placeholder={t.phonePlaceholder}
                      className="w-full bg-[#05070B] border border-[#1E293B] focus:border-[#3B82F6] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs text-slate-400 mb-1">{t.emailRequiredLabel}</label>
              <input
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder={t.emailPlaceholder}
                className="w-full bg-[#05070B] border border-[#1E293B] focus:border-[#3B82F6] rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">{t.passwordLabel}</label>
              <div className="relative">
                <input
                  type={showAuthPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder={t.passwordPlaceholder}
                  className="w-full bg-[#05070B] border border-[#1E293B] focus:border-[#3B82F6] rounded-xl pl-3.5 pr-11 py-2.5 text-sm text-white outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowAuthPassword(!showAuthPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 transition"
                >
                  {showAuthPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {authMode === 'signup' && (
              <div>
                <label className="block text-xs text-slate-400 mb-1">{t.confirmPasswordLabel}</label>
                <div className="relative">
                  <input
                    type={showAuthConfirm ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={authConfirmPassword}
                    onChange={(e) => setAuthConfirmPassword(e.target.value)}
                    placeholder={t.confirmPasswordPlaceholder}
                    className={`w-full bg-[#05070B] border rounded-xl pl-3.5 pr-11 py-2.5 text-sm text-white outline-none ${
                      passwordsMismatch
                        ? 'border-rose-500 focus:border-rose-500'
                        : 'border-[#1E293B] focus:border-[#3B82F6]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowAuthConfirm(!showAuthConfirm)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 transition"
                  >
                    {showAuthConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {passwordsMismatch && (
                  <p className="text-xs text-rose-400 mt-1">{t.passwordsMismatch}</p>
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
              className="w-full bg-[#1D4ED8] hover:bg-[#2563EB] disabled:opacity-50 text-white font-bold py-3.5 rounded-2xl transition shadow-lg shadow-blue-950/70 text-sm"
            >
              {submittingAuth
                ? t.processingAuth
                : authMode === 'login'
                ? t.loginBtn
                : t.signupBtn}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Vista principal del pasajero: Mapa full-screen + Bottom Sheet azul oscuro
  // -------------------------------------------------------------------------
  const sheetHeightClass =
    sheetState === 'expanded' ? 'max-h-[72dvh]' : 'max-h-[44dvh]';

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden overscroll-none bg-[#05070B] text-[#F8FAFC] font-sans">
      {/* Mapa de fondo a pantalla completa */}
      <div ref={mapRef} className="fixed inset-0 z-0 bg-[#05070B]" />

      {/* Gradiente superior sutil para legibilidad del header flotante */}
      <div className="fixed top-0 inset-x-0 h-24 bg-gradient-to-b from-[#05070B]/90 via-[#05070B]/40 to-transparent pointer-events-none z-10" />

      {/* Header flotante mínimo */}
      <header className="fixed top-0 inset-x-0 z-30 px-4 pt-3.5">
        <div className="max-w-lg mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 bg-[#0B1220]/90 backdrop-blur-md border border-[#1E293B] px-3 py-2 rounded-full shadow-lg min-w-0">
            <div className="w-7 h-7 rounded-full bg-[#1D4ED8] flex items-center justify-center font-black text-white text-xs shrink-0">
              V
            </div>
            <div className="min-w-0">
              <span className="font-bold tracking-wider text-xs text-white block leading-none">
                VAYKO
              </span>
              <span className="text-xs text-blue-300/90 truncate block mt-0.5 max-w-[130px]">
                {passengerProfile?.full_name || t.subtitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {showInstallButton && (
              <button
                type="button"
                onClick={handleInstallClick}
                className="px-3 py-2 rounded-full bg-[#1D4ED8]/90 hover:bg-[#2563EB] text-white text-xs font-bold flex items-center gap-1.5 shadow-lg backdrop-blur-md transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.installApp}</span>
              </button>
            )}

            <div className="flex bg-[#0B1220]/90 backdrop-blur-md p-0.5 rounded-full border border-[#1E293B] text-xs font-bold shadow-lg">
              <button
                onClick={() => changeLang('en')}
                className={`px-2.5 py-1.5 rounded-full transition ${
                  lang === 'en' ? 'bg-[#1D4ED8] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                EN
              </button>
              <button
                onClick={() => changeLang('es')}
                className={`px-2.5 py-1.5 rounded-full transition ${
                  lang === 'es' ? 'bg-[#1D4ED8] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                ES
              </button>
            </div>

            <button
              type="button"
              onClick={handlePassengerLogout}
              title={t.logoutTitle}
              className="p-2.5 rounded-full bg-[#0B1220]/90 hover:bg-rose-950/80 border border-[#1E293B] text-slate-300 hover:text-rose-300 backdrop-blur-md shadow-lg transition"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Banner superior en vivo cuando hay conductor asignado */}
      {hasAssignedDriver && liveLegStats && (
        <div className="fixed top-[72px] inset-x-0 z-20 px-4 pointer-events-none">
          <div className="max-w-lg mx-auto bg-[#0B1220]/95 backdrop-blur-md border border-[#3B82F6]/50 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-2 shadow-2xl pointer-events-auto">
            <div className="min-w-0">
              <div
                className={`text-sm font-bold truncate ${
                  trackedRide.status === 'arrived' ? 'text-amber-300' : 'text-blue-300'
                }`}
              >
                {trackedRide.status === 'arrived'
                  ? t.liveArrivedBanner
                  : liveLegStats.phase === 'accepted'
                  ? t.liveToPickup
                  : t.liveToDropoff}
              </div>
              {!liveLegStats.hasDriverCoords && (
                <div className="text-xs text-slate-400 truncate">{t.waitingDriverGps}</div>
              )}
            </div>
            <div className="text-right shrink-0">
              <div className="text-sm font-black text-white">
                {liveLegStats.minutes} min • {liveLegStats.miles} mi
              </div>
              <div className="text-xs text-blue-300/80">{t.liveRemaining}</div>
            </div>
          </div>
        </div>
      )}

      {/* Indicador discreto de conductores cercanos cuando no hay viaje activo */}
      {!trackedRide && onlineDrivers.length > 0 && (
        <div className="fixed top-[72px] left-4 z-20 pointer-events-none">
          <div className="bg-[#0B1220]/90 backdrop-blur-md border border-[#1E293B] px-3 py-1.5 rounded-full text-xs font-semibold text-blue-300 flex items-center gap-1.5 shadow-lg">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>{t.driversNearby(onlineDrivers.length)}</span>
          </div>
        </div>
      )}

      {/* Botón flotante para recentrar mapa */}
      <button
        type="button"
        onClick={handleRecenterMap}
        title={t.recenterTitle}
        className="fixed right-4 top-[134px] z-20 w-10 h-10 rounded-full bg-[#0B1220]/90 hover:bg-[#1E293B] active:scale-95 text-[#60A5FA] border border-[#1E293B] shadow-xl backdrop-blur-md flex items-center justify-center transition"
      >
        <LocateFixed className="w-4 h-4" />
      </button>

      {/* Bottom Sheet interactivo (sin animación de max-height para evitar flash blanco con el teclado) */}
      <div className="fixed bottom-0 inset-x-0 z-20 flex flex-col items-center px-0 sm:px-4 pb-0 bg-[#05070B]/0">
        <div
          className={`w-full max-w-lg bg-[#0B1220] border-t sm:border border-[#1E293B] rounded-t-3xl shadow-[0_-12px_40px_rgba(0,0,0,0.85)] ${sheetHeightClass} flex flex-col overflow-hidden`}
        >
          {/* Tirador interactivo */}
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

          <div className="overflow-y-auto overscroll-contain no-scrollbar px-4 pt-1 pb-28 space-y-3">
            {verifyingPayment && (
              <div className="bg-blue-950/80 border border-[#3B82F6]/50 text-blue-200 p-3 rounded-2xl text-sm flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#60A5FA] animate-pulse shrink-0" />
                <span>{t.verifyingPayment}</span>
              </div>
            )}

            {paymentNotice && (
              <div className="bg-amber-950/80 border border-amber-500/50 text-amber-200 p-3 rounded-2xl text-sm flex items-center justify-between gap-2">
                <span>{paymentNotice}</span>
                <button
                  onClick={() => setPaymentNotice(null)}
                  className="text-amber-300 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {dbError && (
              <div className="bg-rose-950/80 border border-rose-500/50 text-rose-200 p-3 rounded-2xl text-sm flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{dbError}</span>
              </div>
            )}

            {trackedRide ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`text-xs font-bold px-3 py-1 rounded-full ${
                        t.statuses[trackedRide.status]?.color || 'bg-slate-800 text-white'
                      }`}
                    >
                      {t.statuses[trackedRide.status]?.badge || trackedRide.status}
                    </span>
                    {trackedRide.payment_status === 'paid' ? (
                      <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-blue-950 text-blue-300 border border-blue-700/60">
                        {t.paidOnlineBadge}
                      </span>
                    ) : (
                      <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#05070B] text-slate-300 border border-[#1E293B]">
                        {t.payOnPickupBadge}
                      </span>
                    )}
                  </div>
                  <span className="text-2xl font-black text-white">
                    ${(Number(trackedRide.fare || 0) + Number(trackedRide.tip || 0)).toFixed(2)}
                  </span>
                </div>

                {trackedRide.status === 'arrived' && (
                  <div className="bg-amber-500/15 border border-amber-400/50 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-amber-200 text-sm font-bold">
                    <div className="flex items-center gap-2 min-w-0">
                      <BellRing className="w-4 h-4 text-amber-300 shrink-0 animate-bounce" />
                      <span className="truncate">{t.liveArrivedBanner}</span>
                    </div>
                    <span className="text-base font-black tabular-nums text-amber-300 shrink-0">
                      {waitCountdownText}
                    </span>
                  </div>
                )}

                {trackedRide.status === 'cancelled' && trackedRide.cancelled_reason === 'no_show' && (
                  <div className="bg-rose-950/60 border border-rose-500/50 rounded-2xl px-3.5 py-2.5 text-rose-200 text-sm font-bold">
                    {t.noShowCancelledBanner(trackedRide.cancellation_fee || 0)}
                  </div>
                )}

                <div>
                  <h2 className="text-base font-bold text-white">
                    {t.statuses[trackedRide.status]?.title}
                  </h2>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {t.serviceWord} {trackedRide.service_type} •{' '}
                    {hasAssignedDriver && liveLegStats
                      ? `${liveLegStats.miles} mi • ${liveLegStats.minutes} min (${t.liveRemaining})`
                      : `${trackedRide.distance_miles} mi (${trackedRide.duration_min} min)`}
                  </p>
                </div>

                <div className="space-y-2 text-sm bg-[#05070B] p-3.5 rounded-2xl border border-[#1E293B]">
                  <div className="flex items-start gap-2">
                    <Clock className="w-4 h-4 text-[#60A5FA] shrink-0 mt-0.5" />
                    <span className="text-slate-200 truncate">
                      <strong className="text-white">{t.whenWord}:</strong> {localizedWhenText}
                    </span>
                  </div>
                  <div className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-[#3B82F6] shrink-0 mt-0.5" />
                    <span className="text-slate-200 truncate">
                      <strong className="text-white">{t.originWord}:</strong> {trackedRide.pickup}
                    </span>
                  </div>
                  <div className="flex items-start gap-2">
                    <Navigation className="w-4 h-4 text-[#93C5FD] shrink-0 mt-0.5" />
                    <span className="text-slate-200 truncate">
                      <strong className="text-white">{t.dropoffWord}:</strong> {trackedRide.dropoff}
                    </span>
                  </div>
                </div>

                {hasAssignedDriver &&
                  (() => {
                    const assignedPhoto = trackedRide?.driver_photo || DRIVER_PROFILE?.photoUrl || '';
                    const assignedVehiclePhoto =
                      trackedRide?.driver_vehicle_photo || DRIVER_PROFILE?.vehiclePhotoUrl || '';
                    const assignedName =
                      trackedRide?.driver_name || DRIVER_PROFILE?.name || 'Conductor Vayko';
                    const assignedVehicle =
                      trackedRide?.driver_vehicle || DRIVER_PROFILE?.vehicle || 'Vehículo Vayko';
                    const assignedPlate = trackedRide?.driver_plate || '';
                    const rawPhone = String(
                      trackedRide?.driver_phone || DRIVER_PHONE || ''
                    ).replace(/\D/g, '');
                    const assignedPhone = rawPhone.length === 10 ? `1${rawPhone}` : rawPhone;

                    return (
                      <div className="space-y-2">
                        <div className="flex items-center gap-3 bg-[#05070B] border border-[#1E293B] rounded-2xl p-3">
                          <button
                            type="button"
                            onClick={() => setExpandedDriverModal(true)}
                            title={t.tapPhotoHint}
                            className="relative group shrink-0 focus:outline-none"
                          >
                            {assignedPhoto ? (
                              <img
                                src={assignedPhoto}
                                alt={assignedName}
                                className="w-12 h-12 rounded-full object-cover object-[50%_75%] border-2 border-[#3B82F6] group-hover:scale-105 transition shrink-0"
                              />
                            ) : (
                              <div className="w-12 h-12 rounded-full bg-blue-950 border border-[#3B82F6]/60 flex items-center justify-center text-blue-300 font-bold text-sm shrink-0">
                                {driverInitials || assignedName.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                          </button>

                          <div className="min-w-0 flex-1">
                            <p className="text-xs uppercase tracking-wider text-[#60A5FA] font-bold leading-none">
                              {t.driverCardLabel}
                            </p>
                            <p className="text-base font-bold text-white truncate mt-1">{assignedName}</p>
                            <p className="text-sm text-slate-300 truncate">
                              {assignedVehicle}
                              {assignedPlate ? ' • ' : ''}
                              {assignedPlate && (
                                <span className="font-bold text-blue-300 tracking-wide">
                                  {assignedPlate}
                                </span>
                              )}
                            </p>
                          </div>

                          {assignedVehiclePhoto && (
                            <button
                              type="button"
                              onClick={() => setExpandedDriverModal(true)}
                              className="shrink-0 focus:outline-none"
                              title={t.vehiclePhotoAlt}
                            >
                              <img
                                src={assignedVehiclePhoto}
                                alt={t.vehiclePhotoAlt}
                                className="w-16 h-11 rounded-lg object-cover border border-[#1E293B] shrink-0"
                              />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setUnreadChatCount(0);
                              setShowChatModal(true);
                            }}
                            className="relative bg-[#1D4ED8] hover:bg-[#2563EB] text-white font-bold py-2.5 rounded-xl text-sm flex items-center justify-center gap-1.5 transition"
                          >
                            <MessageCircle className="w-4 h-4" />
                            {t.chatBtn}
                            {unreadChatCount > 0 && (
                              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center">
                                {unreadChatCount}
                              </span>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleShareLiveTrip(trackedRide, {
                                name: assignedName,
                                vehicle: assignedVehicle,
                                plate: assignedPlate
                              })
                            }
                            className="bg-[#05070B] hover:bg-[#1E293B] text-slate-200 border border-[#1E293B] font-bold py-2.5 rounded-xl text-sm flex items-center justify-center gap-1.5 transition"
                          >
                            <Share2 className="w-4 h-4 text-[#60A5FA]" />
                            <span className="truncate">
                              {assignedPhone ? (lang === 'es' ? 'Compartir' : 'Share') : t.shareTripBtn}
                            </span>
                          </button>

                          {assignedPhone && (
                            <>
                              <a
                                href={`sms:${assignedPhone}&body=${encodeURIComponent(outboundMessage)}`}
                                className="bg-[#05070B] hover:bg-[#1E293B] text-slate-200 border border-[#1E293B] font-bold py-2.5 rounded-xl text-sm flex items-center justify-center gap-1.5 transition"
                              >
                                <MessageSquare className="w-4 h-4 text-[#60A5FA]" />
                                {t.smsBtn}
                              </a>
                              <a
                                href={`https://wa.me/${assignedPhone}?text=${encodeURIComponent(
                                  outboundMessage
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="bg-[#05070B] hover:bg-[#1E293B] text-blue-300 border border-[#1E293B] font-bold py-2.5 rounded-xl text-sm flex items-center justify-center gap-1.5 transition"
                              >
                                <MessageCircle className="w-4 h-4" />
                                {t.whatsappBtn}
                              </a>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })()}

                {trackedRide.status === 'completed' && (
                  <div className="bg-[#05070B] border border-[#1E293B] rounded-2xl p-3.5 space-y-3">
                    {trackedRide.rating || ratingSubmittedRideId === trackedRide.id ? (
                      <div className="text-center space-y-1.5 py-2">
                        <p className="text-sm font-bold text-[#60A5FA]">{t.ratingSavedBadge}</p>
                        <div className="flex justify-center gap-1">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={`w-5 h-5 ${
                                star <= (trackedRide.rating || ratingStars)
                                  ? 'text-amber-400 fill-amber-400'
                                  : 'text-slate-700'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="text-center">
                          <h3 className="text-base font-bold text-white">{t.rateTitle}</h3>
                          <p className="text-xs text-slate-400">{t.rateSubtitle}</p>
                        </div>

                        <div className="flex justify-center gap-2">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              onClick={() => setRatingStars(star)}
                              className="p-1 transition hover:scale-110"
                            >
                              <Star
                                className={`w-7 h-7 ${
                                  star <= ratingStars
                                    ? 'text-amber-400 fill-amber-400'
                                    : 'text-slate-600'
                                }`}
                              />
                            </button>
                          ))}
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs text-slate-400 block">
                            {t.tipSectionLabel}
                          </label>
                          <div className="grid grid-cols-4 gap-1.5">
                            {[0, 2, 5, 10].map((amt) => {
                              const isSelected = customTipInput === '' && selectedTip === amt;
                              return (
                                <button
                                  key={amt}
                                  type="button"
                                  onClick={() => {
                                    setSelectedTip(amt);
                                    setCustomTipInput('');
                                  }}
                                  className={`py-2 rounded-lg text-xs font-bold border transition ${
                                    isSelected
                                      ? 'bg-[#1D4ED8] text-white border-[#3B82F6]'
                                      : 'bg-[#0B1220] border-[#1E293B] text-slate-300 hover:border-slate-600'
                                  }`}
                                >
                                  {amt === 0 ? '$0' : `$${amt}`}
                                </button>
                              );
                            })}
                          </div>
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={customTipInput}
                            onChange={(e) => setCustomTipInput(e.target.value)}
                            placeholder={t.customTipPlaceholder}
                            className="w-full bg-[#0B1220] border border-[#1E293B] focus:border-[#3B82F6] rounded-xl px-3 py-2 text-sm text-white outline-none"
                          />
                        </div>

                        <input
                          type="text"
                          value={ratingComment}
                          onChange={(e) => setRatingComment(e.target.value)}
                          placeholder={t.commentPlaceholder}
                          className="w-full bg-[#0B1220] border border-[#1E293B] focus:border-[#3B82F6] rounded-xl px-3 py-2 text-sm text-white outline-none"
                        />

                        <button
                          type="button"
                          disabled={submittingRating}
                          onClick={() => handleSubmitRatingAndTip(trackedRide)}
                          className="w-full bg-[#1D4ED8] hover:bg-[#2563EB] text-white font-bold py-2.5 rounded-xl text-sm transition"
                        >
                          {submittingRating ? t.savingRating : t.submitRatingBtn}
                        </button>
                      </>
                    )}
                  </div>
                )}

                {trackedRide.status === 'completed' || trackedRide.status === 'cancelled' ? (
                  <button
                    onClick={handleDismissTrackedRide}
                    className="w-full bg-[#1D4ED8] hover:bg-[#2563EB] text-white font-bold py-3 rounded-2xl text-sm transition"
                  >
                    {t.bookAnother}
                  </button>
                ) : (
                  <button
                    onClick={() => handleCancelRide(trackedRide)}
                    className="w-full bg-transparent hover:bg-rose-950/40 text-slate-300 hover:text-rose-300 font-medium py-2 rounded-xl text-sm"
                  >
                    {t.cancelRide}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {/* Título + resumen de ruta y ahorro */}
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-extrabold text-white tracking-tight leading-none">
                      {t.whereToTitle}
                    </h2>
                    {hasCalculatedQuote && (
                      <p className="text-[11px] text-emerald-400 font-semibold mt-1">
                        {lang === 'es'
                          ? `${Math.round(PRICING_CONFIG.discountVsUberLyft * 100)}% más barato que Uber/Lyft`
                          : `${Math.round(PRICING_CONFIG.discountVsUberLyft * 100)}% cheaper than Uber/Lyft`}
                      </p>
                    )}
                  </div>
                  {hasCalculatedQuote ? (
                    <span className="text-xs font-bold text-[#60A5FA] bg-blue-950/90 border border-blue-700/60 px-3 py-1 rounded-full shrink-0">
                      {routeStats.miles} mi • {routeStats.minutes} min
                    </span>
                  ) : (
                    calculatingQuote && (
                      <span className="text-xs text-blue-300 animate-pulse">
                        {t.calculatingRoute}
                      </span>
                    )
                  )}
                </div>

                {/* Bloque unificado de Origen + Destino con línea conectora */}
                <div className="relative bg-[#05070B] border border-[#1E293B] rounded-2xl p-3 space-y-2.5 shadow-lg shadow-black/40">
                  <div className="absolute left-[23px] top-[34px] bottom-[34px] w-[2px] bg-gradient-to-b from-[#3B82F6] to-[#60A5FA]/50 pointer-events-none" />

                  {/* Pickup */}
                  <div className="relative">
                    <div className="flex items-center bg-[#0B1220] border border-[#1E293B] focus-within:border-[#3B82F6] rounded-xl px-3 py-2.5 transition">
                      <div className="w-3 h-3 rounded-full bg-[#3B82F6] ring-4 ring-[#3B82F6]/20 mr-3 shrink-0" />
                      <input
                        type="text"
                        value={pickupText}
                        onChange={(e) => searchAddress(e.target.value, 'pickup')}
                        onFocus={() => setSheetState('expanded')}
                        onBlur={() => setTimeout(() => setPickupSuggestions([]), 180)}
                        placeholder={t.pickupPlaceholder}
                        className="bg-transparent w-full text-sm text-white placeholder-slate-400 focus:outline-none"
                      />
                      {pickupText && (
                        <button
                          type="button"
                          onClick={() => {
                            setPickupText('');
                            setHasPickupSelected(false);
                            setPickupSuggestions([]);
                          }}
                          className="text-slate-400 hover:text-white ml-1"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    {searchingField === 'pickup' && (
                      <div className="text-xs text-slate-400 mt-1 px-1">{t.searchingAddr}</div>
                    )}
                    {pickupSuggestions.length > 0 && (
                      <div className="absolute left-0 right-0 mt-1.5 bg-[#0B1220] border border-[#1E293B] rounded-2xl shadow-2xl z-40 overflow-hidden max-h-48 overflow-y-auto">
                        {pickupSuggestions.map((item, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setPickupText(item.label);
                              setPickupCoords({ lat: item.lat, lng: item.lng });
                              setHasPickupSelected(true);
                              setPickupSuggestions([]);
                            }}
                            className="w-full text-left px-3.5 py-2.5 hover:bg-[#1E293B] border-b border-[#1E293B]/60 last:border-0 flex items-start gap-2.5"
                          >
                            <MapPin className="w-4 h-4 text-[#3B82F6] shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-white truncate">
                                {item.title}
                              </div>
                              {item.subtitle && (
                                <div className="text-xs text-slate-400 truncate">
                                  {item.subtitle}
                                </div>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Dropoff */}
                  <div className="relative">
                    <div className="flex items-center bg-[#0B1220] border-2 border-[#3B82F6] rounded-xl px-3 py-2.5 shadow-md shadow-blue-950/50 transition">
                      <div className="w-3 h-3 rounded-sm bg-[#60A5FA] ring-4 ring-[#60A5FA]/20 mr-3 shrink-0" />
                      <input
                        type="text"
                        value={dropoffText}
                        onChange={(e) => searchAddress(e.target.value, 'dropoff')}
                        onFocus={() => setSheetState('expanded')}
                        onBlur={() => setTimeout(() => setDropoffSuggestions([]), 180)}
                        placeholder={t.dropoffPlaceholder}
                        className="bg-transparent w-full text-sm font-semibold text-white placeholder-slate-400 focus:outline-none"
                      />
                      {dropoffText && (
                        <button
                          type="button"
                          onClick={() => {
                            setDropoffText('');
                            setHasDropoffSelected(false);
                            setDropoffSuggestions([]);
                          }}
                          className="text-slate-400 hover:text-white ml-1"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    {searchingField === 'dropoff' && (
                      <div className="text-xs text-slate-400 mt-1 px-1">{t.searchingAddr}</div>
                    )}
                    {dropoffText.trim().length > 2 &&
                      !hasDropoffSelected &&
                      dropoffSuggestions.length === 0 &&
                      searchingField !== 'dropoff' && (
                        <p className="text-[11px] text-amber-300/90 mt-1.5 px-1">
                          {t.quotePendingHint}
                        </p>
                      )}
                    {dropoffSuggestions.length > 0 && (
                      <div className="absolute left-0 right-0 mt-1.5 bg-[#0B1220] border border-[#1E293B] rounded-2xl shadow-2xl z-40 overflow-hidden max-h-52 overflow-y-auto">
                        {dropoffSuggestions.map((item, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                              setDropoffText(item.label);
                              setDropoffCoords({ lat: item.lat, lng: item.lng });
                              setHasDropoffSelected(true);
                              setDropoffSuggestions([]);
                            }}
                            className="w-full text-left px-3.5 py-2.5 hover:bg-[#1E293B] border-b border-[#1E293B]/60 last:border-0 flex items-start gap-2.5"
                          >
                            <Navigation className="w-4 h-4 text-[#60A5FA] shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-white truncate">
                                {item.title}
                              </div>
                              {item.subtitle && (
                                <div className="text-xs text-slate-400 truncate">
                                  {item.subtitle}
                                </div>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Lugares guardados + aeropuertos + acciones rápidas en una sola fila deslizable */}
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setIsScheduled((prev) => !prev)}
                    className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 border transition ${
                      isScheduled
                        ? 'bg-[#1D4ED8] text-white border-[#3B82F6]'
                        : 'bg-[#05070B] text-slate-200 border-[#1E293B] hover:border-slate-600'
                    }`}
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    {isScheduled ? t.scheduledBadge : t.scheduleOption}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleUseCurrentGPS(false)}
                    disabled={gpsLoading}
                    className="shrink-0 px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 bg-[#05070B] text-blue-300 border border-[#1E293B] hover:border-[#3B82F6] transition"
                  >
                    <Compass className={`w-3.5 h-3.5 ${gpsLoading ? 'animate-spin' : ''}`} />
                    {gpsLoading ? t.locating : t.useGps}
                  </button>

                  <button
                    type="button"
                    onClick={() => setPinAdjustMode((prev) => !prev)}
                    className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 border transition ${
                      pinAdjustMode
                        ? 'bg-[#1D4ED8] text-white border-[#3B82F6]'
                        : 'bg-[#05070B] text-slate-200 border-[#1E293B] hover:border-slate-600'
                    }`}
                  >
                    {pinAdjustMode ? <Check className="w-3.5 h-3.5" /> : <Move className="w-3.5 h-3.5" />}
                    {pinAdjustMode ? t.pinModeActive : t.pinModeBtn}
                  </button>

                  {AIRPORT_SHORTCUTS.map((airport) => (
                    <button
                      key={airport.id}
                      type="button"
                      onClick={() => {
                        setDropoffText(airport.address);
                        setDropoffCoords({ lat: airport.lat, lng: airport.lng });
                        setHasDropoffSelected(true);
                        setDropoffSuggestions([]);
                      }}
                      className="shrink-0 px-3 py-1.5 rounded-full bg-[#05070B] hover:bg-[#1E293B] border border-[#1E293B] hover:border-[#3B82F6] text-xs font-bold text-sky-300 flex items-center gap-1.5 transition"
                    >
                      <Navigation className="w-3 h-3 text-[#60A5FA]" />
                      <span>{airport.label}</span>
                    </button>
                  ))}

                  {savedPlaces.map((place) => (
                    <div
                      key={place.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => {
                        setDropoffText(place.address);
                        setDropoffCoords({ lat: Number(place.lat), lng: Number(place.lng) });
                        setHasDropoffSelected(true);
                        setDropoffSuggestions([]);
                      }}
                      className="shrink-0 pl-3 pr-2 py-1.5 rounded-full bg-[#05070B] hover:bg-[#1E293B] border border-[#1E293B] text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer transition"
                    >
                      <Bookmark className="w-3 h-3 text-[#60A5FA]" />
                      <span>{place.label}</span>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteSavedPlace(e, place.id)}
                        className="text-slate-500 hover:text-rose-400 ml-0.5"
                        title="Eliminar"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}

                  {hasDropoffSelected && (
                    <button
                      type="button"
                      onClick={handleSaveCurrentDropoff}
                      className="shrink-0 px-3 py-1.5 rounded-full bg-[#1D4ED8]/20 hover:bg-[#1D4ED8]/35 border border-[#3B82F6]/40 text-xs font-bold text-blue-300 flex items-center gap-1 transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{t.savePlaceBtn}</span>
                    </button>
                  )}
                </div>

                {/* Fecha y hora corregidas para móvil */}
                {isScheduled && (
                  <div className="grid grid-cols-2 gap-2.5 bg-[#05070B] border border-[#3B82F6]/40 p-3 rounded-2xl w-full overflow-hidden">
                    <div className="min-w-0">
                      <label className="text-xs text-slate-400 mb-1 block truncate">
                        {t.dateLabel}
                      </label>
                      <input
                        type="date"
                        value={scheduledDate}
                        onChange={(e) => setScheduledDate(e.target.value)}
                        className="w-full min-w-0 max-w-full box-border bg-[#0B1220] border border-[#1E293B] rounded-xl px-2.5 py-2 text-sm text-white focus:border-[#3B82F6] outline-none [color-scheme:dark]"
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="text-xs text-slate-400 mb-1 block truncate">
                        {t.timeLabel}
                      </label>
                      <input
                        type="time"
                        value={scheduledTime}
                        onChange={(e) => setScheduledTime(e.target.value)}
                        className="w-full min-w-0 max-w-full box-border bg-[#0B1220] border border-[#1E293B] rounded-xl px-2.5 py-2 text-sm text-white focus:border-[#3B82F6] outline-none [color-scheme:dark]"
                      />
                    </div>
                  </div>
                )}

                {/* Nombre del pasajero */}
                <div className="flex items-center bg-[#05070B] border border-[#1E293B] rounded-xl px-3.5 py-2.5 focus-within:border-[#3B82F6]">
                  <User className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
                  <input
                    type="text"
                    value={passengerName}
                    onChange={(e) => setPassengerName(e.target.value)}
                    placeholder={t.namePlaceholder}
                    className="bg-transparent w-full text-sm text-white placeholder-slate-400 focus:outline-none"
                  />
                </div>

                {/* Las opciones de carros, método de pago y botón de confirmar
                    solo aparecen cuando el pasajero ya eligió un destino con ruta calculada */}
                {hasCalculatedQuote && (
                  <>
                    <div className="space-y-2">
                      {t.tiers.map((tier) => {
                        const active = selectedTier === tier.id;
                        const quote = getTierPricing(tier, routeStats);
                        return (
                          <button
                            key={tier.id}
                            type="button"
                            onClick={() => setSelectedTier(tier.id)}
                            className={`w-full flex items-center justify-between px-3.5 py-3 rounded-2xl border transition text-left ${
                              active
                                ? 'bg-[#1D4ED8]/20 border-[#3B82F6] shadow-md shadow-blue-950/60'
                                : 'bg-[#05070B] border-[#1E293B] hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`p-2.5 rounded-xl shrink-0 ${
                                  active
                                    ? 'bg-[#1D4ED8] text-white'
                                    : 'bg-[#0B1220] text-slate-400 border border-[#1E293B]'
                                }`}
                              >
                                <Car className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-sm text-white">{tier.name}</span>
                                  <span className="text-[11px] font-semibold text-[#60A5FA]">
                                    {isScheduled ? t.scheduledBadge : tier.eta}
                                  </span>
                                </div>
                                <div className="text-xs text-slate-400 truncate">{tier.desc}</div>
                                {quote && quote.savings > 0 && (
                                  <div className="inline-flex items-center mt-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-bold text-emerald-300">
                                    {lang === 'es'
                                      ? `Ahorras $${quote.savings.toFixed(2)} vs otras apps`
                                      : `Save $${quote.savings.toFixed(2)} vs other apps`}
                                  </div>
                                )}
                              </div>
                            </div>

                            {quote && (
                              <div className="text-right shrink-0 pl-2">
                                <div className="text-[11px] text-slate-500 line-through">
                                  ${quote.marketFare.toFixed(2)}
                                </div>
                                <div className="font-black text-lg text-white leading-tight">
                                  ${quote.vaykoFare.toFixed(2)}
                                </div>
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Método de pago */}
                    <div className="grid grid-cols-2 gap-1.5 bg-[#05070B] p-1 rounded-xl border border-[#1E293B]">
                      <button
                        type="button"
                        onClick={() => setPaymentMode('online')}
                        className={`py-2.5 px-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                          paymentMode === 'online'
                            ? 'bg-[#1D4ED8] text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <CreditCard className="w-4 h-4 shrink-0" />
                        <span>{t.payOnlineOption}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMode('cash')}
                        className={`py-2.5 px-2 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                          paymentMode === 'cash'
                            ? 'bg-[#1D4ED8] text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        <Banknote className="w-4 h-4 shrink-0" />
                        <span>{t.payDriverOption}</span>
                      </button>
                    </div>

                    {/* Botón principal */}
                    {(() => {
                      const activeTierObj =
                        t.tiers.find((item) => item.id === selectedTier) || t.tiers[0];
                      const activePrice = calculatePrice(activeTierObj);

                      return (
                        <button
                          type="button"
                          onClick={handleRequestRide}
                          disabled={loading || verifyingPayment}
                          className="w-full bg-[#1D4ED8] hover:bg-[#2563EB] disabled:opacity-45 disabled:cursor-not-allowed text-white font-extrabold py-3.5 rounded-2xl transition shadow-lg shadow-blue-950/70 text-base flex items-center justify-center gap-2"
                        >
                          {loading
                            ? paymentMode === 'online'
                              ? t.redirectingPayment
                              : t.requesting
                            : paymentMode === 'online'
                            ? `${t.payAndConfirmBtn} ${selectedTier} • $${activePrice}`
                            : `${t.confirmBtn} ${selectedTier} • $${activePrice}`}
                        </button>
                      );
                    })()}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Barra inferior flotante tipo píldora (estilo Lyft) */}
      <nav className="fixed bottom-4 inset-x-0 z-30 flex justify-center pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2 bg-[#05070B]/90 backdrop-blur-xl border border-[#1E293B] px-3 py-2 rounded-full shadow-2xl">
          <button
            type="button"
            onClick={() => {
              setShowHistoryModal(false);
              setSelectedReceiptRide(null);
            }}
            className={`px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition ${
              !showHistoryModal
                ? 'bg-[#1D4ED8] text-white shadow-md shadow-blue-900/50'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Car className="w-4 h-4" />
            <span>{t.rideTabBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedReceiptRide(null);
              setShowHistoryModal(true);
            }}
            className={`px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition ${
              showHistoryModal
                ? 'bg-[#1D4ED8] text-white shadow-md shadow-blue-900/50'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <History className="w-4 h-4" />
            <span>{t.myTripsBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => registerPassengerPush(true)}
            title={passengerPushReady ? t.pushActiveBadge : t.enablePushTitle}
            className={`px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 transition ${
              passengerPushReady
                ? 'text-[#60A5FA] bg-blue-950/60 border border-blue-800/60'
                : 'text-amber-300 bg-amber-500/15 border border-amber-500/40 animate-pulse'
            }`}
          >
            <Bell className="w-4 h-4" />
            <span className="hidden sm:inline">{t.alertsTabBtn}</span>
          </button>
        </div>
      </nav>

      {/* Modal de chat en vivo con el conductor */}
      <RideChatModal
        isOpen={showChatModal && Boolean(trackedRide?.id)}
        onClose={() => setShowChatModal(false)}
        supabase={supabase}
        rideId={trackedRide?.id}
        senderRole="passenger"
        senderId={session?.user?.id}
        otherPartyId={trackedRide?.driver_id || null}
        otherPartyName={trackedRide?.driver_name || (lang === 'es' ? 'Conductor' : 'Driver')}
        lang={lang}
        accentColor="blue"
      />

      {/* Modal ampliado del conductor (fuera del bottom sheet para evitar recortes) */}
      {expandedDriverModal && hasAssignedDriver && (() => {
        const assignedPhoto = trackedRide?.driver_photo || DRIVER_PROFILE?.photoUrl || '';
        const assignedVehiclePhoto =
          trackedRide?.driver_vehicle_photo || DRIVER_PROFILE?.vehiclePhotoUrl || '';
        const assignedName =
          trackedRide?.driver_name || DRIVER_PROFILE?.name || 'Conductor Vayko';
        const assignedVehicle =
          trackedRide?.driver_vehicle || DRIVER_PROFILE?.vehicle || 'Vehículo Vayko';
        const assignedPlate = trackedRide?.driver_plate || '';

        return (
          <div
            onClick={() => setExpandedDriverModal(false)}
            className="fixed inset-0 z-[9999] bg-[#05070B]/90 backdrop-blur-md flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-sm max-h-[85dvh] overflow-y-auto bg-[#0B1220] border border-[#3B82F6]/40 rounded-3xl p-6 shadow-2xl flex flex-col items-center text-center space-y-4"
            >
              <button
                type="button"
                onClick={() => setExpandedDriverModal(false)}
                aria-label={t.closePreview}
                className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-[#05070B] hover:bg-[#1E293B] text-slate-300 flex items-center justify-center transition"
              >
                <X className="w-4 h-4" />
              </button>

              <span className="text-xs uppercase tracking-widest text-[#60A5FA] font-bold">
                {t.driverCardLabel}
              </span>

              <div className="p-1.5 rounded-full bg-gradient-to-tr from-[#1D4ED8] to-[#60A5FA] shadow-xl shrink-0">
                {assignedPhoto ? (
                  <img
                    src={assignedPhoto}
                    alt={assignedName}
                    className="w-32 h-32 rounded-full object-cover object-[50%_75%] border-4 border-[#05070B]"
                  />
                ) : (
                  <div className="w-32 h-32 rounded-full bg-[#05070B] flex items-center justify-center text-blue-300 font-black text-4xl">
                    {driverInitials || assignedName.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <h3 className="text-xl font-extrabold text-white leading-snug">
                  {assignedName}
                </h3>
                <p className="text-sm text-slate-300">{assignedVehicle}</p>
                {assignedPlate && (
                  <div className="inline-block px-4 py-1 rounded-full bg-blue-950 border border-[#3B82F6]/50 text-blue-200 font-black text-sm tracking-widest">
                    {assignedPlate}
                  </div>
                )}
              </div>

              {assignedVehiclePhoto && (
                <img
                  src={assignedVehiclePhoto}
                  alt={t.vehiclePhotoAlt}
                  className="w-full h-44 rounded-2xl object-cover border border-[#1E293B]"
                />
              )}
            </div>
          </div>
        );
      })()}

      {/* Modal de Historial y Recibos */}
      {showHistoryModal && (
        <div
          onClick={() => {
            setShowHistoryModal(false);
            setSelectedReceiptRide(null);
          }}
          className="fixed inset-0 z-50 bg-[#05070B]/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#0B1220] border border-[#1E293B] rounded-3xl p-5 shadow-2xl space-y-4 max-h-[82vh] flex flex-col"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-[#60A5FA]" />
                <h2 className="text-base font-bold text-white">
                  {selectedReceiptRide ? t.receiptTitle : t.myTripsTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (selectedReceiptRide) {
                    setSelectedReceiptRide(null);
                  } else {
                    setShowHistoryModal(false);
                  }
                }}
                className="p-1.5 rounded-full bg-[#05070B] hover:bg-[#1E293B] text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedReceiptRide ? (
              <div className="space-y-3 text-sm overflow-y-auto pr-1">
                <div className="bg-[#05070B] border border-[#1E293B] rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#60A5FA] uppercase">
                      {selectedReceiptRide.service_type || 'VAYKO X'}
                    </span>
                    <span className="text-xs text-slate-400">
                      {new Date(selectedReceiptRide.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-slate-200">
                    <strong className="text-white">{t.originWord}:</strong> {selectedReceiptRide.pickup}
                  </p>
                  <p className="text-slate-200">
                    <strong className="text-white">{t.dropoffWord}:</strong> {selectedReceiptRide.dropoff}
                  </p>
                  {selectedReceiptRide.driver_name && (
                    <p className="text-slate-400">
                      {t.driverCardLabel}: <strong className="text-white">{selectedReceiptRide.driver_name}</strong> ({selectedReceiptRide.driver_plate})
                    </p>
                  )}
                  <div className="border-t border-[#1E293B] pt-2.5 space-y-1">
                    <div className="flex justify-between text-slate-300">
                      <span>{t.baseFareLabel}</span>
                      <span>${Number(selectedReceiptRide.fare || 0).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-slate-300">
                      <span>{t.tipReceiptLabel}</span>
                      <span>${Number(selectedReceiptRide.tip || 0).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-base font-black text-[#60A5FA] pt-1 border-t border-[#1E293B]">
                      <span>{t.totalPaidLabel}</span>
                      <span>
                        $
                        {(
                          Number(selectedReceiptRide.fare || 0) +
                          Number(selectedReceiptRide.tip || 0)
                        ).toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleRepeatTripFromHistory(selectedReceiptRide)}
                  className="w-full bg-[#1D4ED8] hover:bg-[#2563EB] text-white font-bold py-3 rounded-2xl flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="w-4 h-4" />
                  {t.repeatRideBtn}
                </button>
              </div>
            ) : myPastRides.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-6">{t.noTripsYet}</p>
            ) : (
              <div className="space-y-2.5 overflow-y-auto pr-1">
                {myPastRides.map((item) => {
                  const totalItem = Number(item.fare || 0) + Number(item.tip || 0);
                  return (
                    <div
                      key={item.id}
                      className="bg-[#05070B] border border-[#1E293B] rounded-2xl p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-bold text-[#60A5FA] truncate">
                            {item.service_type || 'VAYKO'} •{' '}
                            {new Date(item.created_at).toLocaleDateString()}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                              item.payment_status === 'refunded'
                                ? 'text-amber-300 bg-amber-500/15 border border-amber-500/30'
                                : t.statuses[item.status]?.color || 'bg-slate-800 text-slate-200'
                            }`}
                          >
                            {item.payment_status === 'refunded'
                              ? lang === 'es'
                                ? 'Reembolsado'
                                : 'Refunded'
                              : t.statuses[item.status]?.badge || item.status}
                          </span>
                        </div>
                        <span className="text-base font-extrabold text-white shrink-0">
                          ${totalItem.toFixed(2)}
                        </span>
                      </div>
                      <p className="text-sm text-slate-300 truncate">
                        {item.pickup} → {item.dropoff}
                      </p>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setSelectedReceiptRide(item)}
                          className="flex-1 py-2 rounded-xl bg-[#0B1220] hover:bg-[#1E293B] border border-[#1E293B] text-xs font-semibold text-slate-200"
                        >
                          {t.viewReceiptBtn}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRepeatTripFromHistory(item)}
                          className="flex-1 py-2 rounded-xl bg-[#1D4ED8]/20 hover:bg-[#1D4ED8]/30 border border-[#3B82F6]/40 text-xs font-bold text-blue-300 flex items-center justify-center gap-1"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          {t.repeatRideBtn}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Guía instalación iOS */}
      {showIosGuide && (
        <div className="fixed inset-0 z-50 bg-[#05070B]/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="bg-[#0B1220] border border-[#3B82F6]/40 rounded-3xl p-5 w-full max-w-sm space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#60A5FA] font-bold text-sm">
                <Share className="w-4 h-4" />
                {t.iosInstallTitle}
              </div>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-slate-200">{t.iosInstallStep1}</p>
            <p className="text-sm text-slate-200">{t.iosInstallStep2}</p>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="w-full py-2.5 rounded-2xl bg-[#1D4ED8] text-white text-sm font-bold"
            >
              {t.understood}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
