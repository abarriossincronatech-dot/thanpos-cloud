import sharp from 'sharp';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const sourceDir = process.env.CATALOG_SOURCE || 'C:/Users/Anthony/bodega-pos-ve/bodega-pos-ve/catalogo';
const targetDir = path.join(root, 'public', 'catalogo');
const dataDir = path.join(root, 'src', 'data');
await mkdir(targetDir, { recursive: true });
await mkdir(dataDir, { recursive: true });

const BRANDS = [
  '7up', 'ace', 'alpina', 'always', 'ariel', 'avelina', 'axion', 'babysec', 'bertolli', 'bimbo', 'bon bon bum',
  'cafe el penon', 'cafe madrid', 'cafe puro', 'cafe san domingo', 'california', 'capri', 'cheese tris', 'cheetos',
  'chef', 'chinotto', 'cif', 'cigala', 'clorox', 'clover', 'club social', 'coca cola', 'cocosette', 'colgate',
  'crisco', 'del monte', 'diamond', 'diana', 'domestos', 'dona emilia', 'doritos', 'dove', 'downy', 'el nacional',
  'el penon', 'el rey', 'ensueno', 'eveba', 'fabuloso', 'fama de america', 'fresca', 'frescolita', 'gama', 'gatorade',
  'gelatina royal', 'gillette', 'golden', 'goya', 'granoro', 'harina juana', 'harina pan', 'head shoulders',
  'heinz', 'hellmann s', 'hit', 'huggies', 'iberia', 'induveca', 'jabon azul las llave', 'jabon las llave',
  'kaly', 'kellogg s', 'knorr', 'konfyt', 'kotex', 'kraft', 'la campina', 'la comadre', 'la costena', 'la espanola',
  'la especial', 'la giralda', 'la llave', 'la pastora', 'la perfecta', 'la vienesa', 'leudante royal', 'lipton',
  'listerine', 'maggi', 'maizina americana', 'maltin polar', 'mani la especial', 'margarita', 'maria dorada',
  'maria puig', 'marigold', 'marilu', 'mary', 'maseca', 'mavesa', 'mazeite', 'milo', 'minalba', 'mistolin',
  'mi vaca', 'monster', 'montalban', 'natuchips', 'nelly', 'nescafe', 'nesquik', 'nestea', 'nestle', 'nevex',
  'nivea', 'nucita', 'nugaton', 'nutella', 'nutribela', 'oreo', 'oscar mayer', 'palmolive', 'pampero', 'pampers',
  'pantene', 'parmalat', 'pepito', 'pepsi', 'pepsodent', 'ping pong', 'pinol', 'pirulin', 'platanitos margarita',
  'platanitos natuchips', 'plumrose', 'polar', 'primor', 'pringles', 'protex', 'pudin royal', 'pura vida',
  'p a n', 'quaker', 'queso llanero', 'queso paisa', 'quipesa', 'red bull', 'rexona', 'ricura', 'rikesa',
  'robin hood', 'ronco', 'rosal', 'ruffles', 'samba', 'savital', 'savoy', 'scott', 'sensodyne', 'suavitel',
  'supercoco', 'susy', 'tide', 'toddy', 'torondoy', 'toronto', 'tosticos', 'trident', 'ucab', 'underwood',
  'vatel', 'vel rosa', 'vim', 'yukery',
];

