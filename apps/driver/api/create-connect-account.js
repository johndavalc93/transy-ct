import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const supabaseAdmin = createClient(
  process.env.VITE_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { driver_id, email, return_url } = req.body || {};

    if (!driver_id) {
      return res.status(400).json({ error: 'Falta driver_id.' });
    }

    // 1. Verificar si el conductor ya tiene un stripe_account_id guardado
    const { data: driver, error: driverErr } = await supabaseAdmin
      .from('drivers')
      .select('stripe_account_id, email')
      .eq('id', driver_id)
      .single();

    if (driverErr) {
      throw new Error(driverErr.message || 'No se encontró el perfil del conductor.');
    }

    let accountId = driver?.stripe_account_id;

    // 2. Si no tiene cuenta Express, crearla y guardarla en Supabase
    if (!accountId) {
      const account = await stripe.accounts.create({
        type: 'express',
        country: 'US',
        email: email || driver?.email || undefined,
        capabilities: {
          transfers: { requested: true }
        }
      });

      accountId = account.id;

      await supabaseAdmin
        .from('drivers')
        .update({ stripe_account_id: accountId })
        .eq('id', driver_id);
    }

    // 3. Generar el enlace seguro de Stripe para agregar banco o tarjeta de débito
    const origin =
      return_url ||
      req.headers.origin ||
      'https://transy-driver.vercel.app';

    const accountLink = await stripe.accountLinks.create({
      account: accountId,
      refresh_url: origin,
      return_url: origin,
      type: 'account_onboarding'
    });

    return res.status(200).json({
      ok: true,
      stripe_account_id: accountId,
      url: accountLink.url
    });
  } catch (err) {
    console.error('Error en /api/create-connect-account:', err);
    return res.status(500).json({
      error: err?.message || 'No se pudo generar el enlace de Stripe Connect.'
    });
  }
}
