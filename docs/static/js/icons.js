// FactoryCore Spatial AI — Precision Monoline Industrial Production Symbolism
// Деликатная производственная символика под задачи ООО «УралПолимерПак»:
// экструзия рукавной плёнки, шпули/втулки 76↔152 мм, тензовесы УПД, гранула/прайс, QR-маркировка рулонов, банк/НДС 22%.

export const INDUSTRIAL_GLYPHS = {
  // Рулон полимерной плёнки со шпулей (втулка 76 / 152 мм и размотка полотна)
  rollCore: `<svg class="ind-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="10.5" cy="12" r="7.5" />
    <circle cx="10.5" cy="12" r="3.1" />
    <path d="M10.5 19.5H21" />
    <path d="M18 16.5l3 3-3 3" />
  </svg>`,

  // Экструзионная башня рукавной плёнки + вытяжные валы (Цех, смены, кВт·ч/кг, брак)
  extruder: `<svg class="ind-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M7 20h10" />
    <rect x="8.5" y="16" width="7" height="4" rx="1" />
    <path d="M9.5 16L8 8.5c0-2 1.8-3.5 4-3.5s4 1.5 4 3.5L14.5 16" />
    <circle cx="9.5" cy="4.2" r="1.3" />
    <circle cx="14.5" cy="4.2" r="1.3" />
  </svg>`,

  // Платформенные тензовесы цеха и сверка веса УПД (+195 кг перевес)
  platformScale: `<svg class="ind-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M3.5 17.5h17" />
    <path d="M6 17.5v2.5M18 17.5v2.5" />
    <rect x="6.5" y="11" width="11" height="4.2" rx="1.5" />
    <path d="M12 11V5.5" />
    <circle cx="12" cy="4.3" r="1.6" />
  </svg>`,

  // Защита маржи и прайса первичной гранулы (бункер-дозатор гранулы + щит цены)
  granuleMargin: `<svg class="ind-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M5 4.5h14l-4.5 7v5.5l-5 2.5v-8L5 4.5z" />
    <circle cx="10" cy="7.5" r="0.9" fill="currentColor" />
    <circle cx="14" cy="7.5" r="0.9" fill="currentColor" />
    <circle cx="12" cy="9.7" r="0.9" fill="currentColor" />
  </svg>`,

  // Банк-клиент, НДС 22% (425-ФЗ) и автосцепка 3-х лиц
  bankVat: `<svg class="ind-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 9.5L12 4l8 5.5" />
    <path d="M5 19.5h14" />
    <path d="M7.5 10v6.5M12 10v6.5M16.5 10v6.5" />
  </svg>`,

  // QR-маркировка готового рулона на складе и ворота отгрузки
  qrRoll: `<svg class="ind-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" />
    <circle cx="12" cy="12" r="4.5" />
    <circle cx="12" cy="12" r="1.5" />
  </svg>`,

  // Стоп-шлагбаум отгрузки должникам (дебиторка / кредитный лимит)
  stopGate: `<svg class="ind-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="4" y="13" width="4" height="7" rx="1" />
    <path d="M8 15L20 7.5" />
    <path d="M12.5 12.2l2-1.3M16.5 9.7l2-1.2" />
    <circle cx="6" cy="16.5" r="0.8" fill="currentColor" />
  </svg>`,

  // Выгрузка в 1С / ERP шину предприятия
  erpSync: `<svg class="ind-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <ellipse cx="12" cy="6.5" rx="7" ry="2.8" />
    <path d="M5 6.5v5c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-5" />
    <path d="M5 11.5v5c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-5" />
  </svg>`,

  // ИИ-волна / голосовой ассистент
  aiSpark: `<svg class="ind-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9-1.9 5.1-1.9-5.1-5.1-1.9 5.1-1.9L12 3.5z" />
    <path d="M19 16.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z" />
  </svg>`,

  // Telegram-отправка
  telegram: `<svg class="ind-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M21 4.5L3.5 11.2l6.2 2.4 2.4 6.4 3.4-4.1 4.1 3.1L21 4.5z" />
    <path d="M9.7 13.6L20.5 5" />
  </svg>`,
};

export function glyph(name) {
  return INDUSTRIAL_GLYPHS[name] || INDUSTRIAL_GLYPHS.rollCore;
}
