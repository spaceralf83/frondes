export interface FediverseTipSegment {
  text: string;
  code?: boolean;
}

export interface FediverseTip {
  id: string;
  segments: readonly FediverseTipSegment[];
}

export const FEDIVERSE_TIP_ROTATION_MS = 20_000;

export const FEDIVERSE_TIPS: readonly FediverseTip[] = [
  {
    id: 'remote-handles',
    segments: [
      {
        text: 'Du kannst Remote-Accounts aus dem gesamten Fediverse direkt über ihr vollständiges Handle suchen, z. B. ',
      },
      { text: '@user@mastodon.social', code: true },
      { text: '.' },
    ],
  },
  {
    id: 'boost-not-algorithm',
    segments: [
      {
        text: 'Im Fediverse gibt es keinen geheimen Ranking-Algorithmus: Mit einem Boost (Teilen) sorgst du dafür, dass deine Follower einen Beitrag tatsächlich sehen.',
      },
    ],
  },
  {
    id: 'likes-appreciation',
    segments: [
      {
        text: 'Ein Like (Favorit) zeigt der Autorin oder dem Autor Wertschätzung, erhöht aber anders als ein Boost nicht automatisch die Reichweite.',
      },
    ],
  },
  {
    id: 'hashtags-discovery',
    segments: [
      { text: 'Nutze ' },
      { text: '#Hashtags', code: true },
      {
        text: ', damit deine öffentlichen Beiträge auch über die Grenzen deiner eigenen Instanz hinaus gefunden werden.',
      },
    ],
  },
  {
    id: 'hashtags-camelcase',
    segments: [
      { text: 'Schreibe mehrteilige Hashtags in CamelCase wie ' },
      { text: '#FediverseTipps', code: true },
      { text: ' – so können Screenreader sie Wort für Wort verständlich vorlesen.' },
    ],
  },
  {
    id: 'alt-text',
    segments: [
      {
        text: 'Beschreibe Bilder mit einem kurzen Alt-Text, damit Menschen mit Sehbehinderung und Screenreadern deine Beiträge genauso miterleben können.',
      },
    ],
  },
  {
    id: 'content-warnings',
    segments: [
      {
        text: 'Mit einer Inhaltswarnung (CW) klappst du Spoiler, lange Texte oder sensible Themen zu – alle entscheiden selbst, ob sie weiterlesen möchten.',
      },
    ],
  },
  {
    id: 'post-visibility',
    segments: [
      {
        text: '„Öffentlich“ erscheint auch in lokalen und föderierten Timelines, „Nicht gelistet“ hält Antworten ruhig und „Nur Follower“ bleibt im eigenen Kreis.',
      },
    ],
  },
  {
    id: 'cross-platform',
    segments: [
      {
        text: 'Ein Account reicht für viele Plattformen: Du kannst neben Mastodon und GoToSocial auch Profilen auf Pixelfed, PeerTube, Lemmy oder Friendica folgen.',
      },
    ],
  },
  {
    id: 'federated-replies',
    segments: [
      {
        text: 'Antworten auf Beiträge fremder Server erscheinen manchmal verzögert oder unvollständig auf deiner Instanz – ein Blick aufs Original zeigt oft den ganzen Thread.',
      },
    ],
  },
  {
    id: 'account-migration',
    segments: [
      {
        text: 'Du bist nicht an deinen Server gebunden: Wenn du später auf eine andere Instanz umziehst, kannst du deine Follower und gefolgten Accounts mitnehmen.',
      },
    ],
  },
  {
    id: 'private-bookmarks',
    segments: [
      {
        text: 'Lesezeichen sind komplett privat: Anders als bei einem Like erfährt niemand, welche Beiträge du dir gemerkt hast.',
      },
    ],
  },
  {
    id: 'introduction-hashtag',
    segments: [
      { text: 'Mit einem kurzen Vorstellungs-Beitrag unter ' },
      { text: '#Neuhier', code: true },
      { text: ' oder ' },
      { text: '#Introduction', code: true },
      { text: ' finden dich andere im Fediverse deutlich schneller.' },
    ],
  },
  {
    id: 'mentions-across-servers',
    segments: [
      { text: 'Erwähnst du jemanden per ' },
      { text: '@name@instanz.tld', code: true },
      { text: ', erhält die Person eine Benachrichtigung – auch wenn ihr auf verschiedenen Servern seid.' },
    ],
  },
  {
    id: 'direct-messages-encryption',
    segments: [
      {
        text: 'Beiträge mit Sichtbarkeit „Nur Erwähnte“ sind wie private Posts, aber nicht Ende-zu-Ende-verschlüsselt. Nutze für Vertrauliches lieber einen Messenger.',
      },
    ],
  },
  {
    id: 'curate-timeline',
    segments: [
      {
        text: 'Deine Timeline entsteht durch dich: Folge aktiv spannenden Accounts und entfolge ohne schlechtes Gewissen, wenn Themen nicht mehr passen.',
      },
    ],
  },
];

export function getInitialTipIndex(
  total: number = FEDIVERSE_TIPS.length,
  random: () => number = Math.random,
): number {
  if (total <= 0) return 0;
  const value = random();
  if (!Number.isFinite(value)) return 0;
  const clamped = Math.min(Math.max(value, 0), 0.999999999999);
  return Math.floor(clamped * total);
}

export function getNextTipIndex(
  currentIndex: number,
  step: number = 1,
  total: number = FEDIVERSE_TIPS.length,
): number {
  if (total <= 0) return 0;
  return (((currentIndex + step) % total) + total) % total;
}
