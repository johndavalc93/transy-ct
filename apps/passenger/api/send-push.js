import webpush from 'web-push';
import { createClient } from '@supabase/supabase-js';

const isExpiredPushError = (err) => {
  const statusCode = Number(err?.statusCode || err?.code || 0);
  if (statusCode === 410 || statusCode === 404) return true;

  const msg = String(err?.body || err?.message || '').toLowerCase();
  return (
    msg.includes('unsubscribed') ||
    msg.includes('push subscription has unsubscribed') ||
    msg.includes('subscription expired') ||
    msg.includes('invalid subscription') ||
    msg.includes('not found')
  );
};

const parseBody = (rawBody) => {
  if (!rawBody) return {};
  if (typeof rawBody === 'string') {
    try {
      return JSON.parse(rawBody);
    } catch {
      return {};
    }
  }
  return rawBody;
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const vapidPublicKey = (
      process.env.VITE_VAPID_PUBLIC_KEY ||
      process.env.VAPID_PUBLIC_KEY ||
      ''
    ).trim();

    const vapidPrivateKey = (
      process.env.VAPID_PRIVATE_KEY ||
      process.env.VITE_VAPID_PRIVATE_KEY ||
      ''
    ).trim();

    const vapidSubject = (
      process.env.VAPID_SUBJECT || 'mailto:soporte@transy.app'
    ).trim();

    const supabaseUrl = (
      process.env.VITE_SUPABASE_URL ||
      process.env.SUPABASE_URL ||
      ''
    ).trim();

    const supabaseServiceKey = (
      process.env.SUPABASE_SERVICE_ROLE_KEY || ''
    ).trim();

    if (!vapidPublicKey || !vapidPrivateKey) {
      return res.status(500).json({
        error: 'Missing VITE_VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY'
      });
    }

    if (!supabaseUrl || !supabaseServiceKey) {
      return res.status(500).json({
        error: 'Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY'
      });
    }

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { persistSession: false }
    });

    const { target_role, target_user_id, title, body, url, tag } = parseBody(req.body);

    if (!target_role) {
      return res.status(400).json({ error: 'Missing target_role' });
    }

    let query = supabaseAdmin
      .from('push_subscriptions')
      .select('*')
      .eq('app_role', target_role);

    if (target_user_id) {
      query = query.eq('user_id', target_user_id);
    }

    const { data: subs, error } = await query;
    if (error) throw error;

    const rawSubs = Array.isArray(subs) ? subs : [];
    const seenEndpoints = new Set();
    const uniqueSubs = [];
    const malformedIds = [];

    for (const sub of rawSubs) {
      if (!sub?.endpoint || !sub?.p256dh || !sub?.auth) {
        if (sub?.id) malformedIds.push(sub.id);
        continue;
      }
      if (seenEndpoints.has(sub.endpoint)) {
        if (sub?.id) malformedIds.push(sub.id);
        continue;
      }
      seenEndpoints.add(sub.endpoint);
      uniqueSubs.push(sub);
    }

    const payload = JSON.stringify({
      title: title || 'Transy',
      body: body || '',
      url: url || '/',
      ...(tag ? { tag } : {})
    });

    const expiredIds = [...malformedIds];

    const results = await Promise.all(
      uniqueSubs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth }
            },
            payload
          );
          return { id: sub.id, ok: true };
        } catch (err) {
          const statusCode = err?.statusCode || err?.code || null;
          const responseBody = err?.body || err?.message || 'Unknown push error';

          console.error('WebPush send error:', {
            id: sub.id,
            statusCode,
            responseBody
          });

          if (isExpiredPushError(err) && sub?.id) {
            expiredIds.push(sub.id);
          }

          return {
            id: sub.id,
            ok: false,
            statusCode,
            error: responseBody
          };
        }
      })
    );

    if (expiredIds.length > 0) {
      const { error: delErr } = await supabaseAdmin
        .from('push_subscriptions')
        .delete()
        .in('id', expiredIds);

      if (delErr) {
        console.error('Error cleaning expired push subscriptions:', delErr.message);
      }
    }

    const delivered = results.filter((r) => r.ok).length;

    return res.status(200).json({
      subscriptions_found: rawSubs.length,
      unique_attempted: uniqueSubs.length,
      sent: delivered,
      failed: results.length - delivered,
      cleaned: expiredIds.length,
      results
    });
  } catch (err) {
    console.error('Handler /api/send-push error:', err);
    return res.status(500).json({ error: err?.message || 'Internal Server Error' });
  }
}
