// The sample company's words: names, and text that reads like the real thing
// in English, German and Spanish. All of it is invented.

import type { Random } from "./kit";

export type Lang = "en" | "de" | "es";

export const FIRST = (
  "Aisha Anders Anna Arjun Beatriz Björn Carla Chidi Clara Daniel Dávid Diego Elif Emma Erik Esra Eva Farid Fatima Ferdinand Freya Gabriel Greta Hana Hannes Hugo Ida Imran Ingrid " +
  "Isabel Ivo Jakub Jana Jonas José Julia Kai Karin Katarzyna Kofi Lars Lea Leon Linh Louis Lukas Maja Malte Manuel Maren Mateo Maya Miguel Milan Nadia Nikolai Nina Noé Olga " +
  "Omar Pablo Paula Pilar Rafael Renata Rosa Ruben Sanne Sára Silke Sofía Stefan Svenja Tariq Theo Tilda Timo Uwe Valentina Vera Viktor Wanda Xavi Yara Yusuf Zoë"
).split(" ");
export const LAST = (
  "Abbott Acosta Ahlers Álvarez Andersson Aydın Bachmann Barlow Becker Bergström Bianchi Böhm Castro Çelik Cho Dahl Delgado Dietrich Dubois Eriksen Espinoza Falk Ferrer Fischer " +
  "Fuchs Gallagher Garcés Gruber Günther Haas Hansen Hartley Herrera Hofmann Ibáñez Jansen Jensen Kaya Keller Kessler Köhler Kowalski Krüger Lange Larsson Lehmann López Lund " +
  "Mahler Marsh Méndez Meyer Moreau Müller Navarro Neumann Novak Nuñez Obi O’Connell Ortega Öztürk Patel Peña Pfeiffer Quinn Ramos Reuter Richter Rojas Roth Ruiz Sauer Schäfer " +
  "Schröder Serrano Silva Sommer Steiner Šimek Tanaka Thiele Torres Ünal Vargas Vega Voss Wagner Walsh Weiß Winkler Yıldız Zapata Ziegler"
).split(" ");

/** "Jürgen O’Connell" → "juergen.oconnell": an address anyone could type. */
export function handle(name: string): string {
  const swap: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", ß: "ss", ø: "o", ı: "i", æ: "ae" };
  return name
    .toLowerCase()
    .replace(/[äöüßøıæ]/g, (c) => swap[c])
    .normalize("NFD")
    .replace(/[^a-z0-9 ]/g, "")
    .trim()
    .replace(/ +/g, ".");
}
export const slug = (s: string) => handle(s).replace(/\./g, "-").slice(0, 70).replace(/-+$/, "");

// --- Documents ------------------------------------------------------------------------------

