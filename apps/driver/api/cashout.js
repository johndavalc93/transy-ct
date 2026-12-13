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
    const { driver_id, amount, fee = 0, method = 'instant' } = req.body || {};
    const numericAmount = Number(amount);
    const numericFee = Number(fee) || 0;
    const netAmount = +(numericAmount - numericFee).toFixed(2);

    if (!driver_id || !Number.isFinite(numericAmount) || netAmount <= 0) {
      return res.status(400).json({ error: 'Monto o conductor inválido.' });
    }

    const { data: driver, error: driverErr } = await supabaseAdmin
      .from('drivers')
      .select('stripe_account_id')
      .eq('id', driver_id)
      .single();

    if (driverErr || !driver?.stripe_account_id) {
      return res.status(400).json({
        error: 'El conductor aún no ha conectado su cuenta en Stripe Connect.'
      });
    }

    const payout = await stripe.payouts.create(
      {
        amount: Math.round(netAmount * 100),
        currency: 'usd',
        method: method === 'instant' ? 'instant' : 'standard'
      },
      {
        stripeAccount: driver.stripe_account_id
      }
    );

    return res.status(200).json({
      ok: true,
      payout_id: payout.id,
      net_amount: netAmount
    });
  } catch (err) {
    console.error('Error en /api/cashout:', err);
    return res.status(500).json({
      error: err?.message || 'No se pudo procesar el retiro en Stripe.'
    });
  }
}
