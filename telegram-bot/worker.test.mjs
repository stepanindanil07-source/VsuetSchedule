// Проверки бота: node --test (из этой папки).
// Telegram подменяется: каждый запрос бота записывается, ответы задаются в самой проверке.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, mock, test } from 'node:test';

import worker from './worker.js';

const TOKEN = '123456:TEST-token';
const SECRET = createHash('sha256').update(`webhook:${TOKEN}`).digest('hex');
const ENV = { BOT_TOKEN: TOKEN };
const OWNER = 1000;
const STUDENT = { id: 2000, first_name: 'Иван', last_name: 'Петров', username: 'ivan' };
const NOW = new Date('2026-11-30T18:15:00Z'); // 21:15 по Москве
const SENT_AT = Date.parse('2026-11-30T18:00:00Z') / 1000; // 21:00 по Москве

const realFetch = globalThis.fetch;
let calls;
let replies;
let logs;

const ok = (result) => ({ ok: true, result });
const refusal = (error_code, description) => ({ ok: false, error_code, description });

beforeEach(() => {
  calls = [];
  logs = [];
  replies = {
    getChatAdministrators: () =>
      ok([
        { status: 'administrator', user: { id: 555, is_bot: true } },
        { status: 'creator', user: { id: OWNER } },
      ]),
    sendMessage: () => ok({ message_id: 70 }),
    copyMessage: () => ok({ message_id: 69 }),
    editMessageText: () => ok(true),
    answerCallbackQuery: () => ok(true),
    setWebhook: () => ok(true),
  };
  globalThis.fetch = async (url, init) => {
    const [, token, method] = String(url).match(/^https:\/\/api\.telegram\.org\/bot([^/]+)\/(\w+)$/);
    assert.equal(token, TOKEN);
    const params = JSON.parse(init.body);
    calls.push({ method, params });
    const reply = replies[method](params);
    return new Response(JSON.stringify(reply), { status: reply.ok ? 200 : reply.error_code });
  };
  for (const level of ['log', 'warn', 'error']) mock.method(console, level, (...args) => logs.push(args.join(' ')));
  mock.timers.enable({ apis: ['Date'], now: NOW });
});

afterEach(() => {
  globalThis.fetch = realFetch;
  mock.restoreAll();
  mock.timers.reset();
});

const deliver = (update, secret = SECRET) =>
  worker.fetch(
    new Request('https://bot.example.workers.dev/telegram', {
      method: 'POST',
      headers: secret === null ? {} : { 'X-Telegram-Bot-Api-Secret-Token': secret },
      body: JSON.stringify(update),
    }),
    ENV,
  );

/** Сообщение боту в личном чате. */
const wrote = (extra = {}, from = STUDENT) => ({
  update_id: 1,
  message: { message_id: 42, date: SENT_AT, chat: { id: from.id, type: 'private' }, from, text: 'не открывается карта', ...extra },
});

const photo = (extra = {}) => wrote({ text: undefined, photo: [{ file_id: 'p' }], caption: 'вот снимок', ...extra });

/** Нажатие «Ошибка» или «Идея» под вопросом бота, который отвечает на исходное сообщение. */
const choose = (data, original = wrote().message) => ({
  update_id: 2,
  callback_query: {
    id: 'cb1',
    from: STUDENT,
    data,
    message: { message_id: 43, date: SENT_AT, chat: { id: STUDENT.id, type: 'private' }, text: 'Ещё не отправлено. Что это?', reply_to_message: original },
  },
});

const CARD_TEXT = '#новое #ошибка\nОт: Иван Петров (@ivan)\nПришло: 30.11, 21:00\n\nне открывается карта';
const card = (text = CARD_TEXT, buttonsData = [`d:${STUDENT.id}`, `x:${STUDENT.id}`]) => ({
  message_id: 70,
  date: SENT_AT,
  chat: { id: OWNER, type: 'private' },
  from: { id: 555, is_bot: true },
  text,
  reply_markup: { inline_keyboard: [buttonsData.map((callback_data) => ({ text: 'кнопка', callback_data }))] },
});

/** Нажатие под карточкой в чате владельца. */
const press = (data, extra = {}) => ({
  update_id: 3,
  callback_query: { id: 'cb2', from: { id: OWNER }, data, message: card(), ...extra },
});

