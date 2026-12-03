import type { BookRecord, DictionarySense } from '../types';

export const STARTER_BOOK_ID = 'starter-baskervilles-1902';
export const STARTER_BOOK_SIGNATURE = 'starter::hound-of-the-baskervilles-excerpt::v1';

const COVER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#1A191E"/>
      <stop offset="52%" stop-color="#22232B"/>
      <stop offset="100%" stop-color="#111115"/>
    </linearGradient>
    <radialGradient id="moon" cx="50%" cy="32%" r="38%">
      <stop offset="0%" stop-color="#E6DFC8" stop-opacity="0.92"/>
      <stop offset="40%" stop-color="#C8BEA0" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="#1A191E" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="600" height="900" fill="url(#bg)"/>
  <circle cx="300" cy="290" r="220" fill="url(#moon)"/>
  <circle cx="300" cy="285" r="46" fill="#EFE8D4" opacity="0.92"/>
  <path d="M0 570 Q150 515 310 555 T600 520 L600 900 L0 900 Z" fill="#131419"/>
  <path d="M0 640 Q210 595 390 632 T600 610 L600 900 L0 900 Z" fill="#0D0D11"/>
  <rect x="42" y="42" width="516" height="816" fill="none" stroke="#E6DFC8" stroke-opacity="0.22" stroke-width="1.5"/>
  <text x="300" y="114" text-anchor="middle" fill="#B5AD99" font-family="monospace" font-size="14" letter-spacing="6">FRAMEREAD EDITION</text>
  <text x="300" y="698" text-anchor="middle" fill="#F4EFE2" font-family="Georgia, serif" font-size="40" font-weight="500">The Hound of the</text>
  <text x="300" y="748" text-anchor="middle" fill="#F4EFE2" font-family="Georgia, serif" font-size="42" font-style="italic">Baskervilles</text>
  <line x1="220" y1="776" x2="380" y2="776" stroke="#E8CA68" stroke-width="2"/>
  <text x="300" y="814" text-anchor="middle" fill="#B5AD99" font-family="sans-serif" font-size="16" letter-spacing="4">ARTHUR CONAN DOYLE</text>
</svg>`;

export const STARTER_COVER_DATA_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(COVER_SVG)}`;

const CHAPTER_1_XHTML = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
  <head>
    <title>Chapter I — Mr. Sherlock Holmes</title>
    <link rel="stylesheet" type="text/css" href="styles.css" />
  </head>
  <body>
    <p class="eyebrow">CHAPTER I</p>
    <h1>Mr. Sherlock Holmes</h1>
    <p>Mr. Sherlock Holmes, who was usually very late in the mornings, save upon those not infrequent occasions when he was up all night, was seated at the breakfast table. I stood upon the hearth-rug and picked up the stick which our visitor had left behind him the night before. It was a fine, thick piece of wood, bulbous-headed, of the sort which is known as a "Penang lawyer." Just under the head was a broad silver band nearly an inch across.</p>
    <p>Outside the tall bow window of Baker Street, a tawny London fog coiled around the iron streetlamps, muting the clatter of hansom cabs to a muffled murmur. Amber firelight flickered across the mahogany desk, glinting on brass calipers, folded telegraph sheets, and a porcelain jar of shag tobacco.</p>
    <p>"Well, Watson, what do you make of it?" Holmes asked, without turning from the silver coffee-pot whose polished surface caught my reflection like a curved mirror.</p>
    <p>"I think," said I, following as far as I could the methods of my companion, "that Dr. Mortimer is a successful, elderly medical man, well-esteemed since those who know him give him this mark of their appreciation. The iron ferrule is worn down, so he has done a great amount of walking upon country roads."</p>
    <p>Holmes tilted back in his leather armchair, steepling his slender fingers beneath his chin while thin blue ribbons of smoke drifted toward the shadowed ceiling. "Really, Watson, you excel yourself," he said with a luminous smile. "You may not be luminous yourself, but you are a conductor of light. Some people without possessing genius have a remarkable power of stimulating it."</p>
    <p>He leaned forward, turning the heavy walking-stick beneath the morning glare of a magnifying lens. Along the dark wood ran two pale indentations, unmistakable where a creature's teeth had closed tightly around the middle of the shaft. "A heavy spaniel," Holmes murmured, "larger than a terrier and smaller than a mastiff, that trots behind its master through wet heather."</p>
    <p>At that very instant a brisk knock sounded on the downstairs door, followed by hurried footsteps climbing the narrow wooden stair. A tall, thin visitor entered with spectacles misted by rain, clutching a yellowed manuscript tied in faded crimson ribbon.</p>
  </body>
