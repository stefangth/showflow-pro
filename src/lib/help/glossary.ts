import type { GlossaryEntry } from './types';

/** "The words we use" cards. The card title is TERMS[term][lang]; the body is def[lang].
 *  German bodies use the TERMS vocabulary (Besetzung, Engagementvertrag, ...). */
export const GLOSSARY: readonly GlossaryEntry[] = [
  {
    term: 'hold',
    def: {
      en: 'How many said-yes {{artists}} are still waiting on your last word, shown on the dashboard queue. The {{showDate}} is reserved for them, not booked, until you act.',
      de: 'Wie viele {{artists}}, die zugesagt haben, noch auf dein letztes Wort warten, gezeigt in der Dashboard-Queue. Die Position ist für sie reserviert, aber erst gebucht, wenn du handelst.',
    },
  },
  {
    term: 'softBooked',
    def: {
      en: 'The status on an individual booking once the {{artist}} says yes but before it is booked. The spot is claimed, waiting on the last word, wherever your organization keeps one.',
      de: 'Der Status einer einzelnen Buchung, sobald ein {{artist}} zugesagt hat, aber bevor sie gebucht ist. Die Position ist belegt und wartet auf das letzte Wort, sofern deine Organisation sich eines vorbehält.',
    },
  },
  {
    term: 'cast',
    def: {
      en: 'A named group of {{artists}}. Your {{casts}}, and the {{skills}} they require, decide which {{showDates}} you are asked about.',
      de: 'Eine benannte Gruppe von {{artists}}. Deine {{Casts}}, und die {{skills}}, die sie verlangen, entscheiden, welche {{showDates}} für dich infrage kommen.',
    },
  },
  {
    term: 'tierLadder',
    def: {
      en: 'The order {{casts}} get asked in. Opening it up further widens who gets asked to the next group down.',
      de: 'Die Reihenfolge, in der {{casts}} gefragt werden. Öffnest du es für mehr Leute, weitet sich der Kreis der Gefragten auf die nächste Gruppe aus.',
    },
  },
  {
    term: 'responseWindow',
    def: {
      en: 'How long you have to answer an ask. Miss it and the ask expires and passes to the next {{cast}}.',
      de: 'Wie lange du Zeit hast, eine Anfrage zu beantworten. Verpasst du es, läuft die Anfrage ab und geht an die nächste Gruppe.',
    },
  },
  {
    term: 'digest',
    def: {
      en: 'The one daily email that carries your open asks, and a second that carries bookings. Your organization sets the hours.',
      de: 'Die eine tägliche E-Mail mit deinen offenen Anfragen, und eine zweite mit den Buchungen. Deine Organisation legt die Uhrzeiten fest.',
    },
  },
  {
    term: 'understudy',
    def: {
      en: 'Cover for a booked {{artist}}. If someone cancels, the {{understudy}} whose {{skills}} fit best is promoted automatically.',
      de: 'Absicherung für gebuchte {{artists}}. Sagt jemand ab, rückt automatisch die Person mit den passendsten {{skills}} nach.',
    },
  },
  {
    term: 'hireOrder',
    def: {
      en: 'The document for a booking: {{showDates}}, fee, terms. Drafted on fill, issued by a person, then signed.',
      de: 'Das Dokument zu einer Buchung: {{ShowDates}}, Gage, Konditionen. Wird beim Füllen als Entwurf angelegt, von einer Person ausgestellt und dann unterschrieben.',
    },
  },
  {
    term: 'voidOrder',
    def: {
      en: 'An issued {{hireOrder}} cannot be edited. Void it and issue a fresh one instead.',
      de: 'Ein ausgestellter {{hireOrder}} lässt sich nicht mehr bearbeiten. Mach ihn ungültig und stell stattdessen einen neuen aus.',
    },
  },
  {
    term: 'blockedDate',
    def: {
      en: 'Any {{showDate}} you marked as not free. You stop being asked about it. {{ShowDates}} you are already booked for are not affected.',
      de: '{{ShowDates}}, die du als nicht frei markiert hast. Du wirst dazu nicht mehr gefragt. {{ShowDates}}, für die du schon gebucht bist, bleiben davon unberührt.',
    },
  },
  {
    term: 'atRisk',
    short: {
      en: 'Fewer people cover this {{showDate}} than it has main parts. Booked, said yes, and asks still running count, {{understudies}} too.',
      de: 'Weniger Leute sind dabei, als es Hauptpositionen gibt. Gebucht, zugesagt und laufende Anfragen zählen, {{understudies}} auch.',
    },
    def: {
      en: 'A {{showDate}} where fewer people cover it than it has main parts. Covering means booked, said yes, or asked with the ask still running, from any step of who gets asked and booked by hand, {{understudies}} included. An ask past its deadline no longer counts. The hourly alert and Today use this count, and so does Needs you on {{ShowDates}} for the next 30 days. Today also flags a {{showDate}} when an ask it needs runs out within 24 hours.',
      de: '{{ShowDates}}, bei denen weniger Leute dabei sind, als es Hauptpositionen gibt. Dabei zählen alle, die gebucht sind, zugesagt haben oder eine Anfrage haben, die noch läuft, aus jeder Stufe und von Hand gebucht, {{understudies}} eingeschlossen. Eine Anfrage nach ihrer Frist zählt nicht mehr. So zählen die stündliche Benachrichtigung und Heute, und unter {{ShowDates}} auch Zu erledigen für die nächsten 30 Tage. Heute zeigt außerdem, wo eine nötige Anfrage in den nächsten 24 Stunden ausläuft.',
    },
  },
  {
    term: 'waitingOnAnswers',
    short: {
      en: 'Covered only because the next {{cast}} was asked. Nothing to do until they answer.',
      de: 'Abgedeckt nur, weil die nächste Gruppe gefragt wurde. Bis sie antworten, musst du nichts tun.',
    },
    def: {
      en: 'Covered only because the next {{cast}} was asked and their asks are still running. Nothing to do until they answer. If too few say yes, it turns at risk again.',
      de: 'Abgedeckt nur, weil die nächste Gruppe gefragt wurde und ihre Anfragen noch laufen. Bis sie antworten, musst du nichts tun. Sagen zu wenige zu, ist es wieder gefährdet.',
    },
  },
  {
    term: 'fillingOnOwn',
    short: {
      en: 'Enough asks are out or answered to cover the main parts. Nothing to do unless it turns at risk.',
      de: 'Genug Anfragen sind raus oder beantwortet, um die Hauptpositionen abzudecken. Du musst nichts tun, außer es wird gefährdet.',
    },
    def: {
      en: 'A {{showDate}} where enough asks are out or answered to cover its main parts. Nothing to do unless it turns at risk; then Today lists it.',
      de: '{{ShowDates}}, bei denen genug Anfragen raus oder beantwortet sind, um die Hauptpositionen abzudecken. Du musst nichts tun, außer sie werden gefährdet. Dann erscheinen sie auf Heute.',
    },
  },
  {
    term: 'runOfShow',
    def: {
      en: 'The running order of one {{showDate}}: items, sections and notes with start times calculated from the session start and each length. Only where your workspace has it turned on.',
      de: 'Der Ablauf, den es einmal pro {{showDate}} gibt: Punkte, Abschnitte und Notizen mit Startzeiten, die sich aus dem Beginn der Session und den Längen ergeben. Nur dort, wo dein Arbeitsbereich ihn eingeschaltet hat.',
    },
  },
] as const;