const ownerReplies = (target, extra = {}) => wrote({ message_id: 90, text: 'Исправим в новой версии', reply_to_message: target, ...extra }, { id: OWNER, first_name: 'Автор' });

const sent = (method) => calls.filter((call) => call.method === method).map((call) => call.params);
const toOwner = () => calls.filter((call) => call.params.chat_id === OWNER);
const buttons = (params) => params.reply_markup.inline_keyboard.flat().map((b) => [b.text, b.callback_data]);

describe('вход', () => {
  test('обновление без секрета или с чужим не принимается', async () => {
    assert.equal((await deliver(wrote(), null)).status, 401);
    assert.equal((await deliver(wrote(), 'chuzhoy')).status, 401);
    assert.equal(calls.length, 0);
  });

  test('/setup подключает вебхук к своему адресу', async () => {
    const response = await worker.fetch(new Request('https://bot.example.workers.dev/setup'), ENV);
    assert.equal(response.status, 200);
    assert.deepEqual(sent('setWebhook'), [
      { url: 'https://bot.example.workers.dev/telegram', secret_token: SECRET, allowed_updates: ['message', 'callback_query'] },
    ]);
    const text = await response.text();
    assert.match(text, /Бот подключён/);
    assert.ok(!text.includes(TOKEN) && !text.includes(SECRET));
  });

  test('/setup без секрета BOT_TOKEN говорит, чего не хватает', async () => {
    const response = await worker.fetch(new Request('https://bot.example.workers.dev/setup'), {});
    assert.equal(response.status, 500);
    assert.match(await response.text(), /BOT_TOKEN/);
    assert.equal(calls.length, 0);
  });

  test('/setup с неверным ключом показывает ответ Telegram', async () => {
    replies.setWebhook = () => refusal(401, 'Unauthorized');
    const response = await worker.fetch(new Request('https://bot.example.workers.dev/setup'), ENV);
    assert.equal(response.status, 500);
    const text = await response.text();
    assert.match(text, /Unauthorized/);
    assert.ok(!text.includes(TOKEN));
  });

  test('прочие адреса не отвечают', async () => {
    const response = await worker.fetch(new Request('https://bot.example.workers.dev/'), ENV);
    assert.equal(response.status, 404);
    assert.equal(calls.length, 0);
  });

  test('сообщения из групп и личных сообщений канала пропускаются', async () => {
    await deliver(wrote({ chat: { id: -5, type: 'supergroup' } }));
    await deliver(wrote({ chat: { id: -1002, type: 'supergroup', is_direct_messages: true } }));
    assert.equal(calls.length, 0);
  });
});

