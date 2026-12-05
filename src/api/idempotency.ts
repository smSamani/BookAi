import type { BookingData } from '../types/booking';

function normalized(value: string | undefined | null): string | null {
  const trimmed = value?.trim() || '';
  return trimmed || null;
}

export function bookingDraftSignature(data: BookingData): string {
  return JSON.stringify({
    deviceType: data.deviceType,
    brand: normalized(data.brand),
    model: normalized(data.model),
    deviceId: normalized(data.deviceId),
    customModel: normalized(data.customModel),
    issueIds: [...data.issueIds].map((issueId) => issueId.trim()).filter(Boolean).sort(),
    customDescription: normalized(data.customDescription),
    hasVoiceNote: data.hasVoiceNote,
    serviceMethod: data.serviceMethod,
    postcode: normalized(data.postcode),
    appointment: data.appointmentDate.trim() || data.appointmentTimeSlot.trim()
      ? {
          date: normalized(data.appointmentDate),
          slot: normalized(data.appointmentTimeSlot),
        }
      : null,
    customer: {
      name: normalized(data.customerName),
      phone: normalized(data.customerPhone),
      email: normalized(data.customerEmail),
    },
  });
}

export function createBookingIdempotencyKey(): string {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === 'function') return cryptoApi.randomUUID();
  if (typeof cryptoApi?.getRandomValues !== 'function') {
    throw new Error('Secure browser randomness is unavailable.');
  }

  const bytes = new Uint8Array(16);
  cryptoApi.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return [...bytes]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}
