const CURRENT = "current";
const RECENT = "recent";
const LEGACY = "legacy-supported";

function slug(value) {
  return value
    .toLowerCase()
    .replace(/\+/g, "plus")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function repairTier(model) {
  const lower = model.toLowerCase();
  if (lower.includes("fold") || lower.includes("flip") || lower.includes("mate x")) return "foldable";
  if (lower.includes("ultra") || lower.includes("pro max") || lower.includes("find x") || lower.includes("magic")) return "premium";
  if (lower.includes("pro") || lower.includes("plus") || lower.includes("max") || lower.includes("reno")) return "upper-mid";
  if (lower.includes("a0") || lower.includes("redmi a") || lower.includes("hot") || lower.includes("spark")) return "budget";
  return "standard";
}

function partsProfile(model, year, status) {
  const tier = repairTier(model);
  if (tier === "foldable") return "special-order";
  if (status === LEGACY || year <= 2018) return "limited";
  if (tier === "premium") return "limited";
  return "stocked";
}

function phone(brand, model, series, year, status = RECENT, aliases = []) {
  return {
    id: `${slug(brand)}-${slug(model)}`,
    brand,
    model,
    category: "smartphone",
    series,
    releaseYear: year,
    turkeyMarketStatus: status,
    aliases,
    repairTier: repairTier(model),
    partsProfile: partsProfile(model, year, status),
  };
}

function catalogDevice(brand, model, category, series, year = 2026, status = CURRENT, aliases = []) {
  return {
    id: `${slug(brand)}-${slug(model)}`,
    brand,
    model,
    category,
    series,
    releaseYear: year,
    turkeyMarketStatus: status,
    aliases,
    repairTier: repairTier(model),
    partsProfile: category === "smartphone" ? partsProfile(model, year, status) : "special-order",
  };
}

function catalogItems(brand, category, series, models) {
  return models.map((model) => catalogDevice(brand, model, category, series));
}

const apple = [
  ["iPhone 17 Pro Max", "iPhone", 2026, CURRENT],
  ["iPhone 17 Pro", "iPhone", 2026, CURRENT],
  ["iPhone 17", "iPhone", 2026, CURRENT],
  ["iPhone 17e", "iPhone", 2026, CURRENT],
  ["iPhone Air", "iPhone", 2026, CURRENT],
  ["iPhone 16 Pro Max", "iPhone", 2024, CURRENT],
  ["iPhone 16 Pro", "iPhone", 2024, CURRENT],
  ["iPhone 16 Plus", "iPhone", 2024, CURRENT],
  ["iPhone 16", "iPhone", 2024, CURRENT],
  ["iPhone 16e", "iPhone", 2025, CURRENT],
  ["iPhone 15 Pro Max", "iPhone", 2023],
  ["iPhone 15 Pro", "iPhone", 2023],
  ["iPhone 15 Plus", "iPhone", 2023],
  ["iPhone 15", "iPhone", 2023],
  ["iPhone 14 Pro Max", "iPhone", 2022],
  ["iPhone 14 Pro", "iPhone", 2022],
  ["iPhone 14 Plus", "iPhone", 2022],
  ["iPhone 14", "iPhone", 2022],
  ["iPhone SE (3rd generation)", "iPhone SE", 2022, RECENT, ["iPhone SE 3", "iPhone SE 2022"]],
  ["iPhone 13 Pro Max", "iPhone", 2021],
  ["iPhone 13 Pro", "iPhone", 2021],
  ["iPhone 13 mini", "iPhone", 2021],
  ["iPhone 13", "iPhone", 2021],
  ["iPhone 12 Pro Max", "iPhone", 2020, LEGACY],
  ["iPhone 12 Pro", "iPhone", 2020, LEGACY],
  ["iPhone 12 mini", "iPhone", 2020, LEGACY],
  ["iPhone 12", "iPhone", 2020, LEGACY],
  ["iPhone SE (2nd generation)", "iPhone SE", 2020, LEGACY, ["iPhone SE 2", "iPhone SE 2020"]],
  ["iPhone 11 Pro Max", "iPhone", 2019, LEGACY],
  ["iPhone 11 Pro", "iPhone", 2019, LEGACY],
  ["iPhone 11", "iPhone", 2019, LEGACY],
  ["iPhone XS Max", "iPhone", 2018, LEGACY],
  ["iPhone XS", "iPhone", 2018, LEGACY],
  ["iPhone XR", "iPhone", 2018, LEGACY],
  ["iPhone X", "iPhone", 2017, LEGACY],
  ["iPhone 8 Plus", "iPhone", 2017, LEGACY],
  ["iPhone 8", "iPhone", 2017, LEGACY],
  ["iPhone 7 Plus", "iPhone", 2016, LEGACY],
  ["iPhone 7", "iPhone", 2016, LEGACY],
  ["iPhone SE (1st generation)", "iPhone SE", 2016, LEGACY, ["iPhone SE 1", "iPhone SE 2016"]],
  ["iPhone 6s Plus", "iPhone", 2015, LEGACY],
  ["iPhone 6s", "iPhone", 2015, LEGACY],
].map(([model, series, year, status, aliases]) => phone("Apple", model, series, year, status, aliases));

const samsungS = [
  ["Galaxy S26 Ultra", 2026, CURRENT],
  ["Galaxy S26+", 2026, CURRENT, ["Galaxy S26 Plus"]],
  ["Galaxy S26", 2026, CURRENT],
  ["Galaxy S25 FE", 2025, CURRENT],
  ["Galaxy S25 Edge", 2025, CURRENT],
  ["Galaxy S25 Ultra", 2025, CURRENT],
  ["Galaxy S25+", 2025, CURRENT, ["Galaxy S25 Plus"]],
  ["Galaxy S25", 2025, CURRENT],
  ["Galaxy S24 FE", 2024, CURRENT],
  ["Galaxy S24 Ultra", 2024],
  ["Galaxy S24+", 2024, RECENT, ["Galaxy S24 Plus"]],
  ["Galaxy S24", 2024],
  ["Galaxy S23 FE", 2023],
  ["Galaxy S23 Ultra", 2023],
  ["Galaxy S23+", 2023, RECENT, ["Galaxy S23 Plus"]],
  ["Galaxy S23", 2023],
  ["Galaxy S22 Ultra", 2022],
  ["Galaxy S22+", 2022, RECENT, ["Galaxy S22 Plus"]],
  ["Galaxy S22", 2022],
  ["Galaxy S21 FE", 2022],
  ["Galaxy S21 Ultra", 2021, LEGACY],
  ["Galaxy S21+", 2021, LEGACY, ["Galaxy S21 Plus"]],
  ["Galaxy S21", 2021, LEGACY],
  ["Galaxy S20 FE", 2020, LEGACY],
  ["Galaxy S20 Ultra", 2020, LEGACY],
  ["Galaxy S20+", 2020, LEGACY, ["Galaxy S20 Plus"]],
  ["Galaxy S20", 2020, LEGACY],
  ["Galaxy S10+", 2019, LEGACY, ["Galaxy S10 Plus"]],
  ["Galaxy S10", 2019, LEGACY],
  ["Galaxy S10e", 2019, LEGACY],
  ["Galaxy S9+", 2018, LEGACY, ["Galaxy S9 Plus"]],
  ["Galaxy S9", 2018, LEGACY],
  ["Galaxy S8+", 2017, LEGACY, ["Galaxy S8 Plus"]],
  ["Galaxy S8", 2017, LEGACY],
  ["Galaxy S7 edge", 2016, LEGACY],
  ["Galaxy S7", 2016, LEGACY],
].map(([model, year, status, aliases]) => phone("Samsung", model, "Galaxy S", year, status, aliases));

const samsungA = [
  ["Galaxy A57 5G", 2026, CURRENT],
  ["Galaxy A37 5G", 2026, CURRENT],
  ["Galaxy A27 5G", 2026, CURRENT],
  ["Galaxy A17 5G", 2026, CURRENT],
  ["Galaxy A07", 2026, CURRENT],
  ["Galaxy A56 5G", 2025, CURRENT],
  ["Galaxy A36 5G", 2025, CURRENT],
  ["Galaxy A26 5G", 2025, CURRENT],
  ["Galaxy A16 5G", 2024, CURRENT],
  ["Galaxy A16", 2024, CURRENT],
  ["Galaxy A55 5G", 2024, CURRENT],
  ["Galaxy A35 5G", 2024, CURRENT],
  ["Galaxy A25 5G", 2023],
  ["Galaxy A15 5G", 2023],
  ["Galaxy A15", 2023],
  ["Galaxy A05s", 2023],
  ["Galaxy A05", 2023],
  ["Galaxy A54 5G", 2023],
  ["Galaxy A34 5G", 2023],
  ["Galaxy A24", 2023],
  ["Galaxy A14 5G", 2023],
  ["Galaxy A14", 2023],
  ["Galaxy A73 5G", 2022],
  ["Galaxy A53 5G", 2022],
  ["Galaxy A33 5G", 2022],
  ["Galaxy A23", 2022],
  ["Galaxy A13", 2022],
  ["Galaxy A72", 2021, LEGACY],
  ["Galaxy A52s 5G", 2021, LEGACY],
  ["Galaxy A52", 2021, LEGACY],
  ["Galaxy A32", 2021, LEGACY],
  ["Galaxy A22", 2021, LEGACY],
  ["Galaxy A12", 2020, LEGACY],
].map(([model, year, status, aliases]) => phone("Samsung", model, "Galaxy A", year, status, aliases));

const samsungFoldables = [
  ["Galaxy Z Fold 7", "Galaxy Z", 2026, CURRENT],
  ["Galaxy Z Flip 7", "Galaxy Z", 2026, CURRENT],
  ["Galaxy Z Flip 7 FE", "Galaxy Z", 2026, CURRENT],
  ["Galaxy Z Fold 6", "Galaxy Z", 2024, CURRENT],
  ["Galaxy Z Flip 6", "Galaxy Z", 2024, CURRENT],
  ["Galaxy Z Fold 5", "Galaxy Z", 2023],
  ["Galaxy Z Flip 5", "Galaxy Z", 2023],
  ["Galaxy Z Fold 4", "Galaxy Z", 2022],
  ["Galaxy Z Flip 4", "Galaxy Z", 2022],
].map(([model, series, year, status]) => phone("Samsung", model, series, year, status));

const xiaomiModels = [
  ["Xiaomi 17 Ultra", "Xiaomi", 2026, CURRENT],
  ["Xiaomi 17 Pro", "Xiaomi", 2026, CURRENT],
  ["Xiaomi 17", "Xiaomi", 2026, CURRENT],
  ["Xiaomi 15 Ultra", "Xiaomi", 2025, CURRENT],
  ["Xiaomi 15", "Xiaomi", 2025, CURRENT],
  ["Xiaomi 14T Pro", "Xiaomi T", 2024, CURRENT],
  ["Xiaomi 14T", "Xiaomi T", 2024, CURRENT],
  ["Xiaomi 14 Ultra", "Xiaomi", 2024],
  ["Xiaomi 14", "Xiaomi", 2024],
  ["Xiaomi 13T Pro", "Xiaomi T", 2023],
  ["Xiaomi 13T", "Xiaomi T", 2023],
  ["Xiaomi 13 Lite", "Xiaomi", 2023],
  ["Xiaomi 12T Pro", "Xiaomi T", 2022],
  ["Xiaomi 12T", "Xiaomi T", 2022],
  ["Mi 11 Lite", "Mi", 2021, LEGACY],
  ["Redmi Note 15 Pro+ 5G", "Redmi Note", 2026, CURRENT, ["Redmi Note 15 Pro Plus"]],
  ["Redmi Note 15 Pro 5G", "Redmi Note", 2026, CURRENT],
  ["Redmi Note 15 5G", "Redmi Note", 2026, CURRENT],
  ["Redmi Note 14 Pro+ 5G", "Redmi Note", 2025, CURRENT, ["Redmi Note 14 Pro Plus"]],
  ["Redmi Note 14 Pro 5G", "Redmi Note", 2025, CURRENT],
  ["Redmi Note 14 5G", "Redmi Note", 2025, CURRENT],
  ["Redmi Note 13 Pro+ 5G", "Redmi Note", 2024, CURRENT, ["Redmi Note 13 Pro Plus"]],
  ["Redmi Note 13 Pro 5G", "Redmi Note", 2024, CURRENT],
  ["Redmi Note 13 Pro", "Redmi Note", 2024, CURRENT],
  ["Redmi Note 13", "Redmi Note", 2024, CURRENT],
  ["Redmi Note 12 Pro+ 5G", "Redmi Note", 2023, RECENT, ["Redmi Note 12 Pro Plus"]],
  ["Redmi Note 12 Pro 5G", "Redmi Note", 2023],
  ["Redmi Note 12", "Redmi Note", 2023],
  ["Redmi Note 11 Pro 5G", "Redmi Note", 2022],
  ["Redmi Note 11 Pro", "Redmi Note", 2022],
  ["Redmi Note 11", "Redmi Note", 2022],
  ["Redmi Note 10 Pro", "Redmi Note", 2021, LEGACY],
  ["Redmi Note 10", "Redmi Note", 2021, LEGACY],
  ["Redmi Note 9 Pro", "Redmi Note", 2020, LEGACY],
  ["Redmi Note 9", "Redmi Note", 2020, LEGACY],
  ["Redmi Note 8 Pro", "Redmi Note", 2019, LEGACY],
  ["Redmi Note 8", "Redmi Note", 2019, LEGACY],
  ["Redmi 14C", "Redmi", 2024, CURRENT],
  ["Redmi 13C", "Redmi", 2023],
  ["Redmi 12", "Redmi", 2023],
  ["POCO X8 Pro", "POCO", 2026, CURRENT],
  ["POCO X7 Pro", "POCO", 2025, CURRENT],
  ["POCO X6 Pro", "POCO", 2024, CURRENT],
  ["POCO X6", "POCO", 2024],
  ["POCO F6 Pro", "POCO", 2024],
  ["POCO F6", "POCO", 2024],
  ["POCO F5 Pro", "POCO", 2023],
  ["POCO F5", "POCO", 2023],
  ["POCO M6 Pro", "POCO", 2024],
  ["POCO C65", "POCO", 2023],
].map(([model, series, year, status, aliases]) => phone("Xiaomi", model, series, year, status, aliases));

const huaweiModels = [
  ["Pura 70 Ultra", "Pura", 2024, CURRENT],
  ["Pura 70 Pro", "Pura", 2024, CURRENT],
  ["Pura 70", "Pura", 2024, CURRENT],
  ["P60 Pro", "P", 2023],
  ["P50 Pro", "P", 2022],
  ["Mate 50 Pro", "Mate", 2022],
  ["Mate X3", "Mate X", 2023],
  ["nova 12 SE", "nova", 2024, CURRENT],
  ["nova 11 Pro", "nova", 2023],
  ["nova 11i", "nova", 2023],
  ["nova 10 Pro", "nova", 2022],
  ["nova 10", "nova", 2022],
  ["nova Y91", "nova Y", 2023],
  ["nova Y90", "nova Y", 2022],
  ["nova Y70", "nova Y", 2022],
  ["nova 9", "nova", 2021, LEGACY],
].map(([model, series, year, status]) => phone("Huawei", model, series, year, status));

const oppoModels = [
  ["Find N6", "Find N", 2026, CURRENT],
  ["Find N5", "Find N", 2025, CURRENT],
  ["Find X9 Pro", "Find X", 2026, CURRENT],
  ["Find X8 Pro", "Find X", 2025, CURRENT],
  ["Reno15 Pro 5G", "Reno", 2026, CURRENT],
  ["Reno15 5G", "Reno", 2026, CURRENT],
  ["Reno15 F 5G", "Reno", 2026, CURRENT],
  ["Reno14 Pro 5G", "Reno", 2025, CURRENT],
  ["Reno14 5G", "Reno", 2025, CURRENT],
  ["Reno14 F 5G", "Reno", 2025, CURRENT],
  ["Reno13 Pro 5G", "Reno", 2025, CURRENT],
  ["Reno13 F 5G", "Reno", 2025, CURRENT],
  ["Reno11 F 5G", "Reno", 2024],
  ["Reno11 FS", "Reno", 2024],
  ["Reno10 Pro", "Reno", 2023],
  ["Reno8 T", "Reno", 2023],
  ["Reno7", "Reno", 2022],
  ["A6 Pro 5G", "A", 2026, CURRENT],
  ["A6t 5G", "A", 2026, CURRENT],
  ["A6x", "A", 2026, CURRENT],
  ["A5 Pro", "A", 2025, CURRENT],
  ["A5 5G", "A", 2025, CURRENT],
  ["A5", "A", 2025, CURRENT],
  ["A3", "A", 2024],
  ["A60", "A", 2024],
  ["A38", "A", 2023],
  ["A96", "A", 2022],
  ["A55", "A", 2021, LEGACY],
  ["A16", "A", 2021, LEGACY],
].map(([model, series, year, status]) => phone("Oppo", model, series, year, status));

const tecnoModels = [
  ["Camon 40 Pro 5G", "Camon", 2025, CURRENT],
  ["Camon 40", "Camon", 2025, CURRENT],
  ["Camon 30 Premier 5G", "Camon", 2024, CURRENT],
  ["Camon 30 Pro 5G", "Camon", 2024, CURRENT],
  ["Camon 30", "Camon", 2024, CURRENT],
  ["Camon 20 Pro", "Camon", 2023],
  ["Spark 30 Pro", "Spark", 2024, CURRENT],
  ["Spark 30", "Spark", 2024, CURRENT],
  ["Spark 20 Pro+", "Spark", 2024, CURRENT, ["Spark 20 Pro Plus"]],
  ["Spark 20 Pro", "Spark", 2024],
  ["Spark 10 Pro", "Spark", 2023],
  ["Pova 6 Pro 5G", "Pova", 2024, CURRENT],
  ["Pova 6", "Pova", 2024],
  ["Pova 5 Pro", "Pova", 2023],
  ["Phantom V Fold", "Phantom", 2023],
  ["Phantom X2 Pro", "Phantom", 2022],
].map(([model, series, year, status, aliases]) => phone("Tecno", model, series, year, status, aliases));

const infinixModels = [
  ["Zero 40 5G", "Zero", 2024, CURRENT],
  ["Zero 30 5G", "Zero", 2023],
  ["Note 50 Pro", "Note", 2025, CURRENT],
  ["Note 50", "Note", 2025, CURRENT],
  ["Note 40 Pro+ 5G", "Note", 2024, CURRENT, ["Note 40 Pro Plus"]],
  ["Note 40 Pro", "Note", 2024, CURRENT],
  ["Note 40", "Note", 2024, CURRENT],
  ["Note 30 Pro", "Note", 2023],
  ["Note 30", "Note", 2023],
  ["Hot 50 Pro+", "Hot", 2024, CURRENT, ["Hot 50 Pro Plus"]],
  ["Hot 50 Pro", "Hot", 2024, CURRENT],
  ["Hot 50", "Hot", 2024, CURRENT],
  ["Hot 40 Pro", "Hot", 2023],
  ["Hot 40", "Hot", 2023],
  ["GT 20 Pro", "GT", 2024, CURRENT],
  ["Smart 8", "Smart", 2023],
].map(([model, series, year, status, aliases]) => phone("Infinix", model, series, year, status, aliases));

// These non-smartphone and additional-brand entries were already selectable in
// the storefront. They now live in the backend catalog so the website and
// future Agent resolve the same known device records.
const appleTablets = catalogItems("Apple", "tablet", "iPad", [
  'iPad Pro 13" (M4)',
  'iPad Pro 11" (M4)',
  'iPad Air 13" (M2)',
  'iPad Air 11" (M2)',
  'iPad Pro 12.9" (M2)',
  'iPad Pro 11" (M2)',
  "iPad (10th Gen)",
  "iPad mini (6th Gen)",
]);

const appleWatches = catalogItems("Apple", "smartwatch", "Apple Watch", [
  "Apple Watch Ultra 3",
  "Apple Watch Ultra 2",
  "Apple Watch Series 10",
  "Apple Watch Series 9",
  "Apple Watch SE (3rd Gen)",
  "Apple Watch SE (2nd Gen)",
]);

const samsungTablets = catalogItems("Samsung", "tablet", "Galaxy Tab", [
  "Galaxy Tab S10 Ultra",
  "Galaxy Tab S10+",
  "Galaxy Tab S10",
  "Galaxy Tab S9 Ultra",
  "Galaxy Tab S9+",
  "Galaxy Tab S9",
  "Galaxy Tab A9+",
]);

const samsungWatches = catalogItems("Samsung", "smartwatch", "Galaxy Watch", [
  "Galaxy Watch 7 Ultra",
  "Galaxy Watch 7",
  "Galaxy Watch 6 Classic",
  "Galaxy Watch 6",
  "Galaxy Watch 5 Pro",
]);

const googleDevices = [
  ...catalogItems("Google", "smartphone", "Pixel", [
    "Pixel 10 Pro Fold",
    "Pixel 10 Pro XL",
    "Pixel 10 Pro",
    "Pixel 10",
    "Pixel 9 Pro Fold",
    "Pixel 9 Pro XL",
    "Pixel 9 Pro",
    "Pixel 9",
    "Pixel 8a",
    "Pixel 8 Pro",
    "Pixel 8",
  ]),
  ...catalogItems("Google", "tablet", "Pixel Tablet", ["Pixel Tablet 2", "Pixel Tablet"]),
  ...catalogItems("Google", "smartwatch", "Pixel Watch", ["Pixel Watch 3", "Pixel Watch 2"]),
];

const onePlusDevices = [
  ...catalogItems("OnePlus", "smartphone", "OnePlus", [
    "OnePlus 13",
    "OnePlus 12",
    "OnePlus 12R",
    "OnePlus Open 2",
    "OnePlus Open",
    "OnePlus Nord 4",
  ]),
  ...catalogItems("OnePlus", "tablet", "OnePlus Pad", ["OnePlus Pad 2", "OnePlus Pad"]),
  ...catalogItems("OnePlus", "smartwatch", "OnePlus Watch", ["OnePlus Watch 3", "OnePlus Watch 2"]),
];

const xiaomiAccessories = [
  ...catalogItems("Xiaomi", "tablet", "Xiaomi Pad", ["Xiaomi Pad 7 Pro", "Xiaomi Pad 6S Pro"]),
  ...catalogItems("Xiaomi", "smartwatch", "Xiaomi Watch", ["Xiaomi Watch S4", "Xiaomi Watch 2 Pro"]),
];

const additionalBrandDevices = [
  ...catalogItems("Nothing", "smartphone", "Nothing Phone", ["Nothing Phone (3)", "Nothing Phone (2)"]),
  ...catalogItems("Motorola", "smartphone", "Motorola Edge", ["Motorola Edge 50 Pro"]),
  ...catalogItems("Sony", "smartphone", "Xperia", ["Sony Xperia 1 VI"]),
  ...catalogItems("Realme", "smartphone", "Realme", ["Realme GT 6"]),
  ...catalogItems("Asus", "smartphone", "Zenfone", ["Asus Zenfone 11 Ultra"]),
  ...catalogItems("Lenovo", "tablet", "Lenovo Tab", ["Lenovo Tab P12"]),
  ...catalogItems("Garmin", "smartwatch", "Garmin", ["Garmin Fenix 8"]),
  ...catalogItems("Fitbit", "smartwatch", "Fitbit", ["Fitbit Sense 2"]),
];

export const deviceCatalog = [
  ...apple,
  ...samsungS,
  ...samsungA,
  ...samsungFoldables,
  ...xiaomiModels,
  ...huaweiModels,
  ...oppoModels,
  ...tecnoModels,
  ...infinixModels,
  ...appleTablets,
  ...appleWatches,
  ...samsungTablets,
  ...samsungWatches,
  ...googleDevices,
  ...onePlusDevices,
  ...xiaomiAccessories,
  ...additionalBrandDevices,
];

export const catalogMetadata = {
  version: "2026-08-02",
  market: "TR",
  coverage:
    "Turkey-facing smartphones, tablets, and smartwatches currently selectable in the customer website, including iPhone, Galaxy, Pixel, OnePlus, Xiaomi, Huawei, Oppo, Tecno, Infinix, and additional supported brands.",
};