const SUBJECTS: Record<Lang, string[]> = {
  en: "the torque bench|the climate chamber|the label printer|line 3|the test rack|the gauge cabinet|the loading dock|the spare parts store|the pressure sensor PX-40|the flow meter FM-12|the data logger|the shift planner|the badge reader|the clean room|the calibration file|the customer archive|the supplier portal|the backup server".split("|"),
  de: "der Drehmomentprüfstand|die Klimakammer|der Etikettendrucker|die Linie 3|das Prüfregal|der Messmittelschrank|die Laderampe|das Ersatzteillager|der Drucksensor PX-40|der Datenlogger|der Schichtplan|der Reinraum|die Kalibrierakte|das Lieferantenportal".split("|"),
  es: "el banco de par|la cámara climática|la impresora de etiquetas|la línea 3|el armario de galgas|el muelle de carga|el almacén de repuestos|el sensor de presión PX-40|el registrador de datos|la sala limpia|el archivo de calibración|el portal de proveedores".split("|"),
};
const SENTENCES: Record<Lang, string[]> = {
  en: [
    "Before you start, check that % is switched on and has been warm for at least ten minutes.",
    "If % shows a red light, stop, write down the number on the display and call the shift lead.",
    "We moved % in spring, so older photos may show it in another place.",
    "Only people who have had the induction may open % on their own.",
    "Each reading goes into the log the same day, even when nothing is wrong.",
    "Two people sign: the one who did the work and the one who checked it.",
    "The usual cause is a loose cable behind %, and it takes a minute to rule out.",
    "Write the serial number down as it is printed, with the dashes.",
    "Anything that leaves the building needs a delivery note, a photo and a name.",
    "When in doubt, leave % as it is and ask; nobody minds a question.",
    "The supplier answers within two working days, sooner when you quote the order number.",
    "Keep % at 21 °C ± 2; outside that range the results can’t be used.",
    "This replaces the sheet that used to hang next to %.",
    "For a customer visit, book % at least a week ahead.",
    "The figures below were measured over four weeks and are rounded to the nearest half percent.",
    "Afterwards, switch % off at the wall, not at the front panel.",
    "Spare seals are in the second drawer and are counted on the first Monday of the month.",
    "If you changed anything, say so here: the next person reads this page first.",
  ],
  de: [
    "Bevor Sie beginnen: % muss eingeschaltet und mindestens zehn Minuten warm sein.",
    "Zeigt % ein rotes Licht, bitte anhalten, die Nummer notieren und die Schichtleitung anrufen.",
    "Jede Messung wird am selben Tag eingetragen, auch wenn nichts auffällt.",
    "Es unterschreiben zwei Personen: wer die Arbeit gemacht und wer sie geprüft hat.",
    "Häufigste Ursache ist ein loses Kabel; das lässt sich in einer Minute ausschließen.",
    "Die Seriennummer bitte genau so abschreiben, wie sie aufgedruckt ist.",
    "Im Zweifel nichts verändern und nachfragen – niemand nimmt eine Frage übel.",
    "Außerhalb von 21 °C ± 2 sind die Ergebnisse nicht verwertbar.",
    "Diese Seite ersetzt den Aushang, der früher daneben hing.",
    "Für Kundenbesuche bitte mindestens eine Woche vorher reservieren.",
  ],
  es: [
    "Antes de empezar, compruebe que % esté encendido y lleve al menos diez minutos en marcha.",
    "Si % muestra una luz roja, deténgase, anote el número de la pantalla y avise al jefe de turno.",
    "Cada lectura se registra el mismo día, aunque todo esté bien.",
    "Firman dos personas: quien hizo el trabajo y quien lo revisó.",
    "La causa más frecuente es un cable suelto, y se descarta en un minuto.",
    "Anote el número de serie tal como está impreso, con los guiones.",
    "En caso de duda, no toque nada y pregunte.",
    "Esta página sustituye a la hoja que colgaba al lado.",
  ],
};
const HEADINGS: Record<Lang, string[]> = {
  en: "Before you start|What you need|Step by step|If something goes wrong|Who to ask|What changed|Limits and tolerances|Safety|Cleaning|Spare parts|Records we keep|Background".split("|"),
  de: "Vorbereitung|Was Sie brauchen|Schritt für Schritt|Wenn etwas schiefgeht|Ansprechpartner|Änderungen|Grenzwerte|Sicherheit|Reinigung|Nachweise".split("|"),
  es: "Antes de empezar|Qué necesita|Paso a paso|Si algo falla|A quién preguntar|Cambios|Límites|Seguridad|Limpieza|Registros".split("|"),
};
const TITLES: Record<Lang, string[]> = {
  en: "How to use %|Calibrating %|Cleaning %|% at a glance|When % stops|Who looks after %|Ordering parts for %|% for new starters|Moving %|Checks on %".split("|"),
  de: "Anleitung: %|Kalibrierung: %|Reinigung: %|Störung: %|Übersicht: %|Zuständigkeit: %|Prüfplan: %".split("|"),
  es: "Cómo usar %|Calibración: %|Limpieza: %|Si falla %|Resumen: %|Repuestos: %".split("|"),
};

const fill = (r: Random, lang: Lang, s: string) => s.replaceAll("%", r.pick(SUBJECTS[lang]));

export const sentence = (r: Random, lang: Lang) => fill(r, lang, r.pick(SENTENCES[lang]));
export const paragraph = (r: Random, lang: Lang, n = r.int(2, 5)) => Array.from({ length: n }, () => sentence(r, lang)).join(" ");
export const heading = (r: Random, lang: Lang) => r.pick(HEADINGS[lang]);
export function docTitle(r: Random, lang: Lang): string {
  const t = fill(r, lang, r.pick(TITLES[lang]));
  return t[0].toUpperCase() + t.slice(1);
}

