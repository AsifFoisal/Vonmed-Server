import type { JwtPayload as BaseJwtPayload } from "jsonwebtoken";
import type { Role } from "./domain";

export interface JwtPayload extends BaseJwtPayload {
  id: string;
  role: Role;
  name: string;
  email: string;
}

export interface ApiFieldError {
  path: string;
  message: string;
}
