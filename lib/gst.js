// Staff type and see prices before GST. What's stored on a lead or booking is always the full
// amount the customer pays (GST included), so payments, messages and totals never need adjusting.
// Service prices are the exception: they're a price list, stored before GST exactly as typed.
// `gst` is false when the business isn't registered for GST; prices are then left alone.
const RATE = 0.1;

export const gstOn = (exCents, gst = true) => (gst ? Math.round(exCents * RATE) : 0);
export const addGst = (exCents, gst = true) => exCents + gstOn(exCents, gst);
export const removeGst = (totalCents, gst = true) => (gst ? Math.round(totalCents / (1 + RATE)) : totalCents);

// The stored total for a price typed before GST. If the typed price is what the old total already
// showed, the old total stays, so saving an unrelated change can't move it by a cent.
export function totalFrom(exCents, gst, oldTotal = null) {
  return oldTotal != null && removeGst(oldTotal, gst) === exCents ? oldTotal : addGst(exCents, gst);
}

// For price boxes: "220.00" from a stored total.
export const exInput = (totalCents, gst) => (removeGst(totalCents, gst) / 100).toFixed(2);
