// Categorização por regras, sem IA.
// 1) Regra aprendida (você já categorizou essa loja antes) → 2) palavras-chave → 3) "a categorizar".

/** Chave estável da loja: maiúsculas, sem acento, só letras/números. */
export function merchantKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

// Prefixos de maquininha/intermediador que não fazem parte do nome da loja.
const PROCESSOR_PREFIX = /^(?:DL|PG|PAG|MP|EC|IZ|SUMUP|PAYPAL|EBN|DM|EBANX|PICPAY|STONE|CIELO|GETNET|SQ|HNA|MERCPAGO|MERCADOPAGO|PAGSEGURO|PAGBANK|ZP|APP|SHOPEE|LV|PAYU)\s*\*\s*/i

/** Nome bonito sugerido para a loja (você pode renomear no app). */
export function prettyMerchant(raw: string): string {
  let s = raw.trim().replace(PROCESSOR_PREFIX, '')
  s = s.replace(/\s+/g, ' ')
  const lower = s.toLowerCase()
  return lower.replace(/(^|[\s\-/&.(])([a-zà-ú])/g, (_m, p: string, c: string) => p + c.toUpperCase())
}

// Ordem importa: a primeira categoria que casar vence.
// "=PALAVRA" casa só a palavra inteira; sem "=", casa em qualquer parte do nome (sem espaços).
export const KEYWORD_RULES: Array<{ category: string; keywords: string[] }> = [
  {
    category: 'Alimentação',
    keywords: ['IFOOD', '=IFD', 'UBEREATS', 'UBER EATS', 'RAPPI', 'ZEDELIVERY', '=ZE', 'SUSHI', 'RESTAURANTE', 'RESTAUR', 'LANCHONETE', 'LANCHES', 'PADARIA', 'PANIFIC', 'PIZZA', 'BURGER', 'BURGUER', 'MCDONALD', '=MC DONALDS', '=BK', 'STARBUCKS', '=CAFE', 'CAFETERIA', 'COFFEE', '=BAR', 'BOTECO', 'CHURRASC', 'OUTBACK', 'COCOBAMBU', 'SPOLETO', 'GIRAFFAS', 'HABIBS', 'SUBWAY', 'KFC', 'POPEYES', 'AÇAI', 'ACAI', 'SORVET', 'DOCERIA', 'CONFEITARIA', 'PASTEL', 'TEMAKI', 'GRILL', 'BISTRO', 'COZINHA', 'DELIVERY', 'FOOD'],
  },
  {
    category: 'Mercado',
    keywords: ['SUPERMERC', 'MERCADINHO', '=MERCADO', 'HIPERMERC', 'CARREFOUR', 'ASSAI', 'ATACADAO', 'PAODEACUCAR', '=PAO DE ACUCAR', '=EXTRA', 'HORTIFRUTI', 'SACOLAO', 'ATACAREJO', 'GUANABARA', 'PREZUNIC', 'MUNDIAL', 'ZONASUL', 'SAMSCLUB', 'MAKRO', '=DIA', 'OXXO', 'MINUTO', 'HIROTA', 'ST MARCHE', 'STMARCHE', 'NATURAL DA TERRA'],
  },
  {
    category: 'Transporte',
    keywords: ['UBER', '=99', '99APP', '99POP', '99 TAXI', 'CABIFY', 'INDRIVE', 'TAXI', 'POSTO', 'SHELL', 'IPIRANGA', 'PETROBRAS', 'BR MANIA', 'COMBUST', 'ESTAPAR', 'ESTACIONA', 'SEMPARAR', 'SEM PARAR', 'VELOE', 'CONECTCAR', 'PEDAGIO', 'METRO', 'BILHETEUNICO', 'RIOCARD', '=JAE', 'BUSER', 'CLICKBUS', 'RODOVIARIA'],
  },
  {
    category: 'Assinaturas',
    keywords: ['NETFLIX', 'SPOTIFY', 'HBOMAX', 'HELPHBOMAX', '=MAX', 'DISNEY', 'PRIMEVIDEO', 'AMAZONPRIME', 'PRIME VIDEO', 'YOUTUBE', 'APPLECOMBILL', 'APPLE COM BILL', '=APPLE', 'ICLOUD', 'GOOGLE', 'CLAUDE', 'ANTHROPIC', 'OPENAI', 'CHATGPT', 'DEEZER', 'GLOBOPLAY', 'PARAMOUNT', 'CRUNCHYROLL', 'TWITCH', 'PATREON', 'MICROSOFT', 'XBOXGAMEPASS', 'PLAYSTATIONPLUS', 'CANVA', 'ADOBE', 'NOTION', 'DROPBOX', 'TELECINE', 'MUBI', 'STARPLUS', 'DUOLINGO', 'TINDER', 'BUMBLE'],
  },
  {
    category: 'Compras',
    keywords: ['AMAZON', 'MERCADOLIVRE', 'MERCADO LIVRE', 'MERCADOLIBRE', 'SHOPEE', 'SHEIN', 'ALIEXPRESS', 'TEMU', 'MAGALU', 'MAGAZINELUIZA', 'AMERICANAS', 'CASASBAHIA', 'PONTOFRIO', 'KABUM', 'RENNER', 'RIACHUELO', '=C A', '=CEA', 'ZARA', 'HERING', 'CENTAURO', 'NETSHOES', 'DECATHLON', 'LEROY', 'TOKSTOK', 'ETNA', 'CAMICADO', 'NIKE', 'ADIDAS', 'LOJA', 'SHOPPING'],
  },
  {
    category: 'Saúde',
    keywords: ['DROGA', 'FARMA', '=RAIA', 'PACHECO', 'PAGUEMENOS', 'PAGUE MENOS', 'PANVEL', 'VENANCIO', 'HOSPITAL', 'CLINICA', 'LABORAT', 'ODONTO', 'DENTIST', 'MEDIC', 'PSICOLOG', 'UNIMED', '=AMIL', 'SULAMERICA', 'BRADESCOSAUDE', 'HAPVIDA', 'SMARTFIT', 'SMART FIT', 'ACADEMIA', 'BLUEFIT', 'GYMPASS', 'WELLHUB', 'TOTALPASS'],
  },
  {
    category: 'Lazer',
    keywords: ['CINEMA', 'CINEMARK', 'KINOPLEX', '=UCI', 'INGRESSO', 'SYMPLA', 'EVENTIM', 'TICKET', 'STEAM', 'PLAYSTATION', 'XBOX', 'NINTENDO', 'EPIC GAMES', 'EPICGAMES', '=RIOT', 'ROBLOX', 'TEATRO', 'MUSEU', 'PARQUE', 'SHOW', 'BALADA', 'BOLICHE'],
  },
  {
    category: 'Beleza',
    keywords: ['SALAO', 'BARBEARIA', 'BARBER', 'CABELEIR', 'MANICURE', 'ESTETICA', 'SEPHORA', 'BOTICARIO', 'NATURA', 'AVON', 'EUDORA', 'QUEM DISSE BERENICE', 'QDB', 'BELEZA', 'COSMETIC', 'PERFUM'],
  },
  {
    category: 'Casa',
    keywords: ['ENEL', '=LIGHT', 'CEMIG', 'COPEL', 'CPFL', 'ELETROPAULO', 'NEOENERGIA', 'SABESP', 'CEDAE', 'AGUAS', 'COMGAS', 'NATURGY', '=CLARO', '=VIVO', '=TIM', '=OI', 'NET SERVICOS', 'CONDOMINIO', 'ALUGUEL', 'QUINTOANDAR', 'IMOBILIARIA', '=GAS', 'INTERNET', 'TELEFONICA'],
  },
  {
    category: 'Viagem',
    keywords: ['AIRBNB', 'BOOKING', 'LATAM', '=GOL', 'AZUL', 'TAP AIR', 'HOTEL', 'POUSADA', 'HOSTEL', 'DECOLAR', 'HURB', '123MILHAS', 'MAXMILHAS', 'LOCALIZA', 'MOVIDA', '=UNIDAS'],
  },
  {
    category: 'Pets',
    keywords: ['PETZ', 'COBASI', 'PETLOVE', 'PETSHOP', 'PET SHOP', 'VETERIN', '=PET'],
  },
  {
    category: 'Educação',
    keywords: ['ESCOLA', 'COLEGIO', 'FACULDADE', 'UNIVERSIDADE', 'CURSO', 'UDEMY', 'ALURA', 'COURSERA', 'HOTMART', 'LIVRARIA', 'SARAIVA', 'KINDLE'],
  },
]

export interface LearnedRule {
  merchant_key: string
  category_id: string | null
  display_name: string | null
}

/** Categoria sugerida por palavra-chave (nome da categoria) ou null. */
export function keywordCategory(raw: string): string | null {
  const key = merchantKey(raw)
  if (!key) return null
  const compact = key.replace(/ /g, '')
  const tokens = ` ${key} `
  for (const rule of KEYWORD_RULES) {
    for (const kw of rule.keywords) {
      if (kw.startsWith('=')) {
        const word = merchantKey(kw.slice(1))
        if (word && tokens.includes(` ${word} `)) return rule.category
      } else {
        const k = merchantKey(kw).replace(/ /g, '')
        if (k.length >= 3 && compact.includes(k)) return rule.category
      }
    }
  }
  return null
}

export interface CategorizeResult {
  categoryId: string | null
  displayName: string
  via: 'aprendida' | 'palavra-chave' | 'nenhuma'
}

/**
 * @param categoriesByName mapa nome → id das categorias do usuário (kind certo)
 */
export function categorize(
  merchantRaw: string | null,
  learned: LearnedRule | null,
  categoriesByName: Record<string, string>,
): CategorizeResult {
  const raw = merchantRaw ?? ''
  const displayName = learned?.display_name || (raw ? prettyMerchant(raw) : 'Sem descrição')
  if (learned?.category_id) return { categoryId: learned.category_id, displayName, via: 'aprendida' }
  const name = raw ? keywordCategory(raw) : null
  if (name && categoriesByName[name]) return { categoryId: categoriesByName[name], displayName, via: 'palavra-chave' }
  return { categoryId: null, displayName, via: 'nenhuma' }
}
