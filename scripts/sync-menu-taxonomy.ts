import { PrismaClient, type Locale, type Prisma } from "@prisma/client";
import { collectCategoryAndAncestorIds } from "../lib/category-hierarchy";
import {
  giftRootSlugAliases,
  storefrontMenuParentSlug,
  storefrontMenuRootOrder,
} from "../lib/storefront-menu-taxonomy";
import {
  getChocolatePlacementForProductSku,
  getNutFamilyForProductSku,
  getSeedPlacementForProductSku,
} from "../lib/catalog-taxonomy";

const prisma = new PrismaClient();
const applyChanges = process.argv.includes("--apply");
/**
 * Skip products that have no place in the taxonomy instead of refusing to run.
 * The release uses this so a newly added product can never block a deployment;
 * a manual run stays strict, which is what keeps the taxonomy complete.
 */
const skipUnmapped = process.argv.includes("--skip-unmapped");

type Translation = { name: string; slug: string; description: string };
type CategoryDefinition = {
  slug: string;
  parentSlug: string | null;
  sortOrder: number;
  translations: Record<Locale, Translation>;
  /**
   * Older canonical slugs the same category may already live under. The first
   * one that exists in the database is updated in place, so its product links
   * and audit history survive; only when none exists is `slug` created.
   */
  aliasSlugs?: readonly string[];
  /**
   * The category exists and is kept in the menu, but which products sit in it
   * is decided in the admin, not by `assignmentsForSku`. Such a category is
   * left out of the managed set below, so a later run of this script never
   * deletes a hand-made product link.
   */
  curated?: true;
};

