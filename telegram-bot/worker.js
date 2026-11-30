// Бот приёма ошибок и идей приложения «ВГУИТ в кармане». Cloudflare Workers, без зависимостей и без базы.
// Настройка одна: секрет BOT_TOKEN. Как разместить и проверить: telegram-bot/README.md.

/** Создатель этого канала считается владельцем: ему приходят карточки. Бот должен быть администратором канала. */
const CHANNEL = 'vsuet_pocket';
/** С запасом до предела Telegram в 4096 знаков: к тексту добавляется шапка карточки. */
const INLINE_LIMIT = 3500;

const NEW = '#новое';
const MARKS = { d: '✅ #сделано', x: '❌ #отклонено' };
const KINDS = { e: 'ошибка', i: 'идея' };

const WELCOME = [
  'Здесь принимают сообщения об ошибках и идеи по приложению «ВГУИТ в кармане». Приложение неофициальное, университет его не выпускает.',
  'Напишите одним сообщением, что работает не так или чего не хватает. Можно приложить снимок экрана. Для ошибки укажите, что вы делали, свою группу и модель телефона.',
  'Потом выберите «Ошибка» или «Идея», и сообщение уйдёт автору приложения. Видит его только автор.',
].join('\n\n');
const OWNER_HELP = 'Карточки будут приходить сюда. Кнопки под ними отмечают разобранное, списки открываются по меткам #новое, #сделано, #отклонено, #ошибка и #идея. Чтобы ответить человеку, ответьте на карточку.';

/** Поля, по которым видно, что человек что-то прислал. Без них это служебное сообщение. */
const CONTENT = ['text', 'photo', 'video', 'document', 'audio', 'voice', 'video_note', 'animation', 'sticker', 'contact', 'location', 'venue', 'poll', 'dice', 'story', 'checklist', 'paid_media'];

class TelegramError extends Error {
  constructor(method, code, description) {
    super(`${method}: ${code} ${description}`);
    this.code = code;
    this.description = description;
    /** Сбой связи, перегрузка или поломка у Telegram: тот же запрос позже может пройти. */
    this.temporary = code === 0 || code === 429 || code >= 500;
  }
}

async function telegram(env, method, params) {
  let response;
  try {
    response = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
    });
  } catch {
    // Текст исходной ошибки может содержать адрес запроса, а в нём ключ бота.
    throw new TelegramError(method, 0, 'нет связи с Telegram');
  }
  const body = await response.json().catch(() => null);
  if (body?.ok) return body.result;
  throw new TelegramError(method, body?.error_code ?? response.status, body?.description ?? 'непонятный ответ');
}

/** Отказ Telegram по существу (не временный) отдаётся в fallback, остальное пробрасывается. */
async function unlessRefused(promise, fallback) {
  try {
    return await promise;
  } catch (error) {
    if (!(error instanceof TelegramError) || error.temporary) throw error;
    console.warn(error.message);
    return fallback(error);
  }
}

/** Для того, что идёт после главного действия: сбой здесь не должен заставить Telegram повторить всё обновление. */
async function optional(promise) {
  try {
    await promise;
  } catch (error) {
    if (!(error instanceof TelegramError)) throw error;
    console.warn(error.message);
  }
}

/** Секрет, которым Telegram подписывает обновления. Выводится из ключа бота, чтобы настраивать только его. */
async function webhookSecret(env) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`webhook:${env.BOT_TOKEN}`));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const moscowTime = (date) =>
  new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(date);

/** undefined, пока бот не администратор канала. */
async function ownerId(env) {
  const admins = await unlessRefused(telegram(env, 'getChatAdministrators', { chat_id: `@${CHANNEL}` }), () => []);
  return admins.find((admin) => admin.status === 'creator')?.user.id;
}

const keyboard = (row) => ({ inline_keyboard: [row.map(([text, data]) => ({ text, callback_data: data }))] });
/** Номер собеседника хранится в кнопках карточки: по нему уходит ответ владельца. */
const newButtons = (person) => keyboard([['Сделано', `d:${person}`], ['Отклонить', `x:${person}`]]);
const personOfCard = (message) => message.reply_markup?.inline_keyboard?.[0]?.[0]?.callback_data?.match(/^[dxn]:(\d+)$/)?.[1];

const say = (env, chatId, text, extra = {}) => telegram(env, 'sendMessage', { chat_id: chatId, text, ...extra });

async function replyToPerson(env, message) {
  const person = personOfCard(message.reply_to_message);
  if (person === undefined) return say(env, message.chat.id, 'Чтобы ответить человеку, ответьте на карточку с его именем.');
  const result = await unlessRefused(
    telegram(env, 'copyMessage', { chat_id: Number(person), from_chat_id: message.chat.id, message_id: message.message_id }).then(() => 'Ответ отправлен.'),
    (error) => (error.code === 403 ? 'Не доставлено: человек остановил бота.' : `Не доставлено. Telegram отвечает: ${error.description}`),
  );
  return optional(say(env, message.chat.id, result, { reply_parameters: { message_id: message.message_id } }));
}

async function onMessage(env, message) {
  if (message.text?.startsWith('/')) {
    const isOwner = message.from.id === (await ownerId(env));
    return say(env, message.chat.id, isOwner ? `${WELCOME}\n\n${OWNER_HELP}` : WELCOME);
  }
  if (!CONTENT.some((field) => message[field] !== undefined)) return;
  if (message.reply_to_message?.from?.is_bot && message.from.id === (await ownerId(env))) return replyToPerson(env, message);
  // Без базы бот не помнит прошлых нажатий, поэтому вид спрашивается у самого сообщения.
  return say(env, message.chat.id, 'Ещё не отправлено. Что это?', {
    reply_parameters: { message_id: message.message_id },
    reply_markup: keyboard([['Ошибка', 'k:e'], ['Идея', 'k:i']]),
  });
}

