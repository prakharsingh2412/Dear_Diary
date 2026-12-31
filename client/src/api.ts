export interface User {
  id: string;
  name: string;
  email: string;
  registrationDate: string;
}

export interface Entry {
  id: string;
  date: string;
  content: string;
  fontFamily: 'serif' | 'hand' | 'sans' | 'mono';
  fontSize: 'small' | 'medium' | 'large';
  createdAt: string;
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      /* ignore parse errors */
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export const api = {
  signup: (data: { name: string; email: string; password: string }) =>
    request<{ user: User }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  login: (data: { email: string; password: string }) =>
    request<{ user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  requestPasswordReset: (email: string) =>
    request<{ ok: true }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  resetPassword: (data: { token: string; password: string }) =>
    request<{ ok: true }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  logout: () => request<{ ok: true }>('/api/auth/logout', { method: 'POST' }),

  me: () => request<{ user: User }>('/api/auth/me'),

  sendContact: (data: { name: string; email: string; message: string }) =>
    request<{ ok: true }>('/api/contact', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  listDates: () => request<string[]>('/api/entries'),

  getEntry: (date: string) => request<Entry>(`/api/entries/${date}`),

  saveEntry: (entry: Omit<Entry, 'id' | 'createdAt'>) =>
    request<Entry>('/api/entries', {
      method: 'POST',
      body: JSON.stringify(entry),
    }),
};