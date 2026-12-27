const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const MAX_PLAYERS = 5;

const HOST_PASSWORD = process.env.HOST_PASSWORD || 'agtm2626'; // Cámbiala por la que quieras

let players = {};
let hostSocketId = null;
let pendingCheck = null;
let lastCheckResult = null;

const FAIL_MESSAGES = [
  "Remueves las sombras y el polvo, pero solo encuentras silencio... y la sensación de que alguien te observó desde la pared.",
  "Tus dedos rozan madera fría y telarañas; durante un segundo, juras que algo te devolvió el roce.",
  "Buscas entre los rincones, pero los relojes de cuco ahogan tus pensamientos. No logras hallar nada.",
  "Tu vista se nubla por el humo del incienso. Cuando parpadeas, todo parece haber cambiado de sitio sin revelar nada útil.",
  "No encuentras nada fuera de lo común, aunque el tic-tac inverso suena ahora peligrosamente cerca de tu nuca.",
  "Sientes un frío repentino recorrer tu espalda, como un susurro sin palabras. Te apartas con las manos vacías.",
  "Solo hallas ceniza y polvo antiguo. Por un instante, tu reflejo en un cristal pareció quedarse quieto mientras tú te movías.",
  "Tu búsqueda no da frutos; una corriente helada apaga por un segundo la calidez de la sala.",
  "Escudriñas cada centímetro, pero la cabaña parece esconder sus secretos a propósito. No encuentras nada.",
  "Apartas telas y papeles viejos sin resultado alguno, pero una tabla del suelo cruje bajo alguien que no está ahí.",
  "Solo descubres arañazos recientes en la madera que no parecen hechos por manos humanas. Nada más.",
  "La luz de la habitación parpadea y te distrae un segundo; al volver a mirar, el rincón parece completamente vacío.",
  "No logras dar con ninguna pista, pero el olor a tierra mojada y ozono se vuelve más intenso a tu alrededor.",
  "Tus ojos recorren el lugar sin encontrar respuestas. A lo lejos, un suspiro muy tenue se pierde entre las cortinas rojas.",
  "Revisas con cuidado y no hay nada... salvo la incómoda certeza de que ya estuviste buscando en este mismo instante antes."
];

const OUIJA_TABLE = [
  { d20: 1,  word: "MIENTE",            effect: "Risa helada. El jugador que preguntó sufre desventaja en su próxima tirada de salvación." },
  { d20: 2,  word: "SIN MAGIA",         effect: "La mujer de las flores no tenía poder... fue un sacrificio para abrir la puerta. (Sharon)" },
  { d20: 3,  word: "NO LA TOQUEN",      effect: "Si tocan a la vidente antes de tiempo, sus mentes se perderán en los siglos. (Lilia)" },
  { d20: 4,  word: "CAMINO FALSO",      effect: "El Sendero no es un lugar antiguo... fue tejido por el deseo y el engaño." },
  { d20: 5,  word: "HAMBRE",            effect: "La bruja de púrpura absorbe la magia que la golpea. No la ataquen con conjuros al final." },
  { d20: 6,  word: "NICHOLAS",          effect: "Lo cambió por poder y lo perdió igual. Ese nombre es la única llave de su corazón." },
  { d20: 7,  word: "COSECHA",           effect: "El puntero gira hacia Rio. Ella no camina el Sendero... es el final del Sendero." },
  { d20: 8,  word: "SIETE SIRVEN",      effect: "Las brujas de negro no cazan a la mujer de tierra... le rinden pleitesía." },
  { d20: 9,  word: "SUENO MORTAL",      effect: "Cruzaron sin cuerpo a un plano de pesadilla; morir dormidos era morir despiertos." },
  { d20: 10, word: "CUERVO",            effect: "Un señor oscuro de las brumas pidió un amuleto... y la ambición despertó a la bestia." },
  { d20: 11, word: "BLUETSPUR",         effect: "De aquel páramo alienígena trajeron una cicatriz que nunca cierra. (Origen de Envidia)" },
  { d20: 12, word: "CASA EN LLAMAS",    effect: "Le arrojaron un hogar ardiente encima y salió caminando intacta. (Inmune al fuego)" },
  { d20: 13, word: "SIFON",             effect: "Bebe los hechizos como agua. Cada conjuro hará más gruesa su piel. (Sifón de Magia)" },
  { d20: 14, word: "CENIZA Y LUZ",      effect: "Las llamas la alimentan, pero la luz pura de los cielos detiene su carne. (Daño radiante)" },
  { d20: 15, word: "ESPEJO Y CAMPANA",  effect: "No mires tu reflejo roto ni escuches el bronce, o te quedarás quieto para siempre." },
  { d20: 16, word: "NINO PERDIDO",      effect: "Se escucha una canción de cuna. El grupo recupera 2d6 PG." },
  { d20: 17, word: "TIEMPO ROTO",       effect: "El jugador que tiró recibe Acelerar (Haste) durante 1 minuto al empezar el combate." },
  { d20: 18, word: "VISION CLARA",      effect: "Lilia otorga 1 dado de Portento inmediato al jugador." },
  { d20: 19, word: "PROTECCION",        effect: "Todo el grupo obtiene Resistencia al daño psíquico y necrótico en el próximo combate." },
  { d20: 20, word: "LA LLAVE",          effect: "El puntero señala La Muerte. El grupo gana +2 a todas sus TS hasta salir de la cabaña." }
];