const definitions: CategoryDefinition[] = [
  {
    slug: "amandelen", parentSlug: "noten", sortOrder: 1,
    translations: {
      nl: { name: "Amandelen", slug: "amandelen", description: "Bruine en witte amandelen, gebrand of ongebrand." },
      en: { name: "Almonds", slug: "almonds", description: "Brown and blanched almonds, roasted or raw." },
      fr: { name: "Amandes", slug: "amandes", description: "Amandes brunes et blanches, grillees ou crues." },
    },
  },
  {
    slug: "cashewnoten", parentSlug: "noten", sortOrder: 2,
    translations: {
      nl: { name: "Cashewnoten", slug: "cashewnoten", description: "Cashewnoten, gebrand, ongebrand of met vlies." },
      en: { name: "Cashews", slug: "cashews", description: "Cashews, roasted, raw or with their skin." },
      fr: { name: "Noix de cajou", slug: "noix-de-cajou", description: "Noix de cajou grillees, crues ou avec leur peau." },
    },
  },
  {
    slug: "hazelnoten", parentSlug: "noten", sortOrder: 3,
    translations: {
      nl: { name: "Hazelnoten", slug: "hazelnoten", description: "Bruine en witte hazelnoten, gebrand of ongebrand." },
      en: { name: "Hazelnuts", slug: "hazelnuts", description: "Brown and blanched hazelnuts, roasted or raw." },
      fr: { name: "Noisettes", slug: "noisettes", description: "Noisettes brunes et blanches, grillees ou crues." },
    },
  },
  {
    slug: "macadamias", parentSlug: "noten", sortOrder: 4,
    translations: {
      nl: { name: "Macadamia's", slug: "macadamias", description: "Macadamia's, gezouten, ongebrand of ongezouten." },
      en: { name: "Macadamias", slug: "macadamias", description: "Macadamias, salted, raw or unsalted." },
      fr: { name: "Noix de macadamia", slug: "noix-de-macadamia", description: "Noix de macadamia salees, crues ou non salees." },
    },
  },
  {
    slug: "paranoten", parentSlug: "noten", sortOrder: 5,
    translations: {
      nl: { name: "Paranoten", slug: "paranoten", description: "Volle, romige paranoten." },
      en: { name: "Brazil nuts", slug: "brazil-nuts", description: "Rich and creamy Brazil nuts." },
      fr: { name: "Noix du Bresil", slug: "noix-du-bresil", description: "Noix du Bresil riches et cremeuses." },
    },
  },
  {
    slug: "pecannoten", parentSlug: "noten", sortOrder: 6,
    translations: {
      nl: { name: "Pecannoten", slug: "pecannoten", description: "Pecannoten, gezouten, ongebrand of ongezouten." },
      en: { name: "Pecans", slug: "pecans", description: "Pecans, salted, raw or unsalted." },
      fr: { name: "Noix de pecan", slug: "noix-de-pecan", description: "Noix de pecan salees, crues ou non salees." },
    },
  },
  {
    slug: "walnoten", parentSlug: "noten", sortOrder: 7,
    translations: {
      nl: { name: "Walnoten", slug: "walnoten", description: "Gepelde walnoten en walnotenstukjes." },
      en: { name: "Walnuts", slug: "walnuts", description: "Shelled walnuts and walnut pieces." },
      fr: { name: "Noix", slug: "noix-cerneaux", description: "Cerneaux de noix et morceaux de noix." },
    },
  },
  {
    slug: "pistachenoten", parentSlug: "noten", sortOrder: 9,
    translations: {
      nl: { name: "Pistachenoten", slug: "pistachenoten", description: "Pistachenoten, gepeld, gebrand of gezouten." },
      en: { name: "Pistachios", slug: "pistachios", description: "Pistachios, shelled, roasted or salted." },
      fr: { name: "Pistaches", slug: "pistaches", description: "Pistaches decortiquees, grillees ou salees." },
    },
  },
  {
    slug: "losse-noten", parentSlug: "noten", sortOrder: 99,
    translations: {
      nl: { name: "Losse noten", slug: "losse-noten", description: "Amandelen, cashews, hazelnoten en andere losse noten." },
      en: { name: "Single nuts", slug: "single-nuts", description: "Almonds, cashews, hazelnuts and other single nuts." },
      fr: { name: "Noix nature", slug: "noix-nature", description: "Amandes, noix de cajou, noisettes et autres noix." },
    },
  },
  {
    slug: "chocolade", parentSlug: "chocolade-zoet", sortOrder: 1,
    translations: {
      nl: { name: "Chocolade", slug: "chocolade", description: "Chocoladenoten, rotsjes en flikken." },
      en: { name: "Chocolate", slug: "chocolate", description: "Chocolate-coated nuts, clusters and discs." },
      fr: { name: "Chocolat", slug: "chocolat", description: "Noix enrobees de chocolat, rochers et palets." },
    },
  },
  {
    slug: "chocolade-amandelen", parentSlug: "chocolade", sortOrder: 1,
    translations: {
      nl: { name: "Chocolade amandelen", slug: "chocolade-amandelen", description: "Amandelen met pure, melk-, witte of gearomatiseerde chocolade." },
      en: { name: "Chocolate almonds", slug: "chocolate-almonds", description: "Almonds coated in dark, milk, white or flavoured chocolate." },
      fr: { name: "Amandes au chocolat", slug: "amandes-chocolat", description: "Amandes enrobees de chocolat noir, au lait, blanc ou aromatise." },
    },
  },
  {
    slug: "chocolade-rotsjes", parentSlug: "chocolade", sortOrder: 2,
    translations: {
      nl: { name: "Chocolade rotsjes", slug: "chocolade-rotsjes", description: "Ambachtelijke chocolade rotsjes met cranberry of pinda." },
      en: { name: "Chocolate clusters", slug: "chocolate-clusters", description: "Handmade chocolate clusters with cranberry or peanuts." },
      fr: { name: "Rochers au chocolat", slug: "rochers-chocolat", description: "Rochers artisanaux au chocolat avec cranberries ou cacahuetes." },
    },
  },
  {
    slug: "chocolade-hazelnoten", parentSlug: "chocolade", sortOrder: 3,
    translations: {
      nl: { name: "Chocolade hazelnoten", slug: "chocolade-hazelnoten", description: "Hazelnoten omhuld met chocolade." },
      en: { name: "Chocolate hazelnuts", slug: "chocolate-hazelnuts", description: "Hazelnuts coated in chocolate." },
      fr: { name: "Noisettes au chocolat", slug: "noisettes-chocolat", description: "Noisettes enrobees de chocolat." },
    },
  },
  {
    slug: "chocolade-pecannoten", parentSlug: "chocolade", sortOrder: 4,
    translations: {
      nl: { name: "Chocolade pecannoten", slug: "chocolade-pecannoten", description: "Pecannoten gecombineerd met chocolade en truffelsmaak." },
      en: { name: "Chocolate pecans", slug: "chocolate-pecans", description: "Pecans combined with chocolate and truffle flavour." },
      fr: { name: "Noix de pecan au chocolat", slug: "noix-pecan-chocolat", description: "Noix de pecan au chocolat et saveur truffe." },
    },
  },
  {
    slug: "chocolade-pindas", parentSlug: "chocolade", sortOrder: 5,
    translations: {
      nl: { name: "Chocolade pinda's", slug: "chocolade-pindas", description: "Pinda's omhuld met melk- of pure chocolade." },
      en: { name: "Chocolate peanuts", slug: "chocolate-peanuts", description: "Peanuts coated in milk or dark chocolate." },
      fr: { name: "Cacahuetes au chocolat", slug: "cacahuetes-chocolat", description: "Cacahuetes enrobees de chocolat au lait ou noir." },
    },
  },
  {
    slug: "chocolade-rozijnen", parentSlug: "chocolade", sortOrder: 6,
    translations: {
      nl: { name: "Chocolade rozijnen", slug: "chocolade-rozijnen", description: "Rozijnen met melk-, pure, witte of yoghurtcoating." },
      en: { name: "Chocolate raisins", slug: "chocolate-raisins", description: "Raisins coated in milk, dark, white or yoghurt chocolate." },
      fr: { name: "Raisins au chocolat", slug: "raisins-chocolat", description: "Raisins enrobes de chocolat au lait, noir, blanc ou au yaourt." },
    },
  },
  {
    slug: "studenten-flikken", parentSlug: "chocolade", sortOrder: 7,
    translations: {
      nl: { name: "Studenten Flikken", slug: "studenten-flikken", description: "Chocoladeflikken met een rijk gevulde noten- en fruitmix." },
      en: { name: "Student chocolate discs", slug: "student-chocolate-discs", description: "Chocolate discs topped with a rich nut and fruit mix." },
      fr: { name: "Palets etudiants", slug: "palets-etudiants", description: "Palets au chocolat garnis d'un riche melange de noix et de fruits." },
    },
  },
  {
    slug: "zoet", parentSlug: "chocolade-zoet", sortOrder: 2,
    translations: {
      nl: { name: "Zoet", slug: "zoet", description: "Gedroogd fruit, gekonfijt fruit en andere zoetigheden." },
      en: { name: "Sweets", slug: "sweets", description: "Dried fruit, candied fruit and other sweets." },
      fr: { name: "Douceurs", slug: "douceurs", description: "Fruits seches, fruits confits et autres douceurs." },
    },
  },
  {
    slug: "snoep-nougat", parentSlug: "zoet", sortOrder: 3,
    translations: {
      nl: { name: "Snoep & nougat", slug: "snoep-nougat", description: "Nougat, marsepein en suikerwaren." },
      en: { name: "Candy & nougat", slug: "candy-nougat", description: "Nougat, marzipan and confectionery." },
      fr: { name: "Confiserie & nougat", slug: "confiserie-nougat", description: "Nougat, massepain et confiseries." },
    },
  },
  {
    slug: "fruitsnacks", parentSlug: "zoet", sortOrder: 4,
    translations: {
      nl: { name: "Fruitsnacks", slug: "fruitsnacks", description: "Knapperige en gevriesdroogde fruitsnacks." },
      en: { name: "Fruit snacks", slug: "fruit-snacks", description: "Crunchy and freeze-dried fruit snacks." },
      fr: { name: "Snacks aux fruits", slug: "snacks-aux-fruits", description: "Snacks aux fruits croquants et lyophilises." },
    },
  },
  {
    slug: "muesli-granola", parentSlug: "muesli-granen", sortOrder: 1,
    translations: {
      nl: { name: "Muesli & granola", slug: "muesli-granola", description: "Muesli, granola en ontbijtmixen." },
      en: { name: "Muesli & granola", slug: "muesli-granola", description: "Muesli, granola and breakfast mixes." },
      fr: { name: "Muesli & granola", slug: "muesli-granola", description: "Muesli, granola et melanges petit-dejeuner." },
    },
  },
  {
    slug: "havermout-granen", parentSlug: "muesli-granen", sortOrder: 2,
    translations: {
      nl: { name: "Havermout & granen", slug: "havermout-granen", description: "Havermout, havervlokken en meergranenvlokken." },
      en: { name: "Oats & grains", slug: "oats-grains", description: "Oatmeal, oat flakes and multigrain flakes." },
      fr: { name: "Avoine & cereales", slug: "avoine-cereales", description: "Flocons d'avoine et melanges de cereales." },
    },
  },
  {
    slug: "gedroogd-fruit", parentSlug: storefrontMenuParentSlug["gedroogd-fruit"], sortOrder: 1,
    translations: {
      nl: { name: "Gedroogd fruit", slug: "gedroogd-fruit", description: "Dadels, vijgen, rozijnen en ander gedroogd fruit." },
      en: { name: "Dried fruit", slug: "dried-fruit", description: "Dates, figs, raisins and other dried fruit." },
      fr: { name: "Fruits secs", slug: "fruits-secs", description: "Dattes, figues, raisins et autres fruits secs." },
    },
  },
  {
    slug: "dadels", parentSlug: "gedroogd-fruit", sortOrder: 1, curated: true,
    translations: {
      nl: { name: "Dadels", slug: "dadels", description: "Medjoul- en deglet-nourdadels, met en zonder pit." },
      en: { name: "Dates", slug: "dates", description: "Medjool and deglet nour dates, pitted or with stone." },
      fr: { name: "Dattes", slug: "dattes", description: "Dattes medjoul et deglet nour, denoyautees ou non." },
    },
  },
  {
    slug: "rozijnen-krenten", parentSlug: "gedroogd-fruit", sortOrder: 2, curated: true,
    translations: {
      nl: { name: "Rozijnen & krenten", slug: "rozijnen-krenten", description: "Rozijnen, sultanas en krenten." },
      en: { name: "Raisins & currants", slug: "raisins-currants", description: "Raisins, sultanas and currants." },
      fr: { name: "Raisins secs & corinthe", slug: "raisins-secs-corinthe", description: "Raisins secs, sultanines et raisins de Corinthe." },
    },
  },
  {
    slug: "vijgen", parentSlug: "gedroogd-fruit", sortOrder: 3, curated: true,
    translations: {
      nl: { name: "Vijgen", slug: "vijgen", description: "Zachte gedroogde vijgen." },
      en: { name: "Figs", slug: "figs", description: "Soft dried figs." },
      fr: { name: "Figues", slug: "figues", description: "Figues sechees moelleuses." },
    },
  },
  {
    slug: "pruimen", parentSlug: "gedroogd-fruit", sortOrder: 4, curated: true,
    translations: {
      nl: { name: "Pruimen", slug: "pruimen", description: "Gedroogde pruimen, met en zonder pit." },
      en: { name: "Prunes", slug: "prunes", description: "Dried prunes, pitted or with stone." },
      fr: { name: "Pruneaux", slug: "pruneaux", description: "Pruneaux sechees, denoyautes ou non." },
    },
  },
  {
    slug: "abrikozen", parentSlug: "gedroogd-fruit", sortOrder: 5, curated: true,
    translations: {
      nl: { name: "Abrikozen", slug: "abrikozen", description: "Gedroogde abrikozen, gezwaveld en ongezwaveld." },
      en: { name: "Apricots", slug: "apricots", description: "Dried apricots, sulphured and unsulphured." },
      fr: { name: "Abricots", slug: "abricots", description: "Abricots sechees, soufres et non soufres." },
    },
  },
  {
    slug: "bessen-cranberry-s", parentSlug: "gedroogd-fruit", sortOrder: 6, curated: true,
    translations: {
      nl: { name: "Bessen & cranberry's", slug: "bessen-cranberry-s", description: "Cranberry's, blauwe bessen en andere gedroogde bessen." },
      en: { name: "Berries & cranberries", slug: "berries-cranberries", description: "Cranberries, blueberries and other dried berries." },
      fr: { name: "Baies & canneberges", slug: "baies-canneberges", description: "Canneberges, myrtilles et autres baies sechees." },
    },
  },
  {
    slug: "mango-tropisch-fruit", parentSlug: "gedroogd-fruit", sortOrder: 7, curated: true,
    translations: {
      nl: { name: "Mango & tropisch fruit", slug: "mango-tropisch-fruit", description: "Mango, ananas, papaja en ander tropisch gedroogd fruit." },
      en: { name: "Mango & tropical fruit", slug: "mango-tropical-fruit", description: "Mango, pineapple, papaya and other dried tropical fruit." },
      fr: { name: "Mangue & fruits tropicaux", slug: "mangue-fruits-tropicaux", description: "Mangue, ananas, papaye et autres fruits tropicaux sechees." },
    },
  },
  {
    slug: "pitten-zaden", parentSlug: storefrontMenuParentSlug["pitten-zaden"], sortOrder: 4,
    translations: {
      nl: { name: "Pitten & zaden", slug: "pitten-zaden", description: "Pitten, zaden en mixen voor ontbijt, salade en bakrecepten." },
      en: { name: "Kernels & seeds", slug: "seeds-grains", description: "Kernels, seeds and mixes for breakfast, salads and baking." },
      fr: { name: "Pignons & graines", slug: "graines", description: "Pignons, graines et mélanges pour le petit-déjeuner, les salades et la pâtisserie." },
    },
  },
  {
    slug: "pitten", parentSlug: storefrontMenuParentSlug.pitten, sortOrder: 1,
    translations: {
      nl: { name: "Pitten", slug: "pitten", description: "Pompoen-, zonnebloem- en pijnboompitten." },
      en: { name: "Kernels", slug: "kernels", description: "Pumpkin, sunflower and pine kernels." },
      fr: { name: "Graines decortiquees", slug: "graines-decortiquees", description: "Graines de courge, tournesol et pignons." },
    },
  },
  {
    slug: "pompoenpitten", parentSlug: "pitten", sortOrder: 1,
    translations: {
      nl: { name: "Pompoenpitten", slug: "pompoenpitten", description: "Voedzame pompoenpitten voor ontbijt, salade en bakrecepten." },
      en: { name: "Pumpkin seeds", slug: "pumpkin-seeds", description: "Nutritious pumpkin seeds for breakfast, salads and baking." },
      fr: { name: "Graines de courge", slug: "graines-de-courge", description: "Graines de courge nutritives pour petit-dejeuner, salades et patisserie." },
    },
  },
  {
    slug: "zonnebloempitten", parentSlug: "pitten", sortOrder: 2,
    translations: {
      nl: { name: "Zonnebloempitten", slug: "zonnebloempitten", description: "Milde zonnebloempitten voor salades, muesli en brood." },
      en: { name: "Sunflower seeds", slug: "sunflower-seeds", description: "Mild sunflower seeds for salads, muesli and bread." },
      fr: { name: "Graines de tournesol", slug: "graines-de-tournesol", description: "Graines de tournesol douces pour salades, muesli et pain." },
    },
  },
  {
    slug: "pijnboompitten", parentSlug: "pitten", sortOrder: 3,
    translations: {
      nl: { name: "Pijnboompitten", slug: "pijnboompitten", description: "Romige pijnboompitten voor pesto, salades en warme gerechten." },
      en: { name: "Pine nuts", slug: "pine-nuts", description: "Creamy pine nuts for pesto, salads and hot dishes." },
      fr: { name: "Pignons de pin", slug: "pignons-de-pin", description: "Pignons de pin cremeux pour pesto, salades et plats chauds." },
    },
  },
  {
    slug: "zaden", parentSlug: storefrontMenuParentSlug.zaden, sortOrder: 2,
    translations: {
      nl: { name: "Zaden", slug: "zaden", description: "Lijnzaad, sesam, chia, hennep en maanzaad." },
      en: { name: "Seeds", slug: "seeds", description: "Flax, sesame, chia, hemp and poppy seeds." },
      fr: { name: "Graines", slug: "graines-entieres", description: "Lin, sesame, chia, chanvre et pavot." },
    },
  },
  {
    slug: "lijnzaad", parentSlug: "zaden", sortOrder: 1,
    translations: {
      nl: { name: "Lijnzaad", slug: "lijnzaad", description: "Heel en gebroken lijnzaad voor ontbijt, brood en smoothies." },
      en: { name: "Flaxseed", slug: "flaxseed", description: "Whole and ground flaxseed for breakfast, bread and smoothies." },
      fr: { name: "Graines de lin", slug: "graines-de-lin", description: "Graines de lin entieres et moulues pour petit-dejeuner, pain et smoothies." },
    },
  },
  {
    slug: "sesamzaad", parentSlug: "zaden", sortOrder: 2,
    translations: {
      nl: { name: "Sesamzaad", slug: "sesamzaad", description: "Wit en bruin sesamzaad voor brood, salades en Aziatische gerechten." },
      en: { name: "Sesame seeds", slug: "sesame-seeds", description: "White and brown sesame seeds for bread, salads and Asian dishes." },
      fr: { name: "Graines de sesame", slug: "graines-de-sesame", description: "Graines de sesame blanches et brunes pour pain, salades et plats asiatiques." },
    },
  },
  {
    slug: "chiazaad", parentSlug: "zaden", sortOrder: 3,
    translations: {
      nl: { name: "Chiazaad", slug: "chiazaad", description: "Chiazaad voor ontbijt, pudding, smoothies en bakrecepten." },
      en: { name: "Chia seeds", slug: "chia-seeds", description: "Chia seeds for breakfast, pudding, smoothies and baking." },
      fr: { name: "Graines de chia", slug: "graines-de-chia", description: "Graines de chia pour petit-dejeuner, pudding, smoothies et patisserie." },
    },
  },
  {
    slug: "hennepzaad", parentSlug: "zaden", sortOrder: 4,
    translations: {
      nl: { name: "Hennepzaad", slug: "hennepzaad", description: "Zacht hennepzaad voor ontbijt, salades en smoothies." },
      en: { name: "Hemp seeds", slug: "hemp-seeds", description: "Mild hemp seeds for breakfast, salads and smoothies." },
      fr: { name: "Graines de chanvre", slug: "graines-de-chanvre", description: "Graines de chanvre douces pour petit-dejeuner, salades et smoothies." },
    },
  },
  {
    slug: "maanzaad", parentSlug: "zaden", sortOrder: 5,
    translations: {
      nl: { name: "Maanzaad", slug: "maanzaad", description: "Maanzaad voor brood, gebak en hartige gerechten." },
      en: { name: "Poppy seeds", slug: "poppy-seeds", description: "Poppy seeds for bread, pastries and savoury dishes." },
      fr: { name: "Graines de pavot", slug: "graines-de-pavot", description: "Graines de pavot pour pain, patisserie et plats sales." },
    },
  },
  {
    slug: "zadenmixen-granen", parentSlug: "zaden", sortOrder: 6,
    translations: {
      nl: { name: "Mixen & quinoa", slug: "mixen-quinoa", description: "Zadenmixen, salademix en quinoa." },
      en: { name: "Mixes & quinoa", slug: "mixes-quinoa", description: "Seed mixes, salad mix and quinoa." },
      fr: { name: "Melanges & quinoa", slug: "melanges-quinoa", description: "Melanges de graines, salade et quinoa." },
    },
  },
  {
    slug: "pittige-snacks", parentSlug: "snacks-zoutjes", sortOrder: 1,
    translations: {
      nl: { name: "Pittige snacks", slug: "pittige-snacks", description: "Kruidige en pittige borrelsnacks." },
      en: { name: "Spicy snacks", slug: "spicy-snacks", description: "Seasoned and spicy savoury snacks." },
      fr: { name: "Snacks epices", slug: "snacks-epices", description: "Snacks sales assaisonnes et epices." },
    },
  },
  {
    slug: "borrelnootjes", parentSlug: "snacks-zoutjes", sortOrder: 4, curated: true,
    translations: {
      nl: { name: "Borrelnootjes", slug: "borrelnootjes", description: "Borrelnootjes met krokant jasje, van naturel tot pittig." },
      en: { name: "Coated peanuts", slug: "coated-peanuts", description: "Crunchy coated party nuts, from plain to spicy." },
      fr: { name: "Cacahuetes enrobees", slug: "cacahuetes-enrobees", description: "Cacahuetes enrobees croquantes, nature ou epicees." },
    },
  },
  {
    slug: "crackers-zoutjes", parentSlug: "snacks-zoutjes", sortOrder: 2,
    translations: {
      nl: { name: "Crackers & zoutjes", slug: "crackers-zoutjes", description: "Krokante crackers en rijstsnacks." },
      en: { name: "Crackers & savouries", slug: "crackers-savouries", description: "Crunchy crackers and rice snacks." },
      fr: { name: "Crackers & biscuits sales", slug: "crackers-biscuits-sales", description: "Crackers croquants et snacks de riz." },
    },
  },
  {
    slug: "groentesnacks", parentSlug: "snacks-zoutjes", sortOrder: 3,
    translations: {
      nl: { name: "Groentesnacks", slug: "groentesnacks", description: "Groentechips, edamame en tuinbonen." },
      en: { name: "Vegetable snacks", slug: "vegetable-snacks", description: "Vegetable crisps, edamame and broad beans." },
      fr: { name: "Snacks de legumes", slug: "snacks-de-legumes", description: "Chips de legumes, edamame et feves." },
    },
  },
  {
    slug: "honing", parentSlug: "honing-natuurvoeding", sortOrder: 1,
    translations: {
      nl: { name: "Honing", slug: "honing", description: "Vloeibare honing, cremehoning en raathoning." },
      en: { name: "Honey", slug: "honey", description: "Liquid honey, creamed honey and comb honey." },
      fr: { name: "Miel", slug: "miel", description: "Miel liquide, miel cremeux et miel en rayon." },
    },
  },
  {
    slug: "baknoten", parentSlug: "bakproducten", sortOrder: 2,
    translations: {
      nl: { name: "Noten om te bakken", slug: "noten-om-te-bakken", description: "Amandelschaafsel, amandelstiften en amandelspijs." },
      en: { name: "Baking nuts", slug: "baking-nuts", description: "Flaked almonds, almond sticks and almond paste." },
      fr: { name: "Noix pour patisserie", slug: "noix-pour-patisserie", description: "Amandes effilees, batonnets et pate d'amande." },
    },
  },
  {
    slug: "cadeaus", parentSlug: null, sortOrder: 8, curated: true,
    aliasSlugs: giftRootSlugAliases,
    translations: {
      nl: { name: "Cadeaus", slug: "cadeaus", description: "Cadeaupakketten, geschenkdozen en notenpakketten om weg te geven." },
      en: { name: "Gifts", slug: "gifts", description: "Gift hampers, gift boxes and nut parcels to give away." },
      fr: { name: "Cadeaux", slug: "cadeaux", description: "Coffrets cadeaux, paniers garnis et assortiments de noix a offrir." },
    },
  },
  {
    slug: "bakfruit", parentSlug: "bakproducten", sortOrder: 3,
    translations: {
      nl: { name: "Fruit om te bakken", slug: "fruit-om-te-bakken", description: "Gekonfijt fruit, rozijnen en citrus voor gebak." },
      en: { name: "Baking fruit", slug: "baking-fruit", description: "Candied fruit, raisins and citrus for baking." },
      fr: { name: "Fruits pour patisserie", slug: "fruits-pour-patisserie", description: "Fruits confits, raisins et agrumes pour patisserie." },
    },
  },
];