/** A page of a few sections with lists and a table here and there. */
export function page(r: Random, lang: Lang, sections = r.int(2, 6)): string {
  const out = [paragraph(r, lang)];
  for (const h of r.some(HEADINGS[lang], sections)) {
    out.push(`## ${h}`, paragraph(r, lang));
    if (r.chance(0.35)) out.push(Array.from({ length: r.int(3, 6) }, (_, i) => `${r.chance(0.5) ? `${i + 1}.` : "-"} ${sentence(r, lang)}`).map((l) => l.replace(/^\d+\./, "-")).join("\n"));
    if (r.chance(0.2)) out.push(["| Nr. | Value | Checked |", "| --- | --- | --- |", ...Array.from({ length: r.int(2, 12) }, (_, i) => `| ${i + 1} | ${(r.int(100, 999) / 10).toFixed(1)} | ${r.pick(["✓", "–", "✓ 👍"])} |`)].join("\n"));
  }
  return out.join("\n\n");
}

// --- Tickets ----------------------------------------------------------------------------------

export interface Issue {
  /** The team that gets it: a key of company.ts TEAMS. */
  team: "it" | "people" | "facilities" | "customers" | "service";
  category: string;
  sub: string;
  /** Request type by slug, when it came in through a form. */
  type?: string;
  lang?: Lang;
  tags?: string[];
  subject: string;
  body: string;
  answer: string;
}