</html>`;

const CHAPTER_2_XHTML = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
  <head>
    <title>Chapter II — The Curse of the Baskervilles</title>
    <link rel="stylesheet" type="text/css" href="styles.css" />
  </head>
  <body>
    <p class="eyebrow">CHAPTER II</p>
    <h1>The Curse of the Baskervilles</h1>
    <p>Dr. James Mortimer untied the crimson ribbon and spread the fragile eighteenth-century parchment flat across the breakfast cloth. The ink had faded to rust, yet the stiff, angular handwriting remained legible in the grey light from the window.</p>
    <p>"It is a legend of the Baskerville family," Mortimer said in a quiet voice. "Hugo Baskerville was a wild, profane, and godless man who rode across the Devonshire moor at midnight with his hounds baying behind him beneath a pale autumn moon. The mist lay low in the hollows of the granite tors like drifting smoke."</p>
    <p>As Mortimer read aloud, the room in Baker Street seemed to chill. The manuscript described a broad, sombre moorland cut by dark peat bogs and jagged monoliths of weathered stone. In the hollow beside the ruined archway, three riders halted their trembling horses when a deep, resonant baying rolled across the wasteland.</p>
    <p>"Standing over Hugo," Mortimer read softly, "and plucking at his throat, there stood a foul thing, a great, black beast, shaped like a hound, yet larger than any hound that ever mortal eye has rested upon. Even as they looked, the creature tore the throat out of Hugo Baskerville, and turned its blazing eyes and dripping jaws upon them."</p>
    <p>Holmes yawned lightly and tossed the stub of his cigarette into the grate, though his sharp grey eyes never left the doctor's anxious face. "Interesting to a collector of fairy tales," he observed. "Yet you have brought me more than an archaic parchment, Dr. Mortimer. You have brought me a recent tragedy."</p>
    <p>Mortimer drew a folded cutting from the Devon County Chronicle out of his overcoat pocket. "Sir Charles Baskerville died three weeks ago in the Yew Alley outside Baskerville Hall," he whispered. "There was no mark of violence upon him, yet his face was twisted with an awful terror. And twenty yards from the body, stamped deep into the damp gravel path, were the footprints of a gigantic hound."</p>
  </body>
</html>`;

const CHAPTER_3_XHTML = `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
  <head>
    <title>Chapter III — The Problem</title>
    <link rel="stylesheet" type="text/css" href="styles.css" />
  </head>
  <body>
    <p class="eyebrow">CHAPTER III</p>
    <h1>The Problem</h1>
    <p>"I confess at these words a shudder passed through me," I wrote in my notebook later that evening. The gas-lamp hissed softly beside the mantle, casting long oblique shadows over the stacks of ordnance survey maps Holmes had pinned along the bookcase.</p>
    <p>"Observe the geography of Dartmoor, Watson," Holmes said, tapping a charcoal pencil against the parchment map of grim Grimpen Mire. "Fourteen miles of rolling brown heather, ancient stone huts, and treacherous green bog where a single false step swallows a pony whole. At the centre stands Baskerville Hall, its twin granite towers framed by twisted black yews."</p>
    <p>Rain lashed against the windowpanes in sudden gusts. Somewhere down Marylebone Road a late carriage rattled over wet cobblestones, its twin brass lanterns flaring gold through the drizzle before vanishing into the dark.</p>
    <p>"The devil's agents may be of flesh and blood, may they not?" Holmes asked quietly. "Sir Henry Baskerville arrives at Waterloo Station tomorrow morning to claim his inheritance. If a malignant adversary awaits him among the mists of Devonshire, we must look past superstition and inspect every human motive with relentless precision."</p>
    <p>He extinguished the brass reading lamp, leaving only the steady amber glow of dying coals in the hearth. "Get your revolver oiled, Watson, and pack a warm ulster. Tomorrow the fog clears, and our real investigation begins."</p>
  </body>
</html>`;