function resolveClueImage(clue) {
  if (!clue.image) return null;
  const parsed = path.parse(clue.image);
  const baseName = parsed.name;
  const imagesDir = path.join(__dirname, 'public', 'images');
  const extensions = ['.jpeg', '.jpg', '.png', '.webp', '.JPEG', '.JPG', '.PNG'];

  for (const ext of extensions) {
    const filePath = path.join(imagesDir, baseName + ext);
    if (fs.existsSync(filePath)) {
      return `/images/${baseName}${ext}`;
    }
  }
  return clue.image;
}

function resolveImageFile(baseName) {
  const imagesDir = path.join(__dirname, 'public', 'images');
  const extensions = ['.jpeg', '.jpg', '.png', '.webp', '.JPEG', '.JPG', '.PNG'];
  for (const ext of extensions) {
    if (fs.existsSync(path.join(imagesDir, baseName + ext))) {
      return `/images/${baseName}${ext}`;
    }
  }
  return null;
}

const VN_CHARACTERS = {
  lilia: {
    displayName: 'Lilia Calderu',
    expressions: [
      { id: 'estatua',    label: 'Estatua',    file: 'lilia-estatua' },
      { id: 'trance',     label: 'Trance',     file: 'lilia-trance' },
      { id: 'drama',      label: 'Drama',      file: 'lilia-drama' },
      { id: 'confusion',  label: 'Confusión',  file: 'lilia-confusion' },
      { id: 'melancolia', label: 'Melancolía', file: 'lilia-melancolia' }
    ]
  },
  rio: {
    displayName: 'Rio',
    expressions: [
      { id: 'normal',   label: 'Normal',   file: 'rio-vidal' },
      { id: 'sarcasmo', label: 'Sarcasmo', file: 'rio-sarcasmo' },
      { id: 'coqueteo', label: 'Coqueteo', file: 'rio-coqueteo' },
      { id: 'caos',     label: 'Caos',     file: 'rio-caos' },
      { id: 'fria',     label: 'Fría',     file: 'rio-fria' }
    ]
  },
  evanora: {
    displayName: 'Evanora',
    expressions: [
      { id: 'severa',    label: 'Severa',    file: 'evanora-severa' },
      { id: 'desprecio', label: 'Desprecio', file: 'evanora-desprecio' },
      { id: 'ira',       label: 'Ira',       file: 'evanora-ira' },
      { id: 'espectral', label: 'Espectral', file: 'evanora-espectral' }
    ]
  },
  agatha: {
    displayName: 'Agatha',
    expressions: [
      { id: 'manipuladora', label: 'Manipuladora', file: 'agatha-manipuladora' },
      { id: 'burla',        label: 'Burla',        file: 'agatha-burla' },
      { id: 'vulnerable',   label: 'Vulnerable',   file: 'agatha-vulnerable' },
      { id: 'despedida',    label: 'Despedida',    file: 'agatha-despedida' }
    ]
  }
};

function getVnCatalog() {
  const catalog = {};
  for (const [key, char] of Object.entries(VN_CHARACTERS)) {
    catalog[key] = {
      displayName: char.displayName,
      expressions: char.expressions.map(e => ({
        id: e.id,
        label: e.label,
        url: resolveImageFile(e.file) || `/images/${e.file}.jpeg`
      }))
    };
  }
  return {
    bgUrl: resolveImageFile('cabana-fondo') || '/images/cabana-fondo.jpeg',
    characters: catalog
  };
}

let vnState = {
  active: false,
  mode: 'hidden', // 'bg' | 'character' | 'hidden'
  characterKey: null,
  expressionId: null,
  speaker: '',
  text: '',
  imageUrl: null,
  bgUrl: null
};

