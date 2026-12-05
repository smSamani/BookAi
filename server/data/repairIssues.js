const supportedDeviceCategories = ["smartphone", "tablet", "smartwatch"];

const translation = (name, description) => ({ name, description });

export const repairIssues = [
  {
    id: "screen",
    name: "Screen Replacement",
    description: "Cracked glass, display lines, touch failure, or black screen.",
    translations: {
      en: translation("Screen Replacement", "Cracked glass, display lines, touch failure, or black screen."),
      tr: translation("Ekran değişimi", "Kırık cam, görüntü sorunu, dokunmatik problemi veya siyah ekran."),
    },
    active: true,
    applicableCategories: supportedDeviceCategories,
    pricingKey: "screen",
    custom: false,
    displayOrder: 10,
    iconName: "Smartphone",
    basePriceTry: 2450,
    baseMinutes: 75,
  },
  {
    id: "battery",
    name: "Battery Replacement",
    description: "Poor battery life, swelling, unexpected shutdowns, or battery health warnings.",
    translations: {
      en: translation("Battery Replacement", "Poor battery life, swelling, unexpected shutdowns, or battery health warnings."),
      tr: translation("Batarya değişimi", "Zayıf pil ömrü, şişme, beklenmeyen kapanma veya şarj sorunu."),
    },
    active: true,
    applicableCategories: supportedDeviceCategories,
    pricingKey: "battery",
    custom: false,
    displayOrder: 20,
    iconName: "BatteryCharging",
    basePriceTry: 1250,
    baseMinutes: 45,
  },
  {
    id: "charge_port",
    name: "Charging Port Repair",
    description: "Loose connector, no charging, intermittent USB connection, or debris damage.",
    translations: {
      en: translation("Charging Port Repair", "Loose connector, no charging, intermittent USB connection, or debris damage."),
      tr: translation("Şarj soketi sorunu", "Gevşek bağlantı veya cihazın şarj olmaması."),
    },
    active: true,
    applicableCategories: supportedDeviceCategories,
    pricingKey: "charge_port",
    custom: false,
    displayOrder: 30,
    iconName: "Plug",
    basePriceTry: 1550,
    baseMinutes: 60,
  },
  {
    id: "speaker_mic",
    name: "Speaker / Microphone",
    description: "Low volume, distorted audio, no microphone input, or call quality issues.",
    translations: {
      en: translation("Speaker / Microphone", "Low volume, distorted audio, no microphone input, or call quality issues."),
      tr: translation("Hoparlör / mikrofon", "Boğuk ses, cızırtı veya mikrofon arızası."),
    },
    active: true,
    applicableCategories: supportedDeviceCategories,
    pricingKey: "speaker_mic",
    custom: false,
    displayOrder: 40,
    iconName: "Volume2",
    basePriceTry: 1350,
    baseMinutes: 60,
  },
  {
    id: "camera",
    name: "Camera Repair",
    description: "Broken lens, blurry photos, autofocus failure, or camera app hardware errors.",
    translations: {
      en: translation("Camera Repair", "Broken lens, blurry photos, autofocus failure, or camera app hardware errors."),
      tr: translation("Kamera onarımı", "Bulanık fotoğraf, kırık lens, odaklama veya kamera arızası."),
    },
    active: true,
    applicableCategories: supportedDeviceCategories,
    pricingKey: "camera",
    custom: false,
    displayOrder: 50,
    iconName: "Camera",
    basePriceTry: 1750,
    baseMinutes: 75,
  },
  {
    id: "back_glass",
    name: "Back Glass / Housing",
    description: "Rear glass cracks, bent frame, loose buttons, or damaged casing.",
    translations: {
      en: translation("Back Glass / Housing", "Rear glass cracks, bent frame, loose buttons, or damaged casing."),
      tr: translation("Arka cam / kasa", "Arka cam çatlağı, eğilmiş kasa, gevşek tuşlar veya kapak hasarı."),
    },
    active: true,
    applicableCategories: supportedDeviceCategories,
    pricingKey: "back_glass",
    custom: false,
    displayOrder: 60,
    iconName: "PanelTop",
    basePriceTry: 1850,
    baseMinutes: 90,
  },
  {
    id: "water_damage",
    name: "Liquid Damage Diagnostics",
    description: "Liquid ingress inspection, corrosion cleaning, and board-level assessment.",
    translations: {
      en: translation("Liquid Damage Diagnostics", "Liquid ingress inspection, corrosion cleaning, and board-level assessment."),
      tr: translation("Sıvı teması", "Sıvı hasarı kontrolü ve iç bileşen teşhisi."),
    },
    active: true,
    applicableCategories: supportedDeviceCategories,
    pricingKey: "water_damage",
    custom: false,
    displayOrder: 70,
    iconName: "Droplet",
    basePriceTry: 2250,
    baseMinutes: 180,
  },
  {
    id: "software",
    name: "Software / Data Support",
    description: "Boot loops, failed updates, account migration, backup support, or OS restore.",
    translations: {
      en: translation("Software / Data Support", "Boot loops, failed updates, account migration, backup support, or OS restore."),
      tr: translation("Yazılım onarımı", "Açılış döngüsü, çökme, geri yükleme veya şifre sorunları."),
    },
    active: true,
    applicableCategories: supportedDeviceCategories,
    pricingKey: "software",
    custom: false,
    displayOrder: 80,
    iconName: "Cpu",
    basePriceTry: 900,
    baseMinutes: 45,
  },
  {
    id: "diagnostics",
    name: "General Diagnostics",
    description: "Unknown hardware or software fault requiring technician inspection.",
    translations: {
      en: translation("General Diagnostics", "Unknown hardware or software fault requiring technician inspection."),
      tr: translation("Diğer onarım / teşhis", "Donanım veya yazılım arızaları için genel kontrol."),
    },
    active: true,
    applicableCategories: supportedDeviceCategories,
    pricingKey: "diagnostics",
    custom: false,
    displayOrder: 90,
    iconName: "Wrench",
    basePriceTry: 750,
    baseMinutes: 60,
  },
];

