import mongoose, { Schema, type Model } from "mongoose";
import { CONTACT_TICKET_STATUSES, type ContactTicketStatus } from "../types/domain";

export interface IContactTicket {
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
  status: ContactTicketStatus;
  createdAt: Date;
  updatedAt: Date;
}

const contactTicketSchema = new Schema<IContactTicket>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 160 },
    phone: { type: String, trim: true, maxlength: 30 },
    subject: { type: String, required: true, trim: true, maxlength: 120 },
    message: { type: String, required: true, trim: true, maxlength: 2000 },
    status: { type: String, enum: CONTACT_TICKET_STATUSES, default: "new", index: true },
  },
  { timestamps: true }
);

export const ContactTicket = mongoose.model<IContactTicket>(
  "ContactTicket",
  contactTicketSchema
) as Model<IContactTicket>;
