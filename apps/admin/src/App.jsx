import React, { useState, useEffect } from 'react';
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
  Navigation
} from 'lucide-react';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseAnonKey);

const ADMIN_PIN = '2026';

export default function App() {
  const [authenticated, setAuthenticated] = useState(
    () => localStorage.getItem('transy_admin_auth') === 'true'
  );
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);

  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');

  const handleLogin = (e) => {
    e.preventDefault();
    if (pinInput === ADMIN_PIN) {
      setAuthenticated(true);
      localStorage.setItem('transy_admin_auth', 'true');
      setPinError(false);
    } else {
      setPinError(true);
    }
  };

  const handleLogout = () => {
    setAuthenticated(false);
    localStorage.removeItem('transy_admin_auth');
    setPinInput('');
  };

  const fetchTrips = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from('trips')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && data) {
      setTrips(data);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (!authenticated) return;
    fetchTrips();

    const channel = supabase
      .channel('admin-trips-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'trips' },
        () => fetchTrips()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [authenticated]);

  const updateTripStatus = async (id, status) => {
    await supabase.from('trips').update({ status }).eq('id', id);
    fetchTrips();
  };

  const deleteTrip = async (id) => {
    await supabase.from('trips').delete().eq('id', id);
    fetchTrips();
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
              <h1 className="text-lg font-bold tracking-wide text-white">TRANSY ADMIN</h1>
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

  const completedTrips = trips.filter((t) => t.status === 'completed');
  const activeTrips = trips.filter((t) =>
    ['pending', 'accepted', 'in_progress', 'arrived'].includes(t.status)
  );
  const totalRevenue = completedTrips.reduce(
    (sum, t) => sum + (Number(t.price || t.fare || 0) || 0),
    0
  );

  const filteredTrips = trips.filter((t) => {
    if (filter === 'active') {
      return ['pending', 'accepted', 'in_progress', 'arrived'].includes(t.status);
    }
    if (filter === 'completed') return t.status === 'completed';
    if (filter === 'cancelled') return t.status === 'cancelled';
    return true;
  });

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-slate-950 font-black flex items-center justify-center">
              TA
            </div>
            <div>
              <h1 className="font-bold text-white tracking-wide">TRANSY ADMIN</h1>
              <p className="text-xs text-emerald-400">● Conectado a Transy-prod</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={fetchTrips}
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
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
            <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
              <span>INGRESOS COMPLETADOS</span>
              <DollarSign className="w-4 h-4 text-emerald-400" />
            </div>
            <p className="text-2xl font-extrabold text-white">${totalRevenue.toFixed(2)}</p>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
            <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
              <span>VIAJES COMPLETADOS</span>
              <Car className="w-4 h-4 text-sky-400" />
            </div>
            <p className="text-2xl font-extrabold text-white">{completedTrips.length}</p>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
            <div className="flex items-center justify-between text-slate-400 text-xs mb-2">
              <span>SOLICITUDES ACTIVAS</span>
              <Clock className="w-4 h-4 text-amber-400" />
            </div>
            <p className="text-2xl font-extrabold text-white">{activeTrips.length}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all', label: `Todos (${trips.length})` },
            { id: 'active', label: `Activos (${activeTrips.length})` },
            { id: 'completed', label: `Completados (${completedTrips.length})` },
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

        <div className="space-y-3">
          {filteredTrips.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-slate-400 text-sm">
              No hay viajes en esta categoría.
            </div>
          ) : (
            filteredTrips.map((trip) => {
              const amount = Number(trip.price || trip.fare || 0).toFixed(2);
              return (
                <div
                  key={trip.id}
                  className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-white">
                        {trip.passenger_name || 'Pasajero Transy'}
                      </span>
                      <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300 uppercase">
                        {trip.status || 'pending'}
                      </span>
                      {trip.service_type && (
                        <span className="text-xs text-sky-400 font-semibold">
                          {trip.service_type}
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-slate-400 space-y-1">
                      <p className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>{trip.pickup_address || 'Origen GPS'}</span>
                      </p>
                      <p className="flex items-center gap-1.5">
                        <Navigation className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                        <span>{trip.dropoff_address || 'Destino'}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between md:justify-end gap-3 border-t md:border-t-0 border-slate-800 pt-3 md:pt-0">
                    <span className="text-lg font-extrabold text-emerald-400 mr-2">
                      ${amount}
                    </span>

                    {trip.status !== 'completed' && (
                      <button
                        onClick={() => updateTripStatus(trip.id, 'completed')}
                        className="p-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 transition"
                        title="Marcar completado"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                      </button>
                    )}

                    {trip.status !== 'cancelled' && (
                      <button
                        onClick={() => updateTripStatus(trip.id, 'cancelled')}
                        className="p-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 transition"
                        title="Cancelar viaje"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      onClick={() => deleteTrip(trip.id)}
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
