import type { Cue, Lesson } from '../types.ts'
import { LESSON_AUDIO } from './lesson-audio.ts'

/**
 * Starter lessons.
 *
 * These carry no audio files. Every one is read aloud by the browser's own speech
 * synthesis, which is what lets the app ship in seven languages with a zero-byte asset
 * budget and lets a learner add an eighth just by typing sentences. The trade-off is
 * honest and worth stating in the UI: a synthesised voice is clear but flat, so it
 * trains decoding and rhythm rather than the mess of real connected speech. That is
 * what the import screen is for.
 *
 * Timings are placeholders. TTS playback advances cue by cue and never reads them.
 */

function cues(pairs: [string, string][]): Cue[] {
  return pairs.map(([text, translation], i) => ({
    id: i,
    start: i * 3,
    end: i * 3 + 3,
    text,
    translation,
  }))
}

/**
 * Attaches rendered audio to a lesson when `npm run audio` has produced some.
 *
 * Lessons stay authored as plain text and gain audio at load, so the content is
 * editable by hand and the generated half is never merged into it. A lesson with no
 * rendered file simply keeps reading itself aloud through the device's voice, which is
 * what still makes it possible to add a language by typing sentences.
 */
function withAudio(lesson: Lesson): Lesson {
  const audio = LESSON_AUDIO[lesson.id]
  if (!audio || audio.cues.length !== lesson.cues.length) return lesson
  // BASE_URL, not a bare path: the app is served from a subdirectory on GitHub Pages and
  // an absolute "/audio/..." would 404 there. It only exists under Vite, and the audio
  // build script imports this module in plain Node, where `env` is undefined.
  const base = import.meta.env?.BASE_URL ?? '/'
  return {
    ...lesson,
    source: { kind: 'audio', url: `${base}audio/${lesson.id}.m4a` },
    cues: lesson.cues.map((cue, i) => ({ ...cue, ...audio.cues[i] })),
  }
}

