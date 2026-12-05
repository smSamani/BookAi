export type DeviceType = 'smartphone' | 'tablet' | 'smartwatch';

export type Brand =
  | 'Apple'
  | 'Samsung'
  | 'Google'
  | 'OnePlus'
  | 'Xiaomi'
  | 'Huawei'
  | 'Oppo'
  | 'Tecno'
  | 'Infinix'
  | 'Nothing'
  | 'Motorola'
  | 'Sony'
  | 'Realme'
  | 'Asus'
  | 'Lenovo'
  | 'Garmin'
  | 'Fitbit'
  | 'Other';

export interface RepairIssueTranslation {
  name: string;
  description: string;
}

export interface RepairIssue {
  id: string;
  label: string;
  name: string;
  description: string;
  translations: Record<string, RepairIssueTranslation>;
  active: boolean;
  applicableCategories: string[];
  custom: boolean;
  displayOrder: number;
  iconName: string;
}

export type ServiceMethod = 'pickup' | 'technician' | 'dropoff' | 'post';

export interface BookingData {
  deviceType: DeviceType;
  brand: Brand;
  model: string;
  /** Backend-owned catalog id; empty for an explicitly custom device. */
  deviceId: string;
  customModel: string;
  issueIds: string[];
  customDescription: string;
  hasVoiceNote: boolean;
  serviceMethod: ServiceMethod;
  postcode: string;
  postcodeChecked: boolean;
  postcodeValid: boolean;
  serviceAreaProvince: string;
  serviceAreaSupportedMethods: ServiceMethod[];
  serviceAreaReason: string;
  serviceAreaMatchedBy: string;
  appointmentDate: string;
  appointmentTimeSlot: string;
  photos: string[]; // Base64 image strings
  customerName: string;
  customerPhone: string;
  customerEmail: string;
}

export interface RepairEstimate {
  minPrice: number;
  maxPrice: number;
  timeEstimate: string;
  partsAvailability: 'In Stock' | 'Limited Stock' | 'Order on Request' | 'Unknown';
  currency?: string;
  estimatedMinutes?: number;
  assumptions?: string[];
  warnings?: string[];
  version?: string;
  validUntil?: string | null;
  manualAssessmentRequired?: boolean;
}

/* ---- Booking submission result ---- */
export interface BookingConfirmation {
  reference: string;
  estimate: RepairEstimate;
  submittedAt: string;
}
