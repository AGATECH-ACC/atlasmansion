export type ProductCatalogVariant = {
  key: string;
  name: string;
  price: number;
};

export type ProductCatalogItem = {
  id: string;
  remoteId?: string;
  orderCode: string | null;
  name: string;
  category: string;
  price: number;
  orderFrom: "ALL" | "POS_ONLY" | "NONE";
  grabOrderFrom: "ALL" | "POS_ONLY" | "NONE";
  imageUrl?: string | null;
  imageFileName?: string | null;
  variants: ProductCatalogVariant[];
  active: boolean;
};

export type ProductAddonGroup = {
  id: string;
  name: string;
  min: number;
  max: number;
  options: Array<{ id: string; name: string; price: number }>;
};

export const PRODUCT_CATALOG_STORAGE_KEY = "atlas-maison-product-catalog";

const hotCold = [
  { key: "hot", name: "Hot", price: 0 },
  { key: "cold", name: "Cold", price: 0 }
];

const whiteVariants = [
  "Hot, Latte",
  "Hot, Cappuccino",
  "Hot, Flat White",
  "Hot, Piccolo Latte",
  "Cold, Latte",
  "Cold, Cappuccino",
  "Cold, Flat White",
  "Cold, Piccolo Latte"
].map((name) => ({ key: name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-"), name, price: 0 }));

export const seedProductCatalog: ProductCatalogItem[] = [
  { id: "prod-black", orderCode: "B01", name: "Black", category: "Beverages", price: 11, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: hotCold, active: true },
  { id: "prod-white", orderCode: "B02", name: "White", category: "Beverages", price: 13, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: whiteVariants, active: true },
  { id: "prod-mocha", orderCode: "B03", name: "Mocha", category: "Beverages", price: 15, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: hotCold, active: true },
  { id: "prod-espresso-tonic", orderCode: "B04", name: "Espresso Tonic", category: "Beverages", price: 15, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-matcha-espresso", orderCode: "B05", name: "Matcha Espresso", category: "Beverages", price: 16, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: hotCold, active: true },
  { id: "prod-extra-shot", orderCode: null, name: "Extra Shot", category: "ADDON", price: 4, orderFrom: "POS_ONLY", grabOrderFrom: "POS_ONLY", variants: [], active: true },
  { id: "prod-matcha-strawberry", orderCode: "O05", name: "Matcha Strawberry", category: "ADDON", price: 16, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: hotCold, active: true },
  { id: "prod-oat-milk-addon", orderCode: null, name: "Oat Milk", category: "ADDON", price: 2, orderFrom: "POS_ONLY", grabOrderFrom: "POS_ONLY", variants: [], active: true },
  { id: "prod-blueberry-cream-cheese-danish", orderCode: "A09", name: "Blueberry Cream Cheese Danish", category: "Bakery", price: 12, orderFrom: "ALL", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-canele", orderCode: "B04", name: "Canele", category: "Bakery", price: 8, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-caramel-mix-nuts-danish", orderCode: "A11", name: "Caramel Mix Nuts Danish", category: "Bakery", price: 12, orderFrom: "ALL", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-chocolate-banana-croissant", orderCode: "A04", name: "Chocolate Banana Croissant", category: "Bakery", price: 12, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-chocolate-custard-doughnut", orderCode: "C02", name: "Chocolate Custard Doughnut", category: "Bakery", price: 9, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-chocolate-danish", orderCode: "A08", name: "Chocolate Danish", category: "Bakery", price: 10, orderFrom: "ALL", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-chocolate-scone", orderCode: "B05", name: "Chocolate Scone", category: "Bakery", price: 8, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-cinnamon-doughnut", orderCode: "C03", name: "Cinnamon Doughnut", category: "Bakery", price: 6, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-creme-brulee-tart", orderCode: "B03", name: "Creme Brulee Tart", category: "Bakery", price: 12, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-croissants-au-beurre", orderCode: "A01", name: "Croissants au Beurre", category: "Bakery", price: 8, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-croissants-aux-amandes", orderCode: "A03", name: "Croissants aux Amandes", category: "Bakery", price: 11, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-curry-chicken-doughnut", orderCode: "C04", name: "Curry Chicken Doughnut", category: "Bakery", price: 9, orderFrom: "ALL", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-custard-doughnut", orderCode: "C01", name: "Custard Doughnut", category: "Bakery", price: 8, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-financier", orderCode: "B08", name: "Financier", category: "Bakery", price: 5, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-ham-cheese-croissant", orderCode: "A07", name: "Ham & Cheese Croissant", category: "Bakery", price: 12, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-kouign-amann", orderCode: "A05", name: "Kouign Amann", category: "Bakery", price: 9, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-madeleine", orderCode: "B07", name: "Madeleine", category: "Bakery", price: 5, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-mini-custard-doughnut", orderCode: "C05", name: "Mini Custard Doughnut", category: "Bakery", price: 6, orderFrom: "POS_ONLY", grabOrderFrom: "POS_ONLY", variants: [], active: true },
  { id: "prod-pain-au-chocolat", orderCode: "A02", name: "Pain au Chocolat", category: "Bakery", price: 9, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-pain-aux-raisin", orderCode: "A06", name: "Pain aux Raisin", category: "Bakery", price: 10, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-poppy-seed-bagel", orderCode: "B09", name: "Poppy Seed Bagel", category: "Bakery", price: 6, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-raisin-scone", orderCode: "B06", name: "Raisin Scone", category: "Bakery", price: 8, orderFrom: "POS_ONLY", grabOrderFrom: "POS_ONLY", variants: [], active: true },
  { id: "prod-strawberry-custard-danish", orderCode: "A10", name: "Strawberry Custard Danish", category: "Bakery", price: 15, orderFrom: "ALL", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-tuna-cucumber-pain-viennois", orderCode: "B02", name: "Tuna Cucumber Pain Viennois", category: "Bakery", price: 13, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-viennois-red-bean-butter", orderCode: "B01", name: "Viennois Red Bean Butter", category: "Bakery", price: 9, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-packages-rm20", orderCode: "C20", name: "Packages RM20", category: "Catering", price: 20, orderFrom: "ALL", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-packages-rm30", orderCode: "C30", name: "Packages RM30", category: "Catering", price: 30, orderFrom: "ALL", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-almond-florentine", orderCode: null, name: "Almond Florentine", category: "Gift Box", price: 38, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-cny-cookies-box", orderCode: null, name: "CNY Cookies Box", category: "Gift Box", price: 168, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-cranberry-cookies", orderCode: "CNY2603", name: "Cranberry Cookies", category: "Gift Box", price: 18, orderFrom: "ALL", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-dacquoise-box", orderCode: null, name: "Dacquoise Box", category: "Gift Box", price: 68, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-earl-grey-sable", orderCode: "CNY2602", name: "Earl Grey Sable", category: "Gift Box", price: 18, orderFrom: "ALL", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-french-cookies-white-box", orderCode: "G01", name: "French Cookies (White Box)", category: "Gift Box", price: 36, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-french-cookies-box", orderCode: null, name: "French Cookies Box", category: "Gift Box", price: 88, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-fresh-yuzu-basil-cookies", orderCode: "CNY2606", name: "Fresh Yuzu Basil Cookies", category: "Gift Box", price: 28, orderFrom: "ALL", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-full-moon-gift-box-premium", orderCode: null, name: "Full Moon Gift Box (Premium)", category: "Gift Box", price: 80, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-japanese-houjicha-cookies", orderCode: "CNY2605", name: "Japanese Houjicha Cookies", category: "Gift Box", price: 28, orderFrom: "ALL", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-matcha-sable", orderCode: "CNY2601", name: "Matcha Sable", category: "Gift Box", price: 28, orderFrom: "ALL", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-valrhona-chocolate-cookies", orderCode: "CNY2604", name: "Valrhona Chocolate Cookies", category: "Gift Box", price: 28, orderFrom: "ALL", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-wedding-cookies-box", orderCode: null, name: "Wedding Cookies Box", category: "Gift Box", price: 65, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-half-brioche", orderCode: "L01", name: "1/2 Brioche", category: "Loaf Bread", price: 13, orderFrom: "POS_ONLY", grabOrderFrom: "POS_ONLY", variants: [], active: true },
  { id: "prod-half-shokupan", orderCode: "L02", name: "1/2 Shokupan", category: "Loaf Bread", price: 13, orderFrom: "POS_ONLY", grabOrderFrom: "POS_ONLY", variants: [], active: true },
  { id: "prod-baguette-campagne", orderCode: "L06", name: "Baguette Campagne", category: "Loaf Bread", price: 12, orderFrom: "ALL", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-brioche-whole-loaf", orderCode: "L03", name: "Brioche (Whole Loaf)", category: "Loaf Bread", price: 25, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-shokupan-whole-loaf", orderCode: "L04", name: "Shokupan (Whole Loaf)", category: "Loaf Bread", price: 25, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-sourdough", orderCode: "L05", name: "Sourdough", category: "Loaf Bread", price: 25, orderFrom: "ALL", grabOrderFrom: "ALL", variants: [], active: true },
  { id: "prod-coffee-bean-200g", orderCode: null, name: "Coffee Bean 200g", category: "Merchandise", price: 55, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-coffee-drip-bag", orderCode: null, name: "Coffee Drip Bag", category: "Merchandise", price: 40, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-cny-tote-bag", orderCode: null, name: "PWP - CNY Tote Bag", category: "Merchandise", price: 15, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-54-calleabaut-chocolate", orderCode: "O01", name: "54% Calleabaut Chocolate", category: "Other Beverages", price: 16, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: hotCold, active: true },
  { id: "prod-70-calleabaut-chocolate", orderCode: "O02", name: "70% Calleabaut Chocolate", category: "Other Beverages", price: 16, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: hotCold, active: true },
  { id: "prod-babycino", orderCode: "O11", name: "Babycino", category: "Other Beverages", price: 10, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: hotCold, active: true },
  { id: "prod-fresh-milk", orderCode: "O09", name: "Fresh Milk", category: "Other Beverages", price: 10, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: hotCold, active: true },
  { id: "prod-honey-lemon", orderCode: "O07", name: "Honey Lemon", category: "Other Beverages", price: 15, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: hotCold, active: true },
  { id: "prod-japanese-matcha", orderCode: null, name: "Japanese Matcha", category: "Other Beverages", price: 10, orderFrom: "ALL", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-lemonade", orderCode: "O08", name: "Lemonade", category: "Other Beverages", price: 16, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-mint-chocolate", orderCode: "O03", name: "Mint Chocolate", category: "Other Beverages", price: 16, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: hotCold, active: true },
  { id: "prod-houjicha-latte", orderCode: "O06", name: "Niko-Neko Houjicha Latte", category: "Other Beverages", price: 16, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: hotCold, active: true },
  { id: "prod-matcha-latte", orderCode: "O04", name: "Niko-Neko Matcha Latte", category: "Other Beverages", price: 16, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: hotCold, active: true },
  { id: "prod-oat-milk", orderCode: "O10", name: "Oat Milk", category: "Other Beverages", price: 11, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: hotCold, active: true },
  { id: "prod-spritzer-water", orderCode: null, name: "Spritzer Mineral Water (Bottle)", category: "Others", price: 3, orderFrom: "ALL", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-chocolate-praline-tart", orderCode: null, name: "Chocolate Praline Tart", category: "Pastry", price: 26, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-lemon-meringue-tart", orderCode: null, name: "Lemon Meringue Tart", category: "Pastry", price: 20, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-mini-chocolate-pound-cake", orderCode: null, name: "Mini Chocolate Pound Cake", category: "Pastry", price: 13, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-mini-earl-grey-pound-cake", orderCode: null, name: "Mini Earl Grey Pound Cake", category: "Pastry", price: 13, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-mini-lemon-pound-cake", orderCode: null, name: "Mini Lemon Pound Cake", category: "Pastry", price: 13, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-bechamel-chicken-tartine", orderCode: "S01", name: "Bechamel Chicken Spring Onion Tartine", category: "Savoury Bakery", price: 15, orderFrom: "POS_ONLY", grabOrderFrom: "POS_ONLY", variants: [], active: true },
  { id: "prod-eggplant-mushroom-tartine", orderCode: "S02", name: "Eggplant Mushroom Tartine", category: "Savoury Bakery", price: 15, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-ham-cheese-shokupan-sandwich", orderCode: "S04", name: "Ham & Cheese Shokupan Sandwich", category: "Savoury Bakery", price: 8, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-pumpkin-chicken-tartine", orderCode: "S03", name: "Pumpkin Chicken Tartine", category: "Savoury Bakery", price: 15, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-smoked-salmon-quiche", orderCode: "S05", name: "Smoked Salmon & Spinach Quiche", category: "Savoury Bakery", price: 20, orderFrom: "POS_ONLY", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-classic-tiramisu", orderCode: null, name: "Classic Tiramisu", category: "Whole Cake", price: 150, orderFrom: "ALL", grabOrderFrom: "NONE", variants: [], active: true },
  { id: "prod-strawberry-shortcake", orderCode: null, name: "Strawberry Shortcake", category: "Whole Cake", price: 188, orderFrom: "ALL", grabOrderFrom: "NONE", variants: [], active: true }
];

export const seedProductAddonGroups: ProductAddonGroup[] = [
  {
    id: "addon-beverage",
    name: "Add On (Beverage)",
    min: 0,
    max: 1,
    options: [
      { id: "addon-oat-milk", name: "Oat Milk", price: 2 },
      { id: "addon-extra-shot", name: "Extra Shot", price: 4 }
    ]
  },
  {
    id: "addon-merchandise",
    name: "Add On (Merchandise)",
    min: 0,
    max: 1,
    options: [{ id: "addon-cny-tote-bag", name: "CNY Tote Bag", price: 15 }]
  }
];

export function productCategories(rows = seedProductCatalog) {
  return Array.from(new Set(rows.map((product) => product.category))).sort((a, b) => a.localeCompare(b));
}

export function productDisplayName(product: Pick<ProductCatalogItem, "name" | "orderCode">) {
  return product.orderCode ? `${product.orderCode} - ${product.name}` : product.name;
}

export function filterProductCatalog(rows: ProductCatalogItem[], query: string) {
  const needle = query.trim().toLowerCase();

  if (!needle) return rows;

  return rows.filter((product) =>
    [product.name, product.orderCode, product.category, product.orderFrom, product.grabOrderFrom]
      .join(" ")
      .toLowerCase()
      .includes(needle)
  );
}

export function productCatalogKey(product: Pick<ProductCatalogItem, "category" | "name" | "orderCode">) {
  return `${product.category}::${product.orderCode ?? ""}::${product.name}`.toLowerCase();
}

export function mergeProductCatalogRows(overrides: ProductCatalogItem[], base = seedProductCatalog) {
  const overrideByKey = new Map(overrides.map((product) => [productCatalogKey(product), product]));

  const merged = base.map((product) => ({
    ...product,
    ...overrideByKey.get(productCatalogKey(product)),
    id: product.id,
    variants: product.variants
  }));
  const baseKeys = new Set(base.map(productCatalogKey));
  const customRows = overrides.filter((product) => !baseKeys.has(productCatalogKey(product)));

  return [...merged, ...customRows];
}

export function loadLocalProductCatalog() {
  if (typeof window === "undefined") {
    return seedProductCatalog;
  }

  const raw = window.localStorage.getItem(PRODUCT_CATALOG_STORAGE_KEY);

  if (!raw) {
    return seedProductCatalog;
  }

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? mergeProductCatalogRows(parsed as ProductCatalogItem[]) : seedProductCatalog;
  } catch {
    return seedProductCatalog;
  }
}

export function saveLocalProductCatalog(rows: ProductCatalogItem[]) {
  window.localStorage.setItem(PRODUCT_CATALOG_STORAGE_KEY, JSON.stringify(rows));
}
