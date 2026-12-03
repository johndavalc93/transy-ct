import Stripe from 'stripe';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!process.env.STRIPE_SECRET_KEY) {
    return res.status(500).json({ error: 'Falta STRIPE_SECRET_KEY en Vercel' });
  }

  try {
    const {
      passenger_name,
      pickup,
      dropoff,
      pickup_lat,
      pickup_lng,
      dropoff_lat,
      dropoff_lng,
      distance_miles,
      duration_min,
      service_type,
      fare,
      when_label
    } = req.body || {};

    const amountCents = Math.max(50, Math.round(Number(fare) * 100));
    const origin =
      req.headers.origin ||
      `https://${req.headers.host || 'transy-ct.vercel.app'}`;

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: [
        {
          price_data: {
            currency: 'usd',
            product_data: {
              name: `Transy • ${service_type || 'TRANSY X'}`,
              description: `${pickup} → ${dropoff}`
            },
            unit_amount: amountCents
          },
          quantity: 1
        }
      ],
      metadata: {
        passenger_name: String(passenger_name || 'Transy Passenger').slice(0, 200),
        pickup: String(pickup || '').slice(0, 450),
        dropoff: String(dropoff || '').slice(0, 450),
        pickup_lat: String(pickup_lat ?? ''),
        pickup_lng: String(pickup_lng ?? ''),
        dropoff_lat: String(dropoff_lat ?? ''),
        dropoff_lng: String(dropoff_lng ?? ''),
        distance_miles: String(distance_miles ?? '0'),
        duration_min: String(duration_min ?? '0'),
        service_type: String(service_type || 'TRANSY X'),
        fare: String(Number(fare || 0).toFixed(2)),
        when_label: String(when_label || '').slice(0, 120)
      },
      success_url: `${origin}/?payment=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/?payment=cancelled`
    });

    return res.status(200).json({ url: session.url });
  } catch (err) {
    console.error('Stripe create-checkout-session error:', err);
    return res.status(500).json({ error: err.message });
  }
}
