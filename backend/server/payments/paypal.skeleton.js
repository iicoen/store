/**
 * PayPal integration skeleton for a future version.
 *
 * IMPORTANT:
 * - This file is intentionally NOT imported by server.js or checkout.js.
 * - The store does not currently charge customers through PayPal.
 * - Do not mount these functions as live routes until the TODO items below
 *   are completed and tested in PayPal Sandbox.
 *
 * Preserved from the original unfinished PayPal code so the starting point
 * is not lost. The original version used literal placeholder credentials,
 * trusted cart data from the client, and had no capture/verification step.
 *
 * Before implementing this for real:
 * 1. Check whether @paypal/checkout-server-sdk is still the recommended SDK;
 *    PayPal has deprecated it in favor of a newer server SDK.
 * 2. Calculate the amount on the server from database prices, never from
 *    prices or totals sent by the browser.
 * 3. Create the PayPal order, let the buyer approve it, then capture it.
 * 4. Verify the captured amount, currency, and order/invoice match.
 * 5. Only then mark the invoice as Paid.
 * 6. Make capture idempotent so a retry cannot charge or save twice.
 * 7. Add webhook verification if webhooks are used.
 * 8. Test success, cancellation, failure, and duplicate-submit cases in
 *    Sandbox before using live credentials.
 */

const paypal = require("@paypal/checkout-server-sdk");

function createPayPalClient() {
  const clientId = process.env.PAYPAL_CLIENT_ID;
  const clientSecret = process.env.PAYPAL_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("PAYPAL_NOT_CONFIGURED");
  }

  const environment =
    process.env.PAYPAL_ENV === "live"
      ? new paypal.core.LiveEnvironment(clientId, clientSecret)
      : new paypal.core.SandboxEnvironment(clientId, clientSecret);

  return new paypal.core.PayPalHttpClient(environment);
}

/**
 * Future step 1: create a PayPal order.
 *
 * `amount` must be calculated by the backend from database prices.
 * This function is not connected to any route yet.
 */
async function createPayPalOrder({ amount, currency = "ILS" }) {
  const client = createPayPalClient();
  const request = new paypal.orders.OrdersCreateRequest();

  request.prefer("return=representation");
  request.requestBody({
    intent: "CAPTURE",
    purchase_units: [
      {
        amount: {
          currency_code: currency,
          value: Number(amount).toFixed(2),
        },
      },
    ],
  });

  const order = await client.execute(request);
  return order.result;
}

/**
 * Future step 2: capture an approved PayPal order.
 *
 * The caller must verify the capture result against the invoice total
 * and currency before marking anything as paid.
 */
async function capturePayPalOrder(orderId) {
  const client = createPayPalClient();
  const request = new paypal.orders.OrdersCaptureRequest(orderId);

  request.requestBody({});

  const capture = await client.execute(request);
  return capture.result;
}

module.exports = {
  createPayPalOrder,
  capturePayPalOrder,
};
