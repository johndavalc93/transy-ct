import React, { useState, useEffect, useRef } from 'react';
import { X, Send, MessageCircle } from 'lucide-react';

const QUICK_REPLIES = {
  driver: {
    es: [
      'Voy en camino',
      'Llegué al punto de recogida',
      'Estoy afuera con las luces intermitentes',
      'Hay un poco de tráfico, llego en unos minutos'
    ],
    en: [
      "I'm on my way",
      'I have arrived at the pickup point',
      "I'm outside with hazard lights on",
      'Light traffic, arriving in a few minutes'
    ]
  },
  passenger: {
    es: [
      'Ya voy saliendo',
      'Dame 2 minutos por favor',
      'Estoy en la entrada principal',
      '¿Ya estás cerca?'
    ],
    en: [
      "I'm heading out now",
      'Give me 2 minutes please',
      "I'm at the main entrance",
      'Are you close?'
    ]
  }
};

export default function RideChatModal({
  isOpen,
  onClose,
  supabase,
  rideId,
  senderRole, // 'driver' | 'passenger'
  senderId,
  otherPartyId = null,
  otherPartyName,
  lang = 'es',
  accentColor = 'blue' // 'blue' para pasajero, 'sky' para conductor
}) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  const quickList = QUICK_REPLIES[senderRole]?.[lang] || QUICK_REPLIES[senderRole].es;
  const isDriver = senderRole === 'driver';
  const myBubbleClass =
    accentColor === 'sky'
      ? 'bg-[#38BDF8] text-[#070A0F] font-semibold'
      : 'bg-[#1D4ED8] text-white';

  // Cargar historial, escuchar Realtime y mantener respaldo por polling cada 2.5s
  useEffect(() => {
    if (!isOpen || !rideId) return;

    let active = true;

    const loadMessages = async () => {
      const { data, error } = await supabase
        .from('ride_messages')
        .select('*')
        .eq('ride_id', rideId)
        .order('created_at', { ascending: true });

      if (!active || error || !Array.isArray(data)) return;

      setMessages((prev) => {
        if (
          prev.length === data.length &&
          prev.every((m, idx) => m.id === data[idx]?.id)
        ) {
          return prev;
        }
        return data;
      });
    };

    loadMessages();
    const pollInterval = setInterval(loadMessages, 2500);

    const channel = supabase
      .channel(`ride-chat-${rideId}-${senderRole}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'ride_messages',
          filter: `ride_id=eq.${rideId}`
        },
        (payload) => {
          if (!active || !payload?.new) return;
          setMessages((prev) => {
            if (prev.some((m) => m.id === payload.new.id)) return prev;
            return [...prev, payload.new];
          });
        }
      )
      .subscribe();

    return () => {
      active = false;
      clearInterval(pollInterval);
      supabase.removeChannel(channel);
    };
  }, [isOpen, rideId, senderRole, supabase]);

  // Auto-scroll cuando cambia la cantidad de mensajes o se abre el modal
  useEffect(() => {
    if (!isOpen) return;
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isOpen]);

  const sendMessage = async (rawText) => {
    const clean = String(rawText || '').trim();
    if (!clean || !rideId || sending) return;

    setSending(true);
    setText('');

    const { data: insertedRow, error } = await supabase
      .from('ride_messages')
      .insert([
        {
          ride_id: rideId,
          sender_role: senderRole,
          sender_id: senderId || null,
          message: clean
        }
      ])
      .select()
      .single();

    if (!error) {
      if (insertedRow) {
        setMessages((prev) =>
          prev.some((m) => m.id === insertedRow.id) ? prev : [...prev, insertedRow]
        );
      }

      // Enviar notificación push al otro usuario en segundo plano
      fetch('/api/send-push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target_role: isDriver ? 'passenger' : 'driver',
          target_user_id: otherPartyId || null,
          title: isDriver ? 'Transy • Mensaje del conductor' : 'Transy • Mensaje del pasajero',
          body: clean,
          url: '/',
          tag: `chat-${rideId}`
        })
      }).catch(() => {});
    }

    setSending(false);
  };

  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md h-[82dvh] sm:h-[600px] bg-[#0B1220] border border-[#1E293B] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Header del chat */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-[#1E293B] bg-[#070A0F]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[#1E293B] flex items-center justify-center text-[#38BDF8] shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-white truncate">
                {otherPartyName || (isDriver ? 'Pasajero' : 'Conductor')}
              </h3>
              <p className="text-xs text-slate-400">
                {lang === 'es' ? 'Chat en vivo del viaje' : 'Live trip chat'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#1E293B] hover:bg-slate-700 text-slate-200 flex items-center justify-center transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Lista de mensajes */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
          {messages.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-8">
              {lang === 'es'
                ? 'Envía un mensaje rápido o escribe abajo.'
                : 'Send a quick reply or type a message below.'}
            </p>
          ) : (
            messages.map((msg) => {
              const isMine = msg.sender_role === senderRole;
              return (
                <div
                  key={msg.id}
                  className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[82%] px-3.5 py-2.5 rounded-2xl text-sm leading-snug ${
                      isMine
                        ? `${myBubbleClass} rounded-br-sm`
                        : 'bg-[#1E293B] text-white rounded-bl-sm'
                    }`}
                  >
                    <p>{msg.message}</p>
                    <span
                      className={`block text-[10px] mt-1 ${
                        isMine && accentColor === 'sky'
                          ? 'text-[#070A0F]/70'
                          : 'text-slate-300/70'
                      }`}
                    >
                      {new Date(msg.created_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit'
                      })}
                    </span>
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {/* Botones de mensajes rápidos */}
        <div className="px-3 py-2 border-t border-[#1E293B] bg-[#070A0F]/60 flex gap-2 overflow-x-auto no-scrollbar">
          {quickList.map((phrase, idx) => (
            <button
              key={idx}
              type="button"
              disabled={sending}
              onClick={() => sendMessage(phrase)}
              className="shrink-0 px-3.5 py-2 rounded-full bg-[#1E293B] hover:bg-[#334155] text-xs font-bold text-slate-100 transition"
            >
              {phrase}
            </button>
          ))}
        </div>

        {/* Campo para escribir mensaje libre */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(text);
          }}
          className="p-3 border-t border-[#1E293B] bg-[#070A0F] flex items-center gap-2"
        >
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={lang === 'es' ? 'Escribe un mensaje...' : 'Type a message...'}
            className="flex-1 bg-[#0B1220] border border-[#1E293B] focus:border-[#38BDF8] rounded-full px-4 py-2.5 text-sm text-white placeholder-slate-400 outline-none"
          />
          <button
            type="submit"
            disabled={!text.trim() || sending}
            className={`w-11 h-11 rounded-full flex items-center justify-center transition disabled:opacity-40 ${
              accentColor === 'sky'
                ? 'bg-[#38BDF8] text-[#070A0F]'
                : 'bg-[#1D4ED8] text-white'
            }`}
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
