import { extra } from "./socialWords";
export const words = {
  ...extra,
  openTelegram: ["Open this app from Telegram.", "Откройте приложение в Telegram."],
  retryLater: ["Too many requests. Wait a minute.", "Слишком много запросов. Подождите минуту."],
  ownLink: ["This is your invitation. Share it with a friend.", "Это ваше приглашение. Отправьте его другу."],
  existing: ["Already connected. Check your friends or team.", "Вы уже друзья или участники одной команды."],
  unavailable: [
    "This link has expired, was used or was revoked.",
    "Срок приглашения истёк, его уже использовали или отозвали.",
  ],
  signedOut: ["You’re signed out.", "Вы вышли из аккаунта."],
  unavailableService: ["Service unavailable. Please retry.", "Сервис недоступен. Попробуйте ещё раз."],
  joinLink: ["Open an invitation", "Открыть приглашение"],
  pasteInvite: ["Paste the link or code", "Вставьте ссылку или код"],
  review: ["Review invitation", "Посмотреть приглашение"],
  search: ["Search", "Поиск"],
  timeFormat: ["HH:MM", "ЧЧ:ММ"],
  invalidTime: ["Enter 00:00–23:59", "Введите 00:00–23:59"],
  newInvite: ["Create another link", "Создать ещё ссылку"],
  clear: ["Clear", "Сбросить"],
  emptySearch: ["No matches", "Ничего не найдено"],
  home: ["My habits", "Мои привычки"],
  add: ["New habit", "Новая привычка"],
  invite: ["Invite a friend", "Пригласить друга"],
  daily: ["every day", "каждый день"],
  lastSeven: ["Check-ins in the last 7 days", "Отметки за последние 7 дней"],
  weekly: ["days / week", "дн. в неделю"],
  save: ["Save", "Сохранить"],
  name: ["Habit name", "Название привычки"],
  icon: ["Icon", "Значок"],
  color: ["Color", "Цвет"],
  cancel: ["Cancel", "Отмена"],
  start: ["Get started", "Начать"],
  loading: ["Loading", "Загрузка"],
  slogan: ["Build habits together", "Развивайте привычки вместе"],
  offline: ["Couldn’t connect. Check your connection.", "Нет связи. Проверьте подключение."],
  error: ["Couldn’t save changes. Try again.", "Не удалось сохранить изменения. Повторите попытку."],
  expired: ["Session expired. Reopen in Telegram.", "Сессия истекла. Откройте снова в Telegram."],
  retry: ["Retry", "Повторить"],
  close: ["Close", "Закрыть"],
  activity: ["Activity", "События"],
  friends: ["Friends", "Друзья"],
  settings: ["Profile", "Профиль"],
  check: ["Check in", "Отметить"],
  schedule: ["Schedule", "Расписание"],
  days: ["Selected days", "По дням"],
  target: ["Weekly goal", "Цель на неделю"],
  share: ["Visible to friends", "Видно друзьям"],
  remind: ["Reminder", "Напоминание"],
  edit: ["Edit habit", "Изменить привычку"],
  empty: ["Add your first habit", "Добавьте первую привычку"],
  back: ["Back", "Назад"],
} as const;
export type Key = keyof typeof words;
export type T = (k: Key) => string;
export const translator =
  (ru: boolean): T =>
  (k) =>
    words[k][ru ? 1 : 0];
export const daysOf = (ru: boolean) =>
  ru ? ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"] : ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