let sessionState = {
  ouijaUnlocked: false,
  activeTurnPlayerId: null,
  questionSuggestions: [],
  successes: 0,
  roundsUsed: 0,
  maxSuccesses: 4,
  maxRounds: 6,
  clues: [
    {
      id: 1,
      title: "Una Página Quemada de un Diario de Sueños",
      location: "En el suelo, junto a la chimenea",
      image: "/images/pista-1.jpeg",
      description: 'Escrita con caligrafía apresurada sobre pergamino manchado de ozono y hollín: "El cielo enfermo de Bluetspur nos observa. No trajimos carne ni huesos a este sueño, pero si morimos aquí, despertaremos fríos en nuestra cama. El Señor Oscuro exige su amuleto de cuervo... y esa cosa sin ojos no deja de seguirnos."',
      suggestedQuestions: [
        "¿Qué ocurrió en el mundo de los sueños?",
        "¿Qué es esa criatura que nos acecha?",
        "¿Para quién buscaban el amuleto?"
      ],
      hiddenMechanic: null,
      revealed: false,
      shared: false,
      foundBy: null,
      foundById: null
    },
    {
      id: 2,
      title: "Un Libro Encuadernado en Cuero Oscuro con las Páginas Tachadas",
      location: "En el estante más alto, cubierto de polvo",
      image: "/images/pista-2.jpeg",
      description: 'Al abrirlo, las primeras líneas narran la historia de cinco aventureros que cruzaron hacia el Reino de las Brumas y terminaron enfrentando el peor trauma de su protagonista: "Entraron buscando poder en la niebla, pero despertaron aquello que los—" El resto está rayado con tinta negra furiosa. Entre los tachones se lee: "...hombre de verde...", "...un ser de hierro..." y "...un humano...".',
      suggestedQuestions: [
        "¿Quiénes acompañaron a la bruja de púrpura en las brumas?",
        "¿Qué les ocurrió a los otros cuatro aventureros?",
        "¿Qué significa que su historia aún no termina?"
      ],
      hiddenMechanic: {
        title: "Mecánica Oculta (Investigación CD 18)",
        text: 'Uno de aquellos compañeros era un Paladín y otro un Guerrero, y al final de la última página aparece una nota escrita con otra caligrafía que dice: "Su historia todavía no termina."',
        revealed: false,
        shared: false,
        foundBy: null,
        foundById: null
      },
      revealed: false,
      shared: false,
      foundBy: null,
      foundById: null
    },
    {
      id: 3,
      title: "Una Maqueta de Madera Carbonizada",
      location: "Debajo de la mesa de Ouija",
      image: "/images/pista-3.jpeg",
      description: "Una pequeña casa de madera ennegrecida que aún humea levemente; entre sus cenizas se mantiene de pie una diminuta figura hecha de alambre plateado y alquitrán negro que se niega a derretirse.",
      suggestedQuestions: [
        "¿Por qué el fuego no la destruyó?",
        "¿Cómo se derrota a algo que sobrevive a las llamas?"
      ],
      hiddenMechanic: null,
      revealed: false,
      shared: false,
      foundBy: null,
      foundById: null
    },
    {
      id: 4,
      title: "Un Espejo de Mano Roto y una Campanilla de Plata Silenciosa",
      location: "Sobre una mesita auxiliar",
      image: "/images/pista-4.jpeg",
      description: "Al mirar el cristal roto no ves tu rostro, sino tus peores fracasos; al agitar la campana no emite sonido alguno, pero hace vibrar tus huesos.",
      suggestedQuestions: [
        "¿Qué representan el espejo y la campana?",
        "¿Qué debilidad tiene la bestia de Bluetspur?"
      ],
      hiddenMechanic: null,
      revealed: false,
      shared: false,
      foundBy: null,
      foundById: null
    },
    {
      id: 5,
      title: "Un Relicario de Cuervo Vacío y Oxidado",
      location: "Colgado en un perchero",
      image: "/images/pista-5.jpeg",
      description: "Tiene la forma de un cuervo con las alas extendidas y emana un frío rastro de nigromancia procedente de las brumas.",
      suggestedQuestions: [
        "¿Qué poder tenía el amuleto de cuervo?",
        "¿Qué pacto hizo la bruja de púrpura en las brumas?"
      ],
      hiddenMechanic: null,
      revealed: false,
      shared: false,
      foundBy: null,
      foundById: null
    },
    {
      id: 6,
      title: "Un Frasco de Cristal con Humo Violeta Cautivo",
      location: "En una estantería de grimorios",
      image: "/images/pista-6.jpeg",
      description: "Cada vez que alguien acerca un foco arcano o un objeto mágico, el humo violeta golpea el vidrio con violencia, intentando absorber la magia.",
      suggestedQuestions: [
        "¿Qué ocurre si usamos magia contra ella?",
        "¿Cómo frenamos su hambre de hechizos?"
      ],
      hiddenMechanic: null,
      revealed: false,
      shared: false,
      foundBy: null,
      foundById: null
    },
    {
      id: 7,
      title: "Una Vela Blanca de Altar que Arde sin Consumirse",
      location: "Sobre el alféizar de la ventana",
      image: "/images/pista-7.jpeg",
      description: "Su llama pura y radiante hace retroceder las manchas de alquitrán negro que intentan filtrarse por las tablas del suelo, haciéndolas sisear.",
      suggestedQuestions: [
        "¿Qué clase de luz puede detener a la oscuridad de este lugar?",
        "¿Cuál es la única forma de herir a la pesadilla?"
      ],
      hiddenMechanic: null,
      revealed: false,
      shared: false,
      foundBy: null,
      foundById: null
    },
    {
      id: 8,
      title: "Un Ramo de Flores Secas bajo una Campana de Cristal",
      location: "Sobre la repisa",
      image: "/images/pista-8.jpeg",
      description: 'Están marchitas, pero tienen una etiqueta con el nombre "Sharon" escrita con tinta fresca.',
      suggestedQuestions: [
        "¿Por qué murió Sharon si no tenía magia?",
        "¿Para qué fue usada realmente?"
      ],
      hiddenMechanic: null,
      revealed: false,
      shared: false,
      foundBy: null,
      foundById: null
    },
    {
      id: 9,
      title: "Una Cuna Vacía Tallada en Madera Oscura",
      location: "En un rincón en penumbra",
      image: "/images/pista-9.jpeg",
      description: "Se mece sola lentamente; al acercarse, se escucha el eco lejano de una canción de cuna y un aroma a duelo antiguo.",
      suggestedQuestions: [
        "¿A quién perdió la bruja de púrpura?",
        "¿Qué sacrificó a cambio de su poder?"
      ],
      hiddenMechanic: null,
      revealed: false,
      shared: false,
      foundBy: null,
      foundById: null
    },
    {
      id: 10,
      title: "Un Reloj de Bolsillo Roto y Cubierto de Tierra Negra",
      location: "Cerca de donde está parada Rio",
      image: "/images/pista-10.jpeg",
      description: "Las manecillas no giran, sino que vibran al ritmo de la respiración de Rio mientras diminutas raíces brotan de sus engranajes.",
      suggestedQuestions: [
        "¿Quién es realmente Rio?",
        "¿Por qué la tierra le obedece?"
      ],
      hiddenMechanic: null,
      revealed: false,
      shared: false,
      foundBy: null,
      foundById: null
    },
    {
      id: 11,
      title: "Siete Plumas Negras Clavadas con Alfileres en un Mapa",
      location: "En la pared oeste",
      image: "/images/pista-11.jpeg",
      description: "Todas las plumas apuntan directamente hacia el lugar donde está parada Rio, ignorando al resto del grupo.",
      suggestedQuestions: [
        "¿A quién sirven realmente Las Siete de Salem?",
        "¿Nos están cazando a nosotros o escoltando a alguien?"
      ],
      hiddenMechanic: null,
      revealed: false,
      shared: false,
      foundBy: null,
      foundById: null
    },
    {
      id: 12,
      title: "Una Carta sin Enviar Escrita con Letra Temblorosa",
      location: "Bajo un candelero",
      image: "/images/pista-12.jpeg",
      description: '"El tiempo es un círculo y ella ya estuvo aquí desde el principio. No le des la mano a la que huele a tierra mojada."',
      suggestedQuestions: [
        "¿Qué vio Lilia antes de perderse en el tiempo?",
        "¿Podemos confiar en nuestra guía?"
      ],
      hiddenMechanic: null,
      revealed: false,
      shared: false,
      foundBy: null,
      foundById: null
    },
    {
      id: 13,
      title: "Un Mazo de Tarot Esparcido",
      location: "Junto a las manos de Lilia",
      image: "/images/pista-13.jpeg",
      description: "Faltan todas las cartas excepto La Torre (invertida), El Ermitaño y La Muerte.",
      suggestedQuestions: [
        "¿Cómo despertamos a Lilia?",
        "¿Qué anuncia la carta de La Muerte?"
      ],
      hiddenMechanic: null,
      revealed: false,
      shared: false,
      foundBy: null,
      foundById: null
    }
  ],
  questionsLog: []
};