const existingParents = [
  ["pinda-s", "noten", 8], ["notenmixen", "noten", 10],
  ["notenpasta-s", "honing-natuurvoeding", 2], ["superfood", "honing-natuurvoeding", 3],
  ["meel-griesmeel", "bakproducten", 1],
  ["gekonfijt-fruit", "zoet", 2],
] as const;

const rootOrder = storefrontMenuRootOrder;

const fruitSnackSkus = new Set(["SNK-6001-250-P", "SNK-6020-VAR-P"]);
const sweetSnackSkus = new Set(["SNK-6004-250-P", "SNK-6008-250-P"]);
const spicySnackSkus = new Set(["SNK-6005-250-P", "SNK-6007-250-P", "SNK-6009-225-P", "SNK-6010-150-P", "SNK-6012-250-P", "SNK-6017-250-P", "SNK-6003-250-P"]);
const crackerSkus = new Set(["SNK-6011-200-P", "SNK-6013-200-P", "SNK-6014-200-P", "SNK-6015-180-P", "SNK-6016-200-P", "SNK-6018-200-P", "SNK-6019-80-P"]);
const muesliSkus = new Set(["MUE-11001-500-P", "MUE-11005-500-P", "MUE-11006-250-P"]);
const bakingNutSkus = new Set(["BAK-9015-100-P", "BAK-9016-VAR-P", "BAK-9017-250-P"]);
const bakingMealSkus = new Set(["BAK-9001-VAR-P", "BAK-9002-250-P", "BAK-9006-VAR-P", "BAK-9009-VAR-P", "BAK-9014-200-P"]);