describe('человек пишет боту', () => {
  test('/start объясняет, что делать, и ничего не отправляет автору', async () => {
    await deliver(wrote({ text: '/start' }));
    const [reply] = sent('sendMessage');
    assert.equal(reply.chat_id, STUDENT.id);
    assert.match(reply.text, /«Ошибка» или «Идея»/);
    assert.match(reply.text, /неофициальное/);
    assert.ok(!reply.text.includes('ответьте на карточку'));
    assert.equal(sent('sendMessage').length, 1);
  });

  test('владельцу /start объясняет и карточки', async () => {
    await deliver(wrote({ text: '/start' }, { id: OWNER, first_name: 'Автор' }));
    const [reply] = sent('sendMessage');
    assert.match(reply.text, /#сделано/);
    assert.match(reply.text, /ответьте на карточку/);
  });

  test('/start работает, даже пока бот не администратор канала', async () => {
    replies.getChatAdministrators = () => refusal(400, 'Bad Request: member list is inaccessible');
    await deliver(wrote({ text: '/start' }));
    assert.match(sent('sendMessage')[0].text, /«Ошибка» или «Идея»/);
  });

  for (const [kind, update] of [['текст', wrote()], ['снимок', photo()]]) {
    test(`на ${kind} бот спрашивает вид, автору пока ничего не уходит`, async () => {
      await deliver(update);
      const [question] = sent('sendMessage');
      assert.equal(question.chat_id, STUDENT.id);
      assert.match(question.text, /Ещё не отправлено/);
      assert.deepEqual(question.reply_parameters, { message_id: 42 });
      assert.deepEqual(buttons(question), [['Ошибка', 'k:e'], ['Идея', 'k:i']]);
      assert.equal(toOwner().length, 0);
    });
  }

  test('служебное сообщение пропускается', async () => {
    await deliver(wrote({ text: undefined, pinned_message: {} }));
    assert.equal(calls.length, 0);
  });

  test('чужой ответ на сообщение бота никому не пересылается', async () => {
    await deliver(wrote({ reply_to_message: card(CARD_TEXT, ['d:999']) }));
    assert.equal(sent('copyMessage').length, 0);
    assert.match(sent('sendMessage')[0].text, /Ещё не отправлено/);
  });
});

describe('выбор вида', () => {
  test('«Ошибка» отправляет автору карточку и подтверждает человеку', async () => {
    const response = await deliver(choose('k:e'));
    assert.equal(response.status, 200);
    const [message] = sent('sendMessage');
    assert.equal(message.chat_id, OWNER);
    assert.equal(message.text, CARD_TEXT);
    assert.deepEqual(buttons(message), [['Сделано', `d:${STUDENT.id}`], ['Отклонить', `x:${STUDENT.id}`]]);
    assert.equal(sent('copyMessage').length, 0);
    assert.deepEqual(sent('editMessageText'), [{ chat_id: STUDENT.id, message_id: 43, text: 'Отправлено автору: ошибка. Спасибо!' }]);
    assert.equal(sent('answerCallbackQuery')[0].callback_query_id, 'cb1');
  });

  test('«Идея» ставит свою метку, имя бывает без фамилии и адреса', async () => {
    await deliver(choose('k:i', wrote({}, { id: STUDENT.id, first_name: 'Аня' }).message));
    assert.match(sent('sendMessage')[0].text, /^#новое #идея\nОт: Аня\n/);
    assert.match(sent('editMessageText')[0].text, /идея/);
  });

  test('вложение копируется, карточка отвечает на копию', async () => {
    await deliver(choose('k:e', photo().message));
    assert.deepEqual(sent('copyMessage'), [{ chat_id: OWNER, from_chat_id: STUDENT.id, message_id: 42 }]);
    const [message] = sent('sendMessage');
    assert.deepEqual(message.reply_parameters, { message_id: 69 });
    assert.match(message.text, /Вложение выше/);
    assert.deepEqual(calls.map((c) => c.method).filter((m) => m === 'copyMessage' || m === 'sendMessage'), ['copyMessage', 'sendMessage']);
  });

  test('очень длинный текст копируется целиком, а не обрезается', async () => {
    await deliver(choose('k:e', wrote({ text: 'а'.repeat(4000) }).message));
    assert.equal(sent('copyMessage').length, 1);
    assert.ok(sent('sendMessage')[0].text.length < 4096);
  });

  test('если исходное сообщение удалено, просим написать ещё раз', async () => {
    const update = choose('k:e');
    delete update.callback_query.message.reply_to_message;
    await deliver(update);
    assert.equal(toOwner().length, 0);
    assert.match(sent('answerCallbackQuery')[0].text, /ещё раз/);
  });

  test('если переслать не получилось, человек это видит и кнопки остаются', async () => {
    for (const [method, update] of [['copyMessage', choose('k:e', photo().message)], ['sendMessage', choose('k:e')]]) {
      calls = [];
      replies[method] = () => refusal(method === 'sendMessage' ? 403 : 400, 'Bad Request: refused');
      assert.equal((await deliver(update)).status, 200);
      const [answer] = sent('answerCallbackQuery');
      assert.match(answer.text, /Не получилось отправить/);
      assert.equal(answer.show_alert, true);
      assert.equal(sent('editMessageText').length, 0);
    }
  });

  test('временный сбой Telegram: просим прислать обновление ещё раз', async () => {
    for (const failure of [refusal(429, 'Too Many Requests'), refusal(502, 'Bad Gateway')]) {
      replies.sendMessage = () => failure;
      assert.equal((await deliver(choose('k:e'))).status, 500);
    }
  });

  test('сбой после отправки карточки не приводит к её повтору', async () => {
    replies.editMessageText = () => refusal(502, 'Bad Gateway');
    replies.answerCallbackQuery = () => refusal(400, 'Bad Request: query is too old');
    assert.equal((await deliver(choose('k:e'))).status, 200);
    assert.equal(sent('sendMessage').length, 1);
  });

  test('обрыв связи не выносит ключ в журнал', async () => {
    globalThis.fetch = async (url) => {
      throw new TypeError(`fetch failed: ${url}`);
    };
    const response = await deliver(wrote());
    assert.equal(response.status, 500);
    assert.ok(!(await response.text()).includes(TOKEN));
    assert.ok(logs.length > 0 && !logs.join('\n').includes(TOKEN));
  });
});

describe('кнопки под карточкой', () => {
  test('«Сделано» меняет метку и ничего не удаляет', async () => {
    await deliver(press(`d:${STUDENT.id}`));
    const [edit] = sent('editMessageText');
    assert.equal(edit.chat_id, OWNER);
    assert.equal(edit.message_id, 70);
    assert.equal(edit.text, '✅ #сделано #ошибка · 30.11, 21:15\nОт: Иван Петров (@ivan)\nПришло: 30.11, 21:00\n\nне открывается карта');
    assert.deepEqual(buttons(edit), [['Вернуть в новые', `n:${STUDENT.id}`]]);
    assert.deepEqual(calls.map((c) => c.method).filter((m) => m !== 'getChatAdministrators'), ['editMessageText', 'answerCallbackQuery']);
  });

  test('«Отклонить» делает то же с другой меткой', async () => {
    await deliver(press(`x:${STUDENT.id}`));
    assert.match(sent('editMessageText')[0].text, /^❌ #отклонено #ошибка · 30\.11, 21:15\n/);
  });

  test('«Вернуть в новые» возвращает метку и кнопки', async () => {
    const marked = card('✅ #сделано #идея · 30.11, 21:15\nОт: Аня\n\nтёмная тема', [`n:${STUDENT.id}`]);
    await deliver(press(`n:${STUDENT.id}`, { message: marked }));
    const [edit] = sent('editMessageText');
    assert.equal(edit.text, '#новое #идея\nОт: Аня\n\nтёмная тема');
    assert.deepEqual(buttons(edit), [['Сделано', `d:${STUDENT.id}`], ['Отклонить', `x:${STUDENT.id}`]]);
  });

  test('чужое нажатие ничего не делает', async () => {
    await deliver(press(`d:${STUDENT.id}`, { from: { id: 999 } }));
    assert.equal(sent('editMessageText').length, 0);
  });

  test('слишком старая карточка без текста не меняется', async () => {
    const response = await deliver(press(`d:${STUDENT.id}`, { message: { message_id: 70, date: 0, chat: { id: OWNER } } }));
    assert.equal(response.status, 200);
    assert.equal(sent('editMessageText').length, 0);
    assert.match(sent('answerCallbackQuery')[0].text, /старая/);
  });

  test('повторное нажатие при неизменной карточке и опоздавший ответ не ошибка', async () => {
    replies.editMessageText = () => refusal(400, 'Bad Request: message is not modified');
    replies.answerCallbackQuery = () => refusal(400, 'Bad Request: query is too old');
    assert.equal((await deliver(press(`d:${STUDENT.id}`))).status, 200);
  });
});

describe('ответ владельца', () => {
  for (const [state, data] of [['новую', 'd'], ['отмеченную', 'n']]) {
    test(`ответ на ${state} карточку уходит человеку`, async () => {
      await deliver(ownerReplies(card(CARD_TEXT, [`${data}:${STUDENT.id}`])));
      assert.deepEqual(sent('copyMessage'), [{ chat_id: STUDENT.id, from_chat_id: OWNER, message_id: 90 }]);
      const [confirm] = sent('sendMessage');
      assert.equal(confirm.chat_id, OWNER);
      assert.match(confirm.text, /Ответ отправлен/);
    });
  }

  test('ответ не на карточку никуда не уходит', async () => {
    const copied = { message_id: 69, chat: { id: OWNER, type: 'private' }, from: { id: 555, is_bot: true }, text: CARD_TEXT };
    await deliver(ownerReplies(copied));
    assert.equal(sent('copyMessage').length, 0);
    assert.match(sent('sendMessage')[0].text, /ответьте на карточку/);
  });

  test('если человек остановил бота, владелец об этом узнаёт', async () => {
    replies.copyMessage = () => refusal(403, 'Forbidden: bot was blocked by the user');
    const response = await deliver(ownerReplies(card()));
    assert.equal(response.status, 200);
    assert.match(sent('sendMessage')[0].text, /Не доставлено/);
  });

  test('обычное сообщение владельца проходит тот же путь, что у всех', async () => {
    await deliver(wrote({}, { id: OWNER, first_name: 'Автор' }));
    assert.match(sent('sendMessage')[0].text, /Ещё не отправлено/);
  });
});
