let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export class ApiError extends Error {
  status: number;
  data?: Record<string, unknown>;

  constructor(message: string, status: number, data?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  overrideToken?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  const token = overrideToken !== undefined ? overrideToken : inMemoryToken;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let json: Record<string, unknown> | undefined;
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : undefined;
  } catch {
    json = undefined;
  }

  if (!res.ok) {
    const errMsg =
      (json && typeof json.error === 'string' && json.error) ||
      `Erro de comunicação (${res.status}).`;
    throw new ApiError(errMsg, res.status, json);
  }
  return (json || {}) as T;
}

export const api = {
  get: <T>(path: string, token?: string | null) => request<T>('GET', path, undefined, token),
  post: <T>(path: string, body?: unknown, token?: string | null) => request<T>('POST', path, body, token),
  patch: <T>(path: string, body?: unknown, token?: string | null) => request<T>('PATCH', path, body, token),
  put: <T>(path: string, body?: unknown, token?: string | null) => request<T>('PUT', path, body, token),
  delete: <T>(path: string, body?: unknown, token?: string | null) => request<T>('DELETE', path, body, token),
};

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Não foi possível ler o ficheiro selecionado.'));
    reader.readAsDataURL(file);
  });
}
