/**
 * Species fixtures for the offline mock provider. Pure data, safe on the client.
 * `growingSeasonMonths` are for the northern hemisphere (shift +6 for south).
 */
import type { CommonProblem, Level, LightNeed, Season } from '@/core/types';

export interface SpeciesFixture {
  key: string;
  commonName: string;
  scientificName: string;
  /** Lower-case names the user might type (matched as whole words). */
  aliases: string[];
  lightNeed: LightNeed;
  idealTempC: { min: number; max: number };
  humidityNeed: Level;
  droughtTolerance: Level;
  rotRisk: Level;
  baseWaterIntervalDays: Record<Season, number>;
  checkMethod: string;
  waterAmountHint: string;
  fertilizeEveryDays: number;
  growingSeasonMonths: number[];
  repotEveryMonths: number;
  rotateEveryDays: number;
  toxicToPets: boolean;
  /** True for plants that normally live outdoors (herbs, roses…). */
  outdoorPlant: boolean;
  /** One general care sentence used to pad placement tips. */
  generalTip: string;
  commonProblems: CommonProblem[];
}

const HOUSEPLANT_SEASON = [3, 4, 5, 6, 7, 8, 9];

export const SPECIES: SpeciesFixture[] = [
  {
    key: 'monstera',
    commonName: 'Monstera',
    scientificName: 'Monstera deliciosa',
    aliases: ['monstera', 'swiss cheese plant', 'monstera deliciosa'],
    lightNeed: 'bright_indirect',
    idealTempC: { min: 18, max: 29 },
    humidityNeed: 'medium',
    droughtTolerance: 'medium',
    rotRisk: 'medium',
    baseWaterIntervalDays: { spring: 7, summer: 6, autumn: 9, winter: 12 },
    checkMethod: 'Finger test: water when the top 5 cm of soil are dry.',
    waterAmountHint: 'Water slowly until it drains from the bottom, then empty the saucer.',
    fertilizeEveryDays: 30,
    growingSeasonMonths: HOUSEPLANT_SEASON,
    repotEveryMonths: 24,
    rotateEveryDays: 14,
    toxicToPets: true,
    outdoorPlant: false,
    generalTip: 'Wipe the big leaves every few weeks so they can soak up light.',
    commonProblems: [
      {
        symptom: 'Yellowing lower leaves',
        likelyCause: 'Overwatering or soil staying wet too long',
        fix: 'Let the top 5 cm dry out before watering and make sure the pot drains.',
      },
      {
        symptom: 'Brown crispy leaf edges',
        likelyCause: 'Dry air or irregular watering',
        fix: 'Water more consistently and keep it away from heaters and AC vents.',
      },
      {
        symptom: 'New leaves without splits (fenestrations)',
        likelyCause: 'Not enough light',
        fix: 'Move it closer to a bright window, out of harsh midday sun.',
      },
      {
        symptom: 'Drooping or curling leaves',
        likelyCause: 'Thirst, or roots sitting in water',
        fix: 'Check the soil: water deeply if dry; if soggy, let it dry and check the roots.',
      },
    ],
  },
  {
    key: 'golden-pothos',
    commonName: 'Golden Pothos',
    scientificName: 'Epipremnum aureum',
    aliases: ['golden pothos', 'pothos', "devil's ivy", 'devils ivy', 'epipremnum'],
    lightNeed: 'medium',
    idealTempC: { min: 15, max: 29 },
    humidityNeed: 'medium',
    droughtTolerance: 'medium',
    rotRisk: 'medium',
    baseWaterIntervalDays: { spring: 7, summer: 6, autumn: 9, winter: 12 },
    checkMethod: 'Finger test: water when the top half of the soil is dry.',
    waterAmountHint: 'Water thoroughly until it drains, then let it dry out.',
    fertilizeEveryDays: 30,
    growingSeasonMonths: HOUSEPLANT_SEASON,
    repotEveryMonths: 18,
    rotateEveryDays: 14,
    toxicToPets: true,
    outdoorPlant: false,
    generalTip: 'Trim leggy vines just below a node to keep it full; the cuttings root easily in water.',
    commonProblems: [
      {
        symptom: 'Yellow leaves',
        likelyCause: 'Overwatering',
        fix: 'Water only when the top half of the soil is dry and empty the saucer.',
      },
      {
        symptom: 'Leggy vines with small, pale leaves',
        likelyCause: 'Too little light',
        fix: 'Move it to brighter indirect light and pinch back long vines.',
      },
      {
        symptom: 'Drooping, limp leaves',
        likelyCause: 'Thirst',
        fix: 'Give it a deep drink; it usually perks up within hours.',
      },
      {
        symptom: 'Brown spots with yellow halos',
        likelyCause: 'Bacterial leaf spot from wet foliage',
        fix: 'Remove affected leaves, water the soil not the leaves, improve airflow.',
      },
    ],
  },
  {
    key: 'snake-plant',
    commonName: 'Snake Plant',
    scientificName: 'Dracaena trifasciata',
    aliases: [
      'snake plant',
      'sansevieria',
      "mother-in-law's tongue",
      'mother in laws tongue',
      'dracaena trifasciata',
    ],
    lightNeed: 'low',
    idealTempC: { min: 13, max: 30 },
    humidityNeed: 'low',
    droughtTolerance: 'high',
    rotRisk: 'high',
    baseWaterIntervalDays: { spring: 14, summer: 12, autumn: 18, winter: 28 },
    checkMethod: 'Water only when the soil is completely dry all the way down.',
    waterAmountHint: 'Soak the soil, let it drain fully and never leave water in the saucer.',
    fertilizeEveryDays: 60,
    growingSeasonMonths: [4, 5, 6, 7, 8, 9],
    repotEveryMonths: 36,
    rotateEveryDays: 30,
    toxicToPets: true,
    outdoorPlant: false,
    generalTip: 'When in doubt, skip watering; it forgives neglect, not soggy soil.',
    commonProblems: [
      {
        symptom: 'Mushy, soft base or yellow leaves',
        likelyCause: 'Root rot from overwatering',
        fix: 'Stop watering, unpot and cut away mushy roots, repot in dry gritty mix.',
      },
      {
        symptom: 'Wrinkled or curling leaves',
        likelyCause: 'Severe underwatering',
        fix: 'Give a thorough soak and let it drain; leaves firm up over a week.',
      },
      {
        symptom: 'Brown tips',
        likelyCause: 'Inconsistent watering or fluoride in tap water',
        fix: 'Water deeply but rarely; use rain or filtered water if tips keep browning.',
      },
      {
        symptom: 'Leaves flopping over',
        likelyCause: 'Too little light or overwatering',
        fix: 'Move to a brighter spot and let the soil dry completely between drinks.',
      },
    ],
  },
  {
    key: 'basil',
    commonName: 'Basil',
    scientificName: 'Ocimum basilicum',
    aliases: ['basil', 'sweet basil', 'ocimum'],
    lightNeed: 'full_sun',
    idealTempC: { min: 16, max: 32 },
    humidityNeed: 'medium',
    droughtTolerance: 'low',
    rotRisk: 'medium',
    baseWaterIntervalDays: { spring: 3, summer: 2, autumn: 3, winter: 5 },
    checkMethod: 'Finger test: water when the top 1–2 cm feel dry; never let it wilt.',
    waterAmountHint: 'Water at the base in the morning until it drains; keep the leaves dry.',
    fertilizeEveryDays: 21,
    growingSeasonMonths: [5, 6, 7, 8, 9],
    repotEveryMonths: 6,
    rotateEveryDays: 3,
    toxicToPets: false,
    outdoorPlant: true,
    generalTip: 'Pinch off flower buds and harvest from the top to keep it bushy.',
    commonProblems: [
      {
        symptom: 'Curling or cupped leaves',
        likelyCause: 'Heat stress, dry soil or aphids under the leaves',
        fix: 'Water consistently, give afternoon shade in heat, and check leaf undersides for aphids.',
      },
      {
        symptom: 'Wilting or drooping stems',
        likelyCause: 'Thirst in hot weather',
        fix: 'Water deeply right away; in heatwaves check it every morning.',
      },
      {
        symptom: 'Yellow lower leaves',
        likelyCause: 'Overwatering or poor drainage',
        fix: 'Let the top 1–2 cm dry and make sure the pot drains freely.',
      },
      {
        symptom: 'Black or brown spots on leaves',
        likelyCause: 'Downy mildew or cold damage',
        fix: 'Remove spotted leaves, water the soil not the leaves, keep it above 10°C.',
      },
    ],
  },
  {
    key: 'aloe-vera',
    commonName: 'Aloe Vera',
    scientificName: 'Aloe vera',
    aliases: ['aloe vera', 'aloe'],
    lightNeed: 'full_sun',
    idealTempC: { min: 10, max: 32 },
    humidityNeed: 'low',
    droughtTolerance: 'high',
    rotRisk: 'high',
    baseWaterIntervalDays: { spring: 14, summer: 10, autumn: 18, winter: 28 },
    checkMethod: 'Water only when the soil is completely dry; the leaves should feel firm.',
    waterAmountHint: 'Soak deeply, drain fully, then leave it dry for weeks.',
    fertilizeEveryDays: 90,
    growingSeasonMonths: [4, 5, 6, 7, 8, 9],
    repotEveryMonths: 24,
    rotateEveryDays: 14,
    toxicToPets: true,
    outdoorPlant: false,
    generalTip: 'Use a gritty cactus mix; it hates soil that stays damp.',
    commonProblems: [
      {
        symptom: 'Soft, mushy or translucent leaves',
        likelyCause: 'Overwatering and rot',
        fix: 'Stop watering, remove mushy leaves and repot into dry cactus mix if the base is soft.',
      },
      {
        symptom: 'Thin, curling leaves',
        likelyCause: 'Underwatering',
        fix: 'Give a deep soak; leaves plump up within days.',
      },
      {
        symptom: 'Brown or red-tinged leaves',
        likelyCause: 'Sun stress after a sudden move into strong sun',
        fix: 'Acclimatise to direct sun over a couple of weeks.',
      },
      {
        symptom: 'Leggy, stretched growth',
        likelyCause: 'Too little light',
        fix: 'Move it to the sunniest window you have.',
      },
    ],
  },
  {
    key: 'rose',
    commonName: 'Rose',
    scientificName: 'Rosa spp.',
    aliases: ['rose', 'roses', 'rosa', 'rose bush'],
    lightNeed: 'full_sun',
    idealTempC: { min: 10, max: 30 },
    humidityNeed: 'medium',
    droughtTolerance: 'low',
    rotRisk: 'medium',
    baseWaterIntervalDays: { spring: 4, summer: 2, autumn: 5, winter: 10 },
    checkMethod: 'Water when the top 3–5 cm are dry; pots dry out fast in summer.',
    waterAmountHint: 'Water deeply at the base in the morning; avoid wetting the leaves.',
    fertilizeEveryDays: 21,
    growingSeasonMonths: [4, 5, 6, 7, 8, 9, 10],
    repotEveryMonths: 24,
    rotateEveryDays: 0,
    toxicToPets: false,
    outdoorPlant: true,
    generalTip: 'Deadhead spent blooms to keep new flowers coming.',
    commonProblems: [
      {
        symptom: 'Black spots on leaves',
        likelyCause: 'Black spot fungus, worse with wet foliage',
        fix: 'Remove and bin spotted leaves, water at the base and improve airflow.',
      },
      {
        symptom: 'White powdery coating',
        likelyCause: 'Powdery mildew in dry, warm days with humid nights',
        fix: 'Prune for airflow, water in the morning and remove the worst leaves.',
      },
      {
        symptom: 'Curled new shoots with tiny insects',
        likelyCause: 'Aphids',
        fix: 'Blast them off with water or use insecticidal soap.',
      },
      {
        symptom: 'Yellow leaves dropping',
        likelyCause: 'Water stress (too little or too much) or nutrient shortage',
        fix: 'Keep watering steady and feed during the growing season.',
      },
    ],
  },
  {
    key: 'fiddle-leaf-fig',
    commonName: 'Fiddle-leaf Fig',
    scientificName: 'Ficus lyrata',
    aliases: ['fiddle leaf fig', 'fiddle-leaf fig', 'fiddle leaf', 'fiddle', 'ficus lyrata'],
    lightNeed: 'bright_indirect',
    idealTempC: { min: 16, max: 27 },
    humidityNeed: 'medium',
    droughtTolerance: 'low',
    rotRisk: 'medium',
    baseWaterIntervalDays: { spring: 7, summer: 6, autumn: 9, winter: 12 },
    checkMethod: 'Finger test: water when the top 3–5 cm are dry.',
    waterAmountHint: 'Water thoroughly until it drains; empty the saucer after 15 minutes.',
    fertilizeEveryDays: 30,
    growingSeasonMonths: HOUSEPLANT_SEASON,
    repotEveryMonths: 24,
    rotateEveryDays: 7,
    toxicToPets: true,
    outdoorPlant: false,
    generalTip: 'Keep it in one bright spot; it sulks and drops leaves after moves.',
    commonProblems: [
      {
        symptom: 'Brown spots in the middle of leaves',
        likelyCause: 'Root rot from overwatering',
        fix: 'Let it dry out more between waterings and check the roots if spots spread.',
      },
      {
        symptom: 'Dropping leaves',
        likelyCause: 'Drafts, a recent move or a sudden change in light',
        fix: 'Keep it in a stable spot away from drafts and heaters.',
      },
      {
        symptom: 'Brown crispy edges',
        likelyCause: 'Underwatering or dry air',
        fix: 'Water more consistently and keep it away from heat sources.',
      },
      {
        symptom: 'Leaning toward the window',
        likelyCause: 'One-sided light',
        fix: 'Rotate a quarter turn every week.',
      },
    ],
  },
  {
    key: 'peace-lily',
    commonName: 'Peace Lily',
    scientificName: 'Spathiphyllum wallisii',
    aliases: ['peace lily', 'spathiphyllum'],
    lightNeed: 'medium',
    idealTempC: { min: 16, max: 29 },
    humidityNeed: 'high',
    droughtTolerance: 'low',
    rotRisk: 'medium',
    baseWaterIntervalDays: { spring: 5, summer: 4, autumn: 6, winter: 8 },
    checkMethod: 'Water when the top 2–3 cm are dry, or as soon as it starts to droop.',
    waterAmountHint: 'Water until it drains; it prefers evenly moist (not soggy) soil.',
    fertilizeEveryDays: 42,
    growingSeasonMonths: HOUSEPLANT_SEASON,
    repotEveryMonths: 18,
    rotateEveryDays: 14,
    toxicToPets: true,
    outdoorPlant: false,
    generalTip: 'A dramatic droop is its way of asking for water; it recovers quickly.',
    commonProblems: [
      {
        symptom: 'Dramatic drooping',
        likelyCause: 'Thirst',
        fix: 'Water thoroughly; it should stand back up within a few hours.',
      },
      {
        symptom: 'Brown leaf tips',
        likelyCause: 'Dry air or minerals in tap water',
        fix: 'Raise humidity and use filtered or rested tap water.',
      },
      {
        symptom: 'Yellow leaves',
        likelyCause: 'Overwatering or old leaves dying back',
        fix: 'Let the top few cm dry before watering; remove old yellow leaves.',
      },
      {
        symptom: 'No flowers',
        likelyCause: 'Not enough light',
        fix: 'Move it to brighter indirect light.',
      },
    ],
  },
  {
    key: 'zz-plant',
    commonName: 'ZZ Plant',
    scientificName: 'Zamioculcas zamiifolia',
    aliases: ['zz plant', 'zz', 'zamioculcas', 'zanzibar gem'],
    lightNeed: 'low',
    idealTempC: { min: 15, max: 30 },
    humidityNeed: 'low',
    droughtTolerance: 'high',
    rotRisk: 'high',
    baseWaterIntervalDays: { spring: 14, summer: 12, autumn: 18, winter: 25 },
    checkMethod: 'Water only when the soil is fully dry; rhizomes store water.',
    waterAmountHint: 'Soak and drain fully; never leave it standing in water.',
    fertilizeEveryDays: 60,
    growingSeasonMonths: HOUSEPLANT_SEASON,
    repotEveryMonths: 30,
    rotateEveryDays: 30,
    toxicToPets: true,
    outdoorPlant: false,
    generalTip: 'Less is more: most ZZ problems come from too much water.',
    commonProblems: [
      {
        symptom: 'Yellow leaves',
        likelyCause: 'Overwatering',
        fix: 'Let the soil dry completely and check the rhizomes for softness.',
      },
      {
        symptom: 'Mushy stems at the base',
        likelyCause: 'Rhizome rot',
        fix: 'Unpot, remove soft rhizomes and repot in fresh, dry mix.',
      },
      {
        symptom: 'Wrinkled stems or curling leaflets',
        likelyCause: 'Long drought',
        fix: 'Water deeply once; it recovers quickly.',
      },
    ],
  },
  {
    key: 'spider-plant',
    commonName: 'Spider Plant',
    scientificName: 'Chlorophytum comosum',
    aliases: ['spider plant', 'chlorophytum'],
    lightNeed: 'bright_indirect',
    idealTempC: { min: 13, max: 27 },
    humidityNeed: 'medium',
    droughtTolerance: 'medium',
    rotRisk: 'medium',
    baseWaterIntervalDays: { spring: 6, summer: 5, autumn: 8, winter: 11 },
    checkMethod: 'Finger test: water when the top 2–3 cm are dry.',
    waterAmountHint: 'Water until it drains; let the top dry before the next drink.',
    fertilizeEveryDays: 30,
    growingSeasonMonths: HOUSEPLANT_SEASON,
    repotEveryMonths: 18,
    rotateEveryDays: 14,
    toxicToPets: false,
    outdoorPlant: false,
    generalTip: 'Pot up the baby plantlets once they grow little roots.',
    commonProblems: [
      {
        symptom: 'Brown leaf tips',
        likelyCause: 'Fluoride or salts in tap water, or dry air',
        fix: 'Use rain or filtered water and trim tips at an angle.',
      },
      {
        symptom: 'Pale, washed-out leaves',
        likelyCause: 'Too much direct sun',
        fix: 'Move it out of harsh afternoon sun.',
      },
      {
        symptom: 'Limp, yellow leaves',
        likelyCause: 'Overwatering',
        fix: 'Let it dry more between waterings; check the drainage hole.',
      },
    ],
  },
  {
    key: 'rosemary',
    commonName: 'Rosemary',
    scientificName: 'Salvia rosmarinus',
    aliases: ['rosemary', 'salvia rosmarinus', 'rosmarinus'],
    lightNeed: 'full_sun',
    idealTempC: { min: 7, max: 30 },
    humidityNeed: 'low',
    droughtTolerance: 'high',
    rotRisk: 'high',
    baseWaterIntervalDays: { spring: 6, summer: 4, autumn: 8, winter: 14 },
    checkMethod: 'Water when the top 3–5 cm are dry; it prefers to dry out between drinks.',
    waterAmountHint: 'Water deeply at the base and let it drain completely.',
    fertilizeEveryDays: 60,
    growingSeasonMonths: [3, 4, 5, 6, 7, 8, 9, 10],
    repotEveryMonths: 24,
    rotateEveryDays: 0,
    toxicToPets: false,
    outdoorPlant: true,
    generalTip: 'Harvest sprigs often; it keeps the plant compact.',
    commonProblems: [
      {
        symptom: 'Needles turning brown from the base up',
        likelyCause: 'Root rot from soggy soil',
        fix: 'Let it dry out, improve drainage and use a gritty mix.',
      },
      {
        symptom: 'White powder on needles',
        likelyCause: 'Powdery mildew from poor airflow',
        fix: 'Give it more air and sun; trim affected stems.',
      },
      {
        symptom: 'Dry, crispy needles dropping',
        likelyCause: 'Pot dried out completely in heat',
        fix: 'Water deeply when the top few cm are dry, more often in hot weather.',
      },
    ],
  },
  {
    key: 'tomato',
    commonName: 'Tomato',
    scientificName: 'Solanum lycopersicum',
    aliases: ['tomato', 'tomatoes', 'tomato plant', 'cherry tomato'],
    lightNeed: 'full_sun',
    idealTempC: { min: 16, max: 30 },
    humidityNeed: 'medium',
    droughtTolerance: 'low',
    rotRisk: 'medium',
    baseWaterIntervalDays: { spring: 3, summer: 1, autumn: 3, winter: 6 },
    checkMethod: 'Check daily in summer: water when the top 2–3 cm are dry.',
    waterAmountHint: 'Water deeply and evenly at the base; uneven watering splits fruit.',
    fertilizeEveryDays: 14,
    growingSeasonMonths: [4, 5, 6, 7, 8, 9],
    repotEveryMonths: 12,
    rotateEveryDays: 0,
    toxicToPets: true,
    outdoorPlant: true,
    generalTip: 'Tie the main stem to a stake and pinch side shoots on vining types.',
    commonProblems: [
      {
        symptom: 'Curling leaves',
        likelyCause: 'Heat stress or uneven watering',
        fix: 'Water deeply and evenly, mulch the pot and shade it in extreme heat.',
      },
      {
        symptom: 'Dark sunken patch on the bottom of fruit',
        likelyCause: 'Blossom end rot from irregular watering',
        fix: 'Keep the soil evenly moist; do not let pots dry out completely.',
      },
      {
        symptom: 'Brown spots with rings on lower leaves',
        likelyCause: 'Early blight (fungal)',
        fix: 'Remove affected leaves, water at the base and improve airflow.',
      },
      {
        symptom: 'Yellow lower leaves',
        likelyCause: 'Nitrogen shortage or old leaves',
        fix: 'Feed regularly during fruiting and remove old leaves.',
      },
    ],
  },
  {
    key: 'jade-plant',
    commonName: 'Jade Plant',
    scientificName: 'Crassula ovata',
    aliases: ['jade plant', 'jade', 'crassula', 'money plant'],
    lightNeed: 'full_sun',
    idealTempC: { min: 10, max: 30 },
    humidityNeed: 'low',
    droughtTolerance: 'high',
    rotRisk: 'high',
    baseWaterIntervalDays: { spring: 12, summer: 10, autumn: 16, winter: 24 },
    checkMethod: 'Water when the soil is dry all the way down and leaves feel slightly soft.',
    waterAmountHint: 'Soak, drain completely and let it dry out fully.',
    fertilizeEveryDays: 60,
    growingSeasonMonths: HOUSEPLANT_SEASON,
    repotEveryMonths: 36,
    rotateEveryDays: 14,
    toxicToPets: true,
    outdoorPlant: false,
    generalTip: 'A heavy pot keeps a top-heavy jade from tipping over.',
    commonProblems: [
      {
        symptom: 'Wrinkled, shrivelled leaves',
        likelyCause: 'Underwatering',
        fix: 'Give it a deep soak; leaves plump up within days.',
      },
      {
        symptom: 'Soft, yellow, dropping leaves',
        likelyCause: 'Overwatering',
        fix: 'Let it dry out fully and check the stem base for rot.',
      },
      {
        symptom: 'White cottony spots',
        likelyCause: 'Mealybugs',
        fix: 'Dab them with rubbing alcohol on a cotton swab and isolate the plant.',
      },
    ],
  },
  {
    key: 'calathea',
    commonName: 'Calathea',
    scientificName: 'Goeppertia orbifolia',
    aliases: ['calathea', 'prayer plant', 'goeppertia'],
    lightNeed: 'medium',
    idealTempC: { min: 18, max: 27 },
    humidityNeed: 'high',
    droughtTolerance: 'low',
    rotRisk: 'medium',
    baseWaterIntervalDays: { spring: 5, summer: 4, autumn: 6, winter: 8 },
    checkMethod: 'Finger test: water when the top 2 cm are dry; keep evenly moist.',
    waterAmountHint: 'Water with room-temperature filtered or rain water until it drains.',
    fertilizeEveryDays: 30,
    growingSeasonMonths: HOUSEPLANT_SEASON,
    repotEveryMonths: 18,
    rotateEveryDays: 14,
    toxicToPets: false,
    outdoorPlant: false,
    generalTip: 'Group it with other plants or use a pebble tray to lift humidity.',
    commonProblems: [
      {
        symptom: 'Curling leaves',
        likelyCause: 'Thirst or very dry air',
        fix: 'Water when the top 2 cm are dry and raise humidity.',
      },
      {
        symptom: 'Crispy brown edges',
        likelyCause: 'Low humidity or minerals in tap water',
        fix: 'Use filtered water and keep it away from heaters.',
      },
      {
        symptom: 'Fine webbing and speckled leaves',
        likelyCause: 'Spider mites (love dry air)',
        fix: 'Shower the leaves, wipe undersides and treat with insecticidal soap.',
      },
      {
        symptom: 'Faded leaf patterns',
        likelyCause: 'Too much direct sun',
        fix: 'Move it to softer, indirect light.',
      },
    ],
  },
  {
    key: 'moth-orchid',
    commonName: 'Moth Orchid',
    scientificName: 'Phalaenopsis spp.',
    aliases: ['moth orchid', 'orchid', 'phalaenopsis'],
    lightNeed: 'bright_indirect',
    idealTempC: { min: 16, max: 29 },
    humidityNeed: 'high',
    droughtTolerance: 'medium',
    rotRisk: 'high',
    baseWaterIntervalDays: { spring: 7, summer: 6, autumn: 9, winter: 12 },
    checkMethod: 'Water when the roots turn silvery-green and the bark feels dry.',
    waterAmountHint: 'Soak the bark for 10 minutes, then drain completely; keep water out of the crown.',
    fertilizeEveryDays: 21,
    growingSeasonMonths: [3, 4, 5, 6, 7, 8, 9],
    repotEveryMonths: 24,
    rotateEveryDays: 0,
    toxicToPets: false,
    outdoorPlant: false,
    generalTip: 'Do not rotate it while it is in bud; the flowers will twist toward the light.',
    commonProblems: [
      {
        symptom: 'Wrinkled, limp leaves',
        likelyCause: 'Dehydration, often from rotted roots',
        fix: 'Check the roots: water if silvery and firm; trim brown mushy roots and repot.',
      },
      {
        symptom: 'Mushy brown roots or crown',
        likelyCause: 'Overwatering or water left in the crown',
        fix: 'Trim rotten roots, repot in fresh bark and keep the crown dry.',
      },
      {
        symptom: 'Buds dropping before opening',
        likelyCause: 'Drafts, a move or a sudden temperature change',
        fix: 'Keep it in a stable spot away from heaters and AC.',
      },
    ],
  },
  {
    key: 'lavender',
    commonName: 'Lavender',
    scientificName: 'Lavandula angustifolia',
    aliases: ['lavender', 'lavandula'],
    lightNeed: 'full_sun',
    idealTempC: { min: 5, max: 32 },
    humidityNeed: 'low',
    droughtTolerance: 'high',
    rotRisk: 'high',
    baseWaterIntervalDays: { spring: 7, summer: 4, autumn: 10, winter: 18 },
    checkMethod: 'Water when the top 5 cm are dry; it likes to dry out between drinks.',
    waterAmountHint: 'Water deeply at the base and let it drain completely.',
    fertilizeEveryDays: 90,
    growingSeasonMonths: [4, 5, 6, 7, 8, 9],
    repotEveryMonths: 24,
    rotateEveryDays: 0,
    toxicToPets: true,
    outdoorPlant: true,
    generalTip: 'Trim by a third after flowering to keep it from going woody.',
    commonProblems: [
      {
        symptom: 'Grey or brown foliage from the base',
        likelyCause: 'Root rot from wet soil',
        fix: 'Improve drainage with grit and water less often.',
      },
      {
        symptom: 'Few flowers, floppy stems',
        likelyCause: 'Too little sun or too much fertilizer',
        fix: 'Give it 6+ hours of sun and skip feeding.',
      },
      {
        symptom: 'Woody, bare centre',
        likelyCause: 'No pruning',
        fix: 'Prune lightly every year after flowering; avoid cutting into old wood.',
      },
    ],
  },
  {
    key: 'boston-fern',
    commonName: 'Boston Fern',
    scientificName: 'Nephrolepis exaltata',
    aliases: ['boston fern', 'fern', 'nephrolepis'],
    lightNeed: 'bright_indirect',
    idealTempC: { min: 16, max: 26 },
    humidityNeed: 'high',
    droughtTolerance: 'low',
    rotRisk: 'medium',
    baseWaterIntervalDays: { spring: 3, summer: 2, autumn: 4, winter: 6 },
    checkMethod: 'Keep evenly moist: water when the surface just starts to feel dry.',
    waterAmountHint: 'Water until it drains; mist or use a pebble tray for humidity.',
    fertilizeEveryDays: 30,
    growingSeasonMonths: HOUSEPLANT_SEASON,
    repotEveryMonths: 18,
    rotateEveryDays: 14,
    toxicToPets: false,
    outdoorPlant: false,
    generalTip: 'Bathrooms with a bright window are ideal: humid and gently lit.',
    commonProblems: [
      {
        symptom: 'Crispy brown fronds',
        likelyCause: 'Dry air or soil drying out',
        fix: 'Water more often and raise humidity; keep it away from heaters.',
      },
      {
        symptom: 'Yellowing fronds',
        likelyCause: 'Overwatering or too little light',
        fix: 'Let the surface dry slightly and give it brighter indirect light.',
      },
      {
        symptom: 'Shedding tiny leaflets',
        likelyCause: 'Low humidity or a recent move',
        fix: 'Mist, group plants together and keep it in a stable spot.',
      },
    ],
  },
];

