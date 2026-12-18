import mongoose, { Schema, type Model } from "mongoose";

export interface IPlatformStats {
  /** Fixed singleton discriminator. */
  key: "platform";
  baseConsultations: number;
  baseSatisfaction: number;
  createdAt: Date;
  updatedAt: Date;
}

const platformStatsSchema = new Schema<IPlatformStats>(
  {
    key: { type: String, enum: ["platform"], default: "platform", unique: true },
    baseConsultations: { type: Number, min: 0, default: 12480 },
    baseSatisfaction: { type: Number, min: 0, max: 100, default: 98.4 },
  },
  { timestamps: true }
);

export const PlatformStats = mongoose.model<IPlatformStats>(
  "PlatformStats",
  platformStatsSchema
) as Model<IPlatformStats>;

/** Fetch the singleton stats document, creating it with defaults if absent. */
export async function getPlatformStats(): Promise<IPlatformStats> {
  const existing = await PlatformStats.findOne({ key: "platform" }).lean<IPlatformStats>();
  if (existing) return existing;
  const created = await PlatformStats.findOneAndUpdate(
    { key: "platform" },
    { $setOnInsert: { key: "platform", baseConsultations: 12480, baseSatisfaction: 98.4 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  ).lean<IPlatformStats>();
  return created;
}