const EPUB_CSS = `
body {
  margin: 0;
  padding: 0;
}
.eyebrow {
  font-size: 0.72em;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  opacity: 0.62;
  margin: 0 0 0.6em 0;
  text-indent: 0 !important;
}
h1 {
  font-size: 1.75em;
  line-height: 1.2;
  font-weight: 500;
  margin: 0 0 1.4em 0;
}
p {
  margin: 0 0 1.05em 0;
  text-align: left;
}
`;

export async function createStarterBook(): Promise<{ record: BookRecord; blob: Blob }> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();

  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
  );

  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">urn:frameread:baskervilles-excerpt</dc:identifier>
    <dc:title>The Hound of the Baskervilles (Excerpt)</dc:title>
    <dc:creator>Arthur Conan Doyle</dc:creator>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">2025-01-01T00:00:00Z</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="css" href="styles.css" media-type="text/css"/>
    <item id="cover-img" href="cover.svg" media-type="image/svg+xml" properties="cover-image"/>
    <item id="ch1" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="chapter2.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch3" href="chapter3.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine toc="ncx">
    <itemref idref="ch1"/>
    <itemref idref="ch2"/>
    <itemref idref="ch3"/>
  </spine>
</package>`,
  );

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="en">
  <head><title>Contents</title></head>
  <body>
    <nav epub:type="toc" id="toc">
      <h1>Contents</h1>
      <ol>
        <li><a href="chapter1.xhtml">Chapter I — Mr. Sherlock Holmes</a></li>
        <li><a href="chapter2.xhtml">Chapter II — The Curse of the Baskervilles</a></li>
        <li><a href="chapter3.xhtml">Chapter III — The Problem</a></li>
      </ol>
    </nav>
  </body>
</html>`,
  );

  zip.file(
    'OEBPS/toc.ncx',
    `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="urn:frameread:baskervilles-excerpt"/>
  </head>
  <docTitle><text>The Hound of the Baskervilles (Excerpt)</text></docTitle>
  <navMap>
    <navPoint id="nav1" playOrder="1">
      <navLabel><text>Chapter I — Mr. Sherlock Holmes</text></navLabel>
      <content src="chapter1.xhtml"/>
    </navPoint>
    <navPoint id="nav2" playOrder="2">
      <navLabel><text>Chapter II — The Curse of the Baskervilles</text></navLabel>
      <content src="chapter2.xhtml"/>
    </navPoint>
    <navPoint id="nav3" playOrder="3">
      <navLabel><text>Chapter III — The Problem</text></navLabel>
      <content src="chapter3.xhtml"/>
    </navPoint>
  </navMap>
</ncx>`,
  );

  zip.file('OEBPS/styles.css', EPUB_CSS);
  zip.file('OEBPS/cover.svg', COVER_SVG);
  zip.file('OEBPS/chapter1.xhtml', CHAPTER_1_XHTML);
  zip.file('OEBPS/chapter2.xhtml', CHAPTER_2_XHTML);
  zip.file('OEBPS/chapter3.xhtml', CHAPTER_3_XHTML);

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/epub+zip',
  });

  const now = Date.now();
  const record: BookRecord = {
    id: STARTER_BOOK_ID,
    signature: STARTER_BOOK_SIGNATURE,
    title: 'The Hound of the Baskervilles',
    author: 'Arthur Conan Doyle',
    format: 'epub',
    fileName: 'hound-of-the-baskervilles-excerpt.epub',
    fileSize: blob.size,
    lastModified: now,
    coverDataUrl: STARTER_COVER_DATA_URL,
    addedAt: now,
    lastOpenedAt: null,
    cfi: null,
    pageNumber: 1,
    totalPages: null,
    percentage: 0,
    isStarter: true,
  };

  return { record, blob };
}

