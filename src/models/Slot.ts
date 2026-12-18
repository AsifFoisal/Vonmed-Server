import mongoose, { Schema, type Model, type Types } from "mongoose";
import {
  DATE_STRING_REGEX,
  SLOT_MODES,
  SLOT_STATUSES,
  TIME_STRING_REGEX,
  type SlotMode,
  type SlotStatus,
} from "../types/domain";

export interface ISlot {
  doctorId: Types.ObjectId;
  date: string;
  startTime: string;
  endTime: string;
  fee: number;
  mode: SlotMode;
  status: SlotStatus;
  createdAt: Date;
  updatedAt: Date;
}

const slotSchema = new Schema<ISlot>(
  {
    doctorId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    date: { type: String, required: true, match: [DATE_STRING_REGEX, "Date must be YYYY-MM-DD."] },
    startTime: { type: String, required: true, match: [TIME_STRING_REGEX, "Time must be HH:mm."] },
    endTime: { type: String, required: true, match: [TIME_STRING_REGEX, "Time must be HH:mm."] },
    fee: { type: Number, required: true, min: 1, max: 1_000_000 },
    mode: { type: String, enum: SLOT_MODES, required: true },
    status: { type: String, enum: SLOT_STATUSES, default: "open", index: true },
  },
  { timestamps: true }
);

// One doctor cannot list two slots starting at the same date/time.
slotSchema.index({ doctorId: 1, date: 1, startTime: 1 }, { unique: true });
// Primary schedule / availability lookup.
slotSchema.index({ doctorId: 1, date: 1 });

export const Slot = mongoose.model<ISlot>("Slot", slotSchema) as Model<ISlot>;