// % is a room, a model or an order number (see ticketText).
export const ISSUES: Issue[] = [
  { team: "it", category: "Hardware", sub: "Laptop", type: "new-laptop", tags: ["laptop"], subject: "Laptop won’t charge, % ", body: "My laptop only charges when I hold the plug at an angle. It started yesterday after a meeting in %.", answer: "Thanks for writing. Please bring it to the IT desk, we have a spare charger and can swap the port the same day." },
  { team: "it", category: "Hardware", sub: "Monitor", tags: ["screen"], subject: "Second screen flickers in %", body: "The left screen flickers every few seconds. I tried another cable, no change.", answer: "That model has a known fault. We ordered a replacement and will bring it to your desk." },
  { team: "it", category: "Network", sub: "Wi-Fi", tags: ["wifi"], subject: "No Wi-Fi in %", body: "Since this morning none of us in % can connect. Phones work on mobile data only.", answer: "The access point there had lost its power. It is back; please try again and tell us if it drops." },
  { team: "it", category: "Accounts", sub: "Password", tags: ["sign-in"], subject: "Locked out after the holidays", body: "I tried my old password too often and now the account is locked. I need the order list today.", answer: "I have unlocked it. Please sign in once and choose a new password; the link works for an hour." },
  { team: "it", category: "Accounts", sub: "Access", type: "access", tags: ["access"], subject: "Access to the calibration archive %", body: "I took over from a colleague and need to read the calibration archive. My manager agrees.", answer: "Your manager approved it, so I have added you. Sign out and in once to see it." },
  { team: "it", category: "Software", sub: "CAD", tags: ["cad", "licence"], subject: "CAD says no free licence 😕", body: "The drawing program says all licences are in use, but only four of us are working with it.", answer: "Two licences were held by a computer that was switched off. I have freed them." },
  { team: "it", category: "Hardware", sub: "Printer", lang: "de", tags: ["drucker"], subject: "Drucker in % druckt nur leere Seiten", body: "Guten Morgen, der Drucker in % gibt seit heute früh nur leere Seiten aus. Toner ist laut Anzeige voll. Viele Grüße", answer: "Guten Tag, die Trommel war verschlissen. Wir haben sie getauscht, die Testseite sieht gut aus." },
  { team: "it", category: "Network", sub: "VPN", lang: "de", tags: ["vpn"], subject: "VPN trennt alle paar Minuten die Verbindung", body: "Im Homeoffice bricht das VPN etwa alle fünf Minuten ab. Betroffen ist auch das Zeiterfassungsprogramm. Können Sie helfen?", answer: "Bitte einmal das neue Profil laden, es liegt im Firmenportal. Danach sollte die Verbindung halten." },
  { team: "it", category: "Accounts", sub: "Access", lang: "es", tags: ["acceso"], subject: "No puedo entrar en la carpeta de compras", body: "Hola, desde el lunes no puedo abrir la carpeta de compras. Me sale «acceso denegado». ¿Me podéis ayudar? ¡Gracias!", answer: "Hola, faltaba un permiso después del cambio de departamento. Ya está corregido; cierra la sesión y vuelve a entrar." },
  { team: "people", category: "Leave", sub: "Holiday", type: "leave", tags: ["leave"], subject: "Carry over five days of leave", body: "I could not take five days last year because of the audit. Can they move to this year?", answer: "Yes, with your manager’s agreement they can be taken until the end of March. I have noted it." },
  { team: "people", category: "Payroll", sub: "Payslip", tags: ["payroll"], subject: "Payslip shows the wrong tax class", body: "My payslip for last month still shows the old tax class. I sent the form in time.", answer: "You are right, the form came after the run had closed. It will be corrected with the next payslip." },
  { team: "people", category: "Leave", sub: "Parental", lang: "de", tags: ["elternzeit"], subject: "Elternzeit: welche Unterlagen brauche ich?", body: "Wir erwarten im Sommer unser zweites Kind 🎉 und ich möchte ab der Geburt zwei Monate Elternzeit nehmen. Was muss ich einreichen?", answer: "Herzlichen Glückwunsch! Ein formloser Antrag genügt, spätestens sieben Wochen vorher. Das Formular habe ich angehängt." },
  { team: "people", category: "Joining and leaving", sub: "Certificate", tags: ["letter"], subject: "Letter for my landlord", body: "My new landlord asks for a letter that says I work here and since when. Who writes those?", answer: "We do. It is attached; tell me if they want the salary on it as well, then I need your written agreement." },
  { team: "facilities", category: "Building", sub: "Heating", tags: ["heating"], subject: "Too cold in %", body: "It is 17 degrees in % this morning and the radiator stays cold. Three of us are sitting in coats.", answer: "The valve was stuck. It is warm again, please give it an hour." },
  { team: "facilities", category: "Building", sub: "Room", type: "room-event", tags: ["room"], subject: "Room for a customer visit, %", body: "We expect six people and need a screen, water and a flip chart.", answer: "Booked, and the screen is set up. Coffee comes at ten." },
  { team: "facilities", category: "Building", sub: "Lighting", lang: "de", tags: ["licht"], subject: "Licht in % geht ständig aus", body: "Der Bewegungsmelder in % schaltet das Licht nach zwei Minuten ab, auch wenn jemand am Tisch sitzt.", answer: "Der Melder war falsch ausgerichtet. Wir haben ihn gedreht und die Zeit auf zwanzig Minuten gestellt." },
  { team: "facilities", category: "Keys and badges", sub: "Badge", type: "badge", tags: ["badge"], subject: "Lost my badge somewhere between home and %", body: "I think I lost it on the tram. Please block it. What do I need to get a new one?", answer: "It is blocked. Come to reception with any photo ID, a new one takes five minutes." },
  { team: "customers", category: "Orders", sub: "Delivery", tags: ["delivery"], subject: "Order % has not arrived", body: "Our order % was due last Thursday. The tracking page has not changed since. Could you check, please?", answer: "The parcel was held at the depot. It leaves today and should be with you tomorrow by noon." },
  { team: "customers", category: "Orders", sub: "Invoice", tags: ["invoice"], subject: "Invoice % names the wrong company", body: "The invoice was made out to our old name. Our accountant needs a corrected one before the end of the year.", answer: "Here is the corrected invoice. The old one is cancelled, so please pay only this one." },
  { team: "customers", category: "Products", sub: "Question", lang: "es", tags: ["producto"], subject: "¿El medidor FM-12 sirve para aceite?", body: "Buenos días, ¿se puede usar el medidor de caudal FM-12 con aceite hidráulico a 60 °C? No lo encuentro en la ficha técnica.", answer: "Buenos días, sí, hasta 80 °C con las juntas de Viton. Le adjunto la ficha actualizada." },
  { team: "customers", category: "Products", sub: "Question", tags: ["datasheet"], subject: "Certificate for a PX-40 from 2019", body: "We need the calibration certificate for a PX-40 we bought in 2019. The serial number is on the photo.", answer: "I found it in the archive and attached it. New certificates can be ordered from the same page." },
  { team: "service", category: "Repairs", sub: "Sensor", type: "repair", tags: ["repair"], subject: "PX-40 drifts by 0.4 bar at the %", body: "The sensor read 0.4 bar too high at the last three checks. We need it for a job next week.", answer: "That is outside its tolerance. Please send it in, we calibrate it and return it within five working days." },
  { team: "service", category: "Repairs", sub: "Logger", type: "repair", tags: ["repair", "battery"], subject: "Data logger loses its settings after a battery change", body: "Each time we change the battery the logger forgets the interval and the zone. The firmware is 2.8.", answer: "Version 2.9 fixes that. The file is attached; the update takes about three minutes." },
  { team: "service", category: "On-site visits", sub: "Planning", lang: "de", tags: ["einsatz"], subject: "Wartungstermin für die Klimakammer bei %", body: "Die jährliche Wartung steht an. Am besten passt uns eine Woche ohne Messkampagne, also ab der 12. Kalenderwoche.", answer: "Gerne. Wir haben zwei Termine vorgeschlagen, bitte bestätigen Sie einen davon." },
];