app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.get('/host', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'host.html'));
});

function canPlayerSeeClue(c, player) {
  if (!c.revealed) return false;
  if (c.shared) return true;
  if (!player) return false;
  return c.foundById === player.id || (c.foundBy && c.foundBy === player.name);
}

function canPlayerSeeHidden(hm, player) {
  if (!hm || !hm.revealed) return false;
  if (hm.shared) return true;
  if (!player) return false;
  return hm.foundById === player.id || (hm.foundBy && hm.foundBy === player.name);
}

function serializeClueForPlayer(c, player) {
  const isOwner = Boolean(player && (c.foundById === player.id || (c.foundBy && c.foundBy === player.name)));
  const showHidden = canPlayerSeeHidden(c.hiddenMechanic, player);
  const hm = c.hiddenMechanic;
  const isHiddenOwner = Boolean(hm && player && (hm.foundById === player.id || (hm.foundBy && hm.foundBy === player.name)));

  return {
    id: c.id,
    title: c.title,
    location: c.location,
    image: resolveClueImage(c),
    description: c.description,
    suggestedQuestions: c.suggestedQuestions,
    foundBy: c.foundBy,
    shared: c.shared,
    isOwner,
    hiddenMechanic: showHidden
      ? {
          title: hm.title,
          text: hm.text,
          foundBy: hm.foundBy,
          shared: hm.shared,
          isOwner: isHiddenOwner
        }
      : null
  };
}

