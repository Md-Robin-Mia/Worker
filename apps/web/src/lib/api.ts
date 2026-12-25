export function getApiBaseUrl(): string {
  const configuredUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (configuredUrl) {
    const normalized = configuredUrl.replace(/\/+$/, '');
    return normalized.endsWith('/api') ? normalized : `${normalized}/api`;
  }
  return '/api';
}

export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestInit = {}
): Promise<{ success: boolean; data?: T; message?: string; errors?: any[]; stats?: any }> {
  try {
    const apiBase = getApiBaseUrl();
    const url = `${apiBase}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
    const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const res = await fetch(url, {
      ...options,
      headers,
      credentials: 'include',
    });

    const rawText = await res.text();
    try {
      const data = JSON.parse(rawText);
      if (data && typeof data === 'object') {
        return data;
      }
    } catch {
      // Response body was not valid JSON
    }

    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('text/html')) {
      return {
        success: false,
        message: 'Server returned HTML instead of API JSON. Please reload the page and try again.',
      };
    }

    return {
      success: false,
      message: `Request failed with status ${res.status}`,
    };
  } catch (error: any) {
    return {
      success: false,
      message: error.message || 'Network request failed',
    };
  }
}
