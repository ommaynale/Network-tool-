async function request(path, method = 'GET', body) {
  let response;
  try {
    response = await fetch(`/api/${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Cannot reach the app server. Is it still running on the laptop?');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error ?? 'The app server did not respond correctly.');
  return data;
}

export const api = {
  getState: () => request('state'),
  saveReading: (spotId, metrics) => request(`readings/${spotId}`, 'PUT', metrics),
  deleteReading: (spotId) => request(`readings/${spotId}`, 'DELETE'),
  addExtraSpot: (spot) => request('extra-spot', 'PUT', spot),
  removeExtraSpot: () => request('extra-spot', 'DELETE'),
};
