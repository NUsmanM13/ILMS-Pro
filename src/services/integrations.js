'use strict';
/**
 * Tashqi integratsiyalar: OneID (yagona identifikatsiya), vazirlik axborot tizimi API, SMS (Eskiz), E-IMZO.
 * Barcha so'rovlar: faqat HTTPS, 10 soniya taymaut, javob hajmi cheklangan, kalitlar shifrlangan holda saqlanadi.
 * Rasmiy kalitlar kiritilmaguncha funksiyalar «ulanmagan» natija qaytaradi va tizim mustaqil ishlaydi.
 * Endpoint manzillari sozlamalarda o'zgartiriladi (xizmat ko'rsatuvchi hujjatiga muvofiq).
 */
const settings = require('./settings');

const DEFAULTS = {
  oneid_url: 'https://sso.egov.uz/sso/oauth/Authorization.do',
  sms_url: 'https://notify.eskiz.uz/api',
};

const SECRET_KEYS = ['integ_oneid_secret', 'integ_edu_token', 'integ_eimzo_key', 'integ_sms_password'];
const val = (k) => (SECRET_KEYS.includes(k) ? settings.getSecret(k) : settings.get(k, '')).trim();

function httpsOnly(url) {
  let u;
  try { u = new URL(url); } catch { throw new Error("Manzil noto'g'ri"); }
  if (u.protocol !== 'https:') throw new Error('Faqat HTTPS manzillarga ruxsat beriladi');
  return u;
}

/** Cheklangan HTTP so'rov (JSON yoki form) */
async function request(url, { method = 'GET', json, form, headers = {}, timeoutMs = 10000, maxBytes = 2 * 1024 * 1024 } = {}) {
  const u = httpsOnly(url);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const h = { Accept: 'application/json', ...headers };
    let body;
    if (json !== undefined) { h['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
    if (form) { h['Content-Type'] = 'application/x-www-form-urlencoded'; body = new URLSearchParams(form).toString(); }
    const r = await fetch(u, { method, headers: h, body, signal: ctrl.signal, redirect: 'error' });
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > maxBytes) throw new Error('Javob hajmi juda katta');
    let data = null;
    try { data = JSON.parse(buf.toString('utf8')); } catch { data = buf.toString('utf8').slice(0, 500); }
    return { status: r.status, ok: r.ok, data };
  } finally {
    clearTimeout(timer);
  }
}

/* ============================ OneID ============================ */
const oneid = {
  configured: () => !!(val('integ_oneid_client') && val('integ_oneid_secret') && val('integ_oneid_redirect')),
  base: () => val('integ_oneid_url') || DEFAULTS.oneid_url,
  authorizeUrl(state) {
    const p = new URLSearchParams({
      response_type: 'one_code', client_id: val('integ_oneid_client'), redirect_uri: val('integ_oneid_redirect'),
      scope: val('integ_oneid_client'), state,
    });
    return `${oneid.base()}?${p}`;
  },
  /** Kodni tokenga almashtirib, fuqaro ma'lumotlarini (JShShIR) olish */
  async identify(code) {
    const common = { client_id: val('integ_oneid_client'), client_secret: val('integ_oneid_secret') };
    const t = await request(oneid.base(), { method: 'POST', form: { grant_type: 'one_authorization_code', code, redirect_uri: val('integ_oneid_redirect'), ...common } });
    const token = t.data && t.data.access_token;
    if (!token) throw new Error('OneID token olinmadi');
    const u = await request(oneid.base(), { method: 'POST', form: { grant_type: 'one_access_token_identify', access_token: token, scope: val('integ_oneid_client'), ...common } });
    const pin = u.data && String(u.data.pin || '');
    if (!/^\d{14}$/.test(pin)) throw new Error("OneID javobida JShShIR yo'q");
    return { pin, name: [u.data.sur_name, u.data.first_name, u.data.mid_name].filter(Boolean).join(' ') };
  },
};

