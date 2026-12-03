const embedded = document.getElementById('storefront-data');
export const storefrontData = embedded ? JSON.parse(embedded.textContent) : null;

export function storefrontFetch(path, options = {}) {
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  return fetch(new URL(path, storefrontData?.apiOrigin || location.origin), { ...options, headers });
}