function assignmentsForSku(sku: string): string[] {
  const nutFamily = getNutFamilyForProductSku(sku);
  if (nutFamily) return [nutFamily];
  if (sku.startsWith("PAS-")) return ["notenpasta-s"];
  if (sku.startsWith("CHO-")) {
    const placement = getChocolatePlacementForProductSku(sku);
    if (!placement) throw new Error(`Geen chocoladefamilie vastgelegd voor SKU ${sku}.`);
    return [placement];
  }
  if (sku.startsWith("FRU-")) return ["gedroogd-fruit", ...(sku === "FRU-4033-VAR-P" || sku === "FRU-4034-VAR-P" ? ["bakfruit", "gekonfijt-fruit"] : [])];
  if (sku.startsWith("MUE-")) return [muesliSkus.has(sku) ? "muesli-granola" : "havermout-granen"];
  if (sku.startsWith("NAT-")) return ["honing"];
  if (sku.startsWith("PIT-")) {
    const placement = getSeedPlacementForProductSku(sku);
    if (!placement) throw new Error(`Geen pitten- of zadenfamilie vastgelegd voor SKU ${sku}.`);
    return [placement];
  }
  if (sku.startsWith("SUP-")) return ["superfood"];
  if (sku.startsWith("BAK-")) {
    if (bakingMealSkus.has(sku)) return ["meel-griesmeel"];
    if (bakingNutSkus.has(sku)) return ["baknoten"];
    return ["bakfruit", "gekonfijt-fruit"];
  }
  if (sku.startsWith("SNK-")) {
    if (fruitSnackSkus.has(sku)) return ["fruitsnacks"];
    if (sweetSnackSkus.has(sku)) return ["snoep-nougat"];
    if (crackerSkus.has(sku)) return ["crackers-zoutjes"];
    if (spicySnackSkus.has(sku)) return ["pittige-snacks"];
    return ["groentesnacks"];
  }
  throw new Error(`Geen taxonomie vastgelegd voor SKU ${sku}.`);
}