const legacyAliases = {
  other: "diagnostics",
  "other repair / diagnostics": "diagnostics",
  "charging port issue": "charge_port",
  "water damage": "water_damage",
  "software repair": "software",
};

function normalized(value) {
  return String(value || "").trim().toLowerCase();
}

export function normalizeRepairIssueId(value, configuredIssues = repairIssues) {
  const candidate = normalized(value);
  if (!candidate) return undefined;

  const issues = Array.isArray(configuredIssues) ? configuredIssues : repairIssues;
  const direct = issues.find((issue) => normalized(issue.id) === candidate);
  if (direct) return direct.id;

  const alias = legacyAliases[candidate];
  if (alias && issues.some((issue) => issue.id === alias)) return alias;

  const labelMatch = issues.find((issue) => [
    issue.name,
    issue.label,
    issue.translations?.en?.name,
    issue.translations?.tr?.name,
  ].some((label) => normalized(label) === candidate));
  return labelMatch?.id;
}

export function normalizeRepairIssue(issue, fallback = repairIssues.find((candidate) => candidate.id === issue?.id)) {
  const source = issue || {};
  const base = fallback || {};
  const id = String(source.id || base.id || "").trim();
  if (!id) return undefined;

  const translations = {
    ...(base.translations || {}),
    ...(source.translations || {}),
  };
  const applicableCategories = Array.isArray(source.applicableCategories)
    ? source.applicableCategories.filter((category) => supportedDeviceCategories.includes(category))
    : base.applicableCategories || supportedDeviceCategories;

  const name = String(source.name || source.label || base.name || id).trim();
  return {
    id,
    label: name,
    name,
    description: String(source.description || base.description || "").trim(),
    translations,
    active: source.active !== false,
    applicableCategories: applicableCategories.length ? applicableCategories : [...supportedDeviceCategories],
    pricingKey: String(source.pricingKey || base.pricingKey || id).trim(),
    custom: source.custom === true,
    displayOrder: Number.isFinite(Number(source.displayOrder)) ? Number(source.displayOrder) : Number(base.displayOrder || 0),
    iconName: String(source.iconName || base.iconName || "Wrench").trim(),
    basePriceTry: Number.isFinite(Number(source.basePriceTry)) ? Number(source.basePriceTry) : Number(base.basePriceTry || 0),
    baseMinutes: Number.isFinite(Number(source.baseMinutes)) ? Number(source.baseMinutes) : Number(base.baseMinutes || 0),
  };
}

export function normalizeRepairIssueConfiguration(rawIssues = []) {
  const configuredById = new Map();
  for (const rawIssue of Array.isArray(rawIssues) ? rawIssues : []) {
    const id = normalizeRepairIssueId(rawIssue?.id, repairIssues);
    if (id && !configuredById.has(id)) configuredById.set(id, rawIssue);
  }
  return repairIssues
    .map((defaultIssue) => normalizeRepairIssue(configuredById.get(defaultIssue.id), defaultIssue))
    .sort((a, b) => a.displayOrder - b.displayOrder);
}

export const allRepairIssueCategories = [...supportedDeviceCategories];
