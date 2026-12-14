import Stripe from 'stripe';
import { createClient } from '@supabase/supabase-js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
    const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!stripeSecretKey) {
      return res.status(500).json({ error: 'Falta STRIPE_SECRET_KEY en Vercel.' });
    }
    if (!supabaseUrl || !serviceRoleKey) {
      return res.status(500).json({
        error: 'Faltan VITE_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en Vercel.'
      });
    }

    const stripe = new Stripe(stripeSecretKey);
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

    const { driver_id, email, return_url } = req.body || {};

    if (!driver_id) {
      return res.status(400).json({ error: 'Falta driver_id.' });
    }

    // 1. Verificar si el conductor ya tiene un stripe_account_id guardado
    const { data: driver, error: driverErr } = await supabaseAdmin
      .from('drivers')
      .select('stripe_account_id, email')
      .eq('id', driver_id)
      .maybeSingle();

    if (driverErr) {
      return res.status(500).json({
        error: driverErr.message || 'Error consultando el perfil del conductor.'
      });
    }

    if (!driver) {
      return res.status(404).json({ error: 'No se encontró el perfil del conductor.' });
    }

    let accountId = driver?.stripe_account_id;

    // 2. Si no tiene cuenta Express, crearla y guardarla en Supabase
    if (!accountId) {
      const rawEmail = String(email || driver?.email || '').trim();
      const isValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail);

      const accountParams = {
        type: 'express',
        country: 'US',
        capabilities: {
          transfers: { requested: true }
        }
      };

      if (isValidEmail) {
        accountParams.email = rawEmail;
      }

      const account = await stripe.accounts.create(accountParams);
      accountId = account.id;

      const { error: updateErr } = await supabaseAdmin
        .from('drivers')
        .update({ stripe_account_id: accountId })
        .eq('id', driver_id);

      if (updateErr) {
        return res.status(500).json({
          error: `Cuenta Stripe creada (${accountId}), pero falló guardar en Supabase: ${updateErr.message}`
        });
      }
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