/**
 * The canonical slug this definition writes to: an alias that already exists
 * wins over the definition's own slug, so a gift category that predates its
 * public page is adopted instead of duplicated.
 */
function resolveDefinitionSlug(
  definition: CategoryDefinition,
  existingSlugs: ReadonlySet<string>
): string {
  if (existingSlugs.has(definition.slug)) return definition.slug;
  return definition.aliasSlugs?.find((alias) => existingSlugs.has(alias)) ?? definition.slug;
}

async function buildPlan() {
  const translationTargets = definitions.flatMap((definition) =>
    (["nl", "en", "fr"] as const).map((locale) => ({
      canonicalSlug: definition.slug,
      locale,
      slug: definition.translations[locale].slug,
    }))
  );
  const [categories, products, translationConflicts] = await Promise.all([
    prisma.category.findMany({ select: { id: true, slug: true, parentId: true } }),
    prisma.product.findMany({ select: { id: true, sku: true, isActive: true } }),
    prisma.categoryTranslation.findMany({
      where: {
        OR: translationTargets.map(({ locale, slug }) => ({ locale, slug })),
      },
      select: { locale: true, slug: true, category: { select: { slug: true } } },
    }),
  ]);
  const existingSlugs = new Set(categories.map((category) => category.slug));
  const knownSlugs = new Set([...existingSlugs, ...definitions.map((definition) => definition.slug)]);
  for (const definition of definitions) {
    if (definition.parentSlug && !knownSlugs.has(definition.parentSlug)) {
      throw new Error(`Bovenliggende categorie ontbreekt: ${definition.parentSlug}.`);
    }
  }
  /** Canonical slugs a definition may legitimately own, aliases included. */
  const ownedSlugsByDefinition = new Map(
    definitions.map((definition) => [
      definition.slug,
      new Set<string>([definition.slug, ...(definition.aliasSlugs ?? [])]),
    ])
  );
  for (const conflict of translationConflicts) {
    const target = translationTargets.find(
      (item) => item.locale === conflict.locale && item.slug === conflict.slug
    );
    if (target && !ownedSlugsByDefinition.get(target.canonicalSlug)?.has(conflict.category.slug)) {
      throw new Error(
        `Vertaalde slugconflict: ${conflict.locale}/${conflict.slug} hoort al bij ${conflict.category.slug}.`
      );
    }
  }
  // Every unplaceable SKU is collected first, so one new product yields the
  // whole list in one go instead of a new error on each run.
  const unmapped: Array<{ sku: string; reason: string }> = [];
  const assignments = products.flatMap((product) => {
    let leafSlugs: string[];
    try {
      leafSlugs = assignmentsForSku(product.sku);
    } catch (error) {
      unmapped.push({ sku: product.sku, reason: error instanceof Error ? error.message : String(error) });
      return [];
    }
    if (leafSlugs.length === 0) {
      unmapped.push({ sku: product.sku, reason: "Geen categorie vastgelegd." });
      return [];
    }
    return [{ ...product, leafSlugs }];
  });

  if (unmapped.length > 0) {
    const list = unmapped.map((item) => `  - ${item.sku}: ${item.reason}`).join("\n");
    if (!skipUnmapped) {
      throw new Error(
        `${unmapped.length} SKU('s) hebben geen plek in de menutaxonomie. Vul ze aan in lib/catalog-taxonomy.ts:\n${list}`
      );
    }
    // In a release, a product nobody categorised yet must not stop the
    // deployment. Its existing category links are left exactly as they are.
    console.warn(
      `LET OP: ${unmapped.length} SKU('s) staan niet in de menutaxonomie en zijn overgeslagen.\n${list}`
    );
  }

  return { categories, products, assignments };
}

