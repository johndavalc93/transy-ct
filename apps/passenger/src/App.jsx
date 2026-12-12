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
  RotateCcw
} from 'lucide-react';
import { supabase } from './supabaseClient';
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

// ---------------------------------------------------------------------------
// Diccionario EN / ES
// ---------------------------------------------------------------------------
const TRANSLATIONS = {
  es: {
    subtitle: 'Traslados Privados en Connecticut',
    installApp: 'Instalar App',
    enablePushTitle: 'Activar alertas en segundo plano',
    pushActiveBadge: 'Alertas activas',
    myTripsBtn: 'Mis Viajes',
    myTripsTitle: 'Historial y Recibos',
    noTripsYet: 'Aún no tienes viajes registrados en tu cuenta.',
    repeatRideBtn: 'Repetir viaje',
    viewReceiptBtn: 'Recibo',
    receiptTitle: 'Recibo de Viaje',
    baseFareLabel: 'Tarifa del servicio',
    tipReceiptLabel: 'Propina al conductor',
    totalPaidLabel: 'Total',
    iosInstallTitle: 'Instalar Transy en iPhone',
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
    useGps: 'Usar mi GPS',
    locating: 'Ubicando...',
    recenterTitle: 'Centrar mapa',
    pinModeBtn: 'Mover pin en mapa',
    pinModeActive: 'Listo (ubicar pin)',
    pinHint: 'Toca "Mover pin en mapa" para ampliar, ajusta el pin verde y toca "Listo" para volver.',
    gpsAlert: 'Activa los permisos de ubicación en tu teléfono para usar el GPS.',
    noGpsSupport: 'Tu navegador no soporta GPS.',
    expressHeader: 'Connecticut Express',
    nowOption: 'Viajar ahora',
    scheduleOption: 'Programar fecha y hora',
    dateLabel: 'Fecha',
    timeLabel: 'Hora',
    scheduledBadge: 'Programado',
    yourName: 'Tu nombre',
    namePlaceholder: 'Ej. Carlos Mendoza',
    pickupLabel: 'Punto de partida',
    pickupPlaceholder: 'Escribe tu dirección exacta...',
    dropoffLabel: 'Destino',
    dropoffPlaceholder: 'Escribe dirección exacta o aeropuerto...',
    searchingAddr: 'Buscando sugerencias...',
    quotePendingHint: 'Ingresa tu nombre, punto de partida y destino para calcular la tarifa.',
    calculatingRoute: 'Calculando ruta y tarifa...',
    paymentMethodLabel: 'Método de pago',
    payOnlineOption: 'Tarjeta / Apple Pay',
    payDriverOption: 'Efectivo / Zelle al abordar',
    payAndConfirmBtn: 'Pagar y Confirmar',
    completeFieldsBtn: 'Completa nombre, origen y destino',
    redirectingPayment: 'Abriendo pago seguro...',
    verifyingPayment: 'Confirmando tu pago...',
    paymentCancelledNotice: 'El pago fue cancelado. Puedes intentarlo de nuevo o elegir pagar al conductor.',
    paidOnlineBadge: 'PAGADO ONLINE',
    payOnPickupBadge: 'PAGO AL ABORDAR',
    requesting: 'Solicitando...',
    confirmBtn: 'Confirmar',
    defaultPassenger: 'Pasajero Transy',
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
    nowValue: 'Lo antes posible (Ahora)',
    smsBtn: 'Enviar Mensaje (SMS)',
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
    smsTemplate: (name, pickup, dropoff, whenText) =>
      `Hola, soy ${name}. Sobre mi viaje asignado en Transy (${whenText}) desde ${pickup} hasta ${dropoff}.`,
    shareTripText: ({ driverName, vehicle, plate, pickup, dropoff, mapLink }) =>
      `Voy en camino en Transy.\nConductor: ${driverName} (${vehicle} • Placa ${plate})\nOrigen: ${pickup}\nDestino: ${dropoff}\nUbicación en vivo: ${mapLink}`,
    tiers: [
      { id: 'TRANSY X', name: 'TRANSY X', desc: 'Económico • 4 pasajeros', base: 4.5, perMile: 1.65, perMin: 0.25, eta: '3 min' },
      { id: 'TRANSY XL', name: 'TRANSY XL', desc: 'SUV / Grupos • 6 pasajeros', base: 7.5, perMile: 2.35, perMin: 0.35, eta: '5 min' },
      { id: 'TRANSY VIP', name: 'TRANSY VIP', desc: 'Ejecutivo / Aeropuertos', base: 14.0, perMile: 3.1, perMin: 0.45, eta: '8 min' }
    ],
    statuses: {
      pending: { title: 'Buscando conductor disponible...', badge: 'Buscando conductor', color: 'text-amber-400 bg-amber-500/20' },
      accepted: { title: '¡Conductor asignado! En camino a recogerte', badge: 'Conductor asignado', color: 'text-emerald-400 bg-emerald-500/20' },
      arrived: { title: '¡Tu conductor llegó! Te espera afuera', badge: 'Conductor en puerta', color: 'text-amber-300 bg-amber-500/25 border border-amber-400/40' },
      in_progress: { title: 'Viaje en curso hacia tu destino', badge: 'En ruta', color: 'text-sky-400 bg-sky-500/20' },
      completed: { title: 'Viaje finalizado. ¡Gracias por viajar con Transy!', badge: 'Completado', color: 'text-slate-300 bg-slate-700' },
      cancelled: { title: 'Viaje cancelado', badge: 'Cancelado', color: 'text-rose-300 bg-rose-500/20 border border-rose-500/30' }
    }
  },
  en: {
    subtitle: 'Connecticut Private Rides',
    installApp: 'Install App',
    enablePushTitle: 'Enable background push alerts',
    pushActiveBadge: 'Alerts active',
    myTripsBtn: 'My Trips',
    myTripsTitle: 'Trip History & Receipts',
    noTripsYet: 'No trips recorded on your account yet.',
    repeatRideBtn: 'Book again',
    viewReceiptBtn: 'Receipt',
    receiptTitle: 'Trip Receipt',
    baseFareLabel: 'Ride fare',
    tipReceiptLabel: 'Driver tip',
    totalPaidLabel: 'Total',
    iosInstallTitle: 'Install Transy on iPhone',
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
    useGps: 'Use my GPS',
    locating: 'Locating...',
    recenterTitle: 'Center map',
    pinModeBtn: 'Move pin on map',
    pinModeActive: 'Done (pin mode)',
    pinHint: 'Tap "Move pin on map" to expand, adjust the green pin, and tap "Done" to return.',
    gpsAlert: 'Please enable location permissions on your phone to use GPS.',
    noGpsSupport: 'Your browser does not support GPS.',
    expressHeader: 'Connecticut Express',
    nowOption: 'Ride now',
    scheduleOption: 'Schedule date & time',
    dateLabel: 'Date',
    timeLabel: 'Time',
    scheduledBadge: 'Scheduled',
    yourName: 'Your name',
    namePlaceholder: 'e.g. John Smith',
    pickupLabel: 'Pickup location',
    pickupPlaceholder: 'Type your exact address...',
    dropoffLabel: 'Destination',
    dropoffPlaceholder: 'Type exact address or airport...',
    searchingAddr: 'Searching suggestions...',
    quotePendingHint: 'Enter your name, pickup, and destination to calculate your fare.',
    calculatingRoute: 'Calculating route and fare...',
    paymentMethodLabel: 'Payment method',
    payOnlineOption: 'Card / Apple Pay',
    payDriverOption: 'Cash / Zelle at pickup',
    payAndConfirmBtn: 'Pay & Confirm',
    completeFieldsBtn: 'Enter name, pickup & destination',
    redirectingPayment: 'Opening secure checkout...',
    verifyingPayment: 'Confirming your payment...',
    paymentCancelledNotice: 'Payment was cancelled. You can try again or choose to pay the driver at pickup.',
    paidOnlineBadge: 'PAID ONLINE',
    payOnPickupBadge: 'PAY AT PICKUP',
    requesting: 'Requesting...',
    confirmBtn: 'Confirm',
    defaultPassenger: 'Transy Passenger',
    driverCardLabel: 'Assigned driver',
    tapPhotoHint: 'Tap to enlarge',
    vehiclePhotoAlt: 'Assigned vehicle',
    closePreview: 'Close',
    liveToPickup: 'Driver on the way to pick you up',
    liveArrivedBanner: 'Your driver has arrived at pickup!',
    noShowCancelledBanner: (fee) =>
      `Ride cancelled as a no-show after 5 min wait${
        Number(fee) > 0 ? ` ($${Number(fee).toFixed(2)} fee)` : ''
      }.`,
    liveToDropoff: 'En route to your destination',
    liveRemaining: 'remaining live',
    waitingDriverGps: 'Waiting for live driver GPS...',
    originWord: 'Pickup',
    dropoffWord: 'Dropoff',
    serviceWord: 'Service',
    whenWord: 'When',
    nowValue: 'As soon as possible (Now)',
    smsBtn: 'Send Text (SMS)',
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
    smsTemplate: (name, pickup, dropoff, whenText) =>
      `Hi, I'm ${name}. Regarding my assigned Transy ride (${whenText}) from ${pickup} to ${dropoff}.`,
    shareTripText: ({ driverName, vehicle, plate, pickup, dropoff, mapLink }) =>
      `I'm riding with Transy.\nDriver: ${driverName} (${vehicle} • Plate ${plate})\nPickup: ${pickup}\nDropoff: ${dropoff}\nLive location: ${mapLink}`,
    tiers: [
      { id: 'TRANSY X', name: 'TRANSY X', desc: 'Economy • Up to 4 passengers', base: 4.5, perMile: 1.65, perMin: 0.25, eta: '3 min' },
      { id: 'TRANSY XL', name: 'TRANSY XL', desc: 'SUV / Groups • Up to 6 passengers', base: 7.5, perMile: 2.35, perMin: 0.35, eta: '5 min' },
      { id: 'TRANSY VIP', name: 'TRANSY VIP', desc: 'Executive / Airports', base: 14.0, perMile: 3.1, perMin: 0.45, eta: '8 min' }
    ],
    statuses: {
      pending: { title: 'Looking for an available driver...', badge: 'Searching driver', color: 'text-amber-400 bg-amber-500/20' },
      accepted: { title: 'Driver assigned! On the way to pick you up', badge: 'Driver assigned', color: 'text-emerald-400 bg-emerald-500/20' },
      arrived: { title: 'Your driver has arrived! Waiting outside', badge: 'Driver Arrived', color: 'text-amber-300 bg-amber-500/25 border border-amber-400/40' },
      in_progress: { title: 'Ride in progress to your destination', badge: 'In Transit', color: 'text-sky-400 bg-sky-500/20' },
      completed: { title: 'Ride completed. Thank you for riding with Transy!', badge: 'Completed', color: 'text-slate-300 bg-slate-700' },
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
    const saved = localStorage.getItem('transy_lang');
    if (saved === 'en' || saved === 'es') return saved;
    return navigator.language?.toLowerCase().startsWith('es') ? 'es' : 'en';
  });
  const t = TRANSLATIONS[lang];

  const changeLang = (newLang) => {
    setLang(newLang);
    localStorage.setItem('transy_lang', newLang);
  };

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

  // Notificaciones Push en segundo plano
  const [passengerPushReady, setPassengerPushReady] = useState(false);

  // Modales: foto del conductor, historial/recibos y calificación/propina
  const [expandedDriverModal, setExpandedDriverModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [selectedReceiptRide, setSelectedReceiptRide] = useState(null);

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
    () => localStorage.getItem('transy_active_ride') || null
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
      return JSON.parse(localStorage.getItem('transy_ride_schedule') || '{}');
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
  const [selectedTier, setSelectedTier] = useState('TRANSY X');
  const [passengerName, setPassengerName] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);

  const mapRef = useRef(null);
  const mapInstance = useRef(null);
  const layerGroup = useRef(null);
  const lastBoundsRef = useRef(null);
  const lastFittedStageRef = useRef('');
  const pinAdjustModeRef = useRef(false);
  const processedSessionRef = useRef(false);
  const lastAlertedStageRef = useRef('');
  const initialAutoGpsDoneRef = useRef(false);

  const trackedRide = rides.find((r) => r.id === currentRideId);

  // Cronómetro regresivo de 5 minutos sincronizado con arrived_at de la base de datos
  useEffect(() => {
    if (trackedRide?.status !== 'arrived') return;
    setNowTick(Date.now());
    const interval = setInterval(() => {
      setNowTick(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, [trackedRide?.status, trackedRide?.id, trackedRide?.arrived_at]);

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
  // Efectos: Sesión, perfil, Push, PWA, viajes y alertas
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
  }, [session?.user?.id]);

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
  const hasValidPickup = hasPickupSelected || Boolean(pickupText.trim());
  const hasValidDropoff = hasDropoffSelected || Boolean(dropoffText.trim());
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
  }, [pinAdjustMode, currentRideId, trackedRide?.status, session?.user?.id]);

  const notifyDriversNewRide = (rideId, passengerLabel, fromAddr, toAddr, fareAmount) => {
    fetch('/api/send-push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        target_role: 'driver',
        title: 'Transy • Nueva solicitud de viaje',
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
      .channel('rides-realtime-passenger')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'rides' }, () => {
        fetchRides();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.user?.id]);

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
            localStorage.setItem('transy_active_ride', existing.id);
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
                service_type: meta.service_type || 'TRANSY X',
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
              localStorage.setItem('transy_ride_schedule', JSON.stringify(updatedMeta));
            }
            setCurrentRideId(data.id);
            localStorage.setItem('transy_active_ride', data.id);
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
  // Mapa, rutas OSRM y ubicación GPS automática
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
      mapInstance.current.fitBounds(lastBoundsRef.current, { padding: [38, 38], animate: true });
    } else {
      mapInstance.current.flyTo([pickupCoords.lat, pickupCoords.lng], 14, {
        animate: true,
        duration: 0.75
      });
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
      13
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
    mapInstance.current = map;

    return () => {
      map.remove();
      mapInstance.current = null;
    };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!session?.user) return;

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

    const driverPulseIcon = L.divIcon({
      className: '',
      html: '<div class="transy-pulse-marker"><span class="transy-pulse-ring"></span><span class="transy-pulse-core"></span></div>',
      iconSize: [28, 28],
      iconAnchor: [14, 14],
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
                  ? '#10b981'
                  : '#38bdf8';

              L.polyline(coords, {
                color: routeColor,
                weight: 9,
                opacity: 0.22,
                lineCap: 'round'
              }).addTo(layerGroup.current);

              L.polyline(coords, {
                color: routeColor,
                weight: 4.5,
                opacity: 0.95,
                lineCap: 'round'
              }).addTo(layerGroup.current);

              const driverMarker = L.marker([drvLat, drvLng], { icon: driverPulseIcon })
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
                mapInstance.current.fitBounds(bounds, { padding: [38, 38] });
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

          mapInstance.current.setView([pickupCoords.lat, pickupCoords.lng], 13);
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

          if (mapInstance.current && layerGroup.current) {
            layerGroup.current.clearLayers();
            const coords = route.geometry.coordinates.map(([lng, lat]) => [lat, lng]);

            L.polyline(coords, {
              color: '#10b981',
              weight: 9,
              opacity: 0.22,
              lineCap: 'round'
            }).addTo(layerGroup.current);

            const polyline = L.polyline(coords, {
              color: '#10b981',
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
            mapInstance.current.fitBounds(bounds, { padding: [38, 38] });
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
    pickupText,
    dropoffText,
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
  // Geocodificación y autocompletado de direcciones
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
      const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${centerLat}&lon=${centerLng}&limit=8`;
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
          const area = [props.city || props.county, props.state].filter(Boolean).join(', ');
          const hasUserNumber = /^\d+/.test(typedTrimmed);
          const userPrefix = hasUserNumber ? typedTrimmed.split(/\s+/)[0] : '';
          const startsWithNum = /^\d+/.test(baseStreet);
          const finalStreet =
            hasUserNumber && !startsWithNum ? `${userPrefix} ${baseStreet}` : baseStreet;
          const fullLabel =
            area && !finalStreet.toLowerCase().includes(area.toLowerCase())
              ? `${finalStreet}, ${area}`
              : finalStreet;

          return {
            title: finalStreet,
            subtitle: area || 'United States',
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

  const geocodeExactText = async (rawText, type) => {
    const clean = rawText.trim();
    if (!clean) return null;

    const withoutHouseNum = clean.replace(/^\d+\s+/, '');
    const queries = Array.from(
      new Set([
        clean,
        `${clean}, CT`,
        withoutHouseNum !== clean ? `${withoutHouseNum}, CT` : null
      ].filter(Boolean))
    );

    for (const q of queries) {
      const data = await queryNominatim(q, true);
      if (data.length > 0) {
        const sorted = [...data].sort(
          (a, b) =>
            distanceApprox(pickupCoords.lat, pickupCoords.lng, parseFloat(a.lat), parseFloat(a.lon)) -
            distanceApprox(pickupCoords.lat, pickupCoords.lng, parseFloat(b.lat), parseFloat(b.lon))
        );
        const coords = { lat: parseFloat(sorted[0].lat), lng: parseFloat(sorted[0].lon) };
        if (type === 'pickup') {
          setPickupCoords(coords);
          setHasPickupSelected(true);
        } else {
          setDropoffCoords(coords);
          setHasDropoffSelected(true);
        }
        return coords;
      }
    }

    const fallbackList = await queryPhotonFallback(`${clean}, CT`, clean);
    if (fallbackList.length > 0) {
      const coords = { lat: fallbackList[0].lat, lng: fallbackList[0].lng };
      if (type === 'pickup') {
        setPickupCoords(coords);
        setHasPickupSelected(true);
      } else {
        setDropoffCoords(coords);
        setHasDropoffSelected(true);
      }
      return coords;
    }

    return null;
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

  const searchAddress = (query, type) => {
    if (type === 'pickup') {
      setPickupText(query);
      if (!query.trim()) setHasPickupSelected(false);
    } else {
      setDropoffText(query);
      if (!query.trim()) setHasDropoffSelected(false);
    }

    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);

    if (query.trim().length < 3) {
      type === 'pickup' ? setPickupSuggestions([]) : setDropoffSuggestions([]);
      setSearchingField(null);
      return;
    }

    setSearchingField(type);

    searchTimerRef.current = setTimeout(async () => {
      try {
        const typedTrimmed = query.trim();
        let results = await queryNominatim(typedTrimmed, true);

        if (results.length === 0) {
          const withoutNum = typedTrimmed.replace(/^\d+\s+/, '').trim();
          const fallbackQuery =
            withoutNum.length >= 3 && withoutNum !== typedTrimmed
              ? `${withoutNum}, CT`
              : `${typedTrimmed}, CT`;
          results = await queryNominatim(fallbackQuery, true);
        }

        let formatted = formatSuggestionsList(results, typedTrimmed);

        if (formatted.length === 0) {
          formatted = await queryPhotonFallback(`${typedTrimmed}, CT`, typedTrimmed);
        }

        if (type === 'pickup') setPickupSuggestions(formatted);
        else setDropoffSuggestions(formatted);
      } catch {
        if (type === 'pickup') setPickupSuggestions([]);
        else setDropoffSuggestions([]);
      } finally {
        setSearchingField(null);
      }
    }, 450);
  };

  // -------------------------------------------------------------------------
  // Manejadores de sesión, solicitud de viaje, Push, compartir y calificación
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
    setShowHistoryModal(false);
  };

  const calculatePrice = (tier) => {
    if (!hasCalculatedQuote) return null;
    const raw = tier.base + routeStats.miles * tier.perMile + routeStats.minutes * tier.perMin;
    return raw.toFixed(2);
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

    const whenLabel = formatScheduleText(isScheduled, scheduledDate, scheduledTime);
    const storedPickup = isScheduled ? `${basePickup} [${whenLabel}]` : basePickup;

    setLoading(true);
    setDbError(null);
    setPaymentNotice(null);

    try {
      let resolvedPickup = pickupCoords;
      let resolvedDropoff = dropoffCoords;

      const withTimeout = (promise, ms = 3000) =>
        Promise.race([
          promise,
          new Promise((resolve) => setTimeout(() => resolve(null), ms))
        ]);

      if (!hasPickupSelected && pickupText.trim()) {
        const p = await withTimeout(geocodeExactText(basePickup, 'pickup'));
        if (p) resolvedPickup = p;
      }
      if (!hasDropoffSelected && finalDropoff) {
        const d = await withTimeout(geocodeExactText(finalDropoff, 'dropoff'));
        if (d) resolvedDropoff = d;
      }

      const activeRoute =
        routeStats && Number(routeStats.miles) > 0
          ? routeStats
          : { miles: 9.8, minutes: 18 };

      const tierObj = t.tiers.find((item) => item.id === selectedTier) || t.tiers[0];
      const fare = +(
        tierObj.base +
        activeRoute.miles * tierObj.perMile +
        activeRoute.minutes * tierObj.perMin
      ).toFixed(2);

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
        localStorage.setItem('transy_ride_schedule', JSON.stringify(updatedMeta));
        setCurrentRideId(data.id);
        localStorage.setItem('transy_active_ride', data.id);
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
          title: 'Transy Live Trip',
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
    if (ride?.id) {
      await supabase.from('rides').update({ status: 'cancelled' }).eq('id', ride.id);
      await fetchRides();
    }
    resetRideForm();
  };

  // -------------------------------------------------------------------------
  // Vistas de carga y autenticación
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

  const driverInitials = (trackedRide?.driver_name || DRIVER_PROFILE.name || 'T')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

  const showInstallButton = !isStandalone && (Boolean(deferredPrompt) || isIosDevice);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-400 text-sm">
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
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500 flex items-center justify-center font-black text-slate-950 text-lg">
                T
              </div>
              <div>
                <h1 className="text-base font-bold tracking-wider text-white leading-none">TRANSY</h1>
                <p className="text-xs text-slate-400 mt-1">{t.authSubtitle}</p>
              </div>
            </div>

            <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => changeLang('en')}
                className={`px-2 py-1 rounded-md transition ${
                  lang === 'en' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => changeLang('es')}
                className={`px-2 py-1 rounded-md transition ${
                  lang === 'es' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                ES
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 bg-slate-950 p-1 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError('');
                setAuthConfirmPassword('');
              }}
              className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                authMode === 'login'
                  ? 'bg-emerald-500 text-slate-950'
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
              className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                authMode === 'signup'
                  ? 'bg-emerald-500 text-slate-950'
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
                    className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">{t.phoneRequiredLabel}</label>
                  <div className="flex gap-2">
                    <select
                      value={authCountry}
                      onChange={(e) => setAuthCountry(e.target.value)}
                      className="bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl px-2.5 py-2.5 text-xs text-white outline-none shrink-0"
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
                      className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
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
                className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none"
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
                  className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl pl-3.5 pr-11 py-2.5 text-sm text-white outline-none"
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
                    className={`w-full bg-slate-950 border rounded-xl pl-3.5 pr-11 py-2.5 text-sm text-white outline-none ${
                      passwordsMismatch
                        ? 'border-rose-500 focus:border-rose-500'
                        : 'border-slate-800 focus:border-emerald-500'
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
                  <p className="text-[11px] text-rose-400 mt-1">{t.passwordsMismatch}</p>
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
              className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold py-3 rounded-xl transition text-sm"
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
  // Vista principal del pasajero
  // -------------------------------------------------------------------------
  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-slate-950 text-slate-100 font-sans pb-12">
      {/* Encabezado */}
      <header className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur border-b border-slate-800 px-4 py-3">
        <div className="max-w-xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 select-none min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500 flex items-center justify-center font-black text-slate-950 text-lg shrink-0">
              T
            </div>
            <div className="min-w-0">
              <h1 className="font-bold tracking-wider text-base leading-none truncate">TRANSY</h1>
              <span className="text-[11px] text-emerald-400 font-medium truncate block">
                {passengerProfile?.full_name || t.subtitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSelectedReceiptRide(null);
                setShowHistoryModal(true);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-slate-200 text-xs font-bold flex items-center gap-1.5 transition"
            >
              <History className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">{t.myTripsBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => registerPassengerPush(true)}
              title={passengerPushReady ? t.pushActiveBadge : t.enablePushTitle}
              className={`p-2 rounded-lg border transition ${
                passengerPushReady
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-amber-500/15 border-amber-500/40 text-amber-300 animate-pulse'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
            </button>

            {showInstallButton && (
              <button
                type="button"
                onClick={handleInstallClick}
                className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.installApp}</span>
              </button>
            )}

            <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[11px] font-bold">
              <button
                onClick={() => changeLang('en')}
                className={`px-2 py-1 rounded-md transition ${
                  lang === 'en' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                EN
              </button>
              <button
                onClick={() => changeLang('es')}
                className={`px-2 py-1 rounded-md transition ${
                  lang === 'es' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                ES
              </button>
            </div>

            <button
              type="button"
              onClick={handlePassengerLogout}
              title={t.logoutTitle}
              className="p-2 rounded-lg bg-slate-950 hover:bg-rose-950/60 border border-slate-800 text-slate-400 hover:text-rose-300 transition"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Modal de Historial y Recibos */}
      {showHistoryModal && (
        <div
          onClick={() => {
            setShowHistoryModal(false);
            setSelectedReceiptRide(null);
          }}
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-2xl space-y-4 max-h-[82vh] flex flex-col"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-emerald-400" />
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
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedReceiptRide ? (
              <div className="space-y-3 text-xs overflow-y-auto pr-1">
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-emerald-400 uppercase">
                      {selectedReceiptRide.service_type || 'TRANSY X'}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {new Date(selectedReceiptRide.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-slate-200">
                    <strong>{t.originWord}:</strong> {selectedReceiptRide.pickup}
                  </p>
                  <p className="text-slate-200">
                    <strong>{t.dropoffWord}:</strong> {selectedReceiptRide.dropoff}
                  </p>
                  {selectedReceiptRide.driver_name && (
                    <p className="text-slate-400">
                      {t.driverCardLabel}: <strong className="text-white">{selectedReceiptRide.driver_name}</strong> ({selectedReceiptRide.driver_plate})
                    </p>
                  )}
                  <div className="border-t border-slate-800 pt-2.5 space-y-1">
                    <div className="flex justify-between text-slate-300">
                      <span>{t.baseFareLabel}</span>
                      <span>${Number(selectedReceiptRide.fare || 0).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-slate-300">
                      <span>{t.tipReceiptLabel}</span>
                      <span>${Number(selectedReceiptRide.tip || 0).toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-sm font-black text-emerald-400 pt-1 border-t border-slate-800/80">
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
                  className="w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-2.5 rounded-xl flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t.repeatRideBtn}
                </button>
              </div>
            ) : myPastRides.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">{t.noTripsYet}</p>
            ) : (
              <div className="space-y-2.5 overflow-y-auto pr-1">
                {myPastRides.map((item) => {
                  const totalItem =
                    Number(item.fare || 0) + Number(item.tip || 0);
                  return (
                    <div
                      key={item.id}
                      className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-emerald-400">
                          {item.service_type || 'TRANSY'} •{' '}
                          {new Date(item.created_at).toLocaleDateString()}
                        </span>
                        <span className="text-sm font-extrabold text-white">
                          ${totalItem.toFixed(2)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 truncate">
                        {item.pickup} → {item.dropoff}
                      </p>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setSelectedReceiptRide(item)}
                          className="flex-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200"
                        >
                          {t.viewReceiptBtn}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRepeatTripFromHistory(item)}
                          className="flex-1 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-xs font-bold text-emerald-300 flex items-center justify-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" />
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

      {showIosGuide && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-4">
          <div className="bg-slate-900 border border-emerald-500/40 rounded-2xl p-5 w-full max-w-sm space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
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
            <p className="text-xs text-slate-200">{t.iosInstallStep1}</p>
            <p className="text-xs text-slate-200">{t.iosInstallStep2}</p>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="w-full py-2.5 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold"
            >
              {t.understood}
            </button>
          </div>
        </div>
      )}

      {verifyingPayment && (
        <div className="max-w-xl mx-auto mt-4 px-4">
          <div className="bg-emerald-950/80 border border-emerald-500/50 text-emerald-200 p-3 rounded-xl text-sm flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-emerald-400 animate-pulse shrink-0" />
            <span>{t.verifyingPayment}</span>
          </div>
        </div>
      )}

      {paymentNotice && (
        <div className="max-w-xl mx-auto mt-4 px-4">
          <div className="bg-amber-950/80 border border-amber-500/50 text-amber-200 p-3 rounded-xl text-xs flex items-center justify-between gap-2">
            <span>{paymentNotice}</span>
            <button
              onClick={() => setPaymentNotice(null)}
              className="text-amber-300 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {dbError && (
        <div className="max-w-xl mx-auto mt-4 px-4">
          <div className="bg-red-950/80 border border-red-500/50 text-red-200 p-3 rounded-xl text-sm flex items-center gap-2">
            <AlertCircle className="w-5 h-5 text-red-400 shrink-0" />
            <span>Error: {dbError}</span>
          </div>
        </div>
      )}

      <main className="max-w-xl w-full mx-auto px-4 pt-4 space-y-4">
        <div className="space-y-1.5">
          <div
            style={{ height: '224px' }}
            className={`relative rounded-2xl overflow-hidden border shadow-xl bg-slate-950 transition-colors duration-200 ${
              trackedRide?.status === 'arrived'
                ? 'border-amber-400'
                : pinAdjustMode || hasAssignedDriver
                ? 'border-emerald-500/70'
                : 'border-slate-800'
            }`}
          >
            <div ref={mapRef} className="w-full h-full z-10" />

            {hasAssignedDriver && liveLegStats && (
              <div className="absolute top-3 left-3 right-3 z-20 bg-slate-950/90 backdrop-blur border border-emerald-500/40 rounded-xl px-3 py-2 flex items-center justify-between gap-2 shadow-lg">
                <div className="min-w-0">
                  <div
                    className={`text-[11px] font-bold truncate ${
                      trackedRide.status === 'arrived'
                        ? 'text-amber-300'
                        : 'text-emerald-400'
                    }`}
                  >
                    {trackedRide.status === 'arrived'
                      ? t.liveArrivedBanner
                      : liveLegStats.phase === 'accepted'
                      ? t.liveToPickup
                      : t.liveToDropoff}
                  </div>
                  {!liveLegStats.hasDriverCoords && (
                    <div className="text-[10px] text-slate-400 truncate">{t.waitingDriverGps}</div>
                  )}
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-black text-white">
                    {liveLegStats.minutes} min • {liveLegStats.miles} mi
                  </div>
                  <div className="text-[10px] text-slate-400">{t.liveRemaining}</div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleRecenterMap}
              title={t.recenterTitle}
              className={`absolute right-3 z-20 w-9 h-9 rounded-full bg-slate-900/90 hover:bg-slate-800 active:scale-95 text-emerald-400 border border-slate-700/80 shadow-lg backdrop-blur flex items-center justify-center transition ${
                hasAssignedDriver && liveLegStats ? 'top-16' : 'top-3'
              }`}
            >
              <LocateFixed className="w-4 h-4" />
            </button>

            {!hasAssignedDriver && (
              <div className="absolute bottom-3 right-3 z-20 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPinAdjustMode((prev) => !prev)}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-lg border transition ${
                    pinAdjustMode
                      ? 'bg-emerald-500 text-slate-950 border-emerald-300 font-bold'
                      : 'bg-slate-900/90 hover:bg-slate-800 text-white border-slate-700'
                  }`}
                >
                  {pinAdjustMode ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Move className="w-3.5 h-3.5" />
                  )}
                  {pinAdjustMode ? t.pinModeActive : t.pinModeBtn}
                </button>

                {!pinAdjustMode && (
                  <button
                    type="button"
                    onClick={() => handleUseCurrentGPS(false)}
                    disabled={gpsLoading}
                    className="bg-slate-900/90 hover:bg-slate-800 text-emerald-400 border border-emerald-500/40 px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-lg"
                  >
                    <Compass className={`w-4 h-4 ${gpsLoading ? 'animate-spin' : ''}`} />
                    {gpsLoading ? t.locating : t.useGps}
                  </button>
                )}
              </div>
            )}
          </div>
          {!hasAssignedDriver && <p className="text-[11px] text-slate-400 px-1">{t.pinHint}</p>}
        </div>

        {trackedRide ? (
          <div className="bg-slate-900 border border-emerald-500/50 rounded-2xl p-5 space-y-4 shadow-2xl">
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
                  <span className="text-[10px] font-extrabold px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                    {t.paidOnlineBadge}
                  </span>
                ) : (
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-slate-800 text-slate-300">
                    {t.payOnPickupBadge}
                  </span>
                )}
              </div>
              <span className="text-lg font-black text-white">
                $ {(Number(trackedRide.fare || 0) + Number(trackedRide.tip || 0)).toFixed(2)}
              </span>
            </div>

            {trackedRide.status === 'arrived' && (
              <div className="bg-amber-500/15 border border-amber-400/50 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-amber-200 text-xs font-bold">
                <div className="flex items-center gap-2 min-w-0">
                  <BellRing className="w-4 h-4 text-amber-300 shrink-0 animate-bounce" />
                  <span className="truncate">{t.liveArrivedBanner}</span>
                </div>
                <span className="text-sm font-black tabular-nums text-amber-300 shrink-0">
                  {waitCountdownText}
                </span>
              </div>
            )}

            {trackedRide.status === 'cancelled' && trackedRide.cancelled_reason === 'no_show' && (
              <div className="bg-rose-950/60 border border-rose-500/50 rounded-xl px-3.5 py-2.5 text-rose-200 text-xs font-bold">
                {t.noShowCancelledBanner(trackedRide.cancellation_fee || 0)}
              </div>
            )}

            <div>
              <h2 className="text-base font-bold text-white">
                {t.statuses[trackedRide.status]?.title}
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {t.serviceWord} {trackedRide.service_type} •{' '}
                {hasAssignedDriver && liveLegStats
                  ? `${liveLegStats.miles} mi • ${liveLegStats.minutes} min (${t.liveRemaining})`
                  : `${trackedRide.distance_miles} mi (${trackedRide.duration_min} min)`}
              </p>
            </div>

            <div className="space-y-2 text-xs bg-slate-950 p-3.5 rounded-xl border border-slate-800">
              <div className="flex items-start gap-2">
                <Clock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  <strong>{t.whenWord}:</strong> {localizedWhenText}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  <strong>{t.originWord}:</strong> {trackedRide.pickup}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <Navigation className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  <strong>{t.dropoffWord}:</strong> {trackedRide.dropoff}
                </span>
              </div>
            </div>

            {hasAssignedDriver &&
              (() => {
                const assignedPhoto = trackedRide?.driver_photo || DRIVER_PROFILE?.photoUrl || '';
                const assignedVehiclePhoto =
                  trackedRide?.driver_vehicle_photo || DRIVER_PROFILE?.vehiclePhotoUrl || '';
                const assignedName =
                  trackedRide?.driver_name || DRIVER_PROFILE?.name || 'Conductor Transy';
                const assignedVehicle =
                  trackedRide?.driver_vehicle || DRIVER_PROFILE?.vehicle || 'Vehículo Transy';
                const assignedPlate = trackedRide?.driver_plate || '';
                const rawPhone = String(
                  trackedRide?.driver_phone || DRIVER_PHONE || ''
                ).replace(/\D/g, '');
                const assignedPhone = rawPhone.length === 10 ? `1${rawPhone}` : rawPhone;

                return (
                  <div className="space-y-3 mt-3">
                    <div className="flex items-center gap-3 bg-slate-900/95 border border-emerald-500/35 rounded-2xl p-3.5 shadow-lg">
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
                            className="w-14 h-14 rounded-full object-cover border-2 border-emerald-400 ring-2 ring-emerald-500/25 group-hover:scale-105 transition"
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-full bg-emerald-500/20 border-2 border-emerald-400/50 flex items-center justify-center text-emerald-300 font-bold text-base group-hover:scale-105 transition">
                            {driverInitials || assignedName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] uppercase tracking-wider text-emerald-400 font-bold">
                          {t?.driverCardLabel || 'Conductor asignado'}
                        </p>
                        <p className="text-sm font-bold text-white truncate">{assignedName}</p>
                        <p className="text-xs text-slate-300 truncate">
                          {assignedVehicle}
                          {assignedPlate ? ` • ` : ''}
                          {assignedPlate && (
                            <span className="font-bold text-amber-300 tracking-wide">
                              {assignedPlate}
                            </span>
                          )}
                        </p>
                        <button
                          type="button"
                          onClick={() => setExpandedDriverModal(true)}
                          className="text-[10px] text-emerald-400/90 hover:text-emerald-300 underline underline-offset-2 mt-0.5"
                        >
                          {t.tapPhotoHint}
                        </button>
                      </div>

                      {assignedVehiclePhoto && (
                        <button
                          type="button"
                          onClick={() => setExpandedDriverModal(true)}
                          className="shrink-0 group focus:outline-none"
                          title={t.vehiclePhotoAlt}
                        >
                          <img
                            src={assignedVehiclePhoto}
                            alt={t.vehiclePhotoAlt}
                            className="w-20 h-14 rounded-xl object-cover border border-slate-700 group-hover:border-emerald-400 transition shadow-md"
                          />
                        </button>
                      )}
                    </div>

                    {expandedDriverModal && (
                      <div
                        onClick={() => setExpandedDriverModal(false)}
                        className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4"
                      >
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="relative w-full max-w-xs bg-slate-900 border border-emerald-500/40 rounded-3xl p-6 shadow-2xl flex flex-col items-center text-center space-y-4"
                        >
                          <button
                            type="button"
                            onClick={() => setExpandedDriverModal(false)}
                            aria-label={t.closePreview}
                            className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition"
                          >
                            <X className="w-4 h-4" />
                          </button>

                          <span className="text-[10px] uppercase tracking-widest text-emerald-400 font-bold">
                            {t.driverCardLabel}
                          </span>

                          <div className="relative p-1.5 rounded-full bg-gradient-to-tr from-emerald-500 via-teal-400 to-sky-400 shadow-xl shadow-emerald-500/20">
                            {assignedPhoto ? (
                              <img
                                src={assignedPhoto}
                                alt={assignedName}
                                className="w-44 h-44 rounded-full object-cover border-4 border-slate-950"
                              />
                            ) : (
                              <div className="w-44 h-44 rounded-full bg-slate-950 flex items-center justify-center text-emerald-300 font-black text-4xl">
                                {driverInitials || assignedName.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                          </div>

                          <div className="space-y-1">
                            <h3 className="text-lg font-extrabold text-white">{assignedName}</h3>
                            <p className="text-xs text-slate-300">{assignedVehicle}</p>
                            {assignedPlate && (
                              <div className="inline-block px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/40 text-amber-300 font-black text-xs tracking-widest">
                                {assignedPlate}
                              </div>
                            )}
                          </div>

                          {assignedVehiclePhoto && (
                            <div className="w-full pt-1">
                              <img
                                src={assignedVehiclePhoto}
                                alt={t.vehiclePhotoAlt}
                                className="w-full h-32 rounded-2xl object-cover border border-slate-700 shadow-lg"
                              />
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        handleShareLiveTrip(trackedRide, {
                          name: assignedName,
                          vehicle: assignedVehicle,
                          plate: assignedPlate
                        })
                      }
                      className="w-full bg-slate-950 hover:bg-slate-800 text-sky-300 border border-sky-500/35 font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-2 transition"
                    >
                      <Share2 className="w-4 h-4" />
                      {t.shareTripBtn}
                    </button>

                    {assignedPhone && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <a
                          href={`sms:${assignedPhone}&body=${encodeURIComponent(outboundMessage)}`}
                          className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-3 rounded-xl text-xs flex items-center justify-center gap-2 transition"
                        >
                          <MessageSquare className="w-4 h-4" />
                          {t?.smsBtn || 'SMS'}
                        </a>
                        <a
                          href={`https://wa.me/${assignedPhone}?text=${encodeURIComponent(
                            outboundMessage
                          )}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bg-slate-800 hover:bg-slate-700 text-emerald-400 border border-emerald-500/30 font-bold py-3 rounded-xl text-xs flex items-center justify-center gap-2 transition"
                        >
                          <MessageCircle className="w-4 h-4" />
                          {t?.whatsappBtn || 'WhatsApp'}
                        </a>
                      </div>
                    )}
                  </div>
                );
              })()}

            {trackedRide.status === 'completed' && (
              <div className="bg-slate-950 border border-emerald-500/30 rounded-2xl p-4 space-y-3">
                {trackedRide.rating || ratingSubmittedRideId === trackedRide.id ? (
                  <div className="text-center space-y-1.5 py-2">
                    <p className="text-xs font-bold text-emerald-400">{t.ratingSavedBadge}</p>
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
                      <h3 className="text-sm font-bold text-white">{t.rateTitle}</h3>
                      <p className="text-[11px] text-slate-400">{t.rateSubtitle}</p>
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
                      <label className="text-[11px] text-slate-400 block">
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
                                  ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                                  : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700'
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
                        className="w-full bg-slate-900 border border-slate-800 focus:border-emerald-500 rounded-xl px-3 py-2 text-xs text-white outline-none"
                      />
                    </div>

                    <input
                      type="text"
                      value={ratingComment}
                      onChange={(e) => setRatingComment(e.target.value)}
                      placeholder={t.commentPlaceholder}
                      className="w-full bg-slate-900 border border-slate-800 focus:border-emerald-500 rounded-xl px-3 py-2 text-xs text-white outline-none"
                    />

                    <button
                      type="button"
                      disabled={submittingRating}
                      onClick={() => handleSubmitRatingAndTip(trackedRide)}
                      className="w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold py-2.5 rounded-xl text-xs transition"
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
                className="w-full bg-slate-800 hover:bg-slate-700 text-white font-semibold py-2.5 rounded-xl text-xs"
              >
                {t.bookAnother}
              </button>
            ) : (
              <button
                onClick={() => handleCancelRide(trackedRide)}
                className="w-full bg-transparent hover:bg-red-950/40 text-slate-400 hover:text-red-300 font-medium py-2 rounded-xl text-xs"
              >
                {t.cancelRide}
              </button>
            )}
          </div>
        ) : (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold tracking-widest text-emerald-400 uppercase">
                {t.expressHeader}
              </span>
              {hasCalculatedQuote ? (
                <span className="text-xs text-slate-300 font-semibold">
                  {routeStats.miles} mi • {routeStats.minutes} min
                </span>
              ) : (
                <span className="text-[11px] text-slate-400">
                  {calculatingQuote ? t.calculatingRoute : ''}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 bg-slate-950 p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setIsScheduled(false)}
                className={`py-2 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
                  !isScheduled
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                {t.nowOption}
              </button>
              <button
                type="button"
                onClick={() => setIsScheduled(true)}
                className={`py-2 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
                  isScheduled
                    ? 'bg-emerald-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                {t.scheduleOption}
              </button>
            </div>

            {isScheduled && (
              <div className="grid grid-cols-2 gap-2.5 bg-slate-950/70 border border-emerald-500/30 p-3 rounded-xl">
                <div>
                  <label className="text-[11px] text-slate-400 mb-1 block">{t.dateLabel}</label>
                  <input
                    type="date"
                    value={scheduledDate}
                    onChange={(e) => setScheduledDate(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-base text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-400 mb-1 block">{t.timeLabel}</label>
                  <input
                    type="time"
                    value={scheduledTime}
                    onChange={(e) => setScheduledTime(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-base text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="text-xs text-slate-400 mb-1 block">{t.yourName}</label>
              <div className="flex items-center bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 focus-within:border-emerald-500">
                <User className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
                <input
                  type="text"
                  value={passengerName}
                  onChange={(e) => setPassengerName(e.target.value)}
                  placeholder={t.namePlaceholder}
                  className="bg-transparent w-full text-base text-white focus:outline-none"
                />
              </div>
            </div>

            <div className="relative">
              <label className="text-xs text-slate-400 mb-1 block">{t.pickupLabel}</label>
              <div className="flex items-center bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 focus-within:border-emerald-500">
                <MapPin className="w-4 h-4 text-emerald-400 mr-2 shrink-0" />
                <input
                  type="text"
                  value={pickupText}
                  onChange={(e) => searchAddress(e.target.value, 'pickup')}
                  onBlur={() => {
                    setTimeout(() => {
                      setPickupSuggestions([]);
                      geocodeExactText(pickupText, 'pickup');
                    }, 180);
                  }}
                  placeholder={t.pickupPlaceholder}
                  className="bg-transparent w-full text-base text-white focus:outline-none"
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
                <div className="text-[11px] text-slate-400 mt-1 px-1">{t.searchingAddr}</div>
              )}
              {pickupSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 mt-1 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl z-40 overflow-hidden max-h-60 overflow-y-auto">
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
                      className="w-full text-left px-3 py-2.5 hover:bg-slate-800 border-b border-slate-800/70 last:border-0 flex items-start gap-2.5"
                    >
                      <MapPin className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {item.title}
                        </div>
                        {item.subtitle && (
                          <div className="text-[11px] text-slate-400 truncate">
                            {item.subtitle}
                          </div>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <label className="text-xs text-slate-400 mb-1 block">{t.dropoffLabel}</label>
              <div className="flex items-center bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 focus-within:border-emerald-500">
                <Navigation className="w-4 h-4 text-amber-400 mr-2 shrink-0" />
                <input
                  type="text"
                  value={dropoffText}
                  onChange={(e) => searchAddress(e.target.value, 'dropoff')}
                  onBlur={() => {
                    setTimeout(() => {
                      setDropoffSuggestions([]);
                      geocodeExactText(dropoffText, 'dropoff');
                    }, 180);
                  }}
                  placeholder={t.dropoffPlaceholder}
                  className="bg-transparent w-full text-base text-white focus:outline-none"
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
                <div className="text-[11px] text-slate-400 mt-1 px-1">{t.searchingAddr}</div>
              )}
              {dropoffSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 mt-1 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl z-40 overflow-hidden max-h-60 overflow-y-auto">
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
                      className="w-full text-left px-3 py-2.5 hover:bg-slate-800 border-b border-slate-800/70 last:border-0 flex items-start gap-2.5"
                    >
                      <Navigation className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white truncate">
                          {item.title}
                        </div>
                        {item.subtitle && (
                          <div className="text-[11px] text-slate-400 truncate">
                            {item.subtitle}
                          </div>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {!hasCalculatedQuote && (
              <p className="text-xs text-slate-400 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2.5">
                {calculatingQuote ? t.calculatingRoute : t.quotePendingHint}
              </p>
            )}

            <div className="space-y-2 pt-1">
              {t.tiers.map((tier) => {
                const active = selectedTier === tier.id;
                const tierPrice = calculatePrice(tier);
                return (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => setSelectedTier(tier.id)}
                    className={`w-full flex items-center justify-between p-3 rounded-xl border transition text-left ${
                      active
                        ? 'bg-emerald-950/40 border-emerald-500'
                        : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`p-2 rounded-lg ${
                          active
                            ? 'bg-emerald-500/20 text-emerald-400'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        <Car className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="font-bold text-sm">{tier.name}</div>
                        <div className="text-xs text-slate-400">{tier.desc}</div>
                      </div>
                    </div>
                    {tierPrice && (
                      <div className="text-right">
                        <div className="font-bold text-base text-white">$ {tierPrice}</div>
                        <div className="text-[11px] text-emerald-400">
                          {isScheduled ? t.scheduledBadge : tier.eta}
                        </div>
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5 pt-1">
              <label className="text-xs text-slate-400 block">{t.paymentMethodLabel}</label>
              <div className="grid grid-cols-2 gap-2 bg-slate-950 p-1 rounded-xl border border-slate-800">
                <button
                  type="button"
                  onClick={() => setPaymentMode('online')}
                  className={`py-2.5 px-2 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
                    paymentMode === 'online'
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.payOnlineOption}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMode('cash')}
                  className={`py-2.5 px-2 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
                    paymentMode === 'cash'
                      ? 'bg-emerald-500 text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Banknote className="w-3.5 h-3.5 shrink-0" />
                  <span>{t.payDriverOption}</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={handleRequestRide}
              disabled={loading || verifyingPayment || !hasCalculatedQuote}
              className="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 font-bold py-3.5 rounded-xl transition shadow-lg shadow-emerald-500/20 text-sm"
            >
              {loading
                ? paymentMode === 'online'
                  ? t.redirectingPayment
                  : t.requesting
                : !hasCalculatedQuote
                ? t.completeFieldsBtn
                : paymentMode === 'online'
                ? `${t.payAndConfirmBtn} ${selectedTier}`
                : `${t.confirmBtn} ${selectedTier}`}
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