/* ===================== Vazirlik axborot tizimi API ===================== */
const edu = {
  configured: () => !!(val('integ_edu_url') && val('integ_edu_token')),
  async post(path, payload) {
    if (!edu.configured()) return { ok: false, message: 'Vazirlik axborot tizimi API ulanmagan (Integratsiyalar bo‘limida kalit kiriting).' };
    try {
      const r = await request(val('integ_edu_url').replace(/\/+$/, '') + path, { method: 'POST', json: payload, headers: { Authorization: `Bearer ${val('integ_edu_token')}` } });
      return r.ok ? { ok: true, message: 'Yuborildi' } : { ok: false, message: `Vazirlik API javobi: HTTP ${r.status}` };
    } catch (e) {
      return { ok: false, message: `Vazirlik API bilan aloqa yo'q: ${e.message}` };
    }
  },
};
const sendQuota = (q) => edu.post('/admission/quotas', {
  year: q.year, direction_code: q.direction_code, edu_form: q.edu_form, grant: q.grant_count, contract: q.contract_count,
  document_sha256: q.doc_hash, signed_at: q.signed_at,
});

/* ============================ SMS (Eskiz) ============================ */
let smsToken = { value: '', exp: 0 };
const sms = {
  configured: () => !!(val('integ_sms_login') && val('integ_sms_password')),
  base: () => val('integ_sms_url') || DEFAULTS.sms_url,
  async token() {
    if (smsToken.value && smsToken.exp > Date.now()) return smsToken.value;
    const r = await request(`${sms.base()}/auth/login`, { method: 'POST', form: { email: val('integ_sms_login'), password: val('integ_sms_password') } });
    const t = r.data && r.data.data && r.data.data.token;
    if (!t) throw new Error('SMS xizmati tokeni olinmadi');
    smsToken = { value: t, exp: Date.now() + 20 * 86400000 };
    return t;
  },
  /** phone: 998XXXXXXXXX */
  async send(phone, message) {
    if (!sms.configured()) return { ok: false, message: 'SMS xizmati ulanmagan' };
    const p = String(phone || '').replace(/\D/g, '');
    if (!/^998\d{9}$/.test(p)) return { ok: false, message: "Telefon raqami noto'g'ri" };
    try {
      const r = await request(`${sms.base()}/message/sms/send`, {
        method: 'POST', form: { mobile_phone: p, message: String(message).slice(0, 640), from: val('integ_sms_from') || '4546' },
        headers: { Authorization: `Bearer ${await sms.token()}` },
      });
      return r.ok ? { ok: true, message: 'SMS yuborildi' } : { ok: false, message: `SMS xizmati javobi: HTTP ${r.status}` };
    } catch (e) {
      return { ok: false, message: e.message };
    }
  },
};

/** Integratsiya ulanishini tekshirish (Integratsiyalar sahifasidagi «Tekshirish» tugmasi) */
async function test(key) {
  try {
    if (key === 'oneid') {
      if (!oneid.configured()) return { ok: false, message: 'Kalitlar kiritilmagan' };
      const r = await request(oneid.base(), { method: 'GET' });
      return { ok: r.status < 500, message: `OneID serveri javob berdi (HTTP ${r.status})` };
    }
    if (key === 'edu') {
      if (!edu.configured()) return { ok: false, message: 'Kalitlar kiritilmagan' };
      const r = await request(`${val('integ_edu_url').replace(/\/+$/, '')}/ping`, { headers: { Authorization: `Bearer ${val('integ_edu_token')}` } });
      return { ok: r.ok, message: `HTTP ${r.status}` };
    }
    if (key === 'sms') {
      if (!sms.configured()) return { ok: false, message: 'Kalitlar kiritilmagan' };
      smsToken = { value: '', exp: 0 };
      await sms.token();
      return { ok: true, message: 'SMS xizmatiga muvaffaqiyatli ulandi' };
    }
    if (key === 'eimzo') {
      const url = val('integ_eimzo_url');
      if (!url) return { ok: false, message: 'Server manzili kiritilmagan' };
      const r = await request(url, { method: 'GET' });
      return { ok: r.status < 500, message: `E-IMZO serveri javob berdi (HTTP ${r.status})` };
    }
    return { ok: false, message: "Noma'lum integratsiya" };
  } catch (e) {
    return { ok: false, message: e.name === 'AbortError' ? 'Javob kutish vaqti tugadi' : e.message };
  }
}

module.exports = { oneid, edu, sms, sendQuota, test, request, SECRET_KEYS, val };
