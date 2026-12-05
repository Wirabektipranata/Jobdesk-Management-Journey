import test from 'node:test';
import assert from 'node:assert/strict';
import {runReminders} from '../workers/agenda-reminders/index.ts';
import {validateAgenda} from '../src/services/domain.ts';

const baseAgenda = {title:'  Rapat tim  ', date:'2026-12-05', time:'09:30', location:'  Jakarta  ', pic_id:'pic-1'};

const env = {
  SUPABASE_URL: 'https://supabase.example.test',
  SUPABASE_SERVICE_ROLE_KEY: 'test-server-key',
  GMAIL_CLIENT_ID: 'test-client',
  GMAIL_CLIENT_SECRET: 'test-secret',
  GMAIL_REFRESH_TOKEN: 'test-refresh',
  GMAIL_FROM: 'workspace@example.test',
  WHATSAPP_TOKEN: 'test-whatsapp',
  WHATSAPP_PHONE_NUMBER_ID: '123',
  WHATSAPP_API_VERSION: 'v24.0',
  WHATSAPP_TEMPLATE: 'agenda_reminder',
  WHATSAPP_TEMPLATE_LANGUAGE: 'id',
};

const agenda = {title:'Rapat tim', agenda_date:'2026-12-05', agenda_time:'09:30:00', location:'Jakarta'};
const sample = [
  {...agenda, id:'email-1', channel:'gmail', recipient:'pic@example.test'},
  {...agenda, id:'wa-1', channel:'whatsapp', recipient:'+628123456789'},
];

test('agenda reminder requires a PIC and a supported lead time', () => {
  assert.equal(validateAgenda({...baseAgenda, reminder_minutes:30}).title, 'Rapat tim');
  assert.doesNotThrow(() => validateAgenda({...baseAgenda, pic_id:null, reminder_minutes:null}));
  assert.throws(() => validateAgenda({...baseAgenda, pic_id:null, reminder_minutes:30}), /Pilih PIC/);
});

test('scheduled job sends Gmail MIME and approved WhatsApp template, then records outcomes', async t => {
  const finalized: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init: RequestInit) => {
    const url = String(input);
    if (url === 'https://oauth2.googleapis.com/token') {
      assert.equal((init.body as URLSearchParams).get('grant_type'), 'refresh_token');
      return Response.json({access_token:'test-access'});
    }
    const payload = JSON.parse(init.body as string);
    if (url.endsWith('/claim_agenda_reminders')) {
      assert.deepEqual(payload, {p_channels:['gmail','whatsapp']});
      return Response.json(sample);
    }
    if (url.startsWith('https://gmail.googleapis.com/')) {
      const mail = Buffer.from(payload.raw, 'base64url').toString();
      assert.match(mail, /To: pic@example\.test\r\n/);
      assert.match(Buffer.from(mail.split('\r\n\r\n')[1], 'base64').toString(), /09:30 WIB/);
      return Response.json({id:'email-message'});
    }
    if (url.startsWith('https://graph.facebook.com/')) {
      assert.equal(payload.to, '628123456789');
      assert.equal(payload.template.name, 'agenda_reminder');
      assert.deepEqual(payload.template.components[0].parameters.map(({text}: {text:string})=>text),
        ['Rapat tim', '2026-12-05 09:30 WIB', 'Jakarta']);
      return Response.json({messages:[{id:'wa-message'}]});
    }
    assert.ok(url.endsWith('/finish_agenda_reminder'));
    finalized.push(payload);
    return Response.json(true);
  });
  await runReminders(env);
  assert.deepEqual(finalized, [
    {p_id:'email-1', p_outcome:'accepted'},
    {p_id:'wa-1', p_outcome:'accepted'},
  ]);
});

test('Gmail outage leaves email unclaimed and a WhatsApp timeout is recorded without a retry', async t => {
  let whatsappRequests = 0;
  const finalized: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init: RequestInit) => {
    const url = String(input);
    if (url === 'https://oauth2.googleapis.com/token') return Response.json({}, {status:400});
    if (url.startsWith('https://graph.facebook.com/')) {
      whatsappRequests++;
      throw new Error('network timeout');
    }
    const payload = JSON.parse(init.body as string);
    if (url.endsWith('/claim_agenda_reminders')) {
      assert.deepEqual(payload, {p_channels:['whatsapp']});
      return Response.json([sample[1]]);
    }
    assert.ok(url.endsWith('/finish_agenda_reminder'));
    finalized.push(payload);
    return Response.json(true);
  });
  await assert.rejects(runReminders(env), /requires review/);
  assert.equal(whatsappRequests, 1);
  assert.deepEqual(finalized, [{p_id:'wa-1', p_outcome:'unknown'}]);
});
