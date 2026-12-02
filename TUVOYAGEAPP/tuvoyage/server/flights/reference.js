// Base de referência das passagens. São ESTIMATIVAS EDITORIAIS de ida e volta, classe econômica, 1 adulto,
// saindo de São Paulo (GRU/CGH/VCP) em época "normal", em reais. Não são cotações: servem de ponto de partida
// e vão sendo corrigidas pelos preços que o grupo registra e pelo provedor ao vivo (ver model.js).

export const REGIONS = {
  europe:    { label: 'Europa',            season: [1.10, 0.90, 0.88, 0.95, 0.97, 1.08, 1.25, 1.12, 0.95, 0.88, 0.86, 1.20] },
  northAm:   { label: 'América do Norte',  season: [1.10, 0.92, 0.95, 0.93, 0.92, 1.05, 1.22, 1.05, 0.88, 0.88, 0.92, 1.20] },
  caribbean: { label: 'Caribe e México',   season: [1.18, 1.05, 1.05, 0.98, 0.88, 0.95, 1.18, 0.98, 0.80, 0.82, 0.92, 1.20] },
  southCone: { label: 'Cone Sul',          season: [1.20, 1.10, 0.92, 0.88, 0.85, 0.90, 1.18, 1.00, 0.90, 0.90, 0.92, 1.15] },
  andes:     { label: 'Andes e Colômbia',  season: [1.12, 0.98, 0.92, 0.95, 0.92, 1.00, 1.18, 1.05, 0.88, 0.88, 0.92, 1.15] },
  asia:      { label: 'Ásia',              season: [1.10, 0.95, 0.98, 1.05, 0.92, 0.90, 1.12, 1.05, 0.92, 0.98, 0.95, 1.15] },
  africaMe:  { label: 'África e Oriente Médio', season: [1.12, 0.98, 0.95, 0.95, 0.90, 0.95, 1.18, 1.05, 0.92, 0.92, 0.95, 1.15] },
  brBeach:   { label: 'Brasil, praias e Nordeste', domestic: true, season: [1.25, 1.05, 0.90, 0.92, 0.85, 0.95, 1.25, 0.90, 0.85, 0.88, 0.90, 1.30] },
  brOther:   { label: 'Brasil, outras regiões',    domestic: true, season: [1.20, 1.00, 0.92, 0.95, 0.88, 0.92, 1.18, 0.90, 0.88, 0.92, 0.95, 1.25] },
};

