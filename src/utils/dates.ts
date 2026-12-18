import { DATE_STRING_REGEX, TIME_STRING_REGEX } from "../types/domain";

/** Bangladesh has a single fixed offset (UTC+06:00) and observes no DST. */
const DHAKA_OFFSET_MINUTES = 6 * 60;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Returns the current date and minute in Asia/Dhaka, independent of server TZ. */
export function dhakaNow(now: Date = new Date()): { date: string; time: string } {
  const shifted = new Date(now.getTime() + DHAKA_OFFSET_MINUTES * 60_000);
  const date = `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(
    shifted.getUTCDate()
  )}`;
  const time = `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`;
  return { date, time };
}

export function todayDhaka(now: Date = new Date()): string {
  return dhakaNow(now).date;
}

export function nowTimeDhaka(now: Date = new Date()): string {
  return dhakaNow(now).time;
}

/** Validate a strict `YYYY-MM-DD` calendar date (rejects e.g. 2026-02-30). */
export function isValidDateString(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_STRING_REGEX.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** Validate strict 24-hour `HH:mm`. */
export function isValidTimeString(value: unknown): value is string {
  return typeof value === "string" && TIME_STRING_REGEX.test(value);
}

/** Convert `HH:mm` to minutes since midnight (or null when invalid). */
export function timeToMinutes(value: string): number | null {
  if (!isValidTimeString(value)) return null;
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

/** Add days to a `YYYY-MM-DD` string using pure UTC calendar arithmetic. */
export function addDaysISO(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(
    shifted.getUTCDate()
  )}`;
}

export interface DateTimeParts {
  date: string;
  time: string;
}

/**
 * Compare an appointment `date` + `HH:mm` to the current Asia/Dhaka minute.
 * Returns -1 when in the past, 0 in the current minute, 1 in the future.
 */
export function compareDhakaDateTime(
  date: string,
  time: string,
  now: Date = new Date()
): -1 | 0 | 1 {
  const current = dhakaNow(now);
  if (date < current.date) return -1;
  if (date > current.date) return 1;
  if (time < current.time) return -1;
  if (time > current.time) return 1;
  return 0;
}

/** True only when the Dhaka date/time is strictly after the current minute. */
export function isFutureDhakaDateTime(
  date: string,
  time: string,
  now: Date = new Date()
): boolean {
  return compareDhakaDateTime(date, time, now) === 1;
}

export function isPastDhakaDateTime(
  date: string,
  time: string,
  now: Date = new Date()
): boolean {
  return compareDhakaDateTime(date, time, now) === -1;
}

/** Convert a YYYY-MM-DD Dhaka calendar date to the UTC instant it starts. */
export function dhakaDayStart(date: string): Date {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day) - DHAKA_OFFSET_MINUTES * 60_000);
}

/** Convert a YYYY-MM-DD Dhaka calendar date to the UTC instant it ends. */
export function dhakaDayEnd(date: string): Date {
  return new Date(dhakaDayStart(date).getTime() + 24 * 60 * 60 * 1000 - 1);
}

/** Format a Date as YYYY-MM-DD in Dhaka (used for refs and PDFs). */
export function formatDhakaDate(now: Date = new Date()): string {
  return todayDhaka(now);
}

/** Human-friendly date & time for PDFs, rendered in Dhaka time. */
export function formatDhakaDateTimeLong(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + DHAKA_OFFSET_MINUTES * 60_000);
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  let hours = shifted.getUTCHours();
  const suffix = hours >= 12 ? "PM" : "AM";
  hours = hours % 12 || 12;
  return `${shifted.getUTCDate()} ${months[shifted.getUTCMonth()]} ${shifted.getUTCFullYear()}, ${hours}:${pad2(
    shifted.getUTCMinutes()
  )} ${suffix} (BST)`;
}

/** Format a YYYY-MM-DD date for PDF display. */
export function formatDateForPdf(date: string): string {
  if (!isValidDateString(date)) return date;
  const [year, month, day] = date.split("-").map(Number);
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  return `${day} ${months[month - 1]} ${year}`;
}

/** Convert 24h HH:mm into a readable 12h time. */
export function formatTime12h(time: string): string {
  const minutes = timeToMinutes(time);
  if (minutes === null) return time;
  const hours24 = Math.floor(minutes / 60);
  const mins = minutes % 60;
  const suffix = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 || 12;
  return `${hours12}:${pad2(mins)} ${suffix}`;
}
