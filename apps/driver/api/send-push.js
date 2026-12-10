import webpush from 'web-push';
import { createClient } from '@supabase/supabase-js';

const vapidPublicKey = process.env.VITE_VAPID_PUBLIC_KEY?.trim();
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY?.trim();
const vapidSubject = (process.env.VAPID_SUBJECT || 'mailto:soporte@transy.app').trim();
const supabaseUrl = process.env.VITE_SUPABASE_URL?.trim();
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

if (vapidPublicKey && vapidPrivateKey) {
  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
}

const supabaseAdmin =
  supabaseUrl && supabaseServiceKey
    ? createClient(supabaseUrl, supabaseServiceKey)
    : null;

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    if (!vapidPublicKey || !vapidPrivateKey) {
      return res.status(500).json({
        error: 'Missing VITE_VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY'
      });
    }

    if (!supabaseAdmin) {
      return res.status(500).json({
        error: 'Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY'
      });
    }

    const { target_role, target_user_id, title, body, url, tag } = req.body || {};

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

    const payload = JSON.stringify({
      title: title || 'Transy',
      body: body || '',
      url: url || '/',
      tag
    });

    const results = await Promise.all(
      (subs || []).map(async (sub) => {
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

          if (statusCode === 410 || statusCode === 404) {
            await supabaseAdmin.from('push_subscriptions').delete().eq('id', sub.id);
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

    const delivered = results.filter((r) => r.ok).length;

    return res.status(200).json({
      subscriptions_found: subs?.length || 0,
      sent: delivered,
      failed: results.length - delivered,
      results
    });
  } catch (err) {
    console.error('Handler /api/send-push error:', err);
    return res.status(500).json({ error: err.message });
  }
}
