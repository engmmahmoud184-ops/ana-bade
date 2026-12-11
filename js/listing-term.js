export function listingExpiryMs(provider) {
  const value = provider?.listingExpiresAt;
  if (value == null) return null;
  const time = typeof value.toMillis === "function" ? value.toMillis() : new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
}

export function isListingExpired(provider, now = Date.now()) {
  const expiry = listingExpiryMs(provider);
  return expiry !== null && expiry <= now;
}

export function isProviderVisible(provider, now = Date.now()) {
  return provider?.isActive === true && !isListingExpired(provider, now);
}

export function renewedListingExpiry(provider, now = Date.now()) {
  const expiry = new Date(Math.max(now, listingExpiryMs(provider) ?? now));
  const month = expiry.getUTCMonth();
  expiry.setUTCFullYear(expiry.getUTCFullYear() + 2);
  if (expiry.getUTCMonth() !== month) expiry.setUTCDate(0);
  return expiry;
}
