// Every call goes through the API gateway. The browser never talks to a service directly.
const gatewayUrl = import.meta.env.VITE_GATEWAY_URL || 'http://localhost:8080';

async function request(path, method = 'GET', body) {
  const response = await fetch(`${gatewayUrl}${path}`, {
    method,
    ...(body && {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });

  if (!response.ok) {
    // The services answer errors as JSON with a "message" field. Keep it so the page can show it.
    const details = await response.json().catch(() => null);
    throw Object.assign(new Error(details?.message || `Request failed (${response.status})`), {
      status: response.status,
    });
  }
  return response.status === 204 ? null : response.json();
}

export const api = {
  products: () => request('/api/products'),
  inventory: () => request('/api/inventory'),
  createCart: () => request('/api/carts', 'POST'),
  addItem: (id, productId, quantity) =>
    request(`/api/carts/${id}/items`, 'POST', { productId, quantity }),
  removeItem: (id, itemId) => request(`/api/carts/${id}/items/${itemId}`, 'DELETE'),
  checkout: (id) => request(`/api/carts/${id}/checkout`, 'POST'),
  orders: () => request('/api/orders'),
  cancelOrder: (id) => request(`/api/orders/${id}/cancel`, 'POST'),
};
