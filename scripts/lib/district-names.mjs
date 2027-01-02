/** German names for the districts GeoNames lists in English, French with "District", or Sorbian. Everything else stays as it is. */
const NAMES = {
  'Wokrejs Sprjewja-Nysa': 'Landkreis Spree-Neiße', Geneva: 'Kanton Genf', Zug: 'Kanton Zug', Uri: 'Kanton Uri', Glarus: 'Kanton Glarus', Nidwalden: 'Kanton Nidwalden', Obwalden: 'Kanton Obwalden',
  'Appenzell Inner Rhodes': 'Kanton Appenzell Innerrhoden', 'Bernese Jura': 'Berner Jura', Moutier: 'Kanton Jura, Moutier', Oberaargau: 'Verwaltungskreis Oberaargau',
  'Lucerne-Land District': 'Wahlkreis Luzern-Land', 'Lucerne-Stadt District': 'Wahlkreis Luzern-Stadt', 'Biel/Bienne District': 'Verwaltungskreis Biel/Bienne',
  'Gruyère District': 'Greyerzbezirk', 'Sarine District': 'Saanebezirk', 'Sense District': 'Sensebezirk', 'See District': 'Seebezirk', 'Broye District': 'Broyebezirk', 'Glâne District': 'Glanebezirk', 'Veveyse District': 'Vivisbachbezirk',
  'Delémont District': 'Bezirk Delsberg', 'Porrentruy District': 'Bezirk Pruntrut', 'Franches-Montagnes District': 'Bezirk Freiberge',
  'Sierre District': 'Bezirk Siders', 'Sion District': 'Bezirk Sitten', 'Martigny District': 'Bezirk Martinach', 'Conthey District': 'Bezirk Gundis', 'Hérens District': 'Bezirk Ering',
};
for (const n of ['Obersimmental-Saanen', 'Bern-Mittelland', 'Emmental', 'Seeland', 'Frutigen-Niedersimmental', 'Interlaken-Oberhasli', 'Thun']) NAMES[`${n} District`] = `Verwaltungskreis ${n}`;
for (const n of ['Willisau', 'Entlebuch', 'Sursee', 'Hochdorf']) NAMES[`${n} District`] = `Wahlkreis ${n}`;
// the canton has had no districts since 2018
for (const n of ['Neuchâtel', 'Boudry', 'Le Locle', 'La Chaux-de-Fonds', 'Val-de-Ruz', 'Val-de-Travers']) NAMES[`${n} District`] = 'Kanton Neuenburg';
export const germanDistrict = (name) => NAMES[name] ?? name.replace(/^(.*) District$/, 'Bezirk $1');
