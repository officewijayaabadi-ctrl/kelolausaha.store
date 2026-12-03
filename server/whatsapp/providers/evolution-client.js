/** Server-only Evolution API adapter. No browser code should import this file. */
export class EvolutionClient {
  constructor({
    baseUrl = process.env.EVOLUTION_API_URL,
    apiKey = process.env.EVOLUTION_API_KEY,
    fetchImpl = fetch,
  } = {}) {
    if (!baseUrl || !apiKey) throw new Error('Evolution API is not configured.');
    const parsedUrl = new URL(baseUrl);
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      throw new Error('Evolution API URL must use HTTP or HTTPS.');
    }
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.apiKey = apiKey;
    this.fetchImpl = fetchImpl;
  }

  async request(path, { method = 'GET', body, signal } = {}) {
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      signal,
      headers: {
        apikey: this.apiKey,
        accept: 'application/json',
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await response.text();
    let payload = null;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = null;
      }
    }
    if (!response.ok) {
      const error = new Error(`Evolution API returned HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    if (text && payload === null) throw new Error('Evolution API returned an invalid response.');
    return payload;
  }

  createInstance(instanceName) {
    return this.request('/instance/create', {
      method: 'POST',
      body: {
        instanceName,
        qrcode: true,
        integration: 'WHATSAPP-BAILEYS',
      },
    });
  }

  getQr(instanceName) {
    return this.request(`/instance/connect/${encodeURIComponent(instanceName)}`);
  }

  getConnectionState(instanceName) {
    return this.request(`/instance/connectionState/${encodeURIComponent(instanceName)}`);
  }

  deleteInstance(instanceName) {
    return this.request(`/instance/delete/${encodeURIComponent(instanceName)}`, { method: 'DELETE' });
  }
}