function getActiveTurnName() {
  if (!sessionState.activeTurnPlayerId) return null;
  const p = players[sessionState.activeTurnPlayerId];
  return p ? p.name : null;
}

function broadcastState() {
  const playerList = Object.values(players);
  const activeTurnName = getActiveTurnName();

  for (const [sid, p] of Object.entries(players)) {
    const visibleClues = sessionState.clues
      .filter(c => canPlayerSeeClue(c, p))
      .map(c => serializeClueForPlayer(c, p));

    io.to(sid).emit('stateUpdate', {
      myId: sid,
      myName: p.name,
      players: playerList,
      ouijaUnlocked: sessionState.ouijaUnlocked,
      activeTurnPlayerId: sessionState.activeTurnPlayerId,
      activeTurnPlayerName: activeTurnName,
      questionSuggestions: sessionState.questionSuggestions,
      successes: sessionState.successes,
      roundsUsed: sessionState.roundsUsed,
      maxSuccesses: sessionState.maxSuccesses,
      maxRounds: sessionState.maxRounds,
      revealedClues: visibleClues,
      questionsLog: sessionState.questionsLog.slice(-15)
    });
  }

  if (hostSocketId) {
    io.to(hostSocketId).emit('hostFullState', {
      players: playerList,
      ouijaUnlocked: sessionState.ouijaUnlocked,
      activeTurnPlayerId: sessionState.activeTurnPlayerId,
      activeTurnPlayerName: activeTurnName,
      questionSuggestions: sessionState.questionSuggestions,
      successes: sessionState.successes,
      roundsUsed: sessionState.roundsUsed,
      maxSuccesses: sessionState.maxSuccesses,
      maxRounds: sessionState.maxRounds,
      clues: sessionState.clues,
      questionsLog: sessionState.questionsLog,
      ouijaTable: OUIJA_TABLE,
      pendingCheck,
      lastCheckResult
    });
  }
}

