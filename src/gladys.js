// Accès à Gladys avec la clé du compte choisi : lectures, clé d'accès, et une seule commande,
// allumer ou éteindre un contacteur. Elle n'est appelée que si « Commander les appareils » est coché.

import { createHash } from 'node:crypto';

const TIMEOUT = 15e3;

export class GladysError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// La silhouette donnée par Gladys à un compte sans photo.
const NOBODY = '3564b2e5206d2c38';
const PICTURE = /^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=]+$/i;
/** La photo d'un compte, ou null s'il n'en a pas choisi. */
function photoOf({ picture }) {
  const image = String(picture ?? '').trim();
  if (image.length > 150e3 || !PICTURE.test(image)) return null;
  const mark = createHash('sha256').update(image).digest('hex').slice(0, 16);
  return mark === NOBODY ? null : image;
}

async function call(base, path, { method = 'GET', headers = {}, body, fetcher = fetch } = {}) {
  let response;
  try {
    response = await fetcher(`${base}${path}`, {
      method,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT),
      redirect: 'error',
    });
  } catch {
    throw new GladysError(0, 'Gladys ne répond pas');
  }
  if (!response.ok) throw new GladysError(response.status, `Gladys a répondu ${response.status}`);
  return response.json();
}

/**
 * Ouvre une session Gladys avec un e-mail et un mot de passe. Le mot de passe n'est ni gardé ni écrit dans le
 * journal. La session se referme avec `close`, dès qu'elle a servi.
 */
export async function signIn(base, email, password, fetcher) {
  let session;
  try {
    session = await call(base, '/api/v1/login', {
      method: 'POST',
      body: { email, password },
      fetcher,
    });
  } catch (error) {
    if ([401, 403, 404, 422].includes(error.status))
      throw new GladysError(401, 'E-mail ou mot de passe refusé par Gladys');
    throw error;
  }
  const headers = { Authorization: `Bearer ${session.access_token}` };
  const account = { name: session.firstname ?? '', admin: session.role === 'admin' };
  return {
    account,
    /** Clé d'accès durable, au nom de ce compte. */
    async key() {
      // Gladys exige ce droit pour toutes ses pages, même pour lire.
      const created = await call(base, '/api/v1/session/api_key', {
        method: 'POST',
        headers,
        body: { scope: ['dashboard:write'], useragent: 'Thermopilote' },
        fetcher,
      });
      return { key: created.api_key, session: created.session_id, account };
    },
    async close() {
      if (!session.session_id) return;
      await call(base, `/api/v1/session/${session.session_id}/revoke`, {
        method: 'POST',
        headers,
        fetcher,
      }).catch(() => {});
    },
  };
}

export async function revokeKey(base, { key, session }, fetcher) {
  await call(base, `/api/v1/session/${encodeURIComponent(session)}/revoke`, {
    method: 'POST',
    headers: { Authorization: key },
    fetcher,
  });
}

/** Donne une valeur à un appareil : marche (1) ou arrêt (0), fil pilote, température. Gladys accepte l'ordre ; l'état lu ensuite le confirme. */
export const sendValue = (base, key, selector, value, fetcher) =>
  call(base, `/api/v1/device_feature/${encodeURIComponent(selector)}/value`, {
    method: 'POST',
    headers: { Authorization: key },
    body: { value },
    fetcher,
  });

export function reader(base, key, fetcher) {
  const get = (path) => call(base, path, { headers: { Authorization: key }, fetcher });
  return {
    /** Tous les appareils, ou seulement ceux qui portent ces mesures. */
    devices: (selectors) =>
      get(
        `/api/v1/device${selectors ? `?${new URLSearchParams({ device_feature_selectors: selectors.join(',') })}` : ''}`,
      ),
    /** Mesures gardées par Gladys pendant `minutes`, qui finissent il y a `offset` minutes. */
    async states(selector, minutes, offset, { most = 3000, group } = {}) {
      const query = new URLSearchParams({
        device_features: selector,
        interval: minutes,
        offset,
        max_states: most,
        ...(group ? { group_by: group } : {}),
      });
      const [found] = await get(`/api/v1/device_feature/aggregated_states?${query}`);
      return found?.values ?? [];
    },
    /** Ce qui aide à comprendre un problème. Ni nom de la machine, ni réseau. */
    async machine() {
      const s = await get('/api/v1/system/info');
      return {
        gladys: s.gladys_version ?? null,
        machine: [s.platform, s.arch].filter(Boolean).join(' '),
        processor: s.cpus?.[0]?.model ?? null,
        cores: s.cpus?.length ?? null,
        load: s.loadavg ?? null,
        memory: s.totalmem ? { total: s.totalmem, free: s.freemem } : null,
        up: s.uptime ?? null,
        docker: s.is_docker ?? null,
      };
    },
    /** Adresse de Gladys sur le réseau de la maison. null si elle ne la connaît pas. */
    async address() {
      const { local_ip: ip } = await get('/api/v1/system/info');
      return /^\d{1,3}(\.\d{1,3}){3}$/.test(ip ?? '') ? ip : null;
    },
    /**
     * Météo de la première maison qui en a une, au format commun de Gladys : température dehors en °C, et le
     * vent, l'humidité, le ciel et le soleil quand l'intégration météo les donne. Sans météo : { t: null }.
     */
    async outside() {
      for (const { selector } of (await get('/api/v1/house')).slice(0, 3)) {
        const now = await get(`/api/v1/house/${encodeURIComponent(selector)}/weather`).catch(
          () => null,
        );
        const t = now?.temperature;
        if (typeof t !== 'number') continue;
        const us = ['us', 'imperial'].includes(now.units);
        const number = (v, by = 1) => (Number.isFinite(v) ? v * by : null);
        const time = (v) => (v && Number.isFinite(Date.parse(v)) ? Date.parse(v) : null);
        return {
          t: us ? ((t - 32) * 5) / 9 : t,
          wind: number(now.wind_speed, us ? 0.447 : 1),
          humid: number(now.humidity),
          clouds: number(now.cloud_cover),
          sky: typeof now.weather === 'string' ? now.weather : null,
          rise: time(now.sunrise),
          set: time(now.sunset),
        };
      }
      return { t: null };
    },
    /** Contrats d'électricité et calendriers (jours de couleur, prix du marché) connus de Gladys. */
    deals: {
      contracts: () => get('/api/v1/energy_contract'),
      calendars: () => get('/api/v1/energy_calendar'),
      entries: (key, from, to) =>
        get(
          `/api/v1/energy_calendar/${encodeURIComponent(key)}?${new URLSearchParams({
            from: new Date(from).toISOString(),
            to: new Date(to).toISOString(),
          })}`,
        ),
    },
    /** Utilisateurs et présence. `atHome` : sélecteurs des personnes présentes. */
    async users() {
      const users = await get('/api/v1/user?fields=id,firstname,selector,current_house_id');
      return users.map((u) => ({
        selector: u.selector,
        name: u.firstname,
        home: Boolean(u.current_house_id),
      }));
    },
    /** Langue du compte qui a relié Gladys. */
    language: async () => (await get('/api/v1/me')).language ?? null,
    /** Photos de profil, à part : elles sont lourdes et changent rarement. */
    async photos() {
      const users = await get('/api/v1/user?fields=selector,firstname,picture');
      return users.map((u) => ({ selector: u.selector, name: u.firstname, photo: photoOf(u) }));
    },
  };
}
