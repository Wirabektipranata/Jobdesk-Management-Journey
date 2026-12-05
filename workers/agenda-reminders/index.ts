type Channel = 'gmail' | 'whatsapp';
type Outcome = 'accepted' | 'rejected' | 'unknown';

type Reminder = {
  id: string;
  channel: Channel;
  recipient: string;
  title: string;
  agenda_date: string;
  agenda_time: string;
  location: string;
};

type Env = {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  GMAIL_CLIENT_ID?: string;
  GMAIL_CLIENT_SECRET?: string;
  GMAIL_REFRESH_TOKEN?: string;
  GMAIL_FROM?: string;
  WHATSAPP_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  WHATSAPP_API_VERSION?: string;
  WHATSAPP_TEMPLATE?: string;
  WHATSAPP_TEMPLATE_LANGUAGE?: string;
};

const emailAddress = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
const requestTimeout = () => AbortSignal.timeout(12_000);
const boundedText = (value: string, fallback: string, length: number) =>
  Array.from(value.replace(/\s+/gu, ' ').trim() || fallback).slice(0, length).join('');

function base64(text: string): string {
  return btoa(Array.from(new TextEncoder().encode(text), byte => String.fromCharCode(byte)).join(''));
}

async function rpc<T>(env: Env, name: string, body: object): Promise<T> {
  const response = await fetch(new URL('/rest/v1/rpc/' + name, env.SUPABASE_URL), {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: 'Bearer ' + env.SUPABASE_SERVICE_ROLE_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: requestTimeout(),
    redirect: 'error',
  });
  if (!response.ok) throw new Error(`Agenda reminder RPC ${name} failed: HTTP ${response.status}`);
  return await response.json() as T;
}

async function gmailAccessToken(clientId: string, clientSecret: string, refreshToken: string): Promise<string> {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: 'refresh_token',
    }),
    signal: requestTimeout(),
    redirect: 'error',
  });
  if (!response.ok) throw new Error(`Gmail token exchange failed: HTTP ${response.status}`);
  const data = await response.json() as {access_token?: string};
  if (!data.access_token) throw new Error('Gmail token response did not include an access token');
  return data.access_token;
}

type Sender = (reminder: Reminder) => Promise<Outcome>;

function deliveryOutcome(response: Response): Outcome {
  if (response.ok) return 'accepted';
  return response.status >= 500 ? 'unknown' : 'rejected';
}

export async function runReminders(env: Env): Promise<void> {
  const url = new URL(env.SUPABASE_URL);
  if (url.protocol !== 'https:' || url.username || url.password || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Agenda reminders require an HTTPS Supabase project URL and server credential');
  }
  const senders: Partial<Record<Channel, Sender>> = {};

  const {GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, GMAIL_FROM} = env;
  if (GMAIL_CLIENT_ID && GMAIL_CLIENT_SECRET && GMAIL_REFRESH_TOKEN && GMAIL_FROM && emailAddress.test(GMAIL_FROM)) {
    try {
      const token = await gmailAccessToken(GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN);
      senders.gmail = async reminder => {
        if (!emailAddress.test(reminder.recipient)) return 'rejected';
        const body = [
          'Pengingat Agenda JourneyFX',
          '',
          boundedText(reminder.title, 'Agenda', 200),
          `${reminder.agenda_date} · ${reminder.agenda_time.slice(0, 5)} WIB`,
          `Lokasi: ${boundedText(reminder.location, 'Belum ditentukan', 200)}`,
          '',
          'Buka Calendar & agenda di JourneyFX Workspace untuk melihat detail.',
        ].join('\r\n');
        const encodedBody = base64(body).match(/.{1,76}/g)?.join('\r\n') ?? '';
        const message = [
          `From: ${GMAIL_FROM}`,
          `To: ${reminder.recipient}`,
          'Subject: Pengingat Agenda JourneyFX',
          'MIME-Version: 1.0',
          'Content-Type: text/plain; charset=UTF-8',
          'Content-Transfer-Encoding: base64',
          '',
          encodedBody,
        ].join('\r\n');
        const raw = base64(message).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
        const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
          method: 'POST',
          headers: {Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'},
          body: JSON.stringify({raw}),
          signal: requestTimeout(),
          redirect: 'error',
        });
        return deliveryOutcome(response);
      };
    } catch {
      console.error('Agenda reminders: Gmail token unavailable; Gmail reminders were left unclaimed.');
    }
  }

  const {WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_API_VERSION, WHATSAPP_TEMPLATE, WHATSAPP_TEMPLATE_LANGUAGE} = env;
  if (WHATSAPP_TOKEN && WHATSAPP_PHONE_NUMBER_ID && /^\d+$/.test(WHATSAPP_PHONE_NUMBER_ID) &&
    WHATSAPP_API_VERSION && /^v\d+\.\d+$/.test(WHATSAPP_API_VERSION) && WHATSAPP_TEMPLATE && WHATSAPP_TEMPLATE_LANGUAGE) {
    senders.whatsapp = async reminder => {
      if (!/^\+[1-9]\d{7,14}$/.test(reminder.recipient)) return 'rejected';
      const parameters = [
        boundedText(reminder.title, 'Agenda', 200),
        `${reminder.agenda_date} ${reminder.agenda_time.slice(0, 5)} WIB`,
        boundedText(reminder.location, 'Belum ditentukan', 200),
      ].map(text => ({type: 'text', text}));
      const response = await fetch(
        `https://graph.facebook.com/${WHATSAPP_API_VERSION}/${WHATSAPP_PHONE_NUMBER_ID}/messages`,
        {
          method: 'POST',
          headers: {Authorization: 'Bearer ' + WHATSAPP_TOKEN, 'Content-Type': 'application/json'},
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: reminder.recipient.slice(1),
            type: 'template',
            template: {
              name: WHATSAPP_TEMPLATE,
              language: {code: WHATSAPP_TEMPLATE_LANGUAGE},
              components: [{type: 'body', parameters}],
            },
          }),
          signal: requestTimeout(),
          redirect: 'error',
        },
      );
      return deliveryOutcome(response);
    };
  }

  const channels = Object.keys(senders);
  if (!channels.length) throw new Error('No agenda reminder sender could be initialized');
  const reminders = await rpc<Reminder[]>(env, 'claim_agenda_reminders', {p_channels: channels});
  const results = await Promise.allSettled(reminders.map(async reminder => {
    const sender = senders[reminder.channel];
    let outcome: Outcome = 'unknown';
    try {
      if (sender) outcome = await sender(reminder);
    } catch {
      // A timeout can occur after a provider accepted the request.
    }
    const recorded = await rpc<boolean | null>(env, 'finish_agenda_reminder', {p_id: reminder.id, p_outcome: outcome});
    if (!recorded) throw new Error('Agenda reminder status was not recorded');
    return outcome;
  }));
  const accepted = results.filter(result => result.status === 'fulfilled' && result.value === 'accepted').length;
  console.info('Agenda reminder run', {claimed: reminders.length, accepted});
  if (accepted !== reminders.length) throw new Error('Agenda reminder delivery or status recording requires review');
}

export default {
  async scheduled(_event: unknown, env: Env) {
    await runReminders(env);
  },
};