/** Карточка владельцу. Длинный текст и вложения сначала копируются целиком, карточка отвечает на копию. */
async function sendCard(env, owner, original, kind) {
  const { first_name, last_name, username, id } = original.from;
  const header = [
    `${NEW} #${kind}`,
    `От: ${[first_name, last_name].filter(Boolean).join(' ')}${username ? ` (@${username})` : ''}`,
    `Пришло: ${moscowTime(original.date * 1000)}`,
  ].join('\n');
  const card = (body, extra = {}) => say(env, owner, `${header}\n\n${body}`, { reply_markup: newButtons(id), ...extra });

  if (original.text !== undefined && original.text.length <= INLINE_LIMIT) return card(original.text);
  const copy = await telegram(env, 'copyMessage', { chat_id: owner, from_chat_id: original.chat.id, message_id: original.message_id });
  return card(original.text === undefined ? 'Вложение выше.' : 'Сообщение выше целиком.', { reply_parameters: { message_id: copy.message_id } });
}

const answer = (env, query, text, extra = {}) => optional(telegram(env, 'answerCallbackQuery', { callback_query_id: query.id, text, ...extra }));

async function onChoice(env, query, kind) {
  const question = query.message;
  const original = question?.reply_to_message;
  if (original === undefined) return answer(env, query, 'Сообщение не найдено, напишите ещё раз', { show_alert: true });
  const owner = await ownerId(env);
  const delivered = owner !== undefined && (await unlessRefused(sendCard(env, owner, original, kind).then(() => true), () => false));
  if (!delivered) return answer(env, query, 'Не получилось отправить. Попробуйте позже или опишите словами.', { show_alert: true });
  // Без reply_markup Telegram убирает кнопки: второй раз то же сообщение не отправить.
  await optional(
    telegram(env, 'editMessageText', { chat_id: question.chat.id, message_id: question.message_id, text: `Отправлено автору: ${kind}. Спасибо!` }),
  );
  return answer(env, query, 'Отправлено');
}

async function onMark(env, query, action, person) {
  if (query.from.id !== (await ownerId(env))) return answer(env, query, 'Эти кнопки не для вас');
  const card = query.message;
  if (card?.text === undefined) return answer(env, query, 'Карточка слишком старая, изменить её нельзя');

  const [first, ...rest] = card.text.split('\n');
  const kind = first.match(/#(?:ошибка|идея)/)?.[0];
  const restored = action === 'n';
  const title = [restored ? NEW : MARKS[action], kind].filter(Boolean).join(' ');
  const text = [restored ? title : `${title} · ${moscowTime(Date.now())}`, ...rest].join('\n');
  const markup = restored ? newButtons(person) : keyboard([['Вернуть в новые', `n:${person}`]]);
  await unlessRefused(
    telegram(env, 'editMessageText', { chat_id: card.chat.id, message_id: card.message_id, text, reply_markup: markup }),
    (error) => {
      if (!error.description.includes('message is not modified')) throw error;
    },
  );
  return answer(env, query, { d: 'Отмечено: сделано', x: 'Отмечено: отклонено', n: 'Снова в новых' }[action]);
}

async function onButton(env, query) {
  const choice = query.data?.match(/^k:([ei])$/);
  if (choice) return onChoice(env, query, KINDS[choice[1]]);
  const mark = query.data?.match(/^([dxn]):(\d+)$/);
  if (mark) return onMark(env, query, mark[1], mark[2]);
  return answer(env, query, 'Непонятная кнопка');
}

async function onUpdate(env, update) {
  if (update.callback_query) return onButton(env, update.callback_query);
  if (update.message?.chat.type === 'private') return onMessage(env, update.message);
  // Только названия полей: тексты людей в журнал не пишутся.
  console.log('пропущено обновление:', Object.keys(update).join(', '));
}

async function setup(env, origin) {
  try {
    await telegram(env, 'setWebhook', {
      url: `${origin}/telegram`,
      secret_token: await webhookSecret(env),
      allowed_updates: ['message', 'callback_query'],
    });
  } catch (error) {
    return reply(`Не получилось подключить бота. Telegram отвечает: ${error.description}. Проверьте секрет BOT_TOKEN.`, 500);
  }
  return reply('Бот подключён. Откройте его в Telegram и нажмите «Старт».');
}

const reply = (text, status = 200) => new Response(text, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });

export default {
  async fetch(request, env) {
    const { pathname, origin } = new URL(request.url);
    if (pathname !== '/setup' && pathname !== '/telegram') return reply('Здесь ничего нет', 404);
    if (!env.BOT_TOKEN) return reply('Не задан секрет BOT_TOKEN: добавьте его в настройках Worker.', 500);
    if (pathname === '/setup') return setup(env, origin);

    if (request.method !== 'POST' || request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== (await webhookSecret(env))) {
      return reply('Нет доступа', 401);
    }
    try {
      await onUpdate(env, await request.json());
    } catch (error) {
      console.error(error.message);
      // 500 заставляет Telegram прислать обновление снова. При окончательном отказе это только забило бы очередь.
      if (!(error instanceof TelegramError) || error.temporary) return reply('Временный сбой', 500);
    }
    return reply('ok');
  },
};
