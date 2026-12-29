export async function api(path, body, raw) {
  const token = sessionStorage.getItem('token');
  const res = await fetch(`${import.meta.env.VITE_API_URL}/api${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { ...(body && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Request failed. Try again.');
  if (raw) return res.blob();
  return res.status === 204 ? null : res.json();
}
export const rupees = (paise) => `₹${(paise / 100).toLocaleString('en-IN')}`;
export const formData = (e) => { e.preventDefault(); return Object.fromEntries(new FormData(e.target)); };
