import { z } from "zod";
import { publicBookingSchema, bookingProjectionResponseSchema } from "./bookings.js";

export const trackingResponseSchema = publicBookingSchema;
export const repairChatResponseSchema = bookingProjectionResponseSchema;

export const voiceInputSchema = z.object({
  audioBase64: z.string().max(20_000_000).optional(),
  mimeType: z.string().trim().max(160).optional(),
  transcript: z.string().trim().max(20_000).optional(),
  language: z.string().trim().max(16).optional(),
});

export const voiceSummarySchema = z.strictObject({
  status: z.enum(["summarized", "needs_transcript"]),
  source: z.string().trim().min(1).max(160),
  transcript: z.string().trim().max(20_000),
  summary: z.string().trim().max(20_000),
  detectedIssues: z.array(z.strictObject({
    id: z.string().trim().min(1).max(80),
    name: z.string().trim().min(1).max(200),
  })),
  confidence: z.number().finite().min(0).max(1),
  warnings: z.array(z.string().trim().max(500)),
});
