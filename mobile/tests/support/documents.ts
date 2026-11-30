/** Выдуманный пакет документов для проверок: настоящий в git не хранится. */
export const rawPack = {
  schemaVersion: 1,
  contentVersion: '2026-11-28.2',
  verified: '2026-11-28',
  featured: ['help', 'leave'],
  categories: [
    { id: 'money', title: 'Деньги', order: 2 },
    { id: 'study', title: 'Учёба', order: 1 },
  ],
  situations: [
    {
      id: 'leave', categoryId: 'study', title: 'Отпуск от учёбы', summary: 'Если временно не можете учиться.', popular: true,
      submitTo: 'Деканат своего факультета', formIds: ['form-leave'], attachments: ['Медицинское заключение'],
      steps: ['Получить заключение', 'Сдать заявление'], deadlines: ['Деканат отвечает за 2 дня'], notes: ['Можно по доверенности'],
      relatedDocumentIds: ['sample-note', 'reg-leave'], regulationId: 'reg-leave', sourceRef: 'пп. 1–2', keywords: ['академ', 'пересдача'],
    },
    {
      id: 'help', categoryId: 'money', title: 'Материальная помощь', summary: 'Выплата студентам.', popular: true,
      submitTo: 'Деканат', formIds: ['form-aid'], attachments: [], steps: ['Найти категорию'], deadlines: [], notes: [],
      relatedDocumentIds: [], regulationId: null, sourceRef: 'приложение 2', keywords: ['матпомощь', 'ещё деньги'],
    },
    {
      id: 'social', categoryId: 'money', title: 'Социальная выплата', summary: '100 ₽ в месяц.', popular: false,
      submitTo: null, formIds: [], attachments: [], steps: [], deadlines: [],
      notes: ['Назначают со дня подачи', { text: 'Надбавка 50 ₽ первому курсу', validUntil: '2026-12-31', source: 'приказ № 1' }],
      relatedDocumentIds: ['order-money'], regulationId: null, sourceRef: 'приказ № 1', keywords: [],
    },
  ],
  documents: [
    { id: 'form-leave', type: 'form', title: 'Заявление на отпуск', file: 'files/forms/leave.pdf', sizeBytes: 1000, note: 'В бланке указан прежний ректор.' },
    { id: 'form-aid', type: 'form', title: 'Заявление на помощь', file: 'files/forms/aid.pdf', sizeBytes: 1000 },
    { id: 'sample-note', type: 'sample', title: 'Образец справки', file: 'files/samples/note.pdf', sizeBytes: 1000 },
    { id: 'ref-aid', type: 'reference', title: 'Перечень документов на помощь', file: 'files/reference/aid.pdf', sizeBytes: 1000 },
    { id: 'reg-leave', type: 'regulation', title: 'Положение об отпусках', file: 'files/regulations/leave.pdf', sizeBytes: 250191, url: 'https://vsuet.ru/leave.pdf' },
    { id: 'order-money', type: 'order', title: 'Приказ о выплатах', file: 'files/orders/money.pdf', sizeBytes: 7104144, url: 'https://vsuet.ru/money.pdf' },
    { id: 'schedule-all', type: 'schedule', title: 'График учёбы', file: '', sizeBytes: 5480141, url: 'https://vsuet.ru/schedule.pdf' },
  ],
  materialAid: {
    formId: 'form-aid', referenceId: 'ref-aid', regulationId: 'reg-leave', code: 'П 1', approved: 'приказ',
    rows: [
      { category: 'I', who: 'Студенты, потерявшие родителя', documents: ['Свидетельство'] },
      { category: 'III', who: 'Доноры', documents: ['Справка о донорстве'] },
      { category: 'I, II, III', who: 'Все при тяжёлом положении', documents: ['Объяснение'] },
    ],
  },
};