io.on('connection', (socket) => {
  socket.emit('vnCatalog', getVnCatalog());
  if (vnState.active) {
    socket.emit('vnState', { ...vnState, isInstant: true });
  }

  socket.on('vnShowBg', () => {
    if (socket.id !== hostSocketId) return;
    const catalog = getVnCatalog();
    vnState = {
      active: true,
      mode: 'bg',
      characterKey: null,
      expressionId: null,
      speaker: '',
      text: '',
      imageUrl: null,
      bgUrl: catalog.bgUrl
    };
    io.emit('vnState', { ...vnState, isInstant: false });
  });

  socket.on('vnUpdate', ({ characterKey, expressionId, speaker, text }) => {
    if (socket.id !== hostSocketId) return;
    const catalog = getVnCatalog();
    const char = catalog.characters[characterKey];
    if (!char) return;
    const expr = char.expressions.find(e => e.id === expressionId) || char.expressions[0];
    const sameCharVisible = vnState.active && vnState.mode === 'character' && vnState.characterKey === characterKey;

    vnState = {
      active: true,
      mode: 'character',
      characterKey,
      expressionId: expr.id,
      speaker: (speaker !== undefined ? String(speaker) : char.displayName).trim(),
      text: (text || '').trim(),
      imageUrl: expr.url,
      bgUrl: catalog.bgUrl
    };
    io.emit('vnState', { ...vnState, isInstant: sameCharVisible });
  });

  socket.on('vnHide', () => {
    if (socket.id !== hostSocketId) return;
    vnState.active = false;
    vnState.mode = 'hidden';
    io.emit('vnState', { ...vnState, isInstant: true });
  });

  socket.on('verifyHostPassword', (password, callback) => {
    const ok = String(password || '') === HOST_PASSWORD;
    if (typeof callback === 'function') callback({ ok });
  });

  socket.on('registerHost', (password, callback) => {
    if (String(password || '') !== HOST_PASSWORD) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Contraseña incorrecta.' });
      return;
    }
    hostSocketId = socket.id;
    if (typeof callback === 'function') callback({ ok: true });

    socket.emit('vnCatalog', getVnCatalog());
    socket.emit('hostFullState', {
      players: Object.values(players),
      ouijaUnlocked: sessionState.ouijaUnlocked,
      activeTurnPlayerId: sessionState.activeTurnPlayerId,
      activeTurnPlayerName: getActiveTurnName(),
      questionSuggestions: sessionState.questionSuggestions,
      successes: sessionState.successes,
      roundsUsed: sessionState.roundsUsed,
      maxSuccesses: sessionState.maxSuccesses,
      maxRounds: sessionState.maxRounds,
      clues: sessionState.clues,
      questionsLog: sessionState.questionsLog,
      ouijaTable: OUIJA_TABLE,
      pendingCheck,
      lastCheckResult
    });
  });

  socket.on('joinPlayer', (name, callback) => {
    const cleanName = (name || '').trim().slice(0, 20);
    if (!cleanName) return callback({ ok: false, error: 'Escribe un nombre válido.' });
    if (Object.keys(players).length >= MAX_PLAYERS) {
      return callback({ ok: false, error: 'La sesión está llena (máximo 5 jugadores).' });
    }
    players[socket.id] = { id: socket.id, name: cleanName };
    callback({ ok: true, id: socket.id, name: cleanName });
    broadcastState();
  });

  socket.on('setTurnPlayer', (playerId) => {
    if (socket.id !== hostSocketId) return;
    sessionState.activeTurnPlayerId = playerId && players[playerId] ? playerId : null;
    sessionState.questionSuggestions = [];
    broadcastState();
  });

  socket.on('clearSuggestions', () => {
    if (socket.id !== hostSocketId) return;
    sessionState.questionSuggestions = [];
    broadcastState();
  });

  socket.on('suggestQuestion', (question) => {
    const player = players[socket.id];
    if (!player || !sessionState.ouijaUnlocked) return;
    if (sessionState.activeTurnPlayerId && sessionState.activeTurnPlayerId === socket.id) return;
    const cleanQ = (question || '').trim().slice(0, 180);
    if (!cleanQ) return;

    sessionState.questionSuggestions.push({
      id: Date.now() + Math.floor(Math.random() * 1000),
      playerName: player.name,
      playerId: player.id,
      text: cleanQ,
      time: new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })
    });
    broadcastState();
  });

  socket.on('askQuestion', (payload) => {
    const player = players[socket.id];
    if (!player || !sessionState.ouijaUnlocked) return;
    if (sessionState.activeTurnPlayerId && sessionState.activeTurnPlayerId !== socket.id) return;

    const rawText = typeof payload === 'string' ? payload : payload?.text;
    const suggestedBy = typeof payload === 'object' && payload?.suggestedBy ? String(payload.suggestedBy).slice(0, 20) : null;
    const cleanQ = (rawText || '').trim().slice(0, 180);
    if (!cleanQ) return;

    sessionState.questionsLog.push({
      id: Date.now(),
      playerName: player.name,
      suggestedBy,
      text: cleanQ,
      time: new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })
    });
    sessionState.questionSuggestions = [];
    broadcastState();
  });

  socket.on('adjustCounter', ({ type, delta }) => {
    if (socket.id !== hostSocketId) return;
    if (type === 'successes') {
      sessionState.successes = Math.max(0, Math.min(sessionState.maxSuccesses, sessionState.successes + delta));
    } else if (type === 'roundsUsed') {
      sessionState.roundsUsed = Math.max(0, Math.min(sessionState.maxRounds, sessionState.roundsUsed + delta));
    } else if (type === 'reset') {
      sessionState.successes = 0;
      sessionState.roundsUsed = 0;
    }
    broadcastState();
  });

  socket.on('toggleOuija', (unlocked) => {
    if (socket.id !== hostSocketId) return;
    sessionState.ouijaUnlocked = Boolean(unlocked);
    broadcastState();
  });

  socket.on('startClueCheck', ({ clueId, isHiddenMechanic, playerId, dc }) => {
    if (socket.id !== hostSocketId) return;
    const clue = sessionState.clues.find(c => c.id === clueId);
    const player = players[playerId];
    if (!clue || !player) return;

    const targetDc = Number.isFinite(Number(dc)) ? Number(dc) : (isHiddenMechanic ? 18 : 12);
    pendingCheck = {
      id: Date.now(),
      clueId: clue.id,
      isHiddenMechanic: Boolean(isHiddenMechanic),
      playerId: player.id,
      playerName: player.name,
      dc: targetDc,
      clueTitle: clue.title,
      clueLocation: clue.location
    };

    io.to(player.id).emit('clueCheckPrompt', {
      checkId: pendingCheck.id,
      isHiddenMechanic: pendingCheck.isHiddenMechanic,
      dc: pendingCheck.dc
    });
    broadcastState();
  });

  socket.on('cancelClueCheck', () => {
    if (socket.id !== hostSocketId) return;
    if (pendingCheck) {
      io.to(pendingCheck.playerId).emit('clueCheckCancelled');
      pendingCheck = null;
      broadcastState();
    }
  });

  socket.on('submitClueRoll', ({ checkId, roll }) => {
    if (!pendingCheck || pendingCheck.id !== checkId || pendingCheck.playerId !== socket.id) return;
    const numericRoll = Number(roll);
    if (!Number.isFinite(numericRoll)) return;

    const check = pendingCheck;
    const clue = sessionState.clues.find(c => c.id === check.clueId);
    pendingCheck = null;

    if (!clue) {
      broadcastState();
      return;
    }

    const passed = numericRoll >= check.dc;
    lastCheckResult = {
      playerName: check.playerName,
      clueTitle: check.clueTitle,
      isHiddenMechanic: check.isHiddenMechanic,
      roll: numericRoll,
      dc: check.dc,
      passed,
      time: new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })
    };

    const finder = players[check.playerId];

    if (passed) {
      if (check.isHiddenMechanic && clue.hiddenMechanic) {
        clue.revealed = true;
        if (!clue.foundBy) {
          clue.foundBy = check.playerName;
          clue.foundById = check.playerId;
        }
        clue.hiddenMechanic.revealed = true;
        clue.hiddenMechanic.shared = false;
        clue.hiddenMechanic.foundBy = check.playerName;
        clue.hiddenMechanic.foundById = check.playerId;
      } else {
        clue.revealed = true;
        clue.shared = false;
        clue.foundBy = check.playerName;
        clue.foundById = check.playerId;
      }

      io.to(check.playerId).emit('clueRevealedAlert', {
        isHiddenMechanic: check.isHiddenMechanic,
        clue: serializeClueForPlayer(clue, finder),
        foundBy: check.playerName,
        roll: numericRoll,
        dc: check.dc,
        askToShare: true
      });
    } else {
      const randomFailMessage = FAIL_MESSAGES[Math.floor(Math.random() * FAIL_MESSAGES.length)];
      io.to(check.playerId).emit('clueCheckFailed', {
        message: randomFailMessage,
        roll: numericRoll,
        dc: check.dc
      });
    }

    broadcastState();
  });

  socket.on('shareClue', ({ clueId, isHiddenMechanic }) => {
    const player = players[socket.id];
    if (!player) return;
    const clue = sessionState.clues.find(c => c.id === clueId);
    if (!clue) return;

    if (isHiddenMechanic && clue.hiddenMechanic) {
      const isOwner = clue.hiddenMechanic.foundById === player.id || clue.hiddenMechanic.foundBy === player.name;
      if (!isOwner) return;
      clue.revealed = true;
      clue.shared = true;
      clue.hiddenMechanic.shared = true;
    } else {
      const isOwner = clue.foundById === player.id || clue.foundBy === player.name;
      if (!isOwner) return;
      clue.shared = true;
    }

    for (const [sid, p] of Object.entries(players)) {
      if (sid === socket.id) continue;
      io.to(sid).emit('clueRevealedAlert', {
        isHiddenMechanic: Boolean(isHiddenMechanic),
        clue: serializeClueForPlayer(clue, p),
        foundBy: isHiddenMechanic && clue.hiddenMechanic ? clue.hiddenMechanic.foundBy : clue.foundBy,
        roll: null,
        dc: null,
        askToShare: false
      });
    }

    broadcastState();
  });

  socket.on('toggleClue', ({ clueId, foundBy }) => {
    if (socket.id !== hostSocketId) return;
    const clue = sessionState.clues.find(c => c.id === clueId);
    if (!clue) return;

    clue.revealed = !clue.revealed;
    if (clue.revealed) {
      clue.shared = true;
      clue.foundBy = (foundBy || '').trim() || clue.foundBy || null;
      for (const [sid, p] of Object.entries(players)) {
        io.to(sid).emit('clueRevealedAlert', {
          isHiddenMechanic: false,
          clue: serializeClueForPlayer(clue, p),
          foundBy: clue.foundBy,
          roll: null,
          dc: null,
          askToShare: false
        });
      }
    } else {
      clue.shared = false;
      clue.foundBy = null;
      clue.foundById = null;
    }
    broadcastState();
  });

  socket.on('toggleHiddenMechanic', ({ clueId, foundBy }) => {
    if (socket.id !== hostSocketId) return;
    const clue = sessionState.clues.find(c => c.id === clueId);
    if (!clue || !clue.hiddenMechanic) return;

    clue.hiddenMechanic.revealed = !clue.hiddenMechanic.revealed;
    if (clue.hiddenMechanic.revealed) {
      clue.revealed = true;
      clue.shared = true;
      clue.hiddenMechanic.shared = true;
      const cleanFinder = (foundBy || '').trim() || clue.hiddenMechanic.foundBy || null;
      clue.hiddenMechanic.foundBy = cleanFinder;
      if (!clue.foundBy) clue.foundBy = cleanFinder;
      for (const [sid, p] of Object.entries(players)) {
        io.to(sid).emit('clueRevealedAlert', {
          isHiddenMechanic: true,
          clue: serializeClueForPlayer(clue, p),
          foundBy: cleanFinder,
          roll: null,
          dc: null,
          askToShare: false
        });
      }
    } else {
      clue.hiddenMechanic.shared = false;
      clue.hiddenMechanic.foundBy = null;
      clue.hiddenMechanic.foundById = null;
    }
    broadcastState();
  });

  socket.on('setAllClues', (revealed) => {
    if (socket.id !== hostSocketId) return;
    sessionState.clues.forEach(c => {
      c.revealed = Boolean(revealed);
      c.shared = Boolean(revealed);
      if (!revealed) {
        c.foundBy = null;
        c.foundById = null;
        if (c.hiddenMechanic) {
          c.hiddenMechanic.revealed = false;
          c.hiddenMechanic.shared = false;
          c.hiddenMechanic.foundBy = null;
          c.hiddenMechanic.foundById = null;
        }
      }
    });
    broadcastState();
  });

  socket.on('addClue', ({ title, location, description, suggestedQuestions, image }) => {
    if (socket.id !== hostSocketId) return;
    const cleanTitle = (title || '').trim();
    const cleanDesc = (description || '').trim();
    if (!cleanTitle || !cleanDesc) return;

    sessionState.clues.push({
      id: Date.now(),
      title: cleanTitle,
      location: (location || 'Sala de estar').trim(),
      image: (image || '').trim() || null,
      description: cleanDesc,
      suggestedQuestions: (suggestedQuestions || '')
        .split('|')
        .map(q => q.trim())
        .filter(Boolean),
      hiddenMechanic: null,
      revealed: false,
      shared: false,
      foundBy: null,
      foundById: null
    });
    broadcastState();
  });

  socket.on('kickPlayer', (playerId) => {
    if (socket.id !== hostSocketId) return;
    if (players[playerId]) {
      if (pendingCheck && pendingCheck.playerId === playerId) pendingCheck = null;
      if (sessionState.activeTurnPlayerId === playerId) sessionState.activeTurnPlayerId = null;
      io.to(playerId).emit('kicked', 'El anfitrión te ha retirado de la sesión.');
      delete players[playerId];
      broadcastState();
    }
  });

  socket.on('spellAnswer', (rawAnswer) => {
    if (socket.id !== hostSocketId) return;
    const normalized = (rawAnswer || '')
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Z0-9\s]/g, '');

    if (!normalized.trim()) return;
    io.emit('ouijaSpell', { answer: normalized.trim(), isQuick: false });
  });

  socket.on('quickAnswer', (token) => {
    if (socket.id !== hostSocketId) return;
    const allowed = ['SI', 'NO', 'ADIOS'];
    if (allowed.includes(token)) {
      io.emit('ouijaSpell', { answer: token, isQuick: true });
    }
  });

  socket.on('disconnect', () => {
    if (socket.id === hostSocketId) hostSocketId = null;
    if (pendingCheck && pendingCheck.playerId === socket.id) pendingCheck = null;
    if (sessionState.activeTurnPlayerId === socket.id) sessionState.activeTurnPlayerId = null;
    if (players[socket.id]) {
      delete players[socket.id];
      broadcastState();
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Servidor Ouija activo en http://localhost:${PORT}`);
  console.log(`Panel de Host en       http://localhost:${PORT}/host`);
});