/** Generic fallback for species the mock does not know. */
export const GENERIC_SPECIES: SpeciesFixture = {
  key: 'generic',
  commonName: 'Houseplant',
  scientificName: 'Unknown',
  aliases: [],
  lightNeed: 'bright_indirect',
  idealTempC: { min: 15, max: 28 },
  humidityNeed: 'medium',
  droughtTolerance: 'medium',
  rotRisk: 'medium',
  baseWaterIntervalDays: { spring: 7, summer: 5, autumn: 9, winter: 12 },
  checkMethod: 'Finger test: water when the top 2–3 cm of soil are dry.',
  waterAmountHint: 'Water slowly until it drains from the bottom, then empty the saucer.',
  fertilizeEveryDays: 30,
  growingSeasonMonths: HOUSEPLANT_SEASON,
  repotEveryMonths: 24,
  rotateEveryDays: 14,
  toxicToPets: false,
  outdoorPlant: false,
  generalTip: 'Watch how quickly the soil dries for a couple of weeks and adjust from there.',
  commonProblems: [
    {
      symptom: 'Yellow leaves',
      likelyCause: 'Overwatering or poor drainage',
      fix: 'Let the soil dry more between waterings and check the drainage hole.',
    },
    {
      symptom: 'Brown crispy edges',
      likelyCause: 'Underwatering or dry air',
      fix: 'Water more consistently and keep it away from heaters.',
    },
    {
      symptom: 'Drooping leaves',
      likelyCause: 'Thirst, or roots sitting in water',
      fix: 'Check the soil first: water if dry, let it dry out if soggy.',
    },
  ],
};

export function normalizeText(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** True when `phrase` appears in `text` as whole words (both normalized). */
export function containsPhrase(text: string, phrase: string): boolean {
  const t = ` ${normalizeText(text)} `;
  const p = normalizeText(phrase);
  return p.length > 0 && t.includes(` ${p} `);
}

/** Best species match for free text (longest alias wins), or null. */
export function findSpecies(text: string): SpeciesFixture | null {
  let best: { s: SpeciesFixture; len: number } | null = null;
  for (const s of SPECIES) {
    for (const a of [s.key.replace(/-/g, ' '), s.commonName, s.scientificName, ...s.aliases]) {
      if (containsPhrase(text, a)) {
        const len = normalizeText(a).length;
        if (!best || len > best.len) best = { s, len };
      }
    }
  }
  return best?.s ?? null;
}

export function getSpeciesByKey(key: string): SpeciesFixture | undefined {
  return SPECIES.find((s) => s.key === key);
}

/** Shift northern-hemisphere months by 6 for the southern hemisphere. */
export function seasonMonthsFor(months: number[], hemisphere: 'north' | 'south'): number[] {
  if (hemisphere === 'north') return [...months];
  return months.map((m) => ((m + 5) % 12) + 1).sort((a, b) => a - b);
}
