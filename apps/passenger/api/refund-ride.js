import Stripe from 'stripe';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { session_id, fee = 0 } = req.body || {};

    if (!session_id) {
      return res.status(400).json({ error: 'Falta session_id' });
    }

    const checkoutSession = await stripe.checkout.sessions.retrieve(session_id);
    const paymentIntentId = checkoutSession.payment_intent;

    if (!paymentIntentId) {
      return res.status(400).json({ error: 'No se encontró payment_intent en la sesión de Stripe.' });
    }

    const refundParams = {
      payment_intent: paymentIntentId
    };

    const numericFee = Number(fee) || 0;
    if (numericFee > 0 && checkoutSession.amount_total) {
      const refundCents = Math.max(
        0,
        checkoutSession.amount_total - Math.round(numericFee * 100)
      );
      if (refundCents > 0) {
        refundParams.amount = refundCents;
      }
    }

    const refund = await stripe.refunds.create(refundParams);

    return res.status(200).json({
      ok: true,
      refund_id: refund.id,
      status: refund.status
    });
  } catch (err) {
    console.error('Error en /api/refund-ride:', err);
    return res.status(500).json({
      error: err?.message || 'Error al procesar el reembolso en Stripe.'
    });
  }
}
