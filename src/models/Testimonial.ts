import mongoose, { Schema, type Model } from "mongoose";

export interface ITestimonial {
  patientName: string;
  location: string;
  quote: string;
  rating: number;
  image?: string;
  isFeatured: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const testimonialSchema = new Schema<ITestimonial>(
  {
    patientName: { type: String, required: true, trim: true, maxlength: 100 },
    location: { type: String, required: true, trim: true, maxlength: 100 },
    quote: { type: String, required: true, trim: true, maxlength: 600 },
    rating: { type: Number, required: true, min: 1, max: 5, default: 5 },
    image: { type: String, trim: true, maxlength: 2048 },
    isFeatured: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

export const Testimonial = mongoose.model<ITestimonial>(
  "Testimonial",
  testimonialSchema
) as Model<ITestimonial>;
