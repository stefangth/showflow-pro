import { ROUTES } from '@/config/app.config';
import type { MiniDef, MiniSteps } from '../types';

const editorBuild = {
  label: { en: 'Build the order', de: 'Ablauf aufbauen' },
  text: {
    en: 'Add items, sections and notes row by row. Drag to reorder and type department notes into the columns.',
    de: 'Füge Punkte, Abschnitte und Notizen Zeile für Zeile hinzu. Sortiere per Ziehen und schreibe Hinweise je Abteilung in die Spalten.',
  },
};
const editorTimes = {
  label: { en: 'Times follow', de: 'Zeiten ergeben sich' },
  text: {
    en: 'Start times come from the session start and each item\'s length. Change a length and everything below shifts.',
    de: 'Startzeiten ergeben sich aus dem Beginn der Session und der Länge jedes Punkts. Änderst du eine Länge, rutscht alles darunter nach.',
  },
};
const editorStart = {
  label: { en: 'Start from', de: 'Von Datum starten' },
  text: {
    en: 'Copy the order of an earlier {{showDate}} of the same {{show}}. A {{showDate}} at the same venue is suggested.',
    de: 'Kopiere den Ablauf eines früheren {{showDate}} derselben Reihe. Eines am selben Ort wird vorgeschlagen.',
  },
};

const admin: MiniSteps = [
  editorBuild,
  editorTimes,
  editorStart,
  {
    label: { en: 'Share and export', de: 'Teilen und exportieren' },
    text: {
      en: 'Share a read-only link with crew who have no login, or export the order as PDF or CSV.',
      de: 'Teile einen Link zum Lesen mit Crew ohne Login, oder exportiere den Ablauf als PDF oder CSV.',
    },
  },
];

const producer: MiniSteps = [
  editorBuild,
  editorTimes,
  editorStart,
  {
    label: { en: 'Share and export', de: 'Teilen und exportieren' },
    text: {
      en: 'With the right to edit, you can share a read-only link with crew and export PDF or CSV. Without it, you read.',
      de: 'Mit dem Recht zum Bearbeiten kannst du einen Link zum Lesen mit der Crew teilen und PDF oder CSV exportieren. Ohne es liest du nur.',
    },
  },
];

const artist: MiniSteps = [
  {
    label: { en: 'Your night', de: 'Dein Abend' },
    text: {
      en: 'The running order of a {{showDate}} you are booked on, one row per item in the order it happens.',
      de: 'Der Ablaufplan eines {{showDate}}, auf den du gebucht bist, eine Zeile pro Punkt in der Reihenfolge des Abends.',
    },
  },
  {
    label: { en: 'Times', de: 'Zeiten' },
    text: {
      en: 'Each item has a start time and a length, counted from the session start.',
      de: 'Jeder Punkt zeigt, wann er beginnt und wie lange er dauert, gerechnet ab Beginn der Session.',
    },
  },
  {
    label: { en: 'Rows with you', de: 'Zeilen mit dir' },
    text: {
      en: 'Rows that name you list the {{artists}} on stage together. Look for your name.',
      de: 'Zeilen, in denen du genannt wirst, zeigen die {{artists}}, die zusammen auf der Bühne stehen. Achte auf deinen Namen.',
    },
  },
  {
    label: { en: 'Read only', de: 'Nur lesen' },
    text: {
      en: 'You cannot change anything here. Ask your {{roleProducer}} if something looks wrong.',
      de: 'Du kannst hier nichts ändern. Frag das {{roleProducer}}, wenn etwas nicht stimmt.',
    },
  },
];

export const runOfShowMini: MiniDef = {
  page: 'runOfShow',
  route: ROUTES.RUN_OF_SHOW,
  eyebrow: { en: 'How the run of show works', de: 'Wie der Ablaufplan funktioniert' },
  subnote: {
    en: 'One running order per {{showDate}}, with calculated times',
    de: 'Ein Ablaufplan pro {{showDate}}, mit berechneten Zeiten',
  },
  variants: { admin, producer, artist, super: admin },
};