// Offline starter glossary so first-run word taps still work without network
export const STARTER_OFFLINE_GLOSSARY: Record<
  string,
  { phonetic: string; senses: Omit<DictionarySense, 'inContextMatch'>[] }
> = {
  luminous: {
    phonetic: '/ˈluː.mɪ.nəs/',
    senses: [
      {
        partOfSpeech: 'adjective',
        definition: 'Full of or shedding steady light; bright or shining, especially in the dark.',
        example: 'He said with a luminous smile.',
      },
      {
        partOfSpeech: 'adjective',
        definition: 'Enlightening, intellectually clear, or radiant with insight.',
      },
    ],
  },
  malignant: {
    phonetic: '/məˈlɪɡ.nənt/',
    senses: [
      {
        partOfSpeech: 'adjective',
        definition: 'Malevolent; disposed to inflict suffering or cause deliberate harm.',
        example: 'A malignant adversary awaits him among the mists.',
      },
      {
        partOfSpeech: 'adjective',
        definition: 'In medicine, tending to invade and destroy surrounding tissue.',
      },
    ],
  },
  sombre: {
    phonetic: '/ˈsɒm.bə(r)/',
    senses: [
      {
        partOfSpeech: 'adjective',
        definition: 'Dark or dull in color or tone; gloomy and oppressive in atmosphere.',
        example: 'A broad, sombre moorland cut by dark peat bogs.',
      },
    ],
  },
  ferrule: {
    phonetic: '/ˈfɛr.uːl/',
    senses: [
      {
        partOfSpeech: 'noun',
        definition: 'A metal ring or cap fitted to the end of a walking stick, tool handle, or shaft to prevent splitting or wear.',
      },
    ],
  },
  tawny: {
    phonetic: '/ˈtɔː.ni/',
    senses: [
      {
        partOfSpeech: 'adjective',
        definition: 'Of an orange-brown or yellowish-brown color.',
        example: 'A tawny London fog coiled around the iron streetlamps.',
      },
    ],
  },
  archaic: {
    phonetic: '/ɑːˈkeɪ.ɪk/',
    senses: [
      {
        partOfSpeech: 'adjective',
        definition: 'Very old or old-fashioned; belonging to an earlier period of language or history.',
      },
    ],
  },
  ulster: {
    phonetic: '/ˈʌl.stə(r)/',
    senses: [
      {
        partOfSpeech: 'noun',
        definition: 'A long, loose overcoat made of rough cloth, often with a belt at the back, worn in harsh weather.',
      },
    ],
  },
  oblique: {
    phonetic: '/əˈbliːk/',
    senses: [
      {
        partOfSpeech: 'adjective',
        definition: 'Slanting; neither parallel nor at a right angle to a specified line.',
        example: 'Casting long oblique shadows over the stacks of maps.',
      },
      {
        partOfSpeech: 'adjective',
        definition: 'Not explicit or direct in addressing a point; indirect.',
      },
    ],
  },
  monoliths: {
    phonetic: '/ˈmɒn.ə.lɪθs/',
    senses: [
      {
        partOfSpeech: 'noun',
        definition: 'Large single upright blocks of stone, especially ones shaped into a pillar or monument.',
      },
    ],
  },
  profane: {
    phonetic: '/prəˈfeɪn/',
    senses: [
      {
        partOfSpeech: 'adjective',
        definition: 'Not respectful of religious practice; irreverent or secular.',
      },
      {
        partOfSpeech: 'verb',
        definition: 'To treat something sacred with irreverence or disrespect.',
      },
    ],
  },
};