const AUTHORED: Lesson[] = [
  {
    id: 'en-cafe',
    title: 'Ordering at a café',
    blurb: '在咖啡廳點一杯外帶',
    lang: 'en-US',
    translationLang: 'zh-TW',
    level: 'A2',
    source: { kind: 'tts' },
    cues: cues([
      ['Hi, could I get a flat white to go?', '你好，我要一杯小白咖啡外帶。'],
      ['Sure. What size would you like?', '好的，請問要多大杯？'],
      ['A regular, please.', '中杯就好，謝謝。'],
      ['Anything to eat with that?', '需要搭配什麼餐點嗎？'],
      ['No thanks, just the coffee.', '不用了，咖啡就好。'],
      ["That'll be four fifty.", '一共四塊五。'],
      ['Can I pay by card?', '可以刷卡嗎？'],
      ["Of course. Tap whenever you're ready.", '當然可以，隨時感應就行了。'],
    ]),
  },
  {
    id: 'en-smalltalk',
    title: 'Small talk at work',
    blurb: '辦公室裡的閒聊',
    lang: 'en-US',
    translationLang: 'zh-TW',
    level: 'B1',
    source: { kind: 'tts' },
    cues: cues([
      ['Morning! How was your weekend?', '早安！週末過得如何？'],
      ['Pretty quiet, actually. I just caught up on sleep.', '其實蠻悠閒的，就補了一下眠。'],
      ['Sounds good. I was stuck moving flats all Saturday.', '聽起來不錯。我整個星期六都在搬家。'],
      ['Oh no. Did you get everything done?', '天啊，都搬完了嗎？'],
      ['More or less. There are still boxes everywhere.', '差不多了，只是到處都還堆著箱子。'],
      ['Give it a month. Anyway, are you joining the call at ten?', '再一個月就好了。對了，你十點會上線開會嗎？'],
      ["Yeah, I'll be there. Let me grab a coffee first.", '會，我會參加。先去拿杯咖啡。'],
      ['Same. See you in there.', '我也是，等等見。'],
    ]),
  },
  {
    id: 'ja-intro',
    title: 'はじめての自己紹介',
    blurb: '第一次見面的自我介紹',
    lang: 'ja-JP',
    translationLang: 'zh-TW',
    level: 'A1',
    source: { kind: 'tts' },
    cues: cues([
      ['はじめまして。田中と申します。', '初次見面，敝姓田中。'],
      ['どうぞよろしくお願いします。', '請多多指教。'],
      ['お仕事は何をなさっていますか。', '請問您從事什麼工作？'],
      ['銀行で働いています。', '我在銀行工作。'],
      ['ご出身はどちらですか。', '您是哪裡人？'],
      ['台湾の台北から来ました。', '我來自台灣台北。'],
      ['日本語がお上手ですね。', '您日文說得真好。'],
      ['いいえ、まだまだです。', '沒有沒有，還差得遠呢。'],
    ]),
  },
  {
    id: 'ko-restaurant',
    title: '식당에서',
    blurb: '在餐廳點菜、結帳',
    lang: 'ko-KR',
    translationLang: 'zh-TW',
    level: 'A1',
    source: { kind: 'tts' },
    cues: cues([
      ['안녕하세요, 두 명이요.', '你好，兩位。'],
      ['메뉴 좀 보여 주세요.', '請給我看一下菜單。'],
      ['이거 많이 매워요?', '這個很辣嗎？'],
      ['조금 매워요.', '有一點辣。'],
      ['그럼 이걸로 할게요.', '那我要這個。'],
      ['물 좀 더 주시겠어요?', '可以再給我一些水嗎？'],
      ['계산해 주세요.', '請幫我結帳。'],
      ['잘 먹었습니다.', '謝謝招待，我吃飽了。'],
    ]),
  },
  {
    id: 'es-directions',
    title: 'Preguntar por el camino',
    blurb: '在路上問路',
    lang: 'es-ES',
    translationLang: 'zh-TW',
    level: 'A2',
    source: { kind: 'tts' },
    cues: cues([
      ['Perdona, ¿dónde está la estación?', '不好意思，請問車站在哪裡？'],
      ['Sigue todo recto dos calles.', '直走兩個路口。'],
      ['Luego gira a la izquierda.', '然後左轉。'],
      ['¿Está lejos de aquí?', '離這裡遠嗎？'],
      ['No, unos diez minutos andando.', '不遠，走路大概十分鐘。'],
      ['¿Puedo ir en autobús?', '我可以搭公車去嗎？'],
      ['Sí, el número cuarenta y dos.', '可以，四十二號公車。'],
      ['Muchas gracias, muy amable.', '非常感謝，你人真好。'],
    ]),
  },
  {
    id: 'fr-market',
    title: 'Au marché',
    blurb: '在市場買水果',
    lang: 'fr-FR',
    translationLang: 'zh-TW',
    level: 'A1',
    source: { kind: 'tts' },
    cues: cues([
      ['Bonjour, je voudrais un kilo de pommes.', '您好，我想要一公斤蘋果。'],
      ['Et avec ceci ?', '還需要別的嗎？'],
      ['Ce sera tout, merci.', '這樣就好，謝謝。'],
      ['Ça fait trois euros cinquante.', '一共三歐元五十。'],
      ['Vous prenez la carte ?', '你們收卡嗎？'],
      ['Non, désolé, espèces seulement.', '抱歉，只收現金。'],
      ['Pas de problème, voilà.', '沒問題，給您。'],
      ['Merci, bonne journée !', '謝謝，祝您有個愉快的一天！'],
    ]),
  },
  {
    id: 'de-train',
    title: 'Am Bahnhof',
    blurb: '在車站轉車',
    lang: 'de-DE',
    translationLang: 'zh-TW',
    level: 'A2',
    source: { kind: 'tts' },
    cues: cues([
      ['Entschuldigung, fährt dieser Zug nach Köln?', '不好意思，這班車是往科隆的嗎？'],
      ['Nein, Sie müssen in Bonn umsteigen.', '不是，您要在波昂換車。'],
      ['Wann fährt der nächste Zug?', '下一班車幾點開？'],
      ['In zwanzig Minuten, Gleis drei.', '二十分鐘後，第三月台。'],
      ['Muss ich einen Zuschlag zahlen?', '我需要補差額嗎？'],
      ['Nein, Ihre Fahrkarte gilt.', '不用，您的車票有效。'],
      ['Vielen Dank für Ihre Hilfe.', '非常感謝您的幫忙。'],
      ['Gute Reise!', '旅途愉快！'],
    ]),
  },
  {
    id: 'zh-mrt',
    title: '搭捷運',
    blurb: 'Getting around Taipei by MRT',
    lang: 'zh-TW',
    translationLang: 'en-US',
    level: 'A1',
    source: { kind: 'tts' },
    cues: cues([
      ['請問這附近有捷運站嗎？', 'Excuse me, is there an MRT station near here?'],
      ['有，走路大概五分鐘。', 'Yes, about a five-minute walk.'],
      ['要怎麼走比較快？', "What's the quickest way?"],
      ['你從這邊直走就會看到了。', "Go straight from here and you'll see it."],
      ['我想買一日票。', "I'd like to buy a one-day pass."],
      ['可以用悠遊卡嗎？', 'Can I use an EasyCard?'],
      ['可以，在便利商店也能加值。', 'Yes, and you can top it up at a convenience store.'],
      ['太好了，謝謝你。', 'Great, thank you.'],
    ]),
  },
]

export const LESSONS: Lesson[] = AUTHORED.map(withAudio)

/** Languages offered on the import screen, and the label shown for each. */
export const IMPORT_LANGS: { code: string; label: string }[] = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'ja-JP', label: '日本語' },
  { code: 'ko-KR', label: '한국어' },
  { code: 'zh-TW', label: '中文（台灣）' },
  { code: 'zh-CN', label: '中文（大陸）' },
  { code: 'yue-HK', label: '粵語' },
  { code: 'es-ES', label: 'Español' },
  { code: 'fr-FR', label: 'Français' },
  { code: 'de-DE', label: 'Deutsch' },
  { code: 'it-IT', label: 'Italiano' },
  { code: 'pt-BR', label: 'Português (BR)' },
  { code: 'ru-RU', label: 'Русский' },
  { code: 'ar-SA', label: 'العربية' },
  { code: 'hi-IN', label: 'हिन्दी' },
  { code: 'th-TH', label: 'ไทย' },
  { code: 'vi-VN', label: 'Tiếng Việt' },
  { code: 'id-ID', label: 'Bahasa Indonesia' },
  { code: 'nl-NL', label: 'Nederlands' },
  { code: 'pl-PL', label: 'Polski' },
  { code: 'tr-TR', label: 'Türkçe' },
]

export function findLesson(id: string, imported: Lesson[]): Lesson | undefined {
  return LESSONS.find((l) => l.id === id) ?? imported.find((l) => l.id === id)
}
