/** Teman i Låtlistan Light. Id:t är filnamnet i latlistor/ och står i latbank.json. */
export interface Theme {
  id: string;
  name: string;
  description: string;
}

export const THEMES: Theme[] = [
  { id: 'svenska-klassiker', name: 'Svenska klassiker', description: 'ABBA, Roxette, Kent, Håkan och Veronica Maggio' },
  { id: 'melodifestivalen', name: 'Melodifestivalen & Eurovision', description: 'Carola, Loreen, Måns och vinnarna ute i Europa' },
  { id: 'schlager-dansband', name: 'Schlager & dansband', description: 'Lill-Babs, Vikingarna, Arvingarna och Linda Bengtzing' },
  { id: 'allsang-sommar', name: 'Allsång & sommarplågor', description: 'Sommartider, Macarena-känsla och Ketchup-låten' },
  { id: 'pophits', name: 'Pophits världen runt', description: 'Beatles, Michael Jackson, Britney och Dua Lipa' },
  { id: 'rock', name: 'Rockklassiker', description: 'Queen, Led Zeppelin, Nirvana och Foo Fighters' },
  { id: 'disco-funk-soul', name: 'Disco, funk & soul', description: 'Aretha, Bee Gees, Chic och Bruno Mars' },
  { id: 'hiphop-rnb', name: 'Hiphop & R&B', description: 'Run-DMC, Eminem, Beyoncé och Kendrick Lamar' },
  { id: 'dans-elektroniskt', name: 'Dans & elektroniskt', description: 'Daft Punk, Dr. Alban, Avicii och Swedish House Mafia' },
  { id: 'film-tv-musikal', name: 'Film, tv & musikal', description: 'Grease, Bond, Titanic, Disney och Kristina från Duvemåla' },
];

/** En kontrollerad låt i server/data/latbank.json. */
export interface BankSong {
  /** "artist|titel" som det står i listan, för att känna igen redan kontrollerade rader. */
  listKey: string;
  appleId: string;
  artist: string;
  title: string;
  /** Året enligt Apple, kontrollerat mot listan (±2). */
  year: number;
  themes: string[];
  previewUrl?: string;
  albumCover?: string;
}