// [nome, país, IATA, região, preço-base em R$]
const RAW = [
  ['Lisboa', 'Portugal', 'LIS', 'europe', 4600], ['Porto', 'Portugal', 'OPO', 'europe', 4700], ['Madri', 'Espanha', 'MAD', 'europe', 4500],
  ['Barcelona', 'Espanha', 'BCN', 'europe', 4800], ['Paris', 'França', 'CDG', 'europe', 5200], ['Londres', 'Reino Unido', 'LHR', 'europe', 5300],
  ['Roma', 'Itália', 'FCO', 'europe', 5200], ['Amsterdã', 'Países Baixos', 'AMS', 'europe', 5300], ['Atenas', 'Grécia', 'ATH', 'europe', 5600],
  ['Nova York', 'Estados Unidos', 'JFK', 'northAm', 3900], ['Miami', 'Estados Unidos', 'MIA', 'northAm', 3500], ['Orlando', 'Estados Unidos', 'MCO', 'northAm', 3400],
  ['Los Angeles', 'Estados Unidos', 'LAX', 'northAm', 4400], ['Toronto', 'Canadá', 'YYZ', 'northAm', 4400], ['Cidade do México', 'México', 'MEX', 'northAm', 3600],
  ['Cancún', 'México', 'CUN', 'caribbean', 3800], ['Punta Cana', 'República Dominicana', 'PUJ', 'caribbean', 3600], ['Cartagena', 'Colômbia', 'CTG', 'caribbean', 2900],
  ['Buenos Aires', 'Argentina', 'EZE', 'southCone', 1400], ['Bariloche', 'Argentina', 'BRC', 'southCone', 2300], ['Santiago', 'Chile', 'SCL', 'southCone', 1800],
  ['Montevidéu', 'Uruguai', 'MVD', 'southCone', 1500], ['Lima', 'Peru', 'LIM', 'andes', 2300], ['Cusco', 'Peru', 'CUZ', 'andes', 3000], ['Bogotá', 'Colômbia', 'BOG', 'andes', 2600],
  ['Tóquio', 'Japão', 'HND', 'asia', 7200], ['Seul', 'Coreia do Sul', 'ICN', 'asia', 7500], ['Bangkok', 'Tailândia', 'BKK', 'asia', 6500],
  ['Dubai', 'Emirados Árabes', 'DXB', 'africaMe', 5600], ['Cairo', 'Egito', 'CAI', 'africaMe', 5200], ['Cidade do Cabo', 'África do Sul', 'CPT', 'africaMe', 5600], ['Marrakech', 'Marrocos', 'RAK', 'africaMe', 4900],
  ['Salvador', 'Brasil', 'SSA', 'brBeach', 850], ['Maceió', 'Brasil', 'MCZ', 'brBeach', 950], ['Recife', 'Brasil', 'REC', 'brBeach', 900], ['Natal', 'Brasil', 'NAT', 'brBeach', 1000],
  ['Fortaleza', 'Brasil', 'FOR', 'brBeach', 1000], ['Porto Seguro', 'Brasil', 'BPS', 'brBeach', 850], ['Fernando de Noronha', 'Brasil', 'FEN', 'brBeach', 1800], ['São Luís (Lençóis)', 'Brasil', 'SLZ', 'brBeach', 1250],
  ['Florianópolis', 'Brasil', 'FLN', 'brOther', 650], ['Foz do Iguaçu', 'Brasil', 'IGU', 'brOther', 650], ['Rio de Janeiro', 'Brasil', 'GIG', 'brOther', 480],
  ['Gramado (Porto Alegre)', 'Brasil', 'POA', 'brOther', 750], ['Bonito (Campo Grande)', 'Brasil', 'CGR', 'brOther', 1100],
];

export const CATALOG = RAW.map(([name, country, iata, region, base]) => ({ name, country, iata, region, baseCents: base * 100 }));
export const byIata = (iata) => CATALOG.find((d) => d.iata === iata);

// Fator pela cidade de saída (distância/oferta de voos em relação a São Paulo).
const ORIGIN = { GRU: 1, CGH: 1, VCP: 1, GIG: 1.02, SDU: 1.02, CWB: 1.02, POA: 1.04, FLN: 1.05, BSB: 1.08, CNF: 1.08, VIX: 1.08, GYN: 1.1, SSA: 1.12, REC: 1.14, FOR: 1.14, NAT: 1.14, BEL: 1.2, CGB: 1.2, MAO: 1.25 };
export const originFactor = (iata) => ORIGIN[iata] ?? 1.15;

// Efeito da antecedência da compra (dias até a ida): menor perto da data, "ponto doce" de ~2 a 4 meses.
const LEAD_INTL = [[0, 1.45], [7, 1.35], [21, 1.2], [45, 1.05], [75, 1.0], [120, 1.0], [180, 1.05], [270, 1.1], [360, 1.16]];
const LEAD_DOM = [[0, 1.5], [7, 1.4], [21, 1.2], [40, 1.05], [70, 1.0], [110, 1.0], [180, 1.06], [270, 1.12], [360, 1.18]];
export function leadFactor(days, domestic) {
  const pts = domestic ? LEAD_DOM : LEAD_INTL;
  if (days <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (days <= pts[i][0]) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      return y0 + ((y1 - y0) * (days - x0)) / (x1 - x0);
    }
  }
  return pts.at(-1)[1];
}