const WORDS = {
  refresco: 'Refresco', refrescos: 'Refresco', agua: 'Agua', mineral: 'Mineral', jugo: 'Jugo', malta: 'Malta',
  cerveza: 'Cerveza', cafe: 'Café', molido: 'Molido', grano: 'en Grano', instantaneo: 'Instantáneo', te: 'Té',
  leche: 'Leche', descremada: 'Descremada', completa: 'Completa', condensada: 'Condensada', en: 'en', polvo: 'Polvo',
  queso: 'Queso', blanco: 'Blanco', duro: 'Duro', amarillo: 'Amarillo', gouda: 'Gouda', lonchas: 'Lonchas',
  yogurt: 'Yogurt', mantequilla: 'Mantequilla', margarina: 'Margarina', crema: 'Crema', arequipe: 'Arequipe',
  arroz: 'Arroz', blanco: 'Blanco', premium: 'Premium', integral: 'Integral', harina: 'Harina', trigo: 'Trigo',
  maiz: 'Maíz', amarilla: 'Amarilla', blanca: 'Blanca', dulce: 'Dulce', para: 'para', cachapas: 'Cachapas',
  pasta: 'Pasta', corta: 'Corta', larga: 'Larga', espagueti: 'Espagueti', penne: 'Penne', linguine: 'Linguine',
  vermicelli: 'Vermicelli', pluma: 'Pluma', tornillo: 'Tornillo', azucar: 'Azúcar', refinada: 'Refinada',
  morena: 'Morena', panela: 'Panela', papelon: 'Papelón', frijoles: 'Frijoles', negros: 'Negros', rojos: 'Rojos',
  caraotas: 'Caraotas', lentejas: 'Lentejas', garbanzos: 'Garbanzos', arvejas: 'Arvejas', guisantes: 'Guisantes',
  aceite: 'Aceite', oliva: 'Oliva', extra: 'Extra', virgen: 'Virgen', girasol: 'Girasol', soya: 'Soya',
  vegetal: 'Vegetal', mezcla: 'Mezcla', atun: 'Atún', sardinas: 'Sardinas', salsa: 'Salsa', tomate: 'Tomate',
  ketchup: 'Ketchup', mayonesa: 'Mayonesa', mostaza: 'Mostaza', bbq: 'BBQ', inglesa: 'Inglesa', ajo: 'Ajo',
  picante: 'Picante', chocolate: 'Chocolate', galleta: 'Galleta', rellena: 'Rellena', relleno: 'Relleno',
  cereal: 'Cereal', snack: 'Snack', papas: 'Papas', fritas: 'Fritas', mani: 'Maní', caramelos: 'Caramelos',
  chupeta: 'Chupeta', gelatina: 'Gelatina', pudin: 'Pudín', caldo: 'Caldo', cubito: 'Cubito', sopa: 'Sopa',
  vinagre: 'Vinagre', sal: 'Sal', pan: 'Pan', sandwich: 'Sándwich', hot: 'Hot', dog: 'Dog', jamon: 'Jamón',
  mortadela: 'Mortadela', salchichas: 'Salchichas', salami: 'Salamí', detergente: 'Detergente', jabon: 'Jabón',
  barra: 'Barra', polvo: 'Polvo', liquido: 'Líquido', cloro: 'Cloro', blanqueador: 'Blanqueador',
  limpiador: 'Limpiador', cremoso: 'Cremoso', multiusos: 'Multiusos', lavaplatos: 'Lavaplatos',
  suavizante: 'Suavizante', ropa: 'Ropa', desinfectante: 'Desinfectante', papel: 'Papel', higienico: 'Higiénico',
  toallas: 'Toallas', sanitarias: 'Sanitarias', humedas: 'Húmedas', panales: 'Pañales', shampoo: 'Shampoo',
  desodorante: 'Desodorante', pasta: 'Pasta', dental: 'Dental', cepillo: 'Cepillo', enjuague: 'Enjuague',
  bucal: 'Bucal', afeitadora: 'Afeitadora', maquina: 'Máquina', afeitar: 'Afeitar', desechable: 'Desechable',
};

const CATEGORY_RULES = [
  { category: 'Bebidas', words: ['refresco', 'agua', 'jugo', 'malta', 'cerveza', 'monster', 'gatorade', 'red bull', 'nestea', 'chinotto', 'pepsi', 'coca cola', 'frescolita', 'golden', 'yukery', 'hit', 'maltin', 'fresca'] },
  { category: 'Lácteos', words: ['leche', 'queso', 'yogurt', 'mantequilla', 'margarina', 'crema', 'arequipe', 'condensada'] },
  { category: 'Limpieza', words: ['detergente', 'jabon', 'cloro', 'limpiador', 'lavaplatos', 'suavizante', 'desinfectante', 'papel', 'toallas', 'panales', 'shampoo', 'desodorante', 'dental', 'afeitadora', 'enjuague', 'cepillo'] },
  { category: 'Granos', words: ['arroz', 'harina', 'pasta', 'azucar', 'frijoles', 'caraotas', 'lentejas', 'garbanzos', 'avena', 'maizina', 'panela', 'espagueti', 'penne'] },
  { category: 'Charcutería', words: ['jamon', 'mortadela', 'salchicha', 'salami', 'vienesa'] },
  { category: 'Panadería', words: ['pan', 'sandwich', 'cachapas'] },
];

function titleName(base) {
  let name = base.replace(/\.(png|webp|jpg|jpeg)$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  for (const brand of BRANDS.sort((a, b) => b.length - a.length)) {
    if (name.startsWith(brand + ' ')) {
      const rest = name.slice(brand.length + 1);
      name = brand.split(' ').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ') + ' ' + rest;
      break;
    }
  }
  return name
    .split(' ')
    .map((word) => {
      if (/^\d+$/.test(word)) return word;
      if (word === 'l' || word === 'ml' || word === 'g' || word === 'kg') return word.toUpperCase();
      if (word === 'unidades' || word === 'unidad') return word;
      return WORDS[word] ?? (word.charAt(0).toUpperCase() + word.slice(1));
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function categoryFor(name) {
  const lower = name.toLowerCase();
  for (const rule of CATEGORY_RULES) {
    if (rule.words.some((word) => lower.includes(word))) return rule.category;
  }
  return 'Abarrotes';
}

const files = (await readdir(sourceDir)).filter((file) => /\.(png|jpg|jpeg|webp)$/i.test(file)).sort();
const catalog = [];
let done = 0;
for (const file of files) {
  const base = file.replace(/\.(png|jpg|jpeg|webp)$/i, '');
  const target = `${base}.webp`;
  await sharp(path.join(sourceDir, file))
    .resize(360, 360, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 78, effort: 4 })
    .toFile(path.join(targetDir, target));
  const name = titleName(file);
  catalog.push({
    file: target,
    name,
    category: categoryFor(name),
    tax_type: 'G',
    image_url: `/catalogo/${target}`,
  });
  done += 1;
  if (done % 40 === 0) console.log(`${done}/${files.length}`);
}

await writeFile(path.join(dataDir, 'catalog.json'), JSON.stringify(catalog, null, 2), 'utf8');
await writeFile(path.join(targetDir, 'catalog.json'), JSON.stringify(catalog, null, 2), 'utf8');
console.log(`Catálogo listo: ${catalog.length} imágenes en ${targetDir}`);
