import type { FoodCategory } from '../src/types/diet.ts';

export interface SuggestedAlternative {
  name: string;
  quantity: number;
  unit: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  category: FoodCategory;
  reason?: string;
}

interface RefFood {
  name: string;
  keywords: string[];
  category: FoodCategory;
  per100: { kcal: number; protein: number; carbs: number; fat: number };
  tags: ('veg' | 'vegan' | 'lactose_free' | 'gluten_free' | 'fish' | 'meat' | 'dairy' | 'quick')[];
  note: string;
}

interface FoodGroup {
  id: string;
  matchBy: 'protein' | 'carbs' | 'fat' | 'kcal';
  keywords: string[];
  items: RefFood[];
}

const FOOD_GROUPS: FoodGroup[] = [
  {
    id: 'lean_protein',
    matchBy: 'protein',
    keywords: [
      'pollo',
      'tacchino',
      'merluzzo',
      'nasello',
      'orata',
      'branzino',
      'spigola',
      'platessa',
      'tonno',
      'bresaola',
      'albumi',
      'albume',
      'vitello',
      'manzo magro',
      'gamberi',
      'gamberetti',
      'seppia',
      'calamari',
      'tofu',
      'tempeh',
      'seitan',
      'salmone',
      'sgombro',
      'sarde',
      'trota',
      'pesce spada',
      'prosciutto crudo',
      'fesa',
    ],
    items: [
      {
        name: 'Petto di pollo',
        keywords: ['pollo'],
        category: 'Carne e Pesce',
        per100: { kcal: 110, protein: 23, carbs: 0, fat: 1.4 },
        tags: ['lactose_free', 'gluten_free', 'meat', 'quick'],
        note: 'Fonte proteica magra e versatile',
      },
      {
        name: 'Fesa di tacchino',
        keywords: ['tacchino', 'fesa'],
        category: 'Carne e Pesce',
        per100: { kcal: 107, protein: 23.5, carbs: 0, fat: 1.2 },
        tags: ['lactose_free', 'gluten_free', 'meat', 'quick'],
        note: 'Profilo quasi identico al pollo, leggermente più magra',
      },
      {
        name: 'Merluzzo / nasello',
        keywords: ['merluzzo', 'nasello'],
        category: 'Carne e Pesce',
        per100: { kcal: 82, protein: 18, carbs: 0, fat: 0.7 },
        tags: ['lactose_free', 'gluten_free', 'fish', 'quick'],
        note: 'Pesce bianco molto leggero e digeribile',
      },
      {
        name: 'Orata o branzino',
        keywords: ['orata', 'branzino', 'spigola'],
        category: 'Carne e Pesce',
        per100: { kcal: 112, protein: 20, carbs: 0, fat: 3.5 },
        tags: ['lactose_free', 'gluten_free', 'fish'],
        note: 'Ottima alternativa di pesce bianco saporito',
      },
      {
        name: 'Tonno al naturale',
        keywords: ['tonno'],
        category: 'Carne e Pesce',
        per100: { kcal: 103, protein: 23, carbs: 0, fat: 1.0 },
        tags: ['lactose_free', 'gluten_free', 'fish', 'quick'],
        note: 'Pronto subito senza cottura',
      },
      {
        name: 'Salmone fresco',
        keywords: ['salmone'],
        category: 'Carne e Pesce',
        per100: { kcal: 208, protein: 20, carbs: 0, fat: 13.4 },
        tags: ['lactose_free', 'gluten_free', 'fish'],
        note: 'Ricco di omega-3, porzione più piccola rispetto a carni magre',
      },
      {
        name: 'Sgombro al naturale',
        keywords: ['sgombro'],
        category: 'Carne e Pesce',
        per100: { kcal: 165, protein: 19, carbs: 0, fat: 9.8 },
        tags: ['lactose_free', 'gluten_free', 'fish', 'quick'],
        note: 'Pesce azzurro pratico e ricco di grassi buoni',
      },
      {
        name: 'Bresaola',
        keywords: ['bresaola'],
        category: 'Carne e Pesce',
        per100: { kcal: 151, protein: 32, carbs: 0, fat: 2.6 },
        tags: ['lactose_free', 'gluten_free', 'meat', 'quick'],
        note: 'Ideale per pasti freddi e veloci',
      },
      {
        name: 'Albume d’uovo pastorizzato',
        keywords: ['albume', 'albumi'],
        category: 'Latticini e Uova',
        per100: { kcal: 52, protein: 10.9, carbs: 0.7, fat: 0.2 },
        tags: ['veg', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Solo proteine pure con pochissime calorie',
      },
      {
        name: 'Tofu al naturale',
        keywords: ['tofu'],
        category: 'Legumi e Dispensa',
        per100: { kcal: 120, protein: 12.5, carbs: 1.9, fat: 7.0 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Alternativa vegetale ad alto apporto proteico',
      },
      {
        name: 'Tempeh',
        keywords: ['tempeh'],
        category: 'Legumi e Dispensa',
        per100: { kcal: 193, protein: 19, carbs: 9.4, fat: 10.8 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free'],
        note: 'Soia fermentata ricca di proteine vegetali e fibre',
      },
      {
        name: 'Gamberi',
        keywords: ['gamberi', 'gamberetti'],
        category: 'Carne e Pesce',
        per100: { kcal: 85, protein: 18, carbs: 0.9, fat: 0.9 },
        tags: ['lactose_free', 'gluten_free', 'fish', 'quick'],
        note: 'Cottura rapida in 3-4 minuti',
      },
    ],
  },
  {
    id: 'dairy_protein',
    matchBy: 'protein',
    keywords: [
      'yogurt greco',
      'skyr',
      'ricotta',
      'fiocchi di latte',
      'feta',
      'quark',
      'mozzarella light',
      'primo sale',
      'crescenza light',
      'yogurt',
      'kefir',
    ],
    items: [
      {
        name: 'Yogurt greco 0%',
        keywords: ['yogurt greco', 'yogurt'],
        category: 'Latticini e Uova',
        per100: { kcal: 59, protein: 10, carbs: 3.6, fat: 0.4 },
        tags: ['veg', 'gluten_free', 'dairy', 'quick'],
        note: 'Cremoso, proteico e poverissimo di grassi',
      },
      {
        name: 'Skyr naturale',
        keywords: ['skyr'],
        category: 'Latticini e Uova',
        per100: { kcal: 63, protein: 11, carbs: 4.0, fat: 0.2 },
        tags: ['veg', 'gluten_free', 'dairy', 'quick'],
        note: 'Simile allo yogurt greco con un filo più proteine',
      },
      {
        name: 'Fiocchi di latte light',
        keywords: ['fiocchi di latte'],
        category: 'Latticini e Uova',
        per100: { kcal: 82, protein: 13, carbs: 2.5, fat: 2.2 },
        tags: ['veg', 'gluten_free', 'dairy', 'quick'],
        note: 'Ottima alternativa salata ad alto contenuto proteico',
      },
      {
        name: 'Ricotta vaccina light',
        keywords: ['ricotta'],
        category: 'Latticini e Uova',
        per100: { kcal: 105, protein: 11, carbs: 3.5, fat: 5.0 },
        tags: ['veg', 'gluten_free', 'dairy', 'quick'],
        note: 'Delicata, adatta sia al dolce che al salato',
      },
      {
        name: 'Yogurt di soia naturale',
        keywords: ['soia'],
        category: 'Latticini e Uova',
        per100: { kcal: 48, protein: 4.2, carbs: 2.4, fat: 2.2 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Opzione vegetale e senza lattosio',
      },
      {
        name: 'Uova intere',
        keywords: ['uova', 'uovo'],
        category: 'Latticini e Uova',
        per100: { kcal: 143, protein: 12.6, carbs: 0.7, fat: 9.5 },
        tags: ['veg', 'lactose_free', 'gluten_free'],
        note: 'Proteine complete ad alto valore biologico',
      },
    ],
  },
  {
    id: 'carbs_grains',
    matchBy: 'carbs',
    keywords: [
      'riso',
      'pasta',
      'farro',
      'orzo',
      'quinoa',
      'avena',
      'fiocchi d’avena',
      'fiocchi di avena',
      'cous cous',
      'couscous',
      'bulgur',
      'miglio',
      'grano saraceno',
      'patate',
      'patata',
      'patata dolce',
      'pane',
      'gallette',
      'fette biscottate',
      'segale',
      'piadina',
      'polenta',
      'gnocchi',
      'cereali',
    ],
    items: [
      {
        name: 'Riso basmati',
        keywords: ['riso', 'basmati'],
        category: 'Cereali e Pane',
        per100: { kcal: 350, protein: 8.5, carbs: 77, fat: 0.6 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free'],
        note: 'Senza glutine e facile da digerire',
      },
      {
        name: 'Pasta integrale',
        keywords: ['pasta'],
        category: 'Cereali e Pane',
        per100: { kcal: 348, protein: 13, carbs: 66, fat: 2.5 },
        tags: ['veg', 'vegan', 'lactose_free'],
        note: 'Più fibre e maggior sazietà',
      },
      {
        name: 'Farro perlato',
        keywords: ['farro'],
        category: 'Cereali e Pane',
        per100: { kcal: 340, protein: 13, carbs: 67, fat: 2.0 },
        tags: ['veg', 'vegan', 'lactose_free'],
        note: 'Ottimo anche freddo in insalata',
      },
      {
        name: 'Quinoa',
        keywords: ['quinoa'],
        category: 'Cereali e Pane',
        per100: { kcal: 368, protein: 14, carbs: 64, fat: 6.1 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free'],
        note: 'Senza glutine con più proteine dei cereali classici',
      },
      {
        name: 'Fiocchi d’avena',
        keywords: ['avena'],
        category: 'Cereali e Pane',
        per100: { kcal: 379, protein: 13, carbs: 66, fat: 6.5 },
        tags: ['veg', 'vegan', 'lactose_free', 'quick'],
        note: 'Carboidrati a lento rilascio e beta-glucani',
      },
      {
        name: 'Patate lesse o al forno',
        keywords: ['patate', 'patata'],
        category: 'Cereali e Pane',
        per100: { kcal: 77, protein: 2.0, carbs: 17.5, fat: 0.1 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free'],
        note: 'Volume molto alto e grande potere saziante',
      },
      {
        name: 'Pane integrale',
        keywords: ['pane'],
        category: 'Cereali e Pane',
        per100: { kcal: 247, protein: 9.0, carbs: 45, fat: 2.8 },
        tags: ['veg', 'vegan', 'lactose_free', 'quick'],
        note: 'Pronto all’uso senza cottura',
      },
      {
        name: 'Gallette di riso o mais',
        keywords: ['gallette'],
        category: 'Cereali e Pane',
        per100: { kcal: 387, protein: 7.5, carbs: 81, fat: 2.8 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Sostituto croccante e senza glutine',
      },
      {
        name: 'Cous cous integrale',
        keywords: ['cous cous', 'couscous'],
        category: 'Cereali e Pane',
        per100: { kcal: 356, protein: 12.8, carbs: 70, fat: 1.5 },
        tags: ['veg', 'vegan', 'lactose_free', 'quick'],
        note: 'Si reidrata in 5 minuti',
      },
    ],
  },
  {
    id: 'legumes',
    matchBy: 'kcal',
    keywords: ['ceci', 'lenticchie', 'fagioli', 'piselli', 'fave', 'edamame', 'hummus', 'lupini'],
    items: [
      {
        name: 'Ceci cotti',
        keywords: ['ceci'],
        category: 'Legumi e Dispensa',
        per100: { kcal: 120, protein: 7.0, carbs: 18, fat: 2.2 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Buon equilibrio tra fibre, proteine e carboidrati',
      },
      {
        name: 'Lenticchie cotte',
        keywords: ['lenticchie'],
        category: 'Legumi e Dispensa',
        per100: { kcal: 92, protein: 7.5, carbs: 14.5, fat: 0.4 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Leggere, ricche di ferro vegetale e fibre',
      },
      {
        name: 'Fagioli cannellini cotti',
        keywords: ['fagioli', 'cannellini'],
        category: 'Legumi e Dispensa',
        per100: { kcal: 100, protein: 7.0, carbs: 16, fat: 0.6 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Morbidi e adatti anche a vellutate o insalate',
      },
      {
        name: 'Piselli cotti',
        keywords: ['piselli'],
        category: 'Legumi e Dispensa',
        per100: { kcal: 84, protein: 5.4, carbs: 14.5, fat: 0.4 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free'],
        note: 'Delicati e rapidi da cucinare',
      },
      {
        name: 'Edamame sgusciati',
        keywords: ['edamame'],
        category: 'Legumi e Dispensa',
        per100: { kcal: 121, protein: 11.9, carbs: 8.9, fat: 5.2 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'I legumi con la quota proteica più alta',
      },
    ],
  },
  {
    id: 'fats_nuts',
    matchBy: 'fat',
    keywords: [
      'olio',
      'evo',
      'mandorle',
      'noci',
      'nocciole',
      'anacardi',
      'pistacchi',
      'arachidi',
      'burro di arachidi',
      'avocado',
      'semi',
      'cioccolato fondente',
      'pinoli',
    ],
    items: [
      {
        name: 'Olio extravergine d’oliva',
        keywords: ['olio', 'evo'],
        category: 'Grassi e Frutta Secca',
        per100: { kcal: 884, protein: 0, carbs: 0, fat: 100 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Fonte di grassi monoinsaturi per eccellenza',
      },
      {
        name: 'Mandorle',
        keywords: ['mandorle'],
        category: 'Grassi e Frutta Secca',
        per100: { kcal: 579, protein: 21, carbs: 22, fat: 50 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Ricche di vitamina E e grassi buoni',
      },
      {
        name: 'Noci',
        keywords: ['noci'],
        category: 'Grassi e Frutta Secca',
        per100: { kcal: 654, protein: 15, carbs: 14, fat: 65 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Ottimo apporto di omega-3 vegetali',
      },
      {
        name: 'Burro di arachidi 100%',
        keywords: ['arachidi', 'burro di'],
        category: 'Grassi e Frutta Secca',
        per100: { kcal: 588, protein: 25, carbs: 20, fat: 50 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Ideale su pane, gallette o yogurt',
      },
      {
        name: 'Avocado',
        keywords: ['avocado'],
        category: 'Ortofrutta',
        per100: { kcal: 160, protein: 2, carbs: 8.5, fat: 14.7 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Grassi buoni con un volume molto più saziante',
      },
      {
        name: 'Semi di chia o lino',
        keywords: ['semi', 'chia', 'lino'],
        category: 'Grassi e Frutta Secca',
        per100: { kcal: 486, protein: 17, carbs: 42, fat: 31 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Ottimi per arricchire bowl e insalate',
      },
    ],
  },
  {
    id: 'fruits',
    matchBy: 'kcal',
    keywords: [
      'mela',
      'pera',
      'banana',
      'kiwi',
      'arancia',
      'mandarino',
      'fragole',
      'mirtilli',
      'lamponi',
      'frutti di bosco',
      'pesca',
      'albicocca',
      'ananas',
      'melone',
      'anguria',
      'uva',
    ],
    items: [
      {
        name: 'Mela',
        keywords: ['mela'],
        category: 'Ortofrutta',
        per100: { kcal: 52, protein: 0.3, carbs: 14, fat: 0.2 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Ricca di pectina e molto saziante',
      },
      {
        name: 'Pera',
        keywords: ['pera'],
        category: 'Ortofrutta',
        per100: { kcal: 57, protein: 0.4, carbs: 15, fat: 0.1 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Fibre solubili e sapore dolce naturale',
      },
      {
        name: 'Kiwi',
        keywords: ['kiwi'],
        category: 'Ortofrutta',
        per100: { kcal: 61, protein: 1.1, carbs: 15, fat: 0.5 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Ottimo apporto di vitamina C',
      },
      {
        name: 'Frutti di bosco misti',
        keywords: ['frutti di bosco', 'mirtilli', 'lamponi', 'fragole'],
        category: 'Ortofrutta',
        per100: { kcal: 42, protein: 0.9, carbs: 9.5, fat: 0.4 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Antiossidanti e poche calorie a parità di peso',
      },
      {
        name: 'Banana',
        keywords: ['banana'],
        category: 'Ortofrutta',
        per100: { kcal: 89, protein: 1.1, carbs: 23, fat: 0.3 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Energetica, ottima prima o dopo allenamento',
      },
      {
        name: 'Arancia',
        keywords: ['arancia', 'mandarino'],
        category: 'Ortofrutta',
        per100: { kcal: 47, protein: 0.9, carbs: 12, fat: 0.1 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Idratante e ricca di vitamina C',
      },
    ],
  },
  {
    id: 'vegetables',
    matchBy: 'kcal',
    keywords: [
      'zucchine',
      'broccoli',
      'asparagi',
      'melanzane',
      'peperoni',
      'spinaci',
      'fagiolini',
      'pomodori',
      'insalata',
      'carote',
      'finocchi',
      'cavolfiore',
      'verdure',
      'bietole',
      'cetrioli',
    ],
    items: [
      {
        name: 'Zucchine',
        keywords: ['zucchine'],
        category: 'Ortofrutta',
        per100: { kcal: 17, protein: 1.2, carbs: 3.1, fat: 0.3 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Versatili alla griglia, in padella o al forno',
      },
      {
        name: 'Broccoli',
        keywords: ['broccoli'],
        category: 'Ortofrutta',
        per100: { kcal: 34, protein: 2.8, carbs: 6.6, fat: 0.4 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free'],
        note: 'Ricchi di fibre e micronutrienti',
      },
      {
        name: 'Fagiolini',
        keywords: ['fagiolini'],
        category: 'Ortofrutta',
        per100: { kcal: 31, protein: 1.8, carbs: 7.0, fat: 0.2 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free'],
        note: 'Leggeri e sazianti',
      },
      {
        name: 'Spinaci freschi',
        keywords: ['spinaci'],
        category: 'Ortofrutta',
        per100: { kcal: 23, protein: 2.9, carbs: 3.6, fat: 0.4 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Pronti in pochi minuti in padella o crudi',
      },
      {
        name: 'Asparagi',
        keywords: ['asparagi'],
        category: 'Ortofrutta',
        per100: { kcal: 20, protein: 2.2, carbs: 3.9, fat: 0.1 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free'],
        note: 'Ottimo contorno drenante',
      },
      {
        name: 'Melanzane',
        keywords: ['melanzane'],
        category: 'Ortofrutta',
        per100: { kcal: 25, protein: 1.0, carbs: 5.9, fat: 0.2 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free'],
        note: 'Ideali grigliate o a cubetti al forno',
      },
      {
        name: 'Finocchi',
        keywords: ['finocchi'],
        category: 'Ortofrutta',
        per100: { kcal: 31, protein: 1.2, carbs: 7.3, fat: 0.2 },
        tags: ['veg', 'vegan', 'lactose_free', 'gluten_free', 'quick'],
        note: 'Croccanti crudi oppure leggeri al forno',
      },
    ],
  },
];

function roundPortion(value: number): number {
  if (value <= 0) return 10;
  if (value < 25) return Math.round(value);
  return Math.max(5, Math.round(value / 5) * 5);
}

function detectGroup(params: {
  foodName: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}): FoodGroup {
  const lower = params.foodName.toLowerCase();
  for (const group of FOOD_GROUPS) {
    if (group.keywords.some((kw) => lower.includes(kw))) {
      return group;
    }
  }
  const pKcal = params.protein * 4;
  const cKcal = params.carbs * 4;
  const fKcal = params.fat * 9;
  if (fKcal >= pKcal && fKcal >= cKcal && fKcal > 20) {
    return FOOD_GROUPS.find((g) => g.id === 'fats_nuts')!;
  }
  if (pKcal >= cKcal && pKcal > 20) {
    return FOOD_GROUPS.find((g) => g.id === 'lean_protein')!;
  }
  return FOOD_GROUPS.find((g) => g.id === 'carbs_grains')!;
}

function matchesQuery(item: RefFood, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  if (/veg(etarian)?|senza carne/.test(q) && !item.tags.includes('veg')) return false;
  if (/vegan/.test(q) && !item.tags.includes('vegan')) return false;
  if (/lattos/.test(q) && !item.tags.includes('lactose_free')) return false;
  if (/glutin|celiac/.test(q) && !item.tags.includes('gluten_free')) return false;
  if (/pesce/.test(q) && !item.tags.includes('fish')) return false;
  if (/veloc|rapid|fredd/.test(q) && !item.tags.includes('quick')) return false;
  return true;
}

export function suggestEquivalentFoods(params: {
  foodName: string;
  quantity: number;
  unit: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  query?: string;
}): SuggestedAlternative[] {
  const lowerName = params.foodName.toLowerCase();
  const primaryGroup = detectGroup(params);
  const query = params.query?.trim() ?? '';

  // Se l'utente chiede un filtro particolare (es. vegetariano), allarga il pool alle altre categorie compatibili
  const pool =
    /veg(etarian)?|vegan|lattos/.test(query.toLowerCase()) && primaryGroup.id === 'lean_protein'
      ? [
          ...primaryGroup.items,
          ...FOOD_GROUPS.find((g) => g.id === 'dairy_protein')!.items,
          ...FOOD_GROUPS.find((g) => g.id === 'legumes')!.items,
        ]
      : primaryGroup.items;

  const withoutSelf = pool.filter(
    (item) => !item.keywords.some((kw) => lowerName.includes(kw) && kw.length >= 4)
  );
  const filtered = withoutSelf.filter((item) => matchesQuery(item, query));
  const candidates = filtered.length > 0 ? filtered : withoutSelf;

  // Se l'utente ha digitato parole libere (es. "tonno" o "quinoa"), mettile in cima
  const qLower = query.toLowerCase();
  const sorted = [...candidates].sort((a, b) => {
    const aHit = qLower && (a.name.toLowerCase().includes(qLower) || a.keywords.some((k) => qLower.includes(k))) ? 1 : 0;
    const bHit = qLower && (b.name.toLowerCase().includes(qLower) || b.keywords.some((k) => qLower.includes(k))) ? 1 : 0;
    return bHit - aHit;
  });

  const scaleMetric = primaryGroup.matchBy;
  const targetVal =
    scaleMetric === 'protein'
      ? params.protein
      : scaleMetric === 'carbs'
        ? params.carbs
        : scaleMetric === 'fat'
          ? params.fat
          : params.kcal;

  return sorted.slice(0, 6).map((item) => {
    const refVal =
      scaleMetric === 'protein'
        ? item.per100.protein
        : scaleMetric === 'carbs'
          ? item.per100.carbs
          : scaleMetric === 'fat'
            ? item.per100.fat
            : item.per100.kcal;

    const rawGrams =
      targetVal > 0 && refVal > 0
        ? (targetVal / refVal) * 100
        : params.kcal > 0 && item.per100.kcal > 0
          ? (params.kcal / item.per100.kcal) * 100
          : 100;
    const grams = roundPortion(Math.min(500, Math.max(5, rawGrams)));
    const factor = grams / 100;

    return {
      name: item.name,
      quantity: grams,
      unit: 'g',
      kcal: Math.round(item.per100.kcal * factor),
      protein: Math.round(item.per100.protein * factor * 10) / 10,
      carbs: Math.round(item.per100.carbs * factor * 10) / 10,
      fat: Math.round(item.per100.fat * factor * 10) / 10,
      category: item.category,
      reason: item.note,
    };
  });
}
