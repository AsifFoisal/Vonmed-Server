import mongoose, { Schema, type Model, type Types } from "mongoose";

export interface ISavedDoctor {
  patientId: Types.ObjectId;
  doctorId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const savedDoctorSchema = new Schema<ISavedDoctor>(
  {
    patientId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    doctorId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  },
  { timestamps: true }
);

savedDoctorSchema.index({ patientId: 1, doctorId: 1 }, { unique: true });

export const SavedDoctor = mongoose.model<ISavedDoctor>(
  "SavedDoctor",
  savedDoctorSchema
) as Model<ISavedDoctor>;
