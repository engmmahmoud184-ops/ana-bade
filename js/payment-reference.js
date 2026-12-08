export function createPaymentIdentity({ providerName, regionLabel, townLabel, specialtyLabel }) {
  const [random] = crypto.getRandomValues(new Uint32Array(1));
  const paymentReference = String(10000000 + random % 90000000);
  const paymentDescription = ["ANA BADDE", regionLabel, townLabel, specialtyLabel, providerName].filter(Boolean).join(" | ").slice(0, 300);
  return { paymentReference, paymentDescription };
}
