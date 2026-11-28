const API_BASE = '/api';

export function getStoredToken(): string | null {
  return localStorage.getItem('roadpulse_token');
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem('roadpulse_token', token);
  } else {
    localStorage.removeItem('roadpulse_token');
  }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    let errMsg = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) errMsg = data.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(errMsg);
  }

  const ct = res.headers.get('content-type') ?? '';
  if (ct.includes('text/csv')) {
    return (await res.text()) as unknown as T;
  }
  return (await res.json()) as T;
}