const PLACES = ["B1.07", "A2.11", "hall 3", "the canteen", "Werk Süd", "the lab", "room Löwe", "BM-20418", "BM-20977", "BM-21350", "the north gate", "C0.02"];
const MORE: Record<Lang, string[]> = {
  en: ["Any news on this?", "Thank you, that was quick! 🙏", "It happened again this morning, a bit after nine.", "I have attached a photo.", "Yes, that works for me.", "Sorry, I was away on Friday. Here is what you asked for: nothing else was changed.", "It is fine now, but I’d like to know why."],
  de: ["Gibt es schon etwas Neues?", "Vielen Dank, das ging schnell! 🙏", "Heute Morgen ist es wieder passiert, kurz nach neun.", "Ein Foto habe ich angehängt.", "Ja, das passt mir gut.", "Entschuldigung, ich war am Freitag nicht im Haus."],
  es: ["¿Hay alguna novedad?", "¡Muchas gracias, qué rápido! 🙏", "Ha vuelto a pasar esta mañana.", "Adjunto una foto.", "Sí, me va bien.", "Perdón, el viernes no estaba."],
};
const AGENT_MORE: Record<Lang, string[]> = {
  en: ["I am looking into it and will write again today.", "Could you send me the serial number, please?", "I have asked the supplier and expect an answer tomorrow.", "Please try once more and tell me what you see.", "I tested it here and it holds. I’ll keep the ticket open until Friday."],
  de: ["Ich schaue es mir an und melde mich heute noch einmal.", "Können Sie mir bitte die Seriennummer schicken?", "Der Lieferant ist gefragt, ich rechne morgen mit einer Antwort.", "Bitte probieren Sie es noch einmal und sagen Sie mir, was Sie sehen."],
  es: ["Lo estoy mirando y hoy te vuelvo a escribir.", "¿Me puedes enviar el número de serie, por favor?", "He preguntado al proveedor; espero respuesta mañana.", "Pruébalo otra vez, por favor, y dime qué aparece."],
};
const NOTES = ["Same fault as last month, see the maintenance log.", "Called twice, nobody picked up.", "Spare part is in drawer 2.", "Waiting for the supplier, order is out.", "Their manager knows about it.", "Don’t close before the second test."];

export const place = (r: Random) => r.pick(PLACES);
export const withPlace = (r: Random, s: string) => s.replaceAll("%", place(r)).trim();
export const requesterSays = (r: Random, lang: Lang) => r.pick(MORE[lang]);
export const agentSays = (r: Random, lang: Lang) => r.pick(AGENT_MORE[lang]);
export const note = (r: Random) => r.pick(NOTES);

export const LONG_SUBJECT =
  "Following our call on Tuesday: the measuring bridge in hall 3 shows a different value on the display than in the export, but only for readings taken between 06:00 and 07:30, and only since the clocks changed (photos and the export are attached, Grüße aus der Frühschicht 🌅)";
export const LONG_TITLE =
  "Inbetriebnahme, Prüfung und jährliche Wartung der Klimakammer KK-700 einschließlich der Nachweise für die Berufsgenossenschaft und der Übergabe an die Schichtleitung";