async function applyPlan(plan: Awaited<ReturnType<typeof buildPlan>>) {
  await prisma.$transaction(async (tx) => {
    const categoryIds = new Map(plan.categories.map((category) => [category.slug, category.id]));
    const existingSlugs = new Set(plan.categories.map((category) => category.slug));
    for (const definition of definitions) {
      const parentId = definition.parentSlug
        ? categoryIds.get(definition.parentSlug) ?? null
        : null;
      if (definition.parentSlug && !parentId) {
        throw new Error(`Bovenliggende categorie ontbreekt: ${definition.parentSlug}.`);
      }
      const canonicalSlug = resolveDefinitionSlug(definition, existingSlugs);
      const category = await tx.category.upsert({
        where: { slug: canonicalSlug },
        create: { slug: canonicalSlug, parentId, sortOrder: definition.sortOrder, isActive: true },
        update: { parentId, sortOrder: definition.sortOrder, isActive: true },
      });
      categoryIds.set(definition.slug, category.id);
      categoryIds.set(canonicalSlug, category.id);
      for (const locale of ["nl", "en", "fr"] as const) {
        const translation = definition.translations[locale];
        await tx.categoryTranslation.upsert({
          where: { categoryId_locale: { categoryId: category.id, locale } },
          create: { categoryId: category.id, locale, ...translation },
          update: translation,
        });
      }
    }

    for (const [slug, parentSlug, sortOrder] of existingParents) {
      const id = categoryIds.get(slug);
      const parentId = categoryIds.get(parentSlug);
      if (!id || !parentId) throw new Error(`Categorie-relatie ontbreekt: ${slug} -> ${parentSlug}.`);
      await tx.category.update({ where: { id }, data: { parentId, sortOrder, isActive: true } });
    }
    for (const [sortOrder, slug] of rootOrder.entries()) {
      const id = categoryIds.get(slug);
      if (!id) throw new Error(`Hoofdcategorie ontbreekt: ${slug}.`);
      await tx.category.update({ where: { id }, data: { parentId: null, sortOrder, isActive: true } });
    }
    const bakingId = categoryIds.get("bakproducten");
    if (bakingId) {
      for (const [locale, name] of [
        ["nl", "Bakken & koken"],
        ["en", "Baking & cooking"],
        ["fr", "Pâtisserie & cuisine"],
      ] as const) {
        await tx.categoryTranslation.updateMany({
          where: { categoryId: bakingId, locale },
          data: { name },
        });
      }
    }

    const hierarchy = await tx.category.findMany({
      select: { id: true, parentId: true },
    });
    // Curated categories are filled from the admin, so their product links are
    // never part of what this script owns - see CategoryDefinition.curated.
    const curatedCategoryIds = new Set(
      definitions
        .filter((definition) => definition.curated)
        .map((definition) => categoryIds.get(definition.slug))
        .filter((id): id is string => Boolean(id))
    );
    const managedCategoryIds = new Set(
      [
        ...definitions.filter((definition) => !definition.curated).map((definition) => definition.slug),
        ...existingParents.flatMap(([slug, parentSlug]) => [slug, parentSlug]),
        ...rootOrder,
      ]
        .map((slug) => categoryIds.get(slug))
        .filter((id): id is string => Boolean(id) && !curatedCategoryIds.has(id as string))
    );
    for (const assignment of plan.assignments) {
      const leafCategoryIds = assignment.leafSlugs.map((slug) => {
        const categoryId = categoryIds.get(slug);
        if (!categoryId) throw new Error(`Bladcategorie ontbreekt: ${slug}.`);
        return categoryId;
      });
      const desiredCategoryIds = collectCategoryAndAncestorIds(
        leafCategoryIds,
        hierarchy
      );
      const desiredCategoryIdSet = new Set(desiredCategoryIds);
      const staleManagedCategoryIds = [...managedCategoryIds].filter(
        (categoryId) => !desiredCategoryIdSet.has(categoryId)
      );

      if (staleManagedCategoryIds.length > 0) {
        await tx.productCategory.deleteMany({
          where: {
            productId: assignment.id,
            categoryId: { in: staleManagedCategoryIds },
          },
        });
      }

      for (const [sortOrder, categoryId] of desiredCategoryIds.entries()) {
        await tx.productCategory.upsert({
          where: { productId_categoryId: { productId: assignment.id, categoryId } },
          create: { productId: assignment.id, categoryId, sortOrder, isPrimary: false },
          update: { sortOrder },
        });
      }
    }

    const snacksRootId = categoryIds.get("snacks-zoutjes");
    if (snacksRootId) {
      const movedSweetSkus = [...fruitSnackSkus, ...sweetSnackSkus];
      for (const assignment of plan.assignments.filter((item) => movedSweetSkus.includes(item.sku))) {
        const primaryLeafId = categoryIds.get(assignment.leafSlugs[0]);
        if (!primaryLeafId) throw new Error(`Primaire bladcategorie ontbreekt voor ${assignment.sku}.`);
        await tx.productCategory.deleteMany({
          where: { productId: assignment.id, categoryId: snacksRootId },
        });
        await tx.productCategory.update({
          where: { productId_categoryId: { productId: assignment.id, categoryId: primaryLeafId } },
          data: { isPrimary: true },
        });
      }
    }

    const gedroogdFruitId = categoryIds.get("gedroogd-fruit");
    if (gedroogdFruitId) {
      const misplacedSkus = [...bakingMealSkus, ...bakingNutSkus];
      await tx.productCategory.deleteMany({
        where: { categoryId: gedroogdFruitId, product: { sku: { in: misplacedSkus } } },
      });
    }

    const looseNutsId = categoryIds.get("losse-noten");
    if (looseNutsId) {
      await tx.productCategory.deleteMany({
        where: {
          categoryId: looseNutsId,
          product: { sku: { startsWith: "NOT-" } },
        },
      });
    }

    for (const assignment of plan.assignments) {
      const primaryLeafId = categoryIds.get(assignment.leafSlugs[0]);
      if (!primaryLeafId) throw new Error(`Primaire bladcategorie ontbreekt voor ${assignment.sku}.`);
      await tx.productCategory.updateMany({
        where: { productId: assignment.id },
        data: { isPrimary: false },
      });
      await tx.productCategory.update({
        where: { productId_categoryId: { productId: assignment.id, categoryId: primaryLeafId } },
        data: { isPrimary: true },
      });
    }
  }, { maxWait: 10_000, timeout: 120_000 });
}

async function main() {
  const plan = await buildPlan();
  const activeAssignments = plan.assignments.filter((item) => item.isActive);
  console.log(JSON.stringify({
    mode: applyChanges ? "apply" : "dry-run",
    skipUnmapped,
    categoriesCreatedOrUpdated: definitions.length,
    productsCovered: plan.assignments.length,
    activeProductsCovered: activeAssignments.length,
    leafLinksPlanned: plan.assignments.reduce((sum, item) => sum + item.leafSlugs.length, 0),
    rootOrder,
  }, null, 2));
  if (!applyChanges) {
    console.log("Dry-run voltooid. Gebruik --apply om de taxonomie transactioneel toe te passen.");
    return;
  }
  await applyPlan(plan);
  console.log("Menutaxonomie en productkoppelingen transactioneel bijgewerkt.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}).finally(async () => prisma.$disconnect());
