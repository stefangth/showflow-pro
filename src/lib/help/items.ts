import type { HelpItem } from './types';

export type { HelpItem } from './types';

/**
 * The full Help center FAQ. EN copy is verbatim from the design comp; DE copy is
 * the approved German ("Du" form, no dashes) using the TERMS vocabulary. Status is
 * only 'new' or 'ok' — the design's single "still open" item (A5.1) is now 'ok'.
 */
export const HELP_ITEMS: readonly HelpItem[] = [
  // ---------- ADMIN ----------
  {
    id: 'A0.1', role: 'admin', stage: 0, status: 'new', surface: 'Invitation email', updated: '2026-08-14',
    q: { en: 'What is ShowFlow, and what does it do?', de: 'Was ist ShowFlow, und was macht es?' },
    a: {
      en: 'ShowFlow is where your organization plans its {{productions}} and books the {{artists}} for them. Your invitation email now opens with that line, before it asks you to accept anything.',
      de: 'ShowFlow ist der Ort, an dem deine Organisation ihre {{productions}} plant und die {{artists}} dafür bucht. Deine Einladungs-E-Mail beginnt jetzt mit genau diesem Satz, bevor sie dich um irgendeine Zusage bittet.',
    },
  },
  {
    id: 'A0.2', role: 'admin', stage: 0, status: 'new', surface: 'Invitation email · role descriptions', updated: '2026-08-18',
    q: { en: 'What does being the admin mean? What am I signing up to own?', de: 'Was heißt es, Admin zu sein? Wofür übernehme ich die Verantwortung?' },
    a: {
      en: 'The invitation now spells the role out instead of appending it as a suffix. As admin you decide how booking works for the organization, invite the team, and confirm bookings when your organization keeps the last word. The same role descriptions appear in the role menu in Settings, People.',
      de: 'Die Einladung schreibt die Rolle jetzt aus, statt sie nur als Zusatz anzuhängen. Als Admin entscheidest du, wie das Buchen für die Organisation funktioniert, lädst das Team ein und bestätigst Buchungen, wenn deine Organisation sich das letzte Wort vorbehält. Dieselben Rollenbeschreibungen findest du im Rollenmenü unter Einstellungen, Personen.',
    },
  },
  {
    id: 'A0.3', role: 'admin', stage: 0, status: 'new', surface: 'Invitation email', updated: '2026-08-14',
    q: { en: 'Is this legitimate? Who sent it?', de: 'Ist das echt? Wer hat das geschickt?' },
    a: {
      en: 'The email names the person who invited you alongside the organization. If their display name is missing, their email address is shown instead.',
      de: 'Die E-Mail nennt die Person, die dich eingeladen hat, zusammen mit der Organisation. Fehlt ihr Anzeigename, wird stattdessen ihre E-Mail-Adresse gezeigt.',
    },
  },
  {
    id: 'A0.4', role: 'admin', stage: 0, status: 'new', surface: 'Invitation email', updated: '2026-08-14',
    q: { en: 'How long do I have to accept?', de: 'Wie lange habe ich Zeit anzunehmen?' },
    a: {
      en: 'The expiry date is read from your invitation and stated in the email, not buried in a footer. An expired invitation cannot be resent: ask for it to be revoked and sent again.',
      de: 'Das Ablaufdatum wird aus deiner Einladung gelesen und steht in der E-Mail, nicht versteckt in der Fußzeile. Eine abgelaufene Einladung lässt sich nicht erneut senden: bitte darum, sie zu widerrufen und neu zu verschicken.',
    },
  },
  {
    id: 'A1.1', role: 'admin', stage: 1, status: 'new', surface: 'Invitation email · accept invite', updated: '2026-08-14',
    q: { en: 'Do I create an account, or sign in?', de: 'Erstelle ich ein Konto, oder melde ich mich an?' },
    a: {
      en: 'Both paths work, and the email now tells you which one you are on. If you are new, the link takes you to set a password. If you already have a ShowFlow account, you sign in and land back on the invitation.',
      de: 'Beide Wege funktionieren, und die E-Mail sagt dir jetzt, auf welchem du bist. Bist du neu, führt dich der Link zum Setzen eines Passworts. Hast du schon ein ShowFlow-Konto, meldest du dich an und landest wieder bei der Einladung.',
    },
  },
  {
    id: 'A1.2', role: 'admin', stage: 1, status: 'new', surface: 'Accept invite, success card', updated: '2026-08-14',
    q: { en: 'Which organization am I joining, and as what?', de: 'Welcher Organisation trete ich bei, und als was?' },
    a: {
      en: 'Accepting now ends on a success card that names the organization, your role, and the single next step that role should take. Membership is created at invite time, so the card confirms what happened rather than asking you to confirm it again.',
      de: 'Das Annehmen endet jetzt auf einer Erfolgs-Karte, die die Organisation nennt, deine Rolle, und den einen nächsten Schritt, den diese Rolle gehen sollte. Die Mitgliedschaft entsteht schon beim Einladen, also bestätigt die Karte, was passiert ist, statt dich erneut um eine Bestätigung zu bitten.',
    },
  },
  {
    id: 'A1.3', role: 'admin', stage: 1, status: 'new', surface: 'Accept invite, success card', updated: '2026-08-18',
    q: { en: 'What is my next move after accepting?', de: 'Was ist mein nächster Schritt nach dem Annehmen?' },
    a: {
      en: 'The success card names it. As admin or in {{roleProducer}} it names the Get running board and how far the workspace still is from its first ask, with an Open Get running button. In the {{artist}} role it points you straight to your availability.',
      de: 'Die Erfolgs-Karte nennt ihn. Als Admin oder im {{roleProducer}} nennt sie das Get running Board und wie weit der Arbeitsbereich noch von seiner ersten Anfrage entfernt ist, mit einem Button Get running öffnen. Als {{Artist}} verweist sie dich direkt auf deine Verfügbarkeit.',
    },
  },
  {
    id: 'A2.1', role: 'admin', stage: 2, status: 'ok', surface: 'Get running board', updated: '2026-08-18',
    q: { en: 'Where am I? Is this thing empty, or broken?', de: 'Wo bin ich? Ist das hier leer, oder kaputt?' },
    a: {
      en: 'Neither. The dashboard displays your organization’s real numbers straight away, starting at zero. Get running, in the sidebar under Workspace, is the walk through for the setup that still needs doing, in order.',
      de: 'Weder noch. Das Dashboard zeigt dir sofort die echten Zahlen deiner Organisation, sie fangen einfach bei null an. Get running, in der Sidebar unter Workspace, ist der Rundgang durch das Setup, das noch aussteht, der Reihe nach.',
    },
  },
  {
    id: 'A2.2', role: 'admin', stage: 2, status: 'ok', surface: 'Get running board', updated: '2026-08-18',
    q: { en: 'What do I do first, and how long will it take?', de: 'Was mache ich zuerst, und wie lange dauert es?' },
    a: {
      en: 'Open Get running from the sidebar. It walks you through the setup tasks in order, and its header adds up how long what is left will take, about 3 minutes for each task still blocking your first ask.',
      de: 'Öffne Get running in der Sidebar. Es führt dich der Reihe nach durch die Setup-Aufgaben, und die Kopfzeile rechnet dir zusammen, wie lange der Rest noch dauert, etwa 3 Minuten pro Aufgabe, die noch deine erste Anfrage blockiert.',
    },
  },
  {
    id: 'A2.3', role: 'admin', stage: 2, status: 'ok', surface: 'Get running board', updated: '2026-08-18',
    q: { en: 'What blocks what? Can I explore without breaking things?', de: 'Was blockiert was? Kann ich mich umsehen, ohne etwas kaputtzumachen?' },
    a: {
      en: 'Each task carries a chip: blocks asks, blocks booking, blocks issuing, or holds up filling. Nothing on the Get running board stops you using the rest of the app.',
      de: 'Jede Aufgabe trägt einen Chip: blockiert Anfragen, blockiert Buchungen, blockiert den Versand, oder hält die Vollbesetzung auf. Nichts auf dem Get running Board hält dich davon ab, den Rest der App zu nutzen.',
    },
  },
  {
    id: 'A2.4', role: 'admin', stage: 2, status: 'ok', surface: 'Sidebar · module footers', updated: '2026-08-14',
    q: { en: 'Why can I not see a module?', de: 'Warum sehe ich ein Modul nicht?' },
    a: {
      en: 'Modules your organization has not turned on stay visible in the sidebar as a locked item, with a footer saying who can switch them on. Hiding them would leave you unable to tell they exist.',
      de: 'Module, die deine Organisation nicht aktiviert hat, bleiben in der Sidebar als gesperrter Eintrag sichtbar, mit einer Fußzeile, die sagt, wer sie einschalten kann. Würde man sie verstecken, wüsstest du gar nicht, dass es sie gibt.',
    },
  },
  {
    id: 'A2.5', role: 'admin', stage: 2, status: 'new', surface: 'Get running board', updated: '2026-12-07',
    q: { en: 'Can someone help us set up?', de: 'Kann uns jemand beim Einrichten helfen?' },
    a: {
      en: 'Yes. At the bottom of Get running, the card "Stuck? We\'ll set it up with you" opens an email to us. Book a short setup call, or send us your sheet and we import it for you.',
      de: 'Ja. Ganz unten auf Get running öffnet die Karte "Du hängst fest? Wir richten es mit dir ein" eine E-Mail an uns. Buch einen kurzen Einrichtungs-Call, oder schick uns deine Tabelle und wir importieren sie für dich.',
    },
  },
  {
    id: 'A3.2', role: 'admin', stage: 3, status: 'new', surface: 'Get running board, add your artists task', updated: '2026-08-18',
    q: { en: 'How do my people get in? How do {{artists}} get accounts?', de: 'Wie kommen meine Leute rein? Wie bekommen {{Artists}} ein Konto?' },
    a: {
      en: 'Get running has an Add your {{artists}} task, so you can no longer finish setup with nobody in the workspace. It counts as done once there is at least one active {{artist}}. Asks reach booking email addresses without app accounts, so adding {{artists}} to the roster is the real prerequisite and login invites are optional.',
      de: 'Get running hat eine Aufgabe Deine {{Artists}} hinzufügen, du kannst das Setup also nicht abschließen, wenn niemand im Workspace ist. Sie gilt als erledigt, sobald mindestens ein {{artist}} aktiv ist. Anfragen erreichen Buchungs-E-Mail-Adressen auch ohne App-Konto, das eigentliche Muss ist also, {{artists}} in die Personenliste aufzunehmen, Login-Einladungen sind optional.',
    },
  },
  {
    id: 'A3.1', role: 'admin', stage: 3, status: 'new', surface: 'Get running board · Help center', updated: '2026-08-18',
    q: { en: 'What are {{casts}}, and who gets asked first? What is the mental model?', de: 'Was sind {{Casts}}, und wer wird zuerst gefragt? Was ist das Denkmodell dahinter?' },
    a: {
      en: '{{Casts}} are the groups you book from, and each {{showDate}} asks them in order: the top {{cast}} first, then the next one down if it still needs people. The Rank your {{casts}} and Check who is eligible tasks on Get running assume that model, and each links straight to the Help center, which carries it end to end.',
      de: '{{Casts}} sind die Gruppen, aus denen du buchst, und alle {{showDates}} fragen sie der Reihe nach: zuerst die oberste Gruppe, dann die nächste, wenn noch Leute fehlen. Die Aufgaben Deine {{Casts}} reihen und Prüfen, wer berechtigt ist auf Get running setzen dieses Modell voraus, und beide verlinken direkt auf das Hilfe-Center, das es von Anfang bis Ende erklärt.',
    },
  },
  {
    id: 'A3.3', role: 'admin', stage: 3, status: 'new', surface: 'Get running board, timing task', updated: '2026-08-18',
    q: { en: 'What happens tonight, once I finish setup?', de: 'Was passiert heute Abend, sobald ich das Setup abgeschlossen habe?' },
    a: {
      en: 'The Confirm the offer timing task narrates it from your own flow rather than a generic example: whether asks go out the moment {{showDates}} open up to the next {{cast}}, wait for the evening Daily send, or are switched off entirely.',
      de: 'Die Aufgabe Angebotszeitpunkt bestätigen erzählt es aus deinem eigenen Flow, nicht aus einem allgemeinen Beispiel: ob Anfragen in dem Moment rausgehen, in dem sich {{ShowDates}} für die nächste Gruppe öffnen, auf den abendlichen Täglichen Versand warten, oder ganz ausgeschaltet sind.',
    },
  },
  {
    id: 'A3.4', role: 'admin', stage: 3, status: 'new', surface: 'Editor toolbar, view as', updated: '2026-08-18',
    q: { en: 'Do {{artists}} see what I see? What does their side look like?', de: 'Sehen {{Artists}} dasselbe wie ich? Wie sieht ihre Seite aus?' },
    a: {
      en: 'Use view as in the editor toolbar to look at the app in the {{artist}} role, scoped to what the picker can genuinely display.',
      de: 'Nutz View as in der Editor-Leiste, um die App als {{Artist}} zu sehen, begrenzt auf das, was der Umschalter wirklich zeigen kann.',
    },
  },
  {
    id: 'A3.5', role: 'admin', stage: 3, status: 'ok', surface: 'Settings, booking flow', updated: '2026-08-14',
    q: { en: 'Which booking flow should I pick? What is the difference?', de: 'Welchen Booking-Flow soll ich wählen? Was ist der Unterschied?' },
    a: {
      en: 'Classic, Autopilot, Direct book, or Custom, each with a one line consequence. You can change it later, and every change is recorded next to the editor.',
      de: 'Classic, Autopilot, Direct book oder Custom, jeweils mit einer einzeiligen Konsequenz. Du kannst es später ändern, und jede Änderung wird neben dem Editor protokolliert.',
    },
  },
  {
    id: 'A3.6', role: 'admin', stage: 3, status: 'ok', surface: 'Dates, rehearsal', updated: '2026-08-14',
    q: { en: 'Can I test this without emailing real people?', de: 'Kann ich das testen, ohne echten Leuten E-Mails zu schicken?' },
    a: {
      en: 'Yes. Rehearse the next {{showDate}} tells you exactly who would be asked and when. Nothing is created and no email leaves.',
      de: 'Ja. Rehearse the next date zeigt genau, wer wann gefragt würde. Es wird nichts angelegt, und keine E-Mail geht raus.',
    },
  },
  {
    id: 'A3.7', role: 'admin', stage: 3, status: 'new', surface: 'Settings, Organization', updated: '2026-08-15',
    q: { en: 'What language do the emails and {{hireOrder}} PDFs go out in?', de: 'In welcher Sprache gehen die E-Mails und {{HireOrder}}-PDFs raus?' },
    a: {
      en: 'In your workspace language, set once under Settings then Organization. When it is German, ask, confirmation, and {{hireOrder}} emails, and the {{hireOrder}} PDFs, are sent in German with German dates and money formatting. This is separate from the app language each person picks for themselves in the account menu, which only changes what that one person sees on screen.',
      de: 'In der Sprache deines Arbeitsbereichs, die du einmal unter Einstellungen dann Organisation festlegst. Steht sie auf Deutsch, gehen Anfrage-, Bestätigungs- und {{HireOrder}}-E-Mails sowie die {{HireOrder}}-PDFs auf Deutsch raus, mit deutschem Datums- und Geldformat. Das ist getrennt von der App-Sprache, die jede Person im Kontomenü für sich wählt und die nur ändert, was diese eine Person auf dem Bildschirm sieht.',
    },
  },
  {
    id: 'A3.18', role: 'admin', stage: 3, status: 'new', surface: 'Settings, Organization', updated: '2026-09-15',
    q: { en: 'What does the workspace type change?', de: 'Was ändert der Workspace-Typ?' },
    a: {
      en: 'It sets the words the app uses for your work. Choosing your type under Settings then Organization swaps the wording across the screens, the emails, and the {{hireOrder}} PDFs to match how you operate, and standby stays available whichever you pick. Switching changes only the words, never your data, and you can switch back at any time.',
      de: 'Er legt fest, welche Wörter die App für deine Arbeit verwendet. Wenn du deinen Typ unter Einstellungen dann Organisation wählst, ändert sich die Wortwahl auf den Bildschirmen, in den E-Mails und in den {{HireOrder}}-PDFs passend zu deiner Arbeitsweise, und Standby bleibt so oder so verfügbar. Ein Wechsel ändert nur die Wörter, nie deine Daten, und du kannst jederzeit zurückwechseln.',
    },
  },
  {
    id: 'A3.8', role: 'admin', stage: 3, status: 'new', surface: 'Get running board, Get dates in phase', updated: '2026-08-23',
    q: { en: 'Can I import {{showDates}} from a Google Sheet instead of Airtable?', de: 'Kann ich {{ShowDates}} aus einem Google Sheet importieren statt aus Airtable?' },
    a: {
      en: 'Yes. Pick Google Sheet as your source on Get running, paste the link to a sheet published to the web as CSV, map its columns to ShowFlow fields, then run the import. Rows missing a city, date, or {{production}} are held rather than skipped: link the missing city and run the import again to bring them in.',
      de: 'Ja. Wähle Google Sheet als Quelle bei Get running, füge den Link zu einer im Web als CSV veröffentlichten Tabelle ein, ordne ihre Spalten den Feldern von ShowFlow zu, und starte dann den Import. Zeilen ohne Stadt, Datum oder {{Production}} werden zurückgehalten statt übersprungen: verknüpfe die fehlende Stadt und starte den Import erneut, um sie hereinzuholen.',
    },
  },
  {
    id: 'A3.9', role: 'admin', stage: 3, status: 'new', surface: 'Get running board, Paperwork phase', updated: '2026-08-23',
    q: { en: 'Can I set a different fee for one {{cast}} on one {{production}}?', de: 'Kann ich für einzelne {{casts}} und {{productions}} eine andere Gage festlegen?' },
    a: {
      en: 'Yes, on Get running under Paperwork. Below your default fee there is a list of fees per {{production}} and {{cast}}: add one when the {{cast}} and {{production}} together should differ from your default. It applies once one {{artist}} in that {{cast}} is booked for that {{production}}, and only your own fee set on the booking still wins over it. You need at least one {{cast}} set up first: the step points you at Rank your {{casts}} if you have none yet.',
      de: 'Ja, bei Get running unter Papierkram. Unter deiner Standardgage gibt es eine Liste mit Gagen pro {{Production}} und {{Cast}}: füge eine hinzu, wenn eine Kombination von deiner Standardgage abweichen soll. Sie gilt, sobald ein {{artist}} aus dieser Gruppe dort gebucht wird, nur eine eigene Gage, die du direkt an der Buchung gesetzt hast, hat weiterhin Vorrang. Du brauchst zuerst mindestens eine Gruppe: der Schritt verweist dich auf Deine {{Casts}} reihen, falls du noch keine hast.',
    },
  },
  {
    id: 'A3.10', role: 'admin', stage: 3, status: 'new', surface: 'New production, casting breakdown', updated: '2026-08-24',
    q: { en: 'How do I require {{skills}} that do not exist yet?', de: 'Wie fordere ich {{skills}}, die es noch nicht gibt?' },
    a: {
      en: 'Create them where you need them. On the parts breakdown of each {{production}}, every part has a row of {{skill}} chips: the ones you already have, plus a New {{skill}} chip. Type the name, confirm, and it is created and marked required on that part in one go. You no longer have to add it to one {{artist}} first. The same chips appear on the Get running {{skills}} step, where you set which of your {{artists}} hold it.',
      de: 'Lege sie dort an, wo du sie brauchst. In der Aufteilung der Positionen deiner {{productions}} hat jede Position eine Reihe Chips für {{skills}}: die, die du schon hast, plus einen Chip für neue {{skills}}. Tippe den Namen ein, bestätige, und sie werden angelegt und für diese Position direkt als erforderlich markiert. Du musst sie nicht mehr zuerst einem {{artist}} geben. Dieselben Chips findest du im Get running Schritt für {{Skills}}, wo du festlegst, welche deiner {{artists}} sie haben.',
    },
  },
  {
    id: 'A3.11', role: 'admin', stage: 3, status: 'new', surface: 'Get running board, Set a city on every date', updated: '2026-08-24',
    q: { en: 'One {{showDate}} has no city. Where do I fix that?', de: '{{ShowDates}} ohne Stadt. Wo ändere ich das?' },
    a: {
      en: 'On the Get running step Set a city on every {{showDate}}. It lists every upcoming {{showDate}} that is still missing one and gives each a city picker, so you can clear them all in one place. The engine only offers {{showDates}} once it knows the city, which is why the step holds up your first ask until the list is empty. If the city you need is not in the list yet, add it on the {{production}} form or in Settings, then {{Casts}} and coverage.',
      de: 'Im Get running Schritt für die Stadt je {{ShowDate}}. Er listet alle kommenden {{ShowDates}} auf, denen noch eine fehlt, und bietet dort direkt eine Stadtauswahl, du kannst sie also an einer Stelle alle erledigen. Die Engine bietet {{ShowDates}} erst an, wenn sie die Stadt kennt, deshalb hält der Schritt deine erste Anfrage auf, bis die Liste leer ist. Fehlt die Stadt noch, lege sie im Formular für {{Productions}} an oder in den Einstellungen unter {{Casts}} und Abdeckung.',
    },
  },
  {
    id: 'A3.12', role: 'admin', stage: 3, status: 'new', surface: 'Get running board', updated: '2026-08-24',
    q: { en: 'Why did a finished setup step go back to not done?', de: 'Warum ist ein erledigter Setup-Schritt wieder offen?' },
    a: {
      en: 'Because it now has something real to check. A step counts as done only when the work it names is actually there, never just because nothing contradicts it yet. Set a city on every {{showDate}}, for example, is not done while you have no {{showDates}}: it turns green once every {{showDate}} you have has one. That is also why a brand new workspace starts at zero rather than part way along, and why adding your first {{showDate}} can move a step back: it gave the step its first thing to look at.',
      de: 'Weil er jetzt etwas Echtes zu prüfen hat. Ein Schritt gilt erst als erledigt, wenn die Arbeit, die er nennt, wirklich da ist, nie schon deshalb, weil ihm noch nichts widerspricht. Der Schritt für die Stadt je {{ShowDate}} ist zum Beispiel nicht erledigt, solange du keine {{ShowDates}} hast: er wird grün, sobald alle {{ShowDates}}, die du hast, eine haben. Deshalb startet ein neuer Arbeitsbereich auch bei null statt mittendrin, und deshalb können deine ersten {{ShowDates}} einen Schritt zurücksetzen: sie haben ihm das erste gegeben, worauf er schauen kann.',
    },
  },
  {
    id: 'A3.13', role: 'admin', stage: 3, status: 'new', surface: 'Get running board, Map your fields step', updated: '2026-08-24',
    q: { en: 'Which Airtable columns do I have to map, and what happens if I skip one?', de: 'Welche Airtable-Spalten muss ich zuordnen, und was passiert, wenn ich eine auslasse?' },
    a: {
      en: 'The required ones must all be mapped before the sync will run, and the step tells you how many are still missing as a count at the top right. Optional ones, like a third session or the cancellation columns, can wait. One thing the mapping does not cover is the parts breakdown: which parts each {{production}} needs and how many people per part is set on the Review your {{productions}} step, not here. You can change any mapping later in Settings, Sources.',
      de: 'Die Pflichtfelder müssen alle zugeordnet sein, bevor der Abgleich läuft, und der Schritt zeigt dir oben rechts als Zähler, wie viele noch fehlen. Optionale wie eine dritte Session oder die Spalten für Absagen können warten. Was die Zuordnung nicht abdeckt, ist die Aufteilung der Positionen: welche Positionen deine {{productions}} brauchen und wie viele Personen pro Position, setzt du im Schritt Deine {{Productions}} prüfen, nicht hier. Jede Zuordnung kannst du später in Einstellungen, Quellen ändern.',
    },
  },
  {
    id: 'A3.14', role: 'admin', stage: 3, status: 'new', surface: 'Get running board, Set your letterhead step', updated: '2026-08-24',
    q: { en: 'What goes on the letterhead, and where does it appear?', de: 'Was steht im Briefkopf, und wo taucht er auf?' },
    a: {
      en: 'Your legal name, your address and an optional registration line. Only the legal name is required. It prints at the top of every {{hireOrder}} you issue, with no exceptions, which is why a missing letterhead blocks issuing. Change it any time in Settings, {{HireOrders}}: the change applies to {{hireOrders}} you issue from then on, and {{hireOrders}} already issued keep the letterhead they went out with.',
      de: 'Dein rechtlicher Name, deine Adresse und optional eine Registerzeile. Pflicht ist nur der rechtliche Name. Er steht oben auf jedem {{hireOrder}}, den du ausstellst, ohne Ausnahme, deshalb blockiert ein fehlender Briefkopf das Ausstellen. Du kannst ihn jederzeit in Einstellungen, {{HireOrders}} ändern: die Änderung gilt für alles, was du ab dann ausstellst, und bereits ausgestellte {{hireOrders}} behalten den Briefkopf, mit dem sie rausgegangen sind.',
    },
  },
  {
    id: 'A3.15', role: 'admin', stage: 3, status: 'new', surface: 'Get running board, Write your terms step', updated: '2026-08-24',
    q: { en: 'Where do the {{hireOrder}} terms come from, and can I write my own?', de: 'Woher kommen die Bedingungen für {{hireOrders}}, und kann ich eigene schreiben?' },
    a: {
      en: 'ShowFlow ships no clauses of its own, so nothing goes out that you did not put there. The step offers a couple of starting points, a standard engagement set and a shorter guest set, and adding one gives your organization its own editable copy rather than a link to ours. Reword it, delete clauses, or keep more than one variant for different kinds of engagement. Terms live in Settings, {{HireOrders}} once setup is done, and no {{hireOrder}} can be issued until at least one set exists.',
      de: 'ShowFlow liefert keine eigenen Klauseln, es geht also nichts raus, was du nicht selbst hinterlegt hast. Der Schritt bietet dir ein paar Startpunkte an, ein Standardset für Engagements und ein kürzeres für Gäste, und beim Hinzufügen bekommt deine Organisation eine eigene, bearbeitbare Kopie, keine Verknüpfung zu unserer. Formuliere um, lösche Klauseln, oder behalte mehrere Varianten für verschiedene Arten von Engagement. Die Bedingungen findest du nach dem Setup in Einstellungen, {{HireOrders}}, und ohne mindestens ein Set lässt sich kein {{hireOrder}} ausstellen.',
    },
  },
  {
    id: 'A3.16', role: 'admin', stage: 3, status: 'new', surface: 'Get running board, Style your contract document step', updated: '2026-08-24',
    q: { en: 'How are {{hireOrder}} numbers built, and can I change the layout?', de: 'Wie werden Nummern für {{hireOrders}} gebildet, und kann ich das Layout ändern?' },
    a: {
      en: 'A number is a prefix plus a pattern you write from a small set of tokens: the year, the month, the day, a running sequence, and the {{cast}}. The step previews the next number as you type, so you can see the shape before you save it. The layout of the document itself is separate, and the step links straight to the template editor where you can style it and preview the result. Styling applies to every {{hireOrder}} you issue from then on. {{HireOrders}} already issued keep the styling they were issued with.',
      de: 'Eine Nummer besteht aus einem Präfix und einem Muster, das du aus wenigen Bausteinen zusammensetzt: Jahr, Monat, Tag, laufende Nummer und {{Cast}}. Der Schritt zeigt dir die nächste Nummer als Vorschau, während du tippst, du siehst die Form also, bevor du speicherst. Das Layout des Dokuments ist davon getrennt, und der Schritt verlinkt direkt in den Vorlagen-Editor, wo du es gestalten und das Ergebnis ansehen kannst. Die Gestaltung gilt für jeden {{hireOrder}}, den du ab dann ausstellst. Bereits ausgestellte {{hireOrders}} behalten ihre.',
    },
  },
  {
    id: 'A3.17', role: 'admin', stage: 3, status: 'new', surface: 'Get running board, Choose how contracts get signed step', updated: '2026-08-24',
    q: { en: 'Does the {{artist}} sign in the app, or somewhere else?', de: 'Unterschreiben {{Artists}} in der App, oder woanders?' },
    a: {
      en: 'Whichever you choose. If the {{artist}} signs in ShowFlow, they open the issued {{hireOrder}} in the app and sign there, and the signature is stored with the {{hireOrder}} along with the time and the IP address it came from. If signing happens outside ShowFlow, on paper or through your own e-signature tool, {{roleProducer}} marks the {{hireOrder}} countersigned once it is done. Either way you can issue {{hireOrders}}, and you can change the choice at any time. It applies from then on, not retroactively.',
      de: 'Wie du möchtest. Unterschreiben {{Artists}} in ShowFlow, öffnen sie den ausgestellten {{hireOrder}} in der App und unterschreiben dort, und die Unterschrift wird zusammen mit Zeitpunkt und IP-Adresse beim {{hireOrder}} gespeichert. Läuft das Unterschreiben außerhalb von ShowFlow, auf Papier oder über euer eigenes Signaturtool, markiert das {{roleProducer}} den {{hireOrder}} als gegengezeichnet, sobald es erledigt ist. Ausstellen kannst du so oder so, und du kannst die Wahl jederzeit ändern. Sie gilt ab dann, nicht rückwirkend.',
    },
  },
  {
    id: 'A3.19', role: 'admin', stage: 3, status: 'new', surface: 'Get running board, Quick start', updated: '2026-12-02',
    q: { en: 'How do I send my first ask as fast as possible?', de: 'Wie schicke ich meine erste Anfrage so schnell wie möglich?' },
    a: {
      en: 'Open Get running. A new workspace starts with the Quick start card on top: a short list of the few steps that must happen before the first ask can go out, about 5 minutes in all. Everything else on the board waits under Everything else until your first {{showDate}} has been asked. The last step names who will be asked and what happens next, and one button sends the ask. Once it is sent, answers appear on Today.',
      de: 'Öffne Get running. Ein neuer Arbeitsbereich beginnt mit der Karte Schnellstart ganz oben: eine kurze Liste der wenigen Schritte, die nötig sind, bevor die erste Anfrage rausgehen kann, insgesamt etwa 5 Minuten. Alles andere auf dem Board wartet unter Alles andere, bis für dein erstes {{showDate}} gefragt wurde. Der letzte Schritt zeigt, wer gefragt wird und was danach passiert, und ein Button schickt die Anfrage ab. Danach erscheinen die Antworten auf Heute.',
    },
  },
  {
    id: 'A3.20', role: 'admin', stage: 3, status: 'new', surface: 'Get running board, Quick start · Settings, Casts and coverage', updated: '2026-12-02',
    q: { en: 'What is the {{cast}} called "Everyone", and how do I stop it filling itself?', de: 'Was ist „Alle“, und wie verhindere ich, dass es sich selbst füllt?' },
    a: {
      en: 'If your workspace type is Staffing agency and you have no {{casts}} yet, ShowFlow creates one {{cast}} called "Everyone" as soon as your first active {{artist}} is added. Every active {{artist}} joins it, also later, and every city ranks it first, so each {{showDate}} is offered to all of them at once. It only ever adds: your own rankings and members are never changed or removed. To set up your own {{casts}}, create one in Settings under {{Casts}} and coverage and rank it above "Everyone". "Everyone" then stays as the fallback. To stop the automation, open the menu on "Everyone" and choose Stop adding new people automatically. People already in it and your rankings stay, and you manage it by hand from then on. It also stops by itself if your workspace type changes from Staffing agency to another type.',
      de: 'Ist dein Workspace-Typ Personalagentur und gibt es noch keine {{casts}}, legt ShowFlow „Alle“ an, sobald die ersten aktiven {{artists}} dazukommen. Alle aktiven {{artists}} kommen dort hinein, auch später, und jede Stadt reiht „Alle“ an erster Stelle, daher geht jede Anfrage an alle gleichzeitig. Es wird nur ergänzt: Deine eigenen Reihungen und Mitglieder werden nie verändert oder entfernt. Für eigene {{casts}} legst du in den Einstellungen unter {{Casts}} und Abdeckung neue an und setzt sie vor „Alle“. „Alle“ bleibt dann die Reserve. Um die Automatik zu stoppen, öffne das Menü bei „Alle“ und wähle Neue Leute nicht mehr automatisch hinzufügen. Wer schon drin ist und deine Reihungen bleiben, und du pflegst „Alle“ ab dann von Hand. Die Automatik stoppt auch von selbst, wenn du den Workspace-Typ von Personalagentur auf einen anderen änderst.',
    },
  },
  {
    id: 'A3.21', role: 'admin', stage: 3, status: 'new', surface: 'Get running board, Quick start · main cast step', updated: '2026-12-02',
    q: { en: 'What is the main {{cast}} in the Quick start of a {{production}} workspace?', de: 'Was ist die Hauptgruppe im Schnellstart eines Arbeitsbereichs für Produktionen?' },
    a: {
      en: 'It is the {{cast}} that is asked first. In the Quick start you name it and pick which {{artists}} belong to it, and ShowFlow ranks it first in every city that does not have a first choice yet. Cities where you already ranked a {{cast}} stay exactly as they are. When a {{showDate}} opens, its parts are offered to your main {{cast}} first, and you can ask the next {{cast}} if it does not fill. You can add more {{casts}} and rank them per city any time in Settings under {{Casts}} and coverage.',
      de: 'Es ist die Gruppe, die zuerst gefragt wird. Im Schnellstart gibst du ihr einen Namen und wählst, welche {{artists}} dazugehören, und ShowFlow reiht sie in jeder Stadt an erste Stelle, die noch keine erste Wahl hat. Städte, in denen du schon selbst eine Reihenfolge festgelegt hast, bleiben genau, wie sie sind. Öffnen sich Positionen, gehen sie zuerst an deine Hauptgruppe, und du kannst die nächste Gruppe fragen, falls es nicht voll wird. Weitere {{casts}} kannst du jederzeit in den Einstellungen unter {{Casts}} und Abdeckung anlegen und pro Stadt reihen.',
    },
  },
  {
    id: 'A3.22', role: 'admin', stage: 3, status: 'new', surface: 'Get running board · sample card', updated: '2026-12-04',
    q: { en: 'What is the sample workspace?', de: 'Was ist der Beispiel-Workspace?' },
    a: {
      en: 'It is a finished example of a workspace like yours, with {{artists}}, {{showDates}}, offers and answers already in it. Open Get running and choose Open the sample on the Sample card. A bar on top tells you that you are in the sample, and a switch lets you look around as an admin or as one of the {{artists}}. It is read only for everyone: if you try to change something, you see one short note that changes are off, and nothing is saved. Nothing in it is sent to anyone, and nothing in it touches your own workspace. The sample matches your workspace type, and it refreshes every night, so it always has dates ahead. Choose Back to my workspace in the bar to leave.',
      de: 'Es ist ein fertiges Beispiel für einen Workspace wie deinen, mit {{artists}}, {{showDates}}, Anfragen und Antworten, die schon drin sind. Öffne Loslegen und wähle auf der Karte Beispiel die Option Beispiel öffnen. Eine Leiste oben zeigt dir, dass du im Beispiel bist, und ein Schalter lässt dich als Admin oder aus der Sicht der {{artists}} umsehen. Für alle gilt: nur ansehen. Wenn du etwas ändern willst, siehst du einen kurzen Hinweis, dass Änderungen aus sind, und nichts wird gespeichert. Aus dem Beispiel geht nichts an irgendwen raus, und es berührt deinen eigenen Workspace nicht. Das Beispiel passt zu deinem Workspace-Typ und wird jede Nacht aufgefrischt, es hat also immer Termine in der Zukunft. Wähle in der Leiste Zurück zu meinem Workspace, um es zu verlassen.',
    },
  },
  {
    id: 'A3.23', role: 'admin', stage: 3, status: 'new', surface: 'Get running board · Bring your season in card', updated: '2026-12-06',
    q: { en: 'How do I bring my season in from a sheet or Airtable?', de: 'Wie hole ich meine Saison aus einer Tabelle oder aus Airtable rein?' },
    a: {
      en: 'In a workspace with no {{showDates}} yet, the first card on Get running is "Bring your season in". Choose "Use a sheet" and paste the link to a Google Sheet published to the web as CSV, or choose "Connect Airtable" and connect your base. Check that the columns are matched, then you see a preview of the {{shows}}, {{showDates}}, cities and venues we will create, and every row we will skip with the reason. Nothing is saved until you choose "Create my season". You can also add the link to a list of {{artists}}, and they come in with the season. Nobody is contacted: {{artists}} only hear from you when you ask them to play a {{showDate}}. No sheet? Choose "Set it up by hand" and the card closes.',
      de: 'In einem Workspace ohne {{showDates}} ist bei Loslegen die Karte „Hol deine Saison rein“ die erste. Wähle „Tabelle nutzen“ und füge den Link zu einem im Web als CSV veröffentlichten Google Sheet ein, oder wähle „Airtable verbinden“ und verbinde deine Base. Prüf, ob die Spalten richtig zugeordnet sind. Dann siehst du eine Vorschau der {{shows}}, {{showDates}}, Städte und Spielstätten, die wir anlegen, und jede Zeile, die wir überspringen, mit dem Grund. Nichts wird gespeichert, bevor du „Saison anlegen“ wählst. Du kannst auch den Link zu einer Liste deiner {{artists}} hinzufügen, dann kommen sie mit der Saison rein. Niemand wird kontaktiert: {{artists}} hören erst von dir, wenn du sie selbst anfragst. Keine Tabelle? Wähle „Richte es von Hand ein“, dann schließt sich die Karte.',
    },
  },
  {
    id: 'A4.1', role: 'admin', stage: 4, status: 'new', surface: 'Notifications', updated: '2026-08-14',
    q: { en: 'Why does clicking a notification do nothing?', de: 'Warum passiert nichts, wenn ich auf eine Benachrichtigung klicke?' },
    a: {
      en: 'It does something now. Notifications open the {{showDate}}, {{hireOrder}}, or page they are about, as long as your role and your organization’s modules can actually reach it.',
      de: 'Jetzt passiert etwas. Benachrichtigungen öffnen, worum es geht: {{ShowDate}}, {{HireOrder}} oder Seite, solange deine Rolle und die Module deiner Organisation da wirklich hinkommen.',
    },
  },
  {
    id: 'A4.2', role: 'admin', stage: 4, status: 'new', surface: 'Sync-held email · Settings, Sources', updated: '2026-08-23',
    q: { en: 'Did the Airtable sync work? Why are {{showDates}} missing?', de: 'Hat der Airtable-Sync funktioniert? Warum fehlen {{ShowDates}}?' },
    a: {
      en: 'A held sync now emails you as well as posting in app, once per affected set rather than once per record, and points at Settings, Sources. There the Overview tab lists every held record under "Needs your attention", grouped by cause with a one click fix, and the Activity tab carries the full run history. Held records are never dropped: fix the cause and they import on the next run.',
      de: 'Ein zurückgehaltener Sync schickt dir jetzt zusätzlich zur In-App-Meldung eine E-Mail, einmal pro betroffenem Set statt einmal pro Datensatz, und verweist auf Einstellungen, Quellen. Dort listet der Tab Überblick jeden zurückgehaltenen Datensatz unter "Braucht deine Aufmerksamkeit", nach Ursache gruppiert und mit einer Korrektur per Klick, und der Tab Aktivität zeigt die vollständige Lauf-Historie. Zurückgehaltene Datensätze gehen nie verloren: Behebe die Ursache, dann kommen sie beim nächsten Lauf rein.',
    },
  },
  {
    id: 'A4.3', role: 'admin', stage: 4, status: 'new', surface: 'Settings, People', updated: '2026-08-18',
    q: { en: 'How do I change someone’s role or remove them, and what happens to their data?', de: 'Wie ändere ich die Rolle von jemandem oder entferne die Person, und was passiert mit ihren Daten?' },
    a: {
      en: 'Settings, People handles the mechanics (the old Admin page now redirects there). The remove dialog narrates the consequences before you confirm, and the role menu carries a description of what each role can do.',
      de: 'Einstellungen, Personen übernimmt den Ablauf (die alte Admin Seite leitet jetzt dorthin weiter). Der Entfernen-Dialog erklärt die Folgen, bevor du bestätigst, und das Rollenmenü trägt eine Beschreibung, was jede Rolle darf.',
    },
  },
  {
    id: 'A4.4', role: 'admin', stage: 4, status: 'new', surface: 'Show date edit', updated: '2026-08-14',
    q: { en: 'Who gets notified when I change a schedule?', de: 'Wer wird benachrichtigt, wenn ich einen Zeitplan ändere?' },
    a: {
      en: 'The edit surface now says who hears about the change and when, read from your organization’s Daily send settings. If the Daily send is off it says so rather than promising an email that never goes out.',
      de: 'Die Bearbeitungsansicht sagt jetzt, wer von der Änderung erfährt und wann, gelesen aus den Einstellungen für den Täglichen Versand deiner Organisation. Ist der Tägliche Versand aus, sagt sie das, statt eine E-Mail zu versprechen, die nie rausgeht.',
    },
  },
  {
    id: 'A4.5', role: 'admin', stage: 4, status: 'ok', surface: 'Settings, How this org works · Help center', updated: '2026-08-18',
    q: { en: 'What runs automatically, and what still needs a person?', de: 'Was läuft automatisch, und was braucht noch einen Menschen?' },
    a: {
      en: 'Settings, How this org works is a read-only list of the rules currently in effect (booking flow, offer timing, {{cast}} coverage, paperwork), each one showing who set it and when. It is there from day one, and once your Get running board is complete, its own How this org works button lands you on the same page. The Help center explains how those rules play out.',
      de: 'Einstellungen, Wie diese Organisation funktioniert ist eine schreibgeschützte Liste der Regeln, die gerade gelten (Booking Flow, Angebotszeitpunkt, Abdeckung der {{casts}}, Papierkram), jede mit Angabe, wer sie wann festgelegt hat. Das gibt es von Anfang an, und sobald dein Get running Board fertig ist, führt dessen eigener Wie diese Organisation funktioniert Button auf dieselbe Seite. Das Hilfe-Center erklärt, wie sich diese Regeln auswirken.',
    },
  },
  {
    id: 'A4.6', role: 'admin', stage: 4, status: 'ok', surface: 'Dashboard queue', updated: '2026-08-14',
    q: { en: 'What is waiting on me today?', de: 'Was wartet heute auf mich?' },
    a: {
      en: 'The dashboard queue leads with it, including how many {{artists}} are waiting on a confirm from you.',
      de: 'Die Dashboard-Queue führt genau damit, samt der Zahl der {{artists}}, die auf eine Bestätigung von dir warten.',
    },
  },
  {
    id: 'A5.1', role: 'admin', stage: 5, status: 'ok', surface: 'Suspended workspace screen', updated: '2026-08-14',
    q: { en: 'Why is my organization suspended, and who do I contact?', de: 'Warum ist meine Organisation gesperrt, und an wen wende ich mich?' },
    a: {
      en: 'The screen confirms your data is safe and tells you to contact your platform administrator. The contact line is built and ready, but no support address is configured yet, so the live screen still has no address. It is a platform-level value, so once it is set it switches on everywhere.',
      de: 'Der Screen bestätigt, dass deine Daten sicher sind, und sagt dir, du sollst deinen Plattform-Administrator kontaktieren. Die Kontaktzeile ist gebaut und bereit, aber es ist noch keine Support-Adresse hinterlegt, daher zeigt der Live-Screen weiter keine Adresse. Es ist ein Wert auf Plattform-Ebene, sobald er gesetzt ist, schaltet er sich überall frei.',
    },
  },
  {
    id: 'A5.2', role: 'admin', stage: 5, status: 'ok', surface: 'Profile · platform console', updated: '2026-08-14',
    q: { en: 'Can I export everything, or delete the organization?', de: 'Kann ich alles exportieren, oder die Organisation löschen?' },
    a: {
      en: 'You can export your own data from your profile at any time. Deleting a whole organization and exporting it wholesale are platform actions, on purpose, not self-serve buttons.',
      de: 'Du kannst deine eigenen Daten jederzeit aus deinem Profil exportieren. Eine ganze Organisation zu löschen oder komplett zu exportieren sind bewusst Plattform-Aktionen, keine Self-Service-Buttons.',
    },
  },
  {
    id: 'A5.3', role: 'admin', stage: 5, status: 'new', surface: 'Page guide', updated: '2026-08-14',
    q: { en: 'What is the four-step panel at the top of a page, and can I hide it?', de: 'Was ist das Panel mit vier Schritten oben auf einer Seite, und kann ich es ausblenden?' },
    a: {
      en: 'It is the page guide: a short, role-aware explainer of what that page\'s module does and which step is yours. Hide dismisses it for that page in this browser and leaves a slim bar you can Resume from.',
      de: 'Das ist der Seitenüberblick: ein kurzer, rollenbezogener Erklärer, was das Modul dieser Seite macht und welcher Schritt deiner ist. Mit Ausblenden verschwindet er für diese Seite in diesem Browser, und es bleibt eine schmale Leiste, über die du ihn wieder einblenden kannst.',
    },
  },

  // ---------- PRODUCTION TEAM ----------
  {
    id: 'P0.1', role: 'producer', stage: 0, status: 'ok', surface: 'Invitation email', updated: '2026-08-14',
    q: { en: 'What is ShowFlow, and what is my part in it?', de: 'Was ist ShowFlow, und was ist meine Rolle darin?' },
    a: {
      en: 'Your invitation says it plainly: your role is {{roleProducer}}. You plan {{productions}} and {{showDates}}, and book {{artists}} into them.',
      de: 'Deine Einladung sagt es klar: deine Rolle ist {{roleProducer}}. Du planst {{Productions}} und {{ShowDates}} und buchst {{artists}} dafür.',
    },
  },
  {
    id: 'P0.2', role: 'producer', stage: 0, status: 'new', surface: 'Get running board · Help center', updated: '2026-08-18',
    q: { en: 'What is the difference between me and an admin?', de: 'Was ist der Unterschied zwischen mir und einem Admin?' },
    a: {
      en: 'Broadly: you run the work, an admin sets the rules. The {{roleProducer}} note at the bottom of Get running carries a short line on what {{roleProducer}} covers, with a link to what each role can do in the Help center.',
      de: 'Grob gesagt: du machst die Arbeit, ein Admin setzt die Regeln. Die Notiz für das {{roleProducer}} unten auf Get running trägt eine kurze Zeile dazu, was das {{roleProducer}} abdeckt, mit einem Link darauf, was jede Rolle darf, im Hilfe-Center.',
    },
  },
  {
    id: 'P2.1', role: 'producer', stage: 2, status: 'ok', surface: 'Get running board', updated: '2026-08-18',
    q: { en: 'Is this organization ready, or still being built?', de: 'Ist diese Organisation startklar, oder noch im Aufbau?' },
    a: {
      en: 'Get running, in the sidebar under Workspace, says which. While setup is still open its header lists what is yours to do and what waits on an admin. Once nothing is left, it says the workspace is running.',
      de: 'Get running in der Sidebar unter Workspace sagt dir, was zutrifft. Solange das Setup offen ist, listet die Kopfzeile, was deine Aufgabe ist und was auf einen Admin wartet. Ist nichts mehr offen, sagt es, dass der Workspace läuft.',
    },
  },
  {
    id: 'P2.2', role: 'producer', stage: 2, status: 'ok', surface: 'Get running board', updated: '2026-08-18',
    q: { en: 'Why is everything empty? Is it me, or the organization?', de: 'Warum ist alles leer? Liegt es an mir, oder an der Organisation?' },
    a: {
      en: 'It is the organization. Get running says so directly at the top: it is there so you know why {{ShowDates}} looks empty, not so you can fix all of it.',
      de: 'Es liegt an der Organisation. Get running sagt das oben direkt: es ist da, damit du weißt, warum {{ShowDates}} leer aussieht, nicht damit du alles davon lösen kannst.',
    },
  },
  {
    id: 'P2.3', role: 'producer', stage: 2, status: 'new', surface: 'Get running board', updated: '2026-08-18',
    q: { en: 'Who exactly do I ask to finish setup?', de: 'Wen genau frage ich, um das Setup abzuschließen?' },
    a: {
      en: 'Get running names your first admin, for example waits on Nadia, on every task and chip that is not yours to do. Only members of your own organization, and only the one name on record. With nobody named yet it falls back to the generic waits on an admin.',
      de: 'Get running nennt deinen ersten Admin, zum Beispiel wartet auf Nadia, bei jeder Aufgabe und jedem Chip, der nicht deine ist. Nur Mitglieder deiner eigenen Organisation, und nur der eine hinterlegte Name. Ist noch keiner hinterlegt, greift es auf die allgemeine Zeile wartet auf einen Admin zurück.',
    },
  },
  {
    id: 'P2.4', role: 'producer', stage: 2, status: 'ok', surface: 'Get running board', updated: '2026-08-18',
    q: { en: 'What can I do while I wait?', de: 'Was kann ich tun, während ich warte?' },
    a: {
      en: 'Plan {{showDates}} now, ask later. Nothing stops you adding {{showDates}} and sessions before the booking rules exist, and Get running never blocks you from doing that either.',
      de: '{{ShowDates}} jetzt planen, später anfragen. Nichts hält dich davon ab, {{ShowDates}} und Sessions anzulegen, bevor die Buchungsregeln existieren, und auch Get running hält dich nicht davon ab.',
    },
  },
  {
    id: 'P3.1', role: 'producer', stage: 3, status: 'new', surface: 'New show date dialog', updated: '2026-08-14',
    q: { en: 'Where do {{showDates}} come from? Can I add one by hand?', de: 'Woher kommen die {{showDates}}? Kann ich sie von Hand anlegen?' },
    a: {
      en: 'Both. {{ShowDates}} sync in from Airtable and you can create one manually. The create dialog now says so, and holds true whether or not Airtable is configured for your organization.',
      de: 'Beides. {{ShowDates}} kommen per Sync aus Airtable, und du kannst sie auch manuell anlegen. Der Anlegen-Dialog sagt das jetzt, und zwar egal, ob Airtable für deine Organisation eingerichtet ist oder nicht.',
    },
  },
  {
    id: 'P3.2', role: 'producer', stage: 3, status: 'new', surface: 'Show date cockpit, cast list', updated: '2026-08-14',
    q: { en: 'What does confirming actually do? Is it final?', de: 'Was macht das Bestätigen eigentlich? Ist es endgültig?' },
    a: {
      en: 'A line under the confirm control now says what the {{artist}} gets and when, read from your organization’s flow, and it only promises an email if your organization actually sends one. The confirmation toast names the {{artist}} you confirmed.',
      de: 'Eine Zeile unter dem Bestätigen-Button sagt jetzt, was {{Artists}} bekommen und wann, gelesen aus dem Flow deiner Organisation, und verspricht nur dann eine E-Mail, wenn deine Organisation auch wirklich eine schickt. Der Bestätigungs-Toast nennt die Person, die du bestätigt hast.',
    },
  },
  {
    id: 'P3.3', role: 'producer', stage: 3, status: 'new', surface: 'Show date cockpit · bookings list', updated: '2026-08-14',
    q: { en: 'What does "Said yes, waiting on you" mean? Why can I not just book someone?', de: 'Was heißt "Hat zugesagt, wartet auf dich"? Warum kann ich jemanden nicht einfach buchen?' },
    a: {
      en: 'It means the {{artist}} said yes and the spot is claimed, waiting on your last word. That status only exists for organizations that keep the last word: where an organization does not, a yes books the {{artist}} straight away instead, and this status never appears. The Accepted and Said yes, waiting on you badges carry that explanation on hover, on the surface where the status appears.',
      de: 'Es heißt, die Zusage ist da und die Position ist belegt, wartet aber auf dein letztes Wort. Diesen Status gibt es nur bei Organisationen, die sich das letzte Wort vorbehalten: behält eine Organisation es sich nicht vor, bucht ein Ja sofort, und dieser Status taucht nie auf. Die Badges Angenommen und Hat zugesagt, wartet auf dich tragen diese Erklärung beim Hovern, genau dort, wo der Status erscheint.',
    },
  },
  {
    id: 'P3.4', role: 'producer', stage: 3, status: 'new', surface: 'Show date cockpit, tier picker', updated: '2026-08-14',
    q: { en: 'What is "who this {{showDate}} asks", and when do I open it up further?', de: 'Was bedeutet "wer hier gefragt wird", und wann öffne ich es für mehr Leute?' },
    a: {
      en: 'Each {{showDate}} asks {{casts}} in order: one group first, then the next if it still needs people. Opening it up further widens who gets asked to the next group down. The picker for this now carries that note plus a link to how {{casts}} and this order work.',
      de: 'Alle {{ShowDates}} fragen {{casts}} der Reihe nach: zuerst eine Gruppe, dann die nächste, wenn noch Leute fehlen. Öffnest du es für mehr Leute, weitet sich der Kreis der Gefragten auf die nächste Gruppe aus. Der Auswähler dafür trägt jetzt diese Notiz plus einen Link dazu, wie {{casts}} und diese Reihenfolge funktionieren.',
    },
  },
  {
    id: 'P3.5', role: 'producer', stage: 3, status: 'new', surface: 'Show date cockpit, book list', updated: '2026-08-14',
    q: { en: 'What if I need one {{artist}} outside who can be asked?', de: 'Was, wenn ich jemanden brauche, der außerhalb von "wer gefragt werden kann" liegt?' },
    a: {
      en: 'Book them directly from the who can be asked list. When {{showDates}} carry no {{cast}} limits at all, a line above the list now says the list is unrestricted, instead of leaving you to infer it.',
      de: 'Buch sie direkt aus der Liste wer gefragt werden kann. Tragen {{ShowDates}} gar keine Grenzen für {{casts}}, sagt eine Zeile über der Liste jetzt, dass die Liste unbeschränkt ist, statt es dich raten zu lassen.',
    },
  },
  {
    id: 'P3.7', role: 'producer', stage: 3, status: 'new', surface: 'Show date cockpit, rail', updated: '2026-12-20',
    q: { en: 'How do I change who can be asked for one {{showDate}}?', de: '{{ShowDate}}: Wie ändere ich, wer angefragt werden kann?' },
    a: {
      en: 'Open the {{showDate}} and click the chips under Who can be asked in the left column. A small window opens with the city, the extra {{casts}} for this {{showDate}} and the required {{skills}}. {{Casts}} that come from the city are ticked and say so. Press Done when you are finished. The set up button in the ask rounds and the menu at the top open the same window.',
      de: 'Öffne die Detailansicht und klick in der linken Spalte auf die Chips unter Wer angefragt werden kann. Es öffnet sich ein kleines Fenster mit der Stadt, den zusätzlichen {{casts}}, die nur hier gelten, und den nötigen {{skills}}. {{Casts}}, die über die Stadt kommen, sind angehakt und entsprechend markiert. Drück Fertig, wenn du fertig bist. Der Knopf zum Einrichten in den Anfragerunden und das Menü oben öffnen dasselbe Fenster.',
    },
  },
  {
    id: 'P3.6', role: 'producer', stage: 3, status: 'new', surface: 'Show date cockpit', updated: '2026-08-14',
    q: { en: 'When do {{artists}} hear about what I just did?', de: 'Wann erfahren {{Artists}} von dem, was ich gerade gemacht habe?' },
    a: {
      en: 'At the point of action, on the two actions that never said: confirming and cancelling both now name who hears and when. Opening the {{showDate}} up to the next {{cast}} already narrated its own delivery.',
      de: 'Im Moment der Aktion, bei den zwei Aktionen, die es nie gesagt haben: Bestätigen und Absagen nennen jetzt beide, wer wann erfährt. Das Öffnen für die nächste Gruppe hat seine Zustellung schon vorher erzählt.',
    },
  },
  {
    id: 'P4.1', role: 'producer', stage: 4, status: 'ok', surface: 'Dashboard queue', updated: '2026-08-14',
    q: { en: 'What needs me today?', de: 'Was braucht mich heute?' },
    a: {
      en: 'The dashboard queue splits it into waiting on you, expiring today, and {{showDates}} still short of people.',
      de: 'Die Dashboard-Queue teilt es auf in wartet auf dich, läuft heute ab, und {{ShowDates}}, denen noch Leute fehlen.',
    },
  },
  {
    id: 'P4.2', role: 'producer', stage: 4, status: 'new', surface: 'Tier at risk notification and email', updated: '2026-12-04',
    q: { en: 'One {{showDate}} is at risk. What am I supposed to do about it?', de: '{{ShowDates}} sind gefährdet. Was soll ich dagegen tun?' },
    a: {
      en: 'The message now suggests two recoveries: opening it up to the next {{cast}}, or direct booking, instead of only stating the maths. There is also an email for it, sent once per newly at-risk {{showDate}} and recipient rather than on every run. Today, {{ShowDates}}, and the alert count who covers a {{showDate}} the same way: see At risk in the glossary.',
      de: 'Die Meldung schlägt jetzt zwei Auswege vor: für die nächste Gruppe öffnen, oder direkt buchen, statt nur die Rechnung aufzumachen. Es gibt auch eine E-Mail dazu, verschickt einmal je Fall und Empfänger statt bei jedem Durchlauf. Heute, {{ShowDates}} und die Warnung zählen gleich, wer abdeckt: siehe Gefährdet im Glossar.',
    },
  },
  {
    id: 'P4.3', role: 'producer', stage: 4, status: 'ok', surface: 'Notifications · bookings', updated: '2026-08-14',
    q: { en: 'One {{understudy}} got promoted. Do I need to do anything?', de: 'Jemand ist nachgerückt. Muss ich etwas tun?' },
    a: {
      en: 'Only confirm. The notification lands in your confirm queue and opens bookings when you click it.',
      de: 'Nur bestätigen. Die Benachrichtigung landet in deiner Bestätigungs-Queue und öffnet die Buchungen, wenn du sie anklickst.',
    },
  },
  {
    id: 'P4.4', role: 'producer', stage: 4, status: 'new', surface: 'Bookings, Needs you lens', updated: '2026-08-15',
    q: { en: 'What is Needs you, and why do I land there first now?', de: 'Was ist Needs you, und warum lande ich jetzt zuerst dort?' },
    a: {
      en: '{{ShowDates}} now opens on Needs you: everything that actually needs you today, grouped into waiting on you and expiring today, {{showDates}} at risk, {{hireOrders}} ready to issue, and cancellations the {{cast}} has not heard about yet. Switch to Month, Week, Season, or Agenda for the full calendar.',
      de: '{{ShowDates}} öffnet jetzt auf Needs you: alles, was heute wirklich von dir gebraucht wird, gruppiert in wartet auf dich und läuft heute ab, gefährdete {{ShowDates}}, ausstellbereite {{hireOrders}}, und Absagen, über die die Gruppe noch nicht informiert wurde. Wechsle zu Month, Week, Season oder Agenda für den vollständigen Kalender.',
    },
  },
  {
    id: 'P4.5', role: 'producer', stage: 4, status: 'new', surface: 'Hire order, void dialog', updated: '2026-08-14',
    q: { en: 'Can I undo an issued {{hireOrder}}?', de: 'Kann ich einen ausgestellten {{hireOrder}} rückgängig machen?' },
    a: {
      en: 'Not by editing it. An issued {{hireOrder}} is frozen. The void dialog now points at the real path: void this one, then issue a fresh {{hireOrder}}.',
      de: 'Nicht durchs Bearbeiten. Ein ausgestellter {{hireOrder}} ist eingefroren. Der Ungültig-Dialog weist jetzt auf den richtigen Weg: diesen ungültig machen, dann einen neuen ausstellen.',
    },
  },
  {
    id: 'P4.6', role: 'producer', stage: 4, status: 'new', surface: 'Hire order timeline', updated: '2026-08-14',
    q: { en: 'Did the {{artist}} see the {{hireOrder}} I sent?', de: 'Haben {{Artists}} den {{hireOrder}} gesehen, den ich geschickt habe?' },
    a: {
      en: 'The {{hireOrder}} timeline now has a Seen step, reached when the linked {{artist}} opens the {{hireOrder}} in the app. It is deliberately not email open tracking.',
      de: 'Die Timeline zum {{hireOrder}} zeigt jetzt einen Gesehen-Schritt, erreicht, sobald die verknüpfte Person den {{hireOrder}} in der App öffnet. Das ist bewusst kein E-Mail-Öffnungs-Tracking.',
    },
  },
  {
    id: 'P4.7', role: 'producer', stage: 4, status: 'new', surface: 'Needs you queue, cancelled card', updated: '2026-08-15',
    q: { en: 'A cancelled {{showDate}} sits in Needs you with a Notify {{cast}} button. Did cancelling not already tell the {{cast}}?', de: 'Abgesagte {{ShowDates}} stehen mit einem Notify-cast-Button in Needs you. Wurde die Gruppe nicht schon beim Absagen informiert?' },
    a: {
      en: 'Not yet: the only automatic notice is the evening Daily send at 20:00, so {{showDates}} you cancelled during the day sit here until then. Notify {{cast}} sends it immediately and clears the item.',
      de: 'Noch nicht: Die einzige automatische Benachrichtigung ist der abendliche Tägliche Versand um 20 Uhr, also bleiben tagsüber abgesagte {{ShowDates}} bis dahin hier stehen. Notify cast verschickt sie sofort und erledigt den Eintrag.',
    },
  },
  {
    id: 'P4.8', role: 'producer', stage: 4, status: 'new', surface: 'Bookings, Month and Season lens, selection bar', updated: '2026-08-15',
    q: { en: 'Can I confirm holds or generate {{hireOrders}} for several {{showDates}} at once?', de: 'Kann ich Vormerkungen für mehrere {{ShowDates}} gleichzeitig bestätigen oder {{HireOrders}} erstellen?' },
    a: {
      en: 'Yes, in Month or Season: drag across a span of {{showDates}}, or click one {{showDate}} and shift-click another, to select a range. A bar appears at the bottom with Confirm holds and Generate {{hireOrders}}, each applied to every selected {{showDate}}, and Clear to drop the selection. Both still respect your permissions and only act on {{showDates}} where the action makes sense.',
      de: 'Ja, in Month oder Season: Ziehe über mehrere {{ShowDates}}, oder klicke einen Eintrag an und dann mit Shift auf einen weiteren, um einen Zeitraum auszuwählen. Unten erscheint eine Leiste mit Confirm holds und Generate hire orders, beide werden auf alle ausgewählten {{ShowDates}} angewendet, und Clear hebt die Auswahl auf. Beide respektieren weiterhin deine Berechtigungen und wirken nur auf {{ShowDates}}, wo die Aktion sinnvoll ist.',
    },
  },
  {
    id: 'P5.1', role: 'producer', stage: 5, status: 'new', surface: 'Show date cockpit, cancel dialog', updated: '2026-08-14',
    q: { en: 'A confirmed {{artist}} pulled out. What happens if I cancel them?', de: 'Jemand mit Buchung ist abgesprungen. Was passiert, wenn ich die Buchung absage?' },
    a: {
      en: 'Cancelling one {{artist}} now asks first and previews the consequence, including whether one {{understudy}} will be promoted automatically under your flow. Cancelling a whole {{showDate}} is a separate action and is unchanged.',
      de: 'Eine einzelne Buchung abzusagen fragt jetzt erst nach und zeigt die Folge vorab, samt der Frage, ob unter deinem Flow automatisch nachbesetzt wird. {{ShowDates}} ganz abzusagen ist eine eigene Aktion und bleibt unverändert.',
    },
  },
  {
    id: 'P5.2', role: 'producer', stage: 5, status: 'new', surface: 'Cancel dialog', updated: '2026-08-14',
    q: { en: 'I cancelled one {{showDate}}. Who gets told, and when?', de: 'Ich habe etwas abgesagt. Wer erfährt es, und wann?' },
    a: {
      en: 'The cancel dialog uses the same who-hears line as schedule edits, and stays honest about what your organization has actually switched on.',
      de: 'Der Absage-Dialog nutzt dieselbe Wer-erfährt-es-Zeile wie Zeitplan-Änderungen und bleibt ehrlich dabei, was deine Organisation tatsächlich aktiviert hat.',
    },
  },
  {
    id: 'P5.3', role: 'producer', stage: 5, status: 'new', surface: 'Page guide', updated: '2026-08-14',
    q: { en: 'What is the four-step panel at the top of a page, and can I hide it?', de: 'Was ist das Panel mit vier Schritten oben auf einer Seite, und kann ich es ausblenden?' },
    a: {
      en: 'It is the page guide: a short, role-aware explainer of what that page\'s module does and which step is yours. Hide dismisses it for that page in this browser and leaves a slim bar you can Resume from.',
      de: 'Das ist der Seitenüberblick: ein kurzer, rollenbezogener Erklärer, was das Modul dieser Seite macht und welcher Schritt deiner ist. Mit Ausblenden verschwindet er für diese Seite in diesem Browser, und es bleibt eine schmale Leiste, über die du ihn wieder einblenden kannst.',
    },
  },

  // ---------- ARTIST ----------
  {
    id: 'R0.1', role: 'artist', stage: 0, status: 'ok', surface: 'Invitation email', updated: '2026-08-14',
    q: { en: 'What is ShowFlow? Is this spam?', de: 'Was ist ShowFlow? Ist das Spam?' },
    a: {
      en: 'It is the tool your organization books with. Every invitation now opens with the same line: ShowFlow is where the organization plans its {{productions}} and books the {{artists}} for them.',
      de: 'Es ist das Tool, mit dem deine Organisation bucht. Jede Einladung beginnt jetzt mit demselben Satz: ShowFlow ist der Ort, an dem die Organisation ihre {{productions}} plant und die {{artists}} dafür bucht.',
    },
  },
  {
    id: 'R0.2', role: 'artist', stage: 0, status: 'new', surface: 'Invitation email', updated: '2026-08-14',
    q: { en: 'Does this invitation mean I am on the roster? What is expected of me?', de: 'Heißt diese Einladung, dass ich auf der Liste bin? Was wird von mir erwartet?' },
    a: {
      en: 'The email now says you are on the roster. Where the organization sends asks, it also says what you get and what you do: booking asks by email, say yes or no to each in one tap. Organizations that book directly get the roster line without the ask promise, because for them it would not be true.',
      de: 'Die E-Mail sagt jetzt, dass du auf der Liste bist. Wo die Organisation Anfragen verschickt, sagt sie auch, was du bekommst und was du tust: Buchungsanfragen per E-Mail, zu jeder mit einem Tap Ja oder Nein sagen. Organisationen, die direkt buchen, bekommen die Listen-Zeile ohne das Anfrage-Versprechen, weil es für sie nicht stimmen würde.',
    },
  },
  {
    id: 'R1.1', role: 'artist', stage: 1, status: 'ok', surface: 'Accept invite · dashboard', updated: '2026-08-14',
    q: { en: 'Did they link me to the right profile?', de: 'Haben sie mich mit dem richtigen Profil verknüpft?' },
    a: {
      en: 'Your account is linked to your {{artist}} record by email automatically. If that fails you are told so honestly, and the dashboard says an admin can link it. You cannot link it yourself.',
      de: 'Dein Konto wird automatisch per E-Mail mit deinem {{Artist}}-Datensatz verknüpft. Klappt das nicht, wird es dir ehrlich gesagt, und das Dashboard sagt, dass ein Admin die Verknüpfung herstellen kann. Selbst verknüpfen kannst du sie nicht.',
    },
  },
  {
    id: 'R2.1', role: 'artist', stage: 2, status: 'new', surface: 'Availability page', updated: '2026-08-14',
    q: { en: 'How long do I really have to answer? And when does the daily send arrive?', de: 'Wie lange habe ich wirklich Zeit zum Antworten? Und wann kommt der tägliche Versand?' },
    a: {
      en: 'Both are now shown as actual numbers, read from your organization’s settings rather than described as concepts. The line only appears for organizations that send you asks, so directly booked {{artists}} are never promised a window that does not exist.',
      de: 'Beide werden jetzt als echte Zahlen gezeigt, gelesen aus den Einstellungen deiner Organisation, statt nur als Konzepte beschrieben. Die Zeile erscheint nur bei Organisationen, die dir Anfragen schicken, direkt gebuchte {{artists}} bekommen also nie eine Frist versprochen, die es gar nicht gibt.',
    },
  },
  {
    id: 'R2.2', role: 'artist', stage: 2, status: 'ok', surface: 'Artist dashboard', updated: '2026-08-14',
    q: { en: 'What is this page, and what do I do first?', de: 'Was ist diese Seite, und was mache ich zuerst?' },
    a: {
      en: 'Block the {{showDates}} you cannot take on first, so you only get asked about {{showDates}} that work. About 2 minutes, and none of it blocks anything.',
      de: 'Sperre zuerst die {{ShowDates}}, an denen du nicht kannst, damit du nur gefragt wirst, wenn es passt. Etwa 2 Minuten, und nichts davon hält irgendetwas auf.',
    },
  },
  {
    id: 'R3.1', role: 'artist', stage: 3, status: 'new', surface: 'Accept offer', updated: '2026-08-14',
    q: { en: 'I accepted. Am I booked now?', de: 'Ich habe angenommen. Bin ich jetzt gebucht?' },
    a: {
      en: 'Usually not yet. Accepting sets the status Said yes, waiting on your {{roleProducer}}: they still have the last word before it becomes a booking. Where your organization does not keep the last word, accepting books you immediately instead, and the status reads Said yes.',
      de: 'Meist noch nicht. Das Annehmen zeigt den Status Zugesagt, wartet auf dein {{roleProducer}}: es hat noch das letzte Wort, bevor daraus eine Buchung wird. Behält deine Organisation sich das letzte Wort nicht vor, bucht dich das Annehmen sofort, und der Status heißt nur Zugesagt.',
    },
  },
  {
    id: 'R3.2', role: 'artist', stage: 3, status: 'new', surface: 'Decline offer', updated: '2026-08-14',
    q: { en: 'If I say no, will I get fewer asks later?', de: 'Bekomme ich später weniger Anfragen, wenn ich Nein sage?' },
    a: {
      en: 'No. Saying no now says it out loud: this just cancels this one ask, and it will not affect future asks.',
      de: 'Nein. Das Ablehnen sagt es jetzt laut: das sagt nur diese eine Anfrage ab, und es hat keinen Einfluss auf künftige Anfragen.',
    },
  },
  {
    id: 'R3.3', role: 'artist', stage: 3, status: 'ok', surface: 'Expiry reminder email · availability', updated: '2026-08-14',
    q: { en: 'What happens if I simply do not answer?', de: 'Was passiert, wenn ich einfach nicht antworte?' },
    a: {
      en: 'The ask expires when your answer-by time closes and passes to the next {{cast}}. You get a reminder a day before that happens.',
      de: 'Die Anfrage läuft ab, wenn deine Antwortfrist endet, und geht an die nächste Gruppe. Einen Tag bevor das passiert, bekommst du eine Erinnerung.',
    },
  },
  {
    id: 'R3.4', role: 'artist', stage: 3, status: 'new', surface: 'Availability calendar', updated: '2026-08-16',
    q: { en: 'Why am I not asked about this {{showDate}}?', de: 'Warum werde ich hier nicht gefragt?' },
    a: {
      en: '{{ShowDates}} you are asked about come from the {{casts}} you are in and the {{skills}} those {{casts}} require. You can still open any day: if you are not asked about anything that day, the detail panel says so.',
      de: '{{ShowDates}}, zu denen du gefragt wirst, ergeben sich aus den {{casts}}, in denen du bist, und den {{skills}}, die sie verlangen. Du kannst trotzdem jeden Tag öffnen: Wirst du an dem Tag zu nichts gefragt, sagt dir das Detailfeld das.',
    },
  },
  {
    id: 'R3.5', role: 'artist', stage: 3, status: 'new', surface: 'Availability calendar, empty state', updated: '2026-08-16',
    q: { en: 'Why do I see no {{showDates}} at all?', de: 'Warum sehe ich überhaupt keine {{ShowDates}}?' },
    a: {
      en: 'You have not been asked about anything yet. {{ShowDates}} appear once you are added to one {{cast}} that can be asked for them and you hold the required {{skills}}. The All {{showDates}} lens then lists every one.',
      de: 'Du wurdest noch zu nichts gefragt. {{ShowDates}} erscheinen, sobald du einer Gruppe hinzugefügt wirst, die dafür gefragt werden kann, und du die nötigen {{skills}} hast. Die Lens Alle {{ShowDates}} listet dann alle auf.',
    },
  },
  {
    id: 'R3.6', role: 'artist', stage: 3, status: 'new', surface: 'Block date', updated: '2026-08-14',
    q: { en: 'Does blocking {{showDates}} affect bookings I already have?', de: 'Wirkt sich das Sperren auf Buchungen aus, die ich schon habe?' },
    a: {
      en: 'No. Blocking marks the {{showDate}} not free and stops future asks for it, and {{showDates}} you are already booked for are not affected. The block dialog now says the second half too.',
      de: 'Nein. Das Sperren markiert {{ShowDates}} als nicht frei und stoppt künftige Anfragen dafür, und {{ShowDates}}, für die du schon gebucht bist, bleiben unberührt. Der Sperr-Dialog sagt jetzt auch die zweite Hälfte.',
    },
  },
  {
    id: 'R4.2', role: 'artist', stage: 4, status: 'new', surface: 'Artist dashboard, meter', updated: '2026-08-14',
    q: { en: 'What does my response rate count, and does it matter?', de: 'Was zählt meine Antwortquote, und ist sie wichtig?' },
    a: {
      en: 'It counts {{showDates}} you said yes to or were booked for, out of {{showDates}} you were asked about. It is just for you. Nobody is scored on it. Organizations that book directly see a meter of booked {{showDates}} instead, with its own definition.',
      de: 'Die Quote zählt {{ShowDates}}, bei denen du zugesagt hast oder für die du gebucht wurdest, im Verhältnis zu allen, zu denen du gefragt wurdest. Nur du siehst sie, niemand wird danach bewertet. Organisationen, die direkt buchen, sehen stattdessen einen Zähler für gebuchte {{ShowDates}}, mit eigener Definition.',
    },
  },
  {
    id: 'R4.3', role: 'artist', stage: 4, status: 'ok', surface: 'Chat panel', updated: '2026-08-14',
    q: { en: 'Who can see this chat? Why is there no chat for one {{showDate}} I was asked about?', de: 'Wer kann diesen Chat sehen? Warum gibt es keinen Chat, wenn ich nur gefragt wurde?' },
    a: {
      en: 'Chat is only available to {{roleProducer}}, admins, and {{artists}} who are Booked or have said yes for that {{showDate}}. Being asked is not enough on its own.',
      de: 'Chat gibt es nur für das {{roleProducer}}, Admins und {{artists}}, die dafür gebucht sind oder zugesagt haben. Nur gefragt worden zu sein reicht nicht.',
    },
  },
  {
    id: 'R4.4', role: 'artist', stage: 4, status: 'new', surface: 'Profile · artist record', updated: '2026-08-14',
    q: { en: 'Who in the organization can see my phone number and email?', de: 'Wer in der Organisation kann meine Telefonnummer und E-Mail sehen?' },
    a: {
      en: 'Admins and {{roleProducer}} see the contact details on your {{artist}} record, which is what they book you from. Your profile now says so, and the {{roleProducer}} view carries the matching note.',
      de: 'Admins und das {{roleProducer}} sehen die Kontaktdaten auf deinem {{Artist}}-Datensatz, denn darüber buchen sie dich. Dein Profil sagt das jetzt, und die Ansicht für das {{roleProducer}} trägt die passende Notiz.',
    },
  },
  {
    id: 'R4.5', role: 'artist', stage: 4, status: 'new', surface: 'Sign hire order', updated: '2026-08-14',
    q: { en: 'What am I agreeing to when I sign the {{hireOrder}}?', de: 'Wozu stimme ich zu, wenn ich einen {{hireOrder}} unterschreibe?' },
    a: {
      en: 'The fee, {{showDates}}, and terms shown on that {{hireOrder}}. Adding your signature completes it, and the final signed PDF is emailed to you. There is no later step where the organization signs after you.',
      de: 'Allem, was auf diesem {{hireOrder}} steht: Gage, {{ShowDates}}, Konditionen. Deine Unterschrift schließt ihn ab, und das fertige unterschriebene PDF wird dir per E-Mail geschickt. Es gibt keinen späteren Schritt, in dem die Organisation nach dir unterschreibt.',
    },
  },
  {
    id: 'R4.6', role: 'artist', stage: 4, status: 'new', surface: 'Artist dashboard, paperwork card', updated: '2026-08-14',
    q: { en: 'Where is my fee?', de: 'Wo ist meine Gage?' },
    a: {
      en: 'On the {{hireOrder}} for the booking. The paperwork card now appears even when you have none yet, so you learn the feature exists before your first {{hireOrder}} arrives. Organizations that do not use paperwork still see nothing.',
      de: 'Auf dem {{hireOrder}} für die Buchung. Die Papierkram-Karte erscheint jetzt auch dann, wenn du noch keinen hast, damit du weißt, dass es die Funktion gibt, bevor dein erster {{hireOrder}} ankommt. Organisationen, die keinen Papierkram nutzen, zeigen weiterhin nichts.',
    },
  },
  {
    id: 'R5.1', role: 'artist', stage: 5, status: 'new', surface: 'My bookings', updated: '2026-08-14',
    q: { en: 'I am confirmed but cannot make it. How do I cancel?', de: 'Ich bin bestätigt, kann aber nicht. Wie sage ich ab?' },
    a: {
      en: 'Not from here. There is no cancel on the {{artist}} side for a confirmed booking, and your bookings now say what to do instead: message your {{roleProducer}} in the chat for that {{showDate}}.',
      de: 'Nicht von hier aus. Es gibt keine Absage von deiner Seite für eine bestätigte Buchung, und deine Buchungen sagen jetzt, was du stattdessen tust: schreib deinem {{roleProducer}} im passenden Chat.',
    },
  },
  {
    id: 'R5.2', role: 'artist', stage: 5, status: 'ok', surface: 'Notifications', updated: '2026-08-14',
    q: { en: 'I was promoted from {{understudy}}. What does that mean for me?', de: 'Ich bin nachgerückt. Was heißt das für mich?' },
    a: {
      en: 'You are in the main {{cast}} for that {{showDate}} and expected to take it on. The notification says it plainly when it happens.',
      de: 'Du bist auf einer Hauptposition und wirst dort erwartet. Die Benachrichtigung sagt das klar, wenn es passiert.',
    },
  },
  {
    id: 'R5.3', role: 'artist', stage: 5, status: 'new', surface: 'Confirmation digest email', updated: '2026-08-14',
    q: { en: 'Something moved in the schedule. Where do I check what is current?', de: 'Etwas im Zeitplan wurde verschoben. Wo prüfe ich, was aktuell gilt?' },
    a: {
      en: 'In the app, and the confirmation digest email now gets you there: it carries a view your bookings button, which it was the only template missing.',
      de: 'In der App, und die Bestätigungs-Tagesübersicht per E-Mail bringt dich jetzt dorthin: sie trägt einen Button Deine Buchungen ansehen, der als einziges Template noch gefehlt hat.',
    },
  },
  {
    id: 'R5.4', role: 'artist', stage: 5, status: 'new', surface: 'Profile, delete account', updated: '2026-08-14',
    q: { en: 'What happens to my things if I delete my account?', de: 'Was passiert mit meinen Sachen, wenn ich mein Konto lösche?' },
    a: {
      en: 'Your bookings history stays with the organization in de-identified form. The copy now also names your open asks, and, where paperwork is in use, that issued {{hireOrders}} are kept as the record of an engagement. It no longer claims your details are removed from documents that keep them.',
      de: 'Deine Buchungshistorie bleibt bei der Organisation, in anonymisierter Form. Der Text nennt jetzt auch deine offenen Anfragen, und, wo Papierkram im Einsatz ist, dass ausgestellte {{hireOrders}} als Nachweis eines Engagements aufbewahrt werden. Er behauptet nicht mehr, deine Daten würden aus Dokumenten entfernt, die sie behalten.',
    },
  },
  {
    id: 'R5.5', role: 'artist', stage: 5, status: 'ok', surface: 'Organization switcher', updated: '2026-08-14',
    q: { en: 'I work with two organizations. Which one am I looking at?', de: 'Ich arbeite mit zwei Organisationen. Welche sehe ich gerade?' },
    a: {
      en: 'The switcher at the top of the sidebar names it, and switching keeps you on the same kind of page.',
      de: 'Der Umschalter oben in der Sidebar nennt sie, und beim Wechseln bleibst du auf der gleichen Art von Seite.',
    },
  },
  {
    id: 'R5.6', role: 'artist', stage: 5, status: 'new', surface: 'Page guide', updated: '2026-08-14',
    q: { en: 'What is the panel at the top of Availability, and can I hide it?', de: 'Was ist das Panel oben in der Verfügbarkeit, und kann ich es ausblenden?' },
    a: {
      en: 'It is the page guide: a short, four-step explainer of how that page works and which step is yours. Hide dismisses it for that page in this browser and leaves a slim bar you can Resume from.',
      de: 'Das ist der Seitenüberblick: ein kurzer Vierschritt-Erklärer, wie die Seite funktioniert und welcher Schritt deiner ist. Mit Ausblenden verschwindet er für diese Seite in diesem Browser, und es bleibt eine schmale Leiste, über die du ihn wieder einblenden kannst.',
    },
  },
  {
    id: 'R5.7', role: 'artist', stage: 5, status: 'new', surface: 'Account · what reaches you', updated: '2026-08-18',
    q: { en: 'Why do I not see switches for booking activity or at-risk notifications?', de: 'Warum sehe ich keine Schalter für Buchungsaktivität oder Risiko-Benachrichtigungen?' },
    a: {
      en: 'Those two are never sent to {{artists}} in the first place, so your account no longer lists them as a choice to make. They stay visible to admins and {{roleProducer}}, whose notification matrix keeps all six categories.',
      de: 'Diese beiden werden grundsätzlich nie an {{artists}} gesendet, deshalb zeigt dein Konto sie nicht mehr als Wahlmöglichkeit. Für Admins und das {{roleProducer}} bleiben sie sichtbar, deren Benachrichtigungsmatrix behält alle sechs Kategorien.',
    },
  },
  {
    id: 'R5.8', role: 'artist', stage: 5, status: 'new', surface: 'Account · Reference sidebar', updated: '2026-08-18',
    q: { en: 'What is the Reference panel on my Account page?', de: 'Was ist das Referenz-Panel auf meiner Kontoseite?' },
    a: {
      en: 'Three shortcuts, not settings: how booking works here, how many {{showDates}} you currently have blocked, and a link to message your {{roleProducer}}. Nothing there changes anything, it just points at where the real controls live.',
      de: 'Drei Abkürzungen, keine Einstellungen: wie das Buchen hier funktioniert, wie viele {{ShowDates}} du gerade gesperrt hast, und ein Link, um deinem {{roleProducer}} zu schreiben. Nichts davon ändert etwas, es zeigt nur, wo die eigentlichen Einstellungen liegen.',
    },
  },
  {
    id: 'R5.9', role: 'artist', stage: 5, status: 'new', surface: 'Availability · Your setup', updated: '2026-08-18',
    q: { en: 'What is the "Your setup, 0 of 1 done" card on Availability?', de: 'Was ist die Karte "Dein Setup, 0 von 1 erledigt" bei der Verfügbarkeit?' },
    a: {
      en: 'It tracks one step: block the {{showDates}} you cannot take on. An empty calendar is a valid answer, you are not required to block anything. The step retires the moment you block your first {{showDate}}.',
      de: 'Sie verfolgt einen Schritt: sperre die {{ShowDates}}, an denen du nicht kannst. Ein leerer Kalender ist eine gültige Antwort, du musst nichts sperren. Der Schritt gilt als erledigt, sobald du zum ersten Mal etwas sperrst.',
    },
  },
  {
    id: 'R5.10', role: 'artist', stage: 5, status: 'new', surface: 'Availability · How booking works here', updated: '2026-08-18',
    q: { en: 'Why do the booking rules on Availability look different for me, and where do the ask time and answer-by window come from?', de: 'Warum sehen die Buchungsregeln bei der Verfügbarkeit bei mir anders aus, und woher kommen die Anfragezeit und die Antwortfrist?' },
    a: {
      en: 'The "How booking works here" card is read-only and set by your organization, it is not something you configure. If your organization books {{artists}} directly, there is no answer-by window to display, since there is nothing to accept.',
      de: 'Die Karte "So funktioniert das Buchen hier" ist nur lesbar und wird von deiner Organisation festgelegt, du stellst sie nicht selbst ein. Wenn deine Organisation {{artists}} direkt bucht, gibt es keine Antwortfrist zu zeigen, weil es nichts anzunehmen gibt.',
    },
  },
  {
    id: 'A3.24', role: 'admin', stage: 3, status: 'new', surface: 'Date · {{RunOfShow}} tab', updated: '2026-12-15',
    q: { en: 'What is the {{runOfShow}}, and where do I find it?', de: 'Was ist der {{runOfShow}}, und wo finde ich ihn?' },
    a: {
      en: 'This applies only if {{runOfShow}} is turned on for your workspace. It is the running order of one {{showDate}}: a sheet of items, sections and notes with calculated start times and a column for each department. Open a {{showDate}} and choose the {{RunOfShow}} tab for a compact read view, then Open editor for the full page.',
      de: 'Das gilt nur, wenn der {{runOfShow}} für deinen Arbeitsbereich eingeschaltet ist. Es gibt ihn einmal pro {{showDate}}: ein Blatt aus Punkten, Abschnitten und Notizen mit berechneten Startzeiten und einer Spalte für jede Abteilung. Öffne die Detailansicht und wähle den Tab {{runOfShow}} für eine kompakte Leseansicht, dann Editor öffnen für die ganze Seite.',
    },
  },
  {
    id: 'A3.25', role: 'admin', stage: 3, status: 'new', surface: 'Settings · Roles & rights', updated: '2026-12-16',
    q: { en: 'Who can edit the {{runOfShow}}, and who can read it?', de: 'Wer kann den {{runOfShow}} bearbeiten, und wer kann ihn lesen?' },
    a: {
      en: 'This applies only if {{runOfShow}} is turned on for your workspace. Admins can always edit. The {{roleProducer}} can edit with the Edit {{runOfShow}} right, which you can switch in Settings, Roles & rights. Without it they can still read. Booked {{artists}} read the sheet of their own {{showDate}}, including {{artists}} who said yes but are not confirmed yet, unless an admin switched that off in Settings, {{RunOfShow}}. Nobody else in your organization can open it in the app.',
      de: 'Das gilt nur, wenn der {{runOfShow}} für deinen Arbeitsbereich eingeschaltet ist. Admins können immer bearbeiten. Das {{roleProducer}} kann mit dem Recht „{{runOfShow}} bearbeiten“ bearbeiten, das du unter Einstellungen, Rollen & Rechte schaltest. Ohne dieses Recht kann es trotzdem lesen. Gebuchte {{artists}} lesen das Blatt dort, wo sie gebucht sind, auch {{artists}}, die zugesagt haben, aber noch nicht bestätigt sind, außer ein Admin hat das unter Einstellungen, {{runOfShow}} ausgeschaltet. Sonst kann es in deiner Organisation niemand in der App öffnen.',
    },
  },
  {
    id: 'A3.26', role: 'admin', stage: 3, status: 'new', surface: 'Settings · {{RunOfShow}}', updated: '2026-12-16',
    q: { en: 'Where do I set {{runOfShow}} defaults?', de: 'Wo stelle ich die Vorgaben für den {{runOfShow}} ein?' },
    a: {
      en: 'This applies only if {{runOfShow}} is turned on for your workspace. Open Settings, then {{RunOfShow}} under Modules. There you set the starting columns for new sheets, the length of a new item row and the day share links end by default. Sheets that already exist keep their columns. Admins also decide whether share links are allowed at all and whether booked {{artists}} can read the {{runOfShow}}. Switching share links off ends every live link at once. The {{roleProducer}} can change columns and defaults with the Edit {{runOfShow}} right.',
      de: 'Das gilt nur, wenn der {{runOfShow}} für deinen Arbeitsbereich eingeschaltet ist. Öffne die Einstellungen und dort unter Module den {{runOfShow}}. Hier legst du die Startspalten für neue Pläne fest, die Länge einer neuen Punktzeile und den Tag, an dem Freigabelinks standardmäßig enden. Bestehende Pläne behalten ihre Spalten. Admins entscheiden außerdem, ob Freigabelinks überhaupt erlaubt sind und ob gebuchte {{Artists}} den {{runOfShow}} lesen können. Wenn du Freigabelinks ausschaltest, enden alle aktiven Links sofort. Das {{roleProducer}} kann Spalten und Vorgaben mit dem Recht „{{runOfShow}} bearbeiten“ ändern.',
    },
  },
  {
    id: 'A3.27', role: 'admin', stage: 3, status: 'new', surface: 'Settings · Organization, Casts and coverage', updated: '2026-12-17',
    q: { en: 'Which time zone does my workspace use?', de: 'Welche Zeitzone nutzt mein Arbeitsbereich?' },
    a: {
      en: 'Set it in Settings, Organization, under Time zone. Start times, which day counts as today, the {{runOfShow}} clock, live calling, share link expiry and the daily send hours use this zone. Changing it never moves a start time: 19:30 stays 19:30, now read in the new zone. If you tour, give a city its own zone with the clock next to it in Settings, {{Casts}} & coverage, and every {{showDate}} in that city uses it. A new city named after a place in another zone, such as London, gets that zone when you add it. Only admins can change the workspace zone.',
      de: 'Du stellst sie in den Einstellungen unter Organisation, Zeitzone ein. Startzeiten, welcher Tag als heute gilt, die Uhr im {{runOfShow}}, das Live-Abrufen, das Ende von Freigabelinks und die Uhrzeiten des täglichen Versands nutzen diese Zone. Eine Änderung verschiebt nie eine Startzeit: 19:30 bleibt 19:30, nur gelesen in der neuen Zone. Wenn ihr tourt, gib einer Stadt mit der Uhr daneben unter Einstellungen, {{Casts}} & Abdeckung eine eigene Zone, dann gilt sie für alles, was dort stattfindet. Eine neue Stadt, die nach einem Ort in einer anderen Zone heißt, etwa London, bekommt diese Zone beim Anlegen. Nur Admins können die Zone des Arbeitsbereichs ändern.',
    },
  },
  {
    id: 'A3.28', role: 'admin', stage: 3, status: 'new', surface: 'Settings · Organization', updated: '2026-12-18',
    q: { en: 'How do I get dates month first or times with AM and PM?', de: 'Wie zeige ich das Datum mit dem Monat zuerst oder Uhrzeiten mit AM und PM?' },
    a: {
      en: 'Open Settings, Organization, and pick under Date and time format. Dates sets the order: day first (30/12/2026), month first (12/30/2026) or year first (2026-12-30). Clock picks 24-hour (19:30) or 12-hour (7:30 PM). This is the workspace format: emails, {{hireOrders}}, share links and the timer use it, and so does everyone who has not picked their own under Account. {{HireOrders}} issued before a change keep the dates they were issued with. Only admins can change it.',
      de: 'Öffne die Einstellungen unter Organisation und wähle beim Datums- und Zeitformat. Datum legt die Reihenfolge fest: Tag zuerst (30.12.2026), Monat zuerst (12/30/2026) oder Jahr zuerst (2026-12-30). Uhrzeit wählt 24 Stunden (19:30) oder 12 Stunden (7:30 PM). Das ist das Format des Arbeitsbereichs: E-Mails, {{hireOrders}}, geteilte Links und der Timer nutzen es, ebenso alle, die unter Konto kein eigenes gewählt haben. Bereits ausgestellte {{hireOrders}} behalten ihre Daten. Nur Admins können es ändern.',
    },
  },
  {
    id: 'R1.2', role: 'artist', stage: 1, status: 'new', surface: 'Account · Time zone', updated: '2026-12-17',
    q: { en: 'Why are some times shown twice, and how do I set my time zone?', de: 'Warum stehen manche Zeiten doppelt, und wie stelle ich meine Zeitzone ein?' },
    a: {
      en: 'Start times are always shown in the time of the venue. When your own clock differs, for example on tour, you also see the time where you are, marked your time. Your answer-by deadlines, chat, notifications and the times in your emails use your own zone. It follows your device by default, which is Automatic under Account, Time zone. Pick a fixed zone there if you prefer.',
      de: 'Startzeiten stehen immer in der Zeit des Veranstaltungsorts. Wenn deine eigene Uhr anders geht, etwa auf Tour, siehst du zusätzlich die Zeit bei dir, markiert als deine Zeit. Deine Antwortfristen, der Chat, Benachrichtigungen und die Uhrzeiten in deinen E-Mails nutzen deine eigene Zone. Sie folgt standardmäßig deinem Gerät, das ist Automatisch unter Konto, Zeitzone. Dort kannst du auch eine feste Zone wählen.',
    },
  },
  {
    id: 'R1.3', role: 'artist', stage: 1, status: 'new', surface: 'Account · Date and time format', updated: '2026-12-18',
    q: { en: 'Can I see times with AM and PM, or dates month first?', de: 'Kann ich Uhrzeiten mit AM und PM oder das Datum mit dem Monat zuerst sehen?' },
    a: {
      en: 'Yes. Under Account, Date and time format, pick the order of dates and a 12-hour or 24-hour clock. Your choice changes how dates and times read for you in the app and in your own emails. Leave it on Workspace to use your workspace format. {{HireOrders}} and share links always use the workspace format, so everyone reads the same document. You can type a time either way, such as 19:30 or 7:30 pm.',
      de: 'Ja. Unter Konto, Datums- und Zeitformat wählst du die Reihenfolge im Datum und eine Uhr mit 12 oder 24 Stunden. Deine Wahl ändert, wie Datum und Uhrzeit für dich in der App und in deinen eigenen E-Mails stehen. Lass es auf Arbeitsbereich, um das Format deines Arbeitsbereichs zu nutzen. {{HireOrders}} und geteilte Links nutzen immer das Format des Arbeitsbereichs, damit alle dasselbe Dokument lesen. Eine Uhrzeit kannst du so oder so eintippen, etwa 19:30 oder 7:30 pm.',
    },
  },
  {
    id: 'P4.9', role: 'producer', stage: 4, status: 'new', surface: '{{RunOfShow}} · Start from', updated: '2026-12-17',
    q: { en: 'How do I start a running order for a {{showDate}}?', de: 'Wie starte ich einen neuen {{runOfShow}}?' },
    a: {
      en: 'This applies only if {{runOfShow}} is turned on for your workspace, and you need the right to edit it. On an empty {{showDate}} choose Start blank, or Start from an earlier {{showDate}} of the same {{show}} to copy its rows. A {{showDate}} at the same venue is suggested first. Replacing a sheet that already has rows saves the old rows in History first, so you can undo it there. To start over, open More actions next to Export and choose Clear all rows: every row goes, while columns, share links and settings stay. History keeps the cleared rows too. While the sheet is live, you can neither clear nor replace its rows.',
      de: 'Das gilt nur, wenn der {{runOfShow}} für deinen Arbeitsbereich eingeschaltet ist und du das Recht zum Bearbeiten hast. Ist der {{runOfShow}} noch leer, wählst du Leer starten oder kopierst einen früheren Ablauf aus dem gleichen Bereich ({{Show}}), um dessen Zeilen zu übernehmen. Ein Ablauf vom selben Ort wird zuerst vorgeschlagen. Ersetzt du ein Blatt, das schon Zeilen hat, werden die alten Zeilen vorher im Verlauf gesichert. So kannst Du das dort rückgängig machen. Um neu anzufangen, öffne Weitere Aktionen neben dem Export und wähle Alle Zeilen löschen: Alle Zeilen werden gelöscht, Spalten, Freigabelinks und Einstellungen bleiben. Auch die gelöschten Zeilen sichert der Verlauf. Solange der Plan live ist, kannst Du keine Zeilen leeren oder ersetzen.',
    },
  },
  {
    id: 'P4.10', role: 'producer', stage: 4, status: 'new', surface: '{{RunOfShow}} · Times', updated: '2026-12-18',
    q: { en: 'How are the times in the {{runOfShow}} calculated?', de: 'Wie werden die Zeiten im {{runOfShow}} berechnet?' },
    a: {
      en: 'This applies only if {{runOfShow}} is turned on for your workspace. Each item starts when the one before it ends, counting from the start of the session you picked. Sections and notes have no length. The total is compared with the planned length of the {{showDate}}. To set the start time or planned length, use Add start or Add length above the running order, or Edit schedule on the {{showDate}}. Planned length is hours and minutes, for example 2:00, and you can set it on synced {{showDates}} too. If the {{showDate}} has no session time, times count from the start instead of the clock. To keep an item for reference without it moving later times, open its row menu and pick Leave out of timing: it then reads Not timed, keeps the time it falls at and is left out of the total.',
      de: 'Das gilt nur, wenn der {{runOfShow}} für deinen Arbeitsbereich eingeschaltet ist. Jeder Punkt beginnt, wenn der vorherige endet, gerechnet ab dem Beginn der gewählten Session. Abschnitte und Notizen haben keine Länge. Die Summe wird mit der geplanten Länge verglichen. Startzeit und geplante Länge setzt Du mit Beginn hinzufügen oder Länge hinzufügen über dem {{runOfShow}}, oder mit Zeitplan bearbeiten. Die geplante Länge gibst Du in Stunden und Minuten an, zum Beispiel 2:00, auch wenn die Daten aus Airtable kommen. Ist keine Session-Zeit hinterlegt, zählen die Zeiten ab dem Start statt nach der Uhr. Soll ein Punkt nur zur Info stehen, ohne spätere Zeiten zu verschieben, wähle im Zeilenmenü Aus der Zeitrechnung nehmen: Er zeigt dann Nicht gezählt, behält seine Uhrzeit und fehlt in der Summe.',
    },
  },
  {
    id: 'P4.11', role: 'producer', stage: 4, status: 'new', surface: '{{RunOfShow}} · Share', updated: '2026-12-21',
    q: { en: 'How do I share the {{runOfShow}} with crew who have no login?', de: 'Wie teile ich den {{runOfShow}} mit Crew ohne Login?' },
    a: {
      en: 'This applies only if {{runOfShow}} is turned on for your workspace and share links are allowed in Settings, and you need the right to edit it. Choose Share, give the link a name if you like, for example Lighting desk, and pick an expiry day up to 90 days ahead. Under What viewers see, choose the columns this link gets: Title is always on, a column hidden in the sheet stays hidden, and {{artist}} names never appear. Create the link: it is copied for you, and Link ready has it once more with Copy. A link can be copied only right after you create it. Done closes the dialog, Make another link starts the next one. Each active link sits on one line with a menu: Make a new link gives an older link a fresh copy with the same name and columns, Columns changes what that link sees, and Revoke ends it. A link ends at midnight in the time zone of the {{showDate}}: its city’s zone if the city has one, else the workspace time zone. You can revoke it any time. An already open page can keep showing it for up to about 45 seconds. Up to 10 links can be active. Everything typed into a chosen column is visible, so keep private details out.',
      de: 'Das gilt nur, wenn der {{runOfShow}} für deinen Arbeitsbereich eingeschaltet ist, Freigabelinks in den Einstellungen erlaubt sind und du das Recht zum Bearbeiten hast. Wähle Teilen, gib dem Link bei Bedarf einen Namen, zum Beispiel Lichtpult, und wähle ein Ablaufdatum bis zu 90 Tage im Voraus. Unter Was Besucher sehen legst du fest, welche Spalten dieser Link bekommt: Der Titel ist immer dabei, eine im {{runOfShow}} ausgeblendete Spalte bleibt verborgen, und Namen von {{artists}} erscheinen nie. Erstelle den Link: Er wird für dich kopiert, und Link bereit zeigt ihn noch einmal mit Kopieren. Ein Link lässt sich nur direkt nach dem Erstellen kopieren. Fertig schließt den Dialog, Weiteren Link erstellen beginnt den nächsten. Jeder aktive Link steht in einer Zeile mit einem Menü: Neuen Link erstellen gibt einem älteren Link eine neue Kopie mit Namen und Spalten, Spalten ändert, was dieser Link sieht, und Widerrufen beendet ihn. Ein Link endet um Mitternacht in der Zeitzone des Ortes: in der Zeitzone der Stadt, wenn sie eine eigene hat, sonst in der Zeitzone des Arbeitsbereichs. Du kannst ihn jederzeit widerrufen. Eine bereits geöffnete Seite kann ihn noch bis zu etwa 45 Sekunden weiter zeigen. Bis zu 10 Links können gleichzeitig aktiv sein. Alles, was in eine gewählte Spalte getippt wurde, ist sichtbar, lass private Angaben also weg.',
    },
  },
  {
    id: 'P4.12', role: 'producer', stage: 4, status: 'new', surface: '{{RunOfShow}} · Export', updated: '2026-12-15',
    q: { en: 'Can I export the {{runOfShow}} as PDF or CSV?', de: 'Kann ich den {{runOfShow}} als PDF oder CSV exportieren?' },
    a: {
      en: 'This applies only if {{runOfShow}} is turned on for your workspace, and only people who can edit it see Export. The PDF is A4 landscape for printing and the CSV is for spreadsheets. Columns you have hidden stay out of the file. In German the CSV uses semicolons so spreadsheet apps split it correctly.',
      de: 'Das gilt nur, wenn der {{runOfShow}} für deinen Arbeitsbereich eingeschaltet ist, und nur Personen, die ihn bearbeiten können, sehen Exportieren. Das PDF ist A4 quer zum Drucken, die CSV ist für Tabellenprogramme. Spalten, die du ausgeblendet hast, bleiben aus der Datei draußen. Auf Deutsch nutzt die CSV Semikolons, damit Tabellenprogramme sie richtig trennen.',
    },
  },
  {
    id: 'P4.13', role: 'producer', stage: 4, status: 'new', surface: '{{RunOfShow}} · Columns', updated: '2026-12-16',
    q: { en: 'Can I rename, hide or move the columns of a {{runOfShow}}?', de: 'Kann ich die Spalten im {{runOfShow}} umbenennen, ausblenden oder verschieben?' },
    a: {
      en: 'This applies only if {{runOfShow}} is turned on for your workspace. Every column has a menu in its header with Rename, Hide, Move left and Move right, Time, Length, Title and the {{artist}} column included. Those four are built in: they cannot be removed, and Reset to default name brings back their usual name. At least one column stays visible. Hidden columns are listed under Columns, where you can unhide them. Names, hidden columns and the order apply to the read view, the PDF, the CSV and share links too. Each share link can carry fewer columns, never more than the sheet. Hiding Time or Length only hides it: times and the total still count.',
      de: 'Das gilt nur, wenn der {{runOfShow}} für deinen Arbeitsbereich eingeschaltet ist. Jede Spalte hat im Kopf ein Menü mit Umbenennen, Ausblenden, Nach links und Nach rechts, auch Zeit, Länge, Titel und die Spalte für {{artists}}. Diese vier sind fest eingebaut: Du kannst sie nicht entfernen, und Auf Standardnamen zurücksetzen holt ihren üblichen Namen zurück. Mindestens eine Spalte bleibt sichtbar. Ausgeblendete Spalten findest du unter Spalten, dort blendest du sie wieder ein. Namen, ausgeblendete Spalten und die Reihenfolge gelten auch für die Leseansicht, das PDF, die CSV und Freigabelinks. Jeder Freigabelink kann weniger Spalten zeigen, nie mehr als der {{runOfShow}}. Blendest du Zeit oder Länge aus, ist sie nur verborgen: Zeiten und Summe rechnen weiter.',
    },
  },
  {
    id: 'P4.14', role: 'producer', stage: 4, status: 'new', surface: '{{RunOfShow}} · History', updated: '2026-12-16',
    q: { en: 'Can I see or undo earlier changes to a {{runOfShow}}?', de: 'Kann ich frühere Änderungen am {{runOfShow}} sehen oder rückgängig machen?' },
    a: {
      en: 'This applies only if {{runOfShow}} is turned on for your workspace, and only people who can edit it see History. Choose History in the header to open the list beside the sheet. Edits made close together are grouped into one entry with who made them and what changed. Choose an entry to preview the sheet as it was then, read only, and Back to now to return. Restore this version brings that state back, rows, lengths, columns and {{artist}} links included. The sheet as it was just before is saved as a checkpoint first, so a restore can be undone from History too. Save version keeps the sheet as it is now under a name you choose. Edits are kept for 90 days. Checkpoints and saved versions stay as long as the sheet exists.',
      de: 'Das gilt nur, wenn der {{runOfShow}} für deinen Arbeitsbereich eingeschaltet ist, und nur Personen, die ihn bearbeiten können, sehen Verlauf. Wähle oben Verlauf, dann öffnet sich die Liste neben dem Plan. Änderungen kurz nacheinander werden zu einem Eintrag zusammengefasst, mit den Personen, die sie gemacht haben, und dem, was sich geändert hat. Wähle einen Eintrag, um den Plan so zu sehen, wie er damals war, nur lesbar, und Zurück zu jetzt, um zurückzukehren. Diese Version wiederherstellen holt diesen Stand zurück, mit Zeilen, Längen, Spalten und Verknüpfungen zu {{artists}}. Der Stand direkt davor wird vorher als Kontrollpunkt gespeichert, so kannst du auch eine Wiederherstellung im Verlauf rückgängig machen. Version speichern behält den Plan, wie er gerade ist, unter einem Namen, den du wählst. Änderungen werden 90 Tage aufbewahrt. Kontrollpunkte und gespeicherte Versionen bleiben, solange es den Plan gibt.',
    },
  },
  {
    id: 'P4.15', role: 'producer', stage: 4, status: 'new', surface: '{{RunOfShow}} · Templates', updated: '2026-12-16',
    q: { en: 'Can I reuse a running order for other dates or another {{show}}?', de: 'Kann ich einen {{runOfShow}} für andere Termine wiederverwenden?' },
    a: {
      en: 'This applies only if {{runOfShow}} is turned on for your workspace, and only people who can edit it see templates. In the editor, open More and choose Save as template, give it a name and, if you like, tick Offer it first on new dates of this {{show}}. On any date without rows, Start from then offers A template next to An earlier date and Blank. Starting from a template copies its rows, lengths, columns and cell text, never {{artist}} links. Changing the template later does not touch dates already made from it. If the date already has rows, you are asked first, and the rows from before are saved in History. Settings, {{RunOfShow}}, Library lists every template with the dates made from it, where you can edit, delete or choose which {{show}} offers it first. Your workspace keeps up to 50.',
      de: 'Das gilt nur, wenn der {{runOfShow}} für deinen Arbeitsbereich eingeschaltet ist, und nur Personen, die ihn bearbeiten können, sehen Vorlagen. Öffne im Editor Weitere Aktionen und wähle Als Vorlage speichern, gib einen Namen ein und setze auf Wunsch den Haken, damit neue Termine sie zuerst anbieten. Auf jedem Termin ohne Zeilen bietet der Start dann Eine Vorlage neben Ein früherer Termin und Leer an. Eine Vorlage kopiert Zeilen, Längen, Spalten und Text in den Zellen, nie Verknüpfungen zu {{artists}}. Änderst Du die Vorlage später, bleiben Termine, die daraus entstanden sind, unverändert. Hat der Termin schon Zeilen, fragen wir vorher, und der alte Stand wird im Verlauf gesichert. Unter Einstellungen, {{runOfShow}}, Bibliothek siehst Du alle Vorlagen mit den Terminen, die daraus entstanden sind, und kannst sie bearbeiten, löschen oder festlegen, wo sie zuerst angeboten werden. Dein Arbeitsbereich hält bis zu 50.',
    },
  },
  {
    id: 'P4.16', role: 'producer', stage: 4, status: 'new', surface: '{{RunOfShow}} · Segments', updated: '2026-12-16',
    q: { en: 'Can I save a few rows and drop them into other running orders?', de: 'Kann ich einige Zeilen speichern und in andere {{runsOfShow}} einfügen?' },
    a: {
      en: 'Yes, as a segment, if {{runOfShow}} is turned on for your workspace and you can edit it. Hover a row and tick the box at its left, or hold Shift to pick a range, then choose Save as segment in the bar below the grid and give it a name. A segment holds up to 30 rows and never {{artist}} links. To use one, open the menu of the row it should follow and choose From the library, pick the segment and choose Insert. The rows are a copy: they carry a From library tag until someone edits them, and changing or deleting the segment later never touches them. Settings, {{RunOfShow}}, Library lists your segments to rename or delete.',
      de: 'Ja, als Baustein, wenn der {{runOfShow}} für deinen Arbeitsbereich eingeschaltet ist und Du ihn bearbeiten kannst. Fahre über eine Zeile und setze links den Haken, oder halte Umschalt für einen Bereich, wähle dann Als Baustein speichern in der Leiste unter dem Plan und gib einen Namen ein. Ein Baustein fasst bis zu 30 Zeilen und nie Verknüpfungen zu {{artists}}. Zum Einfügen öffnest Du das Menü der Zeile, nach der er stehen soll, wählst Aus der Bibliothek, dann den Baustein und Einfügen. Die Zeilen sind eine Kopie: Sie tragen die Markierung Aus der Bibliothek, bis jemand sie bearbeitet, und spätere Änderungen am Baustein oder sein Löschen ändern sie nie. Unter Einstellungen, {{runOfShow}}, Bibliothek kannst Du Bausteine umbenennen oder löschen.',
    },
  },
  {
    id: 'P4.17', role: 'producer', stage: 4, status: 'new', surface: '{{RunOfShow}} · Live', updated: '2026-12-16',
    q: { en: 'How do I call the {{show}} live from the {{runOfShow}}?', de: 'Wie mache ich das Calling live aus dem {{runOfShow}}?' },
    a: {
      en: "This applies only if {{runOfShow}} is turned on for your workspace, and you need the right to edit it. Choose Go live to start calling the {{show}}: a live bar takes the place of the plan at the top, with a countdown for the current row, the projected end and whether you are running ahead or behind. Next and Back move between timed items and skip sections, notes and rows left out of timing. Pause stops the clock. End {{show}} sits in the bar's ··· menu with the key hints, and stops the clock for everyone once you confirm. On the last row, Next becomes End {{show}}, with the same confirm. The bar stays at the top while you scroll, with the column labels under it, and the sheet follows the current row each time you call Next or Back. If you scroll the current row out of sight, it docks under the bar with Back to row. On any day other than the {{showDate}}, Go live asks first and runs as a rehearsal: its times are not kept unless you untick Don't keep the times from this run, and ahead or behind is measured against the planned row lengths, since the day has no start time of its own. On a phone you get a full screen layout with large buttons, and View sheet opens the whole sheet. One person calls at a time. Other editors see the live bar with Take over calling, and a note when the caller's screen stops answering. To see a column's text in the current row while calling, open that column's menu and pick Show while calling. The current row then holds its first three lines, and Read all opens the rest. Editing stays on while live.",
      de: 'Das gilt nur, wenn der {{runOfShow}} für deinen Arbeitsbereich eingeschaltet ist und du das Recht zum Bearbeiten hast. Wähle Live gehen, um das Calling zu starten: Oben ersetzt eine Live-Leiste den Plan, mit einem Countdown für die aktuelle Zeile, dem voraussichtlichen Ende und ob du vor oder hinter Plan liegst. Weiter und Zurück springen zwischen gezählten Punkten und überspringen Abschnitte, Notizen und Zeilen, die aus der Zeitrechnung genommen sind. Pausieren hält die Uhr an. {{Show}} beenden steckt mit den Tastenhinweisen im Menü ··· der Leiste und stoppt die Uhr nach einer Rückfrage für alle. In der letzten Zeile wird Weiter zu {{Show}} beenden, mit derselben Rückfrage. Die Leiste bleibt beim Scrollen oben, mit den Spaltennamen darunter, und die Ansicht folgt der aktuellen Zeile bei jedem Weiter oder Zurück. Scrollst du die aktuelle Zeile aus dem Blick, dockt sie unter der Leiste an, mit Zur Zeile. An jedem anderen Tag als am geplanten Tag fragt Live gehen zuerst nach und läuft als Probe: Die Zeiten werden nicht behalten, außer du entfernst den Haken bei Zeiten dieses Durchlaufs nicht behalten. Vor oder hinter Plan misst sich dann an den geplanten Längen der Zeilen, weil der Tag keine eigene Startzeit hat. Auf dem Handy bekommst du eine Vollbildansicht mit großen Tasten, und Ablauf ansehen öffnet den ganzen {{runOfShow}}. Es macht immer nur eine Person das Calling. Andere mit Bearbeitungsrecht sehen die Live-Leiste mit Calling übernehmen und einen Hinweis, wenn der Bildschirm der Person am Calling nicht mehr antwortet. Damit der Text einer Spalte beim Calling in der aktuellen Zeile erscheint, öffne das Menü der Spalte und wähle Beim Calling zeigen: Die aktuelle Zeile zeigt die ersten drei Zeilen, und Alles zeigen öffnet den Rest. Bearbeiten bleibt während des Callings möglich.',
    },
  },
  {
    id: 'R3.7', role: 'artist', stage: 3, status: 'new', surface: 'Dashboard · Up next, Availability · {{RunOfShow}} link', updated: '2026-12-16',
    q: { en: 'Can I see the running order of a {{showDate}} I am booked on?', de: 'Kann ich den {{runOfShow}} sehen, wenn ich gebucht bin?' },
    a: {
      en: 'This applies only if {{runOfShow}} is turned on for your workspace and your organization lets booked {{artists}} read it. Once you are booked on a {{showDate}}, including after you said yes but before it is confirmed, you can read its running order: each item with its start time and length, and the rows that name you. It is read only. Your dashboard puts the next one under Up next, with the time you are on and Open {{runOfShow}}. On Availability, a booked {{showDate}} with a running order has a {{RunOfShow}} link, with the time you are on, in the All {{showDates}} list and on the card of the day you pick in the calendar.',
      de: 'Das gilt nur, wenn der {{runOfShow}} für deinen Arbeitsbereich eingeschaltet ist und deine Organisation gebuchten {{artists}} das Lesen erlaubt. Sobald du gebucht bist, auch nachdem du zugesagt hast und bevor die Buchung bestätigt ist, kannst du den {{runOfShow}} lesen: jeden Punkt mit Startzeit und Länge und die Zeilen, in denen du genannt wirst. Er ist nur lesbar. Den nächsten zeigt dir dein Dashboard unter Als Nächstes, mit der Zeit, zu der du dran bist, und {{runOfShow}} öffnen. Unter Verfügbarkeit hat jeder gebuchte Eintrag mit {{runOfShow}} einen Link {{runOfShow}} mit der Zeit, zu der du dran bist: in der Liste Alle {{showDates}} und auf der Karte des Tags, den du im Kalender wählst.',
    },
  },
  {
    id: 'P4.18', role: 'producer', stage: 4, status: 'new', surface: '{{RunOfShow}} · Follow and timer', updated: '2026-12-17',
    q: { en: 'Who sees which row is on while the {{show}} is live, and what is a timer link?', de: 'Wer sieht, welche Zeile gerade dran ist, und was ist ein Timer-Link?' },
    a: {
      en: 'This applies only if {{runOfShow}} is turned on for your workspace. While the {{show}} is live, everyone who can read the running order sees the row that is on now and its countdown. On the date, the {{RunOfShow}} tab lists the last row done, the current row and the next two. The full view adds Jump to now and a footer that tells you whether the {{show}} runs ahead or behind. Share links name the row that is on and, unless the link hides Time and Length, its countdown. Done rows carry their planned length, never the times from the live log. Open timer, in the live bar and on the tab, opens a full screen speaker timer for a presenter or a stage monitor, with a big countdown, the next title, a warning in the last minute and a count up when the row runs over. In Share, choose Timer as the link type to share just that: it carries the {{show}} name, the date, the session times and the titles of timed rows with the countdown, never other columns, cells, venue or {{artists}}, and only the countdown when Title is hidden. Pages refresh every few seconds while the {{show}} is live and every 30 seconds otherwise, and say Reconnecting when they lose the connection.',
      de: 'Das gilt nur, wenn der {{runOfShow}} für deinen Arbeitsbereich eingeschaltet ist. Solange der {{runOfShow}} live läuft, sieht jede Person, die den {{runOfShow}} lesen kann, die Zeile, die gerade dran ist, und ihren Countdown. Am Termin zeigt der Tab {{runOfShow}} die zuletzt erledigte Zeile, die aktuelle und die nächsten zwei. Die Gesamtansicht bringt zusätzlich Zu jetzt springen und eine Fußzeile, die zeigt, ob der Ablauf vor oder hinter Plan liegt. Freigabelinks zeigen die Zeile, die dran ist, und, außer der Link blendet Zeit und Länge aus, ihren Countdown. Erledigte Zeilen zeigen ihre geplante Länge, nie die Zeiten aus dem Live-Protokoll. Timer öffnen, in der Live-Leiste und im Tab, öffnet einen Sprecher-Timer im Vollbild für Moderation oder Bühnenmonitor, mit großem Countdown, dem nächsten Titel, einer Warnung in der letzten Minute und einem Hochzählen, wenn die Zeile überzieht. Wähle unter Teilen als Linktyp Timer, um nur das zu teilen: Er zeigt den {{Show}}-Namen, das Datum, die Session-Zeiten und die Titel der gezählten Zeilen mit dem Countdown, nie andere Spalten, Zellen, Spielort oder {{artists}}, und nur den Countdown, wenn Titel ausgeblendet ist. Die Seiten aktualisieren sich, solange der {{runOfShow}} live läuft, alle paar Sekunden, sonst alle 30 Sekunden, und zeigen Verbindung wird wiederhergestellt, wenn die Verbindung abbricht.',
    },
  },
  {
    id: 'P4.19', role: 'producer', stage: 4, status: 'new', surface: '{{RunOfShow}} · Actual vs plan', updated: '2026-12-21',
    q: { en: 'How do I see what really happened after the {{show}}?', de: 'Wie sehe ich hinterher, was wirklich passiert ist?' },
    a: {
      en: 'This applies only if {{runOfShow}} is turned on for your workspace, and only admins and {{roleProducer}} see it. Once a {{showDate}} has a finished run, a switch next to the header offers Plan and Actual vs plan. It is not there while the {{show}} is live or paused, and it opens on Plan. Actual vs plan lists each row with its planned start, when it really started, its planned length, how long it took and the difference. A row that ran over is amber, so overruns stand out; early is grey, and anything within 10 seconds of the plan says On time. A row the caller stepped through in under 10 seconds says Skipped instead of early. A line at the top says how the run went, for example Ran 5:10 over plan, which row took the most and how many rows ran over or were skipped. Below it, a summary tells when the {{show}} started and ended against the plan, its length and the longest overrun. The times come from the Next presses while the {{show}} was live and never change afterwards, even if you edit the row. A row you went Back to counts both plays. Each run counts as a performance or a rehearsal, by the day it started. Rehearsals whose times were not kept are not listed, and with more than one run you pick which one to look at. The latest run says who called it. Rows that were played but are no longer in the running order sit at the end, marked Removed. {{Artists}} never see actual times. Export with actual times gives the table as you see it, as a PDF or a CSV file with Actual in the file name.',
      de: 'Das gilt nur, wenn der {{runOfShow}} für deinen Arbeitsbereich eingeschaltet ist, und nur Admins und das {{roleProducer}} sehen es. Sobald ein beendeter Durchlauf vorliegt, bietet ein Schalter neben dem Kopf Plan und Ist gegen Plan an. Er fehlt, solange live angesagt wird oder pausiert ist, und öffnet auf Plan. Ist gegen Plan listet jede Zeile mit geplantem Beginn, tatsächlichem Beginn, geplanter Länge, Gedauert und Abweichung. Eine Zeile, die überzogen hat, ist gelb, damit Überziehungen auffallen; früher ist grau, und alles innerhalb von 10 Sekunden um den Plan heißt Pünktlich. Eine Zeile, durch die in weniger als 10 Sekunden weitergeklickt wurde, heißt Übersprungen statt früher. Eine Zeile oben sagt, wie der Durchlauf lief, zum Beispiel Lief 5:10 länger als geplant, welche Zeile am meisten gebraucht hat und wie viele Zeilen überzogen haben oder übersprungen wurden. Darunter zeigt eine Zusammenfassung, wann begonnen und geendet wurde, verglichen mit dem Plan, die Gesamtlänge und die längste Überziehung. Die Zeiten stammen von den Weiter-Klicks, während live gespielt wurde, und ändern sich danach nie, auch wenn du die Zeile bearbeitest. Eine Zeile, zu der du mit Zurück gegangen bist, zählt beide Male. Jeder Durchlauf zählt je nach Starttag als {{Show}} oder als Probe. Proben, deren Zeiten nicht behalten wurden, werden nicht gelistet, und bei mehreren Durchläufen wählst du, welchen du ansiehst. Der neueste Durchlauf nennt, wer angesagt hat. Zeilen, die gespielt wurden, aber nicht mehr im {{runOfShow}} stehen, stehen am Ende mit dem Hinweis Entfernt. {{Artists}} sehen nie Ist-Zeiten. Mit Ist-Zeiten exportieren gibt die Tabelle so aus, wie du sie siehst, als PDF oder CSV-Datei mit Actual im Dateinamen.',
    },
  },
  {
    id: 'P4.20', role: 'producer', stage: 4, status: 'new', surface: 'Lists · Columns', updated: '2026-12-21',
    q: { en: 'Some columns disappeared from a list. How do I get them back?', de: 'In einer Liste fehlen Spalten. Wie hole ich sie zurück?' },
    a: {
      en: 'When a list is too narrow, it hides less important columns so the names stay readable. A chip at the end of the header, like +2 columns, says how many are hidden. Click it, or the Columns button above the list, and tick the ones you want. Your choice is saved on this device and wins at every width. Reset brings back the automatic layout.',
      de: 'Wenn eine Liste zu schmal ist, blendet sie weniger wichtige Spalten aus, damit die Namen lesbar bleiben. Ein Chip am Ende der Kopfzeile, zum Beispiel +2 Spalten, zeigt, wie viele ausgeblendet sind. Klick darauf oder auf den Button Spalten über der Liste und hake an, was du sehen willst. Deine Wahl wird auf diesem Gerät gespeichert und gilt bei jeder Breite. Zurücksetzen stellt das automatische Layout wieder her.',
    },
  },
  {
    id: 'P4.21', role: 'producer', stage: 4, status: 'new', surface: '{{RunOfShow}} · Focus and columns', updated: '2026-12-21',
    q: { en: 'How do I see only what matters to one department or person, and move a column?', de: 'Wie sehe ich nur, was eine Abteilung oder Person betrifft, und wie verschiebe ich eine Spalte?' },
    a: {
      en: 'This applies only if {{runOfShow}} is turned on for your workspace. The bar under the plan numbers draws each section sized by its length; click a section to jump to it. In the editor, Focus next to the plan numbers picks one column, such as Lights: it moves next to Title, and rows with nothing in it fade back. On the {{RunOfShow}} tab of a {{showDate}}, Focus picks one person: their rows light up and a line sums up when they are on. Focus only changes your own view and is remembered on this device. To move a column for everyone, drag its header by the dotted grabber, or focus the grabber and use Space and the arrow keys. Time, Length and Title stay in place.',
      de: 'Das gilt nur, wenn der {{runOfShow}} für deinen Arbeitsbereich eingeschaltet ist. Der Balken unter den Planzahlen zeigt jeden Abschnitt nach seiner Länge; klick auf einen Abschnitt, um dorthin zu springen. Im Editor wählt Fokus neben den Planzahlen eine Spalte, zum Beispiel Licht: Sie rückt neben den Titel, und Zeilen ohne Eintrag darin treten zurück. Im Tab {{runOfShow}} eines Termins wählt Fokus eine Person: Ihre Zeilen werden hervorgehoben, und eine Zeile fasst zusammen, wann sie dran ist. Fokus ändert nur deine eigene Ansicht und wird auf diesem Gerät gemerkt. Um eine Spalte für alle zu verschieben, zieh ihren Kopf am gepunkteten Griff, oder setz den Fokus auf den Griff und nutze Leertaste und Pfeiltasten. Zeit, Länge und Titel bleiben an ihrem Platz.',
    },
  },
  {
    id: 'P4.22', role: 'producer', stage: 4, status: 'new', surface: '{{RunOfShow}} · To check', updated: '2026-12-21',
    q: { en: 'What does the amber "to check" chip in the {{runOfShow}} mean?', de: 'Was bedeutet der gelbe Hinweis "zu prüfen" im {{runOfShow}}?' },
    a: {
      en: 'This applies only if {{runOfShow}} is turned on for your workspace, and only people who can edit see it. Next to the plan pill, a chip such as 3 to check counts what needs a look: someone on a row whose booking was cancelled (red), rows that run past the planned end, an item with a length of 0:00, an item without a title, and someone booked on the date but linked to no row. Click it for the list; each line jumps to its row, and rows with a problem have a coloured edge on the left. Fix the row and the line goes away. Nothing in the list blocks sharing, exporting or going live, and it is hidden while live.',
      de: 'Das gilt nur, wenn der {{runOfShow}} für deinen Arbeitsbereich eingeschaltet ist, und nur wer bearbeiten darf, sieht ihn. Neben der Plan-Anzeige zählt ein Hinweis wie 3 zu prüfen, was einen Blick braucht: jemand in einer Zeile, dessen Buchung storniert wurde (rot), Zeilen, die über das geplante Ende laufen, ein Eintrag mit der Länge 0:00, ein Eintrag ohne Titel und jemand, der an diesem Termin gebucht, aber mit keiner Zeile verknüpft ist. Klick darauf für die Liste; jede Zeile springt zu ihrer Stelle, und Zeilen mit einem Problem haben links einen farbigen Rand. Behebst du es, verschwindet der Eintrag. Nichts davon blockiert Teilen, Exportieren oder Live gehen, und im Live-Modus ist es ausgeblendet.',
    },
  },
  {
    id: 'R4.7', role: 'artist', stage: 4, status: 'new', surface: 'My bookings · Columns', updated: '2026-12-21',
    q: { en: 'Some columns disappeared from the list. How do I get them back?', de: 'In der Liste fehlen Spalten. Wie hole ich sie zurück?' },
    a: {
      en: 'When the list is too narrow, it hides less important columns so the names stay readable. A chip at the end of the header, like +2 columns, says how many are hidden. Click it, or the Columns button above the list, and tick the ones you want. Your choice is saved on this device and wins at every width. Reset brings back the automatic layout.',
      de: 'Wenn die Liste zu schmal ist, blendet sie weniger wichtige Spalten aus, damit die Namen lesbar bleiben. Ein Chip am Ende der Kopfzeile, zum Beispiel +2 Spalten, zeigt, wie viele ausgeblendet sind. Klick darauf oder auf den Button Spalten über der Liste und hake an, was du sehen willst. Deine Wahl wird auf diesem Gerät gespeichert und gilt bei jeder Breite. Zurücksetzen stellt das automatische Layout wieder her.',
    },
  },
  {
    id: 'R3.8', role: 'artist', stage: 3, status: 'new', surface: '{{RunOfShow}} · Live', updated: '2026-12-21',
    q: { en: 'Can I follow the {{show}} live from the running order?', de: 'Kann ich den Ablauf live im {{runOfShow}} verfolgen?' },
    a: {
      en: 'This applies only if {{runOfShow}} is turned on for your workspace and your organization lets booked {{artists}} read it. While the {{show}} is live, the running order on your {{showDate}} marks which row is on now and its countdown, on the {{RunOfShow}} tab and in the full view. Jump to now takes you back to the current row after you scrolled away, and the footer tells you whether the {{show}} runs ahead or behind. Your next moment says when you are due, counted from the current row. Open timer opens a full screen countdown. Before the {{show}} starts, the full view says when you are on first, and Only my rows narrows the sheet to your rows. Your rows have a coloured edge on the left. You never see the times the caller recorded: finished rows give their planned length. The page refreshes every few seconds while the {{show}} is live. On a phone the full view lists the rows as cards, with a band on top that holds the countdown, what is up next, your next row, whether it runs ahead or behind, when it ends about and Open timer. Your rows are tagged You.',
      de: 'Das gilt nur, wenn der {{runOfShow}} für deinen Arbeitsbereich eingeschaltet ist und deine Organisation gebuchten {{artists}} das Lesen erlaubt. Solange der {{runOfShow}} live läuft, zeigt er für deinen Termin, welche Zeile gerade dran ist, und ihren Countdown, im Tab {{runOfShow}} und in der Gesamtansicht. Zu jetzt springen bringt dich zur aktuellen Zeile zurück, wenn du weggescrollt hast, und die Fußzeile zeigt, ob der Ablauf vor oder hinter Plan liegt. Dein nächster Einsatz zeigt, wann du dran bist, gerechnet ab der aktuellen Zeile. Timer öffnen öffnet einen Countdown im Vollbild. Bevor es losgeht, zeigt die Gesamtansicht, wann du zuerst dran bist, und Nur meine Zeilen zeigt nur deine Zeilen. Deine Zeilen haben links einen farbigen Rand. Die Zeiten, die die Person am Calling aufgezeichnet hat, siehst du nie: Beendete Zeilen zeigen ihre geplante Länge. Die Seite aktualisiert sich alle paar Sekunden, solange der {{runOfShow}} live läuft. Auf dem Handy zeigt die Gesamtansicht die Zeilen als Karten, oben ein Band mit dem Countdown, dem, was als Nächstes kommt, deiner nächsten Zeile, ob es vor oder hinter Plan liegt, wann es ungefähr endet, und Timer öffnen. Deine Zeilen tragen das Zeichen Du.',
    },
  },
  {
    id: 'A3.29', role: 'admin', stage: 3, status: 'new', surface: 'Settings, Organization', updated: '2026-12-18',
    q: { en: 'How do I choose the Sports workspace type?', de: 'Wie wähle ich den Arbeitsbereich-Typ Sport?' },
    a: {
      en: 'Open Settings, then Organization, and choose Sports under Workspace type. In Sports the app calls things games, seasons, rosters and contractors, and the emails and the PDFs of your {{hireOrders}} follow. A new Sports workspace also starts with a sport starter catalog instead of the theatre one. Switching changes only the words, never your data, and you can switch back at any time.',
      de: 'Öffne Einstellungen, dann Organisation, und wähle unter Arbeitsbereich-Typ den Eintrag Sport. In Sport heißen die Dinge Spiele, Saisons, Kader und Auftragnehmer, und die E-Mails und die PDFs deiner {{hireOrders}} folgen. Ein neuer Sport-Arbeitsbereich startet außerdem mit einem Sport-Startkatalog statt des Theaterkatalogs. Ein Wechsel ändert nur die Wörter, nie deine Daten, und du kannst jederzeit zurückwechseln.',
    },
  },
] as const;
